"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const memory = new Map();
const c = vm.createContext({
  console, alert() {}, dispatchEvent() {}, CustomEvent: class {}, navigator: {},
  document: { getElementById: () => null, querySelectorAll: () => [] },
  localStorage: {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key)
  }
});
c.window = c;
for (const name of ["utils", "schema", "work-meter", "storage", "state"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets/js/core", name + ".js"), "utf8"), c);
}
const { state, schema, utils, workMeter } = c.RiceOS;
const date = "2026-05-10";
utils.today = () => date;
assert(state.replace(schema.normalize({ fields: [{ fieldId: "a" }, { fieldId: "b" }] })));
const machineId = state.saveMachine({ name: "A", category: "トラクター", meterHours: "100" });
const second = state.saveMachine({ name: "B", category: "トラクター" });
assert(machineId && second);
const job = { workId: "one", fieldIds: ["a", "b"], workName: "耕起", date, machineId, hours: "1時間30分" };
const check = (hours, minutes) => {
  const machine = state.machine(machineId);
  const before = JSON.stringify(state.data());
  const result = workMeter.estimate(machine, state.data().fieldWorks, machine.meterReading);
  assert.equal(result.hours, hours);
  assert.equal(result.minutes, minutes);
  assert.equal(JSON.stringify(state.data()), before);
};
assert(state.saveFieldWork(job));
check(101.5, 90);
assert(state.saveFieldWork({ ...job, hours: "45分" }));
check(100.75, 45);
assert(state.saveFieldWork({ ...job, hours: "" }));
check(100, 0);
assert(state.saveFieldWork({ ...job, machineId: second }));
check(100, 0);
assert.equal(workMeter.estimate(state.machine(second), state.data().fieldWorks, null).hours, null);
assert(state.saveFieldWork(job));
assert(state.saveMachine({ machineId, meterHours: "103.5" }));
check(103.5, 0);
assert(state.saveFieldWork({ ...job, hours: "3時間" }));
assert(state.saveFieldWork({ ...job, workId: "old", date: "2026-05-09" }));
check(103.5, 0);
const profile = state.saveTractorProfile({ machineId, name: "耕起設定", workType: "autumnTillage", settings: { engineRpm: 1750 } });
assert(profile);
assert(state.saveFieldWork({ ...job, workId: "two", tractorProfileId: profile.profileId,
  tractorSettingsSnapshot: state.buildTractorSettingsSnapshot(profile.profileId) }));
check(105, 90);
assert(state.replace(JSON.parse(JSON.stringify(state.data()))));
check(105, 90);
assert(state.deleteFieldWork("two"));
check(103.5, 0);
const meter = state.machine(machineId);
const base = workMeter.reading(0, date, [], machineId);
const future = { ...job, date:"2026-05-11" };
assert.equal(workMeter.estimate(meter,[future],base).minutes,0);
utils.today = () => future.date;
assert.equal(workMeter.estimate(meter,[future],base).minutes,90);
utils.today = () => date;
for (const [hours, expected] of [["1.5",90],["30",30],["０：４５",45],["1h15m",75],["2人で3時間",0],["-30分",0],["",0]]) {
  const row = { ...job, hours };
  assert.equal(workMeter.estimate(meter, [row, row], base).minutes, expected);
}
for (const value of ["", null, -1, "不明"]) assert.equal(workMeter.reading(value, date, [], machineId), null);
assert.equal(workMeter.reading(5, "2026-02-31", [], machineId), null);
console.log("PASS tractor meter: shared work, edits, transfer, manual correction, profile, JSON, deletion, invalid values");
