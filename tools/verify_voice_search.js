"use strict";
const assert=require("node:assert/strict");
const vm=require("node:vm"), fs=require("node:fs"),path=require("node:path");
const sandbox=vm.createContext({});
sandbox.window=sandbox;
for (const name of ["utils","voice-work","voice-search"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../assets/js/core",name+".js"),"utf8"),sandbox);
}
const R=sandbox.RiceOS;
const context={today:"2026-05-13",defaultDate:"2025-01-03",works:["代かき","田植え","草刈り"],
  fields:[{id:"a",name:"1番"},{id:"b",name:"2番"}],machines:[{id:"tractor",name:"トラクター",model:"GM64"}]};
const row=(id,date,name,hours,fields=["a"])=>({workId:id,date,workName:name,hours,fieldIds:fields});
const works=[
  {...row("1","2026-05-12","代かき","3時間",["a","b"]),machineId:"tractor",timeAccounting:"shared",totalHours:"3時間"},
  row("2","2025-05-30","田植え","1時間30分"),
  row("3","2025-05-12","田植え","45分"),
  row("4","2026-05-12","代かき","30分",["b"]),
  row("5","2026-05-14","代かき","5時間"),
  row("6","2026-05-13","代かき予定","1時間"),
  {...row("7","2026-05-13","代かき","1時間"),targetScope:"offField"},
  row("8","2025-05-10","草刈り","不明"),
  row("9","2025-05-10","草刈り","1.5"),
  row("10","2026-02-30","田植え","2時間")
];
const snapshot=JSON.stringify({works,context});
R.state={data:()=>({fieldWorks:works}),isActualFieldWork:w=>w.targetScope!=="offField"&&!w.workName.includes("予定")};
const {matches,find}=R.voiceSearch;
const ask=text=>{assert.ok(matches(text),text);return find(text,context);};
assert.equal(matches("今日、朝8時から11時まで、1番と2番の田んぼをGM64で代かきした"),false);
assert.equal(matches("GM64のエンジンオイルを交換した"),false);
assert.equal(matches("1番と2番をまとめて代かきした"),false);
assert.equal(matches("GM64のオイル交換は済んでる"),true);
assert.match(ask("今月の作業時間は").summary,/3時間30分/);
assert.equal(ask("昨日の記録を確認して").rows.length,2);
assert.equal(ask("昨日は何をした").rows.length,2);
assert.match(ask("昨日の代かきは何時間？").summary,/合計 3時間30分/);
assert.match(ask("1番の最新の作業を教えて").summary,/直近の作業日 2026-05-12.*合計 3時間.*全体/);
assert.match(ask("去年の田植えはいつから始めた？").summary,/最初の作業日 2025-05-12/);
assert.match(ask("去年の草刈りは何時間").summary,/記録分 1時間30分.*1件は時間不明/);
assert.match(ask("今年GM64の作業を検索").summary,/合計 3時間/);
assert.match(ask("昨日の1番と2番の作業を調べて").summary,/合計 3時間30分/);
assert.match(ask("1番では何をしたっけ").summary,/全体/);
assert.equal(ask("今日の作業記録を見せて").rows.length,0);
assert.equal(ask("今月の作業記録を見せて").rows.length,2);
for (const query of ["北田の作業を教えて","99番の作業を教えて","1番と99番の作業を検索","2月30日の作業を調べて","先週の田植えはいつ？","GM64のオイル交換はいつ","今週の予定を教えて","昨日と今日の作業は何件？","田植えと代かきを教えて"]) {
  assert.equal(ask(query).rows.length,0,query);
}
assert.equal(JSON.stringify({works,context}),snapshot);
console.log("PASS voice search: questions, dates, actual work, shared duration, missing time, safety and no writes");
