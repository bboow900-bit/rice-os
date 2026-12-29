(function () {
  "use strict";

  const RiceOS = window.RiceOS = window.RiceOS || {};
  const U = RiceOS.utils;
  const S = RiceOS.schema;
  let observedRaw;
  let hasObservedRaw = false;

  function loadedData(data, raw) {
    observedRaw = raw;
    hasObservedRaw = true;
    return data;
  }

  function safeParse(raw) {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  function readRaw(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function readRequiredRaw(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      throw new Error("保存データを読み取れませんでした。書き込みを中断しました。保存領域を確認してから再読み込みしてください。");
    }
  }

  function writeRaw(key, raw) {
    localStorage.setItem(key, raw);
  }

  function releaseBackups() {
    const entries = safeParse(readRaw(S.RELEASE_BACKUPS_KEY));
    return Array.isArray(entries) ? entries.filter((entry) => entry && typeof entry.raw === "string") : [];
  }

  // Keep the pre-update payload exactly as it was, before normalization can
  // change its shape. A small rolling set protects against a bad release
  // without replacing the user's current data or the normal undo snapshot.
  function createReleaseBackup(raw, sourceVersion) {
    if (!raw) return false;
    let current;
    try {
      // Only a missing key is empty history; never overwrite unreadable history.
      const historyRaw = localStorage.getItem(S.RELEASE_BACKUPS_KEY);
      current = historyRaw === null ? [] : JSON.parse(historyRaw);
      if (!Array.isArray(current) || current.some((entry) => !entry || typeof entry.raw !== "string")) return false;
    } catch (error) {
      return false;
    }
    if (current.some((entry) => entry.sourceVersion === sourceVersion && entry.raw === raw)) return true;
    const entry = {
      backupId: U.id("release_backup", U.today()),
      sourceVersion: sourceVersion || "更新前バージョン不明",
      capturedAt: U.now(),
      bytes: byteSize(raw),
      raw
    };
    let next = [entry, ...current].slice(0, Number(S.RELEASE_BACKUP_LIMIT || 3));
    while (next.length) {
      try {
        writeRaw(S.RELEASE_BACKUPS_KEY, JSON.stringify(next));
        return true;
      } catch (error) {
        // Prefer a newer, smaller protection set when localStorage is tight.
        next = next.slice(0, -1);
      }
    }
    return false;
  }

  function stampAppVersion(data) {
    const normalized = S.normalize(data);
    normalized.appVersion = S.APP_VERSION;
    normalized.meta = normalized.meta || {};
    normalized.meta.appVersion = S.APP_VERSION;
    return normalized;
  }

  function releaseBackupBeforeOverwrite(raw) {
    const source = safeParse(raw);
    if (!source) return true;
    const sourceVersion = String(source.appVersion || source.meta && source.meta.appVersion || "");
    if (sourceVersion === S.APP_VERSION) return true;
    return createReleaseBackup(raw, sourceVersion);
  }

  function findLegacy(options = {}) {
    for (const key of S.LEGACY_STORES) {
      const parsed = safeParse(options.strict ? readRequiredRaw(key) : readRaw(key));
      if (parsed && (parsed.fields || parsed.varieties || parsed.fieldWorks || parsed.growthLogs || parsed.works)) {
        parsed.importedFrom = key;
        return { key, data: parsed };
      }
    }
    return null;
  }

  function loadData() {
    const currentRaw = readRequiredRaw(S.STORE_KEY);
    let persistedRaw = currentRaw;
    const current = safeParse(currentRaw);
    if (current) {
      const sourceVersion = String(current.appVersion || current.meta && current.meta.appVersion || "");
      const appUpdated = sourceVersion !== S.APP_VERSION;
      const releaseBackedUp = !appUpdated || createReleaseBackup(currentRaw, sourceVersion);
      if (!releaseBackedUp) return loadedData(S.normalize(current), persistedRaw);
      const normalized = stampAppVersion(current);
      const previousVersion = Number(current.schemaVersion || 0);
      if (previousVersion < S.SCHEMA_VERSION || appUpdated) {
        try {
          if (currentRaw) writeRaw(S.BACKUP_KEY, currentRaw);
          normalized.meta = normalized.meta || {};
          normalized.meta.lastBackupAt = U.now();
          if (appUpdated) {
            normalized.meta.lastReleaseBackupAt = U.now();
            normalized.meta.lastReleaseBackupSourceVersion = sourceVersion || "更新前バージョン不明";
          }
          normalized.meta.migratedFromSchemaVersion = previousVersion;
          normalized.meta.migratedAt = U.now();
          const raw = JSON.stringify(normalized);
          writeRaw(S.STORE_KEY, raw);
          persistedRaw = raw;
        } catch (error) {
          // Keep using the normalized in-memory copy if migration persistence fails.
        }
      }
      return loadedData(normalized, persistedRaw);
    }

    const backup = safeParse(readRequiredRaw(S.BACKUP_KEY));
    if (backup) return loadedData(S.normalize(backup), persistedRaw);

    const legacy = findLegacy({ strict: true });
    if (legacy) {
      const data = S.normalize({ ...legacy.data, importedFrom: legacy.key });
      try {
        const raw = JSON.stringify(data);
        writeRaw(S.STORE_KEY, raw);
        persistedRaw = raw;
      } catch (error) {
        window.__riceMemoryData = data;
      }
      return loadedData(data, persistedRaw);
    }

    const empty = S.emptyData();
    try {
      const raw = JSON.stringify(empty);
      writeRaw(S.STORE_KEY, raw);
      persistedRaw = raw;
    } catch (error) {
      window.__riceMemoryData = empty;
    }
    return loadedData(empty, persistedRaw);
  }

  function saveData(data) {
    const normalized = stampAppVersion(data);
    const currentRaw = readRequiredRaw(S.STORE_KEY);
    if (hasObservedRaw && currentRaw !== observedRaw) {
      throw new Error("別のタブや画面で保存データが更新されました。古い内容で上書きしないため保存を中断しました。入力内容を控え、再読み込みして最新データを確認してください。");
    }
    if (currentRaw && !releaseBackupBeforeOverwrite(currentRaw)) {
      throw new Error("更新前の自動保存に失敗しました。JSON保存を行ってから、もう一度お試しください。");
    }
    try {
      const previous = safeParse(currentRaw);
      // A corrupt primary must not replace the good backup used for recovery.
      if (previous && typeof previous === "object" && !Array.isArray(previous)) {
        writeRaw(S.BACKUP_KEY, currentRaw);
        normalized.meta = normalized.meta || {};
        normalized.meta.lastBackupAt = U.now();
      }
    } catch (error) {
      throw new Error("直前バックアップを保存できませんでした。元のデータを保持し、書き込みを中断しました。JSON保存後に保存領域を確認してください。");
    }
    try {
      const raw = JSON.stringify(normalized);
      writeRaw(S.STORE_KEY, raw);
      observedRaw = raw;
      hasObservedRaw = true;
      window.__riceMemoryData = normalized;
      return normalized;
    } catch (error) {
      window.__riceMemoryData = normalized;
      throw new Error("保存できませんでした。写真が多い場合はJSON保存後、写真つきログを整理してください。");
    }
  }

  // Keep the synchronous storage API fail-closed. UI callers preload the
  // immutable revisions before requesting a restore or a portable export.
  function serviceData(machines) {
    if (!(machines || []).some(m => m.serviceKey)) return {};
    if (!RiceOS.serviceBooks) throw Error("整備台帳を読み込めないため処理を中断しました。");
    return RiceOS.serviceBooks.exportData(machines);
  }

  function replaceData(data) {
    const normalized = S.normalize(data);
    serviceData(normalized.machines);
    return saveData(normalized);
  }

  function importJsonText(text) {
    const parsed = JSON.parse(text);
    return replaceData({ ...parsed, importedFrom: "json" });
  }

  const COLLECTION_IDS = {
    varieties: "varietyId",
    fieldGroups: "fieldGroupId",
    fields: "fieldId",
    fieldWorks: "workId",
    growthLogs: "logId",
    otherWorks: "otherWorkId",
    materials: "materialId",
    varietyResults: "resultId",
    schedules: "scheduleId",
    dryPeriods: "dryPeriodId",
    irrigations: "irrigationId",
    shipments: "shipmentId",
    millingRecords: "millingId",
    shipmentIssues: "issueId",
    harvestYearReviews: "reviewId",
    shipmentPrices: "priceId",
    machines: "machineId",
    tractorProfiles: "profileId",
    transplanterProfiles: "profileId",
    maintenanceRecords: "maintenanceId",
    confirmationCandidates: "candidateId"
  };

  function duplicateIds(rows, idKey) {
    if (!Array.isArray(rows)) return [];
    const seen = new Set();
    const duplicates = new Set();
    (rows || []).forEach((row) => {
      const id = String(row && row[idKey] || "");
      if (!id) return;
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
    });
    return Array.from(duplicates);
  }

  function countSummary(data) {
    const d = S.normalize(data || {});
    return Object.fromEntries(Object.keys(COLLECTION_IDS).map((key) => [key, (d[key] || []).length]));
  }

  function rawBrokenFieldIds(data) {
    const fields = Array.isArray(data.fields) ? data.fields : [];
    const fieldIds = new Set(fields.map((field) => String(field && (field.fieldId || field.id) || "")).filter(Boolean));
    const referenced = [];
    const add = (value) => {
      if (Array.isArray(value)) value.forEach(add);
      else if (value !== undefined && value !== null && String(value)) referenced.push(String(value));
    };
    [
      ...(Array.isArray(data.fieldWorks) ? data.fieldWorks.map((row) => row && (row.fieldIds || row.fieldId)) : []),
      ...(Array.isArray(data.millingRecords) ? data.millingRecords.map(row => row && row.fieldIds) : []),
      ...(Array.isArray(data.harvestYearReviews) ? data.harvestYearReviews.map(row => row && row.fieldIds) : []),
      ...(Array.isArray(data.growthLogs) ? data.growthLogs.map((row) => row && row.fieldId) : []),
      ...(Array.isArray(data.dryPeriods) ? data.dryPeriods.map((row) => row && row.fieldId) : []),
      ...(Array.isArray(data.irrigations) ? data.irrigations.map((row) => row && row.fieldId) : []),
      ...(Array.isArray(data.schedules) ? data.schedules.map((row) => row && (row.fieldIds || row.fieldId)) : []),
      ...(Array.isArray(data.confirmationCandidates) ? data.confirmationCandidates.map((row) => row && row.fieldId) : []),
      ...(Array.isArray(data.varietyResults) ? data.varietyResults.map((row) => row && row.fieldId) : [])
    ].forEach(add);
    return Array.from(new Set(referenced.filter((id) => !fieldIds.has(id))));
  }

  function inspectJsonText(text, currentData) {
    const errors = [];
    const warnings = [];
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      return { ok: false, errors: [`JSON形式を読み取れません: ${error.message}`], warnings, parsed: null, normalized: null };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, errors: ["ルートはJSONオブジェクトである必要があります。"], warnings, parsed, normalized: null };
    }
    Object.entries(COLLECTION_IDS).forEach(([key, idKey]) => {
      if (parsed[key] !== undefined && !Array.isArray(parsed[key])) errors.push(`${key} は配列ではありません。`);
      const duplicates = duplicateIds(parsed[key], idKey);
      if (duplicates.length) warnings.push(`${key} に重複IDが${duplicates.length}件あります。先頭の記録を優先します。`);
    });
    const rawBroken = rawBrokenFieldIds(parsed);
    if (rawBroken.length) warnings.push(`元JSONに参照先のない圃場IDが${rawBroken.length}件あります。復元前に内容を確認してください。`);
    const machineIds = new Set((Array.isArray(parsed.machines) ? parsed.machines : []).map((row) => String(row && (row.machineId || row.id) || "")).filter(Boolean));
    const brokenMachineIds = [
      ...(Array.isArray(parsed.fieldWorks) ? parsed.fieldWorks.map((row) => row && row.machineId) : []),
      ...(Array.isArray(parsed.tractorProfiles) ? parsed.tractorProfiles.map(row => row && row.machineId) : []),
      ...(Array.isArray(parsed.transplanterProfiles) ? parsed.transplanterProfiles.map(row => row && row.machineId) : []),
      ...(Array.isArray(parsed.maintenanceRecords) ? parsed.maintenanceRecords.map((row) => row && row.machineId) : [])
    ].map(String).filter((id) => id && !machineIds.has(id));
    if (brokenMachineIds.length) warnings.push(`元JSONに参照先のない機械IDが${new Set(brokenMachineIds).size}件あります。機械台帳で照合してください。`);
    let normalized = null;
    try {
      normalized = S.normalize({ ...parsed, importedFrom: "json" });
    } catch (error) {
      errors.push(`データ移行に失敗しました: ${error.message}`);
    }
    if (normalized) {
      const fieldIds = new Set(normalized.fields.map((field) => field.fieldId));
      const broken = [
        ...normalized.fieldWorks.flatMap((row) => (row.fieldIds || []).filter((id) => !fieldIds.has(id))),
        ...normalized.growthLogs.map((row) => row.fieldId).filter((id) => id && !fieldIds.has(id)),
        ...(normalized.dryPeriods || []).map((row) => row.fieldId).filter((id) => id && !fieldIds.has(id)),
        ...(normalized.irrigations || []).map((row) => row.fieldId).filter((id) => id && !fieldIds.has(id))
      ];
      if (broken.length) warnings.push(`参照先のない圃場IDが${new Set(broken).size}件あります。`);
    }
    if (normalized && RiceOS.serviceBooks && !errors.length) {
      try {
        const count = RiceOS.serviceBooks.inspect({parsed,normalized});
        if (count) warnings.push("整備台帳 " + count + "台分（写真・在庫を含む）");
      } catch (error) { errors.push(error.message); }
    }
    const incoming = normalized ? countSummary(normalized) : {};
    const current = countSummary(currentData || loadData());
    const diff = Object.fromEntries(Object.keys(COLLECTION_IDS).map((key) => [key, (incoming[key] || 0) - (current[key] || 0)]));
    return {
      ok: errors.length === 0 && Boolean(normalized),
      errors,
      warnings,
      parsed,
      normalized,
      schemaVersion: parsed.schemaVersion || 0,
      appVersion: parsed.appVersion || parsed.meta && parsed.meta.appVersion || "",
      exportedAt: parsed.exportedAt || "",
      incoming,
      current,
      diff
    };
  }

  function mergeData(currentData, incomingData) {
    const current = S.normalize(currentData || {});
    const incoming = S.normalize(incomingData || {});
    for (const data of [current, incoming]) {
      const profiles = data.meta && data.meta.seederProfiles;
      if (profiles === undefined) continue;
      const ids = new Set();
      if (!Array.isArray(profiles) || profiles.some(row => {
        if (!row || typeof row !== "object" || Array.isArray(row)
          || typeof row.profileId !== "string" || !row.profileId || ids.has(row.profileId)) return true;
        ids.add(row.profileId);
        return false;
      })) throw new Error("播種機設定の保存形式を確認してください。元のデータは変更していません。");
    }
    const merged = U.clone(current);
    const added = {};
    const skipped = {};
    Object.entries(COLLECTION_IDS).forEach(([key, idKey]) => {
      const existingIds = new Set((merged[key] || []).map((row) => String(row[idKey] || "")));
      const additions = (incoming[key] || []).filter((row) => !existingIds.has(String(row[idKey] || "")) && (key !== "harvestYearReviews" || !(merged[key] || []).some(existing => existing.season === row.season && existing.varietyId === row.varietyId)));
      merged[key] = [...(merged[key] || []), ...additions];
      added[key] = additions.length;
      skipped[key] = (incoming[key] || []).length - additions.length;
    });
    // Nested ledger IDs merge independently; existing versions win conflicts.
    const incomingMaterials = new Map((incoming.materials || []).map(material => [material.materialId, material]));
    merged.materials = (merged.materials || []).map(material => {
      const source = incomingMaterials.get(material.materialId);
      if (!source) return material;
      let result = material;
      [["purchases", "purchaseId"], ["stocktakes", "stocktakeId"], ["purchasePlans", "planId"]].forEach(([key, idKey]) => {
        if (!Array.isArray(source[key])) return;
        const existing = Array.isArray(material[key]) ? material[key] : [];
        const ids = new Set(existing.map(row => String(row && row[idKey] || "")));
        const additions = source[key].filter(row => {
          const id = String(row && row[idKey] || "");
          if (!id || ids.has(id)) return false;
          ids.add(id);
          return true;
        });
        if (additions.length) result = { ...result, [key]: [...existing, ...additions] };
      });
      if (Array.isArray(result.purchases) && Array.isArray(source.purchases)) {
        result = {...result, purchases:result.purchases.map(purchase => {
          const incomingPurchase = source.purchases.find(p => p.purchaseId === purchase.purchaseId);
          if (purchase.deliveryMode !== "manual" || incomingPurchase?.deliveryMode !== "manual") return purchase;
          let result = purchase;
          [["receipts", "receiptId"], ["cancellations", "cancellationId"]].forEach(([key, idKey]) => {
            const existing = purchase[key] || [], ids = new Set(existing.map(r => r[idKey]));
            const additions = (incomingPurchase[key] || []).filter(r => !ids.has(r[idKey]));
            if (additions.length) result = {...result, [key]:[...existing, ...additions]};
          });
          return result;
        })};
      }
      return result;
    });
    // Fields are de-duplicated by ID, but their annual reflections are nested.
    // Merge notes separately so a backup cannot silently lose a year's insight.
    const incomingFields = new Map((incoming.fields || []).map((field) => [field.fieldId, field]));
    merged.fields = (merged.fields || []).map((field) => {
      const source = incomingFields.get(field.fieldId);
      if (!source) return field;
      const existingIds = new Set((field.seasonNotes || []).map((note) => String(note.noteId || "")));
      const seasonNotes = [...(field.seasonNotes || []), ...(source.seasonNotes || []).filter((note) => !existingIds.has(String(note.noteId || "")))];
      return { ...field, seasonNotes };
    });
    // Derived outlook snapshots are not farm records, but keeping them when
    // JSON data is merged lets next season compare an old forecast with its
    // later actual result. Deduplicate without overwriting either history.
    const snapshotKey = (row) => String(row && row.snapshotId || [row && row.fieldId, row && row.season, row && row.asOf, row && row.headingDate, row && row.harvestDate].join("|"));
    const knownSnapshotKeys = new Set(((current.meta && current.meta.outlookSnapshots) || []).map(snapshotKey));
    const outlookSnapshots = [
      ...((current.meta && current.meta.outlookSnapshots) || []),
      ...((incoming.meta && incoming.meta.outlookSnapshots) || []).filter((row) => !knownSnapshotKeys.has(snapshotKey(row)))
    ];
    merged.meta = {
      ...(current.meta || {}),
      outlookSnapshots,
      lastImportAt: U.now(),
      lastImportMode: "merge",
      lastImportSourceVersion: incoming.appVersion || incoming.meta && incoming.meta.appVersion || ""
    };
    const closureTime = S.cropYearClosureTime;
    const closureEventKey = event => typeof event.eventId === "string" && event.eventId ? `id:${event.eventId}` : JSON.stringify([event.action, event.at, event.settlement && event.settlement.fingerprint || "", event.settlement && event.settlement.note || ""]);
    const closureRows = meta => Array.isArray(meta && meta.cropYearClosures) ? meta.cropYearClosures : [];
    const byYear = new Map();
    for (const row of [...closureRows(current.meta), ...closureRows(incoming.meta)]) {
      if (!row || !S.validCropYear(row.year)) continue;
      const year = Number(row.year);
      const previous = byYear.get(year);
      const existing = previous && previous.history || [];
      const occurrences = new Map();
      for (const event of existing) {
        const key = closureEventKey(event);
        occurrences.set(key, (occurrences.get(key) || 0) + 1);
      }
      const incomingOccurrences = new Map();
      const additions = (Array.isArray(row.history) ? row.history : []).filter(event => {
        if (!event || !["closed", "reopened"].includes(event.action) || !Number.isFinite(closureTime(event.at))) return false;
        const key = closureEventKey(event);
        const ordinal = (incomingOccurrences.get(key) || 0) + 1;
        incomingOccurrences.set(key, ordinal);
        return ordinal > (occurrences.get(key) || 0);
      });
      const history = [...existing, ...additions].sort((a, b) => closureTime(a.at) - closureTime(b.at));
      const record = { ...row, ...previous, year, history };
      if (history.length) {
        const last = history.at(-1);
        record.closedAt = history.filter(event => event.action === "closed").at(-1)?.at || "";
        record.reopenedAt = last.action === "reopened" ? last.at : "";
      } else {
        record.closedAt = Number.isFinite(closureTime(record.closedAt)) ? record.closedAt : "";
        record.reopenedAt = Number.isFinite(closureTime(record.reopenedAt)) ? record.reopenedAt : "";
      }
      byYear.set(year, record);
    }
    if (current.meta && Object.prototype.hasOwnProperty.call(current.meta, "cropYearClosures")
      || incoming.meta && Object.prototype.hasOwnProperty.call(incoming.meta, "cropYearClosures")) {
      merged.meta.cropYearClosures = U.clone([...byYear.values()]);
    }
    if (!S.validCropYear(current.meta && current.meta.activeCropYear) && S.validCropYear(incoming.meta && incoming.meta.activeCropYear)) {
      merged.meta.activeCropYear = Number(incoming.meta.activeCropYear);
    }
    Object.entries({ nextSeasonIdeas: "ideaId", herbicidePrograms: "programId", herbicideAssignments: "assignmentId", herbicideObservations: "observationId", seederProfiles: "profileId" }).forEach(([key, idKey]) => {
      const existing = Array.isArray(current.meta && current.meta[key]) ? current.meta[key] : [];
      const source = Array.isArray(incoming.meta && incoming.meta[key]) ? incoming.meta[key] : [];
      const ids = new Set(existing.map((row) => row[idKey]));
      const additions = source.filter((row) => row && row[idKey] && !ids.has(row[idKey]) && ids.add(row[idKey]));
      merged.meta[key] = U.clone([...existing, ...additions]);
      added[key] = additions.length;
      skipped[key] = source.length - additions.length;
    });
    const assignmentGroups = new Map();
    (merged.meta.herbicideAssignments || []).forEach((row) => {
      const key = JSON.stringify([row.fieldId, String(row.year)]);
      if (!assignmentGroups.has(key)) assignmentGroups.set(key, []);
      assignmentGroups.get(key).push(row);
    });
    assignmentGroups.forEach((rows) => {
      const sourceRows = [...rows, ...(incoming.meta.herbicideAssignments || [])];
      const supersededIds = new Set(sourceRows.filter((row) => row.supersededBy && rows.some((next) => next.assignmentId === row.supersededBy)).map((row) => row.assignmentId));
      const candidates = rows.filter((row) => row.active !== false && !supersededIds.has(row.assignmentId))
        .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.assignmentId).localeCompare(String(b.assignmentId)));
      const chosen = candidates.at(-1);
      rows.forEach((row) => {
        if (row.active !== false && (supersededIds.has(row.assignmentId) || (chosen && row !== chosen))) {
          row.active = false;
          row.mergeResolution = "統合時に履歴として保持";
        }
      });
    });
    return { data: S.normalize(merged), added, skipped };
  }

  function importLegacyNow() {
    const legacy = findLegacy();
    if (!legacy) return null;
    return replaceData({ ...legacy.data, importedFrom: legacy.key });
  }

  function restoreBackup() {
    const backup = safeParse(readRaw(S.BACKUP_KEY));
    if (!backup) return null;
    return replaceData({ ...backup, importedFrom: "backup" });
  }

  function backupData() {
    const backup = safeParse(readRaw(S.BACKUP_KEY));
    return backup ? S.normalize(backup) : null;
  }

  function releaseBackupInfo() {
    return releaseBackups().map((entry) => ({
      backupId: String(entry.backupId || ""),
      sourceVersion: String(entry.sourceVersion || "更新前バージョン不明"),
      capturedAt: String(entry.capturedAt || ""),
      bytes: Number(entry.bytes || byteSize(entry.raw || ""))
    }));
  }

  function backupBeforeAppUpdate() {
    try {
      const raw = localStorage.getItem(S.STORE_KEY);
      if (raw === null) return true;
      const current = safeParse(raw);
      if (!current) return false;
      const sourceVersion = String(current.appVersion || current.meta && current.meta.appVersion || S.APP_VERSION);
      return createReleaseBackup(raw, sourceVersion);
    } catch (error) {
      return false;
    }
  }

  const YEAR_CLOSURE_BACKUPS_KEY = `${S.STORE_KEY}:year_closure_backups`;

  function validYearBackupRaw(raw) {
    const parsed = safeParse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray(parsed.fields);
  }

  function readYearClosureBackups() {
    const raw = readRequiredRaw(YEAR_CLOSURE_BACKUPS_KEY);
    if (raw === null) return [];
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.some(row => !row || !row.backupId || !S.validCropYear(row.year)
      || typeof row.raw !== "string" || !validYearBackupRaw(row.raw))) throw new Error("年度締めバックアップを読み取れませんでした。既存のバックアップは変更していません。");
    return rows;
  }

  function createYearClosureBackup(year) {
    if (!S.validCropYear(year)) throw new Error("バックアップ対象年度を確認してください。");
    const raw = readRequiredRaw(S.STORE_KEY);
    if (!raw || !validYearBackupRaw(raw)) throw new Error("現在の保存データを確認できないため、年度締めを中断しました。");
    if (hasObservedRaw && raw !== observedRaw) throw new Error("別の画面でデータが更新されたため、年度締めを中断しました。再読み込みして確認してください。");
    const rows = readYearClosureBackups();
    let entry = rows.find(row => row.year === Number(year) && row.raw === raw);
    if (!entry) {
      entry = { backupId: U.id("year_closure_backup", String(year)), year: Number(year), capturedAt: U.now(), bytes: byteSize(raw), raw };
      const next = JSON.stringify([entry, ...rows]);
      try {
        writeRaw(YEAR_CLOSURE_BACKUPS_KEY, next);
        if (readRequiredRaw(YEAR_CLOSURE_BACKUPS_KEY) !== next) throw new Error("Backup read-back failed");
      } catch (error) { throw new Error("年度締め前の全データ保存に失敗しました。締めは行っていません。JSON保存と保存領域を確認してください。"); }
    }
    const { raw: payload, ...metadata } = entry;
    return metadata;
  }

  function yearClosureBackupInfo(year) {
    return readYearClosureBackups().filter(row => year === undefined || Number(year) === row.year)
      .map(({ raw, ...metadata }) => ({ ...metadata }));
  }

  function exportYearClosureBackup(backupId) {
    const row = readYearClosureBackups().find(item => item.backupId === backupId);
    if (!row) throw new Error("年度締め前のバックアップが見つかりません。");
    const snapshot = JSON.parse(row.raw);
    const service = serviceData(snapshot.machines);
    const payload = service.serviceBooks ? JSON.stringify({ ...snapshot, ...service }) : row.raw;
    U.download(`rice_karte_before_close_${row.year}_${String(row.capturedAt).replace(/[^0-9]/g, "")}.json`, payload, "application/json;charset=utf-8");
    return { backupId: row.backupId, year: row.year };
  }

  function yearClosureBackupData(backupId) {
    const row = readYearClosureBackups().find(item => item.backupId === backupId);
    if (!row) throw new Error("年度締め前のバックアップが見つかりません。");
    return JSON.parse(row.raw);
  }

  function exportJson(data) {
    const normalized = S.normalize(data);
    const exportId = U.id("export", U.today());
    const exportedAt = U.now();
    const payload = {
      ...normalized,
      ...serviceData(normalized.machines),
      schemaVersion: S.SCHEMA_VERSION,
      appVersion: S.APP_VERSION,
      exportedAt,
      exportId,
      meta: {
        ...(normalized.meta || {}),
        appVersion: S.APP_VERSION,
        lastExportId: exportId
      }
    };
    const filename = `rice_karte_${U.today()}.json`;
    U.download(filename, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    return payload;
  }

  function byteSize(text) {
    return new Blob([String(text || "")]).size;
  }

  function info(data) {
    const raw = readRaw(S.STORE_KEY) || JSON.stringify(data || {});
    const backupRaw = readRaw(S.BACKUP_KEY) || "";
    const d = S.normalize(data || loadData());
    const releases = releaseBackupInfo();
    return {
      storeKey: S.STORE_KEY,
      backupKey: S.BACKUP_KEY,
      bytes: byteSize(raw),
      backupBytes: byteSize(backupRaw),
      releaseBackupCount: releases.length,
      latestReleaseBackup: releases[0] || null,
      varieties: d.varieties.length,
      fields: d.fields.length,
      fieldWorks: d.fieldWorks.length,
      growthLogs: d.growthLogs.length,
      dryPeriods: (d.dryPeriods || []).length,
      irrigations: (d.irrigations || []).length,
      schedules: (d.schedules || []).length,
      otherWorks: d.otherWorks.length,
      machines: (d.machines || []).length,
      tractorProfiles: (d.tractorProfiles || []).length,
      transplanterProfiles: (d.transplanterProfiles || []).length,
      maintenanceRecords: (d.maintenanceRecords || []).length,
      materials: d.materials.length,
      varietyResults: d.varietyResults.length,
      millingRecords: (d.millingRecords || []).length,
      shipmentIssues: (d.shipmentIssues || []).length,
      harvestYearReviews: (d.harvestYearReviews || []).length,
      updatedAt: d.meta && d.meta.updatedAt || "",
      lastJsonExportAt: d.meta && d.meta.lastJsonExportAt || "",
      lastBackupAt: d.meta && d.meta.lastBackupAt || "",
      storagePersisted: d.meta && d.meta.storagePersisted
    };
  }

  async function storageStatus() {
    const result = { supported: Boolean(navigator.storage), persisted: false, usage: "", quota: "", percent: "" };
    if (!navigator.storage) return result;
    try {
      result.persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      if (navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        result.usage = Number(estimate.usage || 0);
        result.quota = Number(estimate.quota || 0);
        result.percent = result.quota ? Math.round(result.usage / result.quota * 1000) / 10 : "";
      }
    } catch (error) {
      result.error = error.message;
    }
    return result;
  }

  async function requestPersistentStorage() {
    const before = await storageStatus();
    if (!before.supported || !navigator.storage.persist) return before;
    try {
      await navigator.storage.persist();
    } catch (error) {
      before.error = error.message;
    }
    return storageStatus();
  }

  function csvCell(value) {
    const text = String(value ?? "");
    return `"${text.replaceAll('"', '""')}"`;
  }

  function exportCsv(data) {
    const d = S.normalize(data);
    const rows = [["種類", "日付", "年度", "圃場", "作業者", "名称", "時間", "資材", "数量", "葉数", "分げつ", "草丈", "葉色", "メモ"]];
    const fieldName = (id) => (d.fields.find((f) => f.fieldId === id) || {}).name || "";
    const periodText = (x) => {
      const planned = x.startDate && x.endDate ? U.daysBetween(x.startDate, x.endDate) : "";
      const actual = x.startDate && x.actualEndDate ? U.daysBetween(x.startDate, x.actualEndDate) : "";
      const diff = planned !== "" && actual !== "" ? actual - planned : "";
      return [
        `開始${x.startDate || ""}`,
        `完了予定${x.endDate || ""}`,
        x.actualEndDate ? `実完了${x.actualEndDate}` : "",
        planned !== "" ? `予定${planned}日` : "",
        actual !== "" ? `実績${actual}日` : "",
        diff !== "" ? `差分${diff > 0 ? "+" : ""}${diff}日` : ""
      ].filter(Boolean).join(" ");
    };
    d.fieldWorks.forEach((w) => rows.push([
      "圃場作業",
      w.date,
      w.season,
      (w.fieldIds || []).map(fieldName).filter(Boolean).join("・"),
      w.worker || "",
      w.workName,
      w.hours || "",
      w.material || "",
      w.amount || "",
      "",
      "",
      "",
      "",
      w.memo || ""
    ]));
    d.growthLogs.forEach((g) => rows.push([
      "生育ログ",
      g.date,
      g.season,
      fieldName(g.fieldId),
      "",
      "生育ログ",
      "",
      "",
      "",
      g.leafCount || "",
      g.tillerCount || "",
      g.plantHeightCm || "",
      g.leafColor || "",
      g.memo || ""
    ]));
    (d.dryPeriods || []).forEach((x) => rows.push([
      "中干し",
      x.date,
      x.season,
      fieldName(x.fieldId),
      "",
      "中干し",
      "",
      "",
      "",
      "",
      "",
      "",
      `${x.status || ""} ひび${x.crackCm || ""}cm 沈み${x.sinkCm || ""}cm ${periodText(x)}`,
      x.memo || ""
    ]));
    (d.irrigations || []).forEach((x) => rows.push([
      x.method || "間断灌水",
      x.date,
      x.season,
      fieldName(x.fieldId),
      "",
      x.method || "間断灌水",
      "",
      "",
      "",
      "",
      "",
      "",
      `${x.periodStatus || ""} ${x.status || ""} ${periodText(x)}`,
      x.memo || ""
    ]));
    (d.schedules || []).forEach((s) => rows.push([
      "予定",
      s.date,
      s.season,
      (s.fieldIds || []).map(fieldName).filter(Boolean).join("・"),
      "",
      s.title || s.scheduleType || "予定",
      "",
      "",
      "",
      "",
      "",
      "",
      s.status || "",
      s.memo || ""
    ]));
    (d.materials || []).forEach((m) => rows.push([
      "資材台帳",
      m.deliveryDate || "",
      m.season,
      "",
      "",
      `${m.category} ${m.name}`,
      "",
      m.name || "",
      `繰越${m.carryover || ""} 購入${m.ordered || ""} 使用${m.used || ""} 在庫${m.remaining || ""}`,
      "",
      "",
      "",
      "",
      m.nextYearMemo || ""
    ]));
    (d.varietyResults || []).forEach((r) => {
      const variety = (d.varieties.find((v) => v.varietyId === r.varietyId) || {}).name || "";
      rows.push([
        "品種結果",
        "",
        r.season,
        "",
        "",
        variety,
        "",
        "",
        `作付${r.areaA || ""} 収量${r.yield || ""} 10a収量${r.yieldPer10a || ""} 売渡${r.shippedQuantity || ""} 販売${r.salesAmount || ""}`,
        "",
        "",
        "",
        r.firstGradeRate || "",
        [r.quality || "", r.reflection || ""].filter(Boolean).join(" / ")
      ]);
    });
    U.download(`rice_karte_${U.today()}.csv`, rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  }

  RiceOS.storage = {
    loadData,
    saveData,
    replaceData,
    importJsonText,
    inspectJsonText,
    mergeData,
    importLegacyNow,
    restoreBackup,
    backupData,
    releaseBackupInfo,
    backupBeforeAppUpdate,
    createYearClosureBackup,
    yearClosureBackupInfo,
    exportYearClosureBackup,
    yearClosureBackupData,
    exportJson,
    exportCsv,
    findLegacy,
    info,
    storageStatus,
    requestPersistentStorage
  };
})();
