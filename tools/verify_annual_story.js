"use strict";

// Read-only markup/behavior fixtures: no browser storage or production records.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert/strict");
const source = fs.readFileSync(path.join(__dirname, "../assets/js/screens/annual.js"), "utf8");
const extract = (name, next) => source.slice(source.indexOf("  function " + name + "("), source.indexOf("  function " + next + "("));
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// Load the real candidate lists and art helpers without opening browser storage.
const app = {};
const sandbox = vm.createContext({ window: { RiceOS: app, __RICEOS_TEST__: true },
  document: { getElementById: id => id === "annualYear" ? { value: "2026" } : null } });
const loadCore = name => vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets/js/core", name + ".js"), "utf8"), sandbox);
loadCore("utils");
loadCore("schema");
const saved = app.schema.emptyData();
app.storage = { loadData: () => saved };
loadCore("state");
loadCore("agro");
const testSource = source.replace("RiceOS.annualTest = {",
  "RiceOS.annualTest = { recordArt, renderExpandableFlowCard, renderAnnualRecordDetail, timelineWorkEntry,");
vm.runInContext(testSource, sandbox);
const logArt = slug => `annual-story/log/${slug}.webp`;

let row = {};
let complete = false;
const context = vm.createContext({
  expandedFlowRecord: "", recordArt: app.annualTest.recordArt,
  RiceOS: app,
  U: { attr: escape, escapeHTML: escape, number: (v, d) => Number(v) || d,
    daysBetween: (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000 },
  state: { isHarvestThermalComplete: () => complete, isActualFieldWork: work => Boolean(work.date) && !/予定|確認候補/.test(work.workName || "") },
  annualRecordTarget: () => ({ row }),
  annualRecordDate: value => value, reviewYearValue: () => "2026",
  timelineDateParts: value => ({ day: value.split("-").slice(1).map(Number).join("/") })
});
vm.runInContext(extract("isTimelineDate", "timelineDateParts") + extract("isObservedHeading", "fieldYearTimeline"), context);
const field = { fieldId: "f1" };
const entry = { id: 'id"<', editKind: "fieldWork", label: "除草", tone: "work", category: "農作業", detail: "資材<", date: "2026-07-20" };
const render = (changes = {}, timeline = []) => {
  const snapshot = JSON.stringify(row);
  const result = context.renderExpandableFlowCard(field, { ...entry, ...changes }, timeline);
  assert.equal(JSON.stringify(row), snapshot, "Rendering must not change the source record");
  return result;
};
row = { material: "資材<", machine: "機械", worker: "", date: entry.date };
let html = render();
assert(html.includes("資材&lt;"));
assert(html.includes("補足あり"));
assert(html.includes('data-annual-record-open-id="id&quot;&lt;"'));
assert(html.includes('data-annual-flow-menu-id="id&quot;&lt;"'));
context.expandedFlowRecord = 'fieldWork:id"<';
assert(render().includes("annual-flow-note-mark"));
row = { material: "資材<", date: entry.date };
assert(!render().includes("data-annual-flow-summary"));
row.memo = "<script>memo</script>";
context.expandedFlowRecord = "";
assert(render().includes("メモあり"));
context.expandedFlowRecord = 'fieldWork:id"<';
assert(!render().includes("data-annual-flow-summary"));
assert(!render().includes("<script>"));
row = {};
assert(!render({ detail: "", label: "未知" }).includes("data-annual-flow-summary"));
assert(!context.observedGrowthFact({ panicleLengthMm: 0 }));
assert.equal(context.observedGrowthFact({ panicleLengthMm: 0.1 }).kind, "panicle");
for (const stage of app.agro.SEASON_STAGES) {
  row = { date: entry.date, observedStage: stage.key, stageConfirmed: false, memo: "観察のみ" };
  assert.equal(context.observedGrowthFact(row), null);
  html = render({ editKind: "growth", tone: "growth", category: "生育記録", label: "生育記録", detail: "" });
  assert.doesNotMatch(html, /annual-flow-milestone-badge|現地判断|出穂確認|幼穂確認|rice-stages\/review-|log\/(?:heading|panicle)\.webp/, stage.key);
  row.stageConfirmed = true;
  const fact = context.observedGrowthFact(row);
  assert.equal(fact.kind, "manual-stage");
  html = render({ editKind: "growth", tone: "growth", milestone: fact.kind, label: fact.label, detail: fact.detail });
  const image = ["", "seedling", "seedling", "tillering", "tillering", "booting", "heading", "ripening", "mature"][stage.image];
  assert(html.includes(`assets/images/rice-stages/review-${image}.png`), stage.key);
  assert.doesNotMatch(html, /log\/(?:heading|panicle)\.webp|出穂確認|幼穂確認/, stage.key);
}
row = { panicleLengthMm: 1, date: entry.date };
html = render({ editKind: "growth", milestone: "panicle", detail: "幼穂 1mm" });
assert(html.includes("幼穂長 1.0mm"));
assert(html.includes(`assets/images/${logArt("panicle")}`));
assert(/annual-year-flow-open[\s\S]*annual-flow-milestone-art[\s\S]*<\/button>\s*<button[^>]*annual-year-flow-menu/.test(html));
assert(/annual-flow-category"><em aria-label="生育記録・実測" class="annual-flow-category-label annual-flow-milestone-badge">生育記録<\/em><\/span>\s*<span class="annual-flow-copy"><span class="annual-year-flow-title"><b>/.test(html));
assert(/annual-flow-copy[\s\S]*annual-year-flow-title[\s\S]*annual-year-flow-detail/.test(html));
assert(!html.includes("annual-year-flow-stage-fact"));
row.memo = "観察メモ";
context.expandedFlowRecord = "";
html = render({ editKind: "growth", milestone: "panicle" });
assert(html.includes("annual-flow-note-mark"));
assert(html.includes("メモあり"));
row = { stageConfirmed: true, observedStage: "heading", date: entry.date };
html = render({ editKind: "growth", milestone: "manual-stage", label: "現場ステージ", detail: "現地判断: 出穂期" });
assert(html.includes("現地判断"));
assert(html.includes("assets/images/rice-stages/review-heading.png"));
assert(!html.includes("出穂確認"));
row = { headingObserved: true, date: entry.date };
const planting = { id: "plant", date: "2026-05-14", editKind: "fieldWork", label: "田植え" };
html = render({ editKind: "growth", milestone: "heading" }, [planting]);
assert(html.includes(`assets/images/${logArt("heading")}`));
assert(html.includes("現地観察"));
assert(html.replace(/<[^>]*>/g, "").includes("田植えから67日"));
assert(html.includes('<span class="annual-flow-day-count">67日</span>'));
row = { workName: "稲刈り", date: "2026-09-12", fieldIds: ["f1", "f2"],
  harvestSnapshots: [{ fieldId: "f2", harvestDate: "2026-09-12", thermal: { total: 999 } }] };
complete = true;
assert(render().includes("収穫時積算温度 未取得"));
row.harvestSnapshots.push({ fieldId: "f1", harvestDate: row.date, thermal: { total: 1030 } });
assert(render().includes("収穫時積算温度 1,030℃"));
complete = false;
assert(render().includes("保存済積算温度 1,030℃（旧記録）"));
assert(render().includes(`assets/images/${logArt("harvest")}`));
const before = JSON.stringify(row);
assert(render({ date: row.date }, [{ id: "heading", editKind: "growth", milestone: "heading", date: "2026-07-27" }]).replace(/<[^>]*>/g, "").includes("出穂から47日"));
assert(!render({ date: row.date }, [{ id: "heading", editKind: "growth", milestone: "heading", date: "2025-07-27" }]).includes("出穂から"));
assert.equal(JSON.stringify(row), before);
row.harvestSnapshots[1].harvestDate = "2026-09-11";
complete = true;
assert(render().includes("収穫時積算温度 未取得"));
assert.doesNotMatch(render({ editKind: "milling" }), /annual-story-harvest\.png|log\/harvest\.webp/);
row.cropYear = "2025";
assert(render().includes(logArt("harvest")), "A cross-year work still shows what was done");
assert.doesNotMatch(render(), /annual-flow-milestone-badge|annual-flow-thermal|出穂から/);
row = { workName: "防除", material: "粒剤", date: entry.date };
assert(render().includes(logArt("granules")), "Granules are broadcast, not sprayed");
assert(!render().includes(logArt("spraying")));
row = { workName: "稲刈り", date: "2026-09-12", fieldIds: ["f1", "f2"] };
const thermalDisplay = (thermal, extra = {}) => {
  row.harvestSnapshots = [{ fieldId: "f1", harvestDate: row.date, thermal, ...extra }];
  const before = JSON.stringify(row);
  const result = render();
  assert.equal(JSON.stringify(row), before);
  return result;
};
complete = true;
assert(thermalDisplay({ total: 1030, status: "complete" }).includes("収穫時積算温度 1,030℃"));
complete = false;
for (const status of ["partial", "missing", "一部欠測"]) {
  assert(thermalDisplay({ total: "1030", status }).includes("保存済積算温度 1,030℃（一部取得）"));
}
assert(thermalDisplay({ total: 1030, status: "legacy" }).includes("保存済積算温度 1,030℃（旧記録）"));
assert(thermalDisplay({ total: 1030, status: "未保存" }).includes("保存済積算温度 1,030℃（旧記録）"));
assert(thermalDisplay({ total: 1030, status: "当日速報" }).includes("保存済積算温度 1,030℃（当日速報）"));
assert(thermalDisplay({ total: 1030 }).includes("保存済積算温度 1,030℃（旧記録）"));
assert(thermalDisplay({ total: 1030, status: "unknown" }).includes("保存済積算温度 1,030℃（要確認）"));
assert(thermalDisplay({ total: 1030, status: "complete" }).includes("保存済積算温度 1,030℃（要確認）"));
for (const total of ["", null, undefined]) assert(thermalDisplay({ total }).includes("収穫時積算温度 未取得"));
for (const total of [" ", "invalid", "0x10", -1, Infinity, NaN, false, [], {}]) {
  assert(thermalDisplay({ total }).includes("収穫時積算温度 記録要確認"));
}
complete = true;
for (const total of [0, "0", "0.0"]) assert(thermalDisplay({ total }).includes("収穫時積算温度 0℃"));
assert(thermalDisplay(null).includes("収穫時積算温度 未取得"));
for (const malformed of ["bad", [], 12]) assert(thermalDisplay(malformed).includes("収穫時積算温度 記録要確認"));
assert(thermalDisplay({ total: 999 }, { fieldId: "f2" }).includes("収穫時積算温度 未取得"));
assert(!render().includes("999℃"));
assert(thermalDisplay({ total: 999 }, { harvestDate: "2026-09-11" }).includes("収穫時積算温度 未取得"));
row.harvestSnapshots = [
  { fieldId: "f1", harvestDate: row.date, thermal: { total: 1000 } },
  { fieldId: "f1", harvestDate: row.date, thermal: { total: 1100 } }
];
assert(render().includes("収穫時積算温度 記録要確認"));
assert(!render().includes("1,000℃"));
row.harvestSnapshots = {};
assert(render().includes("収穫時積算温度 記録要確認"));
delete row.harvestSnapshots;
assert(render().includes("収穫時積算温度 未取得"));
assert(source.includes('class="annual-year-flow annual-story"'));
const flow = extract("renderYearFlow", "harvestTotalsForFieldYear");
assert(flow.includes('renderRecordFocus(["重要な記録", "繰り返し作業", "すべて"])'));
assert(extract("renderAnnualFieldSwitcher", "renderFieldDetail").includes('class="annual-flow-field-context"'));
assert(!flow.includes("<select"));
assert(flow.includes('<h3>一年の流れ</h3>'));
assert(flow.includes('<small class="year">'));
assert(flow.includes('${timeLabel}<small>'));
assert(source.includes('selectedTab === "karte" ? " annual-story-surface" : ""'));
assert(flow.includes('class="annual-flow-actual-only"'));
row = { startDate: "2026-06-25", actualEndDate: "2026-07-11" };
html = render({ editKind: "dry", tone: "water", label: "中干し", category: "水管理",
  periodStartDate: row.startDate, periodEndDate: row.actualEndDate, days: 16, detail: "旧期間表示" });
assert(html.includes('6/25 → 7/11 <strong class="annual-flow-duration">16日間</strong>'));
assert(!html.includes("<br>"));
assert(!html.includes("旧期間表示"));
assert(!html.includes("data-annual-flow-summary"));
assert(!html.includes("annual-flow-milestone-badge"));

function checkLogArt() {
  const { FIELD_WORK_NAMES, OTHER_WORK_NAMES, IRRIGATION_TYPES } = app.schema;
  const { renderExpandableFlowCard, renderAnnualRecordDetail, timelineWorkEntry } = app.annualTest;
  const standard = {
    "畦塗り・畦管理": "bank", "耕起": "tillage", "基肥・元肥": "basal", "代かき": "puddling",
    "田植え": "planting", "補植": "replant", "除草剤": "herbicide", "草刈り": "mowing",
    "溝切り": "moist", "追肥": "fertilizer", "防除": "spraying", "稲刈り": "harvest", "その他": "notes"
  };
  const aliases = { "溝切": "moist", "溝きり": "moist", "ミゾキリ": "moist", "代掻き": "puddling", "元肥": "basal", "くろぬり": "bank", "秋起こし": "autumn" };
  const irrigation = { "間断灌水": "intermittent", "飽水管理": "saturated", "深水管理": "deep", "湿潤灌漑": "moist" };
  assert.deepEqual([...FIELD_WORK_NAMES].sort(), Object.keys(standard).sort(), "Cover every standard field work");
  assert.deepEqual([...IRRIGATION_TYPES].sort(), Object.keys(irrigation).sort(), "Cover every irrigation type");

  const date = entry.date;
  const fieldArt = { ...standard, ...aliases };
  const waterArt = { ...irrigation, "落水": "drainage", "稲刈り前の落水": "drainage" };
  saved.fields = [field];
  const fieldWorks = Object.keys(fieldArt).map((workName, i) => ({
    workId: "work-" + i, workName, date, fieldIds: [field.fieldId], targetScope: "field"
  }));
  saved.irrigations = Object.keys(waterArt).map((method, i) => ({
    irrigationId: "water-" + i, method, date, startDate: date, fieldId: field.fieldId
  }));
  // Off-field records exist in both the current field-work form and the other-work archive.
  saved.otherWorks = OTHER_WORK_NAMES.map((workName, i) => ({
    otherWorkId: "other-" + i, workName, date, relatedFieldIds: [], targetScope: "offField"
  }));
  const offField = saved.otherWorks.map(({ otherWorkId, workName }) => ({
    workId: "off-" + otherWorkId, workName, date, fieldIds: [], targetScope: "offField"
  }));
  const legacyDrain = { workId: "legacy-drain", workName: "稲刈り前の落水", date, fieldIds: [field.fieldId] };
  saved.fieldWorks = [...fieldWorks, ...offField, legacyDrain];
  const machines = ["歩行型溝切機", "乗用溝切り機", "田植え機装着型", "溝切り機"];
  const ditchWorks = machines.map((machine, i) => ({ workId: "ditch-" + i, machine, workName: "溝切り", fieldIds: [field.fieldId], date }));
  saved.fieldWorks.push(...ditchWorks);
  const snapshot = JSON.stringify(app.state.data());
  const imageFor = (markup, label) => {
    const images = [...markup.matchAll(/<img\b[^>]*\bsrc="assets\/images\/([^"]+)"/g)];
    assert.equal(images.length, 1, label + ": expected one illustration");
    return images[0][1];
  };
  for (const [i, work] of ditchWorks.entries()) {
    const expected = logArt(["ditch-walk", "ditch-ride", "ditch-mounted", "moist"][i]);
    assert.equal(imageFor(renderExpandableFlowCard(field, timelineWorkEntry(work)), work.machine), expected);
    assert.equal(imageFor(renderAnnualRecordDetail(field, { kind: "fieldWork", id: work.workId }), work.machine), expected);
  }
  for (const work of fieldWorks) {
    const card = renderExpandableFlowCard(field, timelineWorkEntry(work));
    assert.equal(imageFor(card, work.workName), logArt(fieldArt[work.workName]), work.workName);
  }
  const harvestMarks = /annual-flow-milestone-badge|annual-flow-thermal|収穫時積算温度|log\/harvest\.webp/;
  const drainEntry = timelineWorkEntry(legacyDrain);
  assert.notEqual(drainEntry.tone, "harvest");
  assert.doesNotMatch(renderExpandableFlowCard(field, drainEntry), harvestMarks, legacyDrain.workName);
  for (const { irrigationId: id, method } of saved.irrigations) {
    const card = renderExpandableFlowCard(field, { id, editKind: "irrigation", tone: "water", label: method, category: "水管理", date });
    assert.equal(imageFor(card, method), logArt(waterArt[method]), method);
    assert.doesNotMatch(card, harvestMarks, method);
  }
  const used = new Set([...Object.values(standard), ...Object.values(waterArt), "heading", "panicle"].map(logArt));
  const otherArt = new Map();
  for (const [i, work] of saved.otherWorks.entries()) {
    const name = work.workName;
    const art = imageFor(renderAnnualRecordDetail(null, { kind: "other", id: work.otherWorkId }), name);
    const current = renderAnnualRecordDetail(null, { kind: "fieldWork", id: offField[i].workId });
    assert.equal(imageFor(current, name), art, name + ": both record types must agree");
    assert.match(art, /^annual-story\/log\/[a-z0-9][a-z0-9_-]*\.webp$/, name);
    otherArt.set(name, art);
  }
  assert.equal(otherArt.get("その他"), logArt("notes"));
  assert.equal(otherArt.get("温湯消毒"), otherArt.get("温湯殺菌"), "Hot-water treatments share an illustration");
  for (const [name, art] of otherArt) {
    if (name === "その他" || name === "温湯消毒") continue;
    assert(!used.has(art), name + ": unexpected shared illustration " + art);
    used.add(art);
  }
  assert.equal(JSON.stringify(app.state.data()), snapshot, "Illustrations must not change saved data");
}
checkLogArt();

assert(source.includes("includePlanned: false"));
assert(source.includes("String(a.date).localeCompare(String(b.date))"));
const overview = extract("renderReviewOverview", "renderReviewCompare");
assert(overview.indexOf("renderYearFlow(field)") < overview.indexOf("annual-compare-compact-link"));
for (const selector of ["data-annual-record-open-kind", "data-annual-flow-menu-kind", "data-annual-flow-summary"]) assert(source.includes(selector));
console.log("Annual story PASS: actual/unknown/memo/empty/escaping/routes/panicle/manual/heading/multi-field harvest, field/alias/off-field/water art, unchanged records.");
