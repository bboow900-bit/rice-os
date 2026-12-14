(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const state = RiceOS.state;
  let bulkFieldIds = [];
  let focusedTypeKey = "";
  let pendingWaterSchedule = null;
  let manualWaterEndEdited = false;
  let view = "input";
  let ledgerTypeKey = "";
  let ledgerYear = U.today().slice(0, 4);
  let ledgerTarget = "all";
  let inputFromLedger = false;
  let editFromLedger = false;
  let selectedHistory = null;
  let editBaseline = "";
  let bound = false;
  let otherTypesOpen = false;
  let ledgerVisited = false;

  function notifyView() { window.dispatchEvent(new CustomEvent("riceos:navigationchange")); }
  function showNode(node, show) {
    if (!node) return;
    node.hidden = !show;
    node.classList.toggle("hidden", !show);
  }
  function ensureLedger() {
    const root = U.$("screen-irrigation");
    if (!root || U.$("waterLedgerToolbar")) return;
    (root.querySelector(".water-view-tabs") || root.querySelector(".screen-head")).insertAdjacentHTML("afterend", '<div id="waterLedgerToolbar"></div><div id="waterLedgerDetail" class="water-history hidden" hidden></div>');
    U.$("waterEditForm").insertAdjacentHTML("beforeend", '<button type="button" class="secondary" data-water-cancel-edit>取り消す</button>');
    U.$("waterEditForm").insertAdjacentHTML("beforeend", '<button type="button" class="danger" id="waterDeleteButton" data-water-delete hidden>この記録を削除</button>');
  }
  function applyView() {
    const root = U.$("screen-irrigation");
    if (!root || !root.dataset || typeof root.querySelector !== "function") return;
    root.dataset.waterView = view;
    const heading = U.$("waterHeading");
    if (heading) heading.textContent = view === "input" ? "水管理を記録" : view === "edit" ? "水管理を編集" : "水管理の履歴";
    root.querySelectorAll("[data-water-view-select]").forEach(button => {
      const selected = button.dataset.waterViewSelect === (view === "input" ? "input" : "list");
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    showNode(root.querySelector(".water-management-target"), view === "input");
    showNode(U.$("waterFlowChart"), view === "input");
    showNode(U.$("waterCurrentStatus"), view === "input");
    showNode(root.querySelector(".water-action-section"), view === "input");
    showNode(document.querySelector('[data-action="reset-irrigation"]'), view === "input");
    showNode(U.$("waterEditSection"), view === "edit");
    showNode(U.$("waterHistory"), view === "list");
    showNode(U.$("waterLedgerDetail"), view === "detail");
    showNode(U.$("waterLedgerToolbar"), view !== "input" || inputFromLedger);
    showNode(U.$("waterReferenceSection"), view === "input");
    const type = U.$("waterEditType").value;
    const record = type === "dry" ? state.data().dryPeriods.find(item => item.dryPeriodId === U.$("waterEditId").value)
      : state.data().irrigations.find(item => item.irrigationId === U.$("waterEditId").value);
    if (U.$("waterEditContext")) U.$("waterEditContext").textContent = `${state.field(U.$("waterEditField").value)?.name || "圃場"} / ${type === "dry" ? "中干し" : type === "legacy" ? "以前の水管理" : record?.method || "水管理"}`;
    showNode(U.$("waterDeleteButton"), view === "edit" && type !== "legacy" && Boolean(record));
    const movementType = record && WATER_TYPES.find(item => item.method === record.method);
    const movementContent = U.$("waterEditMovementContent");
    if (movementContent) movementContent.innerHTML = supportsMovement(movementType) ? renderMovementTimeline(movementType, record, record.actualEndDate || U.today(), true) : "";
    showNode(U.$("waterEditMovements"), view === "edit" && Boolean(movementContent?.innerHTML));
  }

  function selectView(next) {
    if (next !== "input" && next !== "list") return;
    if (view === next) return;
    if (view === "edit" && editValues() !== editBaseline && !confirm("入力中の変更を取り消して表示を切り替えますか？")) return;
    if (next === "list" && !ledgerVisited) {
      ledgerYear = cropYear(U.$("waterDate").value || U.today());
      ledgerTarget = bulkFieldIds.length > 1 ? "all" : U.$("waterTargetMode").value === "group" ? `group:${U.$("waterGroup").value}` : `field:${U.$("waterField").value}`;
      ledgerVisited = true;
    }
    if (view === "edit") resetEdit();
    view = next;
    inputFromLedger = next === "input";
    render(); notifyView();
  }
  function ledgerFields() {
    if (ledgerTarget.startsWith("field:")) return state.fields().filter(f => f.fieldId === ledgerTarget.slice(6));
    if (ledgerTarget.startsWith("group:")) return state.fields().filter(f => f.fieldGroupId === ledgerTarget.slice(6));
    return state.fields();
  }
  function renderLedgerToolbar() {
    const host = U.$("waterLedgerToolbar"); if (!host) return;
    if (view !== "list") {
      host.innerHTML = "";
      return;
    }
    const years = [...new Set([U.today().slice(0, 4), ledgerYear, ...[...(state.data().dryPeriods || []), ...(state.data().irrigations || []), ...(state.data().fieldWorks || [])].map(r => String(r.season || r.startDate || r.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y))])].sort((a, b) => Number(b) - Number(a));
    const option = (value, text, selected) => `<option value="${U.attr(value)}"${value === selected ? " selected" : ""}>${U.escapeHTML(value === "all" && text === "all年" ? "全年度" : text)}</option>`;
    host.innerHTML = `<div class="form-actions"><button type="button" class="primary" data-water-ledger-new>水管理を記録</button></div><div class="form-grid dense"><label>実施年度<select data-water-ledger-year>${years.map(y => option(y, `${y}年`, ledgerYear)).join("")}</select></label><label>対象<select data-water-ledger-target>${option("all", "すべての圃場", ledgerTarget)}${state.fieldGroups().map(g => option(`group:${g.fieldGroupId}`, `${g.name}グループ`, ledgerTarget)).join("")}${state.fields().map(f => option(`field:${f.fieldId}`, f.name, ledgerTarget)).join("")}</select></label><label>水管理の種類<select data-water-ledger-type>${option("", "すべて", ledgerTypeKey)}${WATER_TYPES.map(t => option(t.key, t.label, ledgerTypeKey)).join("")}</select></label></div>`;
  }
  function historySelection(type, id, fieldId, legacyKey) { return { type, id, fieldId, legacyKey }; }
  function selectedPeriod() {
    if (!selectedHistory) return null;
    const rows = selectedHistory.type === "legacy" ? legacyHistory(ledgerFields(), ledgerYear) : allHistory(ledgerFields(), ledgerYear);
    return rows.find(r => selectedHistory.type === "legacy" ? r.fieldId === selectedHistory.fieldId && r.legacyKey === selectedHistory.legacyKey : r.editType === selectedHistory.type && r.editId === selectedHistory.id) || null;
  }
  function renderLedgerDetail() {
    const host = U.$("waterLedgerDetail"), item = selectedPeriod();
    if (!host) return;
    if (!item) { host.innerHTML = '<p class="empty">この履歴は見つかりません。一覧から確認してください。</p>'; return; }
    const legacy = selectedHistory.type === "legacy", type = typeForKey(item.kind);
    const start = item.startDate || item.date || "", end = item.actualEndDate || "";
    const duration = start && end ? U.daysBetween(start, end) : "";
    const elapsed = start && !end ? U.daysBetween(start, U.today()) : duration;
    host.innerHTML = `<p class="water-notebook-context">${ledgerYear === "all" ? "全年度" : `${U.escapeHTML(ledgerYear)}年`} / ${U.escapeHTML(state.field(item.fieldId)?.name || "圃場未登録")}</p>
      <section class="water-detail-period"><h3>${U.escapeHTML(item.label || "水管理")} <small>${legacy ? "照合候補" : item.planned ? "予定" : end ? "完了" : "継続中"}</small></h3>
      <dl class="water-detail-facts"><div><dt>${item.planned ? "開始予定" : "開始日"}</dt><dd>${U.escapeHTML(start ? U.fd(start) : "開始日未確認")}</dd></div><div><dt>${item.planned ? "終了予定" : "終了日"}</dt><dd>${U.escapeHTML(end ? U.fd(end) : item.planned ? "未登録" : "継続中")}</dd></div>${!item.planned && Number.isFinite(elapsed) && elapsed >= 0 ? `<div><dt>${end ? "期間" : "経過"}</dt><dd>${U.escapeHTML(String(elapsed))}日</dd></div>` : ""}</dl></section>
      ${supportsMovement(type) && item.raw ? renderMovementTimeline(type, item.raw, end || U.today(), true) : ""}
      <section class="water-detail-memo"><h3>メモ</h3><p>${U.escapeHTML(item.raw?.memo || "メモはありません")}</p></section>
      ${legacy ? '<p class="muted">元の作業記録は変更しません。日付を確認したものだけ専用履歴へ引き継ぎます。</p>' : ""}
      ${item.raw?.harvestAutoEnd?.blocked ? '<p class="water-edit-guide">収穫後の水の動きがあります。期間と日付を確認してください。</p>' : ""}
      <div class="form-actions"><button type="button" class="primary" data-water-edit="${legacy ? "legacy" : U.attr(item.editType)}" data-id="${U.attr(item.editId || "")}" data-water-field="${U.attr(item.fieldId)}" data-water-legacy-key="${U.attr(item.legacyKey || "")}">${legacy ? "日付を確認して引き継ぐ" : "この履歴を編集"}</button><button type="button" class="secondary" data-water-ledger-back>一覧に戻る</button></div>`;
  }
  function editValues() { return JSON.stringify(["waterEditType", "waterEditId", "waterEditField", "waterEditStart", "waterEditEnd", "waterEditMemo"].map(id => U.$(id).value)); }
  function enterLedger(typeKey = "", options = {}) {
    ensureLedger(); resetEdit(); bulkFieldIds = []; pendingWaterSchedule = null;
    ledgerTypeKey = typeForKey(typeKey) ? typeKey : "";
    ledgerYear = U.today().slice(0, 4); ledgerTarget = "all"; selectedHistory = null; inputFromLedger = false; view = "list";
    if (options && (options.year === "all" || /^\d{4}$/.test(String(options.year || "")))) ledgerYear = String(options.year);
    if (options?.fieldId && state.field(options.fieldId)) ledgerTarget = `field:${options.fieldId}`;
    ledgerVisited = true;
    render(); notifyView();
  }
  function finishEdit(type, id, record) {
    const returnToLedger = editFromLedger;
    resetEdit();
    if (returnToLedger) {
      ledgerYear = cropYear(record.startDate || record.date);
      selectedHistory = historySelection(type, id, record.fieldId, "");
      view = "detail";
    } else view = "input";
    render(); notifyView();
  }
  function cancelEdit() {
    const returnToLedger = editFromLedger;
    resetEdit(); view = returnToLedger ? "detail" : "input";
    render(); notifyView();
    return returnToLedger;
  }
  function canHandleBack() { return view === "detail" || view === "edit" || view === "input" && inputFromLedger; }
  function handleBack() {
    if (view === "edit") {
      if (editValues() !== editBaseline && !confirm("入力中の変更を取り消して戻りますか？")) return true;
      return cancelEdit();
    }
    if (view === "detail" || view === "input" && inputFromLedger) { resetEdit(); view = "list"; render(); notifyView(); return true; }
    return false;
  }

  const ROAD = [
    { key: "establishment", label: "移植・活着", water: "deep", waterLabel: "深水" },
    { key: "tillering", label: "有効分げつ", water: "shallow", waterLabel: "浅水" },
    { key: "maximumTillering", label: "無効分げつ", water: "dry", waterLabel: "中干し" },
    { key: "panicle", label: "幼穂形成", water: "intermittent", waterLabel: "間断" },
    { key: "booting", label: "穂ばらみ", water: "deep", waterLabel: "深水" },
    { key: "heading", label: "出穂", water: "deep", waterLabel: "深水" },
    { key: "ripening", label: "登熟・収穫前", water: "intermittent", waterLabel: "間断・落水" }
  ];

  const WATER_TYPES = [
    { key: "dry", label: "中干し", source: "dry", tone: "dry", icon: "☀", target: (field) => field.drainageTargetDays || "" },
    { key: "intermittent", label: "間断灌水", source: "irrigation", method: "間断灌水", tone: "intermittent", icon: "〰", target: (field) => field.intermittentIntervalDays || "" },
    { key: "saturated", label: "飽水管理", source: "irrigation", method: "飽水管理", tone: "saturated", icon: "◒", target: () => "" },
    { key: "deep", label: "深水管理", source: "irrigation", method: "深水管理", tone: "deep", icon: "≋", target: () => "" },
    { key: "drain", label: "稲刈り前の落水", source: "irrigation", method: "稲刈り前の落水", tone: "drain", icon: "⌇", target: () => "" }
  ];

  const WATER_MOVEMENT_TYPES = {
    intermittent: {
      flood: { label: "入水", activeLabel: "入水中", actionLabel: "入水スタート" },
      drain: { label: "落水", activeLabel: "落水中", actionLabel: "落水スタート" },
      wait: { label: "入水待ち", activeLabel: "入水待ち", actionLabel: "水が切れた・入水待ち" }
    },
    saturated: {
      flood: { label: "給水・飽水", activeLabel: "飽水中", actionLabel: "給水・飽水を開始" },
      drain: { label: "自然落水", activeLabel: "自然落水中", actionLabel: "自然落水へ" },
      wait: { label: "給水待ち", activeLabel: "給水待ち", actionLabel: "水が切れた・給水待ち" }
    }
  };

  function cropYear(date) {
    return String(date || U.today()).slice(0, 4);
  }

  function firstFieldId() {
    const field = state.activeFields()[0] || state.fields()[0];
    return field ? field.fieldId : "";
  }

  function groupName(field) {
    const group = state.groupForField ? state.groupForField(field) : null;
    return group ? group.name : "";
  }

  function groups() {
    return state.groupedFields({ includeUnassigned: false });
  }

  function targetFields() {
    if (bulkFieldIds.length) {
      const ids = new Set(bulkFieldIds);
      return state.activeFields().filter((field) => ids.has(field.fieldId));
    }
    const selected = state.field(U.$("waterField").value);
    if (U.$("waterTargetMode").value !== "group") return selected ? [selected] : [];
    const group = groups().find((item) => item.fieldGroupId === U.$("waterGroup").value);
    return group ? group.fields : [];
  }

  function targetLabel() {
    if (bulkFieldIds.length) {
      const fields = targetFields();
      return fields.length > 1 ? `${fields[0].name}ほか` : fields[0]?.name || "圃場";
    }
    if (U.$("waterTargetMode").value === "group") return `${state.fieldGroup(U.$("waterGroup").value)?.name || "圃場"}グループ`;
    return state.field(U.$("waterField").value)?.name || "圃場";
  }

  function irrigationRows(fieldId, date) {
    return resolvedRows(fieldId, date).filter((item) => ["intermittent", "saturated", "deep", "drain"].includes(item.kind));
  }

  function dryRows(fieldId, date) {
    return resolvedRows(fieldId, date).filter((item) => item.kind === "dry");
  }

  // Keep storage unchanged. All screens read the same derived records while
  // direct and legacy sources remain separate until the user explicitly adopts one.
  function resolvedRows(fieldId, date) {
    if (!state.resolvedWaterPeriodsFor) return [];
    return state.resolvedWaterPeriodsFor(fieldId, {
      year: cropYear(date),
      throughDate: date,
      includePlanned: true,
      forDisplay: false
    });
  }

  function activeRow(rows, method, date) {
    return rows.filter((item) => !item.planned
      && (!method || item.method === method) && item.startDate && (!item.actualEndDate || String(item.actualEndDate) > String(date))).at(-1) || null;
  }

  function typeForKey(key) {
    return WATER_TYPES.find((item) => item.key === key) || null;
  }

  function typeRows(field, type, date) {
    return (type.source === "dry" ? dryRows(field.fieldId, date) : irrigationRows(field.fieldId, date))
      .filter((item) => item.kind === type.key);
  }

  function activePeriod(field, type, date) {
    const rows = typeRows(field, type, date);
    return activeRow(rows, "", date);
  }

  function waterState(field, date) {
    if (RiceOS.agro && RiceOS.agro.managementStatus) {
      const current = RiceOS.agro.managementStatus(field, date);
      const type = typeForKey({
        drying: "dry", dryCompleted: "dry",
        intermittentCompleted: "intermittent",
        saturatedCompleted: "saturated",
        saturated: "saturated",
        deepWater: "deep", deepCompleted: "deep",
        draining: "drain", drainCompleted: "drain"
      }[current.key] || current.key);
      const item = type ? typeRows(field, type, date).at(-1) || null : null;
      return { key: type ? type.key : (current.key === "overlap" ? "overlap" : "waiting"), label: current.label, item, detail: current.detail || "" };
    }
    const active = WATER_TYPES.map((type) => ({ type, item: activePeriod(field, type, date) }))
      .filter((row) => row.item)
      .sort((a, b) => String(a.item.startDate || a.item.date).localeCompare(String(b.item.startDate || b.item.date)));
    if (active.length) {
      const latest = active.at(-1);
      return { key: latest.type.key, label: `${latest.type.label}中`, item: latest.item };
    }
    return { key: "waiting", label: "水管理を記録", item: null };
  }

  function currentStage(field, date) {
    const result = RiceOS.agro && RiceOS.agro.seasonStageForField ? RiceOS.agro.seasonStageForField(field, date) : null;
    return result && result.current ? {
      key: result.current.key || "",
      label: result.current.label,
      certainty: result.certainty || "推定",
      image: result.current.image || 1
    } : { key: "", label: "生育記録待ち", certainty: "記録待ち", image: 1 };
  }

  function roadIndex(stageKey) {
    if (/establishment/.test(stageKey)) return 0;
    if (/earlyTillering|peakTillering/.test(stageKey)) return 1;
    if (/maximumTillering/.test(stageKey)) return 2;
    if (/panicleInitiation|meiosis/.test(stageKey)) return 3;
    if (/booting/.test(stageKey)) return 4;
    if (/heading|fullHeading/.test(stageKey)) return 5;
    if (/ripening|yellowRipening|maturity/.test(stageKey)) return 6;
    return -1;
  }

  function waterDays(stateRow, date) {
    const item = stateRow && stateRow.item;
    if (!item || !item.startDate) return "記録待ち";
    if (item.actualEndDate && String(item.actualEndDate) <= String(date)) {
      const days = U.daysBetween(item.startDate, item.actualEndDate);
      const afterDays = U.daysBetween(item.actualEndDate, date);
      if (days === "") return "完了";
      return afterDays > 0 ? `実績 ${days}日 / 完了から ${afterDays}日` : `実績 ${days}日`;
    }
    const days = U.daysBetween(item.startDate, date);
    return days === "" ? "開始日" : `開始から ${days}日`;
  }

  function currentWaterRoadIndex(stageIndex, waterKey) {
    if (waterKey === "dry") return 2;
    if (waterKey === "saturated") return stageIndex >= 5 ? 5 : 4;
    if (waterKey === "deep") return stageIndex >= 5 ? 5 : 4;
    if (waterKey === "intermittent") return stageIndex >= 6 ? 6 : 3;
    if (waterKey === "drain") return 6;
    if (waterKey === "afterDry") return 3;
    return -1;
  }

  function panicleHeadingFacts(field, date) {
    const year = cropYear(date);
    const logs = state.growthLogsFor(field.fieldId, year)
      .filter((row) => !date || String(row.date || "") <= String(date));
    const panicle = logs.filter((row) => U.number(row.panicleLengthMm, 0) > 0).at(-1);
    const heading = logs.filter((row) => row.headingObserved).at(-1);
    return [panicle ? `幼穂 ${panicle.panicleLengthMm}mm` : "", heading ? `出穂 ${U.fd(heading.date)}` : ""].filter(Boolean);
  }

  function renderOptions() {
    U.setOptions(U.$("waterField"), state.activeFields().map((field) => ({ value: field.fieldId, label: field.name })), U.$("waterField").value || firstFieldId());
    const list = groups();
    U.setOptions(U.$("waterGroup"), list.map((group) => ({ value: group.fieldGroupId, label: `${group.name}グループ (${group.fields.length}圃場)` })), U.$("waterGroup").value || list[0]?.fieldGroupId || "");
    const groupMode = U.$("waterTargetMode").value === "group";
    U.$("waterGroupLabel").classList.toggle("hidden", !groupMode);
    U.$("waterFieldLabel").classList.toggle("hidden", groupMode);
    const fields = targetFields();
    U.$("waterTargetNotice").textContent = fields.length
      ? `${targetLabel()}の${fields.length}圃場へ、同じ日付で水管理を記録します。`
      : "圃場または圃場グループを選択してください。";
  }

  function renderFlowChart() {
    const fields = targetFields();
    const date = U.$("waterDate").value || U.today();
    const states = fields.map((field) => waterState(field, date));
    const current = states.length && states.every((state) => state.key === states[0].key) ? states[0].key : "mixed";
    const stageRows = fields.map((field) => currentStage(field, date));
    const stageMatches = stageRows.length && stageRows.every((item) => item.key === stageRows[0].key);
    const stage = stageMatches ? stageRows[0] : {
      key: "",
      label: fields.length > 1 ? "圃場ごとに生育段階が異なります" : "生育記録待ち",
      certainty: fields.length > 1 ? "個別確認" : "記録待ち",
      image: fields.length > 1 ? 4 : 1
    };
    const stageIndex = roadIndex(stage.key);
    const activeState = current === "mixed" ? null : states[0];
    const waterIndex = stageMatches ? currentWaterRoadIndex(stageIndex, current) : -1;
    const facts = fields[0] ? panicleHeadingFacts(fields[0], date) : [];
    const waterSummary = current === "mixed"
      ? "圃場ごとに水管理の状態が異なります"
      : current === "overlap"
        ? `${activeState?.label || "水管理の記録を確認"}${activeState?.detail ? ` ・ ${activeState.detail}` : ""}`
        : `${activeState?.label || "水管理を記録"} ・ ${waterDays(activeState, date)}`;
    const waterFact = current === "mixed"
      ? "実績は圃場ごとに確認"
      : current === "overlap"
        ? "重なった期間を確認"
        : waterDays(activeState, date);
    U.$("waterFlowChart").innerHTML = `
      <section class="water-flow-card ${U.attr(current)}">
        <div class="water-flow-head"><div><span>今年の水管理工程</span><b>${U.escapeHTML(targetLabel())}</b></div><strong>${U.escapeHTML(stage.certainty)}</strong></div>
        <div class="water-now-summary">
          <img src="assets/images/rice-stages/rice-paddy-tile-${String(stage.image).padStart(2, "0")}.png" alt="">
          <div><span>いまここ</span><b>${U.escapeHTML(stage.label)}</b><small>${U.escapeHTML(waterSummary)}</small></div>
        </div>
        <div class="water-road-caption"><span>生育の流れ</span><small>現在地を緑の目印で表示</small></div>
        <div class="water-stage-road">${ROAD.map((step, index) => `<span class="${index === stageIndex ? "current" : ""}"><i>${index === stageIndex ? "●" : ""}</i><b>${U.escapeHTML(step.label)}</b></span>`).join("")}</div>
        <div class="water-road-caption"><span>水管理の目安</span><small>色帯は工程の目安、濃色は実績</small></div>
        <div class="water-flow-road image-style">${ROAD.map((step, index) => `<span class="${U.attr(step.water)} ${index === waterIndex ? "actual" : ""}"><i>${index === waterIndex ? "●" : ""}</i><b>${U.escapeHTML(step.waterLabel)}</b></span>`).join("")}</div>
        <div class="water-flow-facts"><span>${U.escapeHTML(waterFact)}</span>${facts.slice(0, 1).map((fact) => `<span>${U.escapeHTML(fact)}</span>`).join("")}</div>
      </section>
    `;
  }

  function typeActiveFields(type, date) {
    return targetFields().filter((field) => activePeriod(field, type, date));
  }

  function typePeriodSummary(type, date) {
    const fields = targetFields();
    const active = typeActiveFields(type, date);
    const rows = fields.flatMap((field) => typeRows(field, type, date).map((item) => ({ field, item })));
    const latest = rows.slice().sort((a, b) => String(b.item.startDate || b.item.date).localeCompare(String(a.item.startDate || a.item.date)))[0] || null;
    return { fields, active, rows, latest };
  }

  function pendingSchedule(fieldId, type, phase, date) {
    return (state.data().schedules || []).find((item) => item.recordKind === "water"
      && item.waterKind === type.key
      && item.waterPhase === phase
      && item.date === date
      && (item.fieldIds || []).length === 1
      && item.fieldIds[0] === fieldId
      && !item.completedAt
      && !item.completedByWaterPeriodId) || null;
  }

  function stageText(field, date) {
    if (!field || !date) return "生育記録待ち";
    const stage = currentStage(field, date);
    return `${stage.label} (${stage.certainty})`;
  }

  function periodDays(item, date) {
    if (!item || !item.startDate) return "";
    const end = item.actualEndDate || date;
    const days = U.daysBetween(item.startDate, end);
    return days === "" ? "" : `${days}日`;
  }

  function supportsMovement(type) {
    return type && (type.key === "intermittent" || type.key === "saturated");
  }

  function movementDefinition(type, phase) {
    return supportsMovement(type) ? WATER_MOVEMENT_TYPES[type.key][phase] || null : null;
  }

  function movementLabel(type, phase) {
    return movementDefinition(type, phase)?.label || "水の動き";
  }

  function movementStatus(type, phase) {
    return movementDefinition(type, phase)?.activeLabel || "水の動きを記録";
  }

  function movementRows(record) {
    return Array.isArray(record && record.waterMovements) ? record.waterMovements.slice()
      .filter((item) => item && item.startDate)
      .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))) : [];
  }

  function openMovement(record) {
    return movementRows(record).filter((item) => !item.endDate).at(-1) || null;
  }

  function initialMovements(type, date) {
    return supportsMovement(type) ? [{ movementId: U.id("water-movement", date), phase: "flood", startDate: date, endDate: "", createdAt: U.now(), updatedAt: U.now() }] : [];
  }

  function movementSummary(type, record, date) {
    const movements = movementRows(record);
    const active = openMovement(record);
    if (!movements.length) return "水の動きは未記録";
    const elapsed = active ? U.daysBetween(active.startDate, date) : "";
    return `${movementLabel(type, active ? active.phase : movements.at(-1).phase)}${active ? `中${elapsed === "" ? "" : ` ${Math.max(0, Number(elapsed)) + 1}日目`}` : "を記録済み"} / ${movements.length}区間`;
  }

  function renderMovementTimeline(type, record, date, expanded = false) {
    const timeline = RiceOS.agro && RiceOS.agro.waterMovementTimeline
      ? RiceOS.agro.waterMovementTimeline(record, { asOf: date })
      : null;
    if (!timeline || !timeline.segments.length) return "";
    const label = (phase) => movementLabel(type, phase);
    const shortDate = value => {
      const parsed = new Date(`${value}T00:00:00`);
      return Number.isNaN(parsed.getTime()) ? "日付未確認" : U.dateYear(value) === U.dateYear(timeline.segments[0].startDate) ? `${parsed.getMonth() + 1}/${parsed.getDate()}` : U.fd(value);
    };
    const summary = `${label("flood")} ${timeline.flood.count}回・計${timeline.flood.days}日 / ${label("drain")} ${timeline.drain.count}回・計${timeline.drain.days}日${timeline.wait.count ? ` / ${label("wait")} ${timeline.wait.count}回・計${timeline.wait.days}日` : ""}`;
    return `<section class="water-movement-timeline" aria-label="${U.attr(`${type.label}の期間内の水の動き`)}">
      <div class="water-movement-timeline-head">${expanded ? "<h3>水の動き</h3>" : "<b>水の動き</b>"}<small>${U.escapeHTML(summary)}</small></div>
      <div class="water-movement-timeline-bar">${timeline.segments.map((item) => `<span class="${U.attr(item.phase)} ${item.active ? "active" : ""}" style="--movement-days:${U.attr(String(item.days))}" title="${U.attr(`${shortDate(item.startDate)}〜${item.active ? "継続中" : shortDate(item.displayEndDate)} ${label(item.phase)} ${item.days}日`)}"><b>${U.escapeHTML(label(item.phase))}</b><em>${U.escapeHTML(`${item.days}日`)}</em></span>`).join("")}</div>
      <div class="water-movement-timeline-dates"><span>${U.escapeHTML(shortDate(timeline.segments[0].startDate))}</span><span>${U.escapeHTML(timeline.active ? "継続中" : shortDate(timeline.segments.at(-1).displayEndDate))}</span></div>
      ${expanded ? `<div class="water-detail-movement-list">${timeline.segments.map(item => `<div class="water-detail-movement-row"><span>${U.escapeHTML(shortDate(item.startDate))}〜${U.escapeHTML(item.active ? "継続中" : shortDate(item.displayEndDate))}</span><b class="${U.attr(item.phase)}">${U.escapeHTML(label(item.phase))}</b><em>${U.escapeHTML(String(item.days))}${item.active ? "日目" : "日間"}</em></div>`).join("")}</div>` : ""}
    </section>`;
  }

  function switchMovement(record, type, phase, date) {
    const current = openMovement(record);
    if (current && current.phase === phase) return { ok: false, reason: `すでに${movementStatus(type, phase)}です。` };
    if (current && String(date) <= String(current.startDate)) {
      return { ok: false, reason: "切替日は、現在の区間を始めた翌日以降にしてください。" };
    }
    const movements = movementRows(record);
    if (current) {
      const index = movements.findIndex((item) => item.movementId === current.movementId);
      if (index >= 0) movements[index] = { ...movements[index], endDate: U.dateAddDays(date, -1), updatedAt: U.now() };
    }
    movements.push({ movementId: U.id("water-movement", date), phase, startDate: date, endDate: "", createdAt: U.now(), updatedAt: U.now() });
    return { ok: true, record: { ...record, waterMovements: movements, status: movementStatus(type, phase), periodStatus: "実施中" } };
  }

  function closeOpenMovement(record, date) {
    const current = openMovement(record);
    if (!current) return { ok: true, record };
    if (String(date) < String(current.startDate)) return { ok: false, reason: "終了日は現在の区間の開始日以降にしてください。" };
    return {
      ok: true,
      record: {
        ...record,
        waterMovements: movementRows(record).map((item) => item.movementId === current.movementId
          ? { ...item, endDate: date, updatedAt: U.now() }
          : item)
      }
    };
  }

  function periodCoversMovements(record, startDate, endDate) {
    return movementRows(record).every((movement) => {
      if (String(movement.startDate) < String(startDate)) return false;
      return !endDate || !movement.endDate || String(movement.endDate) <= String(endDate);
    });
  }

  function renderTypeCard(type) {
    const date = U.$("waterDate").value || U.today();
    const summary = typePeriodSummary(type, date);
    const activeCount = summary.active.length;
    const isGroup = summary.fields.length > 1;
    const latest = summary.latest;
    const latestItem = latest && latest.item;
    const startLabel = latestItem ? U.fd(latestItem.startDate || latestItem.date) : "まだ記録なし";
    const finished = latestItem && latestItem.actualEndDate;
    const status = activeCount ? "実施中" : (finished ? "完了" : "未開始");
    const targetDays = latestItem && latestItem.targetDays || (summary.fields.length === 1 ? type.target(summary.fields[0]) : "");
    const activeItem = summary.active[0] && activePeriod(summary.active[0], type, date);
    const stageField = activeItem && summary.active[0] ? summary.active[0] : latest && latest.field;
    const stage = activeItem && stageField ? stageText(stageField, activeItem.startDate) : (latest ? stageText(latest.field, latestItem.startDate || latestItem.date) : "");
    const startEnabled = summary.fields.length > activeCount;
    const endEnabled = activeCount > 0;
    const phase = activeCount ? "end" : "start";
    const actionable = summary.fields.filter((field) => phase === "start" ? !activePeriod(field, type, date) : Boolean(activePeriod(field, type, date)));
    const unscheduled = actionable.filter((field) => !pendingSchedule(field.fieldId, type, phase, date));
    const countSuffix = isGroup && actionable.length ? ` (${actionable.length}圃場)` : "";
    const planLabel = unscheduled.length ? `${phase === "end" ? "終了予定を入れる" : "開始予定を入れる"}${isGroup && unscheduled.length !== actionable.length ? ` (${unscheduled.length}圃場)` : ""}` : "予定済み";
    const actualLabel = phase === "end" ? `終了を記録${countSuffix}` : `${finished ? "もう一度開始" : "開始を記録"}${countSuffix}`;
    const countNote = isGroup ? `${activeCount}/${summary.fields.length}圃場が実施中` : "";
    // Rendering must never adopt or mutate a legacy record. The controls are
    // still visible for an older active period; adoption happens only after
    // the user confirms the first factual water movement.
    const activeRecord = activeItem ? activeItem.raw : null;
    const currentMovement = activeRecord && openMovement(activeRecord);
    const movementStates = summary.active.map(field => ({ field, record: activePeriod(field, type, date)?.raw })).map(item => ({ ...item, movement: openMovement(item.record) }));
    const currentForAll = phase => movementStates.length > 0 && movementStates.every(item => item.movement?.phase === phase);
    const sameMovement = movementStates.length > 0 && movementStates.every(item => item.movement?.phase === currentMovement?.phase && item.movement?.startDate === currentMovement?.startDate);
    const phaseDays = currentMovement ? U.daysBetween(currentMovement.startDate, date) : "";
    const movementControls = activeItem && activeRecord && supportsMovement(type) ? `
      <div class="water-movement-controls">
        <div class="water-active-phase ${U.attr(currentMovement?.phase || "")}"><b>${U.escapeHTML(isGroup && !sameMovement ? "圃場ごとに状態・日数が異なります" : currentMovement ? `${movementStatus(type, currentMovement.phase)}${phaseDays === "" ? "" : ` ${Math.max(0, Number(phaseDays)) + 1}日目`}` : "水の動きは未記録")}</b>${currentMovement && (!isGroup || sameMovement) ? `<small>${U.escapeHTML(U.fd(currentMovement.startDate))}から</small>` : ""}</div>
        ${isGroup ? `<details class="water-group-phases"><summary>${activeCount}圃場の状況</summary>${movementStates.map(item => `<p><b>${U.escapeHTML(item.field.name)}</b><span>${U.escapeHTML(movementSummary(type, item.record, date))}</span></p>`).join("")}</details>` : ""}
        <h4>水の動きを記録</h4>
        <div class="water-movement-buttons">
          <button type="button" class="water-movement-button ${currentForAll("flood") ? "current" : ""}" data-water-movement="${U.attr(`${type.key}-flood`)}" ${currentForAll("flood") ? "disabled" : ""}>${U.escapeHTML(type.key === "saturated" ? "給水・飽水を開始" : "入水スタート")}</button>
          <button type="button" class="water-movement-button ${currentForAll("drain") ? "current" : ""}" data-water-movement="${U.attr(`${type.key}-drain`)}" ${currentForAll("drain") ? "disabled" : ""}>${U.escapeHTML(type.key === "saturated" ? "自然落水へ" : "落水スタート")}</button>
          <button type="button" class="water-movement-button wait ${currentForAll("wait") ? "current" : ""}" data-water-movement="${U.attr(`${type.key}-wait`)}" ${currentForAll("wait") ? "disabled" : ""}>${U.escapeHTML(type.key === "saturated" ? "水が切れた・給水待ち" : "水が切れた・入水待ち")}</button>
        </div>
        ${activeItem.source === "legacy-work" ? '<small class="water-movement-legacy-note">以前の作業記録です。最初の操作時に専用水管理へ引き継ぎます。元の記録は残ります。</small>' : ""}
      </div>` : "";
    return `
      <article class="water-period-card ${U.attr(type.tone)} ${focusedTypeKey === type.key ? "focus" : ""}" data-water-type-card="${U.attr(type.key)}">
        <div class="water-period-card-head"><span class="water-period-icon" aria-hidden="true">${U.escapeHTML(type.icon)}</span><div><b>${U.escapeHTML(type.label)}</b>${countNote ? `<small>${U.escapeHTML(countNote)}</small>` : ""}</div><strong class="water-period-status ${activeCount ? "active" : (finished ? "done" : "waiting")}">${U.escapeHTML(status)}</strong></div>
        <div class="water-period-facts">
          <span>${latestItem ? "開始 " : ""}${U.escapeHTML(startLabel)}</span>
          ${activeItem ? `<span>経過 ${U.escapeHTML(periodDays(activeItem, date))}</span>` : (finished ? `<span>実績 ${U.escapeHTML(periodDays(latestItem, latestItem.actualEndDate))}</span>` : "")}
        </div>
        ${movementControls}
        ${activeRecord && supportsMovement(type) ? `${isGroup ? `<p class="water-graph-representative">グラフは代表：${U.escapeHTML(stageField.name)}</p>` : ""}${renderMovementTimeline(type, activeRecord, date)}` : ""}
        <div class="water-period-actions">
          <button type="button" class="primary" data-water-action="${U.attr(`${type.key}-${phase}`)}" ${activeCount ? (endEnabled ? "" : "disabled") : (startEnabled ? "" : "disabled")}>${U.escapeHTML(actualLabel)}</button>
          <button type="button" class="secondary" data-water-plan="${U.attr(`${type.key}-${phase}`)}" ${unscheduled.length ? "" : "disabled"}>${U.escapeHTML(planLabel)}</button>
        </div>
        ${stage || targetDays ? `<details class="water-period-reference"><summary>期間・生育との重なり</summary>${stage ? `<p class="water-period-stage"><span>${isGroup ? `代表: ${stageField.name}` : "開始時の生育"}</span><b>${U.escapeHTML(stage)}</b></p>` : ""}${targetDays ? `<small>目安 ${U.escapeHTML(String(targetDays))}日</small>` : ""}</details>` : ""}
        ${summary.rows.length > 1 ? `<small class="water-period-history-note">過去を含めて ${isGroup ? `合計${summary.rows.length}件` : `${summary.rows.length}回`}</small>` : ""}
      </article>`;
  }

  function renderActions() {
    const date = U.$("waterDate").value || U.today();
    let primary = WATER_TYPES.filter(type => type.key === focusedTypeKey || typeActiveFields(type, date).length > 0);
    if (!primary.length) primary = [WATER_TYPES[0]];
    if (focusedTypeKey) primary.sort((a, b) => Number(b.key === focusedTypeKey) - Number(a.key === focusedTypeKey));
    const others = WATER_TYPES.filter(type => !primary.includes(type));
    U.$("waterActionGrid").innerHTML = primary.map(renderTypeCard).join("") + (others.length ? `<details class="water-other-types" ${otherTypesOpen ? "open" : ""}><summary><b>他の水管理</b><small>${others.map(type => U.escapeHTML(type.label)).join("・")}</small></summary>${others.map(renderTypeCard).join("")}</details>` : "");
  }

  function irrigationRecord(field, method, startDate, endDate, memo) {
    const type = WATER_TYPES.find((item) => item.method === method);
    const targetDays = type ? String(type.target(field) || "") : "";
    return {
      method,
      date: startDate,
      fieldId: field.fieldId,
      startDate,
      endDate: endDate || "",
      actualEndDate: "",
      targetDays,
      periodStatus: "実施中",
      status: method === "稲刈り前の落水" ? "落水中" : (type?.key === "saturated" ? "飽水中" : "入水中"),
      waterMovements: initialMovements(type, startDate),
      memo: memo || ""
    };
  }

  function scheduleTitle(type, phase) {
    return `${type.label}${phase === "end" ? "終了予定" : "開始予定"}`;
  }

  function saveWaterSchedule(action) {
    const [key, phase] = String(action || "").split("-");
    const type = typeForKey(key);
    if (!type || !phase) return;
    const date = U.$("waterDate").value || U.today();
    const fields = targetFields()
      .filter((field) => phase === "start" ? !activePeriod(field, type, date) : Boolean(activePeriod(field, type, date)))
      .filter((field) => !pendingSchedule(field.fieldId, type, phase, date));
    if (!fields.length) return;
    const batchId = fields.length > 1 ? U.id("water-schedule-batch", date) : "";
    const batchFieldIds = fields.map((field) => field.fieldId);
    const saved = fields.every((field) => state.saveSchedule({
      date,
      fieldIds: [field.fieldId],
      batchId,
      batchFieldIds,
      scheduleType: scheduleTitle(type, phase),
      title: scheduleTitle(type, phase),
      recordKind: "water",
      waterKind: type.key,
      waterPhase: phase,
      memo: ""
    }) !== null);
    if (saved) {
      U.toast(`${targetLabel()}の${type.label}${phase === "end" ? "終了" : "開始"}予定を登録しました`);
      render();
    }
  }

  function matchingWaterSchedule(fieldId, type, phase, date) {
    if (pendingWaterSchedule) {
      const schedule = (state.data().schedules || []).find((item) => item.scheduleId === pendingWaterSchedule.scheduleId);
      const target = state.waterScheduleTarget(schedule);
      return target && target.kind === type.key && target.phase === phase
        && (schedule.fieldIds || []).length === 1 && schedule.fieldIds[0] === fieldId
        && String(schedule.season) === String(U.season(date)) ? schedule : null;
    }
    return pendingSchedule(fieldId, type, phase, date);
  }

  function editableRecordForPeriod(field, period) {
    if (!period) return null;
    if (period.source === "direct") return period.raw || null;
    if (period.source !== "legacy-work" || !period.legacyKey || !state.previewLegacyWaterPeriod) return null;
    return state.previewLegacyWaterPeriod(field.fieldId, period.legacyKey)?.record || null;
  }

  function recordAction(action) {
    const date = U.$("waterDate").value;
    if (!date) { alert("実施日を入力してください。"); return; }
    const [key, mode] = String(action || "").split("-");
    const type = typeForKey(key);
    if (!type || !mode) return;
    const fields = targetFields().filter((field) => mode === "start" ? !activePeriod(field, type, date) : Boolean(activePeriod(field, type, date)));
    if (!fields.length) return;
    const verb = mode === "start" ? "開始" : "終了";
    if (!confirm(`${targetLabel()}の${fields.length}圃場へ、${U.fd(date)}に${type.label}の${verb}を記録します。`)) return;
    if (mode === "start") {
      const batchId = fields.length > 1 ? U.id("water-batch", date) : "";
      const batchFieldIds = fields.map((field) => field.fieldId);
      if (type.source === "dry") {
        const saved = state.saveDryPeriodsBatch(fields.map((field) => {
          const linkedSchedule = matchingWaterSchedule(field.fieldId, type, "start", date);
          return { fieldId: field.fieldId, batchId, batchFieldIds, date, startDate: date, targetDays: String(type.target(field) || ""), status: "実施中", memo: "", sourceScheduleId: linkedSchedule?.scheduleId || "", sourceSchedulePhase: linkedSchedule ? "start" : "" };
        }), `${targetLabel()}の中干しを開始しました`);
        if (saved === null) return;
      } else {
        const saved = state.saveIrrigationsBatch(fields.map((field) => {
          const linkedSchedule = matchingWaterSchedule(field.fieldId, type, "start", date);
          return { ...irrigationRecord(field, type.method, date, "", ""), batchId, batchFieldIds, sourceScheduleId: linkedSchedule?.scheduleId || "", sourceSchedulePhase: linkedSchedule ? "start" : "" };
        }), `${targetLabel()}の${type.label}を開始しました`);
        if (saved === null) return;
      }
    } else {
      const records = fields.map((field) => {
        const active = activePeriod(field, type, date);
        const editable = editableRecordForPeriod(field, active);
        const linkedSchedule = matchingWaterSchedule(field.fieldId, type, "end", date);
        if (!editable) return { invalid: true, field };
        const closed = supportsMovement(type) ? closeOpenMovement(editable, date) : { ok: true, record: editable };
        if (!closed.ok) return { invalid: true, field };
        return { ...closed.record, date: closed.record.date || closed.record.startDate, actualEndDate: date, harvestEndOverride: true, status: "完了", periodStatus: "完了", sourceScheduleId: linkedSchedule?.scheduleId || closed.record.sourceScheduleId || "", sourceSchedulePhase: linkedSchedule ? "end" : closed.record.sourceSchedulePhase || "" };
      }).filter(Boolean);
      const invalid = records.find((item) => item.invalid);
      if (invalid) {
        U.toast(`${invalid.field.name}は、現在の水の動きより前の日付で終了できません。変更は保存していません。`);
        return;
      }
      if (!records.length) return;
      const saved = type.source === "dry" ? state.saveDryPeriodsBatch(records, `${targetLabel()}の中干しを終了しました`) : state.saveIrrigationsBatch(records, `${targetLabel()}の${type.label}を終了しました`);
      if (saved === null) return;
    }
    resetEdit();
    pendingWaterSchedule = null;
    render();
  }

  function recordMovement(action) {
    const date = U.$("waterDate").value;
    if (!date) { alert("実施日を入力してください。"); return; }
    const [key, nextPhase] = String(action || "").split("-");
    const type = typeForKey(key);
    if (!supportsMovement(type) || !["flood", "drain", "wait"].includes(nextPhase)) return;
    const fields = targetFields().filter((field) => Boolean(activePeriod(field, type, date)));
    if (!fields.length) {
      U.toast(`${type.label}を開始してから、水の動きを記録してください。`);
      return;
    }
    const contexts = fields.map((field) => ({ field, period: activePeriod(field, type, date) }))
      .filter((item) => item.period);
    const targets = contexts.filter(({ period }) => {
      const current = period.raw && openMovement(period.raw);
      return !current || current.phase !== nextPhase;
    });
    if (!targets.length) {
      U.toast(`すでに${movementStatus(type, nextPhase)}です。`);
      return;
    }
    const invalid = targets.find(({ period }) => {
      const current = period.raw && openMovement(period.raw);
      return current && String(date) <= String(current.startDate);
    });
    if (invalid) {
      U.toast(`${invalid.field.name}: 切替日は、現在の区間を始めた翌日以降にしてください。変更は保存していません。`);
      return;
    }
    const legacyCount = targets.filter(({ period }) => period.source === "legacy-work").length;
    const legacyNote = legacyCount ? ` このうち${legacyCount}圃場は、元の作業記録を残したまま専用水管理へ引き継ぎます。` : "";
    if (!confirm(`${targetLabel()}の${targets.length}圃場で、${U.fd(date)}から${movementLabel(type, nextPhase)}を記録します。${legacyNote}`)) return;
    const changes = targets.map(({ field, period }) => {
      const editable = editableRecordForPeriod(field, period);
      if (!editable) return { invalid: true, field, reason: "この記録を引き継げませんでした。" };
      const changed = switchMovement(editable, type, nextPhase, date);
      return changed.ok ? changed.record : { invalid: true, field, reason: changed.reason };
    });
    const failed = changes.find((item) => item && item.invalid);
    if (failed) {
      U.toast(`${failed.field.name}: ${failed.reason} 変更は保存していません。`);
      return;
    }
    const records = changes.filter(Boolean);
    const saved = state.saveIrrigationsBatch(records, `${targetLabel()}の${movementLabel(type, nextPhase)}を記録しました`);
    if (saved === null) return;
    render();
  }

  function allHistory(fields = targetFields(), year = cropYear(U.$("waterDate").value || U.today())) {
    // Dedicated records are the authoritative, editable history. Older work
    // records are shown below in their own read-only section until adopted.
    return fields.flatMap((field) => (year === "all"
      ? state.resolvedWaterPeriodsFor(field.fieldId, { year: "all", includePlanned: true, forDisplay: false })
      : resolvedRows(field.fieldId, `${year}-12-31`))
      .filter((period) => period.source === "direct")
      .map((period) => ({
      ...period,
      date: period.startDate || period.actualEndDate || "",
      label: period.label || "水管理",
      tone: period.kind === "dry" ? "dry" : period.kind === "saturated" ? "saturated" : period.kind === "deep" ? "deep" : period.kind === "drain" ? "drain" : "intermittent",
      editType: period.kind === "dry" ? "dry" : "irrigation",
      editId: period.directId || ""
    }))).sort((a, b) => String(b.startDate || b.actualEndDate || "").localeCompare(String(a.startDate || a.actualEndDate || "")));
  }

  function legacyHistory(fields = targetFields(), year = cropYear(U.$("waterDate").value || U.today())) {
    if (!state.legacyWaterReviewFor) return [];
    return fields.flatMap((field) => state.legacyWaterReviewFor(field.fieldId, { year })
      .filter((period) => !period.migrated)
      .map((period) => ({
        ...period,
        fieldId: field.fieldId,
        date: period.startDate || period.actualEndDate || "",
        label: period.label || "水管理",
        tone: period.kind === "dry" ? "dry" : period.kind === "saturated" ? "saturated" : period.kind === "deep" ? "deep" : period.kind === "drain" ? "drain" : "intermittent"
      })))
      .sort((a, b) => String(b.startDate || b.actualEndDate || "").localeCompare(String(a.startDate || a.actualEndDate || "")));
  }

  function renderHistoryBar(item, legacy) {
    if (legacy || item.planned) return "";
    const validDate = value => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    const start = item.startDate, end = item.actualEndDate, today = U.today();
    const missing = '<p class="water-ledger-recording-missing">水の動き：記録なし・記録区間を確認</p>';
    if (!validDate(start) || !validDate(today) || (end && (!validDate(end) || end < start))) return missing;
    if (start > today) return "";
    const cutoff = end && end < today ? end : today;
    const type = typeForKey(item.kind);
    if (!type) return "";
    if (!supportsMovement(type)) {
      const description = `${item.label} ${U.fd(start)}〜${U.fd(cutoff)}までの実績`;
      return `<div class="water-ledger-period-strip" role="img" aria-label="${U.attr(description)}"><span>${U.escapeHTML(item.label)}</span></div>`;
    }
    const raw = item.raw;
    if (!raw || !Array.isArray(raw.waterMovements)) return missing;
    // Validate a detached display copy: the shared engine intentionally does not clamp explicit ends.
    const rows = raw.waterMovements.filter(row => row && !(validDate(row.startDate) && row.startDate > cutoff));
    if (!rows.length || rows.some(row => !validDate(row.startDate) || !["flood", "drain", "wait"].includes(row.phase)
      || (row.endDate && (!validDate(row.endDate) || row.endDate < row.startDate)))) return missing;
    const movements = rows.map(row => ({ ...row, endDate: row.endDate && row.endDate < cutoff ? row.endDate : cutoff }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    // Do not compress missing intervals or overlaps into a seemingly continuous history.
    if (movements[0].startDate !== start || movements.at(-1).endDate !== cutoff
      || movements.some((row, i) => i && U.dateAddDays(movements[i - 1].endDate, 1) !== row.startDate)) return missing;
    const last = movements.at(-1);
    const ongoing = !end && rows.some(row => row.startDate === last.startDate && !row.endDate);
    const displayMovements = movements.map((row, i) => ongoing && i === movements.length - 1 ? { ...row, endDate: "" } : row);
    const timeline = renderMovementTimeline(type, { ...raw, waterMovements: displayMovements }, cutoff);
    const description = movements.map(row => `${U.fd(row.startDate)}〜${U.fd(row.endDate)} ${movementLabel(type, row.phase)}`).join(" / ");
    return `<div class="water-ledger-timeline"><span class="water-ledger-accessible">${U.escapeHTML(description)}</span>${timeline}${ongoing ? `<small class="water-ledger-asof">${U.escapeHTML(U.fd(cutoff))}時点 → 継続中</small>` : ""}</div>`;
  }

  function renderHistory() {
    const rows = allHistory(ledgerFields(), ledgerYear).filter(r => !ledgerTypeKey || r.kind === ledgerTypeKey);
    const legacyRows = legacyHistory(ledgerFields(), ledgerYear).filter(r => !ledgerTypeKey || r.kind === ledgerTypeKey);
    const renderPeriod = (item, legacy) => {
      const field = state.field(item.fieldId);
      const end = item.actualEndDate || "";
      const days = item.startDate && end ? U.daysBetween(item.startDate, end) : "";
      const start = item.startDate || item.date || "";
      const startStage = stageText(field, start);
      const endStage = end ? stageText(field, end) : "";
      const note = (legacy
        ? item.requiresDateReview ? "開始・終了日を確認してから引き継げます" : "旧作業記録。内容を確認してから引き継げます"
        : `開始時: ${startStage}${endStage ? ` → 完了時: ${endStage}` : ""}`)
        + (item.raw && item.raw.harvestAutoEnd && item.raw.harvestAutoEnd.blocked ? " / 収穫後の入落水記録があります。日付を要確認" : "");
      return `<article class="water-history-card ${U.attr(item.tone)}${legacy ? " legacy" : ""}"><div><span>${U.escapeHTML(item.label)}</span><b>${U.escapeHTML(field?.name || "圃場")}</b><small>${U.escapeHTML(U.fd(start))} - ${U.escapeHTML(end ? U.fd(end) : "終了日未記録")}${days !== "" ? ` / ${days}日` : ""}</small><em>${U.escapeHTML(note)}</em></div><button type="button" data-water-open="${legacy ? "legacy" : U.attr(item.editType)}" data-id="${legacy ? "" : U.attr(item.editId)}" data-water-field="${U.attr(item.fieldId)}" data-water-legacy-key="${U.attr(item.legacyKey || "")}">詳細</button>${renderHistoryBar(item, legacy)}</article>`;
    };
    U.$("waterHistory").innerHTML = `
      <section class="water-history-head"><div><h3>水管理の履歴</h3><small>この画面で入力した専用履歴です</small></div><span>${rows.length}件</span></section>
      <div class="water-history-list">${rows.length ? rows.map((item) => renderPeriod(item, false)).join("") : '<div class="empty">専用の水管理履歴はまだありません。</div>'}</div>
      <section class="water-history-head legacy-water-history-head"><div><h3>以前の水管理</h3><small>元の作業記録は残したまま、確認したものだけ引き継げます</small></div><span>${legacyRows.length}件</span></section>
      <div class="water-history-list legacy-water-history-list">${legacyRows.length ? legacyRows.map((item) => renderPeriod(item, true)).join("") : '<div class="empty">引き継ぎ待ちの以前の水管理はありません。</div>'}</div>
    `;
    const dedicatedList = U.$("waterHistory").querySelector(".water-history-list:not(.legacy-water-history-list)");
    if (dedicatedList?.querySelector(".water-ledger-timeline")) {
      dedicatedList.insertAdjacentHTML("afterend", '<div class="water-ledger-legend" aria-label="水の動きの凡例"><span class="flood">入水・給水</span><span class="drain">落水</span><span class="wait">待機</span></div>');
    }
  }

  function resetEdit() {
    manualWaterEndEdited = false;
    if (U.$("waterManualEndConfirm")) U.$("waterManualEndConfirm").hidden = true;
    U.$("waterEditId").value = "";
    U.$("waterEditType").value = "";
    U.$("waterEditField").value = "";
    U.$("waterEditStart").value = "";
    U.$("waterEditEnd").value = "";
    U.$("waterEditMemo").value = "";
    U.$("waterEditGuide").textContent = "";
    U.$("waterEditGuide").classList.add("hidden");
    U.$("waterEditSubmit").textContent = "変更を保存";
    U.$("waterEditSection").open = false;
  }

  function fillEdit(type, id, fieldId, legacyKey, fromLedger = false) {
    if (type === "legacy") {
      const legacy = fieldId && legacyKey && state.legacyWaterReviewFor
        ? state.legacyWaterReviewFor(fieldId, { year: "" }).find((item) => item.legacyKey === legacyKey)
        : null;
      if (!legacy) return;
      manualWaterEndEdited = false;
      if (U.$("waterManualEndConfirm")) U.$("waterManualEndConfirm").hidden = true;
      U.$("waterEditType").value = "legacy";
      U.$("waterEditId").value = legacyKey;
      U.$("waterEditField").value = fieldId;
      U.$("waterEditStart").value = legacy.startDate || "";
      U.$("waterEditEnd").value = legacy.actualEndDate || "";
      U.$("waterEditMemo").value = legacy.raw && legacy.raw.memo || "";
      U.$("waterEditGuide").textContent = "元の作業記録は変更しません。日付を確認して保存すると、この圃場だけの専用水管理履歴を作成します。";
      U.$("waterEditGuide").classList.remove("hidden");
      U.$("waterEditSubmit").textContent = "確認して専用履歴へ引き継ぐ";
      U.$("waterEditSection").open = true;
      editFromLedger = fromLedger; if (!fromLedger) inputFromLedger = false; view = "edit"; editBaseline = editValues();
      ensureLedger(); renderLedgerToolbar(); applyView(); notifyView();
      U.$("waterEditSection").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const item = type === "dry" ? state.data().dryPeriods.find((row) => row.dryPeriodId === id) : state.data().irrigations.find((row) => row.irrigationId === id);
    if (!item) return;
    manualWaterEndEdited = false;
    if (U.$("waterManualEndConfirm")) U.$("waterManualEndConfirm").hidden = !item.harvestAutoEnd || item.harvestAutoEnd.blocked === true;
    U.$("waterEditType").value = type;
    U.$("waterEditId").value = id;
    U.$("waterEditField").value = item.fieldId || "";
    U.$("waterEditStart").value = item.startDate || item.date || "";
    U.$("waterEditEnd").value = item.actualEndDate || "";
    U.$("waterEditMemo").value = item.memo || "";
    U.$("waterEditGuide").textContent = "";
    U.$("waterEditGuide").classList.add("hidden");
    U.$("waterEditSubmit").textContent = "変更を保存";
    U.$("waterEditSection").open = true;
    editFromLedger = fromLedger; if (!fromLedger) inputFromLedger = false; view = "edit"; editBaseline = editValues();
    ensureLedger(); renderLedgerToolbar(); applyView(); notifyView();
    U.$("waterEditSection").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetForm() {
    view = "input"; inputFromLedger = false;
    const field = state.field(firstFieldId());
    U.$("waterDate").value = U.today();
    U.$("waterTargetMode").value = "field";
    U.$("waterField").value = field?.fieldId || "";
    bulkFieldIds = [];
    focusedTypeKey = "";
    pendingWaterSchedule = null;
    resetEdit();
    render();
  }

  function render() {
    ensureLedger();
    renderLedgerToolbar();
    if (view === "list") { renderHistory(); applyView(); return; }
    if (view === "detail") {
      renderLedgerDetail();
      const period = selectedPeriod();
      if (period && period.planned && selectedHistory.type !== "legacy") {
        const host = U.$("waterLedgerDetail");
        const edit = host.querySelector("[data-water-edit]");
        if (edit) edit.remove();
        host.insertAdjacentHTML("beforeend", `<p class="muted">開始実績がない予定期間です。${period.plannedStartDate ? `開始予定 ${U.escapeHTML(U.fd(period.plannedStartDate))}` : ""}${period.plannedEndDate ? ` / 終了予定 ${U.escapeHTML(U.fd(period.plannedEndDate))}` : ""}</p>`);
      }
      applyView(); return;
    }
    if (view === "edit") { applyView(); return; }
    renderOptions();
    renderFlowChart();
    const fields = targetFields();
    const states = fields.map((field) => waterState(field, U.$("waterDate").value || U.today()));
    const stateLabel = states.length && states.every((item) => item.key === states[0].key) ? states[0].label : "圃場ごとに状態が異なります";
    U.$("waterCurrentStatus").innerHTML = "";
    renderActions();
    applyView();
  }

  function prefillDate(date, fieldId, typeKey) {
    view = "input"; inputFromLedger = false; resetEdit();
    bulkFieldIds = [];
    U.$("waterDate").value = date || U.today();
    U.$("waterTargetMode").value = "field";
    if (fieldId) U.$("waterField").value = fieldId;
    focusedTypeKey = typeForKey(typeKey) ? typeKey : "";
    pendingWaterSchedule = null;
    render();
    if (focusedTypeKey) {
      setTimeout(() => document.querySelector(`[data-water-type-card="${U.attr(focusedTypeKey)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
    }
  }

  function prefillFields(date, fieldIds, typeKey) {
    view = "input"; inputFromLedger = false; resetEdit();
    bulkFieldIds = (fieldIds || []).filter(Boolean);
    U.$("waterDate").value = date || U.today();
    const matchingGroup = groups().find((group) => group.fields.length === bulkFieldIds.length && group.fields.every((field) => bulkFieldIds.includes(field.fieldId)));
    if (matchingGroup) {
      bulkFieldIds = [];
      U.$("waterTargetMode").value = "group";
      U.$("waterGroup").value = matchingGroup.fieldGroupId;
    } else {
      U.$("waterTargetMode").value = "field";
      if (bulkFieldIds[0]) U.$("waterField").value = bulkFieldIds[0];
    }
    focusedTypeKey = typeForKey(typeKey) ? typeKey : "";
    pendingWaterSchedule = null;
    render();
    if (focusedTypeKey) {
      setTimeout(() => document.querySelector(`[data-water-type-card="${U.attr(focusedTypeKey)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
    }
  }

  function prefillSchedule(record) {
    const schedule = (state.data().schedules || []).find((item) => item.scheduleId === (record && record.scheduleId));
    const target = state.waterScheduleTarget(schedule);
    const fieldIds = (schedule && schedule.fieldIds || []).filter(Boolean);
    prefillFields(schedule && schedule.date || U.today(), fieldIds, target && target.kind || "");
    pendingWaterSchedule = schedule || (record && record.scheduleId ? { scheduleId: record.scheduleId } : null);
  }

  function bind() {
    if (bound) return;
    bound = true;
    ensureLedger();
    const root = U.$("screen-irrigation");
    root.addEventListener("change", event => {
      if (event.target.hasAttribute("data-water-ledger-year")) ledgerYear = event.target.value;
      else if (event.target.hasAttribute("data-water-ledger-target")) ledgerTarget = event.target.value;
      else if (event.target.hasAttribute("data-water-ledger-type")) ledgerTypeKey = event.target.value;
      else return;
      render();
    });
    root.addEventListener("click", event => {
      const button = event.target.closest("button"); if (!button) return;
      if (button.hasAttribute("data-water-view-select")) { selectView(button.dataset.waterViewSelect); return; }
      if (button.hasAttribute("data-water-ledger-new")) { const type = ledgerTypeKey; resetForm(); inputFromLedger = true; focusedTypeKey = type; render(); notifyView(); }
      if (button.hasAttribute("data-water-ledger-back")) handleBack();
      if (button.hasAttribute("data-water-cancel-edit")) { if (!cancelEdit() && RiceOS.app && RiceOS.app.back) RiceOS.app.back(); }
      if (button.hasAttribute("data-water-open")) { selectedHistory = historySelection(button.dataset.waterOpen, button.dataset.id, button.dataset.waterField, button.dataset.waterLegacyKey); view = "detail"; render(); notifyView(); }
      if (button.hasAttribute("data-water-edit")) fillEdit(button.dataset.waterEdit, button.dataset.id, button.dataset.waterField, button.dataset.waterLegacyKey, true);
      if (button.hasAttribute("data-water-delete")) {
        const type = U.$("waterEditType").value, id = U.$("waterEditId").value;
        const collection = () => type === "dry" ? state.data().dryPeriods : state.data().irrigations;
        const key = type === "dry" ? "dryPeriodId" : "irrigationId";
        const item = collection().find(row => row[key] === id);
        if (!["dry", "irrigation"].includes(type) || !item || !RiceOS.recordActions?.remove) return;
        if (!RiceOS.recordActions.remove(type, item) || collection().some(row => row[key] === id)) return;
        const returnToLedger = editFromLedger;
        resetEdit(); selectedHistory = null;
        view = returnToLedger ? "list" : "input";
        render(); notifyView();
        if (!returnToLedger && RiceOS.navigation?.current()?.type === "record") RiceOS.app?.back();
      }
    });
    U.$("waterActionGrid").addEventListener("toggle", event => {
      if (event.target.classList?.contains("water-other-types")) otherTypesOpen = event.target.open;
    }, true);
    if (!U.$("waterManualEndConfirm")) U.$("waterEditSubmit").parentElement.insertAdjacentHTML("afterend", '<button type="submit" class="secondary" id="waterManualEndConfirm" hidden>終了日を手動確定して保存</button>');
    U.$("waterEditEnd").addEventListener("input", () => { manualWaterEndEdited = true; });
    U.$("waterEditEnd").addEventListener("change", () => { manualWaterEndEdited = true; });
    ["waterTargetMode", "waterField", "waterGroup"].forEach((id) => U.$(id).addEventListener("change", () => { bulkFieldIds = []; render(); }));
    U.$("waterDate").addEventListener("change", render);
    U.$("waterActionGrid").addEventListener("click", (event) => {
      const button = event.target.closest("[data-water-action]");
      if (button && !button.disabled) recordAction(button.dataset.waterAction);
      const planButton = event.target.closest("[data-water-plan]");
      if (planButton) saveWaterSchedule(planButton.dataset.waterPlan);
      const movementButton = event.target.closest("[data-water-movement]");
      if (movementButton && !movementButton.disabled) recordMovement(movementButton.dataset.waterMovement);
    });
    U.$("waterEditForm").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!U.$("waterEditStart").value) { alert("開始日を入力してください。"); return; }
      const manualEnd = Boolean(U.$("waterEditEnd").value) && (manualWaterEndEdited || event.submitter === U.$("waterManualEndConfirm"));
      const type = U.$("waterEditType").value;
      const id = U.$("waterEditId").value;
      if (type === "legacy") {
        const fieldId = U.$("waterEditField").value;
        if (!fieldId || !state.adoptLegacyWaterPeriod) return;
        if (!confirm("開始日と終了日を確認しましたか？ 元の作業記録は残したまま、この圃場の専用水管理履歴へ引き継ぎます。")) return;
        const adopted = state.adoptLegacyWaterPeriod(fieldId, id, {
          startDate: U.$("waterEditStart").value,
          actualEndDate: U.$("waterEditEnd").value,
          memo: U.$("waterEditMemo").value,
          manualEnd
        });
        if (!adopted) return;
        const item = adopted.kind === "dry"
          ? state.data().dryPeriods.find((row) => row.dryPeriodId === adopted.id)
          : state.data().irrigations.find((row) => row.irrigationId === adopted.id);
        if (!item) return;
        finishEdit(adopted.kind === "dry" ? "dry" : "irrigation", adopted.id, item);
        return;
      }
      const item = type === "dry" ? state.data().dryPeriods.find((row) => row.dryPeriodId === id) : state.data().irrigations.find((row) => row.irrigationId === id);
      if (!item) return;
      const startDate = U.$("waterEditStart").value;
      const endDate = U.$("waterEditEnd").value;
      if (item.actualEndDate && !endDate && !confirm("終了日を取り消して継続中に戻しますか？関連する終了予定の実施状況も見直されます。")) return;
      if (type === "irrigation" && !periodCoversMovements(item, startDate, endDate)) {
        alert("親期間の日付は、期間内の入水・落水の記録を含む範囲にしてください。");
        return;
      }
      const record = { ...item, ...(manualEnd ? { harvestEndOverride: true } : {}), date: item.date || startDate, startDate, actualEndDate: endDate, status: endDate ? "完了" : "実施中", periodStatus: endDate ? "完了" : "実施中", memo: U.$("waterEditMemo").value };
      const saved = type === "dry" ? state.saveDryPeriod(record) : state.saveIrrigation(record);
      if (saved !== null) finishEdit(type, id, record);
    });
    document.querySelector('[data-action="reset-irrigation"]').addEventListener("click", resetForm);
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.irrigation = { render, bind, resetForm, prefillDate, prefillFields, prefillSchedule, editPeriod: (kind, id) => fillEdit(kind, id), editIrrigation: (id) => fillEdit("irrigation", id), enterLedger, canHandleBack, handleBack, preserveOnDataChange: true };
})();
