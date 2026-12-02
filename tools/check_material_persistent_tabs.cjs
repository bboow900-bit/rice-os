"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{for(const width of [360,390,412,1280]){
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:900},serviceWorkers:"block"});
  try{
   const page=await context.newPage(),errors=[];let approve=false,dialogs=0;page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>{dialogs++;return approve?d.accept():d.dismiss();});
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const id=await page.evaluate(()=>{
    const R=RiceOS,S=R.state;S.saveMaterial({name:"タブ保持確認",category:"肥料",unit:"袋",season:2026});
    const m=S.data().materials.find(m=>m.name==="タブ保持確認");R.materialStock.saveStocktake(m.materialId,{date:"2026-12-01",quantity:10,unit:"袋"});
    R.materialPurchases.savePurchase(m.materialId,{date:"2025-12-01",season:2025,quantity:3,unit:"袋",unitPrice:100});
    R.materialPurchases.savePurchase(m.materialId,{date:"2026-12-01",season:2026,quantity:4,unit:"袋",unitPrice:100});return m.materialId;
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="materials"]').click();
   const tab=key=>page.locator(`#materialsModeTabs [data-material-mode="${key}"]`),back=()=>page.locator("#appBackButton").click();
   await page.locator("#mpViewYear").selectOption("2026");await page.locator("#materialsCategoryFilter").selectOption("肥料");
   await tab("purchases").click();await page.locator("#mpViewYear").selectOption("2025");await page.locator("#materialsCategoryFilter").selectOption("肥料");
   await tab("pending").click();await page.locator("#materialPendingStatus").selectOption("waiting");
   await tab("materials").click();assert.equal(await page.locator("#mpViewYear").inputValue(),"2026");
   await page.locator(`[data-material-open="${id}"]`).click();
   assert.equal(await page.locator("#materialsModeTabs button").count(),3);assert.equal(await tab("materials").getAttribute("aria-pressed"),"true");
   await page.locator("[data-material-edit]").click();await page.locator("#mName").fill("未保存変更");
   await tab("purchases").click();assert.equal(await page.locator("#mName").inputValue(),"未保存変更");assert.ok(dialogs>0);
   assert.equal(await tab("materials").getAttribute("aria-pressed"),"true");assert.equal(await raw(),baseline);
   approve=true;await tab("purchases").click();approve=false;
   assert.equal(await page.locator("#mpViewYear").inputValue(),"2025");
   await page.locator("[data-mp-open]").first().click();await tab("pending").click();assert.equal(await page.locator("#materialPendingStatus").inputValue(),"waiting");
   await tab("materials").click();await page.locator(`[data-material-open="${id}"]`).click();
   await page.locator("[data-ms-purchase]").click();await page.locator('#materialPurchaseForm [name="memo"]').fill("保存しない注文");
   await tab("pending").click();assert.equal(await page.locator("#materialPurchaseForm").count(),1);
   approve=true;await back();approve=false;assert.equal(await page.locator("[data-material-detail]").count(),1);
   await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
   const rect=await page.locator("#materialsModeTabs").boundingBox();assert.ok(rect.y>=0 && rect.y<200,`tabs remain visible while scrolling: ${JSON.stringify(await page.locator("#materialsModeTabs").evaluate(el=>({y:el.getBoundingClientRect().y,position:getComputedStyle(el).position,ancestors:[el.parentElement,el.parentElement.parentElement,document.body].map(n=>({name:n.id||n.tagName,overflow:getComputedStyle(n).overflow,height:n.clientHeight})),scroll:scrollY})))}`);
   await tab("pending").click();assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-material-persistent-tabs-${width}.png`});
   console.log(`PASS persistent tabs ${width}: every view, separate filters, dirty reject/confirm, sticky and no writes`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
