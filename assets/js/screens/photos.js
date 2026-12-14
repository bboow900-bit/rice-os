(function () {
  "use strict";
  const R = window.RiceOS = window.RiceOS || {}, U = R.utils, S = R.state;
  const view = { fieldId: "", year: U.today().slice(0, 4), mode: "list", logId: "", anchorId: "", detailOrigin: "list", compareOrigin: "list", listScroll: 0 };
  let bound = false, editingSession = null, restoreScroll = false;
  const root = () => U.$("screen-photos");
  const escape = value => U.escapeHTML(String(value ?? ""));
  const present = value => value !== undefined && value !== null && String(value).trim() !== "" && value !== "-";
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  const dateLabel = value => validDate(value) ? U.fd(value) : "日付未設定";
  const yearFor = log => validDate(log.date) ? log.date.slice(0, 4) : "unknown";
  function photoLogs() {
    return view.fieldId ? S.growthLogsFor(view.fieldId).filter(log => log.photoData || log.photo).slice()
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))) : [];
  }
  const findLog = id => photoLogs().find(log => log.logId === id);
  function photoHtml(log) {
    return log.photoData ? `<img class="photo-detail-image" src="${U.attr(log.photoData)}" alt="${U.attr(`${dateLabel(log.date)}の圃場写真`)}">` : `<div class="photo-placeholder">${escape(log.photo)}</div>`;
  }
  function card(log, featured = false) {
    return `<article class="photo-card${featured ? " photo-card-featured" : ""}"><button type="button" class="photo-card-open" data-photo-open="${U.attr(log.logId)}" aria-label="${U.attr(`${dateLabel(log.date)}の写真と記録を開く`)}">${photoHtml(log)}<span class="photo-card-body"><b>${escape(dateLabel(log.date))}</b><span>${escape(S.field(log.fieldId)?.name || "圃場未設定")}</span>${log.memo ? `<span class="photo-card-memo">${escape(log.memo)}</span>` : ""}<span aria-hidden="true">›</span></span></button></article>`;
  }
  function detailHtml(log) {
    const fields = [["panicleLengthMm", "幼穂長", "mm"], ["leafColorScore", "葉色", ""], ["leafColor", "葉色（記録）", ""], ["tillerCount", "分げつ", "本"], ["leafCount", "葉数", "枚"], ["plantHeightCm", "草丈", "cm"], ["weed", "雑草", ""], ["gas", "ガス", ""], ["water", "水", ""], ["observedStage", "観測した生育段階", ""]];
    const values = fields.filter(([key]) => present(log[key])).map(([key, label, unit]) => {
      const stages = R.agro?.SEASON_STAGES;
      const value = key === "observedStage" ? (stages?.find(stage => stage.key === log[key]) || stages?.find(stage => stage.legacyKey === log[key]))?.label || log[key] : log[key];
      return `<div><dt>${label}</dt><dd>${escape(value)}${unit ? `<small>${unit}</small>` : ""}</dd></div>`;
    }).join("");
    return `<article class="photo-record-detail">${photoHtml(log)}<h3 class="photo-detail-date">${escape(dateLabel(log.date))}</h3><section class="photo-detail-section"><h3>記録した内容</h3>${values ? `<dl class="photo-detail-facts">${values}</dl>` : '<p class="empty">観測値の記録はありません。</p>'}</section>${log.memo ? `<section class="photo-detail-section"><h3>メモ</h3><p class="photo-detail-memo">${escape(log.memo)}</p></section>` : ""}<button type="button" class="secondary photo-compare-link" data-photo-action="compare">前年の同時期と見比べる</button><div class="photo-detail-actions"><button type="button" class="primary" data-photo-action="edit-growth" data-id="${U.attr(log.logId)}">元の生育記録を編集</button><button type="button" class="secondary" data-photo-action="back">${view.detailOrigin === "compare" ? "比較に戻る" : "一覧に戻る"}</button></div></article>`;
  }
  function renderCompare() {
    const anchor = findLog(view.anchorId), anchored = anchor && validDate(anchor.date);
    const date = anchored ? anchor.date : U.today(), range = U.lastYearSamePeriod(date, 10);
    const rows = photoLogs().filter(log => validDate(log.date) && log.date >= range.start && log.date <= range.end).slice(0, 6);
    U.$("photoCompareRange").textContent = `${anchored ? `${dateLabel(date)}の写真を基準` : `今日（${dateLabel(date)}）を基準・比較できる写真の選択なし`} / 前年 ${dateLabel(range.start)}〜${dateLabel(range.end)}（前後10日）`;
    U.$("photoCompare").innerHTML = `${anchored ? `<section class="photo-compare-anchor"><h3>選択した写真</h3>${card(anchor, true)}</section>` : ""}<section class="photo-compare-previous"><h3>前年の同時期</h3>${rows.length ? rows.map(log => card(log)).join("") : '<div class="empty">同じ圃場の前年同時期の写真付き生育記録はありません。</div>'}</section>`;
    const back = root().querySelector('[data-photo-action="back-detail"]');
    if (back) back.textContent = view.compareOrigin === "detail" && anchor ? "写真の詳細に戻る" : "一覧に戻る";
  }
  function syncBack() { R.app?.syncBackButton?.(); }
  function rememberScroll() { if (view.mode === "list") view.listScroll = window.scrollY; }
  function render() {
    const host = root(), fieldSelect = U.$("photoField");
    if (!host || !fieldSelect) return;
    const fields = S.fields();
    if (!fields.some(field => field.fieldId === view.fieldId)) view.fieldId = fields[0]?.fieldId || "";
    U.setOptions(fieldSelect, fields.map(field => ({ value: field.fieldId, label: field.name })), view.fieldId);
    const selected = findLog(view.logId);
    const displayYear = view.mode === "detail" && selected ? yearFor(selected) : view.year;
    const rows = photoLogs(), years = [...new Set([U.today().slice(0, 4), view.year, ...rows.map(yearFor)])].sort((a, b) => b.localeCompare(a));
    if (U.$("photoYear")) U.setOptions(U.$("photoYear"), years.map(year => ({ value: year, label: year === "unknown" ? "日付未設定" : `${year}年` })), displayYear);

    if (view.mode === "detail" && !selected) { view.mode = "list"; view.logId = ""; restoreScroll = true; }
    host.dataset.photoView = view.mode;
    host.querySelector(".screen-head")?.classList.add("photo-notebook-head");
    if (U.$("photoTitle")) U.$("photoTitle").textContent = view.mode === "detail" ? "写真と記録" : view.mode === "compare" ? "前年と見比べる" : "写真の記録";
    if (U.$("photoContext")) U.$("photoContext").textContent = `${S.field(view.fieldId)?.name || "圃場未設定"} / ${displayYear === "unknown" ? "日付未設定" : `${displayYear}年`}`;
    host.querySelectorAll("button[data-photo-view]").forEach(tab => {
      const active = tab.dataset.photoView === (view.mode === "compare" ? "compare" : "list");
      tab.classList.toggle("active", active); tab.setAttribute("aria-pressed", String(active));
    });
    const timeline = U.$("photoTimeline"), detail = U.$("photoDetail"), compare = U.$("photoCompareSection") || U.$("photoCompare")?.closest(".section-band");
    const filtered = rows.filter(log => yearFor(log) === view.year);
    const monthKey = log => validDate(log.date) ? log.date.slice(0, 7) : "unknown";
    timeline.innerHTML = filtered.length ? [...new Set(filtered.map(monthKey))].map(month => {
      const logs = filtered.filter(log => monthKey(log) === month);
      return `<section class="ui-record-group photo-month"><header class="ui-group-heading"><h3>${month === "unknown" ? "日付未設定" : `${escape(month.slice(0, 4))}年${Number(month.slice(5))}月`}</h3><small>${logs.length}件</small></header><div class="ui-group-grid">${logs.map((log, index) => card(log, index === 0)).join("")}</div></section>`;
    }).join("") : `<div class="empty">${!fields.length ? "圃場が登録されていません。" : "この年度の写真付き生育記録はありません。"}</div>`;
    timeline.hidden = view.mode !== "list";
    timeline.classList.toggle("hidden", timeline.hidden);
    if (detail) { detail.hidden = view.mode !== "detail"; detail.classList.toggle("hidden", detail.hidden); detail.innerHTML = view.mode === "detail" && selected ? detailHtml(selected) : ""; }
    if (compare) { compare.hidden = view.mode !== "compare"; compare.classList.toggle("hidden", compare.hidden); }
    host.querySelectorAll('[data-photo-action="add"]').forEach(button => { button.hidden = view.mode !== "list"; button.disabled = !S.activeFields().some(field => field.fieldId === view.fieldId); });
    if (view.mode === "compare") renderCompare();
    if (restoreScroll && host.classList.contains("active")) {
      restoreScroll = false;
      requestAnimationFrame(() => { if (root()?.classList.contains("active") && view.mode === "list") window.scrollTo(0, view.listScroll); });
    }
    syncBack();
  }
  function canHandleBack() { return view.mode !== "list"; }
  function handleBack() {
    if (!canHandleBack()) return false;
    if (view.mode === "compare") {
      view.mode = view.compareOrigin === "detail" && findLog(view.anchorId) ? "detail" : "list";
      if (view.mode === "detail") { view.logId = view.anchorId; view.detailOrigin = "list"; }
    }
    else view.mode = view.detailOrigin === "compare" ? "compare" : "list";
    restoreScroll = view.mode === "list"; render(); if (!restoreScroll && view.mode !== "list") window.scrollTo(0, 0); return true;
  }
  function growthSnapshot() {
    const form = U.$("growthForm");
    return JSON.stringify({ controls: form ? Array.from(form.elements).filter(el => !["submit", "button", "reset"].includes(el.type)).map(el => [el.id, el.name, el.value, Boolean(el.checked)]) : [], photoData: U.$("gPhotoPreview")?.dataset.photoData || "" });
  }
  function canLeaveGrowth() {
    if (!editingSession) return true;
    if (growthSnapshot() !== editingSession.baseline && !confirm("入力中の変更を取り消して戻りますか？")) return false;
    editingSession = null; R.screens.growth.resetForm(); restoreScroll = view.mode === "list"; return true;
  }
  function finishGrowth(record) {
    if (!editingSession) return false;
    if (record) {
      view.fieldId = record.fieldId;
      view.year = yearFor(record);
      view.logId = record.logId || "";
      view.mode = findLog(view.logId) ? "detail" : "list";
      view.detailOrigin = "list"; view.anchorId = ""; view.listScroll = 0;
    }
    editingSession = null; restoreScroll = view.mode === "list"; R.app.show("photos"); return true;
  }
  function openGrowth(id) {
    const growth = R.screens.growth;
    if (!growth || (id && !findLog(id)) || !view.fieldId || (!id && !S.activeFields().some(field => field.fieldId === view.fieldId))) { render(); return; }
    rememberScroll(); R.app.openInput("growth", "photos", { nested: true });
    if (id) growth.editLog(id); else { growth.resetForm(); growth.prefillField(view.fieldId); }
    editingSession = { baseline: growthSnapshot() };
  }
  function bind() {
    const host = root(); if (!host || bound) return; bound = true;
    host.addEventListener("change", event => {
      if (!["photoField", "photoYear"].includes(event.target.id)) return;
      if (event.target.id === "photoField") view.fieldId = event.target.value; else view.year = event.target.value;
      view.mode = "list"; view.logId = ""; view.anchorId = ""; view.listScroll = 0; render();
    });
    host.addEventListener("click", event => {
      const tab = event.target.closest("button[data-photo-view]"), opener = event.target.closest("[data-photo-open]"), action = event.target.closest("[data-photo-action]");
      if (opener) {
        if (!findLog(opener.dataset.photoOpen)) { render(); return; }
        rememberScroll(); view.detailOrigin = view.mode === "compare" ? "compare" : "list";
        view.logId = opener.dataset.photoOpen; view.mode = "detail"; render(); window.scrollTo(0, 0);
      } else if (tab || action?.dataset.photoAction === "compare") {
        rememberScroll();
        if (tab?.dataset.photoView === "list") { view.mode = "list"; restoreScroll = true; }
        else {
          if (view.mode !== "compare" && !(view.mode === "detail" && view.detailOrigin === "compare")) {
            view.compareOrigin = view.mode === "detail" ? "detail" : "list"; view.anchorId = view.logId;
          }
          view.mode = "compare";
        }
        render(); if (view.mode === "compare") window.scrollTo(0, 0);
      } else if (action) {
        if (["back", "back-detail"].includes(action.dataset.photoAction)) handleBack();
        else if (action.dataset.photoAction === "edit-growth") openGrowth(action.dataset.id);
        else if (action.dataset.photoAction === "add") openGrowth("");
      }
    });
  }
  R.screens = R.screens || {};
  R.screens.photos = { render, bind, canHandleBack, handleBack, canLeaveGrowth, onGrowthSaved: finishGrowth, onGrowthDeleted: finishGrowth };
})();
