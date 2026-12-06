"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:1000},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.dismiss());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const f=await page.evaluate(()=>{
    const S=RiceOS.state,g=S.addFieldGroup("入力確認"),a=S.addField("入力確認 上"),b=S.addField("入力確認 下");
    for(const id of [a,b])S.updateField(id,{fieldGroupId:g,areaA:20});
    return {g,a,b};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   const shot=async name=>{
    await page.evaluate(async()=>{await document.fonts.ready;document.activeElement?.blur?.();scrollTo({top:0,behavior:"instant"});document.body.scrollTop=0;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
    const layout=await page.evaluate(()=>{const header=document.querySelector('.app-header').getBoundingClientRect(),head=document.querySelector('.fw-notebook-head').getBoundingClientRect(),reset=document.querySelector('.fw-notebook-head > button').getBoundingClientRect();return {headerHeight:header.height,headerBottom:header.bottom,headTop:head.top,resetTop:reset.top};});
    assert.ok(layout.headerHeight>=44 && layout.headTop>=layout.headerBottom-1 && layout.resetTop>=layout.headTop-1,JSON.stringify(layout));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} overflow`);
    await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-work-notebook-${name}-${width}.png`,fullPage:true});
   };
   const open=async()=>{await page.locator('.nav-item[data-screen="home"]:visible').click();await page.locator('[data-home-quick-record]').click();await page.locator('[data-sheet-add="work"]').click();await page.locator('#sheetTargetMode').selectOption('group');await page.locator('#sheetGroup').selectOption(f.g);await page.locator('#sheetOpenRecord').click();};
   await open();await page.locator('#fwName').selectOption('追肥');await page.locator('#fwDate').fill('2026-07-20');await page.locator('#fwCropYear').fill('2026');await page.locator('#fwHours').fill('1時間');
   assert.equal(await page.locator('#fwSelectedFields [data-fw-remove-field]').count(),2);
   assert.equal(await page.locator('#fwFieldPicker').evaluate(e=>e.open),false);
   assert.match(await page.locator('#fwFieldSelectionSummary').textContent(),/2圃場.*40a/);
   await shot('simple');
   await page.locator('#fwFieldPicker > summary').click();
   await page.locator(`#fwFields [data-id="${f.a}"]`).click();assert.equal(await page.locator('#fwSelectedFields [data-fw-remove-field]').count(),1);
   await page.locator(`#fwFields [data-id="${f.a}"]`).click();await page.locator('#fwFieldPicker > summary').click();
   await page.locator('.fw-detail-link').click();assert.ok(await page.locator('#fwWorkDetails').isVisible());
   await page.locator('#fwMachine').fill('散布機');await page.locator('#fwMaterial').fill('確認用肥料');await page.locator('#fwAmount').fill('10kg');await shot('detail');
   await page.locator('.work-input-mode [data-work-mode-select="simple"]').click();assert.equal(await page.locator('#fwWorkDetails').isVisible(),false);assert.equal(await page.locator('#fwAmount').inputValue(),'10kg');
   await page.locator('#fwPhotoSection > summary').click();await page.locator('#fwMemo').fill('QA notebook saved');
   assert.match(await page.locator('#fwNotebookMemoSummary').textContent(),/メモあり/);
   await page.locator('#fwPhoto').fill('写真メモだけ');assert.equal((await page.locator('#fwNotebookMemoSummary').textContent()).includes('写真あり'),false);
   await page.locator('#fwPhotoFile').setInputFiles({name:'notebook.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1kAAAAASUVORK5CYII=','base64')});
   await page.waitForFunction(()=>document.getElementById('fwNotebookMemoSummary').textContent.includes('写真あり'));
   await page.locator('[data-action="clear-work-photo"]').click();assert.equal((await page.locator('#fwNotebookMemoSummary').textContent()).includes('写真あり'),false);
   assert.equal(await raw(),baseline);
   await page.evaluate(()=>{window.qaNotebookSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===RiceOS.schema.STORE_KEY)throw Error('QA notebook save failure');return window.qaNotebookSetItem.call(this,k,v);};});
   await page.locator('#fieldWorkForm [type="submit"]').click();assert.equal(await raw(),baseline);assert.equal(await page.locator('#fwMemo').inputValue(),'QA notebook saved');
   await page.evaluate(()=>{Storage.prototype.setItem=window.qaNotebookSetItem;delete window.qaNotebookSetItem;});
   await page.locator('#fieldWorkForm [type="submit"]').click();
   const work=await page.evaluate(()=>RiceOS.state.data().fieldWorks.find(w=>w.memo==='QA notebook saved'));assert.ok(work);assert.deepEqual(work.fieldIds.slice().sort(),[f.a,f.b].sort());assert.equal(work.amount,'10kg');
   const action=async kind=>{const button=page.locator(`[data-work-action="${kind}"][data-id="${work.workId}"]`);for(const section of await button.locator('xpath=ancestor::details').all())if(!await section.evaluate(e=>e.open))await section.locator(':scope > summary').click();await button.click();};
   await page.evaluate(()=>RiceOS.app.openInput('field-work','home'));await action('edit');assert.equal(await page.locator('#editFieldWorkId').inputValue(),work.workId);await shot('edit');
   await page.locator('[data-action="reset-field-work"]').click();await action('duplicate');assert.equal(await page.locator('#editFieldWorkId').inputValue(),'');assert.equal(await page.locator('#fwMaterial').inputValue(),'確認用肥料');await shot('duplicate');
   const saved=await raw();await page.locator('#fwTargetScope').selectOption('offField');assert.equal(await page.locator('#fwFieldSection').isVisible(),false);assert.equal(await page.locator('#fwFields .selected').count(),0);await shot('off-field');
   await page.locator('#fwTargetScope').selectOption('field');assert.ok(await page.locator('#fwFieldSection').isVisible());assert.equal(await page.locator('#fwFields .selected').count(),0);assert.equal(await raw(),saved);
   await page.locator('#fwName').selectOption('稲刈り');
   if(!await page.locator('.fw-group-tools').evaluate(e=>e.open))await page.locator('.fw-group-tools > summary').click();
   await page.locator(`[data-fw-group="${f.g}"]`).click();
   await page.locator(`[data-harvest-field="${f.a}"][value="complete"]`).check();await page.locator(`[data-harvest-field="${f.b}"][value="partial"]`).check();
   await shot('harvest');await page.locator('#fieldWorkForm [type="submit"]').click();
   assert.equal(await page.evaluate(id=>RiceOS.state.harvestStatusForField(id,2026).status,f.a),'complete');
   assert.equal(await page.evaluate(id=>RiceOS.state.harvestStatusForField(id,2026).status,f.b),'partial');
   const ids=await page.locator('#screen-field-work [id]').evaluateAll(ns=>ns.map(n=>n.id));assert.equal(ids.length,new Set(ids).size,'No duplicated input IDs');assert.deepEqual(errors,[]);
   console.log(`PASS work notebook ${width}: group cards, folds, mode retention, save failure/retry, edit, duplicate, off-field and no data loss`);
  } finally {await context.close();}
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
