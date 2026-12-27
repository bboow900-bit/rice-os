"use strict";
const assert=require('node:assert/strict');
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices['Pixel 7']:{}),deviceScaleFactor:1,viewport:{width,height:1000},serviceWorkers:'block'});
  try {
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
   await page.route('https://**/*',r=>r.abort());await page.goto('http://127.0.0.1:4182/index.html',{waitUntil:'networkidle'});
   await page.waitForLoadState("load"); // app.js finishes startup repairs before fixtures are saved.
   const f=await page.evaluate(()=>{
    const S=RiceOS.state,v=S.addVariety('天のつぶ（表示確認）'),m=S.saveMachine({name:'田植え機',maker:'メーカー',model:'型式',category:'田植機'});
    const value={cropYear:2026,machineId:m,varietyId:v,name:'標準植え・今年の設定',intent:'苗の状態を見ながら、株間とかき取り量を比べるための設定。',memo:'昨年との違いを、作業時の設定と一緒に残す。',settings:{rowSpacing:'30cm',plantSpacing:'18cm',plantsPerHill:'3〜4本',plantsPerTsubo:'60株',seedlingBoxesPer10a:'18箱',seedlingScrapeAmount:'02',transplanterSetting:'植え付けの様子を確認しながら設定。',depthCm:2.8,speedKmh:0,fertilizerName:'00123',fertilizerRateKg10a:30}};
    S.saveTransplanterProfile({...value,cropYear:2025,name:'前年の設定'});S.saveTransplanterProfile(value);
    return {v,m,id:S.transplanterProfilesFor({}).find(r=>r.name===value.name).profileId};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="transplanter-settings"]').click();
   await page.locator('#tpsYear').selectOption('2026');await page.locator('#tpsMachine').selectOption(f.m);await page.locator('#tpsVariety').selectOption(f.v);
   await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), `rice-transplanter-watercolor-list-${width}.png`)});
   await page.locator(`[data-tps-open="${f.id}"]:visible`).click();const detail=page.locator('.profile-ledger-detail');
   assert.match(await detail.innerText(),/2026年産/);assert.match(await detail.innerText(),/18cm/);
   assert.equal(await detail.locator('input').count(),0);
   await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), `rice-transplanter-watercolor-detail-${width}.png`)});
   if(width===390){await page.setViewportSize({width,height:1450});await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), 'rice-transplanter-watercolor-overview-390.png')});await page.setViewportSize({width,height:1000});}
   await detail.locator('.tractor-extra-settings > summary').click();
   const row=label=>detail.locator('.tractor-reference-values > div').filter({has:page.getByText(label,{exact:true})}).locator('dd');
   assert.equal(await row('かき取り量').innerText(),'02');assert.equal(await row('側条施肥の肥料名').innerText(),'00123');assert.match(await row('作業速度').innerText(),/^0/);
   const clipped=await detail.locator('h3,h4,dt,dd,p,b,strong,small').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length&&(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+2)).map(n=>n.textContent));assert.deepEqual(clipped,[]);assert.equal(await raw(),baseline);
   await page.locator(`[data-tps-edit="${f.id}"]:visible`).click();await page.locator('#tps-plantSpacing').fill('20cm');assert.equal(await raw(),baseline);
   const sizes=await page.locator('#transplanterProfileForm input:visible').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));assert(sizes.every(h=>h>=44));
   await page.locator('[data-tps-cancel]').click();assert.equal(await raw(),baseline);
   await page.locator(`[data-tps-edit="${f.id}"]:visible`).click();await page.locator('#tps-plantSpacing').fill('20cm');await page.locator('#transplanterProfileForm [type="submit"]').click();
   assert.equal(await page.evaluate(id=>RiceOS.state.transplanterProfilesFor({}).find(r=>r.profileId===id).settings.plantSpacing,f.id),'20cm');
   await page.locator('[data-tps-list]:visible').click();
   await page.evaluate(f=>{const S=RiceOS.state;S.saveTransplanterProfile({cropYear:2026,machineId:f.m,varietyId:f.v,name:'長い田植機設定名でも文字の途中を省略しないことを確認するための設定',settings:{fertilizerName:'非常に長い側条施肥用肥料の商品名を省略せずに表示する確認'}});RiceOS.screens.transplanterSettings.render();},f);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
   console.log(`PASS transplanter watercolor ${width}: annual filters, registered values/zero/text, detail/editor, cancel/save, long names and back`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
