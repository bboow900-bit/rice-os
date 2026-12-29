(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const storage = RiceOS.storage;
  const state = RiceOS.state;
  const APP_VERSION_LABEL = `Ver2.0 / ${RiceOS.schema.APP_VERSION || ""}`;
  let sharingBackup = false;
  let importSequence = 0;
  let backupMessage = "";

  function downloadBackup() {
    try {
      storage.exportJson(state.data());
    } catch (_) {
      backupMessage = "JSONのダウンロードを開始できませんでした。記録は変更していません。再度お試しください。";
      renderBackupCenter(storage.info(state.data()));
      return false;
    }
    const marked = state.markJsonExported();
    backupMessage = marked
      ? "JSONのダウンロードを開始しました。端末外の保存先へ移したことを確認してください。"
      : "JSONのダウンロードを開始しましたが、出力日時を記録できませんでした。保存先を確認してください。";
    renderBackupCenter(storage.info(state.data()));
    return true;
  }

  function renderBackupCenter(info) {
    const host = U.$("dataBackupCenter");
    if (!host) return;
    const date = info.lastJsonExportAt ? String(info.lastJsonExportAt).slice(0, 10) : "";
    U.$("dataExportDate").textContent = date ? "前回のJSON出力　" + date.replaceAll("-", "/") : "JSON出力は未実施";
    U.$("dataExportMessage").textContent = backupMessage;
    const age = date ? U.daysBetween(date, U.today()) : null;
    const reminder = age === null ? "端末外へのバックアップを残しましょう" : Number.isFinite(age) && age >= 7 ? "前回のJSON出力から7日以上経過" : "JSONの保存先も確認しましょう";
    const summary = U.$("managementBackupSummary");
    if (summary) {
      summary.textContent = date ? `最終JSON出力 ${U.fd(date)}` : "JSON出力：未実施";
      summary.classList.toggle("is-warning", age === null || Number.isFinite(age) && age >= 7);
    }
    host.innerHTML = `<div class="backup-center-heading"><div><small>データの保護</small><h3>田んぼの記録を、端末の外にも</h3></div><span>JSONの手動バックアップ</span></div><p>${U.escapeHTML(reminder)}</p><div class="backup-center-actions"><button type="button" class="primary" id="dataBackupShare" ${sharingBackup ? "disabled" : ""}>${sharingBackup ? "共有先を選択中…" : "端末外へ保存・共有"}</button><button type="button" class="secondary" id="dataBackupDownload">JSONダウンロード</button></div><p id="dataBackupMessage" class="backup-center-message" role="status">${U.escapeHTML(backupMessage)}</p><small>自動退避は同じブラウザ内です。端末故障・サイトデータ削除には、別端末やクラウドに保存したJSONが必要です。JSONには写真・メモも含まれます。</small>`;
    U.$("dataBackupDownload").onclick = downloadBackup;
    U.$("dataBackupShare").onclick = async () => {
      if (sharingBackup) return;
      sharingBackup = true;
      if (U.$("managementBackupShare")) U.$("managementBackupShare").disabled = true;
      U.$("dataBackupShare").disabled = true;
      let result;
      try { result = await RiceOS.backupExport.share(state.data()); }
      catch (_) { result = {status:"error",message:"共有を開始できませんでした。JSONダウンロードをご利用ください。"}; }
      sharingBackup = false;
      backupMessage = result.message;
      renderBackupCenter(storage.info(state.data()));
    };
    const quickShare = U.$("managementBackupShare");
    if (quickShare) {
      quickShare.disabled = sharingBackup;
      quickShare.onclick = () => {
        const fold = document.querySelector(".management-backup-fold");
        if (fold) fold.open = true;
        U.$("dataBackupShare").click();
      };
    }
  }
  const IMPORT_LABELS = {
    varieties: "栽培レシピ",
    fields: "圃場",
    fieldWorks: "圃場作業",
    growthLogs: "生育",
    dryPeriods: "中干し",
    irrigations: "水管理",
    schedules: "予定",
    machines: "機械",
    maintenanceRecords: "整備履歴",
    materials: "資材",
    varietyResults: "結果",
    millingRecords: "籾摺り収量",
    shipmentIssues: "出荷の対応記録",
    harvestYearReviews: "年産別の収穫成績",
    tractorProfiles: "トラクター設定",
    transplanterProfiles: "年度別の田植え機設定",
    confirmationCandidates: "確認候補"
  };

  function sizeLabel(bytes) {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10}KB`;
    return `${Math.round(bytes / 1024 / 102.4) / 10}MB`;
  }

  function renderMasterCounts() {
    const data = state.data();
    const values = {
      fields: state.activeFields ? state.activeFields().length : (data.fields || []).length,
      varieties: (data.varieties || []).length,
      transplanter: (data.transplanterProfiles || []).length,
      dryPeriods: (data.dryPeriods || []).length,
      irrigations: (data.irrigations || []).length,
      materials: (data.materials || []).length,
      herbicide: RiceOS.herbicide ? RiceOS.herbicide.programs().length : 0,
      photos: (data.photos || []).length,
      results: (data.varietyResults || []).length,
      milling: (data.millingRecords || []).length,
      shipments: (data.shipments || []).length,
      harvestLedger: (data.millingRecords || []).length + (data.shipments || []).length + (data.varietyResults || []).length + (data.shipmentIssues || []).length,
      machines: (data.machines || []).filter((item) => item.status !== "使用停止").length,
      tractorProfiles: (data.tractorProfiles || []).length,
      seeder: RiceOS.seederSettings ? RiceOS.seederSettings.profilesFor().length : 0
    };
    Object.entries(values).forEach(([key, value]) => {
      U.$$(`[data-master-count="${key}"]`).forEach((el) => {
        el.textContent = `${value}件`;
      });
    });
    const totals = U.$("masterTotals");
    if (totals) {
      totals.replaceChildren();
      U.$$("#screen-data .common-master-card [data-master-count]").forEach((count) => {
        const label = document.createElement("dt");
        label.textContent = count.closest("button").querySelector("b").textContent;
        const amount = document.createElement("dd");
        amount.textContent = count.textContent;
        totals.append(label, amount);
      });
    }
  }

  function render() {
    const info = storage.info(state.data());
    renderBackupCenter(info);
    renderMasterCounts();
    const exportDate = info.lastJsonExportAt ? String(info.lastJsonExportAt).slice(0, 10) : "";
    const exportDays = exportDate ? U.daysBetween(exportDate, U.today()) : "";
    const exportStatus = exportDate
      ? `最終JSON出力を開始: ${U.fd(exportDate)} / ${exportDays}日前`
      : "JSON出力: 未実施";
    const releaseBackup = info.latestReleaseBackup;
    const releaseBackupLabel = info.releaseBackupCount
      ? `${info.releaseBackupCount}世代 / ${releaseBackup && releaseBackup.sourceVersion || "更新前バージョン不明"}`
      : "次回更新時に自動保存";
    U.$("dataStatus").innerHTML = `
      <div class="data-storage-status" style="grid-column: 1 / -1">
        <b>バックアップ状況</b>
        <span>${U.escapeHTML(exportStatus)}</span>
        <button id="dataBackupExport" class="primary" type="button">JSON保存</button>
      </div>
    ` + [
      ["アプリバージョン", APP_VERSION_LABEL],
      ["保存キー", info.storeKey],
      ["使用量", sizeLabel(info.bytes)],
      ["直前バックアップ", info.backupBytes ? sizeLabel(info.backupBytes) : "なし"],
      ["更新前自動保存", releaseBackupLabel],
      ["レシピ/圃場", `${info.varieties}/${info.fields}`],
      ["圃場作業", `${info.fieldWorks}件`],
      ["生育ログ", `${info.growthLogs}件`],
      ["水管理", `${info.dryPeriods || 0}/${info.irrigations || 0}`],
      ["機械/整備", `${info.machines || 0}/${info.maintenanceRecords || 0}`],
      ["トラクター設定", `${info.tractorProfiles || 0}件`],
      ["年度別の田植え機設定", `${(state.data().transplanterProfiles || []).length}件`],
      ["予定", `${info.schedules || 0}件`],
      ["資材/結果", `${info.materials}/${info.varietyResults}`],
      ["籾摺り収量", `${info.millingRecords || 0}件`],
      ["出荷の対応記録", `${info.shipmentIssues || 0}件`],
      ["年産別の収穫成績", `${info.harvestYearReviews || 0}件`],
      ["最終JSON出力開始", info.lastJsonExportAt ? U.fd(String(info.lastJsonExportAt).slice(0, 10)) : "記録なし"],
      ["最終自動退避", info.lastBackupAt ? U.fd(String(info.lastBackupAt).slice(0, 10)) : "記録なし"]
    ].map(([label, value]) => `
      <div class="kpi">
        <div class="label">${U.escapeHTML(label)}</div>
        <div class="value" style="font-size:16px">${U.escapeHTML(value)}</div>
      </div>
    `).join("");
    const backupExportButton = U.$("dataBackupExport");
    if (backupExportButton) {
      backupExportButton.onclick = () => {
        const exportButton = document.querySelector('[data-action="export-json"]');
        if (exportButton) {
          exportButton.click();
          render();
        }
      };
    }
    U.$("dataSnapshot").value = JSON.stringify(state.data(), null, 2);
    renderStorageStatus();
  }

  function importReport(inspection, mode, mergeResult) {
    const el = U.$("dataImportReport");
    if (!el) return;
    const counts = inspection && inspection.incoming || {};
    const countRows = Object.keys(IMPORT_LABELS)
      .filter((key) => counts[key] !== undefined)
      .map((key) => {
        const diff = inspection.diff && inspection.diff[key] || 0;
        const added = mergeResult && mergeResult.added && mergeResult.added[key];
        const suffix = added !== undefined ? ` / 追加 ${added}件` : ` / 現在との差 ${diff >= 0 ? "+" : ""}${diff}`;
        return `<span><b>${U.escapeHTML(IMPORT_LABELS[key])}</b>${U.escapeHTML(String(counts[key]))}件${U.escapeHTML(suffix)}</span>`;
      }).join("");
    const errors = (inspection && inspection.errors || []).map((text) => `<li class="error">${U.escapeHTML(text)}</li>`).join("");
    const warnings = (inspection && inspection.warnings || []).map((text) => `<li>${U.escapeHTML(text)}</li>`).join("");
    const title = !inspection || !inspection.ok
      ? "検査で問題が見つかりました"
      : mode === "inspect" ? "JSON検査結果" : mode === "merge" ? "追加・統合しました" : "完全置換しました";
    el.classList.remove("hidden");
    el.innerHTML = `
      <div><b>${U.escapeHTML(title)}</b><small>schema ${U.escapeHTML(String(inspection && inspection.schemaVersion || "旧版"))} / ${U.escapeHTML(inspection && inspection.appVersion || "バージョン記録なし")}</small></div>
      <div class="data-import-counts">${countRows}</div>
      ${errors || warnings ? `<ul>${errors}${warnings}</ul>` : '<p>参照切れやID重複は見つかりませんでした。</p>'}
    `;
  }

  async function renderStorageStatus() {
    const el = U.$("dataStorageStatus");
    if (!el || !storage.storageStatus) return;
    const status = await storage.storageStatus();
    const usage = status.usage === "" ? "不明" : sizeLabel(status.usage);
    const quota = status.quota === "" ? "不明" : sizeLabel(status.quota);
    const capacity = status.percent === "" ? "" : ` (${status.percent}%)`;
    if (status.percent !== "" && status.percent >= 80 && U.$("dataDiagnostics")) U.$("dataDiagnostics").open = true;
    el.innerHTML = `<b>ブラウザ保存</b><span>${status.supported ? (status.persisted ? "永続保存: 取得済み" : "永続保存: 未取得またはブラウザ判断") : "永続保存API: 非対応"}</span><small>使用 ${U.escapeHTML(usage)} / 上限 ${U.escapeHTML(quota)}${U.escapeHTML(capacity)}</small>${status.percent !== "" && status.percent >= 80 ? "<strong>容量が少なくなっています。JSON保存を行ってください。</strong>" : ""}`;
  }

  function showImportMode() {
    const mode = U.$("importMode").value;
    const hint = U.$("dataModeHint");
    hint.classList.toggle("data-caution", mode !== "inspect");
    hint.textContent = mode === "replace" ? "現在の記録をすべて置き換えます。先にJSONで保存してください。"
      : mode === "merge" ? "現在の記録を残し、同じIDのない記録を追加します。"
      : "検査のみでは、現在の記録は変わりません。";
    document.querySelector('[data-action="import-json"]').textContent =
      mode === "replace" ? "完全置換の確認へ" : mode === "merge" ? "追加・統合の確認へ" : "内容を検査";
  }

  function resetImportMode() {
    importSequence++;
    U.$("importMode").value = "inspect";
    U.$("dataFileName").textContent = U.$("importFile").files[0]?.name || "";
    showImportMode();
  }

  async function importJson() {
    const file = U.$("importFile").files && U.$("importFile").files[0];
    if (!file) {
      alert("JSONファイルを選んでください。");
      return;
    }
    const mode = U.$("importMode").value;
    if (!["inspect", "merge", "replace"].includes(mode)) return;
    // A delayed file read must not prompt after navigation or a newer selection.
    const sequence = ++importSequence;
    const isCurrent = () => sequence === importSequence && canHandleBack()
      && U.$("dataImportOptions").open && RiceOS.app.currentScreen() === "data"
      && file === U.$("importFile").files[0] && mode === U.$("importMode").value;
    try {
      const text = await U.readFileText(file);
      if (!isCurrent()) return;
      const inspection = storage.inspectJsonText(text, state.data());
      importReport(inspection, "inspect");
      if (!inspection.ok || mode === "inspect") return;
      const current = state.data();
      if (mode === "merge") {
        const ok = confirm("現在のデータを残し、同じIDではない記録だけを追加しますか？\n実行前の状態は自動退避されます。");
        if (!ok) return;
        const attach = await RiceOS.serviceBooks.stageImport(inspection, true);
        if (!isCurrent()) return;
        if (state.data() !== current) throw Error("記録が変更されました。もう一度検査してください。");
        const merged = storage.mergeData(current, inspection.normalized);
        for (const machine of merged.data.machines) {
          if (!machine.serviceKey && attach.has(machine.machineId)) machine.serviceKey = attach.get(machine.machineId);
        }
        const saved = state.replace(merged.data, "JSONから新しい記録を追加しました");
        if (!saved) return;
        importReport(inspection, "merge", merged);
      } else {
        const ok = confirm("現在のデータを完全に置き換えますか？\n現在の状態は実行直前に自動退避されます。");
        if (!ok) return;
        await RiceOS.serviceBooks.stageImport(inspection, false);
        if (!isCurrent()) return;
        if (state.data() !== current) throw Error("記録が変更されました。もう一度検査してください。");
        const saved = state.replace({ ...inspection.normalized, importedFrom: "json-replace" }, "JSONで完全置換しました");
        if (!saved) return;
        importReport(inspection, "replace");
      }
      U.$("importFile").value = "";
      resetImportMode();
    } catch (error) {
      if (!isCurrent()) return;
      alert(`読み込み失敗: ${error.message}`);
    }
  }

  function importLegacy() {
    const legacy = storage.findLegacy();
    if (!legacy) {
      alert("取り込める旧版データが見つかりませんでした。");
      return;
    }
    if (state.data().machines.some(m => m.serviceKey)) return alert("整備台帳保護のため、旧版はJSONの追加・統合で取り込んでください。");
    const normalized = RiceOS.schema.normalize({ ...legacy.data, importedFrom: legacy.key });
    const ok = confirm(`旧版データ「${legacy.key}」を取り込みますか？\nレシピ ${normalized.varieties.length}件 / 圃場 ${normalized.fields.length}件`);
    if (!ok) return;
    state.replace(normalized, "旧版データを取り込みました");
  }

  async function restoreBackup(undo = false) {
    const backup = storage.backupData();
    if (!backup) {
      alert("直前バックアップがありません。");
      return;
    }
    const ok = confirm(undo ? "直前バックアップへ戻しますか？" : `直前バックアップを復旧しますか？\nレシピ ${backup.varieties.length}件 / 圃場 ${backup.fields.length}件`);
    if (!ok) return;
    const current = state.data();
    if (backup.machines.some(m => m.serviceKey)) {
      try { await RiceOS.serviceBooks.prepare(backup.machines); }
      catch (error) { alert(error.message); return; }
      if (state.data() !== current || !canHandleBack() || RiceOS.app.currentScreen() !== "data") return;
    }
    if (undo) state.undoLastSave();
    else state.replace(backup, "直前バックアップを復旧しました");
  }

  function canHandleBack() {
    return U.$("systemSettingsPanel").getAttribute("aria-hidden") === "false";
  }

  function resetNavigation() {
    if (!canHandleBack()) return;
    const panel = U.$("systemSettingsPanel");
    panel.classList.add("hidden");
    panel.setAttribute("aria-hidden", "true");
    U.$("dataImportOptions").open = false;
    U.$("dataRecoveryOptions").open = false;
    resetImportMode();
  }

  function handleBack() {
    if (!canHandleBack()) return false;
    resetNavigation();
    document.querySelector('[data-action="open-system-settings"]').focus();
    RiceOS.app.syncBackButton();
    return true;
  }

  function bind() {
    U.$$("[data-open-harvest-ledger]").forEach(button => {
      button.addEventListener("click", () => {
        if (RiceOS.navigation) RiceOS.navigation.clear();
        RiceOS.app.openInput("harvest-ledger", "data");
      });
    });
    U.$$("[data-open-shipment-ledger]").forEach(button => {
      button.addEventListener("click", () => {
        if (RiceOS.navigation) RiceOS.navigation.clear();
        RiceOS.screens.shipments.resetNavigation();
        RiceOS.app.openInput("shipments", "data");
      });
    });
    U.$$("[data-open-milling-ledger]").forEach(button => {
      button.addEventListener("click", () => {
        if (RiceOS.navigation) RiceOS.navigation.clear();
        RiceOS.app.openInput("results", "data");
        RiceOS.screens.results.openMillingLedger();
      });
    });
    const systemSettingsPanel = U.$("systemSettingsPanel");
    U.$$('[data-action="open-system-settings"]').forEach((button) => {
      button.addEventListener("click", () => {
        if (!systemSettingsPanel) return;
        systemSettingsPanel.classList.remove("hidden");
        systemSettingsPanel.setAttribute("aria-hidden", "false");
        systemSettingsPanel.querySelector(".system-settings-head").focus({ preventScroll: true });
        RiceOS.app.syncBackButton();
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    });
    document.querySelector('[data-action="close-system-settings"]').addEventListener("click", handleBack);
    document.querySelector('[data-action="export-json"]').addEventListener("click", downloadBackup);
    const importOptions = U.$("dataImportOptions");
    const importTrigger = document.querySelector('[data-action="open-data-import"]');
    resetImportMode();
    U.$("importMode").addEventListener("change", () => {
      importSequence++;
      showImportMode();
    });
    U.$("importFile").addEventListener("change", () => {
      resetImportMode();
      U.$("dataImportReport").classList.add("hidden");
    });
    importOptions.addEventListener("toggle", () => {
      if (!importOptions.open) resetImportMode();
      importTrigger.setAttribute("aria-expanded", String(importOptions.open));
    });
    document.querySelector('[data-action="export-csv"]').addEventListener("click", () => {
      storage.exportCsv(state.data());
    });
    document.querySelector('[data-action="import-json"]').addEventListener("click", importJson);
    document.querySelector('[data-action="import-legacy"]').addEventListener("click", importLegacy);
    document.querySelector('[data-action="restore-backup"]').addEventListener("click", () => restoreBackup());
    document.querySelector('[data-action="undo-last-save"]').addEventListener("click", () => restoreBackup(true));
    document.querySelector('[data-action="request-persistent-storage"]').addEventListener("click", async () => {
      const status = await storage.requestPersistentStorage();
      state.mutate((d) => {
        d.meta = d.meta || {};
        d.meta.storagePersisted = Boolean(status.persisted);
        d.meta.storagePersistCheckedAt = U.now();
      }, status.persisted ? "永続保存を取得しました" : "永続保存の状態を確認しました");
      renderStorageStatus();
      if (!status.persisted) alert("このブラウザでは永続保存が保証されません。定期的にJSON保存してください。");
    });
  }

  RiceOS.screens = RiceOS.screens || {};
  RiceOS.screens.data = { render, bind, canHandleBack, handleBack, resetNavigation };
})();
