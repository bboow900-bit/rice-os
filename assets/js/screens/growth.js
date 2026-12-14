(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const S = RiceOS.schema;
  const state = RiceOS.state;
  let bulkFieldIds = [];
  let sourceScheduleId = "";
  let inputMode = localStorage.getItem("riceGrowthInputMode") || "simple";
  let headingSaveApproved = false;
  let pendingHeadingSave = null;
  let entryKind = "observation";
  let entryDirty = false;
  let photoSession = 0;
  let pendingPhoto = null;
  // 履歴は入力の邪魔にならないよう、画面を開くたび閉じた状態から始める。
  let timelineOpen = false;

  function syncEntryView() {
    const editing = Boolean(U.$("editGrowthId").value);
    const labels = { observation: "生育を記録", panicle: "幼穂を記録", heading: "出穂日を記録" };
    for (const element of [U.$("screen-growth"), U.$("growthForm")]) {
      element.dataset.growthEntry = entryKind;
      element.dataset.growthEditing = String(editing);
      element.dataset.growthHasPanicle = String(U.number(U.$("gPanicleLengthMm").value, 0) > 0);
      element.dataset.growthGroup = String(entryKind !== "observation" && U.$("gPanicleTargetMode").value === "group" && !editing);
    }
    U.$("growthHeading").textContent = editing
      ? ({ observation: "生育記録を編集", panicle: "幼穂確認を編集", heading: "出穂確認を編集" })[entryKind]
      : labels[entryKind];
    U.$$("[data-growth-entry]").filter(element => element.tagName === "BUTTON").forEach(button => {
      const active = button.dataset.growthEntry === entryKind;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    const save = U.$("growthSaveButton");
    if (save) save.textContent = editing ? "変更を保存" : entryKind === "panicle" ? "幼穂確認を保存" : "生育記録を保存";
    const notice = U.$("growthObservationTargetNotice");
    if (notice) {
      notice.hidden = editing || entryKind !== "observation" || bulkFieldIds.length < 2;
      notice.textContent = bulkFieldIds.length > 1 ? `${bulkFieldIds.length}圃場へ同じ観察を記録：${bulkFieldIds.map(id => state.field(id)?.name || "").join("・")}` : "";
    }
  }

  function changeEntryKind(kind) {
    if (!["observation", "panicle", "heading"].includes(kind)) return false;
    if (kind === entryKind) return true;
    if ((entryDirty || U.$("editGrowthId").value) && !confirm("入力中の内容を破棄して、別の記録入力に切り替えますか？保存済みの記録は変わりません。")) return false;
    const date = U.$("gDate").value, fieldId = U.$("gField").value;
    const groupMode = U.$("gPanicleTargetMode").value, groupId = U.$("gPanicleGroup").value;
    const scheduleId = U.$("editGrowthId").value ? "" : sourceScheduleId;
    const group = groupMode === "group" ? fieldGroups().find(item => item.fieldGroupId === groupId) : null;
    const targets = group ? group.fields.map(field => field.fieldId) : bulkFieldIds.slice();
    resetForm();
    U.$("gDate").value = date;
    U.$("gField").value = fieldId;
    U.$("gPanicleTargetMode").value = groupMode;
    U.$("gPanicleGroup").value = groupId;
    sourceScheduleId = scheduleId;
    setBulkFields(targets);
    entryKind = kind;
    U.$("growthPanicleSection").open = true;
    renderPanicleTargets();
    renderPanicleEntryState();
    renderPaniclePanel();
    syncEntryView();
    return true;
  }

  function setBulkFields(ids) {
    const activeIds = new Set(state.activeFields().map((field) => field.fieldId));
    bulkFieldIds = Array.from(new Set((ids || []).filter((id) => activeIds.has(id))));
  }

  function clearBulkFields() {
    bulkFieldIds = [];
  }

  function fieldGroupName(field) {
    const group = state.groupForField ? state.groupForField(field) : null;
    return group ? group.name : "";
  }

  function fieldGroups() {
    return state.groupedFields({ includeUnassigned: false });
  }

  function cropYear(dateText) {
    return String(dateText || U.today()).slice(0, 4);
  }

  function latestPanicleLog(fieldId, dateText) {
    const year = cropYear(dateText);
    if (state.growthSummaryFor) return state.growthSummaryFor(fieldId, year, { asOfDate: dateText }).panicleLog;
    return state.growthLogsFor(fieldId)
      .filter((log) => String(log.date || "").startsWith(`${year}-`) && String(log.date || "") <= String(dateText) && U.number(log.panicleLengthMm, 0) > 0)
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
  }

  function targetFieldsForStageRecord(kind) {
    const selectedField = state.field(U.$("gField").value);
    const mode = U.$("gPanicleTargetMode");
    const groupSelect = U.$("gPanicleGroup");
    if (!selectedField) return { name: "", fields: [], skipped: [] };
    if (!mode || mode.value !== "group") {
      if (bulkFieldIds.length > 1 && !U.$("editGrowthId").value) {
        const date = U.$("gDate").value || U.today();
        const fields = bulkFieldIds.map(id => state.field(id)).filter(Boolean);
        const recorded = field => kind === "heading" ? Boolean(observedHeadingDate(field.fieldId, date)) : Boolean(latestPanicleLog(field.fieldId, date));
        return { name: `選択した${fields.length}圃場`, fields: fields.filter(field => !recorded(field)), skipped: fields.filter(recorded) };
      }
      const alreadyRecorded = kind === "heading" && observedHeadingDate(selectedField.fieldId, U.$("gDate").value || U.today());
      return { name: selectedField.name, fields: alreadyRecorded ? [] : [selectedField], skipped: alreadyRecorded ? [selectedField] : [] };
    }
    const group = fieldGroups().find((item) => item.fieldGroupId === groupSelect.value);
    if (!group) return { name: "", fields: [], skipped: [] };
    const date = U.$("gDate").value || U.today();
    const skip = kind === "heading"
      ? (field) => Boolean(observedHeadingDate(field.fieldId, date))
      : (field) => Boolean(latestPanicleLog(field.fieldId, date));
    const fields = group.fields.filter((field) => !skip(field));
    const skipped = group.fields.filter(skip);
    return { name: `${group.name}グループ`, fields, skipped };
  }

  function plantingDateForYear(fieldId, year) {
    return state.fieldWorksFor(fieldId)
      .filter((work) => String(work.date || "").startsWith(`${year}-`) && /田植/.test(String(work.workName || "")))
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0]?.date || "";
  }

  function previousPanicleReference(fieldId, dateText) {
    const year = Number(cropYear(dateText));
    if (!Number.isFinite(year)) return null;
    const previousYear = String(year - 1);
    const log = state.growthLogsFor(fieldId)
      .filter((item) => String(item.date || "").startsWith(`${previousYear}-`) && U.number(item.panicleLengthMm, 0) > 0)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] || null;
    if (!log) return null;
    const planting = plantingDateForYear(fieldId, previousYear);
    const dap = planting ? U.daysBetween(planting, log.date) : "";
    return { log, planting, dap };
  }

  function renderPanicleEntryState() {
    const field = state.field(U.$("gField").value);
    const targets = targetFieldsForStageRecord("panicle");
    const latest = field && latestPanicleLog(field.fieldId, U.$("gDate").value);
    const editing = U.$("editGrowthId").value;
    const section = U.$("growthPanicleSection");
    const input = U.$("gPanicleLengthMm");
    const bulk = document.querySelector('[data-action="growth-bulk-panicle"]');
    const isGroup = U.$("gPanicleTargetMode") && U.$("gPanicleTargetMode").value === "group";
    const locked = Boolean(!editing && (isGroup || bulkFieldIds.length > 1 ? !targets.fields.length : latest));
    if (section) {
      section.classList.toggle("panicle-recorded", locked);
      if (locked && entryKind !== "heading") section.open = false;
    }
    if (input) input.disabled = locked;
    if (bulk) bulk.classList.toggle("hidden", locked);
  }

  function renderPanicleTargets() {
    const mode = U.$("gPanicleTargetMode");
    const group = U.$("gPanicleGroup");
    const label = U.$("gPanicleGroupLabel");
    const notice = U.$("gPanicleTargetNotice");
    if (!mode || !group || !label || !notice) return;
    const groups = fieldGroups();
    U.setOptions(group, groups.map((item) => ({ value: item.fieldGroupId, label: `${item.name}グループ (${item.fields.length}圃場)` })), group.value || (groups[0] && groups[0].fieldGroupId) || "");
    const isGroup = mode.value === "group";
    label.classList.toggle("hidden", !isGroup || !groups.length);
    const selected = groups.find((item) => item.fieldGroupId === group.value);
    if (!isGroup) {
      const field = state.field(U.$("gField").value);
      const quickHeading = document.querySelector('[data-action="save-heading-observed"]');
      const headingDate = field ? observedHeadingDate(field.fieldId, U.$("gDate").value || U.today()) : "";
      if (quickHeading) quickHeading.disabled = !targetFieldsForStageRecord("heading").fields.length;
      if (bulkFieldIds.length > 1 && !U.$("editGrowthId").value) {
        const targets = targetFieldsForStageRecord(entryKind === "heading" ? "heading" : "panicle");
        notice.textContent = `${bulkFieldIds.length}圃場：${bulkFieldIds.map(id => state.field(id)?.name || "").join("・")}。記録済み${targets.skipped.length}圃場を除き、${targets.fields.length}圃場へ保存します。`;
        return;
      }
      notice.textContent = field
        ? (headingDate ? `${field.name} は出穂確認済みです。修正はタイムラインから行えます。` : `${field.name} に個別記録します`)
        : "圃場を選択してください";
      return;
    }
    if (!selected) {
      notice.textContent = "グループを選択してください";
      return;
    }
    const varieties = new Set(selected.fields.map((field) => field.varietyId).filter(Boolean));
    const plantingDates = new Set(selected.fields.map((field) => plantingDateForYear(field.fieldId, cropYear(U.$("gDate").value))).filter(Boolean));
    const caution = varieties.size > 1 || plantingDates.size > 1 ? " 品種または田植日が異なる圃場があります。" : "";
    const panicleTargets = targetFieldsForStageRecord("panicle");
    const headingTargets = targetFieldsForStageRecord("heading");
    const quickHeading = document.querySelector('[data-action="save-heading-observed"]');
    const recorded = panicleTargets.skipped.length ? ` 幼穂入力済み ${panicleTargets.skipped.length}圃場は除外します。` : "";
    const headed = headingTargets.skipped.length ? ` 出穂確認済み ${headingTargets.skipped.length}圃場は除外します。` : "";
    const targets = entryKind === "heading" ? headingTargets : panicleTargets;
    const complete = !targets.fields.length
      ? " 登録済みです。修正はタイムラインから行えます。"
      : "";
    if (quickHeading) quickHeading.disabled = !headingTargets.fields.length;
    notice.textContent = `${selected.name}グループの${selected.fields.length}圃場が対象です。${entryKind === "heading" ? "出穂日" : "幼穂長"}を未記録の${targets.fields.length}圃場へ保存します。${entryKind === "heading" ? headed : recorded}${complete}${caution}`;
  }

  function setInputMode(mode) {
    inputMode = mode === "detail" ? "detail" : "simple";
    localStorage.setItem("riceGrowthInputMode", inputMode);
    const form = U.$("growthForm");
    if (form) form.dataset.growthMode = inputMode;
    if (inputMode === "detail" && U.$("growthMeasurementsSection")) U.$("growthMeasurementsSection").open = true;
    U.$$("[data-growth-mode-select]").forEach((button) => {
      button.classList.toggle("active", button.dataset.growthModeSelect === inputMode);
      button.setAttribute("aria-pressed", String(button.dataset.growthModeSelect === inputMode));
    });
  }

  function parseTargetRange(value) {
    const nums = String(value || "").match(/\d+(?:\.\d+)?/g);
    if (!nums || !nums.length) return null;
    const first = U.number(nums[0], 0);
    const second = nums[1] ? U.number(nums[1], first) : first;
    return { min: Math.min(first, second), max: Math.max(first, second) };
  }

  function renderChips(containerId, selectId, options) {
    const el = U.$(containerId);
    const select = U.$(selectId);
    if (!el || !select) return;
    const value = select.value;
    el.innerHTML = options.map((opt) => {
      const item = typeof opt === "string" ? { value: opt, label: opt } : opt;
      return `<button type="button" class="${String(item.value) === String(value) ? "active" : ""}" data-growth-select="${U.attr(selectId)}" data-growth-value="${U.attr(item.value)}">${U.escapeHTML(item.text || item.label)}</button>`;
    }).join("");
  }

  function renderChoiceControls() {
    renderChips("gLeafChips", "gLeaf", S.LEAF_COLOR_LEVELS.map((level) => ({ value: level.value, label: level.label, text: `${level.value} ${level.text}` })));
  }

  function renderTargetPanel() {
    const el = U.$("growthTargetPanel");
    if (!el) return;
    const field = state.field(U.$("gField").value);
    const variety = field ? state.variety(field.varietyId) : null;
    const date = U.$("gDate").value || U.today();
    const dap = U.daysAfterPlanting(field, date);
    const tillers = U.number(U.$("gTillerCount") && U.$("gTillerCount").value, 0);
    const target = variety && variety.targetTillers || "";
    const drainageStarted = !!(field && field.drainageStartDate && String(field.drainageStartDate) <= String(date));
    const panicleLength = U.number(U.$("gPanicleLengthMm") && U.$("gPanicleLengthMm").value, 0);
    const range = parseTargetRange(target);
    let targetLine = "分げつ目標は栽培レシピで設定できます。";
    let pct = 0;
    const latestPanicle = field && latestPanicleLog(field.fieldId, date);
    if (drainageStarted) {
      targetLine = panicleLength > 0
        ? `中干し後 / 幼穂 ${panicleLength}mm を記録中。葉色・幼穂長を確認`
        : (latestPanicle ? `中干し後 / 幼穂確認済み (${U.fd(latestPanicle.date)})。葉色・出穂を中心に記録` : "中干し後 / 分げつ目標は完了。葉色・幼穂長を中心に記録");
    } else if (range && tillers > 0) {
      pct = Math.max(5, Math.min(100, (tillers / Math.max(1, range.min)) * 100));
      if (tillers < range.min) targetLine = `目標 ${target} / 現在 ${tillers}本 / あと${Math.round((range.min - tillers) * 10) / 10}本`;
      else if (tillers <= range.max) targetLine = `目標 ${target} / 現在 ${tillers}本 / 目標圏内`;
      else targetLine = `目標 ${target} / 現在 ${tillers}本 / 目標より多め`;
    } else if (target) {
      targetLine = `目標 ${target} / 分げつ数を入れると差分を表示`;
    }
    el.innerHTML = `
      <div class="growth-target-card">
        <div>
          <b>${U.escapeHTML(field && field.name || "圃場")}</b>
          <span>${U.escapeHTML(variety && variety.name || "品種未設定")}${dap !== "" ? ` / 田植後${U.escapeHTML(String(dap))}日` : ""}</span>
        </div>
        <p>${U.escapeHTML(targetLine)}</p>
        ${drainageStarted ? "" : `<i><span style="width:${U.attr(String(pct || 18))}%"></span></i>`}
      </div>
    `;
  }

  function observedHeadingDate(fieldId, dateText) {
    const year = cropYear(dateText);
    // 同じ年の出穂確認は一件だけにする。後日入力や過去日入力でも
    // 既存の実測日を見逃して、積算温度の基準を二重に作らない。
    if (state.growthSummaryFor) return state.growthSummaryFor(fieldId, year).headingDate;
    return state.growthLogsFor(fieldId)
      .filter((log) => String(log.date || "").startsWith(`${year}-`))
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .find((log) => log.headingObserved)?.date || "";
  }

  function renderPaniclePanel() {
    const el = U.$("growthPaniclePanel");
    if (!el) return;
    const field = state.field(U.$("gField").value);
    const variety = field ? state.variety(field.varietyId) : null;
    const lengthValue = U.$("gPanicleLengthMm") && U.$("gPanicleLengthMm").value;
    const date = U.$("gDate").value || U.today();
    if (!field || !/コシヒカリ/.test(String(variety && variety.name || ""))) {
      el.innerHTML = `
        <div class="growth-panicle-card idle">
          <div><b>幼穂の記録</b><span>${U.escapeHTML(variety && variety.name || "品種未設定")}</span></div>
          <p>幼穂長は記録できます。出穂予測の基準はこの品種では準備中です</p>
        </div>
      `;
      return;
    }
    const headingDate = observedHeadingDate(field.fieldId, date);
    const latest = latestPanicleLog(field.fieldId, date);
    const previous = previousPanicleReference(field.fieldId, date);
    const existingLength = latest && latest.panicleLengthMm;
    const observedDate = lengthValue || !latest ? date : latest.date;
    const estimate = RiceOS.agro && RiceOS.agro.panicleEstimate
      ? RiceOS.agro.panicleEstimate(field, lengthValue || existingLength, observedDate)
      : null;
    if (headingDate) {
      el.innerHTML = `
        <div class="growth-panicle-card complete">
          <div><b>幼穂・出穂予測</b><span>コシヒカリ基準</span></div>
          <strong>出穂確認済み</strong>
          <p>${U.escapeHTML(U.fd(headingDate))} を実績として登録済みです</p>
        </div>
      `;
      return;
    }
    if (latest && !lengthValue) {
      el.innerHTML = `
        <div class="growth-panicle-card complete">
          <div><b>幼穂確認済み</b><span>再測定は不要</span></div>
          <strong>${U.escapeHTML(String(existingLength))}mm を ${U.escapeHTML(U.fd(latest.date))} に記録</strong>
          <p>${estimate && estimate.supported ? `出穂目安 ${U.fd(estimate.date)}ごろ` : "次は葉色と出穂確認を記録"}</p>
          <small>${previous ? `前年は ${U.fd(previous.log.date)}${previous.dap === "" ? "" : `（田植後${previous.dap}日）`}` : "修正する場合は生育タイムラインからこの記録を編集します"}</small>
        </div>
      `;
      return;
    }
    if (!estimate || !estimate.supported) {
      el.innerHTML = `
        <div class="growth-panicle-card idle">
          <div><b>幼穂・出穂予測</b><span>コシヒカリ基準</span></div>
          <p>幼穂長を入力すると、出穂の目安を表示します</p>
          <small>${previous ? `前年の確認: ${U.fd(previous.log.date)}${previous.dap === "" ? "" : ` / 田植後${previous.dap}日`}` : "1mm: 約25日前 / 2mm: 約21日前 / 10mm: 約18日前"}</small>
        </div>
      `;
      return;
    }
    el.innerHTML = `
      <div class="growth-panicle-card">
        <div><b>幼穂・出穂予測</b><span>${U.escapeHTML(estimate.source)}</span></div>
        <strong>出穂まで あと約${U.escapeHTML(String(estimate.daysToHeading))}日</strong>
        <p>出穂目安 ${U.escapeHTML(U.fd(estimate.date))}ごろ</p>
        <small>幼穂 ${U.escapeHTML(String(estimate.lengthMm))}mm / ${U.escapeHTML(estimate.stage)} / 予測幅 ${U.escapeHTML(U.fd(estimate.rangeStart))}〜${U.escapeHTML(U.fd(estimate.rangeEnd))}${previous ? ` / 前年確認 ${U.escapeHTML(U.fd(previous.log.date))}${previous.dap === "" ? "" : `（田植後${U.escapeHTML(String(previous.dap))}日）`}` : ""}</small>
      </div>
    `;
  }

  function resetForm() {
    sourceScheduleId = "";
    photoSession += 1;
    headingSaveApproved = false;
    closeHeadingConfirm();
    U.$("growthHeading").textContent = "生育ログ";
    U.$("editGrowthId").value = "";
    U.$("gDate").value = U.today();
    if (state.activeFields()[0]) U.$("gField").value = state.activeFields()[0].fieldId;
    if (U.$("gLeafCount")) U.$("gLeafCount").value = "";
    if (U.$("gTillerCount")) U.$("gTillerCount").value = "";
    if (U.$("gPlantHeight")) U.$("gPlantHeight").value = "";
    if (U.$("gPanicleLengthMm")) U.$("gPanicleLengthMm").value = "";
    U.$("gLeaf").value = "3";
    if (U.$("gObservedStage")) U.$("gObservedStage").value = "";
    if (U.$("gStageConfirmed")) U.$("gStageConfirmed").checked = false;
    if (U.$("gMeasurementCount")) U.$("gMeasurementCount").value = "";
    if (U.$("gMeasurementMethod")) U.$("gMeasurementMethod").value = "";
    if (U.$("gRecordedBy")) U.$("gRecordedBy").value = "";
    if (U.$("gCorrectionReason")) U.$("gCorrectionReason").value = "";
    if (U.$("gHeadingObserved")) U.$("gHeadingObserved").checked = false;
    U.$("gPhoto").value = "";
    U.$("gPhotoFile").value = "";
    U.$("gMemo").value = "";
    U.$("gPhotoPreview").src = "";
    U.$("gPhotoPreview").dataset.photoData = "";
    U.$("gPhotoPreview").classList.add("hidden");
    entryKind = "observation";
    entryDirty = false;
    U.$("growthStatusSection").open = true;
    U.$("growthPhotoSection").open = false;
    U.$("growthMemoSection").open = true;
    if (U.$("growthMeasurementsSection")) U.$("growthMeasurementsSection").open = false;
    clearBulkFields();
    if (U.$("gPanicleTargetMode")) U.$("gPanicleTargetMode").value = "field";
    renderChoiceControls();
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
    const deleteButton = U.$("deleteGrowthButton");
    if (deleteButton) deleteButton.classList.add("hidden");
    syncEntryView();
  }

  function prefillField(fieldId) {
    resetForm();
    U.$("gField").value = fieldId;
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
  }

  function prefillDate(date, fieldId) {
    resetForm();
    U.$("gDate").value = date || U.today();
    if (fieldId) U.$("gField").value = fieldId;
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
  }

  function prefillFields(date, fieldIds) {
    resetForm();
    U.$("gDate").value = date || U.today();
    setBulkFields(fieldIds || []);
    if (bulkFieldIds[0]) U.$("gField").value = bulkFieldIds[0];
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
    syncEntryView();
    U.toast(`${bulkFieldIds.length}圃場へ同じ生育ログを登録します`);
  }

  function prefillStageRecord(date, fieldIds, options = {}) {
    prefillFields(date, fieldIds);
    sourceScheduleId = options.sourceScheduleId || "";
    const schedule = state.data().schedules.find(item => item.scheduleId === sourceScheduleId);
    entryKind = options.entryKind === "heading" || /出穂/.test(String(schedule && schedule.title || "")) ? "heading" : "panicle";
    const ids = (fieldIds || []).filter(Boolean);
    const matchingGroup = fieldGroups().find((group) => group.fields.length === ids.length && group.fields.every((field) => ids.includes(field.fieldId)));
    if (matchingGroup) {
      U.$("gPanicleTargetMode").value = "group";
      U.$("gPanicleGroup").value = matchingGroup.fieldGroupId;
      renderPanicleTargets();
    }
    const section = U.$("growthPanicleSection");
    if (section) section.open = true;
    syncEntryView();
    if (entryKind === "panicle") setTimeout(() => U.$("gPanicleLengthMm")?.focus(), 40);
  }

  function renderOptions() {
    U.setOptions(U.$("gField"), state.activeFields().map((f) => ({ value: f.fieldId, label: f.name })), U.$("gField").value);
    if (U.$("growthFilterField")) {
      U.setOptions(U.$("growthFilterField"), [{ value: "all", label: "全圃場" }, ...state.activeFields().map((f) => ({ value: f.fieldId, label: f.name }))], U.$("growthFilterField").value || "all");
    }
    if (U.$("growthRange")) {
      U.setOptions(U.$("growthRange"), [
        { value: "day", label: "日" },
        { value: "week", label: "週" },
        { value: "month", label: "月" },
        { value: "season", label: "シーズン" }
      ], U.$("growthRange").value || "season");
    }
    U.setOptions(U.$("gLeaf"), S.LEAF_COLOR_LEVELS.map((level) => ({ value: level.value, label: level.label })), U.$("gLeaf").value || "3");
    renderChoiceControls();
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
  }

  function compareCard(label, log) {
    if (!log) {
      return `<div class="growth-compare-card empty"><b>${U.escapeHTML(label)}</b><span>記録なし</span></div>`;
    }
    const field = state.field(log.fieldId);
    const dap = U.daysAfterPlanting(field, log.date);
    return `
      <div class="growth-compare-card">
        <b>${U.escapeHTML(label)} ${U.escapeHTML(U.fd(log.date))}</b>
        <span>${U.escapeHTML(field && field.name || "")}${dap !== "" ? ` / 田植後${U.escapeHTML(String(dap))}日` : ""}</span>
        <small>分げつ ${U.escapeHTML(log.tillerCount || "-")} / 葉数 ${U.escapeHTML(log.leafCount || "-")} / 草丈 ${U.escapeHTML(log.plantHeightCm || "-")}cm</small>
        ${log.photoData ? `<img src="${U.attr(log.photoData)}" alt="">` : ""}
      </div>
    `;
  }

  function renderComparePanel() {
    const panel = U.$("growthComparePanel");
    if (!panel) return;
    const fieldId = U.$("growthFilterField") && U.$("growthFilterField").value !== "all" ? U.$("growthFilterField").value : U.$("gField").value;
    const logs = state.data().growthLogs
      .filter((log) => !fieldId || log.fieldId === fieldId)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const latest = logs[0];
    const range = U.lastYearSamePeriod(latest ? latest.date : U.today(), 14);
    const lastYear = logs.find((log) => U.inDateRange(log.date, range.start, range.end));
    panel.innerHTML = `
      <div class="section-title compact">
        <h3>写真・去年比較</h3>
        <span class="muted">${U.escapeHTML(U.fd(range.start))} - ${U.escapeHTML(U.fd(range.end))}</span>
      </div>
      <div class="growth-compare-grid">
        ${compareCard("今年", latest)}
        ${compareCard("去年同時期", lastYear)}
      </div>
    `;
  }

  function renderTimeline() {
    const fieldFilter = U.$("growthFilterField") ? U.$("growthFilterField").value || "all" : "all";
    const range = U.$("growthRange") ? U.$("growthRange").value || "season" : "season";
    let rows = state.data().growthLogs.slice();
    if (fieldFilter !== "all") rows = rows.filter((log) => log.fieldId === fieldFilter);
    if (range === "day") rows = rows.filter((log) => log.date === U.today());
    if (range === "week") rows = rows.filter((log) => U.daysSince(log.date) !== "" && U.daysSince(log.date) <= 7);
    if (range === "month") rows = rows.filter((log) => U.daysSince(log.date) !== "" && U.daysSince(log.date) <= 31);
    rows = rows.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 80);
    U.$("growthCount").textContent = `${rows.length}件`;
    const timeline = U.$("growthTimelineSection");
    if (timeline) timeline.open = timelineOpen;
    renderLatestPanel(rows);
    U.$("growthTimeline").innerHTML = rows.length ? rows.map((log) => {
      const field = state.field(log.fieldId);
      const variety = field ? state.variety(field.varietyId) : null;
      const dap = U.daysAfterPlanting(field, log.date);
      const leafScore = RiceOS.alerts.leafScore(log);
      const score = Math.max(1, Math.min(5, Math.round(U.number(leafScore, 3))));
      const day = new Date(`${log.date}T00:00:00`);
      const shortDate = Number.isNaN(day.getTime()) ? "-" : `${day.getMonth() + 1}/${day.getDate()}`;
      const target = variety && variety.targetTillers || "";
      const photo = log.photoData || "";
      const targetText = target && log.tillerCount ? `分げつ目標 ${target} / 現在 ${log.tillerCount}本` : "";
      const panicle = RiceOS.agro && RiceOS.agro.panicleEstimate
        ? RiceOS.agro.panicleEstimate(field, log.panicleLengthMm, log.date)
        : null;
      const panicleText = panicle && panicle.supported
        ? `幼穂 ${panicle.lengthMm}mm / 出穂まで約${panicle.daysToHeading}日 / ${U.fd(panicle.date)}ごろ`
        : (log.panicleLengthMm ? `幼穂 ${log.panicleLengthMm}mm` : "");
      return `
        <article class="growth-card timeline-card ${photo ? "has-photo" : ""}">
          <time class="timeline-date-badge" datetime="${U.attr(log.date)}" title="${U.attr(U.fd(log.date))}">
            <b>${U.escapeHTML(shortDate)}</b><span>${U.escapeHTML(U.weekday(log.date))}</span>
          </time>
          <div class="timeline-card-body">
            <div class="timeline-card-head compact">
              <div>
                <b>${U.escapeHTML(field && field.name || "圃場")}</b>
                <span>${U.escapeHTML(variety && variety.name || "品種未設定")}${dap !== "" ? ` / 田植後${U.escapeHTML(String(dap))}日` : ""}</span>
              </div>
              <div class="timeline-leaf-gauge" aria-label="葉色 ${U.attr(String(score))}">
                <small>葉色</small><b>${U.escapeHTML(String(score))}</b>
                <i>${"●".repeat(score)}${"○".repeat(Math.max(0, 5 - score))}</i>
              </div>
            </div>
            <div class="metric-row timeline-metrics">
              <span><small>葉数</small><b>${U.escapeHTML(log.leafCount || "-")}</b></span>
              <span><small>分げつ</small><b>${U.escapeHTML(log.tillerCount || "-")}</b><em>本</em></span>
              <span><small>草丈</small><b>${U.escapeHTML(log.plantHeightCm || "-")}</b><em>cm</em></span>
            </div>
            ${targetText ? `<div class="target-note timeline-target-note">${U.escapeHTML(targetText)}</div>` : ""}
            ${panicleText ? `<div class="timeline-panicle-note compact">🌾 ${U.escapeHTML(panicleText)}</div>` : ""}
            ${log.memo ? `<p class="timeline-memo">${U.escapeHTML(log.memo)}</p>` : ""}
            ${log.photo && !photo ? `<small class="muted">写真: ${U.escapeHTML(log.photo)}</small>` : ""}
          </div>
          ${photo ? `<img class="timeline-photo-thumb" src="${U.attr(photo)}" alt="${U.attr(field && field.name || "生育写真")}">` : ""}
          <details class="timeline-menu">
            <summary aria-label="この記録を操作" title="操作メニュー">…</summary>
            <div><button class="secondary" data-growth-action="edit" data-id="${U.attr(log.logId)}">編集</button><button class="danger" data-growth-action="delete" data-id="${U.attr(log.logId)}">削除</button></div>
          </details>
        </article>
      `;
    }).join("") : '<div class="empty timeline-empty"><b>まだ生育ログはありません。</b><span>記録を追加すると、写真・葉色・分げつ・草丈がタイムラインで並びます。</span></div>';
    renderComparePanel();
  }

  function latestDelta(latest, previous, key, suffix) {
    const now = U.number(latest && latest[key], NaN);
    const before = U.number(previous && previous[key], NaN);
    if (!Number.isFinite(now) || !Number.isFinite(before)) return "前回比較なし";
    const delta = Math.round((now - before) * 10) / 10;
    return `${delta > 0 ? "+" : ""}${delta}${suffix || ""}`;
  }

  function renderLatestPanel(rows) {
    const panel = U.$("growthLatestPanel");
    if (!panel) return;
    const latest = rows[0];
    if (!latest) {
      panel.innerHTML = '<div class="growth-latest-empty"><b>まだ生育記録はありません</b><span>今日の観察から始めましょう</span></div>';
      return;
    }
    const field = state.field(latest.fieldId);
    const previous = rows.filter((item) => item.fieldId === latest.fieldId && item.logId !== latest.logId)[0];
    const leaf = latest.leafColorScore || S.leafColorScoreFromText(latest.leafColor) || "-";
    const panicle = latest.panicleLengthMm ? `${latest.panicleLengthMm}mm` : "未入力";
    panel.innerHTML = `
      <div class="growth-latest-head"><div><b>最新の生育</b><span>${U.escapeHTML(field && field.name || "圃場")} / ${U.escapeHTML(U.fd(latest.date))}</span></div>${latest.photoData ? `<img src="${U.attr(latest.photoData)}" alt="">` : ""}</div>
      <div class="growth-latest-metrics">
        <span>葉色<b>${U.escapeHTML(String(leaf))}</b></span>
        <span>分げつ<b>${U.escapeHTML(latest.tillerCount || "-")}</b><small>${U.escapeHTML(latestDelta(latest, previous, "tillerCount", "本"))}</small></span>
        <span>草丈<b>${U.escapeHTML(latest.plantHeightCm || "-")}</b><small>cm</small></span>
        <span>幼穂<b>${U.escapeHTML(panicle)}</b><small>${U.escapeHTML(latestDelta(latest, previous, "panicleLengthMm", "mm"))}</small></span>
      </div>
    `;
  }

  function render() {
    timelineOpen = false;
    renderOptions();
    setInputMode(inputMode);
    renderTimeline();
    syncEntryView();
  }

  function fillEdit(log) {
    photoSession += 1;
    sourceScheduleId = log.sourceScheduleId || "";
    clearBulkFields();
    headingSaveApproved = false;
    closeHeadingConfirm();
    U.$("growthHeading").textContent = "生育ログを編集";
    U.$("editGrowthId").value = log.logId;
    const deleteButton = U.$("deleteGrowthButton");
    if (deleteButton) deleteButton.classList.remove("hidden");
    U.$("gDate").value = log.date;
    U.$("gField").value = log.fieldId;
    U.$("gPanicleTargetMode").value = "field";
    if (U.$("gLeafCount")) U.$("gLeafCount").value = log.leafCount || "";
    if (U.$("gTillerCount")) U.$("gTillerCount").value = log.tillerCount || "";
    if (U.$("gPlantHeight")) U.$("gPlantHeight").value = log.plantHeightCm || "";
    if (U.$("gPanicleLengthMm")) U.$("gPanicleLengthMm").value = log.panicleLengthMm || "";
    U.$("gLeaf").value = log.leafColorScore || S.leafColorScoreFromText(log.leafColor) || "3";
    if (U.$("gObservedStage")) U.$("gObservedStage").value = log.observedStage || "";
    if (U.$("gStageConfirmed")) U.$("gStageConfirmed").checked = Boolean(log.stageConfirmed);
    if (U.$("gMeasurementCount")) U.$("gMeasurementCount").value = log.measurementCount || "";
    if (U.$("gMeasurementMethod")) U.$("gMeasurementMethod").value = log.measurementMethod || "";
    if (U.$("gRecordedBy")) U.$("gRecordedBy").value = log.recordedBy || "";
    if (U.$("gCorrectionReason")) U.$("gCorrectionReason").value = log.correctionReason || "";
    if (U.$("gHeadingObserved")) U.$("gHeadingObserved").checked = Boolean(log.headingObserved);
    U.$("gPhoto").value = log.photo || "";
    U.$("gMemo").value = log.memo || "";
    U.$("gPhotoFile").value = "";
    U.$("gPhotoPreview").dataset.photoData = log.photoData || "";
    U.$("gPhotoPreview").src = log.photoData || "";
    U.$("gPhotoPreview").classList.toggle("hidden", !log.photoData);
    if (log.leafCount || log.plantHeightCm) {
      setInputMode("detail");
    }
    renderChoiceControls();
    renderPanicleEntryState();
    renderPanicleTargets();
    renderPaniclePanel();
    renderTargetPanel();
    entryKind = log.headingObserved ? "heading" : U.number(log.panicleLengthMm, 0) > 0 ? "panicle" : "observation";
    entryDirty = false;
    U.$("growthStatusSection").open = entryKind === "observation";
    syncEntryView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function editLog(logId) {
    const log = state.data().growthLogs.find((item) => item.logId === logId);
    if (log) fillEdit(log);
  }

  function headingLogForField(fieldId, dateText) {
    const year = cropYear(dateText);
    return state.growthLogsFor(fieldId, year)
      .filter((log) => log.headingObserved)
      .slice()
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))[0] || null;
  }

  function closeHeadingConfirm() {
    const sheet = U.$("headingConfirmSheet");
    if (!sheet) return;
    sheet.classList.add("hidden");
    sheet.setAttribute("aria-hidden", "true");
    pendingHeadingSave = null;
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
  }

  function openExistingHeadingRecord(targets) {
    const existing = (targets.skipped || []).map((field) => headingLogForField(field.fieldId, U.$("gDate").value || U.today())).find(Boolean);
    if (!existing) return;
    closeHeadingConfirm();
    fillEdit(existing);
    U.toast("登録済みの出穂確認を編集します");
  }

  function requestHeadingConfirmation(targets, onApprove) {
    const sheet = U.$("headingConfirmSheet");
    if (!sheet) {
      if (confirm("圃場全体で、4〜5割ほどの穂が止葉から出ていますか？\nこの日付を出穂後の積算温度・水管理・収穫目安の基準にします。")) onApprove();
      return;
    }
    const date = U.$("gDate").value || U.today();
    U.$("headingConfirmDate").textContent = U.fd(date);
    U.$("headingConfirmTarget").textContent = `${targets.name || "選択した圃場"}${targets.fields.length > 1 ? ` ${targets.fields.length}圃場` : ""}`;
    const existing = U.$("headingConfirmExisting");
    const skipped = targets.skipped || [];
    existing.classList.toggle("hidden", !skipped.length);
    existing.textContent = skipped.length ? `${skipped.map((field) => field.name).join("・")} は出穂確認済みです。新規追加せず、必要なら登録済みの記録を編集します。` : "";
    pendingHeadingSave = { targets, onApprove };
    sheet.classList.remove("hidden");
    sheet.setAttribute("aria-hidden", "false");
    if (RiceOS.app && RiceOS.app.syncBackButton) RiceOS.app.syncBackButton();
  }

  function saveHeadingObservedOnly() {
    if (!U.$("gDate").value || !U.$("gDate").checkValidity()) {
      alert("実施日を入力してください。");
      return;
    }
    if (!U.$("gField").value) {
      alert("圃場を選んでください。");
      return;
    }
    const targets = targetFieldsForStageRecord("heading");
    if (!targets.fields.length) {
      openExistingHeadingRecord(targets);
      return;
    }
    requestHeadingConfirmation(targets, () => saveHeadingObservedRecords(targets));
  }

  function saveHeadingObservedRecords(targets) {
    const records = targets.fields.map((field) => ({
        sourceScheduleId,
        date: U.$("gDate").value,
        fieldId: field.fieldId,
        leafColorScore: U.$("gLeaf").value || "3",
        leafColor: S.leafColorLabel(U.$("gLeaf").value || "3"),
        weed: "-",
        gas: "-",
        water: "-",
        headingObserved: true,
        observedStage: "heading",
        stageConfirmed: true,
        stageEvidenceType: "heading-observation",
        recordedBy: U.$("gRecordedBy") ? U.$("gRecordedBy").value : "",
        memo: U.$("gMemo").value || "出穂確認"
      }));
    const saved = state.saveGrowthLogsBatch(records, `${targets.name || "圃場"}の出穂を登録しました`);
    if (saved === null) return;
    U.toast(`${targets.name || "圃場"}に出穂を${targets.fields.length}件登録しました`);
    resetForm();
    RiceOS.screens.photos?.onGrowthSaved?.();
  }

  function bind() {
    U.$("screen-growth").addEventListener("click", event => {
      const tab = event.target.closest("button[data-growth-entry]");
      if (tab) changeEntryKind(tab.dataset.growthEntry);
      if (event.target.closest("[data-growth-heading-early]")) U.toast("出穂日は保存しませんでした。現場の状態に合わせて登録できます。");
    });
    U.$("growthForm").addEventListener("input", () => { entryDirty = true; });
    U.$("growthForm").addEventListener("change", () => { entryDirty = true; syncEntryView(); });
    U.$("gField").addEventListener("change", () => { clearBulkFields(); U.$("gPanicleTargetMode").value = "field"; syncEntryView(); });
    U.$("growthForm").addEventListener("click", (event) => {
      const modeButton = event.target.closest("[data-growth-mode-select]");
      if (modeButton) {
        setInputMode(modeButton.dataset.growthModeSelect);
        return;
      }
      const quickHeading = event.target.closest('[data-action="save-heading-observed"]');
      if (quickHeading) {
        if (U.$("editGrowthId").value) return;
        saveHeadingObservedOnly();
        return;
      }
      const button = event.target.closest("[data-growth-select]");
      if (!button) return;
      const select = U.$(button.dataset.growthSelect);
      if (!select) return;
      select.value = button.dataset.growthValue;
      entryDirty = true;
      renderChoiceControls();
      renderTargetPanel();
    });

    ["gField", "gDate", "gTillerCount", "gLeafCount", "gPlantHeight", "gPanicleLengthMm", "gLeaf", "gObservedStage", "gStageConfirmed", "gHeadingObserved"].forEach((id) => {
      const el = U.$(id);
      if (!el) return;
      el.addEventListener("input", () => {
        renderChoiceControls();
        renderPanicleEntryState();
        renderPaniclePanel();
        renderPanicleTargets();
        renderTargetPanel();
      });
      el.addEventListener("change", () => {
        renderChoiceControls();
        renderPanicleEntryState();
        renderPaniclePanel();
        renderPanicleTargets();
        renderTargetPanel();
      });
    });

    U.$("gPhotoFile").addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const session = ++photoSession;
      pendingPhoto = session;
      try {
        const dataUrl = await U.imageFileToDataUrl(file);
        if (session !== photoSession) return;
        U.$("gPhotoPreview").src = dataUrl;
        U.$("gPhotoPreview").dataset.photoData = dataUrl;
        U.$("gPhotoPreview").classList.remove("hidden");
        if (!U.$("gPhoto").value) U.$("gPhoto").value = file.name || "写真あり";
        entryDirty = true;
        U.toast("写真を追加しました");
      } catch (error) {
        if (session === photoSession) alert(error.message);
      } finally {
        if (pendingPhoto === session) pendingPhoto = null;
      }
    });

    U.$("growthForm").addEventListener("submit", (event) => {
      event.preventDefault();
      if (pendingPhoto === photoSession) return U.toast("写真を読み込み中です。完了後に保存できます");
      if (!U.$("gDate").value || !U.$("gDate").checkValidity()) {
        alert("実施日を入力してください。");
        return;
      }
      if (!U.$("gField").value) {
        alert("圃場を選んでください。");
        return;
      }
      const existing = state.data().growthLogs.find((log) => log.logId === U.$("editGrowthId").value);
      if (!existing && entryKind === "heading") {
        saveHeadingObservedOnly();
        return;
      }
      if (!existing && entryKind === "panicle" && !(U.number(U.$("gPanicleLengthMm").value, 0) > 0)) {
        alert("幼穂長を0より大きい数値で入力してください。");
        return;
      }
      const headingObserved = U.$("gHeadingObserved") ? U.$("gHeadingObserved").checked : false;
      const approvedHeadingSave = headingSaveApproved;
      headingSaveApproved = false;
      if (headingObserved && !approvedHeadingSave && !(existing && existing.headingObserved)) {
        const headingTargets = targetFieldsForStageRecord("heading");
        if (!headingTargets.fields.length) {
          openExistingHeadingRecord(headingTargets);
          return;
        }
        requestHeadingConfirmation(headingTargets, () => {
          headingSaveApproved = true;
          U.$("growthForm").requestSubmit();
        });
        return;
      }
      const selectedStage = U.$("gObservedStage") ? U.$("gObservedStage").value : "";
      const inferredStage = headingObserved
        ? "heading"
        : selectedStage || (U.number(U.$("gPanicleLengthMm") && U.$("gPanicleLengthMm").value, 0) > 0 ? "panicle" : (U.$("gTillerCount") && U.$("gTillerCount").value !== "" ? "tillering" : ""));
      const common = {
        sourceScheduleId,
        logId: U.$("editGrowthId").value,
        date: U.$("gDate").value,
        leafCount: U.$("gLeafCount") ? U.$("gLeafCount").value : "",
        tillerCount: U.$("gTillerCount") ? U.$("gTillerCount").value : "",
        plantHeightCm: U.$("gPlantHeight") ? U.$("gPlantHeight").value : "",
        panicleLengthMm: U.$("gPanicleLengthMm") ? U.$("gPanicleLengthMm").value : "",
        leafColorScore: U.$("gLeaf").value,
        leafColor: S.leafColorLabel(U.$("gLeaf").value),
        weed: existing ? existing.weed || "-" : "-",
        gas: existing ? existing.gas || "-" : "-",
        water: existing ? existing.water || "-" : "-",
        headingObserved,
        observedStage: inferredStage,
        stageConfirmed: headingObserved || Boolean(U.$("gStageConfirmed") && U.$("gStageConfirmed").checked),
        stageEvidenceType: headingObserved ? "heading-observation" : (U.number(U.$("gPanicleLengthMm") && U.$("gPanicleLengthMm").value, 0) > 0 ? "panicle-measurement" : (Boolean(U.$("gStageConfirmed") && U.$("gStageConfirmed").checked) ? "manual-stage-observation" : "")),
        measurementCount: U.$("gMeasurementCount") ? U.$("gMeasurementCount").value : "",
        measurementMethod: U.$("gMeasurementMethod") ? U.$("gMeasurementMethod").value : "",
        stageEvidenceId: existing && existing.stageEvidenceId || "",
        recordedBy: U.$("gRecordedBy") ? U.$("gRecordedBy").value : "",
        correctionReason: U.$("gCorrectionReason") ? U.$("gCorrectionReason").value : existing && existing.correctionReason || "",
        photo: U.$("gPhoto").value,
        photoData: U.$("gPhotoPreview").dataset.photoData || "",
        memo: U.$("gMemo").value
      };
      const panicleTargets = targetFieldsForStageRecord("panicle");
      const headingTargets = targetFieldsForStageRecord("heading");
      const groupedStageTargets = headingObserved ? headingTargets : panicleTargets;
      const isStageRecord = !common.logId && Boolean(common.panicleLengthMm || headingObserved);
      const isGroupStageRecord = isStageRecord && (U.$("gPanicleTargetMode").value === "group" || bulkFieldIds.length > 1);
      if (isGroupStageRecord && !groupedStageTargets.fields.length) {
        U.toast(`${groupedStageTargets.name || "このグループ"}は、選択日の${headingObserved ? "出穂" : "幼穂"}をすでに登録済みです`);
        return;
      }
      const targets = isGroupStageRecord
        ? groupedStageTargets.fields.map((field) => field.fieldId)
        : (!common.logId && bulkFieldIds.length > 1 ? bulkFieldIds : [U.$("gField").value]);
      const stageLabel = headingObserved ? "出穂" : `幼穂長 ${common.panicleLengthMm}mm`;
      if (targets.length > 1 && common.panicleLengthMm && !confirm(`${groupedStageTargets.name || "選択した圃場"}の${targets.length}圃場へ、${stageLabel}を同じ日付で登録します。`)) return;
      const records = targets.map((fieldId) => ({
        ...common,
        logId: targets.length > 1 ? "" : common.logId,
        fieldId,
        // 一括観察では写真を複製せず、各圃場の記録容量を守る。
        photo: targets.length > 1 ? "" : common.photo,
        photoData: targets.length > 1 ? "" : common.photoData
      }));
      const saved = targets.length > 1
        ? state.saveGrowthLogsBatch(records, `${groupedStageTargets.name || "複数圃場"}へ${stageLabel}を登録しました`)
        : state.saveGrowthLog(records[0]);
      if (saved === null) return;
      const photoReturnRecord = records[0];
      resetForm();
      RiceOS.screens.photos?.onGrowthSaved?.(photoReturnRecord);
    });

    U.$("growthTimeline").addEventListener("click", (event) => {
      const button = event.target.closest("[data-growth-action]");
      if (!button) return;
      const id = button.dataset.id;
      const log = state.data().growthLogs.find((item) => item.logId === id);
      if (!log) return;
      if (button.dataset.growthAction === "delete") {
        if (confirm("この生育ログを削除しますか？") && state.deleteGrowthLog(id)
          && U.$("editGrowthId").value === id) resetForm();
        return;
      }
      fillEdit(log);
    });

    if (U.$("deleteGrowthButton")) U.$("deleteGrowthButton").addEventListener("click", () => {
      const logId = U.$("editGrowthId").value;
      const log = state.data().growthLogs.find((item) => item.logId === logId);
      if (!log || !confirm("この生育記録を削除しますか？")) return;
      if (!state.deleteGrowthLog(logId)) return;
      resetForm();
      if (RiceOS.screens.photos?.onGrowthDeleted?.()) return;
      if (RiceOS.navigation && RiceOS.navigation.current && RiceOS.navigation.current()?.type === "record" && RiceOS.app && RiceOS.app.back) RiceOS.app.back();
    });

    document.querySelector('[data-action="reset-growth"]').addEventListener("click", resetForm);
    U.$$('[data-heading-confirm-close]').forEach((button) => button.addEventListener("click", closeHeadingConfirm));
    U.$("headingConfirmSheet").addEventListener("click", (event) => {
      const action = event.target.closest("[data-heading-confirm]");
      if (!action || !pendingHeadingSave) return;
      const pending = pendingHeadingSave;
      if (action.dataset.headingConfirm === "early") {
        closeHeadingConfirm();
        U.toast("出穂日は保存しませんでした。圃場全体で穂がそろった日に登録できます。");
        return;
      }
      if (action.dataset.headingConfirm === "approve") {
        closeHeadingConfirm();
        pending.onApprove();
      }
    });
    if (U.$("growthFilterField")) U.$("growthFilterField").addEventListener("change", renderTimeline);
    if (U.$("growthRange")) U.$("growthRange").addEventListener("change", renderTimeline);
    if (U.$("gPanicleTargetMode")) U.$("gPanicleTargetMode").addEventListener("change", () => {
      if (U.$("gPanicleTargetMode").value === "field") clearBulkFields();
      renderPanicleTargets();
      renderPanicleEntryState();
    });
    if (U.$("gPanicleGroup")) U.$("gPanicleGroup").addEventListener("change", () => {
      renderPanicleTargets();
      renderPanicleEntryState();
    });
    if (U.$("growthTimelineSection")) U.$("growthTimelineSection").addEventListener("toggle", () => {
      timelineOpen = U.$("growthTimelineSection").open;
    });
    document.querySelector('[data-action="growth-quick-input"]').addEventListener("click", () => {
      if (!changeEntryKind("observation")) return;
      U.$("growthBasicSection").open = true;
      U.$("gDate").value = U.today();
      U.$("growthForm").scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => U.$("gTillerCount").focus(), 350);
    });
    document.querySelector('[data-action="growth-bulk-panicle"]').addEventListener("click", () => {
      if (!changeEntryKind("panicle")) return;
      U.$("growthPanicleSection").open = true;
      U.$("gPanicleTargetMode").value = "group";
      renderPanicleTargets();
      U.$("growthPanicleSection").scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => U.$("gPanicleLengthMm").focus(), 350);
    });
    document.querySelector('[data-action="clear-growth-photo"]').addEventListener("click", () => {
      photoSession += 1;
      U.$("gPhotoFile").value = "";
      U.$("gPhotoPreview").src = "";
      U.$("gPhotoPreview").dataset.photoData = "";
      U.$("gPhotoPreview").classList.add("hidden");
      entryDirty = true;
    });
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.growth = { render, bind, resetForm, prefillField, prefillDate, prefillFields, prefillStageRecord, editLog,
    canLeave: () => RiceOS.screens.photos?.canLeaveGrowth?.() !== false };
})();
