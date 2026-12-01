"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:960},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];let accept=false,dialogs=0;
   page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>{dialogs++;return accept?d.accept():d.dismiss();});
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const fixture=await page.evaluate(()=>{
    const S=RiceOS.state,tractor=S.saveMachine({name:"確認用トラクター",category:"トラクター"}),planter=S.saveMachine({name:"確認用田植機",category:"田植機"}),variety=S.varieties()[0].varietyId;
    const ts=S.saveTractorProfile({machineId:tractor,workType:RiceOS.schema.TRACTOR_WORK_TYPES[0].value,name:"戻り先検証",settings:{speedKmh:1.23456789}});
    const tps=S.saveTransplanterProfile({cropYear:2026,machineId:planter,varietyId:variety,name:"戻り先検証",settings:{depthCm:1.23456789}});
    if(!S.saveFieldWork({workId:"back-audit-work",date:"2026-07-20",cropYear:2026,workName:"追肥",fieldIds:[S.activeFields()[0].fieldId],memo:"監査用記録"}))throw Error("work fixture failed");
    return {machine:S.saveMachine({name:"戻り先確認 SR75",category:"コンバイン"}),field:S.activeFields()[0].fieldId,ts:ts.profileId,tps:tps.profileId,tractor,planter,variety};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));const baseline=await raw();
   const nav=async name=>page.locator(`.nav-item[data-screen="${name}"]:visible`).click();
   const back=async()=>page.locator("#appBackButton").click();
   const active=async name=>assert.ok(await page.locator(`#screen-${name}.active`).count(),name);
   await nav("data");await page.locator('[data-jump-screen="machines"]').click();
   await page.locator(`[data-machine-open="${fixture.machine}"]`).click();
   await page.locator(`[data-machine-edit="${fixture.machine}"]`).click();
   await back();assert.equal(await page.locator(".machine-summary-card").count(),1,"machine edit returns detail");
   await page.locator(`[data-machine-edit="${fixture.machine}"]`).click();
   await page.locator('#machineForm [name="name"]').fill("破棄する変更");
   await back();assert.equal(await page.locator("#machineForm").count(),1);assert.ok(dialogs>0);
   await nav("home");await active("machines");
   accept=true;await back();accept=false;assert.equal(await page.locator(".machine-summary-card").count(),1);
   await page.locator('[data-maintenance-add="エンジンオイル"]').click();
   await page.locator('#maintenanceForm [name="memo"]').fill("未保存の整備メモ");
   await back();assert.equal(await page.locator("#maintenanceForm").count(),1);
   accept=true;await back();accept=false;assert.equal(await page.locator(".machine-summary-card").count(),1);
   await back();assert.equal(await page.locator(".machine-list").count(),1);
   await page.locator("[data-machine-add]:visible").first().click();await back();assert.equal(await page.locator(".machine-list").count(),1);
   await back();await active("data");
   for(const [screen,prefix,id] of [["tractor-settings","ts",fixture.ts],["transplanter-settings","tps",fixture.tps]]) {
    await page.locator(`[data-jump-screen="${screen}"]`).click();
    if(prefix==="ts")await page.locator("#tsMachine").selectOption(fixture.tractor);
    else {await page.locator("#tpsYear").selectOption("2026");await page.locator("#tpsMachine").selectOption(fixture.planter);await page.locator("#tpsVariety").selectOption(fixture.variety);}
    await page.locator(`[data-${prefix}-edit="${id}"]:visible`).click();accept=true;await back();accept=false;
    assert.ok(await page.locator(`[data-${prefix}-open="${id}"]:visible`).count(),`${screen} list edit returns list`);
    await page.locator(`[data-${prefix}-open="${id}"]:visible`).click();
    if(prefix==="tps")await page.locator(".tractor-extra-settings > summary:visible").click();
    assert.match(await page.locator(".profile-ledger-detail:visible").innerText(),/1\.23456789/);
    await page.locator(`[data-${prefix}-copy="${id}"]:visible`).click();accept=true;await back();accept=false;
    assert.equal(await page.locator(".profile-ledger-detail:visible").count(),1,`${screen} detail copy returns detail`);
    await back();await back();await active("data");
   }
   await nav("fields");await page.locator(`[data-field-edit="${fixture.field}"]`).click();
   await back();assert.equal(await page.locator(".field-hub-settings").count(),0);assert.ok(await page.locator("[data-field-open]").count());
   await page.locator(`[data-field-open="${fixture.field}"]`).click();
   await page.locator('[data-field-view="settings"]').click();await back();assert.equal(await page.locator('[data-field-view="settings"]').count(),1);
   await back();assert.ok(await page.locator("[data-field-open]").count());
   await page.locator(`[data-field-edit="${fixture.field}"]`).click();await nav("home");await nav("fields");
   assert.equal(await page.locator(".field-hub-settings").count(),0,"tab re-entry starts at field list");
   await nav("outlook");await page.locator("[data-outlook-field]").first().click();await back();assert.ok(await page.locator("[data-outlook-field]").count());
   await nav("annual");await page.locator("#annualYear").selectOption("2026");
   await page.locator(`[data-annual-open-field="${fixture.field}"],[data-annual-hub-open-field="${fixture.field}"]`).first().click();
   await page.locator('[data-annual-record-open-id="back-audit-work"]').first().click();
   assert.equal(await page.locator(".annual-record-detail").count(),1);await back();assert.equal(await page.locator(".annual-record-detail").count(),0);
   await back();await page.locator('[data-annual-hub-view="compare"]').click();
   await page.locator(`[data-annual-hub-compare-field="${fixture.field}"]`).click();await back();
   assert.equal(await page.locator('[data-annual-hub-panel="compare"]').count(),1);
   await nav("home");await page.locator("[data-home-quick-record]").click();
   await page.locator('[data-sheet-add="result"]').click();await active("harvest-ledger");await back();await active("home");
   for(const tab of ["home","fields","calendar","annual","outlook","data"]) {
    await nav(tab);await active(tab);await page.evaluate(()=>scrollTo(0,300));await nav(tab);
    await page.waitForFunction(()=>scrollY<2);if(width<800)assert.equal(await page.locator(".nav-item:visible").count(),6);
   }
   for(const screen of ["field-work","growth","irrigation","other-work","photos","results","shipments","harvest-ledger","materials","herbicide","recipes","tractor-settings","transplanter-settings","seeder-settings"]) {
    await nav("home");await page.evaluate(screen=>{RiceOS.app.openInput(screen,"home");if(screen==="results")RiceOS.screens.results.openMillingLedger();},screen);await active(screen);await back();assert.ok(await page.locator("#screen-home.active").count(),`${screen} must return home, got ${await page.locator('.screen.active').getAttribute('id')}`);
   }
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-back-contract-audit-${width}.png`});
   console.log(`PASS back audit ${width}: six tab roots, 14 input returns, fields origins, machine dirty guards, read-only store`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
