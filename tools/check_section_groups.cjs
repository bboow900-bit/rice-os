"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{for(const width of [360,390,412,1280]){
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:1000},serviceWorkers:"block"});
  try{
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.dismiss());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const f=await page.evaluate(()=>{
    const S=RiceOS.state,a=S.addField("分類確認 A"),b=S.addField("分類確認 B"),g=S.addFieldGroup("分類確認グループ");S.updateField(a,{fieldGroupId:g});
    S.saveMachine({name:"分類確認トラクター",category:"トラクター"});S.saveMachine({name:"分類確認コンバイン",category:"コンバイン"});
    const v=S.varieties()[0].varietyId;
    for(const kind of ["gift","household"])if(!S.saveShipment({kind,recipient:"分類確認",season:2026,varietyId:v,date:"2026-10-20",riceType:"brown",packages:[{kg:30,bags:1}]}))throw Error("shipment fixture");
    return {a,b,fields:S.activeFields().map(r=>r.fieldId)};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   const shot=async name=>{await page.evaluate(()=>scrollTo(0,0));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-section-groups-${name}-${width}.png`});};
   for(const name of ["home","fields","calendar","annual","outlook","data"]){
    await page.locator(`.nav-item[data-screen="${name}"]:visible`).click();await shot(name);
   }
   await page.locator('.nav-item[data-screen="fields"]:visible').click();
   const ids=await page.locator('[data-field-open]').evaluateAll(nodes=>nodes.map(el=>el.dataset.fieldOpen));assert.deepEqual(ids.slice().sort(),f.fields.slice().sort());
   assert.ok(await page.locator('#screen-fields .ui-record-group').count());
   await page.locator(`[data-field-open="${f.a}"]`).click();await page.locator('#appBackButton').click();assert.ok(await page.locator('[data-field-open]').count());
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="machines"]').click();
   assert.ok(await page.locator('#screen-machines .ui-record-group').count()>=2);await shot("machines");await page.locator('#appBackButton').click();
   await page.evaluate(()=>{RiceOS.app.openInput("shipments","data");RiceOS.screens.shipments.resetNavigation();});
   await page.locator('#shipmentFilterSeason').selectOption('2026');assert.ok(await page.locator('#screen-shipments .ui-record-group').count()>=2);await shot("shipments");
   await page.locator('.nav-item[data-screen="data"]:visible').click();
   const targets=await page.locator('.common-master-card[data-jump-screen]').evaluateAll(nodes=>nodes.map(el=>el.dataset.jumpScreen));
   for(const target of targets){await page.locator(`[data-jump-screen="${target}"]`).click();await shot(target);await page.locator('.nav-item[data-screen="data"]:visible').click();}
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   console.log(`PASS section groups ${width}: six tabs, ${targets.length} master entries, complete field/machine/shipment groups and no writes`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
