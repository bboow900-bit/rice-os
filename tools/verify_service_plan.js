"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../assets/js/core/service-plan.js"), "utf8"), { window });
const { models: { GM64: { items, daily } }, evaluate, simulate } = window.RiceOS.servicePlan;
const item = id => items.find(i => i.id === id);
const oil = item("engine-oil"), starter = item("starter"), battery = item("battery");
const clean = item("air-clean"), replace = item("air-replace");
assert.equal(items.length, 44);
assert.equal(daily.length, 19);
assert.equal(new Set([...items, ...daily].map(i => i.id)).size, 63);
assert.equal(items.filter(i => i.kind === "給脂").length, 7);
assert.equal(items.filter(i => i.option === "cab").length, 5);
assert.equal(items.filter(i => i.option === "assist").length, 2);
assert.equal(items.filter(i => i.option === "monroe").length, 0);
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
console.log("PASS GM64: 44 periodic, 19 daily, independent hour/date/count limits, history ordering and simulation");

const { models, identify } = window.RiceOS.servicePlan;
assert.equal(identify({category:"田植機",model:"ｎｓｕ-６５"}),"NSU65");
assert.equal(identify({category:"コンバイン",name:"クボタ SR75"}),"SR75");
assert.equal(identify({category:"コンバイン",model:"SR75",name:"GM64と併用"}),"SR75");
assert.equal(identify({category:"コンバイン",model:"SR750",name:"旧 SR75"}),undefined);
assert.equal(identify({category:"田植機",model:"SR75"}),undefined);
assert.equal(identify({category:"田植機",model:"NSU650"}),undefined);
assert.equal(models.SR75.items.find(i=>i.id==="sr75-fan-one").hours,100);
const blade= models.SR75.items.filter(i=>i.id==="sr75-cutter" || i.id==="sr75-cutter-change");
const bladeLog=blade.map(i=>event(i,345,"2026-03-01"));
assert.deepEqual(Array.from(evaluate(blade,bladeLog,445,"2026-04-01"),r=>r.remaining),[0,100]);
bladeLog.push(event(blade[0],460,"2026-04-02"));
assert.deepEqual(Array.from(evaluate(blade,bladeLog,545,"2026-05-01"),r=>r.remaining),[15,0]);
for(const id of ["nsu65-gear","nsu65-rear"]) {
  const task=models.NSU65.items.find(i=>i.id===id);
  const log=[event(task,500,"2023-04-01")];
  assert.equal(evaluate([task],log,599,"2026-04-01")[0].status,"due");
  assert.equal(evaluate([task],log,600,"2024-04-01")[0].status,"due");
  assert.equal(evaluate([task],log,550,"2026-03-02")[0].status,"watch");
}
const fleetIds=Object.values(models).flatMap(m=>[...m.items,...m.daily].map(i=>i.id));
assert.equal(fleetIds.length,new Set(fleetIds).size);
assert.ok(!items.some(i=>i.id==="lift-rods"));
assert.equal(items.find(i=>i.id==="monroe-hose").option,undefined);
for(const code of ["SR75","NSU65"]) {
  const tasks=models[code].items;
  assert.ok(tasks.every(i=>i.configurable));
  const sr=code==="SR75";
  assert.equal(tasks.filter(t=>t.hours || t.months).length,sr?26:13);
  assert.equal(tasks[0].hours,sr?100:200);
  assert.equal(tasks[0].qty,sr?9.7:1.4);
  const condition=tasks.find(i=>i.id===(sr?"sr75-storage":"nsu65-claw-change"));
  assert.ok(!condition.hours && !condition.months);
  assert.equal(evaluate([condition],[{itemId:condition.id,date:"2026-03-01",meterHours:345}],500,"2026-08-01")[0].reason,"周期未設定");
  const records=[{itemId:tasks[0].id,date:"2026-03-01",meterHours:345}];
  const rows=evaluate(tasks,records,500,"2026-08-01");
  assert.equal(rows[0].nextHours,sr?445:545);
  assert.equal(rows[1].reason,"履歴不明");
  const forecast=simulate(tasks,records,500,"2026-08-01",800,"2027-08-01");
  assert.ok(forecast.some(i=>i.times>0));
  assert.ok(forecast.filter(i=>!i.last).every(i=>i.unknown && !i.times));
  const custom={...tasks[0],hours:90,months:6};
  assert.equal(evaluate([custom],records,435,"2026-04-01")[0].status,"due");
  assert.equal(evaluate([custom],records,350,"2026-09-01")[0].status,"due");
}
console.log("PASS SR75 and NSU65: model identification, separate IDs, unset and user-defined schedules");

// Check backup matching before any IndexedDB write takes place.
window.addEventListener=()=>{};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../assets/js/core/service-books.js"),"utf8"),
  {window,document:{addEventListener(){}}});
function checkBackup(category,model,bookModel) {
  const machine={machineId:"fixture",serviceKey:"book",category,model};
  const book={machineId:"fixture",model:bookModel,version:1,records:[],stock:[],corrections:[],readings:[],
    daily:{},photos:{},rules:{},equipment:{}};
  const normalized={machines:[machine]};
  return window.RiceOS.serviceBooks.inspect({parsed:{...normalized,serviceBooks:[book]},normalized});
}
for(const [key,spec] of Object.entries(models)) {
  assert.equal(checkBackup(spec.category,key,key),1);
  for(const other of Object.keys(models).filter(k=>k!==key)) {
    assert.throws(()=>checkBackup(spec.category,"",other),/型式と整備台帳/);
  }
}
console.log("PASS backup model mismatch protection");
