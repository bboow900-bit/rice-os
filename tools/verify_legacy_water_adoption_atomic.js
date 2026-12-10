"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const memory = new Map(); let fail = false, notifications = 0;
const context = vm.createContext({ console, alert() {}, CustomEvent: class { constructor(type) { this.type = type; } },
  dispatchEvent(event) { if (event.type === "riceos:datachange") notifications++; },
  document: { getElementById: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: k => memory.get(k) || null, setItem(k, v) { if (fail) throw Error("Injected failure"); memory.set(k, String(v)); }, removeItem: k => memory.delete(k) }
}); context.window = context;
for (const file of ["utils", "schema", "storage", "state"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets/js/core", `${file}.js`), "utf8"), context);
const { state: S, schema } = context.RiceOS;
const snapshot = () => JSON.stringify({ data: S.data(), stored: [...memory] });
function seed(kind) {
  assert(S.replace(schema.normalize({ fields: [{ fieldId: "a", name: "A" }, { fieldId: "b", name: "B" }], fieldWorks: [
    { workId: "legacy", date: "2026-07-01", workName: kind === "dry" ? "中干し開始" : "間断灌水開始", fieldIds: ["a", "b"], memo: "元のメモ", photoData: "preserved-photo", legacyWaterRecord: true }
  ] })));
  return S.legacyWaterReviewFor("a", { year: "2026" }).find(row => row.sourceWorkIds.includes("legacy"));
}
for (const kind of ["dry", "intermittent"]) {
  const legacy = seed(kind); assert(legacy);
  const before = snapshot(); notifications = 0;
  assert.equal(S.adoptLegacyWaterPeriod("a", legacy.legacyKey, { startDate: "2026-07-05", actualEndDate: "2026-07-01", memo: "無効" }), null);
  assert.equal(snapshot(), before, "invalid dates do not adopt, link or modify source records"); assert.equal(notifications, 0);
  fail = true;
  try { assert.equal(S.adoptLegacyWaterPeriod("a", legacy.legacyKey, { startDate: "2026-07-02", actualEndDate: "2026-07-10", memo: "追記" }), null); } finally { fail = false; }
  assert.equal(snapshot(), before, "failed commit leaves migration links and original records untouched");
  notifications = 0;
  const result = S.adoptLegacyWaterPeriod("a", legacy.legacyKey, { startDate: "2026-07-02", actualEndDate: "2026-07-10", memo: "追記", manualEnd: true });
  assert(result); assert.equal(notifications, 1, "adoption and reviewed values use one commit");
  const row = result.kind === "dry" ? S.data().dryPeriods.find(r => r.dryPeriodId === result.id) : S.data().irrigations.find(r => r.irrigationId === result.id);
  assert.equal(row.startDate, "2026-07-02"); assert.equal(row.actualEndDate, "2026-07-10");
  assert.match(row.memo, /元のメモ/); assert.match(row.memo, /追記/); assert.equal(row.photoData, "preserved-photo");
  const work = S.data().fieldWorks.find(w => w.workId === "legacy");
  assert.equal(work.memo, "元のメモ"); assert.deepEqual(Array.from(work.fieldIds), ["a", "b"]);
  assert(S.isMigratedWaterWork(work, "a")); assert(!S.isMigratedWaterWork(work, "b"));
  assert.equal(S.adoptLegacyWaterPeriod("a", legacy.legacyKey, { startDate: "2026-07-02" }), null);
}
for (const scenario of ["dry-end", "intermittent-end", "intermittent-phase"]) {
  const dry = scenario.startsWith("dry"), legacy = seed(dry ? "dry" : "intermittent");
  const saveOne = dry ? S.saveDryPeriod : S.saveIrrigation, saveBatch = dry ? S.saveDryPeriodsBatch : S.saveIrrigationsBatch;
  const key = dry ? "dryPeriodId" : "irrigationId", collection = () => dry ? S.data().dryPeriods : S.data().irrigations;
  assert(saveOne({ [key]: "direct-b", fieldId: "b", date: "2026-07-01", startDate: "2026-07-01", method: "間断灌水", memo: "direct original" }));
  const before = snapshot(), prepared = S.previewLegacyWaterPeriod("a", legacy.legacyKey);
  assert(prepared); assert.equal(snapshot(), before, "preparing a legacy action is readonly");
  const action = record => scenario.endsWith("phase") ? { ...record, waterMovements: [{ movementId: "new-flood", phase: "flood", startDate: "2026-07-02", endDate: "" }], status: "入水中" }
    : { ...record, actualEndDate: "2026-07-10", status: "完了", periodStatus: "完了" };
  const a = action(prepared.record), b = action(collection().find(row => row[key] === "direct-b"));
  assert.equal(saveBatch([a, { ...b, startDate: "2026-07-30", actualEndDate: "2026-07-01" }]), null);
  assert.equal(snapshot(), before, "one invalid changed field leaves the entire legacy/direct group untouched");
  assert.equal(saveBatch([{ ...a, legacyWaterKey: "missing-legacy" }, b]), null); assert.equal(snapshot(), before);
  fail = true;
  try { assert.equal(saveBatch([a, b]), null); } finally { fail = false; }
  assert.equal(snapshot(), before, "batch commit failure includes no legacy links or partial adoption");
  notifications = 0; assert(saveBatch([a, b])); assert.equal(notifications, 1);
  const adopted = collection().find(row => row[key] === prepared.id); assert(adopted);
  assert.match(adopted.memo, /元のメモ/); assert.equal(adopted.photoData, "preserved-photo");
  assert.equal(adopted.legacyWaterKey, undefined, "transient command metadata is not persisted");
  const source = S.data().fieldWorks.find(row => row.workId === "legacy"); assert(S.isMigratedWaterWork(source, "a")); assert(!S.isMigratedWaterWork(source, "b"));
  assert.equal(collection().find(row => row[key] === "direct-b").memo, "direct original");
  if (scenario.endsWith("phase")) assert.equal(adopted.waterMovements[0].phase, "flood"); else assert.equal(adopted.actualEndDate, "2026-07-10");
}
{
  assert(S.replace(schema.normalize({ fields: [{ fieldId: "a", name: "A" }], fieldWorks: [
    { workId: "start", date: "2026-07-01", workName: "間断灌水開始", fieldIds: ["a"], memo: "元の開始メモ", photoData: "legacy-photo" },
    { workId: "end", date: "2026-07-10", workName: "間断灌水終了", fieldIds: ["a"], memo: "元の終了メモ" }
  ] })));
  assert(S.saveIrrigation({ irrigationId: "matched", fieldId: "a", method: "間断灌水", date: "2026-07-01", startDate: "2026-07-01", actualEndDate: "2026-07-10", memo: "既存のメモ", photoData: "existing-photo" }));
  const legacy = S.legacyWaterReviewFor("a", { year: "2026" }).find(row => row.kind === "intermittent"); assert(legacy);
  const before = snapshot(); fail = true;
  try { assert.equal(S.importLegacyWaterPeriod("a", legacy.legacyKey, "matched"), ""); } finally { fail = false; }
  assert.equal(snapshot(), before); notifications = 0;
  assert.equal(S.importLegacyWaterPeriod("a", legacy.legacyKey, "matched"), "matched");
  assert.equal(notifications, 1); assert.equal(S.data().irrigations.length, 1);
  const merged = S.data().irrigations[0]; assert.match(merged.memo, /既存のメモ/); assert.match(merged.memo, /元の開始メモ/); assert.match(merged.memo, /元の終了メモ/); assert.equal(merged.photoData, "existing-photo");
}
console.log("PASS atomic legacy water: reviewed adoption, mixed end/phase batches, existing-record merge, invalid/failure no-op, retry, carryover and isolation");
