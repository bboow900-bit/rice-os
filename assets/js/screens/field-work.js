(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const S = RiceOS.schema;
  const state = RiceOS.state;
  let recentScope = localStorage.getItem("riceFieldWorkRecentScope") || "all";
  let pendingScheduleId = "";
  let linkedMaterialName = "";
  let herbicideLinks = [];
  let herbicideChoices = new Map();
  let workInputMode = localStorage.getItem("riceFieldWorkInputMode") || "simple";
  let harvestStatuses = {};
  let harvestTimingDrafts = {};
  let harvestTimingSelection = "";
  let legacyHarvestFields = new Set();
  let quickHarvestMounts = null;
  let workFormSession = 0;
  let workWeatherSession = 0;
  let pendingWorkWeather = null;
  let cropYearPinned = false;
  let cropYearLegacyEdit = false;
  let cropYearDirty = false;
  let tractorDraft = null;
  let workMachineId = "";
  let workMachineCategory = "";
  let machineTouched = false;
  let tractorTouched = false;
  let tractorHadSnapshot = false;
  let transplanterDraft = null;
  let transplanterTouched = false;
  let transplanterHadSnapshot = false;
  let timingReviewDraft = {plannedDate:"",reason:"",memo:""};
  let timingScheduleSnapshot = null;
  let timingReviewPresent = false;
  let timingDisableAutoCapture = false;
  let timingReviewOpen = false;
  let seedDraft = null;
  let seedTouched = false;
  let seedReferenceDirty = false;
  const SEED_PROCESSES = {"温湯殺菌":"hotWater","温湯消毒":"hotWater","浸種":"soaking","催芽":"germination"};
  const SEED_SETTINGS = {
    hotWater:[["hotWaterTemperatureC","目安水温（℃）"],["hotWaterDurationMinutes","目安時間（分）"],["hotWaterBatchKg","目安処理量（kg）"]],
    soaking:[["soakingWaterTemperatureC","目安水温（℃）"],["soakingAccumulatedWaterTempMin","積算水温の下限（℃・日）"],["soakingAccumulatedWaterTempMax","積算水温の上限（℃・日）"]],
    germination:[["germinationTemperatureC","目安温度（℃）"],["germinationHoursMin","目安時間の下限（時間）"],["germinationHoursMax","目安時間の上限（時間）"]]
  };
  function loadSeedPreparation(work) {
    seedDraft = work?.seedPreparation ? U.clone(work.seedPreparation) : null;
    seedTouched = false;
    seedReferenceDirty = false;
    renderSeedPreparation();
  }
  function renderSeedPreparation() {
    const form = U.$("fieldWorkForm"); if (!form) return;
    let host = U.$("fwSeedPreparation");
    if (!host) {
      host = document.createElement("details"); host.id = "fwSeedPreparation"; host.className = "ts-work-settings";
      const basic = form.querySelector("details.form-section"); if (basic) basic.after(host); else form.appendChild(host);
    }
    const process = SEED_PROCESSES[U.$("fwName")?.value];
    host.hidden = !process; host.classList.toggle("hidden",!process);
    if (!process) { host.innerHTML = ""; return; }
    if (seedDraft && seedDraft.process !== process) { seedDraft = null; seedTouched = true; }
    const varieties = state.data().varieties || [];
    const unknown = seedDraft && !varieties.some(v => v.varietyId === seedDraft.varietyId);
    const options = varieties.map(v => `<option value="${U.attr(v.varietyId)}"${seedDraft?.varietyId === v.varietyId ? " selected" : ""}>${U.escapeHTML(v.name)}</option>`).join("");
    const settingRows = seedDraft ? SEED_SETTINGS[process].map(([key,label]) => `<div>${label}：${U.escapeHTML(String(seedDraft.settingsSnapshot?.[key] ?? "未設定"))}</div>`).join("") : "";
    const inputs = [["actualWaterTemperatureC","実際の水温（℃）","number"],["actualBatchKg","実際の処理量（kg）","number"],["startAt","開始日時","datetime-local"],["endAt","終了日時","datetime-local"],["budState","芽の状態","text"]];
    host.innerHTML = `<summary>種子準備の実績（任意）</summary><label>品種<select id="fwSeedVariety"><option value=""${seedDraft ? "" : " selected"}>記録しない</option>${unknown ? `<option selected value="${U.attr(seedDraft.varietyId)}">保存済みの品種</option>` : ""}${options}</select></label>${seedDraft ? `<div>${settingRows}</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8px">${inputs.map(([key,label,type]) => `<label>${label}<input id="fwSeed_${key}" data-seed-field="${key}" type="${type}"${type === "number" ? ' min="0" step="any" inputmode="decimal"' : ""} value="${U.attr(seedDraft[key] ?? "")}"></label>`).join("")}</div><label>種子準備メモ<textarea id="fwSeed_memo" data-seed-field="memo">${U.escapeHTML(seedDraft.memo || "")}</textarea></label>` : ""}`;
  }
  function renderSeedReferenceButton() {
    const host = U.$("fwSeedPreparation");
    if (!host || !seedDraft) return;
    const saved = state.data().fieldWorks.find(w => w.workId === U.$("editFieldWorkId")?.value);
    if (!saved?.seedPreparation || !Object.keys(seedReferenceValues(saved.seedPreparation)).length) return;
    const button = document.createElement("button"); button.type = "button"; button.id = "fwSeedReference";
    button.textContent = "保存済み実績を品種目安の編集へ";
    button.disabled = seedReferenceDirty || !RiceOS.screens?.recipes?.openReferenceDraft;
    button.title = "入力変更がある場合は先に作業を保存してください";
    host.appendChild(button);
  }
  function seedWorkPayload() {
    const process = SEED_PROCESSES[U.$("fwName")?.value];
    if (seedDraft && seedDraft.process === process) return {seedPreparation:U.clone(seedDraft)};
    return seedTouched ? {seedPreparation:null} : {};
  }
  function seedReferenceValues(seed) {
    const values = {}, temperature = Number(seed.actualWaterTemperatureC), batch = Number(seed.actualBatchKg);
    if (Number.isFinite(temperature) && temperature > 0) values[seed.process === "hotWater" ? "hotWaterTemperatureC" : seed.process === "soaking" ? "soakingWaterTemperatureC" : "germinationTemperatureC"] = String(seed.actualWaterTemperatureC);
    if (seed.process === "hotWater" && Number.isFinite(batch) && batch > 0) values.hotWaterBatchKg = String(seed.actualBatchKg);
    const minutes = (Date.parse(seed.endAt) - Date.parse(seed.startAt)) / 60000;
    if (Number.isFinite(minutes) && minutes > 0) {
      if (seed.process === "hotWater") values.hotWaterDurationMinutes = String(minutes);
      if (seed.process === "germination") values.germinationHoursMin = values.germinationHoursMax = String(minutes / 60);
    }
    return values;
  }
  const TIMING_REASONS = {rain:"雨",surface:"圃場の状態・乾き",machine:"機械",labor:"人手",schedule:"作業日程",intentional:"意図して変更",material:"資材",other:"その他"};

  function loadTimingReview(work, schedule) {
    timingReviewDraft = {plannedDate:"",reason:"",memo:"",...(work?.timingReview || {})};
    timingReviewPresent = Boolean(work?.timingReview);
    timingScheduleSnapshot = work?.scheduleSnapshot ? U.clone(work.scheduleSnapshot) : schedule && typeof state.buildScheduleSnapshot === "function" ? state.buildScheduleSnapshot(schedule) : null;
    timingDisableAutoCapture = false;
    const timing = typeof state.workTimingFor === "function" ? state.workTimingFor({date:work?.date || U.$("fwDate")?.value,timingReview:timingReviewDraft,scheduleSnapshot:timingScheduleSnapshot}) : null;
    timingReviewOpen = Boolean(timingScheduleSnapshot && Number.isFinite(timing?.deltaDays) && timing.deltaDays !== 0);
    renderTimingReview();
  }

  function clearDuplicateTimingReview() {
    loadTimingReview(null);
    timingDisableAutoCapture = true;
    renderTimingReview();
  }

  function timingWorkPayload() {
    const populated = timingReviewPresent || Object.values(timingReviewDraft).some(value => value !== "");
    return {
      ...(timingScheduleSnapshot ? {scheduleSnapshot:U.clone(timingScheduleSnapshot)} : timingDisableAutoCapture ? {scheduleSnapshot:null} : {}),
      ...(populated ? {timingReview:U.clone(timingReviewDraft)} : timingDisableAutoCapture ? {timingReview:null} : {})
    };
  }

  function updateTimingSummary() {
    const host = U.$("fwTimingSummary"); if (!host) return;
    const timing = typeof state.workTimingFor === "function" ? state.workTimingFor({date:U.$("fwDate").value,timingReview:timingReviewDraft,scheduleSnapshot:timingScheduleSnapshot}) : null;
    const parts = [];
    if (timingScheduleSnapshot) {
      parts.push(`${timingScheduleSnapshot.originalDateSource === "recorded" ? "当初の予定日" : "最初に確認できた予定日"}：${timingScheduleSnapshot.date}${timingScheduleSnapshot.title ? ` / ${timingScheduleSnapshot.title}` : ""}（保持した予定）`);
      if (timingScheduleSnapshot.latestPlannedDate && timingScheduleSnapshot.latestPlannedDate !== timingScheduleSnapshot.date) parts.push(`入力開始時の最新予定日：${timingScheduleSnapshot.latestPlannedDate}`);
    }
    if (timing?.plannedDate) parts.push(`比較する予定日：${timing.plannedDate}${timing.source === "manual" ? "（手入力）" : ""}`);
    if (timing?.deltaDays !== null && timing?.deltaDays !== undefined && Number.isFinite(timing.deltaDays)) parts.push(timing.deltaDays === 0 ? "予定日と同日" : `予定日より${Math.abs(timing.deltaDays)}日${timing.deltaDays > 0 ? "後" : "前"}に実施`);
    else parts.push("予定日と実施日が揃うと日数差を表示します。");
    host.textContent = parts.join(" / ");
  }

  function renderTimingReview() {
    const form = U.$("fieldWorkForm"); if (!form) return;
    let host = U.$("fwTimingReview");
    if (!host) {
      host = document.createElement("details"); host.id = "fwTimingReview"; host.className = "work-timing-review ts-work-settings";
      const options = U.$("fwOptions");
      if (options) options.appendChild(host); else form.appendChild(host);
    }
    host.open = timingReviewOpen;
    host.innerHTML = `<summary>実施時期</summary><h3>予定日と実施時期の振り返り（任意）</h3><p id="fwTimingSummary"></p><label>予定日（元の予定がない場合のみ手入力）<input id="fwTimingPlannedDate" type="date" value="${U.attr(timingScheduleSnapshot?.date || timingReviewDraft.plannedDate)}"${timingScheduleSnapshot ? " readonly" : ""}></label><label>時期が変わった事情<select id="fwTimingReason"><option value="">未選択</option>${Object.entries(TIMING_REASONS).map(([value,label]) => `<option value="${value}"${timingReviewDraft.reason === value ? " selected" : ""}>${U.escapeHTML(label)}</option>`).join("")}</select></label><label>振り返りメモ<textarea id="fwTimingMemo">${U.escapeHTML(timingReviewDraft.memo)}</textarea></label>`;
    updateTimingSummary();
  }

  function loadTransplanterSettings(work) {
    transplanterDraft = work?.transplanterSettingsSnapshot ? U.clone(work.transplanterSettingsSnapshot) : null;
    transplanterHadSnapshot = Boolean(transplanterDraft || work?.transplanterProfileId);
    transplanterTouched = false;
    renderTransplanterSettings();
  }

  function renderTransplanterSettings() {
    const form = U.$("fieldWorkForm"), module = RiceOS.screens?.transplanterSettings;
    if (!form || !module || typeof state.isTransplantingWorkName !== "function") return;
    let host = U.$("fwTransplanterSettings");
    if (!host) {
      host = document.createElement("section"); host.id = "fwTransplanterSettings"; host.className = "ts-work-settings";
      const basic = form.querySelector("details.form-section"); if (basic) basic.after(host); else form.appendChild(host);
    }
    const active = targetScope() === "field" && state.isTransplantingWorkName(U.$("fwName").value);
    if (!active && transplanterDraft) { transplanterDraft = null; transplanterTouched = true; }
    host.hidden = !active; host.classList.toggle("hidden",!active);
    if (!active) { host.innerHTML = ""; return; }
    const year = Number(U.$("fwCropYear")?.value);
    const varieties = [...new Set(selectedFieldIds().map(id => state.field(id)?.varietyId).filter(Boolean))];
    const profiles = varieties.length === 1 ? state.transplanterProfilesFor({cropYear:year,varietyId:varieties[0]}).filter(row => !row.machineId || state.machine(row.machineId)?.category === "田植機" && state.machine(row.machineId)?.status !== "使用停止") : [];
    const options = profiles.filter(row => row.profileId !== transplanterDraft?.profileId).map(row => `<option value="${U.attr(row.profileId)}">${U.escapeHTML(row.name)} / ${U.escapeHTML(row.machineId ? state.machine(row.machineId)?.name || "保存済み機械" : "機械未指定")}</option>`);
    if (transplanterDraft) options.unshift(`<option selected value="${U.attr(transplanterDraft.profileId)}">${U.escapeHTML(transplanterDraft.profileName)}（実績用の保存値）</option>`);
    // Keep available machine profiles and existing snapshots visible before saving.
    const memo = U.$("fwPhotoSection");
    const picker = machinePicker("田植機",transplanterDraft,true);
    if (profiles.length || transplanterDraft || picker) {
      if (host.parentElement !== form) U.$("fwOptions").before(host);
    } else if (memo && host.parentElement !== memo) {
      memo.querySelector("summary").after(host);
    }
    const mismatch = transplanterDraft && Number(transplanterDraft.cropYear) !== year;
    host.innerHTML = `<h3>田植え機の実施設定</h3>${picker}<label>対象年産・品種の設定（任意）<select id="fwTransplanterProfile"><option value=""${transplanterDraft ? "" : " selected"}>設定を使わない</option>${options.join("")}</select></label>${varieties.length !== 1 ? '<p>同じ品種の対象圃場を選ぶと設定を選択できます。</p>' : ""}${transplanterDraft ? `<p>${U.escapeHTML(transplanterDraft.cropYear)}年産 / ${U.escapeHTML(transplanterDraft.varietyName)} / ${U.escapeHTML([transplanterDraft.machineMaker,transplanterDraft.machineName,transplanterDraft.machineModel].filter(Boolean).join(" / ") || "機械未指定")}</p>${module.settingsFields(transplanterDraft.settings,"fwTransplanter")}<label>実施時の意図・条件<textarea id="fwTransplanterIntent">${U.escapeHTML(transplanterDraft.intent || "")}</textarea></label><label>設定メモ<textarea id="fwTransplanterMemo">${U.escapeHTML(transplanterDraft.memo || "")}</textarea></label>` : ""}<p id="fwTransplanterError" class="ts-error" role="alert">${mismatch ? "設定の年産と作業の対象年度が異なります。対象年度の設定を選んでください。" : ""}</p>`;
  }

  function transplanterWorkPayload() {
    if (transplanterDraft && targetScope() === "field" && state.isTransplantingWorkName(U.$("fwName").value)) return {machineId:transplanterDraft.machineId,transplanterProfileId:transplanterDraft.profileId,transplanterSettingsSnapshot:U.clone(transplanterDraft)};
    return transplanterTouched || transplanterHadSnapshot ? {transplanterProfileId:"",transplanterSettingsSnapshot:null} : {};
  }

  function machineCategory(name, scope = targetScope()) {
    if (scope !== "field" || !name || /予定|計画|確認候補/.test(name) || SEED_PROCESSES[name]) return "";
    if (state.isTransplantingWorkName(name)) return "田植機";
    return isHarvestWork(name) ? "コンバイン" : "トラクター";
  }

  function machinePicker(category, snapshot, withProfiles) {
    const selectedId = snapshot ? snapshot.machineId : workMachineCategory === category ? workMachineId : "";
    const machines = state.machines({includeRetired:true}).filter(m =>
      m.category === category && (m.status !== "使用停止" || m.machineId === selectedId));
    if (!machines.length && !selectedId) return "";
    // A previous version could link a tractor to a harvest. Preserve the
    // historical link when editing, but never suggest it for a new harvest.
    const legacy = selectedId && !machines.some(m=>m.machineId===selectedId);
    const hint = snapshot && !snapshot.machineId
      ? "機械未指定の設定です。機械と連動するには設定を変更してください。"
      : "実測アワー登録後の作業時間を加算します。" + (withProfiles ? "設定を選ぶと機械も連動します。" : "");
    return `<label>使用${category}（任意）
      <select id="fwWorkMachineId"${snapshot ? " disabled" : ""}>
        <option value="">連携しない</option>
        ${legacy ? `<option value="${U.attr(selectedId)}" selected>以前の機械 ／ ${U.escapeHTML(state.machine(selectedId)?.name || "登録なし")}</option>` : ""}
        ${machines.map(m=>`<option value="${U.attr(m.machineId)}"${m.machineId === selectedId ? " selected" : ""}>${U.escapeHTML([m.name,m.model,m.status === "使用停止" ? "使用停止" : ""].filter(Boolean).join(" / "))}</option>`).join("")}
      </select>
      <small>${hint}</small>
    </label>`;
  }

  function loadTractorSettings(work) {
    const machine = work?.machineId && state.machine(work.machineId);
    const historical = work && U.$("editFieldWorkId").value === work.workId;
    workMachineCategory = work?.machineId ? machineCategory(work.workName) : "";
    workMachineId = !work?.tractorSettingsSnapshot && !work?.transplanterSettingsSnapshot
      && workMachineCategory && (historical || machine?.category === workMachineCategory && machine.status !== "使用停止")
      ? work.machineId || "" : "";
    machineTouched = false;
    if (typeof loadTransplanterSettings === "function") loadTransplanterSettings(work);
    tractorDraft = work && work.tractorSettingsSnapshot ? U.clone(work.tractorSettingsSnapshot) : null;
    tractorHadSnapshot = Boolean(tractorDraft || work && work.tractorProfileId);
    tractorTouched = false;
    renderTractorSettings();
  }

  function renderTractorSettings() {
    renderSeedPreparation();
    renderSeedReferenceButton();
    if (typeof renderTransplanterSettings === "function") renderTransplanterSettings();
    const form = U.$("fieldWorkForm"), module = RiceOS.screens?.tractorSettings;
    if (!form || !module || typeof state.tractorWorkTypeForName !== "function") return;
    let host = U.$("fwTractorSettings");
    if (!host) {
      host = document.createElement("section"); host.id = "fwTractorSettings"; host.className = "ts-work-settings";
      const basic = form.querySelector("details.form-section");
      if (basic) basic.after(host); else form.appendChild(host);
    }
    const type = targetScope() === "field" ? state.tractorWorkTypeForName(U.$("fwName").value) : "";
    const category = machineCategory(U.$("fwName").value);
    const optional = !type && category === "トラクター";
    if (workMachineId && category !== workMachineCategory) {
      workMachineId = "";
      machineTouched = true;
    }
    if (tractorDraft && tractorDraft.workType !== type) { tractorDraft = null; tractorTouched = true; }
    host.hidden = !type; host.classList.toggle("hidden",!type);
    const inline = U.$("fwMeterPicker");
    if (inline) inline.remove();
    if (!type) host.innerHTML = "";
    if (category === "コンバイン") {
      const picker = machinePicker(category,null,false);
      if (picker) {
        host.hidden = false;
        host.classList.remove("hidden");
        host.innerHTML = picker;
      }
      return;
    }
    if (!type && !optional) return;
    const profiles = state.tractorProfilesFor({workType:type}).filter(row => { const machine = state.machine(row.machineId); return machine && machine.category === "トラクター" && machine.status !== "使用停止"; });
    const options = profiles.filter(row => row.profileId !== tractorDraft?.profileId).map(row => `<option value="${U.attr(row.profileId)}">${U.escapeHTML(row.name)} / ${U.escapeHTML(state.machine(row.machineId)?.name || "")}</option>`);
    if (tractorDraft) options.unshift(`<option value="${U.attr(tractorDraft.profileId)}" selected>${U.escapeHTML(tractorDraft.profileName)} / ${U.escapeHTML(tractorDraft.machineName)}（実績用の保存値）</option>`);
    const picker = machinePicker("トラクター",tractorDraft,!optional);
    if (optional) {
      // Keep the simple work form compact. Other jobs can link a tractor alongside the machine memo.
      if (workMachineId && workInputMode === "simple") {
        host.hidden = false;
        host.classList.remove("hidden");
        host.innerHTML = picker;
      } else if (picker) {
        U.$("fwWorkDetails").querySelector(".form-grid").insertAdjacentHTML("beforeend",
          '<div class="wide" id="fwMeterPicker">'+picker+'</div>');
      }
      return;
    }
    host.innerHTML = `<h3>トラクターの実施設定</h3>${picker}<label>設定（任意）<select id="fwTractorProfile"><option value=""${tractorDraft ? "" : " selected"}>設定を使わない</option>${options.join("")}</select></label>${tractorDraft ? `<p>${U.escapeHTML([tractorDraft.machineMaker,tractorDraft.machineName,tractorDraft.machineModel].filter(Boolean).join(" / "))}</p>${module.settingsFields(type,tractorDraft.settings,"fwTractor")}<label>実施時の条件<input id="fwTractorConditions" value="${U.attr(tractorDraft.conditions || "")}"></label><label>設定メモ<textarea id="fwTractorMemo">${U.escapeHTML(tractorDraft.memo || "")}</textarea></label>` : ""}<p id="fwTractorError" class="ts-error" role="alert"></p>`;
  }

  function tractorWorkPayload() {
    const type = targetScope() === "field" && state.tractorWorkTypeForName ? state.tractorWorkTypeForName(U.$("fwName").value) : "";
    if (tractorDraft && tractorDraft.workType === type) return {machineId:tractorDraft.machineId,tractorProfileId:tractorDraft.profileId,tractorSettingsSnapshot:U.clone(tractorDraft)};
    const payload = tractorTouched || tractorHadSnapshot ? {tractorProfileId:"",tractorSettingsSnapshot:null} : {};
    if (workMachineId || machineTouched || tractorHadSnapshot || transplanterHadSnapshot) {
      payload.machineId = workMachineCategory === machineCategory(U.$("fwName").value) ? workMachineId : "";
    }
    return payload;
  }

  function setCropYear(record, newRecord = false) {
    const input = U.$("fwCropYear");
    cropYearPinned = Boolean(record);
    cropYearLegacyEdit = Boolean(record && !newRecord && (record.cropYear === undefined || record.cropYear === null || record.cropYear === ""));
    cropYearDirty = false;
    if (!input) return;
    input.value = record
      ? state.cropYearForRecord ? state.cropYearForRecord(record) : record.cropYear || record.season || String(record.date || "").slice(0, 4)
      : state.defaultCropYear ? state.defaultCropYear(U.$("fwDate").value) : U.$("fwDate").value.slice(0, 4);
  }

  function renderHarvestQuick(active) {
    if (!document.createComment) return;
    let host = U.$("fwHarvestQuickReview");
    if (!host && active) {
      U.$("fwHarvestReview").insertAdjacentHTML("beforebegin", '<section id="fwHarvestQuickReview"><h3>稲刈りの振り返り（任意）</h3><div class="harvest-quick-fields"></div></section>');
      host = U.$("fwHarvestQuickReview");
      quickHarvestMounts = ["fwHarvestSurface", "fwHarvestWeeds", "fwMemo"].map((id) => {
        const label = U.$(id).closest("label");
        const anchor = document.createComment(id);
        label.before(anchor);
        return { label, anchor, text: label.firstChild && label.firstChild.textContent };
      });
    }
    if (!host || !quickHarvestMounts) return;
    const visible = active && workInputMode === "simple";
    host.hidden = !visible;
    quickHarvestMounts.forEach(({ label, anchor, text }, index) => {
      if (visible) host.querySelector(".harvest-quick-fields").append(label);
      else anchor.after(label);
      if (index === 2 && label.firstChild && label.firstChild.nodeType === 3) label.firstChild.textContent = visible ? "今年のひとこと（任意）" : text;
    });
  }

  function renderHarvestCompletion(active) {
    let host = U.$("fwHarvestCompletion");
    if (!host) {
      const review = U.$("fwHarvestReview");
      if (!review) return;
      review.insertAdjacentHTML("beforebegin", '<div class="form-section" id="fwHarvestCompletion"><h3>圃場別の稲刈り</h3><div id="fwHarvestStatusFields"></div></div>');
      host = U.$("fwHarvestCompletion");
    }
    host.hidden = !active;
    host.classList.toggle("hidden", !active);
    U.$("fwHarvestStatusFields").innerHTML = active ? selectedFieldIds().map((id) => {
      const field = state.field(id);
      const legacy = legacyHarvestFields.has(id);
      const value = harvestStatuses[id] || (legacy ? "legacy" : "");
      const choices = [["partial", "一部"], ["complete", "完了"], ...(legacy ? [["legacy", "旧記録のまま（完了区分未確認）"]] : [])];
      return `<fieldset><legend>${U.escapeHTML(field && field.name || id)}</legend><div class="fw-harvest-choices">${choices.map(([key, label]) => `<label${key === "legacy" ? ' class="fw-harvest-legacy"' : ""}><input type="radio" name="fwHarvestStatus-${U.attr(id)}" data-harvest-field="${U.attr(id)}" value="${key}"${value === key ? " checked" : ""}${legacy ? "" : " required"}>${label}</label>`).join("")}</div></fieldset>`;
    }).join("") : "";
  }

  function harvestStatusValue(ids) {
    const map = {};
    for (const id of ids) {
      const value = harvestStatuses[id] || (legacyHarvestFields.has(id) ? "legacy" : "");
      if (["partial", "complete"].includes(value)) map[id] = value;
      else if (value !== "legacy" || !legacyHarvestFields.has(id)) throw new Error("各圃場の稲刈りを一部・完了から選択してください。");
    }
    return Object.keys(map).length ? map : undefined;
  }

  function targetScope() {
    return U.$("fwTargetScope").value === "offField" ? "offField" : "field";
  }

  function syncQuickWork() {
    const quick = U.$("fwQuick");
    if (!quick) return;
    quick.hidden = targetScope() !== "field";
    const name = U.$("fwName").value;
    for (const button of U.$$("[data-fw-quick]")) {
      button.setAttribute("aria-pressed", String(!quick.hidden && button.dataset.fwQuick === name));
    }
  }

  function renderCustomWorkName() {
    syncQuickWork();
    const active = targetScope() === "offField" && U.$("fwName").value === "その他";
    U.$("fwCustomNameLabel").hidden = !active;
    U.$("fwCustomName").disabled = !active;
    U.$("fwCustomName").required = active;
  }

  function loadWorkName(name) {
    const custom = targetScope() === "offField" && (name === "その他" || !S.OTHER_WORK_NAMES.includes(name));
    if (targetScope() === "field" && name && !S.FIELD_WORK_NAMES.includes(name)) U.setOptions(U.$("fwName"),[...S.FIELD_WORK_NAMES,name],name);
    U.$("fwName").value = custom ? "その他" : name;
    U.$("fwCustomName").value = custom ? name : "";
    renderCustomWorkName();
  }

  function setTargetScope(scope) {
    U.$("fwTargetScope").value = scope === "offField" ? "offField" : "field";
    const offField = targetScope() === "offField";
    U.$("voiceWorkEntry").hidden = offField || !!U.$("editFieldWorkId").value;
    const selectedName = U.$("fwName").value;
    const workNames = offField ? S.OTHER_WORK_NAMES : selectedName && !S.FIELD_WORK_NAMES.includes(selectedName) ? [...S.FIELD_WORK_NAMES,selectedName] : S.FIELD_WORK_NAMES;
    U.setOptions(U.$("fwName"), workNames, selectedName);
    U.$("fwFields").closest("details.form-section").hidden = offField;
    U.$("fwTemplatePicks").parentElement.hidden = offField;
    U.$("fwWeatherStatus").closest(".weather-panel").hidden = offField;
    U.$("fwWeather").closest("label").hidden = offField;
    if (offField) {
      setSelectedFieldIds([]);
      U.$("fwWeather").value = "";
      U.$("fwWeatherAutoJson").value = "";
      herbicideLinks = [];
    }
    renderHarvestReview();
    renderHerbicidePicker();
    renderCustomWorkName();
  }

  const HARVEST_REVIEW_INPUTS = {
    surface: "fwHarvestSurface",
    traffic: "fwHarvestTraffic",
    weeds: "fwHarvestWeeds",
    weedExtent: "fwHarvestWeedExtent",
    weedImpact: "fwHarvestWeedImpact",
    weedNote: "fwHarvestWeedNote",
    yieldKg: "fwHarvestYieldKg",
    harvestAreaA: "fwHarvestAreaA",
    yieldBasis: "fwHarvestYieldBasis"
  };

  function renderHarvestReview() {
    syncQuickWork();
    const host = U.$("fwHarvestReview");
    if (!host) return;
    const active = targetScope() === "field" && isHarvestWork(U.$("fwName").value);
    renderHarvestCompletion(active);
    renderHarvestQuick(active);
    host.hidden = !active;
    host.classList.toggle("hidden", !active);
    renderHarvestTiming(active);
    Object.values(HARVEST_REVIEW_INPUTS).forEach((id) => {
      const input = U.$(id);
      if (input) input.disabled = !active;
    });
  }

  function loadHarvestReview(work) {
    loadSeedPreparation(work);
    // Changing a template or scope in an existing entry must clear only
    // incompatible links. A reset would forget which old profile to unlink.
    if (!work && typeof renderTractorSettings === "function" && U.$("editFieldWorkId").value) renderTractorSettings();
    else if (typeof loadTractorSettings === "function") loadTractorSettings(work);
    harvestTimingDrafts = U.clone(work && work.harvestTimingByField || {});
    harvestTimingSelection = "";
    harvestStatuses = { ...(work && work.harvestStatusByField || {}) };
    legacyHarvestFields = new Set((work && work.fieldIds || []).filter((id) => !Object.prototype.hasOwnProperty.call(harvestStatuses, id)));
    const review = work && work.harvestReview || {};
    Object.entries(HARVEST_REVIEW_INPUTS).forEach(([key, id]) => {
      const input = U.$(id);
      if (input) input.value = review[key] ?? "";
    });
    const host = U.$("fwHarvestReview");
    if (host) host.open = Object.keys(HARVEST_REVIEW_INPUTS).some((key) => String(review[key] ?? "") !== "");
    renderHarvestReview();
  }

  const TIMING_CHOICES = {
    assessment: [["", "未登録"], ["early", "早かった"], ["appropriate", "適期"], ["late", "遅かった"], ["pending", "判断保留"]],
    yellowing: [["", "未登録"], ["green", "青い籾が多い"], ["mixed", "黄化の途中"], ["mostlyYellow", "ほぼ黄化"], ["unknown", "判断保留"]],
    delayReason: [["", "なし・未登録"], ["rain", "雨"], ["surface", "圃場の乾き"], ["machine", "機械"], ["schedule", "作業都合"], ["other", "その他"]]
  };

  function timingSelect(key, value) {
    return `<select data-timing-key="${key}">${TIMING_CHOICES[key].map(([id, label]) => `<option value="${id}" ${id === value ? "selected" : ""}>${label}</option>`).join("")}</select>`;
  }

  function renderHarvestTiming(active) {
    const host = U.$("fwHarvestTiming");
    if (!host) return;
    host.hidden = !active;
    host.classList.toggle("hidden", !active);
    if (host.querySelectorAll) host.querySelectorAll("input, select, textarea").forEach((input) => { input.disabled = !active; });
    if (!active) { harvestTimingSelection = ""; return; }
    const ids = selectedFieldIds();
    const signature = ids.join("|");
    if (signature === harvestTimingSelection && U.$("fwHarvestTimingFields").children?.length) return;
    harvestTimingSelection = signature;
    const input = (key, type, value, extra = "") => `<input type="${type}" data-timing-key="${key}" value="${U.attr(value || "")}" ${extra}>`;
    U.$("fwHarvestTimingFields").innerHTML = ids.length ? ids.map((id) => {
      const value = harvestTimingDrafts[id] || {};
      const name = state.field(id)?.name || id;
      return `<div class="harvest-timing-field" data-field-id="${U.attr(id)}">
        <h4>${U.escapeHTML(name)}</h4>
        <label>今回の刈取時期${timingSelect("assessment", value.assessment || "")}</label>
        <label>刈取日から何日後・何日前（任意）<input type="number" data-timing-offset min="-365" max="365" step="1" inputmode="numeric" placeholder="3日後は3、3日前は-3"></label>
        <div class="form-grid dense">
          <label>見立てた適期・開始${input("idealStartDate", "date", value.idealStartDate)}</label>
          <label>見立てた適期・終了${input("idealEndDate", "date", value.idealEndDate)}</label>
        </div>
        <label>刈り取り時期がずれた理由（任意）${timingSelect("delayReason", value.delayReason || "")}</label>
        <label>刈り取りが遅れた事情・時期を選んだ理由（任意）<textarea data-timing-key="memo" placeholder="例：雨が続いた、田面が軟らかかった、乾燥機待ち">${U.escapeHTML(value.memo || "")}</textarea></label>
        <details><summary>籾水分・色の記録</summary>
          <div class="form-grid dense">
            <label>乾燥前の籾水分（％）${input("moisturePct", "number", value.moisturePct, 'min="0" max="100" step="0.1" inputmode="decimal"')}</label>
            <label>水分測定日${input("moistureDate", "date", value.moistureDate)}</label>
            <label>籾の色${timingSelect("yellowing", value.yellowing || "")}</label>
          </div>
        </details>
        <button type="button" class="secondary" data-timing-clear="${U.attr(id)}">この圃場の評価を解除</button>
      </div>`;
    }).join("") + (ids.length > 1 ? '<button type="button" class="secondary" data-timing-copy>最初の圃場の評価を全圃場へ反映</button>' : "") : '<p class="muted">対象圃場を選択してください。</p>';
  }

  function harvestTimingValue(ids) {
    return Object.fromEntries(ids.filter((id) => harvestTimingDrafts[id]).map((id) => [id, harvestTimingDrafts[id]]));
  }

  function harvestReviewValue() {
    return Object.fromEntries(Object.entries(HARVEST_REVIEW_INPUTS).map(([key, id]) => {
      const input = U.$(id);
      return [key, input ? input.value : ""];
    }));
  }

  const WORK_PRESETS = {
    "草刈り": { machine: "草刈り機" },
    "溝切り": { machine: "溝切り機" },
    "田植え": { machine: "田植機" },
    "耕起": { machine: "トラクター" },
    "代かき": { machine: "トラクター" },
    "基肥・元肥": { machine: "トラクター" },
    "除草剤": { machine: "散布機" },
    "追肥": { machine: "散布機" },
    "防除": { machine: "動力噴霧機" },
    "稲刈り": { machine: "コンバイン" }
  };

  const WORK_TEMPLATES = [
    { key: "planting", label: "田植え", workName: "田植え", machine: "田植機", hours: 120, memo: "田植え作業。田植日としてカルテへ自動反映。" },
    { key: "herbicide", label: "除草剤", workName: "除草剤", machine: "散布機", material: "recipe", hours: 60, memo: "除草剤散布。薬剤名・水深・風を現場確認。" },
    { key: "mowing", label: "草刈り", workName: "草刈り", machine: "草刈り機", hours: 90, memo: "畦畔・周辺の草刈り。" },
    { key: "fertilizer", label: "追肥", workName: "追肥", machine: "散布機", material: "recipe", hours: 60, memo: "追肥。葉色と生育状況を見て判断。" },
    { key: "pest", label: "防除", workName: "防除", machine: "動力噴霧機", material: "recipe", hours: 90, memo: "防除作業。風・天候を確認。" },
    { key: "heading", label: "出穂確認", workName: "出穂確認", machine: "", hours: 15, memo: "出穂を確認。出穂後積算気温の起点として使用。" },
    { key: "harvest", label: "稲刈り", workName: "稲刈り", machine: "コンバイン", hours: 180, memo: "収穫作業。" }
  ];

  function selectedFieldIds() {
    if (targetScope() === "offField") return [];
    return U.$$("#fwFields .select-card.selected").map((el) => el.dataset.id);
  }

  function fieldGroupName(field) {
    const group = state.groupForField ? state.groupForField(field) : null;
    return group ? group.name : "";
  }

  function fieldGroups() {
    return state.groupedFields({ includeUnassigned: false });
  }

  function updateFieldSelectionSummary() {
    if (typeof renderTransplanterSettings === "function") renderTransplanterSettings();
    renderHerbicidePicker();
    renderHarvestCompletion(targetScope() === "field" && isHarvestWork(U.$("fwName").value));
    renderHarvestTiming(targetScope() === "field" && isHarvestWork(U.$("fwName").value));
    const summary = U.$("fwFieldSelectionSummary");
    if (!summary) return;
    const ids = selectedFieldIds();
    const fields = ids.map((id) => state.field(id)).filter(Boolean);
    const totalArea = ids.reduce((sum, id) => {
      const field = state.field(id);
      return sum + U.number(field && field.areaA, 0);
    }, 0);
    summary.textContent = ids.length
      ? `${ids.length}圃場 / ${Math.round(totalArea * 10) / 10}a を選択中`
      : "未選択";
    const selectedStrip = U.$("fwSelectedFields");
    if (selectedStrip) {
      selectedStrip.innerHTML = fields.length ? fields.map((field) => `
        <button type="button" class="fw-selected-card" data-fw-remove-field="${U.attr(field.fieldId)}" aria-label="${U.attr(`${field.name}の選択を解除`)}">
          <span class="fw-selected-check" aria-hidden="true">✓</span><span class="fw-selected-copy"><b>${U.escapeHTML(field.name)}</b><small>${U.escapeHTML(state.variety(field.varietyId)?.name || "品種未設定")}・${U.escapeHTML(String(field.areaA || 0))}a</small></span>
        </button>
      `).join("") : '<span>圃場を選ぶとここに表示されます</span>';
    }
    syncNotebookSummary();
  }

  function syncNotebookSummary() {
    const year = U.$("fwNotebookYear"), count = U.$("fwNotebookFieldCount"), memo = U.$("fwNotebookMemoSummary");
    if (year) year.textContent = U.$("fwCropYear")?.value ? `${U.$("fwCropYear").value}年産` : "年産未設定";
    if (count) count.textContent = `${state.activeFields().length}圃場`;
    if (memo) memo.textContent = [U.$("fwMemo")?.value?.trim() || U.$("fwPhoto")?.value?.trim() ? "メモあり" : "", U.$("fwPhotoPreview")?.dataset?.photoData ? "写真あり" : ""].filter(Boolean).join("・");
  }

  function setSelectedFieldIds(ids) {
    const selected = new Set(targetScope() === "offField" ? [] : ids || []);
    U.$$("#fwFields .select-card").forEach((el) => {
      el.classList.toggle("selected", selected.has(el.dataset.id));
      el.setAttribute("aria-pressed", String(selected.has(el.dataset.id)));
    });
    updateFieldSelectionSummary();
  }

  function selectedVarietyForWork() {
    const firstFieldId = selectedFieldIds()[0];
    const field = firstFieldId ? state.field(firstFieldId) : state.activeFields()[0];
    return field ? state.variety(field.varietyId) : null;
  }

  function recommendedMaterial(workName) {
    if (targetScope() === "offField") return "";
    const variety = selectedVarietyForWork();
    if (!variety) return "";
    if (workName === "基肥・元肥") return [variety.baseFertilizerName, variety.baseFertilizerAmount].filter(Boolean).join(" ");
    if (workName === "追肥") return [variety.topDressingName, variety.topDressingAmount].filter(Boolean).join(" ");
    return "";
  }

  function learnedPreset(workName) {
    const recent = state.data().fieldWorks
      .filter((work) => work.targetScope !== "offField" && work.workName === workName)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    if (!recent) return {};
    return {
      machine: recent.machine || "",
      material: recent.material || "",
      amount: recent.amount || ""
    };
  }

  function setAutoValue(id, value) {
    const el = U.$(id);
    if (!value || !el) return;
    if (!el.value || el.dataset.autoFilled === "1") {
      el.value = value;
      el.dataset.autoFilled = "1";
      if (id === "fwMaterial") renderMaterialPicker();
    }
  }

  function setDirectValue(id, value, autoFilled) {
    const el = U.$(id);
    if (!el) return;
    if (id === "fwMachine") delete el.dataset.ditchChoice;
    el.value = value || "";
    el.dataset.autoFilled = autoFilled ? "1" : "0";
    if (id === "fwMaterial") renderMaterialPicker();
  }

  function renderMaterialPicker(materialId) {
    const select = U.$("fwMaterialId");
    if (!select) return;
    const name = U.$("fwMaterial").value;
    const selected = materialId !== undefined ? materialId : (name === linkedMaterialName ? select.value : "");
    if (materialId !== undefined) linkedMaterialName = name;
    const options = [{ value: "", label: "自由入力（未紐付け）" }, ...state.data().materials.map((item) => ({
      value: item.materialId,
      label: `${item.season} / ${item.formalName || item.name} / ${[item.category, item.formulation, item.unit].filter(Boolean).join("・")}${name && (name === item.name || name === item.formalName) ? "（名称一致候補）" : ""}`
    }))];
    if (selected && !options.some((item) => item.value === selected)) options.push({ value: selected, label: "保存済みの資材参照（台帳なし）" });
    U.setOptions(select, options, selected || "");
  }

  function renderHerbicidePicker() {
    const host = U.$("fwHerbicide");
    if (!host || !RiceOS.herbicide) return;
    const active = targetScope() === "field" && U.$("fwName").value === "除草剤";
    host.classList.toggle("hidden", !active);
    const ids = selectedFieldIds();
    const year = U.$("fwDate").value.slice(0, 4);
    const assignments = RiceOS.herbicide.assignments();
    herbicideLinks = herbicideLinks.filter((link) => active && ids.includes(link.fieldId) && assignments.some((a) => a.assignmentId === link.assignmentId && a.fieldId === link.fieldId && String(a.year) === year && a.steps.some((s) => s.id === link.stepId)));
    herbicideChoices = new Map();
    const options = [{ value: "", label: "体系とは別に記録" }];
    if (herbicideLinks.length) {
      herbicideChoices.set("saved", { links: U.clone(herbicideLinks), values: {
        material: U.$("fwMaterial").value,
        materialId: U.$("fwMaterial").value === linkedMaterialName ? U.$("fwMaterialId").value : "",
        category: U.$("fwHerbicideCategory").value,
        purpose: U.$("fwHerbicidePurpose").value
      } });
      options.push({ value: "saved", label: `選択済みの体系（${herbicideLinks.length}圃場）` });
    }
    const current = ids.map((id) => RiceOS.herbicide.assignmentFor(id, year));
    const first = current[0];
    if (first && current.every((a) => a && a.programId === first.programId && a.revision === first.revision)) {
      first.steps.forEach((step) => {
        if (!current.every((a) => a.steps.some((s) => s.id === step.id))) return;
        const value = `step:${step.id}`;
        herbicideChoices.set(value, { step, links: current.map((a) => ({ fieldId: a.fieldId, assignmentId: a.assignmentId, stepId: step.id })) });
        options.push({ value, label: `${first.name} / ${step.category} / ${step.materialName || "資材未定"}` });
      });
    } else if (ids.length) options[0].label = "体系なし・体系が異なるため個別選択";
    U.setOptions(U.$("fwHerbicideStep"), options, herbicideLinks.length ? "saved" : "");
  }

  function loadHerbicideWork(work) {
    herbicideLinks = U.clone(work && work.herbicideLinks || []);
    U.$("fwHerbicideCategory").value = work && work.herbicideCategory || "";
    U.$("fwHerbicidePurpose").value = work && work.herbicidePurpose || "";
    renderHerbicidePicker();
  }

  function formatDuration(minutes) {
    const value = Math.max(0, Math.round(Number(minutes) || 0));
    if (!value) return "";
    const hours = Math.floor(value / 60);
    const mins = value % 60;
    if (!hours) return `${mins}分`;
    if (!mins) return `${hours}時間`;
    return `${hours}時間${mins}分`;
  }

  function parseDurationMinutes(value) {
    const text = String(value || "").trim();
    if (!text) return 0;
    const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:時間|h|H)/);
    const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:分|m|M)/);
    if (hourMatch || minMatch) {
      return Math.round((hourMatch ? Number(hourMatch[1]) * 60 : 0) + (minMatch ? Number(minMatch[1]) : 0));
    }
    const numeric = Number(text.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(numeric)) return 0;
    return Math.round(numeric <= 12 ? numeric * 60 : numeric);
  }

  function setDuration(minutes) {
    setDirectValue("fwHours", formatDuration(minutes), false);
  }

  function adjustDuration(delta) {
    const current = parseDurationMinutes(U.$("fwHours").value);
    setDuration(Math.max(0, current + Number(delta || 0)));
  }

  function syncDitchMachines() {
    const input = U.$("fwMachine");
    const label = input.closest("label");
    let group = U.$("fwDitchMachines");
    if (targetScope() !== "field" || U.$("fwName").value !== "溝切り") {
      if (group) {
        U.$("fwWorkDetails").querySelector(".form-grid").prepend(label);
        group.remove();
      }
      return;
    }
    if (!group) {
      group = document.createElement("div");
      group.id = "fwDitchMachines";
      group.className = "wide";
      group.append(label);
      const choices = document.createElement("div");
      choices.className = "form-actions";
      choices.setAttribute("role", "group");
      choices.setAttribute("aria-label", "溝切機の候補");
      for (const name of ["歩行型溝切機", "乗用溝切機", "田植機装着型溝切機"]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chip-button";
        button.textContent = name;
        button.addEventListener("click", () => {
          input.value = name;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dataset.ditchChoice = name;
        });
        choices.append(button);
      }
      group.append(choices);
    }
    const simple = workInputMode === "simple";
    const grid = U.$(simple ? "fwBasicInfo" : "fwWorkDetails").querySelector(".form-grid");
    if (group.parentNode !== grid) {
      if (simple) grid.append(group);
      else grid.prepend(group);
    }
    group.querySelectorAll("button").forEach(button => {
      const selected = input.value === button.textContent;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function applyFieldSelectionPreset() {
    const workName = U.$("fwName").value;
    const keepMachine = workName === "溝切り" && !!U.$("editFieldWorkId").value;
    applyWorkPreset(workName, { keepMachine });
  }

  function applyWorkPreset(workName, { keepMachine = false } = {}) {
    renderHerbicidePicker();
    renderHarvestReview();
    if (targetScope() === "offField") return;
    const preset = WORK_PRESETS[workName] || {};
    const learned = learnedPreset(workName);
    const machine = U.$("fwMachine");
    if (workName !== "溝切り" && machine.dataset.ditchChoice === machine.value) {
      setDirectValue("fwMachine", "", false);
    }
    if (!keepMachine) setAutoValue("fwMachine", preset.machine || learned.machine || "");
    syncDitchMachines();
    setAutoValue("fwMaterial", recommendedMaterial(workName) || learned.material || "");
    setAutoValue("fwAmount", learned.amount || "");
    if (typeof renderTractorSettings === "function") renderTractorSettings();
  }

  function templateMaterial(template) {
    if (!template || template.material !== "recipe") return template && template.material || "";
    return recommendedMaterial(template.workName);
  }

  function applyWorkTemplate(key) {
    if (targetScope() === "offField") return;
    const template = WORK_TEMPLATES.find((item) => item.key === key);
    if (!template) return;
    U.$("fwName").value = template.workName;
    syncDitchMachines();
    loadHarvestReview(null);
    renderHerbicidePicker();
    setDirectValue("fwMachine", template.machine || (WORK_PRESETS[template.workName] && WORK_PRESETS[template.workName].machine) || "", true);
    setDirectValue("fwMaterial", templateMaterial(template), true);
    if (!U.$("fwAmount").value) U.$("fwAmount").dataset.autoFilled = "1";
    if (template.hours) setDuration(template.hours);
    if (!U.$("fwMemo").value || U.$("fwMemo").dataset.templateFilled === "1") {
      U.$("fwMemo").value = template.memo || "";
      U.$("fwMemo").dataset.templateFilled = "1";
    }
  }

  function prefillWorkName(workName) {
    resetForm();
    U.$("fwName").value = workName;
    applyWorkPreset(workName);
  }

  function daysText(fieldIds, date) {
    return (fieldIds || []).map((fieldId) => {
      const field = state.field(fieldId);
      const dap = U.daysAfterPlanting(field, date);
      return dap === "" ? "" : `${field.name}:田植後${dap}日`;
    }).filter(Boolean).join(" / ");
  }

  function workVisual(name) {
    const text = String(name || "");
    if (/田植え|補植/.test(text)) return { key: "planting", src: "assets/images/light-icons/transplanter-light.png", alt: "田植機" };
    if (/追肥|肥料|基肥|元肥/.test(text)) return { key: "fertilizer", src: "assets/images/light-icons/fertilizer-bag.png", alt: "肥料" };
    if (/中干し/.test(text)) return { key: "dry", src: "assets/images/light-icons/dry-paddy.png", alt: "中干しの田面" };
    if (/落水|入水|間断|湿潤|溝切り/.test(text)) return { key: "water", src: "assets/images/light-icons/water-channel.png", alt: "水管理" };
    if (/稲刈り|収穫/.test(text)) return { key: "harvest", src: "assets/images/light-icons/rice-sack.png", alt: "収穫" };
    if (/草刈り/.test(text)) return { key: "mowing", src: "assets/images/light-icons/mowing-worker.png", alt: "草刈り作業" };
    if (/除草|防除/.test(text)) return { key: "spraying", src: "assets/images/light-icons/spraying-worker.png", alt: "散布作業" };
    if (/代かき|耕起/.test(text)) return { key: "tractor", src: "assets/images/light-icons/tractor-puddling.png", alt: "トラクター作業" };
    if (/畦/.test(text)) return { key: "field", src: "assets/images/light-icons/paddy-field.png", alt: "圃場作業" };
    return { key: "other", src: "assets/images/light-icons/karte-notebook.png", alt: "作業記録" };
  }

  function compactWeather(weather) {
    const text = String(weather || "").trim();
    if (!text) return "";
    const label = text.split("/")[0].trim();
    const average = text.match(/平均\s*([\d.]+)℃/);
    return [label, average ? `${average[1]}°C` : ""].filter(Boolean).join(" / ");
  }

  function renderFieldCards() {
    const selected = selectedFieldIds();
    if (U.$("fwGroupPicks")) {
      const current = new Set(selected);
      U.$("fwGroupPicks").innerHTML = fieldGroups().map((group) => `
        <button class="field-group-pick ${group.fields.every((field) => current.has(field.fieldId)) ? "active" : ""}" type="button" data-fw-group="${U.attr(group.fieldGroupId)}">
          ${U.escapeHTML(`${group.name}グループ`)}
          <span>${U.escapeHTML(String(group.fields.length))}圃場 / ${U.escapeHTML(String(Math.round(group.fields.reduce((sum, field) => sum + U.number(field.areaA, 0), 0) * 10) / 10))}a</span>
        </button>
      `).join("");
    }
    U.$("fwFields").innerHTML = state.activeFields().map((field) => {
      const variety = state.variety(field.varietyId);
      return `
        <button type="button" class="select-card" aria-pressed="false" data-id="${U.attr(field.fieldId)}">
          <b>${U.escapeHTML(field.name)}</b>
          <span class="muted">${U.escapeHTML(variety && variety.name || "")} / ${U.escapeHTML(String(field.areaA || 0))}a</span>
        </button>
      `;
    }).join("");
    setSelectedFieldIds(selected);
  }

  function templateFillSummary(template) {
    const parts = [template.machine || "機械なし"];
    if (template.material) parts.push(template.material === "recipe" ? "資材:レシピ" : "資材あり");
    parts.push(formatDuration(template.hours) || "時間未設定");
    return parts.join("・");
  }

  function renderTemplates() {
    const root = U.$("fwTemplatePicks");
    if (!root) return;
    root.innerHTML = WORK_TEMPLATES.map((template) => `
      <button type="button" data-fw-template="${U.attr(template.key)}">
        <span>${U.escapeHTML(template.label)}</span>
        <small>${U.escapeHTML(templateFillSummary(template))}</small>
      </button>
    `).join("");
  }

  function syncWorkerPreset() {
    const value = U.$("fwWorker") ? U.$("fwWorker").value : "";
    U.$$("[data-worker-preset]").forEach((button) => {
      button.classList.toggle("active", button.dataset.workerPreset === value);
    });
  }

  function setWorker(value) {
    if (U.$("fwWorker")) U.$("fwWorker").value = value || "";
    syncWorkerPreset();
  }

  function resetForm() {
    workFormSession += 1;
    if (typeof loadTimingReview === "function") loadTimingReview(null);
    if (typeof loadTractorSettings === "function") loadTractorSettings(null);
    invalidateWorkWeather();
    setTargetScope("field");
    U.$("fwCustomName").value = "";
    U.$("fieldWorkHeading").textContent = "作業を記録";
    U.$("editFieldWorkId").value = "";
    U.$("voiceWorkEntry").hidden = false;
    loadHerbicideWork(null);
    U.$("fwDate").value = U.today();
    setCropYear();
    setWorker("自分");
    U.$("fwName").value = "田植え";
    loadHarvestReview(null);
    U.$("fwHours").value = "";
    setDirectValue("fwMachine", "", false);
    syncDitchMachines();
    U.$("fwMaterial").value = "";
    renderMaterialPicker("");
    U.$("fwAmount").value = "";
    U.$("fwWeather").value = "";
    U.$("fwWeatherAutoJson").value = "";
    U.$("fwWeatherStatus").textContent = "位置情報を設定すると、作業日の天気・気温・降水量を自動取得します。";
    U.$("fwMemo").value = "";
    U.$("fwMemo").dataset.templateFilled = "0";
    if (U.$("fwPhoto")) U.$("fwPhoto").value = "";
    if (U.$("fwPhotoFile")) U.$("fwPhotoFile").value = "";
    if (U.$("fwPhotoPreview")) {
      U.$("fwPhotoPreview").src = "";
      U.$("fwPhotoPreview").dataset.photoData = "";
      U.$("fwPhotoPreview").classList.add("hidden");
    }
    pendingScheduleId = "";
    setSelectedFieldIds([]);
    const deleteButton = U.$("deleteFieldWorkButton");
    if (deleteButton) deleteButton.classList.add("hidden");
  }

  function prefillField(fieldId) {
    resetForm();
    setSelectedFieldIds([fieldId]);
  }

  function prefillDate(date, fieldId) {
    resetForm();
    U.$("fwDate").value = date || U.today();
    setCropYear();
    if (fieldId) setSelectedFieldIds([fieldId]);
  }

  function prefillFields(date, fieldIds, options = {}) {
    resetForm();
    setTargetScope(options.targetScope);
    U.$("fwDate").value = date || U.today();
    setCropYear();
    setSelectedFieldIds(fieldIds || []);
  }

  function workNameFromSchedule(schedule) {
    const text = String(schedule && (schedule.title || schedule.scheduleType) || "");
    if (schedule.targetScope === "offField") return text.replace(/予定$/, "").trim() || S.OTHER_WORK_NAMES[0];
    const names = ["田植え", "代かき", "草刈り", "除草剤", "追肥", "防除", "溝切り", "稲刈り", "出穂確認"];
    return names.find((name) => text.includes(name.replace("開始", "").replace("終了", ""))) || text.replace(/予定|確認候補|確認/g, "").trim() || "その他";
  }

  function prefillSchedule(schedule) {
    if (!schedule) return;
    resetForm();
    setTargetScope(schedule.targetScope);
    pendingScheduleId = schedule.scheduleId || "";
    U.$("fieldWorkHeading").textContent = "予定から作業を記録";
    U.$("fwDate").value = U.today();
    loadWorkName(workNameFromSchedule(schedule));
    setCropYear(schedule, true);
    setSelectedFieldIds(schedule.fieldIds || []);
    applyWorkPreset(U.$("fwName").value);
    if (schedule.memo) {
      U.$("fwMemo").value = schedule.memo;
      U.$("fwMemo").dataset.templateFilled = "1";
    }
    if (typeof loadTimingReview === "function") loadTimingReview(null,schedule);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderRecentScope() {
    const select = U.$("fieldWorkRecentScope");
    if (!select) return;
    const groups = fieldGroups();
    const options = [
      { value: "all", label: "すべての作業" },
      ...groups.map((group) => ({ value: `group:${group.fieldGroupId}`, label: `${group.name}グループ` })),
      ...state.activeFields().map((field) => ({ value: `field:${field.fieldId}`, label: field.name }))
    ];
    if (!options.some((option) => option.value === recentScope)) recentScope = "all";
    U.setOptions(select, options, recentScope);
  }

  function editWork(workId) {
    workFormSession += 1;
    const work = state.data().fieldWorks.find((item) => item.workId === workId);
    if (!work) return;
    if (typeof loadTractorSettings === "function") loadTractorSettings(null);
    invalidateWorkWeather();
    setTargetScope(work.targetScope);
    pendingScheduleId = work.sourceScheduleId || "";
    U.$("fieldWorkHeading").textContent = "作業を編集";
    U.$("editFieldWorkId").value = work.workId;
    U.$("voiceWorkEntry").hidden = true;
    U.$("fwDate").value = work.date;
    setCropYear(work);
    loadWorkName(work.workName);
    if (typeof loadTractorSettings === "function") loadTractorSettings(work);
    setWorker(work.worker || "");
    U.$("fwHours").value = work.hours || "";
    setDirectValue("fwMachine", work.machine, false);
    syncDitchMachines();
    U.$("fwMaterial").value = work.material || "";
    U.$("fwMaterial").dataset.autoFilled = "0";
    renderMaterialPicker(work.materialId || "");
    U.$("fwAmount").value = work.amount || "";
    U.$("fwWeather").value = work.weather || "";
    U.$("fwWeatherAutoJson").value = work.weatherAuto ? JSON.stringify(work.weatherAuto) : "";
    if (U.$("fwPhoto")) U.$("fwPhoto").value = work.photo || "";
    if (U.$("fwPhotoPreview")) {
      U.$("fwPhotoPreview").dataset.photoData = work.photoData || "";
      U.$("fwPhotoPreview").src = work.photoData || "";
      U.$("fwPhotoPreview").classList.toggle("hidden", !work.photoData);
    }
    U.$("fwWeatherStatus").textContent = work.weatherAuto ? `${work.weatherAuto.source || "自動取得"}: ${work.weatherAuto.summary || work.weather}` : "必要なら作業日の天気を取得してください。";
    U.$("fwMemo").value = work.memo || "";
    setSelectedFieldIds(work.fieldIds || []);
    loadHerbicideWork(work);
    loadHarvestReview(work);
    if (typeof loadTimingReview === "function") loadTimingReview(work);
    const deleteButton = U.$("deleteFieldWorkButton");
    if (deleteButton) deleteButton.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderList() {
    let rows = state.data().fieldWorks.filter((work) => work.targetScope === "offField" || !(state.waterEventForWorkName && state.waterEventForWorkName(work.workName)));
    if (recentScope !== "all") rows = rows.filter((work) => work.targetScope !== "offField");
    if (recentScope.startsWith("field:")) {
      const fieldId = recentScope.slice("field:".length);
      rows = rows.filter((work) => (work.fieldIds || []).includes(fieldId) && !(state.isMigratedWaterWork && state.isMigratedWaterWork(work, fieldId)));
    }
    if (recentScope.startsWith("group:")) {
      const group = recentScope.slice("group:".length);
      const groupFieldIds = state.activeFields().filter((field) => field.fieldGroupId === group).map((field) => field.fieldId);
      rows = rows.filter((work) => (work.fieldIds || []).some((id) => groupFieldIds.includes(id))
        && !(work.fieldIds || []).filter((id) => groupFieldIds.includes(id)).every((id) => state.isMigratedWaterWork && state.isMigratedWaterWork(work, id)));
    }
    if (!recentScope || recentScope === "all") {
      rows = rows.flatMap((work) => {
        if (work.targetScope === "offField") return [{ ...work, fieldIds: [] }];
        const visibleFieldIds = (work.fieldIds || []).filter((fieldId) => !(state.isMigratedWaterWork && state.isMigratedWaterWork(work, fieldId)));
        return visibleFieldIds.length ? [{ ...work, fieldIds: visibleFieldIds }] : [];
      });
    }
    rows = rows.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 40);
    U.$("fieldWorkCount").textContent = `${rows.length}件`;
    U.$("fieldWorkList").innerHTML = rows.length ? rows.map((work) => {
      const fieldNames = work.targetScope === "offField" ? "圃場外" : (work.fieldIds || []).map((id) => state.field(id) && state.field(id).name).filter(Boolean).join("・");
      const dap = daysText(work.fieldIds, work.date);
      const visual = workVisual(work.workName);
      const weather = compactWeather(work.weather);
      const details = [
        work.cropYear ? `対象年度（年産）: ${work.cropYear}` : "",
        work.machine ? `機械: ${work.machine}` : "",
        work.material ? `資材: ${work.material}${work.amount ? ` ${work.amount}` : ""}` : "",
        work.weather ? `天気: ${work.weather}` : "",
        work.weatherAuto ? `自動取得: ${work.weatherAuto.source || ""} / ${work.weatherAuto.label || ""}` : "",
        work.memo || "",
        work.photo && !work.photoData ? `写真: ${work.photo}` : ""
      ].filter(Boolean);
      return `
        <article class="work-log-card work-log-${U.attr(visual.key)}">
          <img class="work-log-icon" src="${U.attr(visual.src)}" alt="${U.attr(visual.alt)}">
          <div class="work-log-main">
            <div class="work-log-title"><b>${U.escapeHTML(work.workName)}</b><span>${U.escapeHTML(U.fd(work.date))}</span></div>
            <div class="work-log-tags"><span class="work-log-field">${U.escapeHTML(fieldNames || "圃場なし")}</span>${work.worker ? `<span>${U.escapeHTML(work.worker)}</span>` : ""}${work.hours ? `<span>${U.escapeHTML(work.hours)}</span>` : ""}</div>
            <div class="work-log-meta">${work.machine ? `<span>${U.escapeHTML(work.machine)}</span>` : ""}${work.material ? `<span>${U.escapeHTML(work.material)}${work.amount ? ` ${U.escapeHTML(work.amount)}` : ""}</span>` : ""}${weather ? `<span>${U.escapeHTML(weather)}</span>` : ""}</div>
            ${dap ? `<small class="work-log-dap">${U.escapeHTML(dap)}</small>` : ""}
          </div>
          ${work.photoData ? `<img class="work-log-photo" src="${U.attr(work.photoData)}" alt="作業写真">` : ""}
          <details class="work-log-menu"><summary aria-label="この作業を操作" title="操作メニュー">…</summary><div><button class="secondary" data-work-action="edit" data-id="${U.attr(work.workId)}">編集</button><button class="secondary" data-work-action="duplicate" data-id="${U.attr(work.workId)}">複製</button><button class="danger" data-work-action="delete" data-id="${U.attr(work.workId)}">削除</button></div></details>
          ${details.length ? `<details class="work-log-detail"><summary>詳細を見る</summary><div>${details.map((detail) => `<p>${U.escapeHTML(detail)}</p>`).join("")}</div></details>` : ""}
        </article>
      `;
    }).join("") : '<div class="empty">作業記録はまだありません。</div>';
  }

  function render() {
    if (typeof renderTimingReview === "function") renderTimingReview();
    if (typeof renderTractorSettings === "function") renderTractorSettings();
    renderHerbicidePicker();
    renderMaterialPicker();
    setTargetScope(targetScope());
    renderHarvestReview();
    renderTemplates();
    renderFieldCards();
    renderRecentScope();
    syncWorkerPreset();
    setWorkInputMode(workInputMode, true);
    renderList();
  }

  function setWorkInputMode(mode, silent) {
    workInputMode = mode === "detail" ? "detail" : "simple";
    localStorage.setItem("riceFieldWorkInputMode", workInputMode);
    const form = U.$("fieldWorkForm");
    if (!form) return;
    form.dataset.workMode = workInputMode;
    if (workMachineId && workMachineCategory === "トラクター" && !state.tractorWorkTypeForName(U.$("fwName").value)) renderTractorSettings();
    syncDitchMachines();
    renderHarvestQuick(targetScope() === "field" && isHarvestWork(U.$("fwName").value));
    const sections = form.querySelectorAll("details.form-section:not(#fwHarvestReview)");
    const detail = U.$("fwWorkDetails") || sections[1];
    if (detail) {
      detail.hidden = workInputMode !== "detail";
      if (workInputMode === "detail" && !silent) detail.open = true;
    }
    form.querySelectorAll("[data-work-mode-select]").forEach((button) => {
      button.classList.toggle("active", button.dataset.workModeSelect === workInputMode);
      button.setAttribute("aria-pressed", String(button.dataset.workModeSelect === workInputMode));
    });
    syncNotebookSummary();
  }

  function setWeatherStatus(message) {
    U.$("fwWeatherStatus").textContent = message;
  }

  function weatherLocationText(location) {
    return RiceOS.weather && RiceOS.weather.locationText
      ? RiceOS.weather.locationText(location)
      : [location && location.label, location && location.latitude, location && location.longitude].filter(Boolean).join(" / ");
  }

  async function useCurrentLocation() {
    try {
      setWeatherStatus("現在地を取得中です。");
      const location = await RiceOS.weather.currentPosition();
      state.updateWeatherLocation(location);
      setWeatherStatus(`位置を保存しました: ${weatherLocationText(location)}`);
      await fetchWorkWeather(false);
    } catch (error) {
      setWeatherStatus(error.message);
      alert(error.message);
    }
  }

  async function setWeatherLocationManually() {
    const current = state.data().meta && state.data().meta.weatherLocation || {};
    const latText = prompt("緯度を入力してください", current.latitude !== undefined ? String(current.latitude) : "");
    if (latText === null) return;
    const lonText = prompt("経度を入力してください", current.longitude !== undefined ? String(current.longitude) : "");
    if (lonText === null) return;
    const latitude = Number(latText);
    const longitude = Number(lonText);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      alert("緯度・経度は数字で入力してください。");
      return;
    }
    const location = { latitude, longitude, label: "手入力位置", source: "manual", updatedAt: U.now() };
    state.updateWeatherLocation(location);
    setWeatherStatus(`位置を保存しました: ${weatherLocationText(location)}`);
    await fetchWorkWeather(false);
  }

  async function searchWeatherPlace() {
    try {
      const place = U.$("weatherPlace").value;
      setWeatherStatus("地名から位置を検索中です。");
      const location = await RiceOS.weather.searchPlace(place);
      state.updateWeatherLocation(location);
      setWeatherStatus(`位置を保存しました: ${weatherLocationText(location)}`);
      await fetchWorkWeather(false);
    } catch (error) {
      setWeatherStatus(error.message);
      alert(error.message);
    }
  }

  function invalidateWorkWeather() {
    workWeatherSession += 1;
    const pending = pendingWorkWeather;
    pendingWorkWeather = null;
    if (!pending) return;
    if (pending.timer != null && typeof clearTimeout === "function") clearTimeout(pending.timer);
    const status = U.$("fwWeatherStatus");
    if (status && status.textContent === pending.loading) setWeatherStatus("必要なら作業日の天気を取得してください。");
  }

  function workWeatherFormKey() {
    return JSON.stringify([workWeatherSession, U.$("editFieldWorkId").value,
      U.$("fwDate").value || U.today(), targetScope(), selectedFieldIds().slice().sort(),
      U.$("fwWeather").value, U.$("fwWeatherAutoJson").value]);
  }

  function workWeatherLocationKey(location) {
    return JSON.stringify(location ? [location.latitude, location.longitude, location.label || "",
      location.source || "", location.updatedAt || ""] : null);
  }

  async function fetchWorkWeather(showAlert) {
    if (targetScope() === "offField") return null;
    invalidateWorkWeather();
    const date = U.$("fwDate").value || U.today();
    const pending = { key: workWeatherFormKey(), loading: `${U.fd(date)} の天気を取得中です。`, timer: null };
    pendingWorkWeather = pending;
    const matchesForm = () => pendingWorkWeather === pending && pending.key === workWeatherFormKey()
      && (!RiceOS.app || typeof RiceOS.app.currentScreen !== "function" || RiceOS.app.currentScreen() === "field-work");
    let locationKey;
    const matchesLocation = () => locationKey === workWeatherLocationKey(state.data().meta && state.data().meta.weatherLocation);
    try {
      setWeatherStatus(pending.loading);
      const request = (async () => {
        const location = await RiceOS.weather.ensureLocation();
        if (!matchesForm()) return null;
        locationKey = workWeatherLocationKey(location);
        if (!matchesLocation()) return null;
        const weather = await RiceOS.weather.fetchDaily(date, { ...location });
        return { weather, location };
      })();
      const result = typeof setTimeout === "function" ? await Promise.race([request, new Promise((resolve, reject) => {
        pending.timer = setTimeout(() => reject(new Error("天気の取得が長引いています。もう一度取得してください。")), 30000);
      })]) : await request;
      if (!result || !matchesForm() || !matchesLocation()) return null;
      const { weather, location } = result;
      U.$("fwWeather").value = weather.summary;
      U.$("fwWeather").dataset.autoFilled = "1";
      U.$("fwWeatherAutoJson").value = JSON.stringify(weather);
      setWeatherStatus(`${weather.source}: ${weather.summary} / 位置: ${weatherLocationText(location)}`);
      if (showAlert) U.toast("天気を取得しました");
      return weather;
    } catch (error) {
      if (matchesForm() && (locationKey === undefined || matchesLocation())) {
        setWeatherStatus(error.message);
        if (showAlert) alert(error.message);
      }
      return null;
    } finally {
      if (pending.timer != null && typeof clearTimeout === "function") clearTimeout(pending.timer);
      if (pendingWorkWeather === pending) {
        pendingWorkWeather = null;
        const status = U.$("fwWeatherStatus");
        if (status && status.textContent === pending.loading) setWeatherStatus("必要なら作業日の天気を取得してください。");
      }
    }
  }

  function weatherAutoValue() {
    try {
      return U.$("fwWeatherAutoJson").value ? JSON.parse(U.$("fwWeatherAutoJson").value) : null;
    } catch (error) {
      return null;
    }
  }

  function isHarvestWork(workName) {
    return /稲刈り|収穫/.test(String(workName || ""));
  }

  function inclusiveDays(startDate, endDate) {
    const days = U.daysBetween(startDate, endDate);
    return days === "" || Number(days) < 0 ? "" : String(Number(days) + 1);
  }

  async function saveHarvestThermalSnapshots(workId, fieldIds, harvestDate) {
    if (!state.retryHarvestThermal) return;
    for (const fieldId of fieldIds || []) await state.retryHarvestThermal(workId, fieldId);
    if (state.retryHarvestTimingThermal) {
      for (const fieldId of fieldIds || []) await state.retryHarvestTimingThermal(workId, fieldId);
    }
  }

  async function completeHarvest(workId, ids, date, sameInputSession) {
    await saveHarvestThermalSnapshots(workId, ids, date);
    if (!sameInputSession()) return;
    if (RiceOS.harvestWeather) {
      for (const fieldId of ids) {
        const saved = state.data().fieldWorks.find((item) => item.workId === workId);
        const snapshot = saved && (saved.harvestSnapshots || []).find((item) => item.fieldId === fieldId);
        if (snapshot && !snapshot.weather) await RiceOS.harvestWeather.capture(workId, fieldId);
        if (!sameInputSession()) return;
      }
    }
  }

  // Keep the voice draft separate from the manual form and its optional
  // material, photo, profile and schedule links. Only commit a new work.
  function openVoice(defaultDate, afterSave) {
    const fields = state.activeFields().map(f => ({id:f.fieldId, name:f.name, group:fieldGroupName(f)}));
    if (!fields.length) {
      alert("圃場を登録してから音声入力を使ってください。");
      return;
    }
    const machines = state.machines().map(m => ({
      id:m.machineId, name:m.name, model:m.model, category:m.category, meterReading:m.meterReading
    }));
    const category = name => machineCategory(name, "field");
    let saved = false;
    RiceOS.voiceInput.open({
      today:U.today(), defaultDate:defaultDate || U.today(), cropYear:state.defaultCropYear,
      fields, machines, works:S.FIELD_WORK_NAMES, machineCategory:category,
      onApply(draft) {
        if (saved) return false;
        const {date, work, machineId, minutes, start, end, harvestStatusByField} = draft;
        const ids = [...new Set(draft.fieldIds)];
        const active = new Set(state.activeFields().map(f => f.fieldId));
        const machine = machineId && state.machine(machineId);
        const day = new Date(date + "T00:00:00Z");
        if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date ||
            !S.validCropYear(date.slice(0,4)) || !S.FIELD_WORK_NAMES.includes(work) ||
            !ids.length || ids.some(id => !active.has(id)) ||
            !Number.isInteger(minutes) || minutes <= 0 || minutes >= 1440) {
          alert("作業日、作業、圃場、作業時間を確認してください。");
          return false;
        }
        if (machineId && (!machine || machine.status === "使用停止" || machine.category !== category(work))) {
          alert("使用機械を選び直してください。");
          return false;
        }
        const harvest = isHarvestWork(work);
        if (harvest && ids.some(id => !["partial","complete"].includes(harvestStatusByField?.[id]))) {
          alert("圃場ごとに稲刈りの一部・完了を選択してください。");
          return false;
        }
        const workId = U.id("work",date);
        saved = true;
        const result = state.saveFieldWork({
          workId, date, cropYear:state.defaultCropYear(date), targetScope:"field", fieldIds:ids,
          workName:work, worker:"自分", hours:formatDuration(minutes),
          machineId:machineId || "", machine:machine?.name || "",
          memo:start && end ? "作業時刻 " + start + "〜" + end : "",
          ...(harvest ? {harvestStatusByField:Object.fromEntries(ids.map(id => [id,harvestStatusByField[id]]))} : {})
        });
        if (!result) { saved = false; return false; }
        if (afterSave) afterSave();
        if (harvest) {
          const exists = () => state.data().fieldWorks.some(w => w.workId === workId && w.date === date);
          completeHarvest(workId,ids,date,exists).catch(() => U.toast("作業は保存済みです。収穫時の気象情報を確認してください。"));
        }
        return true;
      }
    });
  }

  function bind() {
    U.$("voiceWorkOpen").addEventListener("click", () => openVoice(U.$("fwDate").value));
    U.$("fieldWorkList").addEventListener("toggle", event => {
      if (event.target.classList?.contains("work-log-menu") && event.target.open) event.target.querySelector(":scope > div")?.scrollIntoView({block:"nearest",behavior:"instant"});
    }, true);
    U.$("fieldWorkForm").addEventListener("click",event => { if (event.target.closest("#fwTimingReview > summary")) timingReviewOpen = !U.$("fwTimingReview").open; });
    U.$("fieldWorkForm").addEventListener("toggle",event => { if (event.target.id === "fwTimingReview") timingReviewOpen = event.target.open; },true);
    const captureTiming = event => {
      if (["fwTimingPlannedDate","fwTimingReason","fwTimingMemo"].includes(event.target.id)) {
        timingReviewPresent = true;
        timingReviewDraft = {plannedDate:timingScheduleSnapshot ? timingReviewDraft.plannedDate : U.$("fwTimingPlannedDate").value,reason:U.$("fwTimingReason").value,memo:U.$("fwTimingMemo").value};
      }
      if (["fwTimingPlannedDate","fwTimingReason","fwTimingMemo","fwDate"].includes(event.target.id)) updateTimingSummary();
    };
    U.$("fieldWorkForm").addEventListener("input",captureTiming);
    U.$("fieldWorkForm").addEventListener("change",captureTiming);
    const markSeedReferenceDirty = () => {
      seedReferenceDirty = true;
      const button = U.$("fwSeedReference"); if (button) button.disabled = true;
    };
    U.$("fieldWorkForm").addEventListener("input",markSeedReferenceDirty);
    U.$("fieldWorkForm").addEventListener("change",markSeedReferenceDirty);
    U.$("fieldWorkForm").addEventListener("click",event => {
      if (!event.target.closest("#fwSeedReference")) return;
      const saved = state.data().fieldWorks.find(w => w.workId === U.$("editFieldWorkId").value);
      if (seedReferenceDirty || !saved?.seedPreparation || JSON.stringify(saved.seedPreparation) !== JSON.stringify(seedDraft)) { alert("変更した作業を先に保存してください。"); return; }
      const values = seedReferenceValues(saved.seedPreparation);
      RiceOS.screens.recipes?.openReferenceDraft?.(saved.seedPreparation.varietyId,values);
    });
    U.$("fieldWorkForm").addEventListener("input",event => {
      if (event.target.id === "fwCropYear") renderTransplanterSettings();
      if (!transplanterDraft || !event.target.closest("#fwTransplanterSettings")) return;
      if (event.target.hasAttribute("data-transplanter-setting")) transplanterDraft.settings[event.target.dataset.transplanterSetting] = event.target.value;
      if (event.target.id === "fwTransplanterIntent") transplanterDraft.intent = event.target.value;
      if (event.target.id === "fwTransplanterMemo") transplanterDraft.memo = event.target.value;
      transplanterTouched = true;
    });
    U.$("fieldWorkForm").addEventListener("change",event => {
      if (event.target.id === "fwTransplanterProfile") {
        const id = event.target.value, snapshot = id ? state.buildTransplanterSettingsSnapshot(id) : null;
        if (id && !snapshot) { renderTransplanterSettings(); U.$("fwTransplanterError").textContent = "設定を読み込めませんでした。入力は保持しています。"; return; }
        workMachineId = ""; machineTouched = true;
        transplanterDraft = snapshot; transplanterTouched = true; renderTransplanterSettings();
      }
      if (["fwName","fwTargetScope","fwCropYear"].includes(event.target.id)) renderTransplanterSettings();
    });
    U.$("fieldWorkForm").addEventListener("input",event => {
      if (!tractorDraft || !event.target.closest("#fwTractorSettings")) return;
      if (event.target.hasAttribute("data-tractor-setting")) tractorDraft.settings[event.target.dataset.tractorSetting] = event.target.value;
      if (event.target.id === "fwTractorConditions") tractorDraft.conditions = event.target.value;
      if (event.target.id === "fwTractorMemo") tractorDraft.memo = event.target.value;
      tractorTouched = true;
    });
    U.$("fieldWorkForm").addEventListener("change",event => {
      if (event.target.id === "fwWorkMachineId" && !tractorDraft && !transplanterDraft) {
        workMachineId = event.target.value;
        workMachineCategory = machineCategory(U.$("fwName").value);
        machineTouched = true;
      }
      if (event.target.id === "fwTractorProfile") {
        const id = event.target.value;
        const snapshot = id ? state.buildTractorSettingsSnapshot(id) : null;
        if (id && !snapshot) { renderTractorSettings(); U.$("fwTractorError").textContent = "設定を読み込めませんでした。入力は保持しています。"; return; }
        workMachineId = ""; machineTouched = true;
        tractorDraft = snapshot; tractorTouched = true; renderTractorSettings();
      }
      if (event.target.id === "fwName" || event.target.id === "fwTargetScope") renderTractorSettings();
    });
    U.$("fieldWorkForm").addEventListener("input",event => {
      if (seedDraft && event.target.dataset.seedField) { seedDraft[event.target.dataset.seedField] = event.target.value; seedTouched = true; }
    });
    U.$("fieldWorkForm").addEventListener("change",event => {
      if (event.target.id !== "fwSeedVariety") return;
      const variety = state.data().varieties.find(v => v.varietyId === event.target.value);
      const process = SEED_PROCESSES[U.$("fwName").value];
      seedTouched = true;
      if (!variety || !process) seedDraft = null;
      else seedDraft = {varietyId:variety.varietyId,process,
        temperatureC:String(variety[process === "hotWater" ? "hotWaterTemperatureC" : process === "soaking" ? "soakingWaterTemperatureC" : "germinationTemperatureC"] ?? ""),
        durationMinutes:process === "hotWater" ? String(variety.hotWaterDurationMinutes ?? "") : "",
        batchKg:process === "hotWater" ? String(variety.hotWaterBatchKg ?? "") : "",
        startAt:"",endAt:"",actualWaterTemperatureC:"",actualBatchKg:"",budState:"",memo:"",settingsSnapshot:U.clone(variety)};
      renderSeedPreparation();
    });
    U.$("fieldWorkForm").addEventListener("input", invalidateWorkWeather, true);
    U.$("fieldWorkForm").addEventListener("change", invalidateWorkWeather, true);
    U.$("fieldWorkForm").addEventListener("click", (event) => {
      if (event.target.closest("#fwFields, [data-fw-select], [data-fw-group], [data-fw-remove-field], [data-fw-template]")) invalidateWorkWeather();
    }, true);
    U.$("fieldWorkForm").addEventListener("input", () => { workFormSession += 1; syncNotebookSummary(); });
    U.$("fieldWorkForm").addEventListener("click", () => { workFormSession += 1; });
    U.$("fieldWorkForm").addEventListener("change", (event) => {
      workFormSession += 1;
      const input = event.target.closest("[data-harvest-field]");
      if (input && input.checked) harvestStatuses[input.dataset.harvestField] = input.value;
    });
    U.$("fwTargetScope").addEventListener("change", () => {
      pendingScheduleId = "";
      ["fwMachine", "fwMaterial", "fwAmount"].forEach((id) => setDirectValue(id, "", false));
      renderMaterialPicker("");
      U.$("fwHerbicideCategory").value = "";
      U.$("fwHerbicidePurpose").value = "";
      if (U.$("fwMemo").dataset.templateFilled === "1") U.$("fwMemo").value = "";
      setTargetScope(targetScope());
      syncDitchMachines();
      U.$("fwCustomName").value = "";
      loadHarvestReview(null);
    });
    U.$("fwHerbicideStep").addEventListener("change", () => {
      const choice = herbicideChoices.get(U.$("fwHerbicideStep").value);
      herbicideLinks = U.clone(choice && choice.links || []);
      if (choice && choice.values) {
        U.$("fwHerbicideCategory").value = choice.values.category;
        U.$("fwHerbicidePurpose").value = choice.values.purpose;
        U.$("fwMaterial").value = choice.values.material;
        U.$("fwMaterial").dataset.autoFilled = "0";
        renderMaterialPicker(choice.values.materialId);
      } else if (choice && choice.step) {
        U.$("fwHerbicideCategory").value = choice.step.category;
        U.$("fwHerbicidePurpose").value = choice.step.purpose || "";
        const master = state.data().materials.find((m) => m.materialId === choice.step.materialId);
        U.$("fwMaterial").value = master ? master.name || master.formalName : choice.step.materialName || "";
        U.$("fwMaterial").dataset.autoFilled = "0";
        renderMaterialPicker(master ? master.materialId : "");
      }
    });
    U.$("fwMaterialId").addEventListener("change", () => {
      const master = state.data().materials.find((item) => item.materialId === U.$("fwMaterialId").value);
      if (master) U.$("fwMaterial").value = master.name || master.formalName || "";
      U.$("fwMaterial").dataset.autoFilled = "0";
      linkedMaterialName = U.$("fwMaterial").value;
    });
    U.$("fwMaterial").addEventListener("input", () => renderMaterialPicker());
    U.$("fwFields").addEventListener("click", (event) => {
      const card = event.target.closest(".select-card");
      if (card) {
        card.classList.toggle("selected");
        card.setAttribute("aria-pressed", String(card.classList.contains("selected")));
        updateFieldSelectionSummary();
        applyFieldSelectionPreset();
      }
    });

    const bulkTools = U.$("fieldWorkForm");
    bulkTools.addEventListener("input", (event) => {
      const offset = event.target.closest("[data-timing-offset]");
      if (offset) {
        const field = offset.closest("[data-field-id]");
        const days = Number(offset.value);
        const date = U.$("fwDate").value;
        if (offset.value === "" || !Number.isInteger(days) || Math.abs(days) > 365 || !date || !U.$("fwDate").checkValidity()) return;
        const idealDate = U.dateAddDays(date, days);
        const id = field.dataset.fieldId;
        harvestTimingDrafts[id] = { ...(harvestTimingDrafts[id] || {}), idealStartDate: idealDate, idealEndDate: idealDate };
        field.querySelector('[data-timing-key="idealStartDate"]').value = idealDate;
        field.querySelector('[data-timing-key="idealEndDate"]').value = idealDate;
        return;
      }
      const input = event.target.closest("[data-timing-key]");
      const field = input && input.closest("[data-field-id]");
      if (!field) return;
      const id = field.dataset.fieldId;
      harvestTimingDrafts[id] = { ...(harvestTimingDrafts[id] || {}), [input.dataset.timingKey]: input.value };
    });
    bulkTools.addEventListener("click", (event) => {
      const clearTiming = event.target.closest("[data-timing-clear]");
      const copyTiming = event.target.closest("[data-timing-copy]");
      if (clearTiming || copyTiming) {
        if (clearTiming) harvestTimingDrafts[clearTiming.dataset.timingClear] = Object.fromEntries(["assessment", "idealStartDate", "idealEndDate", "moisturePct", "moistureDate", "yellowing", "delayReason", "memo"].map((key) => [key, ""]));
        else {
          const ids = selectedFieldIds();
          const source = harvestTimingDrafts[ids[0]] || {};
          ids.forEach((id) => {
            harvestTimingDrafts[id] = Object.fromEntries(["assessment", "idealStartDate", "idealEndDate", "moisturePct", "moistureDate", "yellowing", "delayReason", "memo"].map((key) => [key, source[key] || ""]));
          });
        }
        harvestTimingSelection = "";
        renderHarvestTiming(true);
        return;
      }
      const modeButton = event.target.closest("[data-work-mode-select], [data-fw-open-details]");
      if (modeButton) {
        setWorkInputMode(modeButton.dataset.workModeSelect || "detail");
        return;
      }
      const actionButton = event.target.closest("[data-fw-select]");
      if (actionButton) {
        const action = actionButton.dataset.fwSelect;
        if (action === "all") setSelectedFieldIds(state.activeFields().map((field) => field.fieldId));
        if (action === "clear") setSelectedFieldIds([]);
        applyFieldSelectionPreset();
        return;
      }
      const templateButton = event.target.closest("[data-fw-template]");
      if (templateButton) {
        applyWorkTemplate(templateButton.dataset.fwTemplate);
        return;
      }
      const hourButton = event.target.closest("[data-fw-hours]");
      if (hourButton) {
        setDuration(Number(hourButton.dataset.fwHours || 0));
        return;
      }
      const hourStepButton = event.target.closest("[data-fw-hours-step]");
      if (hourStepButton) {
        adjustDuration(Number(hourStepButton.dataset.fwHoursStep || 0));
        return;
      }
      const groupButton = event.target.closest("[data-fw-group]");
      if (groupButton) {
        const group = groupButton.dataset.fwGroup || "";
        const current = new Set(selectedFieldIds());
        const ids = state.fieldsForGroup(group).map((field) => field.fieldId);
        const allSelected = ids.length && ids.every((id) => current.has(id));
        ids.forEach((id) => {
          if (allSelected) current.delete(id);
          else current.add(id);
        });
        setSelectedFieldIds(Array.from(current));
        applyFieldSelectionPreset();
        renderFieldCards();
        return;
      }
      const removeButton = event.target.closest("[data-fw-remove-field]");
      if (removeButton) {
        const current = new Set(selectedFieldIds());
        current.delete(removeButton.dataset.fwRemoveField);
        setSelectedFieldIds(Array.from(current));
        renderFieldCards();
      }
    });

    // Use the native controls as the only source of values and change events.
    function choose(input, value) {
      if (input.value === value) return;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    U.$("fwQuick")?.addEventListener("click", event => {
      const button = event.target.closest("[data-fw-quick]");
      if (button && targetScope() === "field") choose(U.$("fwName"), button.dataset.fwQuick);
    });
    U.$("fwToday")?.addEventListener("click", () => choose(U.$("fwDate"), U.today()));
    U.$("fwName").addEventListener("change", () => {
      renderCustomWorkName();
      applyWorkPreset(U.$("fwName").value);
    });
    U.$$("[data-worker-preset]").forEach((button) => {
      button.addEventListener("click", () => setWorker(button.dataset.workerPreset));
    });
    if (U.$("fwWorker")) {
      U.$("fwWorker").addEventListener("input", syncWorkerPreset);
      U.$("fwWorker").addEventListener("change", syncWorkerPreset);
    }

    if (U.$("fwPhotoFile")) {
      U.$("fwPhotoFile").addEventListener("change", async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        try {
          const dataUrl = await U.imageFileToDataUrl(file);
          U.$("fwPhotoPreview").src = dataUrl;
          U.$("fwPhotoPreview").dataset.photoData = dataUrl;
          U.$("fwPhotoPreview").classList.remove("hidden");
          if (!U.$("fwPhoto").value) U.$("fwPhoto").value = file.name || "写真あり";
          syncNotebookSummary();
        } catch (error) {
          alert(error.message);
        }
      });
    }

    ["fwMachine", "fwMaterial", "fwAmount", "fwWeather"].forEach((id) => {
      U.$(id).addEventListener("input", () => {
        U.$(id).dataset.autoFilled = "0";
        if (id === "fwMachine") {
          delete U.$(id).dataset.ditchChoice;
          syncDitchMachines();
        }
      });
    });
    U.$("fwMemo").addEventListener("input", () => {
      U.$("fwMemo").dataset.templateFilled = "0";
    });

    U.$("fwDate").addEventListener("change", () => {
      if (!cropYearPinned) setCropYear();
      renderHerbicidePicker();
      U.$("fwWeatherAutoJson").value = "";
      const location = state.data().meta && state.data().meta.weatherLocation;
      if (location && location.latitude !== undefined) fetchWorkWeather(false);
    });
    if (U.$("fwCropYear")) U.$("fwCropYear").addEventListener("input", () => { cropYearPinned = true; cropYearDirty = true; });

    U.$("fieldWorkForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const cropYearInput = U.$("fwCropYear");
      const cropYear = cropYearInput ? Number(cropYearInput.value) : Number(state.defaultCropYear ? state.defaultCropYear(U.$("fwDate").value) : U.$("fwDate").value.slice(0, 4));
      if (!Number.isInteger(cropYear) || cropYear < 1900 || cropYear > 2200) {
        alert("対象年度（年産）を1900〜2200の整数で入力してください。");
        if (cropYearInput) cropYearInput.focus();
        return;
      }
      const ids = selectedFieldIds();
      const offField = targetScope() === "offField";
      if (!offField && !ids.length) {
        alert("対象圃場を選んでください。");
        return;
      }
      const waterEvent = state.waterEventForWorkName && state.waterEventForWorkName(U.$("fwName").value);
      if (!offField && waterEvent) {
        RiceOS.app.show("irrigation", { skipHistory: true, preserveInputOrigin: true });
        RiceOS.screens.irrigation.prefillFields(U.$("fwDate").value || U.today(), ids, waterEvent.kind);
        U.toast("水管理として入力します。開始または終了を記録してください。");
        return;
      }
      const date = U.$("fwDate").value || U.today();
      const workName = offField && U.$("fwName").value === "その他"
        ? U.$("fwCustomName").value.trim() : U.$("fwName").value;
      if (!workName) {
        alert("作業名を入力してください。");
        return;
      }
      const workId = U.$("editFieldWorkId").value || U.id("work", date);
      const submittedSession = workFormSession;
      const sameInputSession = () => workFormSession === submittedSession
        && (!RiceOS.app || typeof RiceOS.app.currentScreen !== "function" || RiceOS.app.currentScreen() === "field-work");
      let harvestStatusByField;
      if (!offField && isHarvestWork(workName)) {
        try { harvestStatusByField = harvestStatusValue(ids); }
        catch (error) { alert(error.message); return; }
      }
      const saved = state.saveFieldWork({
        workId,
        date,
        ...(!cropYearLegacyEdit || cropYearDirty ? { cropYear } : {}),
        workName,
        targetScope: targetScope(),
        fieldIds: ids,
        worker: U.$("fwWorker") ? U.$("fwWorker").value : "",
        hours: U.$("fwHours").value,
        machine: U.$("fwMachine").value,
        ...(typeof tractorWorkPayload === "function" ? tractorWorkPayload() : {}),
        ...seedWorkPayload(),
        ...(typeof transplanterWorkPayload === "function" ? transplanterWorkPayload() : {}),
        material: U.$("fwMaterial").value,
        materialId: U.$("fwMaterial").value === linkedMaterialName ? U.$("fwMaterialId").value : "",
        herbicideLinks: !offField && workName === "除草剤" ? herbicideLinks : [],
        herbicideCategory: !offField && workName === "除草剤" ? U.$("fwHerbicideCategory").value : "",
        herbicidePurpose: !offField && workName === "除草剤" ? U.$("fwHerbicidePurpose").value : "",
        ...(!offField && isHarvestWork(workName) ? { harvestReview: harvestReviewValue() } : {}),
        ...(!offField && isHarvestWork(workName) && Object.keys(harvestTimingValue(ids)).length ? { harvestTimingByField: harvestTimingValue(ids) } : {}),
        ...(harvestStatusByField !== undefined ? { harvestStatusByField } : {}),
        amount: U.$("fwAmount").value,
        sourceScheduleId: pendingScheduleId,
        ...(typeof timingWorkPayload === "function" ? timingWorkPayload() : {}),
        weather: offField ? "" : U.$("fwWeather").value,
        weatherAuto: offField ? null : weatherAutoValue(),
        photo: U.$("fwPhoto") ? U.$("fwPhoto").value : "",
        photoData: U.$("fwPhotoPreview") ? U.$("fwPhotoPreview").dataset.photoData || "" : "",
        memo: U.$("fwMemo").value
      });
      if (saved === null) return;
      if (!offField && isHarvestWork(workName)) {
        await completeHarvest(workId, ids, date, sameInputSession);
      }
      if (sameInputSession()) resetForm();
    });

    U.$("fieldWorkList").addEventListener("click", (event) => {
      workFormSession += 1;
      const button = event.target.closest("[data-work-action]");
      if (!button) return;
      const id = button.dataset.id;
      const work = state.data().fieldWorks.find((item) => item.workId === id);
      if (!work) return;
      if (button.dataset.workAction !== "delete") invalidateWorkWeather();
      if (button.dataset.workAction === "delete") {
        const fieldNames = (work.fieldIds || []).map((fieldId) => state.field(fieldId)?.name).filter(Boolean).join("・");
        const fieldCount = (work.fieldIds || []).length;
        const scope = fieldNames ? `\n対象: ${fieldNames}${fieldCount > 1 ? `（${fieldCount}圃場すべての履歴から削除されます）` : ""}` : "";
        if (confirm(`${U.fd(work.date)} ${work.workName}を削除しますか？${scope}`) && state.deleteFieldWork(id)
          && U.$("editFieldWorkId").value === id) resetForm();
        return;
      }
      if (button.dataset.workAction === "duplicate") {
        resetForm();
        if (typeof clearDuplicateTimingReview === "function") clearDuplicateTimingReview();
        setTargetScope(work.targetScope);
        U.$("fieldWorkHeading").textContent = "作業を複製";
        U.$("fwDate").value = U.today();
        setCropYear(work, true);
        loadWorkName(work.workName);
        loadHarvestReview(null);
        setWorker(work.worker || "自分");
        U.$("fwHours").value = work.hours || "";
        setDirectValue("fwMachine", work.machine, false);
        syncDitchMachines();
        U.$("fwMaterial").value = work.material || "";
        renderMaterialPicker(work.materialId || "");
        U.$("fwAmount").value = work.amount || "";
        U.$("fwWeather").value = "";
        U.$("fwWeatherAutoJson").value = "";
        if (U.$("fwPhoto")) U.$("fwPhoto").value = work.photo || "";
        if (U.$("fwPhotoPreview")) {
          U.$("fwPhotoPreview").dataset.photoData = work.photoData || "";
          U.$("fwPhotoPreview").src = work.photoData || "";
          U.$("fwPhotoPreview").classList.toggle("hidden", !work.photoData);
        }
        U.$("fwMemo").value = work.memo || "";
        setSelectedFieldIds(work.fieldIds || []);
        if (typeof loadTractorSettings === "function") loadTractorSettings(work);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      U.$("fieldWorkHeading").textContent = "作業を編集";
      setTargetScope(work.targetScope);
      pendingScheduleId = work.sourceScheduleId || "";
      U.$("editFieldWorkId").value = work.workId;
      U.$("voiceWorkEntry").hidden = true;
      U.$("fwDate").value = work.date;
      setCropYear(work);
      loadWorkName(work.workName);
      setWorker(work.worker || "");
      U.$("fwHours").value = work.hours || "";
      setDirectValue("fwMachine", work.machine, false);
      syncDitchMachines();
      U.$("fwMaterial").value = work.material || "";
      U.$("fwMaterial").dataset.autoFilled = "0";
      renderMaterialPicker(work.materialId || "");
      U.$("fwAmount").value = work.amount || "";
      U.$("fwWeather").value = work.weather || "";
      U.$("fwWeatherAutoJson").value = work.weatherAuto ? JSON.stringify(work.weatherAuto) : "";
      if (U.$("fwPhoto")) U.$("fwPhoto").value = work.photo || "";
      if (U.$("fwPhotoPreview")) {
        U.$("fwPhotoPreview").dataset.photoData = work.photoData || "";
        U.$("fwPhotoPreview").src = work.photoData || "";
        U.$("fwPhotoPreview").classList.toggle("hidden", !work.photoData);
      }
      U.$("fwWeatherStatus").textContent = work.weatherAuto ? `${work.weatherAuto.source || "自動取得"}: ${work.weatherAuto.summary || work.weather}` : "必要なら作業日の天気を取得してください。";
      U.$("fwMemo").value = work.memo || "";
      setSelectedFieldIds(work.fieldIds || []);
      loadHerbicideWork(work);
      loadHarvestReview(work);
      if (typeof loadTimingReview === "function") loadTimingReview(work);
      const deleteButton = U.$("deleteFieldWorkButton");
      if (deleteButton) deleteButton.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    if (U.$("deleteFieldWorkButton")) U.$("deleteFieldWorkButton").addEventListener("click", () => {
      const workId = U.$("editFieldWorkId").value;
      const work = state.data().fieldWorks.find((item) => item.workId === workId);
      if (!work) return;
      const fieldCount = (work.fieldIds || []).length;
      const fieldNames = (work.fieldIds || []).map((id) => state.field(id)?.name).filter(Boolean).join("・");
      const scope = fieldCount > 1 ? `\n対象: ${fieldNames}（${fieldCount}圃場すべての履歴から削除されます）` : fieldNames ? `\n対象: ${fieldNames}` : "";
      if (!confirm(`${U.fd(work.date)} ${work.workName}を削除しますか？${scope}`)) return;
      if (!state.deleteFieldWork(workId)) return;
      resetForm();
      if (RiceOS.navigation && RiceOS.navigation.current && RiceOS.navigation.current()?.type === "record" && RiceOS.app && RiceOS.app.back) RiceOS.app.back();
    });

    document.querySelector('[data-action="reset-field-work"]').addEventListener("click", resetForm);
    if (U.$("fieldWorkRecentScope")) U.$("fieldWorkRecentScope").addEventListener("change", () => {
      recentScope = U.$("fieldWorkRecentScope").value;
      localStorage.setItem("riceFieldWorkRecentScope", recentScope);
      renderList();
    });
    if (document.querySelector('[data-action="clear-work-photo"]')) {
      document.querySelector('[data-action="clear-work-photo"]').addEventListener("click", () => {
        U.$("fwPhotoFile").value = "";
        U.$("fwPhotoPreview").src = "";
        U.$("fwPhotoPreview").dataset.photoData = "";
        U.$("fwPhotoPreview").classList.add("hidden");
        syncNotebookSummary();
      });
    }
    document.querySelector('[data-action="use-current-location"]').addEventListener("click", useCurrentLocation);
    document.querySelector('[data-action="search-weather-place"]').addEventListener("click", searchWeatherPlace);
    document.querySelector('[data-action="set-weather-location"]').addEventListener("click", setWeatherLocationManually);
    document.querySelector('[data-action="fetch-work-weather"]').addEventListener("click", () => fetchWorkWeather(true));
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.fieldWork = { render, bind, openVoice, resetForm, prefillField, prefillDate, prefillFields, prefillWorkName, prefillSchedule, editWork, daysText };
})();
