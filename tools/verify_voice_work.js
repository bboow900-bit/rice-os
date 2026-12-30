"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const vm = require("node:vm");

const c = vm.createContext({});
c.window = c;
for (const name of ["utils","schema","voice-work"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../assets/js/core",name+".js"),"utf8"),c);
}
const fields = ["1番","2番","11番","開パ 上","亀石","亀石 左上","梨畑"].map((name,i) => ({id:"f"+i,name}));
const machines = [
  {id:"tractor",name:"大きいトラクター",model:"GM64"},
  {id:"combine",name:"コンバイン",model:"SR75"},
  {id:"planter",name:"田植機",model:"NSU65"}
];
const options = {today:"2026-01-01",fields,machines,works:c.RiceOS.schema.FIELD_WORK_NAMES};
const before = JSON.stringify(options);
const parse = (text,overrides={}) => JSON.parse(JSON.stringify(c.RiceOS.voiceWork.parse(text,{...options,...overrides})));

assert.deepEqual(parse("今日、朝8時から11時まで、1番と2番の田んぼをGM64で代かきした"), {
  date:"2026-01-01",fieldIds:["f0","f1"],machineId:"tractor",work:"代かき",start:"08:00",end:"11:00",minutes:180,warnings:[]
});
assert.deepEqual(parse("昨日、亀石 左上と開パ上の田んぼをＮＳＵ－６５で午後一時半から三時十五分まで田植え"),{
  date:"2025-12-31",fieldIds:["f5","f3"],machineId:"planter",work:"田植え",start:"13:30",end:"15:15",minutes:105,warnings:[]
});
assert.deepEqual(parse("五月十二日　十一番と一番、一番でSR 75を使い稲刈りを二時間半"),{
  date:"2026-05-12",fieldIds:["f2","f0"],machineId:"combine",work:"稲刈り",start:"",end:"",minutes:150,warnings:[]
});
assert.equal(parse("一昨日に梨畑を耕した").date,"2025-12-30");
assert.equal(parse("2024年2月29日に田起こし").date,"2024-02-29");
assert.equal(parse("二月三十一日の代掻き").date,"");
assert.equal(parse("昨日と今日").date,"");
assert.equal(parse("一時間四十分").minutes,100);
assert.equal(parse("田植機で30分").work,"");
assert.equal(parse("8:05～12:35").minutes,270);
assert.equal(parse("午前11時から午後2時まで").minutes,180);
assert.equal(parse("朝7時から3時間").end,"10:00");
for (const text of ["午後3時から午後1時まで","25時から26時まで","8時から11時まで休憩15分","朝8時から10時まで3時間","5時半から","1時間と2時間"]) {
  const p = parse(text);
  assert.equal(p.minutes,null,text);
  assert.ok(p.warnings.length,text);
}
assert.deepEqual(parse("11時に111番で田植え").fieldIds,[]);
assert.equal(parse("GM640でしろかき").machineId,"");
assert.equal(parse("GM64とSR75").machineId,"");
assert.equal(parse("GM64",{machines:[...machines,{id:"tractor2",name:"小型",model:"GM64"}]}).machineId,"");
assert.equal(parse("代かきと田植え").work,"");
assert.deepEqual(parse("1番",{fields:[...fields,{id:"other",name:"１番"}]}).fieldIds,[]);
const numbered = [{id:"east",name:"1番田"},{id:"west",name:"2番田んぼ"}];
assert.deepEqual(parse("1番と2番の田んぼ",{fields:numbered}).fieldIds,["east","west"]);
assert.deepEqual(parse("1番",{fields:[...fields,...numbered]}).fieldIds,[]);
assert.deepEqual(parse("1番田を代かき",{fields:[...fields,...numbered]}).fieldIds,["east"]);
assert.ok(parse("1番と4番の田んぼ").warnings.length);
assert.equal(parse("代かき",{defaultDate:"2025-05-12"}).date,"2025-05-12");
assert.equal(parse("昨日の代かき",{defaultDate:"2025-05-12"}).date,"2025-12-31");
assert.equal(parse("2月30日",{defaultDate:"2025-05-12"}).date,"");
assert.equal(parse("GM 64 1番 2時間").machineId,"tractor");
assert.equal(parse("朝8時から11時",{machines:[{id:"no",name:"8",model:"11"}]}).machineId,"");
assert.equal(JSON.stringify(options),before);
console.log("PASS voice work: Japanese dates, clocks, elapsed time, fields, machine matching, conflicting inputs, read-only");
