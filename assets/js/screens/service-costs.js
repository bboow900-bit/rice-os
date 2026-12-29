(function () {
  "use strict";
  const R = window.RiceOS, U = R.utils;
  const categories = { parts: "部品代", oil: "オイル代", labor: "工賃", other: "その他", legacy: "旧記録（内訳不明）" };
  const known = n => String(n ?? "").trim() !== "" && Number.isFinite(Number(n));
  const yen = n => n.toLocaleString("ja-JP") + "円";
  const line = (label, value) => `<div class="gm-line"><span>${label}</span><strong>${value}</strong></div>`;

  function costsFor({ machine, book }) {
    const latest = [...new Map((book.records || []).map(r => [r.id, r])).values()];
    const imported = new Set(latest.map(r => r.legacyId || r.id));
    const records = latest.filter(r => !r.voided && !r.deleted);
    const legacy = R.state.maintenanceRecordsFor(machine.machineId)
      .filter(r => !imported.has(r.maintenanceId))
      .map(r => ({ date: r.date, costs: { legacy: r.cost } }));
    return { machine, readings: book.readings || [], records: records.concat(legacy) };
  }

  function summary({ machine, readings, records }, year) {
    const totals = { parts: 0, oil: 0, labor: 0, other: 0, legacy: 0 };
    let cumulative = 0;
    for (const record of records) {
      for (const key of Object.keys(totals)) {
        const n = record.costs?.[key];
        if (!known(n)) continue;
        cumulative += Number(n);
        if (record.date.startsWith(year + "-")) totals[key] += Number(n);
      }
    }
    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    // Only actual readings at the year boundaries support an annual hourly rate.
    const at = date => readings.filter(r => r.date === date && known(r.hours)).map(r => Number(r.hours));
    const start = Math.min(...at(year + "-01-01"));
    const end = Math.max(...at(year + "-12-31"));
    const hours = end > start ? end - start : null;
    return { machine, totals, total, cumulative, hours, rate: hours ? Math.round(total / hours) : null };
  }

  function costs(ctx) {
    const rows = ctx.books.map(costsFor);
    const current = ctx.today.slice(0, 4);
    const year = /^\d{4}$/.test(ctx.param) ? String(ctx.param) : current;
    const years = new Set([current, year, ...rows.flatMap(r => r.records.map(v => v.date.slice(0, 4)))]);
    const results = rows.map(row => summary(row, year));
    const selected = results.find(r => r.machine.machineId === ctx.machine.machineId) || summary(costsFor(ctx), year);
    return `<form data-gm-form="year" class="gm-actions">
      <label>集計年<select name="year">${[...years].sort().reverse().map(y => `<option value="${ctx.esc(y)}" ${y === year ? "selected" : ""}>${ctx.esc(y)}年</option>`).join("")}</select></label>
      <button class="secondary">表示</button></form>
      <div class="gm-box">${line(year + "年の維持費", yen(selected.total))}
      ${line("時間単価", selected.hours ? yen(selected.rate) + " / h" : "算出不可")}
      ${selected.hours ? "" : "<small>1月1日と12月31日の実測値と、年間の稼働時間が必要です。</small>"}
      ${line("全期間の累計", yen(selected.cumulative))}</div>
      <h3>${year}年の内訳</h3>${Object.entries(categories).map(([key, label]) => line(label, yen(selected.totals[key]))).join("")}
      <p>整備記録に入力した金額のみ集計します。稲作の年産別集計には含めません。</p>
      <h3>機械別の比較</h3>${results.map(r => line(ctx.esc(r.machine.name), yen(r.total))).join("")}
      <form data-gm-form="csv" class="gm-actions"><input type="hidden" name="csv" value="${year}">
        <button class="secondary">年間費用をCSV保存</button><button type="button" class="secondary" data-print>A4印刷</button></form>`;
  }

  function exportYear(ctx, year) {
    const rows = [["暦年", "機械ID", "機械名", ...Object.values(categories), "合計（円）", "時間単価（円/h）"]];
    for (const entry of ctx.books) {
      const r = summary(costsFor(entry), year);
      rows.push([year, r.machine.machineId, r.machine.name, ...Object.values(r.totals), r.total, r.rate ?? "算出不可"]);
    }
    const quote = v => '"' + String(v).replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""') + '"';
    U.download(`maintenance-${year}.csv`, "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  }

  function stock(ctx) {
    const rows = ctx.book.stock || [];
    return `<div class="gm-actions">${ctx.btn("＋ 消耗品を追加", "stock-edit")}</div>` + (rows.map(r => {
      const short = known(r.need) && known(r.qty) ? Math.max(0, Math.round((r.need - r.qty) * 1e6) / 1e6) : null;
      const quantity = n => known(n) ? ctx.esc(n) + ctx.esc(r.unit) : "未登録";
      return `<div class="gm-row"><div><strong>${ctx.esc(r.name)}</strong>
        <div>在庫 ${quantity(r.qty)} ／ 1回分 ${quantity(r.need)}</div>
        ${short === null ? "不足量未確定" : short ? "<strong>不足 " + quantity(short) + "</strong>" : "1回分あり"}
        ${known(r.price) ? "・単価 " + yen(Number(r.price)) : ""}
        ${/^https?:\/\//i.test(r.url) ? `<a href="${ctx.esc(r.url)}" target="_blank" rel="noopener noreferrer">購入先</a>` : ""}</div>
        ${ctx.btn("編集", "stock-edit", r.id)}</div>`;
    }).join("") || "<p>この機械の消耗品は未登録です。</p>");
  }

  function edit(ctx) {
    const row = (ctx.book.stock || []).find(r => r.id === ctx.param) || {};
    const field = (key, label, type = "text") => `<label>${label}<input type="${type}" name="${key}" value="${ctx.esc(row[key] ?? "")}"
      ${type === "number" ? 'min="0" step="any" inputmode="decimal"' : ""} ${key === "name" ? "required" : ""}></label>`;
    const items = ctx.items.slice();
    if (row.itemId && !items.some(i => i.id === row.itemId)) items.push({ id: row.itemId, name: "登録済みの項目（現在対象外）" });
    return `<form data-gm-form="stock-edit">
      ${field("name", "品名（必須）")}<label>整備項目<select name="itemId"><option value="">指定なし</option>
      ${items.map(i => `<option value="${ctx.esc(i.id)}" ${i.id === row.itemId ? "selected" : ""}>${ctx.esc(i.name)}</option>`).join("")}</select></label>
      ${field("qty", "現在の在庫", "number")}${field("unit", "単位（個・Lなど）")}${field("need", "1回の必要数", "number")}
      ${field("price", "単価（円）", "number")}${field("partNo", "純正品番")}${field("altNo", "互換品番")}${field("url", "購入先URL", "url")}
      <div class="gm-actions">${ctx.btn("取消", "stock")}<button class="primary">保存</button></div></form>`;
  }

  async function submit(form, ctx) {
    const values = Object.fromEntries(new FormData(form));
    if (values.year) return ctx.go("costs", values.year);
    if (values.csv) return exportYear(ctx, values.csv);
    const rows = [...(ctx.book.stock || [])];
    const index = rows.findIndex(r => r.id === ctx.param);
    if (ctx.param && index < 0) throw new Error("消耗品が見つかりません。一覧を開き直してください。");
    const old = rows[index] || { id: U.id("stock") };
    values.name = values.name.trim();
    if (!values.name) throw new Error("品名を入力してください。");
    if (values.url && !/^https?:\/\//i.test(values.url)) throw new Error("購入先は http または https のURLで入力してください。");
    for (const key of ["price", "qty", "need"]) {
      if (values[key] === "") continue;
      if (!known(values[key]) || Number(values[key]) < 0) throw new Error("単価・在庫・必要数は0以上で入力してください。");
      values[key] = Number(values[key]);
    }
    const next = { ...old, ...values };
    if (known(old.qty) && !known(next.qty)) throw new Error("登録済みの在庫がない場合は0を入力してください。");
    if (known(next.qty) && (!known(old.qty) || Number(old.qty) !== next.qty)) {
      next.moves = [...(old.moves || []), { date: ctx.today, delta: next.qty - Number(old.qty || 0) }];
    }
    rows[index < 0 ? rows.length : index] = next;
    await ctx.save({ ...ctx.book, stock: rows }, "stock");
  }

  R.serviceCosts = { render: (page, ctx) => ({ costs, stock, "stock-edit": edit })[page](ctx), submit };
})();
