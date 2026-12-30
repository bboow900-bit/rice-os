"use strict";
const assert = require("node:assert/strict");
const os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_EXE});
  try {
    const context = await browser.newContext({
      viewport:{width:390,height:844},isMobile:true,hasTouch:true,
      locale:"ja-JP",timezoneId:"Asia/Tokyo",serviceWorkers:"block"
    });
    const page = await context.newPage(), errors=[];
    page.setDefaultTimeout(12000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",d=>{
      if (d.type()==="confirm") return d.accept();
      errors.push(d.message());
      return d.dismiss();
    });
    await page.clock.setFixedTime(new Date("2026-05-12T04:00:00Z"));
    await page.route("https://**/*",r=>r.abort());
    await page.addInitScript(()=>{ window.SpeechRecognition = window.webkitSpeechRecognition = undefined; });
    await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"load"});
    const {id,fields} = await page.evaluate(()=>{
      const S=RiceOS.state;
      const fields=["1番","2番"].map(name=>S.addField(name));
      const id=S.saveMachine({category:"トラクター",name:"トラクター",model:"GM64",meterHours:"1850"});
      return {id,fields};
    });
    assert.ok(id && fields.every(Boolean));
    const panel = page.locator("#voice-work[open]");
    const tap = selector=>page.locator(selector).tap();
    const ask = async text=>{
      await tap(".app-header #voiceWorkOpen");
      await panel.locator("#voice-text").fill(text);
      await panel.locator("[data-voice=review]").tap();
    };
    const shot = async name=>{
      await page.locator("#toast").waitFor({state:"hidden"});
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.waitForTimeout(350);
      await page.screenshot({path:path.join(os.tmpdir(),"assistant-"+name+"-390.png"),animations:"disabled"});
    };
    const snapshot = ()=>page.evaluate(async id=>{
      const R=RiceOS, m=R.state.machine(id);
      await R.serviceBooks.prepare([m]);
      return [localStorage.getItem(R.schema.STORE_KEY),R.serviceBooks.get(m)];
    },id);
    await tap("[data-home-quick-record]");
    await tap('[data-sheet-add="schedule"]');
    await page.locator("#sheetScheduleTitle").fill("下書きの代かき予定");
    await tap("#sheetVoiceWorkOpen");
    await panel.locator("#voice-text").fill("昨日の作業を教えて");
    await panel.locator("[data-voice=review]").tap();
    await panel.locator("[data-voice=cancel]").tap();
    assert.equal(await page.inputValue("#sheetScheduleTitle"),"下書きの代かき予定");
    await tap("#dateSheet button[data-sheet-close]");
    const before=await snapshot();
    assert.equal(before[1].records.length,0);
    await ask("今日、GM64のエンジンオイルを交換した。現在1850時間。オイル代は12,000円");
    const form=panel.locator("#voice-service-form");
    await form.locator("[data-voice=service-save]:enabled").waitFor();
    assert.equal(await form.locator("[name=machineId]").inputValue(),id);
    assert.equal(await form.locator("[name=itemId]").inputValue(),"engine-oil");
    assert.equal(await form.locator("[name=hours]").inputValue(),"1850");
    assert.equal(await form.locator("[name=cost-oil]").inputValue(),"12000");
    assert.match(await form.locator(".vw-total").innerText(),/12,000\s*円/);
    await shot("service");
    assert.deepEqual(await snapshot(),before);
    await form.locator("[data-voice=service-save]").tap();
    await panel.waitFor({state:"hidden"});
    await page.reload({waitUntil:"load"});
    const service=await page.evaluate(async id=>{
      const R=RiceOS,m=R.state.machine(id);
      await R.serviceBooks.prepare([m]);
      const c=R.serviceCenter.details(m),records=c.book.records;
      const oil=c.status.find(i=>i.id==="engine-oil");
      return [records.length,records[0].itemId,records[0].date,Number(records[0].meterHours),
        Number(records[0].costs.oil),oil.nextHours,oil.remaining,c.hours,R.state.data().fieldWorks.length];
    },id);
    assert.deepEqual(service,[1,"engine-oil","2026-05-12",1850,12000,2050,200,1850,0]);

    await ask("昨日、GM64のタイヤを修理した。業者依頼。部品代は8000円、工賃は3000円");
    await form.locator("[data-voice=service-save]:enabled").waitFor();
    assert.equal(await form.locator("[name=itemId]").inputValue(),"repair");
    assert.equal(await form.locator("[name=hours]").inputValue(),"");
    await form.locator("[name=repair]").fill("タイヤの修理");
    await shot("repair");
    await form.locator("[data-voice=service-save]").tap();
    await panel.waitFor({state:"hidden"});
    const [,book]=await snapshot();
    assert.equal(book.records.length,2);
    const repair=book.records.find(r=>r.itemId==="repair");
    assert.equal(repair.operator,"業者依頼");
    assert.equal(repair.date,"2026-05-11");
    assert.equal(repair.meterHours,"");
    assert.equal(Number(repair.costs.parts),8000);
    assert.equal(Number(repair.costs.labor),3000);
    assert.equal(book.records.find(r=>r.itemId==="engine-oil").meterHours,"1850");
    await tap('.nav-item[data-screen="data"]:visible');
    await tap('#screen-data [data-jump-screen="machines"]');
    await tap('[data-machine-open="'+id+'"]');
    await tap('[data-machine-edit="'+id+'"]');
    const name=page.locator("#machineForm [name=name]");
    await name.fill("編集中のトラクター");
    await ask("今日、1番と2番でGM64を使って代かきした。合計3時間");
    await panel.locator("[data-voice=apply]:enabled").tap();
    await panel.waitFor({state:"hidden"});
    assert.equal(await name.inputValue(),"編集中のトラクター");
    const work=await page.evaluate(id=>{
      const S=RiceOS.state,works=S.data().fieldWorks,w=works[0];
      return [S.machine(id).name,works.length,w.fieldIds.slice().sort(),w.machineId,w.timeAccounting,w.totalHours];
    },id);
    assert.deepEqual(work,["トラクター",1,fields.slice().sort(),id,"shared","3時間"]);
    const recorded=await snapshot();
    await ask("今日の代かきは何時間？");
    await panel.getByText("作業記録の検索",{exact:true}).waitFor();
    assert.match(await panel.innerText(),/1件[\s\S]*合計\s*3時間/);
    assert.doesNotMatch(await panel.innerText(),/合計\s*6時間/);
    assert.equal(await panel.locator("[data-voice=apply],[data-voice=service-save]").count(),0);
    await shot("search");
    await panel.locator("[data-voice=close]").tap();
    await panel.waitFor({state:"hidden"});
    assert.equal(await name.inputValue(),"編集中のトラクター");
    assert.deepEqual(await snapshot(),recorded);
    assert.deepEqual(errors,[]);
    console.log("PASS assistant: service review, cost, next 2050h, reload, draft preservation, read-only shared time search");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
