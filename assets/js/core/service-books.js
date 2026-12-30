(function () {
  "use strict";
  const R = window.RiceOS, S = R.state, U = R.utils;
  // Immutable revisions: a failed app save cannot overwrite the prior book.
  // Local undo and release backups keep their own valid revision pointers.
  const cache = new Map(), pending = new Map(), failures = new Map();
  const empty = machine => ({
    version: 1, machineId: machine.machineId, records: [], corrections: [], stock: [],
    readings: machine.meterReading ? [machine.meterReading] : [], daily: {}, rules: {}, equipment: {}, photos: {}
  });
  let db;
  function open() {
    if (!db) db = new Promise((resolve, reject) => {
      const req = indexedDB.open("rice-karte-service", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("books");
        req.result.createObjectStore("photos");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return db;
  }
  const validPhoto = v => typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const numeric = value => (typeof value === "number" || typeof value === "string" && value.trim() !== "")
    && Number.isFinite(Number(value)) && Number(value) >= 0;
  const optionalNumber = value => value == null || value === "" || numeric(value);
  const date = value => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  const ids = list => Array.isArray(list) && list.every(id => typeof id === "string" && id.trim())
    && new Set(list).size === list.length;
  function bad() { throw Error("整備台帳の形式・写真・機械IDを確認してください。"); }
  function validateReading(r) {
    if (!object(r) || !date(r.date) || !numeric(r.hours) || !ids(r.workIds)) bad();
  }
  function validate(b, machineId) {
    if (!b || b.version !== 1 || b.machineId !== machineId) bad();
    for (const k of ["daily","rules","photos","equipment"]) if (!object(b[k])) bad();
    for (const k of ["records","corrections","stock","readings"]) if (!Array.isArray(b[k])) bad();
    for (const list of [b.records,b.stock]) if (!ids(list.map(r=>r?.id))) bad();
    for (const r of [...b.records,...b.corrections,...b.stock]) if (!object(r) || typeof r.id !== "string" || !r.id || typeof r.name !== "string") bad();
    for (const r of b.readings) validateReading(r);
    for (const r of [...b.records,...b.corrections]) {
      if (!date(r.date) || !optionalNumber(r.meterHours) || !optionalNumber(r.hours)) bad();
      for (const key of ["costs","usage"]) {
        if (r[key] !== undefined && (!object(r[key]) || !Object.values(r[key]).every(optionalNumber))) bad();
      }
    }
    for (const r of b.stock) {
      if (![r.qty,r.need,r.price].every(optionalNumber)) bad();
      if (r.moves !== undefined && (!Array.isArray(r.moves)
        || r.moves.some(move=>!date(move?.date) || !Number.isFinite(move.delta)))) bad();
    }
    for (const [id,p] of Object.entries(b.photos)) if (!/^photo_[\w-]+$/.test(id) || !validPhoto(p)) bad();
    for (const r of [b,...b.records,...b.corrections]) for (const k of ["before","after","photo"]) if (r[k] && !Object.hasOwn(b.photos,r[k])) bad();
    for (const [day,row] of Object.entries(b.daily)) if (!date(day) || !object(row) || !ids(row.done) || !ids(row.issues)) bad();
    const model = R.servicePlan.models[b.model || "GM64"];
    // Retain obsolete equipment and rules when restoring an older GM64 book.
    for (const [key,value] of Object.entries(b.equipment)) {
      if ((!Object.hasOwn(model?.equipment || {},key) && !Object.hasOwn(model?.legacyEquipment || {},key)) || !["","yes","no"].includes(value)) bad();
    }
    const models = R.servicePlan?.models || {};
    if (b.model && !Object.hasOwn(models,b.model)) bad();
    for (const [id,rule] of Object.entries(b.rules)) {
      const item = model?.items.find(i=>i.id===id) || model?.legacyItems?.find(i=>i.id===id);
      if (!item || !object(rule)) bad();
      for (const [key,value] of Object.entries(rule)) {
        if (key === "hidden") { if (typeof value !== "boolean") bad(); continue; }
        if (!["hours","months","count","soon","watch","daysNotice"].includes(key) || !numeric(value)) bad();
        if (["hours","months","count"].includes(key) && (!(item[key] || item.configurable && key!=="count") || Number(value) <= 0)) bad();
        if (["months","count","daysNotice"].includes(key) && !Number.isSafeInteger(Number(value))) bad();
      }
      if (Number(rule.soon ?? 10) > Number(rule.watch ?? 30)) bad();
    }
    return b;
  }
  // IndexedDB restores photo entries asynchronously. Object key order is
  // irrelevant to a merge, whereas array order (including revisions) matters.
  function canonical(book) {
    return JSON.stringify(book, (_, value) => object(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  }
  async function write(entries) {
    if (!entries.length) return;
    const database = await open();
    await new Promise((resolve,reject) => {
      const tx = database.transaction(["books","photos"],"readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error("整備台帳を書き込めません。"));
      for (const [key,book] of entries) {
        const {photos,...meta} = book;
        const refs = {};
        for (const [id,url] of Object.entries(photos)) {
          const photoKey = book.machineId + "/" + id;
          refs[id] = photoKey;
          const store = tx.objectStore("photos");
          const req = store.get(photoKey);
          req.onsuccess = () => {
            if (req.result === undefined) store.add(url,photoKey);
            else if (req.result !== url) tx.abort();
          };
        }
        tx.objectStore("books").add({...meta,refs},key);
      }
    });
    for (const [key,b] of entries) cache.set(key,b);
  }
  async function load(m, verify = false) {
    if (!m.serviceKey || (!verify && cache.has(m.serviceKey))) return;
    if (pending.has(m.serviceKey)) return pending.get(m.serviceKey);
    const key = m.serviceKey;
    const task = open().then(database => new Promise((resolve,reject) => {
      const tx = database.transaction(["books","photos"]);
      const request = tx.objectStore("books").get(key);
      let result;
      request.onsuccess = () => {
        if (!request.result) return;
        const {refs,...data} = request.result;
        result = {...data,photos:{}};
        for (const [id,ref] of Object.entries(refs)) {
          const photo = tx.objectStore("photos").get(ref);
          photo.onsuccess = () => { result.photos[id] = photo.result; };
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
    })).then(b => {
      cache.set(key,validate(b,m.machineId));
      failures.delete(key);
    }).catch(()=>{
      cache.delete(key);
      failures.set(key,true);
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  }
  function get(m) {
    if (!m.serviceKey) return empty(m);
    const b = cache.get(m.serviceKey);
    if (!b || b.machineId !== m.machineId) throw Error(failures.has(m.serviceKey) ? "整備台帳を読めません。バックアップから復元してください。" : "整備台帳を読み込み中です。");
    return b;
  }
  async function prepare(machines) {
    const rows = (machines || []).filter(m=>m.serviceKey);
    // A revision may have disappeared from browser storage since it was cached.
    await Promise.all(rows.map(m => load(m,true)));
    rows.forEach(get);
  }
  async function save(machine,book,reading,origin) {
    const key = U.id("service");
    await write([[key,validate(book,machine.machineId)]]);
    return S.mutate(d => {
      const row = d.machines.find(r=>r.machineId===machine.machineId);
      if (!row || row.serviceKey !== machine.serviceKey || row.updatedAt !== machine.updatedAt) throw Error("機械情報が変わりました。開き直してください。");
      row.serviceKey = key;
      row.updatedAt = U.now();
      if (reading) {
        row.meterReading = reading;
        row.meterBaseline = row.meterHours = String(reading.hours);
        row.meterOrigin = "manual";
      }
    },"機械の記録を保存しました",origin);
  }
  function exportData(machines) {
    const books = (machines||[]).filter(m=>m.serviceKey).map(get);
    return books.length ? {serviceBooks:books} : {};
  }
  function checkMachine(m,book) {
    if (!book) bad();
    const model=book.model || "GM64";
    const detected=R.servicePlan.identify(m);
    // Earlier notebooks allowed a GM64 with an unspecified category.
    // Never attach one to a combine or planter based on an ID alone.
    const wrongCategory = model==="GM64"
      ? ["コンバイン","田植機"].includes(m.category)
      : R.servicePlan.models[model]?.category!==m.category;
    if (wrongCategory || (detected && detected!==model) || (model!=="GM64" && m.model && !detected)) {
      throw Error("機械の型式と整備台帳が一致しません。バックアップを確認してください。");
    }
  }
  function inspect(inspection) {
    for (const m of inspection.parsed.machines || []) {
      if (m.meterReading != null) validateReading(m.meterReading);
      if (m.serviceKey != null && (typeof m.serviceKey !== "string" || !m.serviceKey.trim())) bad();
    }
    const books = inspection.parsed.serviceBooks ?? [];
    const rows = inspection.normalized.machines.filter(m=>m.serviceKey);
    if (!Array.isArray(books) || books.length !== rows.length || !ids(rows.map(m=>m.serviceKey))) throw Error("整備台帳のデータが不足しています。");
    for (const m of rows) {
      const book=validate(books.find(b=>b.machineId===m.machineId),m.machineId);
      checkMachine(m,book);
    }
    return books.length;
  }
  async function stageImport(inspection, merge) {
    inspect(inspection);
    const entries = [], machines = inspection.normalized.machines;
    const attach = new Map();
    const books = inspection.parsed.serviceBooks || [];
    for (const old of S.data().machines.filter(m=>m.serviceKey)) {
      if (!merge && !machines.some(m=>m.machineId===old.machineId && m.serviceKey))
        throw Error("既存の整備台帳を含まないため完全置換できません。追加・統合を選んでください。");
    }
    for (const b of books) {
      const m = machines.find(row=>row.machineId===b.machineId);
      const old = S.machine(b.machineId);
      if (merge && old) checkMachine(old,b);
      if (merge && old?.serviceKey) {
        await prepare([old]);
        if (canonical(get(old)) !== canonical(b)) throw Error("同じ機械に異なる整備台帳があります。バックアップを確認してください。");
        continue;
      }
      m.serviceKey = U.id("service");
      if (merge && old) attach.set(m.machineId, m.serviceKey);
      entries.push([m.serviceKey,validate(b,m.machineId)]);
    }
    await write(entries);
    return attach;
  }
  function refresh() {
    const missing = S.data().machines.filter(m=>m.serviceKey && !cache.has(m.serviceKey) && !failures.has(m.serviceKey));
    if (missing.length) Promise.all(missing.map(m => load(m))).then(()=>{
      const screen = R.app.currentScreen();
      if (screen==="machines" || screen==="notices") R.screens[screen].render();
    });
  }
  R.serviceBooks = {save,get,inspect,exportData,stageImport,prepare,refresh};
  window.addEventListener("riceos:datachange",refresh);
  document.addEventListener("DOMContentLoaded",refresh);
})();
