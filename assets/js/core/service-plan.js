(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {};

  // GM64: supplied intervals and reference quantities, not recorded consumption.
  const hourly = (id, name, hours, kind = "点検", options = {}) => ({ id, name, hours, kind, ...options });
  const biennial = (id, name, options = {}) => ({ id, name, months: 24, kind: "交換", ...options });
  const grease = (id, name, options) => hourly(id, name + "給脂", 100, "給脂", options);
  const items = [
    hourly("starter", "エンジン始動システム点検", 50),
    hourly("wheel-bolts", "タイヤ取付ボルト・ナット点検", 50),
    hourly("wiring", "ワイヤハーネス・バッテリーコード点検", 50),
    hourly("clutch-drain", "クラッチハウジング水抜き", 50, "水抜き"),
    hourly("steering-check", "パワーステアリングホース点検", 50),
    hourly("fuel-check", "燃料パイプ・締付バンド点検", 50),
    hourly("battery", "バッテリー電解液点検・補水", 100, "点検・補水", { months: 12, note: "100時間または1年の早い方" }),
    hourly("air-clean", "エアクリーナーエレメント清掃", 100, "清掃"),
    hourly("fan-belt", "ファンベルト点検調整", 100, "点検調整", { guide: "98Nで約7mm" }),
    hourly("clutch-pedal", "クラッチペダル調整", 100, "調整", { guide: "遊び35～45mm" }),
    hourly("brake-pedal", "ブレーキペダル調整", 100, "調整", { guide: "遊び35～45mm、左右差5mm以内" }),
    grease("top-link", "トップリンク"),
    grease("top-bracket", "トップリンクブラケット"),
    grease("lift-rods", "左右リフトロッド"),
    grease("assist-cylinder", "アシストシリンダ", { option: "assist" }),
    grease("wheel-support", "前輪ケースサポート左右"),
    grease("front-bearing", "前車軸受部前後"),
    grease("battery-terminal", "バッテリーターミナル"),
    grease("steering-joint", "ステアリングジョイント軸"),
    hourly("engine-oil", "エンジンオイル交換", 200, "交換", { parts: "エンジンオイル", qty: 10.5, unit: "L" }),
    hourly("hydraulic-filter", "油圧オイルフィルター交換", 200, "交換", { parts: "油圧オイルフィルター", qty: 2, unit: "個" }),
    hourly("magnet-filter", "マグネットフィルター清掃", 200, "清掃"),
    hourly("radiator-check", "ラジエーターホース・締付バンド点検", 200),
    hourly("toe-in", "トーイン調整", 200, "調整", { guide: "2～8mm" }),
    hourly("tie-rod", "タイロッド点検", 200),
    hourly("tank-drain", "燃料タンク水抜き", 200, "水抜き"),
    hourly("cab-inner", "エアコン内気フィルター清掃", 200, "清掃", { option: "cab" }),
    hourly("cab-outer", "エアコン外気フィルター清掃", 200, "清掃", { option: "cab" }),
    hourly("condenser", "エアコンコンデンサー清掃", 200, "清掃", { option: "cab" }),
    hourly("ac-belt", "エアコンベルト調整", 200, "調整", { option: "cab", guide: "59～69Nで10～12mm" }),
    hourly("engine-filter", "エンジンオイルフィルター交換", 400, "交換", { parts: "エンジンオイルフィルター" }),
    hourly("fuel-filter", "燃料フィルター交換", 400, "交換", { parts: "燃料フィルター", note: "燃料系統のエア抜きは別途完了を確認" }),
    hourly("transmission-oil", "ミッションオイル交換", 600, "交換", { parts: "ミッションオイル", qty: 50, unit: "L" }),
    hourly("front-axle-oil", "前車軸ケースオイル交換", 600, "交換", { parts: "前車軸ケースオイル", qty: 9, unit: "L" }),
    hourly("front-diff", "前部デフケース前後の遊び点検調整", 600, "点検調整"),
    hourly("valve", "エンジンバルブクリアランス点検", 800, "点検", { guide: "販売店に依頼" }),
    { id: "air-replace", name: "エアクリーナーエレメント交換", months: 12, count: 6, source: "air-clean", kind: "交換", parts: "エアクリーナーエレメント", note: "1年または清掃6回の早い方" },
    { id: "ac-hose", name: "エアコン配管・ホース点検", months: 12, kind: "点検", option: "cab" },
    biennial("radiator-wash", "ラジエーター内部洗浄", { kind: "洗浄" }),
    biennial("coolant", "冷却水交換", { parts: "冷却水", unit: "L", guide: "キャビン9L、安全フレーム8L" }),
    biennial("radiator-hose", "ラジエーターホース・締付バンド交換"),
    biennial("steering-hose", "パワーステアリングホース交換"),
    biennial("fuel-pipe", "燃料パイプ・締付バンド交換"),
    biennial("assist-hose", "アシストシリンダホース交換", { option: "assist" }),
    biennial("monroe-hose", "モンローシリンダホース交換", { option: "monroe" })
  ];
  const daily = [
    ["oil", "エンジンオイル量・汚れ"], ["transmission", "ミッションオイル量・汚れ"],
    ["coolant", "冷却水量"], ["fuel", "燃料残量"], ["separator", "燃料セパレーター水抜き"],
    ["vacuator", "バキュエータバルブ清掃"], ["tires", "タイヤ空気圧・摩耗・損傷"],
    ["radiator", "ラジエーター防虫網清掃"], ["condenser", "エアコンコンデンサー防虫網清掃"],
    ["dust", "集塵皿清掃"], ["leaks", "オイル漏れ・水漏れ"], ["bolts", "ボルト・ナットの緩み"],
    ["pedals", "ブレーキ・クラッチの遊び"], ["parking", "駐車ブレーキ作動"],
    ["lights", "メーター・警告灯・灯火類作動"], ["straw", "エンジン周辺のわら・ゴミ除去"]
  ].map(([id, name]) => ({ id: "daily-" + id, name, ...(id === "condenser" ? { option: "cab" } : {}) }));

  const nonnegative = value => {
    if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const round = value => Number(value.toFixed(8));
  const day = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const ms = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms / 86400000 : null;
  };
  function addMonths(date, months) {
    if (day(date) === null || !Number.isInteger(months) || months <= 0) return null;
    const d = new Date(date + "T00:00:00Z");
    const originalDay = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
    if (!(d.getUTCFullYear() <= 9999)) return null;
    d.setUTCDate(Math.min(originalDay, d.getUTCDate()));
    return d.toISOString().slice(0, 10);
  }

  // Input records belong to one machine. Stable sorting keeps entry order for tied timestamps.
  function evaluate(plan, records, currentHours, today) {
    const meter = nonnegative(currentHours), now = day(today);
    const byItem = new Map();
    const stamp = row => (row.date || "") + "T" + (row.time || "00:00");
    const ordered = records.filter(r => r && !r.temporary && !r.voided && !r.deleted && r.itemId &&
      (now === null || day(r.date) === null || r.date <= today)).sort((a, b) => stamp(a).localeCompare(stamp(b)));
    ordered.forEach((record, index) => {
      if (!byItem.has(record.itemId)) byItem.set(record.itemId, []);
      byItem.get(record.itemId).push({ record, index });
    });
    return plan.map(item => {
      const latest = byItem.get(item.id)?.at(-1);
      const last = latest?.record || null;
      const interval = nonnegative(item.hours), months = nonnegative(item.months), count = nonnegative(item.count);
      const watch = nonnegative(item.watch) ?? 30;
      const soon = Math.min(watch, nonnegative(item.soon) ?? 10);
      const notice = nonnegative(item.daysNotice) ?? 30;
      let nextHours = null, nextDate = null, remaining = null, days = null, countDone = null;
      const checks = [], missing = [];
      if (interval) {
        const previous = nonnegative(last?.meterHours);
        if (previous !== null && Number.isFinite(previous + interval)) nextHours = round(previous + interval);
        if (nextHours === null || meter === null) missing.push(nextHours === null ? "前回アワー不明" : "現在アワー不明");
        else if (meter < previous) missing.push("アワー逆転・要確認");
        else {
          remaining = round(nextHours - meter);
          const status = remaining <= 0 ? "due" : remaining <= soon ? "soon" : remaining <= watch ? "watch" : "ok";
          checks.push([status, remaining < 0 ? -remaining + "h超過" : remaining === 0 ? "期限到達（残り0h）" : "残り" + remaining + "h"]);
        }
      }
      if (months) {
        nextDate = addMonths(last?.date, months);
        if (!nextDate || now === null) missing.push(!nextDate ? "前回日不明" : "基準日不明");
        else {
          days = day(nextDate) - now;
          checks.push([days <= 0 ? "due" : days <= notice ? "watch" : "ok",
            days < 0 ? -days + "日超過" : days === 0 ? "本日期限" : "残り" + days + "日"]);
        }
      }
      if (count) {
        const events = byItem.get(item.source) || [];
        const observed = events.filter(event => !latest || event.index > latest.index).length;
        if (!latest) missing.push("前回交換不明");
        if (latest || observed) {
          countDone = observed;
          checks.push([observed >= count ? "due" : "ok", "清掃" + observed + "/" + count + "回"]);
        }
      }
      const status = ["due", "soon", "watch"].find(level => checks.some(([s]) => s === level))
        || (missing.length || !checks.length ? "unknown" : "ok");
      const partial = Boolean(missing.length && checks.length);
      const reason = !last && !checks.length ? "履歴不明" : [...checks.map(([, label]) => label), ...missing].join("・") || "周期未設定";
      return { ...item, last, nextHours, nextDate, remaining, days, countDone, status, reason, partial };
    });
  }

  function simulate(plan, records, currentHours, today, targetHours, endDate) {
    const rows = evaluate(plan, records, currentHours, today);
    const start = nonnegative(currentHours), end = nonnegative(targetHours);
    const dated = day(today) !== null && day(endDate) !== null && endDate >= today;
    const projections = rows.map(row => {
      const dueTimes = row.status === "due" ? 1 : 0;
      let byHours = 0, byDate = 0, unknown = row.status === "unknown" || row.partial;
      if (nonnegative(row.hours)) {
        if (start === null || end === null || end < start || (!dueTimes && row.remaining === null)) unknown = true;
        else {
          // An overdue service is performed once now, never charged for past missed intervals.
          const first = dueTimes ? round(start + Number(row.hours)) : row.nextHours;
          if (first <= end) {
            const n = Math.floor(round((end - first) / row.hours)) + 1;
            if (Number.isSafeInteger(n)) byHours = n;
            else unknown = true;
          }
        }
      }
      if (nonnegative(row.months)) {
        let date = dueTimes ? addMonths(today, Number(row.months)) : row.nextDate;
        if (!dated || !date) unknown = true;
        else while (date && date <= endDate) {
          byDate++;
          date = addMonths(date, Number(row.months));
        }
      }
      return { ...row, dueTimes, byHours, byDate, unknown };
    });
    const lookup = new Map(projections.map(row => [row.id, row]));
    return projections.map(row => {
      let byCount = 0, unknown = row.unknown;
      if (nonnegative(row.count)) {
        const source = lookup.get(row.source);
        if (!source || source.unknown || (!row.dueTimes && row.countDone === null)) unknown = true;
        else {
          const done = row.dueTimes ? 0 : row.countDone;
          byCount = Math.floor((done + source.dueTimes + Math.max(source.byHours, source.byDate)) / row.count);
        }
      }
      // Without a dated usage curve, count overlapping triggers once and flag the uncertainty.
      const triggers = [row.byHours, row.byDate, byCount];
      const overlap = triggers.filter(n => n > 0).length > 1;
      const futureTimes = Math.max(...triggers);
      return { ...row, byCount, futureTimes, times: row.dueTimes + futureTimes, unknown: unknown || overlap, overlap };
    });
  }

  R.servicePlan = { models: { GM64: { items, daily } }, evaluate, simulate };
})();
