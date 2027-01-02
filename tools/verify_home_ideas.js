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
process.env.TZ = "Asia/Tokyo";
for (const name of ["utils", "schema", "storage", "state"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets/js/core", name + ".js"), "utf8"), c);
}
const { state, schema, utils } = c.RiceOS;
const beforeMidnight = "2026-12-31T14:59:59.000Z";
const afterMidnight = "2026-12-31T15:00:00.000Z";
const idea = (ideaId, extra = {}) => ({ ideaId, text: ideaId, createdAt: beforeMidnight, ...extra });
const nextSeasonIdeas = [
  idea("original", { createdAt: "2025-06-02" }),
  idea("older", { createdAt: "2025-06-02" }),
  idea("edited", { updatedAt: afterMidnight }),
  idea("new", { createdAt: afterMidnight }),
  idea("done", { done: true }),
  idea("unknown", { createdAt: "" }),
  idea("future", { targetSeason: 2028, sourceSeason: 2026 }),
  idea("target", { targetSeason: 2027, createdAt: afterMidnight }),
  idea("source", { sourceSeason: 2026, createdAt: afterMidnight }),
  idea("copy", { createdAt: afterMidnight, carryoverSource: { key: "test", sourceId: "original", targetYear: 2027, kind: "idea" } })
];
utils.today = () => "2026-12-31";
assert(state.replace(schema.normalize({ meta: { nextSeasonIdeas } })));
function check(...expected) {
  const before = JSON.stringify(state.data());
  assert.deepEqual(Array.from(state.homeCarryoverIdeas(), row => row.ideaId).sort(), expected.sort());
  assert.equal(JSON.stringify(state.data()), before);
  assert.equal(state.nextSeasonIdeas().length, nextSeasonIdeas.length);
}
check("older", "original");
utils.today = () => "2027-01-01";
check("older", "edited", "target", "source", "copy");
assert(state.toggleNextSeasonIdea("copy", true));
check("older", "edited", "target", "source");
assert(state.toggleNextSeasonIdea("copy", false));
assert(state.toggleNextSeasonIdea("edited", true));
assert.equal(state.nextSeasonIdeas().find(row => row.ideaId === "edited").done, true);
assert(state.replace(JSON.parse(JSON.stringify(state.data()))));
check("older", "target", "source", "copy");
assert(state.toggleNextSeasonIdea("edited", false));
check("older", "edited", "target", "source", "copy");
utils.today = () => "2028-01-01";
check("older", "edited", "target", "source", "copy", "new", "future");
console.log("PASS home carryover: local New Year, target year, prior years, completion, JSON, undo");
