"use strict";
const assert=require("node:assert/strict"),path=require("node:path"),os=require("node:os");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{for(const width of [360,390,412,1280]){
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:1000},serviceWorkers:"block"});
  try{
   const page=await context.newPage(),errors=[];let approve=false;page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>approve?d.accept():d.dismiss());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const fixture=await page.evaluate(()=>{
    const R=RiceOS,S=R.state;S.saveMaterial({name:"配合肥料・台帳画面の確認用",category:"肥料",unit:"袋",season:2026,formalName:"表示と導線の確認用資材",nextYearMemo:"今年の記録を翌年の準備に残す。"});
    const m=S.data().materials.find(r=>r.name==="配合肥料・台帳画面の確認用");
    if(!R.materialStock.saveStocktake(m.materialId,{date:"2026-12-01",quantity:10,unit:"袋",memo:"倉庫で確認"}))throw Error(R.materialStock.lastError());
    if(!R.materialPurchases.savePurchase(m.materialId,{date:"2026-12-01",season:2026,supplier:"確認用購入店",quantity:6,unit:"袋",unitPrice:1200,expectedDeliveryDate:"2026-12-10",memo:"必要量を確認して発注"}))throw Error("purchase fixture");
    const p=R.materialPurchases.records(m.materialId)[0];
    if(!R.materialPurchases.saveReceipt(m.materialId,p.purchaseId,{date:"2026-12-01",quantity:2,unit:"袋",memo:"一部納品"}))throw Error(R.materialPurchases.lastError);
    if(!S.saveFieldWork({workId:"material-view-work",date:"2026-12-02",cropYear:2026,workName:"追肥",fieldIds:[S.activeFields()[0].fieldId],materialId:m.materialId,material:m.name,amount:"1袋",memo:"元作業への導線確認"}))throw Error("work fixture");
    return {id:m.materialId,purchase:p.purchaseId};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw(),seen=[];
   const back=()=>page.locator("#appBackButton").click();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="materials"]').click();
   const shot=async(name,view)=>{
    assert.equal(await page.locator('#materialsModeTabs button').count(),3,`${name} keeps all three tabs`);
    assert.equal(await page.locator('#materialsModeTabs [aria-pressed="true"]').count(),1,`${name} has one active tab`);
    assert.equal(await page.locator("#screen-materials").getAttribute("data-material-view"),view,name);
    await page.locator("#toast:not(.hidden)").waitFor({state:"hidden",timeout:10000});
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    const style=await page.locator("#screen-materials > .screen-head").evaluate(el=>({image:getComputedStyle(el,"::after").backgroundImage,font:parseFloat(getComputedStyle(el.querySelector("h2")).fontSize),overflow:document.documentElement.scrollWidth>innerWidth}));
    assert.match(style.image,/management-watercolor-approved/);assert.ok(style.font>=32);assert.equal(style.overflow,false,name);
    for(const form of await page.locator('#screen-materials form:visible').all()){
     const fields=await form.locator('input:not([type=hidden]):visible,select:visible,textarea:visible').evaluateAll(nodes=>nodes.map(el=>({height:el.getBoundingClientRect().height,right:el.getBoundingClientRect().right})));
     assert.ok(fields.every(f=>f.height>=44 && f.right<=width),`${name} form fits and touch size`);
    }
    await page.screenshot({path:path.join(os.tmpdir(),`rice-material-all-${name}-${width}.png`)});seen.push(name);
    if(width<800){
     const submit=page.locator('#screen-materials form:visible [type="submit"]').last();
     if(await submit.count()){
      await page.setViewportSize({width,height:550});
      await page.locator('#screen-materials form:visible input:not([type="hidden"]):visible').first().focus();
      await submit.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      const box=await submit.boundingBox(),nav=await page.locator('.nav-item:visible').first().boundingBox();
      assert.ok(box.y>=0 && box.y+box.height<=nav.y,`${name} save accessible in reduced viewport`);
      await page.setViewportSize({width,height:1000});
     }
    }
   };
   await shot("catalog","list");
   await page.locator('[data-material-mode="purchases"]').click();await shot("purchases","list");
   await page.locator('[data-material-mode="pending"]').click();await shot("pending","list");
   await page.locator('[data-material-mode="materials"]').click();
   await page.locator(`[data-material-open="${fixture.id}"]`).click();await shot("detail","material-detail");
   await page.locator("[data-stock-evidence]").first().click();await shot("evidence","stock-evidence");
   await page.locator('[data-stock-work="material-view-work"]').first().click();
   assert.ok(await page.locator("#screen-field-work.material-linked-input.active").count());
   const title=await page.locator('#screen-field-work > .screen-head h2').boundingBox(),backBox=await page.locator('#appBackButton').boundingBox();
   assert.ok(title.x>=backBox.x+backBox.width || title.y>=backBox.y+backBox.height || title.y+title.height<=backBox.y,"shared work heading does not overlap back");
   const smallControls=await page.locator('#screen-field-work.material-linked-input :is(button,summary):visible').evaluateAll(nodes=>nodes.filter(el=>el.getBoundingClientRect().height<44).map(el=>el.textContent.trim()));
   assert.deepEqual(smallControls,[],"source-work actions meet 44px minimum");
   const menu=page.locator('#screen-field-work .work-log-menu').first();
   await menu.locator('summary').click();
   const trigger=await menu.locator('summary').boundingBox(),popup=await menu.locator(':scope > div').boundingBox();
   assert.ok(popup.y>=trigger.y+trigger.height+3,"menu opens below its trigger");
   const hit=await menu.locator('button').first().evaluate(el=>{
    const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===el || el.contains(hit);
   });
   if(!hit)console.log('MENU_HIT_DIAGNOSTIC',await menu.locator('button').first().evaluate(el=>{const r=el.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {rect:r.toJSON(),viewport:{w:innerWidth,h:innerHeight},hit:h?.outerHTML.slice(0,300)};}));
   assert.ok(hit,"open menu is not covered by adjacent history");
   await menu.locator('summary').click();
   await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));await page.screenshot({path:path.join(os.tmpdir(),`rice-material-all-source-work-${width}.png`)});
   await back();assert.equal(await page.locator("#screen-field-work.material-linked-input").count(),0);await back();
   await page.locator("[data-ms-new]").click();await shot("stock-editor","stock-edit");await back();
   await page.locator("[data-material-edit]").click();await shot("product-editor","material-edit");await back();
   await page.locator("[data-ms-purchase]").click();await shot("purchase-new","purchase-edit");await back();
   await page.locator("[data-material-purchases]").click();await shot("product-purchases","purchase-list");
   await page.locator(`[data-mp-open="${fixture.purchase}"]`).click();await shot("purchase-detail","purchase-detail");
   await page.locator("[data-mp-edit]").click();await shot("purchase-editor","purchase-edit");await back();
   await page.locator("[data-receipt-new]").click();await shot("receipt-editor","receipt-edit");await back();
   await page.locator("[data-cancellation-new]").click();await shot("cancellation-editor","cancellation-edit");await back();
   await back();await back();
   await page.locator("[data-material-costs]").first().click();await shot("costs","cost-summary");await back();
   await page.locator("[data-material-preparation]").click();await shot("preparation","plan-list");
   await page.locator(`[data-plan-edit="${fixture.id}"]`).click();await shot("plan-editor","plan-edit");await back();await back();
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   await page.locator('.nav-item[data-screen="home"]:visible').click();await page.evaluate(()=>RiceOS.app.openInput("field-work","home"));
   assert.equal(await page.locator("#screen-field-work.material-linked-input").count(),0,"unrelated work entry does not inherit ledger styling");
   console.log(`PASS material all views ${width}: ${seen.length} states plus shared work, same header, forms, no overflow, back and no writes`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
