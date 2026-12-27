"use strict";
const assert=require('node:assert/strict');
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices['Pixel 7']:{}),deviceScaleFactor:1,viewport:{width,height:1000},serviceWorkers:'block'});
  try {
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://**/*',r=>r.abort());await page.goto('http://127.0.0.1:4182/index.html',{waitUntil:'networkidle'});
   await page.waitForLoadState("load"); // app.js finishes startup repairs before fixtures are saved.
   const id=await page.evaluate(()=>{
    const S=RiceOS.state,m=S.saveMachine({name:'トラクター',maker:'メーカー',model:'型式',category:'トラクター'});
    const id=S.saveTractorProfile({machineId:m,workType:'autumnTillage',name:'秋起こし・標準設定',conditions:'乾き気味の田んぼ / わらをすき込むとき',memo:'作業の仕上がりを見ながら使い分ける設定。\n回転数だけでなく作業深さも記録する。',settings:{engineRpm:1750,ptoGear:'2',mainGear:'低速2',speedKmh:1.8,depthCm:12,depthDial:'3',attachmentModel:'ロータリー',passes:1,levelControl:'自動',rearCover:'標準'}});
    if(!id) throw Error('Tractor fixture could not be saved');
    return S.tractorProfilesFor({}).find(row=>row.name==='秋起こし・標準設定').profileId;
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="tractor-settings"]').click();
   await page.locator('#tsMachine').selectOption(await page.evaluate(id=>RiceOS.state.tractorProfilesFor({}).find(r=>r.profileId===id).machineId,id));
   const head=page.locator('#tractorSettingsContent > .screen-head');
   assert.equal(await head.evaluate(n=>getComputedStyle(n).flexDirection),'row','Legacy styles must not stack the small illustration under the heading');
   assert((await head.boundingBox()).height<110,'Heading must not create a large empty band');
   await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), `rice-tractor-watercolor-list-${width}.png`)});
   await page.locator(`[data-ts-open="${id}"]:visible`).click();
   const detail=page.locator('.profile-ledger-detail');await detail.waitFor();
   assert.equal(await detail.locator('input').count(),0);
   assert.match(await detail.innerText(),/1,750/);assert.match(await detail.innerText(),/1.8/);
   await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
   await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), `rice-tractor-watercolor-detail-${width}.png`)});
   if(width===390){await page.setViewportSize({width,height:1250});await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(), 'rice-tractor-watercolor-overview-390.png')});await page.setViewportSize({width,height:1000});}
   await detail.locator('.tractor-extra-settings > summary').click();
   assert.match(await detail.innerText(),/ロータリー/);
   const clipped=await detail.locator('h3,h4,dt,dd,p,b,strong,small').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length&&(n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+2)).map(n=>n.textContent));
   assert.deepEqual(clipped,[]);assert.equal(await raw(),baseline);
   await page.locator(`[data-ts-edit="${id}"]:visible`).click();
   const sizes=await page.locator('#tractorProfileForm input:visible').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));assert(sizes.every(h=>h>=44));
   await page.locator('#ts-engineRpm').fill('1850');assert.equal(await raw(),baseline);
   await page.locator('[data-ts-cancel]').click();assert.equal(await raw(),baseline);
   await page.locator(`[data-ts-edit="${id}"]:visible`).click();await page.locator('#ts-engineRpm').fill('1850');await page.locator('#tractorProfileForm [type="submit"]').click();
   assert.equal(await page.evaluate(id=>RiceOS.state.tractorProfilesFor({}).find(r=>r.profileId===id).settings.engineRpm,id),1850);
   await page.evaluate(id=>{const r=RiceOS.state.tractorProfilesFor({}).find(r=>r.profileId===id);RiceOS.state.saveTractorProfile({...r,name:'非常に長い名前のトラクター設定でも文字が途中で切れないことを確認する',settings:{...r.settings,engineRpm:0,attachmentModel:'非常に長い作業機の型式や設定情報が登録されていても省略せず全体を確認できること'}});},id);
   await page.locator('[data-ts-list]:visible').click();await page.locator(`[data-ts-open="${id}"]:visible`).click();await detail.locator('.tractor-extra-settings > summary').click();
   assert.match(await detail.innerText(),/0/);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.locator('#appBackButton').click();await page.locator(`[data-ts-open="${id}"]:visible`).waitFor();
   const partialId=await page.evaluate(id=>{const S=RiceOS.state,r=S.tractorProfilesFor({}).find(r=>r.profileId===id);S.saveTractorProfile({machineId:r.machineId,workType:r.workType,name:'主変速だけの設定',settings:{mainGear:'2'}});RiceOS.screens.tractorSettings.render();return S.tractorProfilesFor({}).find(r=>r.name==='主変速だけの設定').profileId;},id);
   assert.match(await page.locator(`[data-ts-profile="${partialId}"] .tractor-profile-preview`).innerText(),/主変速/);
   assert.equal(await page.locator(`[data-ts-profile="${partialId}"] .tractor-unset`).count(),0,'Registered non-primary settings must not be labelled unregistered');
   await page.evaluate(id=>{const S=RiceOS.state,r=S.tractorProfilesFor({}).find(r=>r.profileId===id);S.saveTractorProfile({...r,settings:{...r.settings,mainGear:'02',attachmentModel:'00123'}});RiceOS.screens.tractorSettings.render();},id);
   await page.locator(`[data-ts-open="${id}"]:visible`).click();await detail.locator('.tractor-extra-settings > summary').click();
   assert.equal(await detail.locator('.tractor-reference-values > div').filter({has:page.getByText('主変速',{exact:true})}).locator('dd').innerText(),'02');
   assert.equal(await detail.locator('.tractor-reference-values > div').filter({has:page.getByText('作業機型式',{exact:true})}).locator('dd').innerText(),'00123');
   assert.deepEqual(errors,[]);console.log(`PASS tractor watercolor ${width}: list/detail/editor, values, text fit, cancellation/save and back`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
