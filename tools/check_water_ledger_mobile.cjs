"use strict";
const assert=require("node:assert/strict"),path=require("node:path"),os=require("node:os");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try { for(const width of [360,390]) {
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];let approve=false;
   page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>approve?d.accept():d.dismiss());await page.route("https://**/*",r=>r.abort());
   await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const fixture=await page.evaluate(()=>{
    const R=RiceOS,S=R.state,U=R.utils,today=U.today(),year=today.slice(0,4),day=n=>{const d=new Date(today+"T00:00:00");d.setDate(d.getDate()+n);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
    const a=S.addField("QA water ledger A"),b=S.addField("QA water ledger B"),group=S.addFieldGroup("QA water ledger group");for(const id of [a,b])S.updateField(id,{fieldGroupId:group});
    S.replace({...S.data(),fieldWorks:[{workId:"qa-legacy-start",date:year+"-06-01",workName:"間断灌水開始",fieldIds:[b],memo:"legacy start"},{workId:"qa-legacy-end",date:year+"-06-10",workName:"間断灌水終了",fieldIds:[b],memo:"legacy end"}],dryPeriods:[{dryPeriodId:"qa-dry",fieldId:b,date:year+"-07-01",startDate:year+"-07-01",actualEndDate:year+"-07-10",memo:"dry history"}],irrigations:[{irrigationId:"qa-water",fieldId:a,date:year+"-07-01",startDate:year+"-07-01",actualEndDate:year+"-07-20",method:"間断灌水",memo:"water history",waterMovements:[{phase:"flood",startDate:year+"-07-01",endDate:year+"-07-05"},{phase:"drain",startDate:year+"-07-06",endDate:year+"-07-10"},{phase:"wait",startDate:year+"-07-11",endDate:year+"-07-15"},{phase:"flood",startDate:year+"-07-16",endDate:year+"-07-20"}]},{irrigationId:"qa-plan",fieldId:a,date:today,startDate:"",plannedStartDate:day(3),method:"深水管理",periodStatus:"予定",status:"予定"}],schedules:[]});
    return {a,b,group,today,year,moveDate:day(1)};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));
   const homeInput=async()=>{
    await page.locator('.nav-item[data-screen="home"]:visible').click();
    await page.locator('[data-home-quick-record]').click();
    await page.locator('[data-sheet-add="water"]').click();
    await page.locator('#sheetTargetMode').selectOption('field');
    await page.locator('#sheetField').selectOption(fixture.a);
    await page.locator('#sheetOpenRecord').click();
    await page.locator('[data-sheet-water-type="intermittent"]:visible').click();
    await page.locator('#screen-irrigation.active').waitFor();
   };
   const ledger=async dry=>{
    await homeInput();
    // Home opens input. The retained ledger has no management-top entry;
    // exercise its list/detail states through its public API after a real route.
    await page.evaluate(type=>RiceOS.screens.irrigation.enterLedger(type),dry?'dry':'');
   };
   const view=async v=>assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"),v);
   await ledger(true);await view("list");assert.equal(await page.locator('[data-water-ledger-type]').inputValue(),"dry");assert.equal(await page.locator('[data-water-open="irrigation"]').count(),0);
   await page.locator('#appBackButton').click();await page.locator('#screen-home.active').waitFor();await ledger(false);await view("list");
   assert.equal(await page.locator('#waterActionGrid').isVisible(),false);assert.equal(await page.locator('#waterEditForm').isVisible(),false);assert.equal(await page.locator('#waterHistory').isVisible(),true);
   const beforeRead=await raw();await page.locator('[data-water-open="irrigation"][data-id="qa-water"]').click();await view("detail");assert.equal(await page.locator('#waterLedgerDetail input,#waterLedgerDetail select,#waterLedgerDetail textarea').count(),0);assert.equal(await page.locator('#waterLedgerDetail .water-movement-timeline').count(),1);assert.equal(await raw(),beforeRead);
   await page.locator('[data-water-edit="irrigation"]').click();await view("edit");assert.equal(await page.locator('#waterActionGrid').isVisible(),false);await page.locator('#waterEditMemo').fill('cancelled');await page.locator('[data-water-cancel-edit]').click();await view("detail");assert.equal(await raw(),beforeRead);
   await page.locator('[data-water-edit="irrigation"]').click();await page.locator('#waterEditMemo').fill('saved memo');await page.evaluate(()=>{window.qaWaterSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===RiceOS.schema.STORE_KEY)throw Error('QA failure');return window.qaWaterSet.call(this,k,v);};});await page.locator('#waterEditSubmit').click();await view("edit");assert.equal(await page.locator('#waterEditMemo').inputValue(),'saved memo');assert.equal(await raw(),beforeRead);await page.evaluate(()=>{Storage.prototype.setItem=window.qaWaterSet;delete window.qaWaterSet;});await page.locator('#waterEditSubmit').click();await view("detail");assert.equal(await page.evaluate(()=>RiceOS.state.data().irrigations.find(r=>r.irrigationId==='qa-water').memo),'saved memo');
   await page.screenshot({path:path.join(os.tmpdir(),`water-ledger-detail-${width}.png`)});await page.locator('[data-water-ledger-back]').click();await view("list");await page.locator('[data-water-open="irrigation"][data-id="qa-plan"]').click();await view("detail");assert.equal(await page.locator('#waterLedgerDetail [data-water-edit]').count(),0);await page.locator('[data-water-ledger-back]').click();
   const legacyButton=page.locator('[data-water-open="legacy"]').first();assert(await legacyButton.count());await legacyButton.click();await page.locator('[data-water-edit="legacy"]').click();await view("edit");const beforeLegacy=await raw();await page.locator('#waterEditSubmit').click();assert.equal(await raw(),beforeLegacy);await view("edit");
   const legacyEnd=await page.locator('#waterEditEnd').inputValue();await page.locator('#waterEditEnd').fill(fixture.year+'-05-01');approve=true;await page.locator('#waterEditSubmit').click();assert.equal(await raw(),beforeLegacy);await view('edit');assert.equal(await page.locator('#waterEditType').inputValue(),'legacy');await page.locator('#waterEditEnd').fill(legacyEnd);
   await page.evaluate(()=>{window.qaLegacySet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===RiceOS.schema.STORE_KEY)throw Error('QA legacy failure');return window.qaLegacySet.call(this,k,v);};});await page.locator('#waterEditSubmit').click();assert.equal(await raw(),beforeLegacy);await view('edit');assert.equal(await page.locator('#waterEditType').inputValue(),'legacy');await page.evaluate(()=>{Storage.prototype.setItem=window.qaLegacySet;delete window.qaLegacySet;});
   await page.locator('#waterEditSubmit').click();approve=false;await view("detail");assert.equal(await page.evaluate(()=>RiceOS.state.data().fieldWorks.find(w=>w.workId==='qa-legacy-start').memo),'legacy start');assert.equal(await page.locator('#waterLedgerDetail [data-water-edit="irrigation"]').count(),1);
   await page.locator('[data-water-ledger-back]').click();await page.locator('[data-water-ledger-new]').click();await view("input");assert.equal(await page.locator('#waterHistory').isVisible(),false);await page.locator('#waterTargetMode').selectOption('group');await page.locator('#waterGroup').selectOption(fixture.group);await page.locator('#waterDate').fill(fixture.today);await page.locator('#waterDate').dispatchEvent('change');if(!await page.locator('[data-water-action="intermittent-start"]').isVisible())await page.locator('.water-other-types > summary').click();approve=true;await page.locator('[data-water-action="intermittent-start"]').click();approve=false;
   const active=await page.evaluate(ids=>RiceOS.state.data().irrigations.filter(r=>ids.includes(r.fieldId)&&r.startDate===RiceOS.utils.today()&&!r.actualEndDate),[fixture.a,fixture.b]);assert.equal(active.length,2);assert.equal(active[0].batchId,active[1].batchId);
   await page.locator('#waterDate').fill(fixture.moveDate);await page.locator('#waterDate').dispatchEvent('change');approve=true;await page.locator('[data-water-movement="intermittent-drain"]').click();approve=false;assert.equal(await page.evaluate(ids=>RiceOS.state.data().irrigations.filter(r=>ids.includes(r.fieldId)&&r.method==='間断灌水'&&r.startDate===RiceOS.utils.today()&&!r.actualEndDate).every(r=>r.waterMovements.at(-1).phase==='drain'),[fixture.a,fixture.b]),true);
   const beforeBack=await raw();await page.locator('#appBackButton').click();await view('list');assert.equal(await raw(),beforeBack);await page.locator('#appBackButton').click();await page.locator('#screen-home.active').waitFor();
   await homeInput();await page.evaluate(f=>RiceOS.screens.irrigation.prefillFields(f.today,[f.a,f.b],'intermittent'),fixture);await view('input');assert.equal(await page.locator('#waterTargetMode').inputValue(),'group');assert.equal(await page.evaluate(()=>RiceOS.screens.irrigation.canHandleBack()),false);await page.locator('#appBackButton').click();await page.locator('#screen-home.active').waitFor();
   await page.locator('.nav-item[data-screen="annual"]:visible').click();await page.locator('#annualYear').selectOption(fixture.year);
   await page.locator(`[data-annual-hub-open-field="${fixture.a}"]`).click();
   await page.locator('.annual-history-filter > summary').click();await page.locator('[data-annual-history-category="water"]').click();
   await page.locator('[data-annual-flow-menu-id="qa-water"]').click();await page.locator('[data-annual-record-action="edit"]').click();
   await view('edit');const beforeAnnualCancel=await raw();await page.locator('[data-water-cancel-edit]').click();await page.locator('#screen-annual.active').waitFor();assert.equal(await raw(),beforeAnnualCancel);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);assert.deepEqual(errors,[]);console.log(`PASS water ledger ${width}: exclusive views, readonly movement, cancel/failure, legacy adoption, group movement, origin back`);
  } finally {await context.close();}
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
