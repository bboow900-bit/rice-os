"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../assets/js/core/service-plan.js"), "utf8"), { window });
const { models: { GM64: { items, daily } }, evaluate, simulate } = window.RiceOS.servicePlan;
const item = id => items.find(i => i.id === id);
const oil = item("engine-oil"), starter = item("starter"), battery = item("battery");
const clean = item("air-clean"), replace = item("air-replace");
assert.equal(items.length, 45);
assert.equal(daily.length, 16);
assert.equal(new Set([...items, ...daily].map(i => i.id)).size, 61);
assert.equal(items.filter(i => i.kind === "給脂").length, 8);
assert.equal(items.filter(i => i.option === "cab").length, 5);
assert.equal(items.filter(i => i.option === "assist").length, 2);
assert.equal(items.filter(i => i.option === "monroe").length, 1);
assert.equal(daily.filter(i => i.option === "cab").length, 1);
assert.equal(item("coolant").qty, undefined);
assert.equal(item("hydraulic-filter").qty, 2);
assert.equal(oil.qty, 10.5);
assert.equal(oil.unit, "L");

const today = "2026-04-15";
const event = (i, meterHours, date = today, time = "08:00") => ({ itemId: i.id, date, time, meterHours });
const one = (i, rows, hours, date = today) => evaluate([i], rows, hours, date)[0];
const prior = [event(oil, "1850")];
for (const [hours, status] of [[2019.9,"ok"],[2020,"watch"],[2040,"soon"],[2050,"due"],[2054,"due"]]) {
  const row = one(oil, prior, hours);
  assert.equal(row.nextHours, 2050);
  assert.equal(row.status, status);
  assert.equal(row.remaining, Number((2050 - hours).toFixed(1)));
  assert.match(row.reason, /h/);
}
assert.equal(one(oil, [], 2100).nextHours, null);
assert.equal(one(oil, [event(oil, "0")], 0).nextHours, 200);
for (const value of [null, undefined, "", " ", -1, Infinity, "bad"]) {
  assert.equal(one(oil, [event(oil, value)], 0).nextHours, null);
  assert.equal(one(oil, prior, value).remaining, null);
}
assert.equal(one(oil, prior, 1800).status, "unknown");
assert.equal(one({ ...oil, hours: 5, soon: 1, watch: 3 }, prior, 1852).status, "watch");
assert.equal(one({ ...oil, hours: 5, soon: 10, watch: 2 }, prior, 1852).status, "ok");
const mixed = Object.freeze([
  ...prior, event(oil, 1810, "2026-04-12"), event(oil, 1840, today, "07:30"),
  { ...event(oil, 1880, today, "11:30"), temporary: true },
  { ...event(oil, 1900, today, "12:00"), voided: true }, event(oil, 1910, "2026-04-16"),
  event(starter, 1920), { name: oil.name, date: today, meterHours: 1999 }
]);
assert.equal(one(oil, mixed, 2000).nextHours, 2050);
assert.equal(one(oil, [event(starter, 1920)], 2000).last, null);
assert.equal(one(oil, [event(oil, 500)], 500).nextHours, 700);

const annual = item("ac-hose");
const leap = [event(annual, null, "2024-02-29")];
assert.equal(one(annual, leap, null, "2025-01-28").nextDate, "2025-02-28");
assert.equal(one(annual, leap, null, "2025-01-28").status, "ok");
assert.equal(one(annual, leap, null, "2025-01-29").status, "watch");
assert.equal(one({ ...annual, daysNotice: 20 }, leap, null, "2025-01-29").status, "ok");
assert.equal(one(annual, leap, null, "2025-02-28").status, "due");
assert.equal(one({ ...annual, months: 1 }, [event(annual, null, "2024-01-31")], null).nextDate, "2024-02-29");
assert.equal(one(annual, [event(annual, null, "2025-02-29")], null).status, "unknown");
assert.equal(one(battery, [event(battery, 100, "2025-04-15")], 110).status, "due");
assert.equal(one(battery, [event(battery, 100)], 200).status, "due");
const partial = one(battery, [event(battery, null, "2025-04-15")], 110);
assert.ok(partial.partial && partial.status === "due");
assert.equal(one(battery, [event(battery, null)], 110).status, "unknown");
assert.equal(one(battery, [event(battery, 100, "")], 190).status, "soon");

const cleanings = Array.from({ length: 6 }, (_, n) => event(clean, n * 100, today, "09:0" + n));
assert.equal(one(replace, [], 500).countDone, null);
assert.equal(one(replace, cleanings.slice(0, 5), 500).status, "unknown");
assert.equal(one(replace, cleanings, 500).status, "due");
const exchanged = [event(replace, 0), ...cleanings];
assert.equal(one(replace, exchanged.slice(0, 6), 500).countDone, 5);
assert.equal(one(replace, exchanged.slice(0, 6), 500).status, "ok");
assert.equal(one(replace, exchanged, 500).status, "due");
assert.equal(one(replace, [...exchanged, event(replace, 500, today, "10:00")], 500).countDone, 0);
assert.equal(one(replace, [...exchanged, event(replace, 350, today, "09:03:30")], 500).countDone, 2);
assert.equal(one(replace, [...exchanged.slice(0, 6), { ...cleanings[5], temporary: true }], 500).countDone, 5);

const fixture = [...prior, event(starter, 1850)];
const before = JSON.stringify({ items, fixture });
const [oilPlan, inspection, missing] = simulate([oil, starter, battery], fixture, 1850, today, 2050);
assert.equal(oilPlan.times * oilPlan.qty, 10.5);
assert.equal(inspection.times, 4);
assert.ok(missing.unknown && missing.times === 0);
const [late] = simulate([oil], prior, 2450, today, 2650);
assert.equal(late.dueTimes, 1);
assert.equal(late.futureTimes, 1);
assert.equal(late.times, 2);
assert.equal(simulate([annual], leap, null, today, null, "2027-04-15")[0].times, 2);
const [both] = simulate([battery], [event(battery, 10)], 10, today, 110, "2027-04-15");
assert.ok(both.overlap && both.times === 1);
assert.equal(simulate([clean, replace], exchanged.slice(0, 6), 400, today, 500, "2026-06-15")[1].times, 1);
assert.equal(JSON.stringify({ items, fixture }), before);
console.log("PASS GM64: 45 periodic, 16 daily, independent hour/date/count limits, history ordering and simulation");
