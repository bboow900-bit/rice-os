"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:1120},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const ids=await page.evaluate(()=>{
    const R=RiceOS,S=R.state,data=R.utils.clone(S.data());data.materials=[];S.replace(data,"隔離した表示確認");
    const result=[];
    for(const [name,category,unit,quantity] of [["配合肥料","肥料","袋",12],["育苗用肥料","肥料","袋",2],["追肥用肥料","肥料","袋",0],["育苗培土","培土","袋",24],["育苗マット","マット","枚",180]]) {
     if(!S.saveMaterial({name,category,unit,season:2026}))throw Error("material fixture failed");
     const m=S.data().materials.find(row=>row.name===name);result.push(m.materialId);
     if(!R.materialStock.saveStocktake(m.materialId,{date:"2026-12-02",quantity,unit,memo:"表示確認"}))throw Error(R.materialStock.lastError());
    }
    if(!R.materialPurchases.savePurchase(result[1],{date:"2026-12-02",season:2026,supplier:"表示確認",quantity:3,unit:"袋",unitPrice:100,expectedDeliveryDate:"2026-12-10"}))throw Error("purchase fixture failed");
    return result;
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="materials"]').click();
   await page.locator("#mpViewYear").selectOption("2026");await page.locator("#toast:not(.hidden)").waitFor({state:"hidden"});
   assert.equal(await page.locator(".ml-catalog-group").count(),2);assert.equal(await page.locator(".ml-catalog-row").count(),5);
   const row=id=>page.locator(`[data-material-row="${id}"]`);
   assert.equal(await row(ids[1]).locator(".ml-catalog-stock strong").innerText(),"2");
   assert.match(await row(ids[1]).locator(".ml-catalog-pending").innerText(),/3袋/);
   assert.equal(await row(ids[2]).locator(".ml-catalog-stock strong").innerText(),"0");
   assert.equal(await page.locator("#materialList [data-material-supply]").count(),0);
   assert.equal(await page.locator("#materialList [data-material-purchases]").count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const heading=await page.locator("#screen-materials > .screen-head h2").boundingBox();assert.ok(heading.height<60,"single-line title");
   const sizes=await row(ids[0]).evaluate(el=>({name:parseFloat(getComputedStyle(el.querySelector(".ml-catalog-copy b")).fontSize),number:parseFloat(getComputedStyle(el.querySelector(".ml-catalog-stock strong")).fontSize),year:parseFloat(getComputedStyle(el.querySelector(".ml-catalog-copy small")).fontSize)}));
   assert.ok(sizes.number>sizes.name && sizes.name>sizes.year);
   await row(ids[4]).scrollIntoViewIfNeeded();
   const last=await row(ids[4]).boundingBox(),nav=await page.locator(".nav-item:visible").first().boundingBox();
   if(width<800)assert.ok(last.y+last.height<=nav.y,"last card remains accessible above navigation");
   await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
   await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-material-catalog-${width}.png`});
   await row(ids[0]).locator("[data-material-open]").click();assert.match(await page.locator("[data-material-supply]").innerText(),/現在庫/);
   await page.locator("#appBackButton").click();await page.locator("#materialsCategoryFilter").selectOption("培土");assert.equal(await page.locator(".ml-catalog-row").count(),1);
   await page.locator("#materialsCategoryFilter").selectOption("all");
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   for(const quantity of [1000,10000,12345.6789,9007199254740991,0.00000000000000000001]) {
    await page.evaluate(({id,quantity})=>{if(!RiceOS.materialStock.saveStocktake(id,{date:"2026-12-02",quantity,unit:"袋"}))throw Error(RiceOS.materialStock.lastError());RiceOS.screens.materials.render();},{id:ids[0],quantity});
    const metrics=await row(ids[0]).locator(".ml-catalog-stock strong").evaluate(el=>{
     const range=document.createRange();range.selectNodeContents(el);return {lines:range.getClientRects().length,right:range.getBoundingClientRect().right,stockRight:el.closest(".ml-catalog-stock").getBoundingClientRect().right,arrowLeft:el.closest("button").querySelector(".ml-catalog-chevron").getBoundingClientRect().left};
    });
    assert.equal(metrics.lines,1,`${quantity} must stay on one line`);assert.ok(metrics.right<=metrics.stockRight && metrics.right<metrics.arrowLeft,`${quantity} fits stock column without overlapping arrow`);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   await page.evaluate(()=>{RiceOS.state.saveMaterial({name:"非常に長い資材名を表示するときの折り返し検証用の商品名です",category:"旧分類",unit:"管理単位",season:2025});RiceOS.screens.materials.render();});
   await page.locator("#mpViewYear").selectOption("all");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.match(await page.locator(".ml-catalog-row").last().innerText(),/未登録/);
   console.log(`PASS material catalog ${width}: approved hierarchy, grouped categories, actual stock vs pending, filters, details and no writes`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
