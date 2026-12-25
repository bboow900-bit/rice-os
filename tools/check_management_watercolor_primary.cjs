"use strict";
const assert=require("node:assert/strict"),path=require("node:path"),os=require("node:os");
const {chromium}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{for(const width of [360,390,1280]){
  const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:"block"});
  try{
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   await page.locator('.nav-item[data-screen="data"]:visible').click();
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   const cards=page.locator('#screen-data .common-master-card');
   assert.equal(await cards.count(),12);
   const grid=page.locator('#screen-data .common-master-grid');
   const headings=['圃場・栽培','農業機械','資材・記録'];
   assert.deepEqual(await grid.locator('.common-master-group').allTextContents(),headings);
   assert.deepEqual(await grid.evaluate(el=>Array.from(el.children,n=>n.matches('button')?n.querySelector('b').innerText:n.innerText)),[
    headings[0],'圃場マスター','栽培レシピ','除草剤体系',
    headings[1],'トラクター設定','田植え機','播種機','機械メンテ',
    headings[2],'資材台帳','収穫・出荷','写真','データ保存・読み込み','予定通知'
   ]);
   assert.equal(await page.locator('#screen-data [data-jump-screen="irrigation"]').count(),0,'Only the management water entries are removed');
   assert.equal(await page.locator('.management-backup-fold').getAttribute('open'),null);
   assert.equal(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
   const geometry=await cards.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
   assert(geometry.every(r=>r.h>=44&&r.w>=44));
   const left=geometry[0].x,right=geometry[2].x+geometry[2].w;
   for(const start of [0,3,7]){
    for(let col=0;col<3;col++){
     const cell=geometry[start+col];
     assert(Math.abs(cell.w-geometry[0].w)<1&&Math.abs(cell.x-geometry[col].x)<1);
     assert(Math.abs(cell.y-geometry[start].y)<1);
     if(col)assert(cell.x>=geometry[col-1].x+geometry[col-1].w);
    }
   }
   for(const i of [6,10,11]){
    const row=geometry[i];
    assert(Math.abs(row.x-left)<1&&Math.abs(row.x+row.w-right)<1,'Wide action must span all columns: '+i);
   }
   for(const i of [3,6,7,10,11])assert(geometry[i].y>=geometry[i-1].y+geometry[i-1].h);
   const totals=page.locator('#screen-data details.master-totals');
   const summary=totals.locator('summary');
   const protection=page.locator('#screen-data .management-backup-strip');
   assert.equal(await summary.innerText(),'登録件数');
   assert.equal(await totals.getAttribute('open'),null);
   assert.equal(await totals.locator('#masterTotals').isVisible(),false);
   assert((await summary.boundingBox()).y>=geometry[11].y+geometry[11].h);
   assert(await cards.locator('[data-master-count]').evaluateAll(nodes=>nodes.length===10&&nodes.every(el=>
    !el.getClientRects().length||getComputedStyle(el).clipPath==='inset(50%)'||getComputedStyle(el).visibility==='hidden'
   )),'Counts belong in the disclosure, not on tiles');
   await summary.click();
   const expected=await page.evaluate(()=>{
    const s=RiceOS.state,d=s.data();
    return [s.activeFields().length,d.varieties.length,RiceOS.herbicide.programs().length,
     d.tractorProfiles.length,d.transplanterProfiles.length,RiceOS.seederSettings.profilesFor().length,
     d.machines.filter(m=>m.status!=='使用停止').length,d.materials.length,
     d.millingRecords.length+d.shipments.length+d.varietyResults.length+d.shipmentIssues.length,d.photos.length];
   });
   const labels=await cards.locator('b').allTextContents();
   assert.deepEqual(await totals.locator('#masterTotals > :visible').allTextContents(),
    expected.flatMap((count,i)=>[labels[i],count+'件']));
   const totalsBox=await totals.boundingBox();
   assert((await protection.boundingBox()).y>=totalsBox.y+totalsBox.height,'Protection follows all counts');
   assert.equal(await protection.locator('xpath=following-sibling::*').filter({visible:true}).count(),0,'Protection is last');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const clipping=await page.locator('#screen-data :is(.common-master-card b,.common-master-card small,.common-master-group,#masterTotals dt,#masterTotals dd):visible').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2).map(el=>el.textContent));
   assert.deepEqual(clipping,[],'All menu labels and counts must fit');
   await summary.click();
   assert.equal(await totals.getAttribute('open'),null);
   assert.equal(await raw(),baseline,'Reading counts must not change records');
   const art=cards.locator(':is(.master-watercolor-art,.management-settings-art):visible');
   assert.equal(await art.count(),12);
   const sources=await art.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundImage));
   assert.equal(sources.filter(src=>src.includes('management-watercolor-approved.png')).length,11);
   await page.evaluate(async backgrounds=>{
    for(const bg of new Set(backgrounds)){
     const img=new Image();
     img.src=bg.match(/^url\("(.+)"\)$/)[1];
     await img.decode();
    }
   },sources);
   await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
   await page.screenshot({path:path.join(os.tmpdir(),`rice-management-unified-top-${width}.png`)});
   await page.locator('.common-master-grid').screenshot({path:path.join(os.tmpdir(),`rice-management-unified-menu-${width}.png`)});
   for(const target of ['fields','recipes','tractor-settings','transplanter-settings','seeder-settings','machines','materials','herbicide','photos','notices']){
    await page.locator(`#screen-data .common-master-card[data-jump-screen="${target}"]`).click();
    await page.locator(`#screen-${target}.active`).waitFor();
    if(target==='fields')await page.locator('.nav-item[data-screen="data"]:visible').click();
    else{await page.locator('#appBackButton').click();await page.locator('#screen-data.active').waitFor();}
    assert.equal(await raw(),baseline,'Master navigation does not change records: '+target);
   }
   await page.locator('#screen-data [data-open-harvest-ledger]').click();
   await page.locator('#screen-harvest-ledger.active').waitFor();
   await page.locator('#appBackButton').click();await page.locator('#screen-data.active').waitFor();
   await page.locator('[data-action="open-system-settings"]').click();
   await page.locator('#systemSettingsPanel').waitFor({state:'visible'});
   await page.locator('[data-action="close-system-settings"]').click();
   await page.evaluate(()=>{window.qaManagementShareCalls=0;RiceOS.backupExport={...RiceOS.backupExport,share:async()=>{window.qaManagementShareCalls++;return {status:'cancelled',message:'共有をキャンセルしました。記録は変更していません。'};}};});
   await page.locator('#managementBackupShare').click();
   await page.waitForFunction(()=>window.qaManagementShareCalls===1);
   assert.equal(await page.locator('.management-backup-fold').getAttribute('open'),'');
   assert.equal(await page.locator('#dataBackupShare').isDisabled(),false);
   assert.equal(await raw(),baseline,'Cancelling backup sharing does not change records');
   if(width<900)assert.equal(await page.locator('.nav-item:visible').count(),6);
   assert.deepEqual(errors,[]);
   console.log(`PASS management ${width}: 3 groups, 9 tiles, 3 full rows, 10 counts, routes/back, icons, protection last, no writes`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
