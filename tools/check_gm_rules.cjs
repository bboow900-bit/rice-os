"use strict";
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
  const page = await context.newPage(), messages=[],errors=[];
  page.on("dialog", async d=>{messages.push(d.message());await d.dismiss();});
  page.on("pageerror", e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  try {
    await page.route("https://**/*",route=>route.abort());
    await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"load"});
    const id=await page.evaluate(async()=>{
      const R=RiceOS, date=R.utils.today();
      const id=R.state.saveMachine({category:"トラクター",model:"GM64",name:"整備確認",meterHours:"500"});
      const m=R.state.machine(id), b=R.serviceBooks.get(m);
      b.model="GM64";
      b.equipment.monroe="no";
      b.rules={"lift-rods":{hours:80},battery:{hours:80,months:9},"air-replace":{months:10,count:4}};
      b.daily[date]={done:["daily-condenser"],issues:["daily-condenser"],memo:"確認"};
      b.records=[{id:"fuel",itemId:"fuel-filter",name:"燃料フィルター交換",meterHours:500,date}];
      await R.serviceBooks.save(m,b);
      return id;
    });
    const tap=s=>page.locator(s).tap();
    const data=()=>tap('.nav-item[data-screen="data"]:visible');
    const open=async()=>{
      await data();
      await tap('#screen-data [data-jump-screen="machines"]');
      await tap('[data-machine-open="'+id+'"]');
    };
    await open();
    assert.match(await page.innerText("#gm"),/要対応 1件/);
    assert.match(await page.innerText("#gm"),/燃料系統のエア抜き/);
    await tap('#gm .btn[data-go=check]');
    await tap('#gm details:has([data-guide=battery]) > summary');
    await tap('#gm [data-guide=battery]');
    await tap('#gm [data-guide=air-replace]');
    assert.match(messages[0],/80h または 9か月/);
    assert.doesNotMatch(messages[0],/100時間/);
    assert.match(messages[1],/10か月 または 清掃4回/);
    assert.doesNotMatch(messages[1],/清掃6回/);
    assert.match(await page.innerText("#gm"),/トーイン点検・調整/);
    await tap("#appBackButton");
    await tap("#gm .btn[data-go=settings]");
    assert.equal(await page.locator("#gm [name=monroe],#gm [data-param=lift-rods]").count(),0);
    assert.equal(await page.locator("#gm [data-param=monroe-hose]").count(),1);
    await page.selectOption("#gm [name=cab]","no");
    await tap("#gm button[type=submit]");
    await page.waitForSelector("#gm .reading");
    await tap("#gm .btn[data-go=settings]");
    await tap('#gm [data-param="fuel-filter"]');
    await page.check("#gm [name=hidden]");
    await tap("#gm button[type=submit]");
    await page.waitForSelector("#gm [data-go=rule]");
    await tap("#appBackButton");
    assert.doesNotMatch(await page.innerText("#gm"),/要対応 1件|燃料系統のエア抜き/);
    await data();
    await tap('#screen-data [data-jump-screen="notices"]');
    assert.equal(await page.locator("[data-service-notice]").count(),0);
    const saved=await page.evaluate(id=>{
      const R=RiceOS, b=R.serviceBooks.get(R.state.machine(id));
      return [b.equipment.monroe,b.rules["lift-rods"].hours,b.records.length,b.daily[R.utils.today()].issues];
    },id);
    assert.deepEqual(saved,["no",80,1,["daily-condenser"]]);
    assert.deepEqual(errors,[]);
    console.log("PASS GM64 rules, alerts and retained history",width);
  } finally {await context.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXE});
  try {await Promise.all([360,390].map(w=>check(browser,w)));}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
