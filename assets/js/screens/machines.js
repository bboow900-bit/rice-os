(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const state = RiceOS.state;
  const C = RiceOS.schema;
  let view = { mode: "list", machineId: "", maintenanceId: "", item: "", originScreen: "" };
  let formBaseline = "";
  function formState() {
    const form = root()?.querySelector("form");
    return form ? JSON.stringify([...new FormData(form).entries()]) : "";
  }
  function canLeave() {
    return !formState() || formState() === formBaseline || confirm("入力中の変更を取り消して戻りますか？");
  }

  const TEMPLATE_ITEMS = {
    "コンバイン": ["エンジンオイル", "冷却水", "刈刃", "こぎ胴・脱こく部", "チェーン・ベルト", "クローラー・走行部", "収穫後清掃・保管"],
    "トラクター": ["エンジンオイル", "作動油・ミッション油", "冷却水", "ロータリー爪", "PTO・給脂", "タイヤ・走行部", "バッテリー・灯火"],
    "田植機": ["植付爪・掻取部", "苗載台・レール", "株間・植付設定", "走行部・油脂", "箱施用機", "清掃・保管"],
    "草刈機": ["刈刃", "燃料・エンジンオイル", "エアフィルター", "プラグ", "防振・安全装置", "清掃"],
    "スパイダーモア": ["刈刃", "ベルト", "エンジンオイル", "走行ワイヤー・レバー", "車輪・駆動部", "清掃・草詰まり"],
    "乾燥機": ["燃焼部", "ベルト・搬送部", "掃除", "安全装置"],
    "籾摺機": ["ロール", "ベルト", "選別部", "掃除"],
    "その他": ["点検", "給脂", "清掃", "部品交換", "修理"]
  };
  const PRIMARY_ITEMS = {
    "コンバイン": ["エンジンオイル", "刈刃", "チェーン・ベルト", "収穫後清掃・保管"],
    "トラクター": ["エンジンオイル", "作動油・ミッション油", "ロータリー爪", "PTO・給脂"],
    "田植機": ["植付爪・掻取部", "苗載台・レール", "株間・植付設定", "走行部・油脂"],
    "草刈機": ["刈刃", "燃料・エンジンオイル", "エアフィルター", "プラグ"],
    "スパイダーモア": ["刈刃", "ベルト", "エンジンオイル", "走行ワイヤー・レバー"]
  };

  function root() { return U.$("machineMaintenanceRoot"); }
  function machine(id) { return state.machine && state.machine(id); }
  function fd(value) { return value ? U.fd(value) : "未記録"; }
  function shortDate(value) { return String(value || "").replace(/^\d{4}-0?/, "").replace("-", "/") || "-"; }
  function title(machineRow) { return [machineRow.maker, machineRow.name].filter(Boolean).join(" ") || "機械"; }
  function recent(record) { return state.maintenanceRecordsFor(record.machineId)[0] || null; }
  function escape(value) { return U.escapeHTML(String(value || "")); }

  function renderList() {
    const rows = state.machines({ includeRetired: true });
    const categories = [...new Set(rows.map(row => row.category || "その他"))];
    root().innerHTML = `
      <div class="screen-head machine-head machine-notebook-head">${view.originScreen ? '<button type="button" class="secondary icon-button" data-machine-exit aria-label="管理へ戻る">‹</button>' : ""}<div><h2>機械メンテナンス</h2></div></div>
      <div class="machine-list-actions"><button type="button" class="primary" data-machine-add>＋ 機械追加</button></div>
      <section class="machine-list" aria-label="登録済み機械">
        ${rows.length ? categories.map(category => `<section class="ui-record-group"><header class="ui-group-heading"><h3>${escape(category)}</h3><small>${rows.filter(row => (row.category || "その他") === category).length}台</small></header>${rows.filter(row => (row.category || "その他") === category).map((row) => {
          const last = recent(row);
          return `<button type="button" class="machine-card ${row.status === "使用停止" ? "retired" : ""}" data-machine-open="${escape(row.machineId)}">
            <span class="machine-card-icon" aria-hidden="true">${machineIcon(row.category)}</span>
            <span class="machine-card-main"><b>${escape(title(row))}</b><small>${escape([row.category, row.model].filter(Boolean).join(" / ") || "型式未登録")}</small><em>${last ? `最終整備 ${escape(fd(last.date))} / ${escape(last.item)}` : "整備記録はまだありません"}</em></span>
            <span class="machine-card-side"><strong>${row.meterHours ? `${escape(row.meterHours)}h` : ""}</strong><i>${row.status === "使用停止" ? "使用停止" : "›"}</i></span>
          </button>`;
        }).join("")}</section>`).join("") : `<div class="empty machine-empty"><b>登録済みの機械はありません</b><button type="button" class="primary" data-machine-add>機械を登録</button></div>`}
      </section>`;
  }

  function machineIcon(category) {
    const source = ({
      "コンバイン": "assets/images/menu-icons/harvest.png",
      "トラクター": "assets/images/light-icons/tractor-puddling.png",
      "田植機": "assets/images/light-icons/transplanter-light.png",
      "草刈機": "assets/images/light-icons/mowing-worker.png",
      "スパイダーモア": "assets/images/light-icons/mowing-worker.png",
      "乾燥機": "assets/images/light-icons/rice-sack.png",
      "籾摺機": "assets/images/light-icons/rice-sack.png"
    })[category] || "assets/images/light-icons/karte-notebook.png";
    return `<img src="${source}" alt="">`;
  }

  function renderDetail() {
    const row = machine(view.machineId);
    if (!row) { view = { mode: "list", machineId: "", maintenanceId: "" }; renderList(); return; }
    const records = state.maintenanceRecordsFor(row.machineId);
    const items = Array.from(new Set([...(TEMPLATE_ITEMS[row.category] || TEMPLATE_ITEMS["その他"]), ...(row.customItems || [])]));
    const primaryItems = PRIMARY_ITEMS[row.category] || items.slice(0, 4);
    const otherItems = items.filter(item => !primaryItems.includes(item));
    const itemButton = item => `<button type="button" data-maintenance-add="${escape(item)}">${escape(item)}</button>`;
    root().innerHTML = `
      <div class="screen-head machine-head machine-notebook-head"><button type="button" class="secondary icon-button" data-machine-back aria-label="機械一覧へ戻る">‹</button><div><h2>${escape(title(row))}</h2><small>${escape([row.category, row.model].filter(Boolean).join(" / ") || "型式未登録")}</small></div></div>
      <div class="machine-detail-actions"><button type="button" class="secondary" data-machine-edit="${escape(row.machineId)}">機械を編集</button></div>
      <section class="machine-status machine-notebook-section"><h3>機械の状態</h3><div class="machine-summary-card"><div class="machine-meter-main"><span>現在アワー</span><b>${row.meterHours ? `${escape(row.meterHours)}<small>h</small>` : "未記録"}</b></div><div class="machine-status-value"><span>状態</span><b>${escape(row.status || "使用中")}</b></div><div class="machine-record-count"><span>整備記録</span><b>${records.length}件</b></div></div></section>
      ${row.status !== "使用停止" ? `<section class="machine-items machine-notebook-section"><h3>整備を記録</h3><div class="machine-item-chips machine-primary-items">${primaryItems.map(itemButton).join("")}</div><details class="machine-other-items machine-notebook-fold"><summary>その他の整備項目</summary><div class="machine-item-chips">${otherItems.map(itemButton).join("")}</div><button type="button" class="secondary machine-add-custom" data-maintenance-add="">＋ 別の整備を記録</button></details></section>` : ""}
      <section class="machine-history machine-notebook-section"><div class="section-title compact"><div><h3>整備履歴</h3><span>${records.length}件</span></div></div>${records.length ? records.map((record) => `<button type="button" class="machine-history-row" data-maintenance-open="${escape(record.maintenanceId)}"><time>${escape(shortDate(record.date))}</time><span><b>${escape(record.item)}</b><small>${escape([record.kind, record.parts, record.meterHours ? `${record.meterHours}h` : "", record.cost !== "" && record.cost != null ? `${record.cost}円` : ""].filter(Boolean).join(" / ") || "内容未記入")}</small></span><i>›</i></button>`).join("") : '<p class="empty">整備記録はありません。</p>'}</section>
      <details class="machine-management-info machine-management-fold machine-notebook-fold"><summary>機械のメモ・管理情報</summary><dl><div><dt>購入年・日</dt><dd>${escape(row.purchasedAt) || "未登録"}</dd></div><div><dt>この機械だけの整備項目</dt><dd>${(row.customItems || []).map(escape).join(" / ") || "未登録"}</dd></div></dl>${row.memo ? `<p class="machine-memo">${escape(row.memo)}</p>` : ""}</details>
      ${row.status !== "使用停止" ? `<button type="button" class="text-danger machine-retire" data-machine-retire="${escape(row.machineId)}">この機械を使用停止にする</button>` : ""}`;
  }

  function renderMachineForm() {
    const row = view.machineId ? machine(view.machineId) : null;
    const categories = C.MACHINE_CATEGORIES || Object.keys(TEMPLATE_ITEMS);
    root().innerHTML = `
      <div class="screen-head machine-head machine-notebook-head"><button type="button" class="secondary icon-button" data-machine-back aria-label="戻る">‹</button><div><h2>${row ? "機械を編集" : "機械を登録"}</h2></div></div>
      <form id="machineForm" class="form-card machine-form">
        <section class="form-section machine-notebook-section"><h3>基本情報</h3><div class="form-grid dense inline-grid"><label>機械名<input name="name" required value="${escape(row && row.name)}" placeholder="例: SR75"></label><label>種類<select name="category">${categories.map((category) => `<option value="${escape(category)}" ${row && row.category === category ? "selected" : ""}>${escape(category)}</option>`).join("")}</select></label><label>メーカー<input name="maker" value="${escape(row && row.maker)}" placeholder="例: クボタ"></label><label>型式<input name="model" value="${escape(row && row.model)}" placeholder="例: SR75"></label><label>現在アワー<input name="meterHours" inputmode="decimal" value="${escape(row && row.meterHours)}" placeholder="例: 812"></label></div></section>
        <details class="form-section machine-notebook-fold"><summary>管理情報</summary><label>購入年・日<input name="purchasedAt" value="${escape(row && row.purchasedAt)}" placeholder="例: 2020"></label><label>この機械だけの整備項目<textarea name="customItems" placeholder="例: 排出オーガ&#10;1行に1項目">${escape(row && (row.customItems || []).join("\n"))}</textarea></label></details>
        <details class="form-section machine-notebook-fold machine-memo-fold"${row && row.memo ? " open" : ""}><summary>メモ</summary><label>メモ<textarea name="memo">${escape(row && row.memo)}</textarea></label></details>
        <div class="form-actions machine-form-actions"><button type="submit" class="primary">${row ? "変更を保存" : "機械を保存"}</button><button type="button" class="secondary" data-machine-back>取り消す</button></div></form>`;
  }

  function renderMaintenanceForm() {
    const row = machine(view.machineId);
    if (!row) { view = { mode: "list", machineId: "", maintenanceId: "" }; renderList(); return; }
    const record = view.maintenanceId ? state.maintenanceRecordsFor(row.machineId).find((item) => item.maintenanceId === view.maintenanceId) : null;
    const item = view.item || record && record.item || "";
    root().innerHTML = `
      <div class="screen-head machine-head machine-notebook-head"><button type="button" class="secondary icon-button" data-machine-detail-back aria-label="機械詳細へ戻る">‹</button><div><h2>${record ? "整備記録を編集" : "整備を記録"}</h2><small>${escape([title(row), row.category].filter(Boolean).join(" / "))}</small></div></div>
      <form id="maintenanceForm" class="form-card machine-form">
        <section class="form-section machine-notebook-section"><h3>整備内容</h3><div class="form-grid dense inline-grid"><label>実施日<input name="date" type="date" value="${escape(record && record.date || U.today())}" required></label><label>種別<select name="kind">${["点検", "給脂", "清掃", "交換", "修理"].map((kind) => `<option value="${kind}" ${record && record.kind === kind ? "selected" : ""}>${kind}</option>`).join("")}</select></label></div><label>項目<input name="item" required value="${escape(item)}" placeholder="例: エンジンオイル"></label></section>
        <section class="form-section machine-notebook-section"><h3>実施記録</h3><div class="form-grid dense inline-grid"><label>実施時アワー<input name="meterHours" inputmode="decimal" value="${escape(record ? record.meterHours : row.meterHours)}"></label><label>費用（円）<input name="cost" inputmode="numeric" value="${escape(record && record.cost)}"></label><label>部品・油脂<input name="parts" value="${escape(record && record.parts)}"></label><label>依頼先<input name="vendor" value="${escape(record && record.vendor)}"></label></div></section>
        <details class="form-section machine-notebook-fold machine-next-due"><summary>次回の目安</summary><div class="form-grid dense inline-grid"><label>次回目安日<input name="nextDueDate" type="date" value="${escape(record && record.nextDueDate)}"></label><label>次回目安アワー<input name="nextDueHours" inputmode="decimal" value="${escape(record && record.nextDueHours)}"></label></div></details>
        <details class="form-section machine-notebook-fold machine-memo-fold"${record && record.memo ? " open" : ""}><summary>メモ</summary><label>メモ<textarea name="memo">${escape(record && record.memo)}</textarea></label></details>
        <div class="form-actions machine-form-actions"><button type="submit" class="primary">${record ? "変更を保存" : "整備を保存"}</button><button type="button" class="secondary" data-machine-detail-back>取り消す</button>${record ? `<button type="button" class="danger" data-maintenance-delete="${escape(record.maintenanceId)}">この整備記録を削除</button>` : ""}</div></form>`;
  }

  function render() {
    if (!root()) return;
    if (view.mode === "detail") renderDetail();
    else if (view.mode === "machine-form") renderMachineForm();
    else if (view.mode === "maintenance-form") renderMaintenanceForm();
    else renderList();
    formBaseline = formState();
  }

  function open(machineId) { view = { ...view, mode: "detail", machineId, maintenanceId: "", item: "" }; render(); RiceOS.app && RiceOS.app.syncBackButton(); }
  function enter(originScreen) { view = { mode: "list", machineId: "", maintenanceId: "", item: "", originScreen: originScreen || "" }; render(); RiceOS.app && RiceOS.app.syncBackButton(); }
  function resetNavigation(clearOrigin) {
    view = {
      ...view,
      mode: "list",
      machineId: "",
      maintenanceId: "",
      item: "",
      originScreen: clearOrigin === false ? view.originScreen : ""
    };
  }
  function canHandleBack() { return view.mode !== "list" || Boolean(view.originScreen); }
  function handleBack() {
    if (!canLeave()) return true;
    if (view.mode === "maintenance-form" || view.mode === "machine-form" && view.machineId) {
      view.mode = "detail"; view.maintenanceId = ""; view.item = "";
    } else if (view.mode !== "list") {
      view.mode = "list"; view.machineId = ""; view.maintenanceId = ""; view.item = "";
    } else if (view.originScreen) {
      const origin = view.originScreen; resetNavigation(); RiceOS.app.show(origin); return true;
    } else return false;
    render(); RiceOS.app && RiceOS.app.syncBackButton(); return true;
  }

  function bind() {
    document.addEventListener("click", (event) => {
      const add = event.target.closest("[data-machine-add]");
      if (add) { view = { ...view, mode: "machine-form", machineId: "", maintenanceId: "", item: "" }; render(); RiceOS.app && RiceOS.app.syncBackButton(); return; }
      const openButton = event.target.closest("[data-machine-open]");
      if (openButton) { open(openButton.dataset.machineOpen); return; }
      const edit = event.target.closest("[data-machine-edit]");
      if (edit) { view.mode = "machine-form"; view.machineId = edit.dataset.machineEdit; render(); return; }
      const detailBack = event.target.closest("[data-machine-detail-back]");
      if (detailBack) { handleBack(); return; }
      const back = event.target.closest("[data-machine-back]");
      if (back) { handleBack(); return; }
      const exit = event.target.closest("[data-machine-exit]");
      if (exit) { handleBack(); return; }
      const maintenance = event.target.closest("[data-maintenance-add]");
      if (maintenance) { if (machine(view.machineId)?.status === "使用停止") return; view.mode = "maintenance-form"; view.maintenanceId = ""; view.item = maintenance.dataset.maintenanceAdd || ""; render(); return; }
      const maintenanceOpen = event.target.closest("[data-maintenance-open]");
      if (maintenanceOpen) { view.mode = "maintenance-form"; view.maintenanceId = maintenanceOpen.dataset.maintenanceOpen; view.item = ""; render(); return; }
      const retire = event.target.closest("[data-machine-retire]");
      if (retire && confirm("この機械を使用停止にしますか？\n整備履歴は削除されません。")) { if (state.retireMachine(retire.dataset.machineRetire)) render(); }
      const remove = event.target.closest("[data-maintenance-delete]");
      if (remove && confirm("この整備記録を削除しますか？")) {
        if (!state.deleteMaintenanceRecord(remove.dataset.maintenanceDelete)) return;
        view.mode = "detail"; view.maintenanceId = ""; view.item = ""; render();
      }
    });
    document.addEventListener("submit", (event) => {
      if (event.target.id === "machineForm") {
        event.preventDefault(); const form = new FormData(event.target);
        const machineId = state.saveMachine({ machineId: view.machineId, name: form.get("name"), category: form.get("category"), maker: form.get("maker"), model: form.get("model"), meterHours: form.get("meterHours"), purchasedAt: form.get("purchasedAt"), customItems: String(form.get("customItems") || "").split(/\r?\n/), memo: form.get("memo") });
        if (machineId) open(machineId);
      }
      if (event.target.id === "maintenanceForm") {
        event.preventDefault(); const form = new FormData(event.target);
        const id = state.saveMaintenanceRecord({ maintenanceId: view.maintenanceId, machineId: view.machineId, date: form.get("date"), kind: form.get("kind"), item: form.get("item"), meterHours: form.get("meterHours"), cost: form.get("cost"), parts: form.get("parts"), vendor: form.get("vendor"), nextDueDate: form.get("nextDueDate"), nextDueHours: form.get("nextDueHours"), memo: form.get("memo") });
        if (id) { view.mode = "detail"; view.maintenanceId = ""; view.item = ""; render(); }
      }
    });
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.machines = { render, bind, open, enter, resetNavigation, canHandleBack, handleBack, canLeave };
})();
