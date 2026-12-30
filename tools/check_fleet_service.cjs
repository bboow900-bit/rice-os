"use strict";
const assert = require("node:assert/strict"), os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function run(browser,width) {
  const ctx=await browser.newContext({viewport:{width,height:844},locale:"ja-JP",isMobile:width<600,hasTouch:true,serviceWorkers:"block"});
  const page=await ctx.newPage(), errors=[];
  page.setDefaultTimeout(15000);
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",d=>{errors.push(d.message());return d.dismiss();});
  const tap=s=>page.locator(s).tap();
  const go=name=>tap('#gm .btn[data-go="'+name+'"]');
  const back=()=>tap("#appBackButton");
  const home=()=>page.waitForSelector("#gm .reading");
  const save=async(next="#gm .reading")=>{
    await tap("#gm button[type=submit]");
    await page.waitForSelector(next);
  };
  const shot=async tag=>{
    await page.locator("#toast").waitFor({state:"hidden"});
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tag);
    await page.screenshot({path:path.join(os.tmpdir(),"fleet-"+tag+"-"+width+".png")});
  };
  try {
    await page.route("https://**/*",r=>r.abort());
    await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"load"});
    await tap('.nav-item[data-screen="data"]:visible');
    await tap('#screen-data [data-jump-screen="machines"]');
    await shot("list");
    for(const [model,category,item,period] of [["SR75","コンバイン","sr75-cutter",50],["NSU65","田植機","nsu65-claw",75]]) {
      await tap('[data-gm-preset="'+model+'"]');
      assert.equal(await page.inputValue('#machineForm [name=category]'),category);
      await page.fill('#machineForm [name=meterHours]',"300");
      await tap('#machineForm [type=submit]');
      await home();
      await shot(model);
      assert.match(await page.innerText("#gm"),/周期 未設定/);
      await go("check");
      assert.equal(await page.locator('[name=task][value="starter"]').count(),0);
      await tap('[name=task][value="'+item+'"]');
      await save();
      await go("settings");
      assert.equal(await page.locator('#gm [name=cab]').count(),0);
      await tap('[data-go="rule"][data-param="'+item+'"]');
      assert.equal(await page.inputValue('#gm [name=hours]'),model==="SR75"?"100":"");
      await page.fill('#gm [name=hours]',String(period));
      await page.fill('#gm [name=months]',"12");
      await save("[data-go=rule]");
      await tap('[data-go="rule"][data-param="'+model.toLowerCase()+'-oil"]');
      assert.equal(await page.inputValue('#gm [name=hours]'),model==="SR75"?"100":"200");
      await page.fill('#gm [name=hours]',"");
      await save("[data-go=rule]");
      if(model==="NSU65") {
        await page.selectOption('#gm [name=fertilizer]',"no");
        await save();
      } else await back();
      await home();
      assert.ok((await page.innerText("#gm")).includes((300+period)+" h"));
      await go("meter");
      await page.fill("#gm [name=hours]",String(301+period));
      await save();
      assert.match(await page.innerText("#gm"),/1h超過/);
      await go("daily");
      assert.equal(await page.locator("#gm [name=done]").filter({visible:true}).count()>0,true);
      if(model==="NSU65") assert.doesNotMatch(await page.innerText("#gm"),/施肥機/);
      await page.locator("#gm [name=done]").first().check();
      await shot(model+"-daily");
      await save();
      await back();
    }
    await page.reload({waitUntil:"load"});
    const data=await page.evaluate(async()=>{
      const R=RiceOS, rows=R.state.machines().filter(m=>m.serviceKey);
      await R.serviceBooks.prepare(rows);
      const before=R.serviceBooks.exportData(rows);
      const payload=JSON.stringify({...R.state.data(),...before});
      const invalid=JSON.parse(payload);
      const badRow=invalid.machines.find(m=>m.model==="NSU65");
      badRow.category="コンバイン";
      badRow.model="SR75";
      if(R.storage.inspectJsonText(JSON.stringify(invalid),R.state.data()).ok) throw Error("異機種の台帳を誤受理");
      const inspection=R.storage.inspectJsonText(payload,R.state.data());
      if(!inspection.ok) throw Error(inspection.errors.join(" "));
      await R.serviceBooks.stageImport(inspection,false);
      return inspection.normalized.machines.filter(m=>m.serviceKey).map(m=>{
        const c=R.serviceCenter.details(m);
        const oil=c.items.find(i=>i.id===c.book.model.toLowerCase()+"-oil");
        if(!oil || oil.hours) throw Error("空欄にした周期が再設定された");
        return [c.book.model,c.book.records.length,c.status[0].id,c.status[0].remaining,c.book.daily[c.today].done.length];
      }).sort();
    });
    assert.deepEqual(data,[["NSU65",1,"nsu65-claw",-1,1],["SR75",1,"sr75-cutter",-1,1]]);
    assert.deepEqual(errors,[]);
    console.log("PASS fleet service",width,"registration, checklist, cycle, alerts, equipment, daily, reload, JSON");
  } catch (e) { console.error(width,errors,await page.locator("#screen-machines").innerText().catch(()=>"").then(s=>s.slice(0,200)));throw e; }
  finally {await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXE});
  try {await Promise.all([360,390,1280].map(w=>run(browser,w)));}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
