"use strict";
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const legacyCardCss=fs.readFileSync(path.join(__dirname,'../assets/css/app.css'),'utf8');
assert(!legacyCardCss.includes('.field-hub-card-photo'),'Removed photo-card CSS must not return');
assert(!legacyCardCss.includes('.field-hub-stage'),'Removed legacy stage CSS must not return');
assert(!fs.readFileSync(path.join(__dirname,'../assets/css/field-herbicide.css'),'utf8').includes('.field-hub-card-current'),'Obsolete current-stage styles must not return');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function checkFieldGrid(cards) {
 assert.equal(await cards.locator('img').count(),0,'No stage art in field cards');
 const groups=await cards.evaluateAll(nodes=>{
  const grids=new Map();
  for(const node of nodes){
   const grid=node.closest('.ui-group-grid');
   if(!grids.has(grid))grids.set(grid,{width:grid.clientWidth,gap:parseFloat(getComputedStyle(grid).columnGap),boxes:[]});
   const {left,top,bottom,width}=node.getBoundingClientRect();
   grids.get(grid).boxes.push({left,top,bottom,width});
  }
  return [...grids.values()];
 });
 assert(groups.some(group=>group.boxes.length>=2),'Fixture must show at least one pair of fields');
 for(const {width,gap,boxes} of groups){
  const columnWidth=(width-gap)/2;
  boxes.forEach((box,i)=>{
   const x=boxes[0].left+(i%2)*(columnWidth+gap);
   assert(Math.abs(box.left-x)<1&&Math.abs(box.width-columnWidth)<1,'Equal width field columns within each group');
   if(i%2)assert(Math.abs(box.top-boxes[i-1].top)<1,'Field pairs align');
   if(i>=2)assert(box.top>=boxes[i-2].bottom,'Consecutive rows must not overlap');
  });
 }
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE});
 try{for(const width of process.argv[2] ? [Number(process.argv[2])] : [360,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-08-03T03:00:00Z'));await page.route('https://**/*',r=>r.abort());
   await page.goto('http://127.0.0.1:4182/index.html',{waitUntil:'networkidle'});
   const ids=await page.evaluate(()=>{
    const S=RiceOS.state,v=S.varieties()[0].varietyId,g=S.addFieldGroup('確認用グループ');
    const ids=['開パ 下','亀石 右下（長い圃場名でも文字を省略しない）','収穫を終えた田んぼ','今年の記録がない田んぼ'].map(name=>S.addField(name));
    const d=RiceOS.utils.clone(S.data());d.fields=d.fields.filter(f=>ids.includes(f.fieldId));
    d.fields.forEach(f=>Object.assign(f,{areaA:20,varietyId:v,fieldGroupId:g,district:'開パ',soilType:'粘土質',waterHolding:'良い'}));
    d.fields.find(f=>f.fieldId===ids[3]).status='休耕';
    d.fields.find(f=>f.fieldId===ids[3]).areaA=0;
    d.fieldWorks=ids.slice(0,3).map((id,i)=>({workId:'wc-plant-'+i,fieldIds:[id],date:'2026-05-14',workName:'田植え',cropYear:2026}));
    d.growthLogs=[{logId:'wc-heading',fieldId:ids[0],date:'2026-07-27',headingObserved:true,cropYear:2026},{logId:'wc-panicle',fieldId:ids[1],date:'2026-07-25',panicleLengthMm:1,cropYear:2026},{logId:'wc-harvest-heading',fieldId:ids[2],date:'2026-06-01',headingObserved:true,cropYear:2026}];
    d.fieldWorks.push({workId:'wc-harvest',fieldIds:[ids[2]],date:'2026-07-25',workName:'稲刈り',cropYear:2026,harvestStatusByField:{[ids[2]]:'complete'}});
    d.irrigations=[{irrigationId:'wc-water',fieldId:ids[0],date:'2026-07-28',startDate:'2026-07-28',method:'間断灌水',status:'実施中',cropYear:2026,waterMovements:[{movementId:'wc-wait',phase:'wait',startDate:'2026-08-01'}]}];
    d.irrigations.push({irrigationId:'wc-overlap-a',fieldId:ids[1],date:'2026-07-28',startDate:'2026-07-28',method:'間断灌水',status:'実施中',cropYear:2026,waterMovements:[{movementId:'wc-overlap-wait',phase:'wait',startDate:'2026-08-01'}]}, {irrigationId:'wc-overlap-b',fieldId:ids[1],date:'2026-07-29',startDate:'2026-07-29',method:'深水管理',status:'実施中',cropYear:2026});
    S.replace(d,'Isolated watercolor field fixture');
    RiceOS.weather.ensureLocation=async()=>({latitude:37.5,longitude:140.5});
    RiceOS.weather.fetchDailyRange=async(start,end)=>{const rows=[];for(let date=start;date<=end;date=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10))rows.push({date,tempMean:28,source:'archive'});return{rows};};
    return ids;
   });
   let saved=await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));
   await page.evaluate(()=>{RiceOS.fieldProgress.load=()=>{throw Error('The fixed-information list must not fetch progress weather');};});
   await page.locator('.nav-item[data-screen="fields"]:visible').click();
   const card=id=>page.locator('[data-field-open="'+id+'"]');
   await card(ids[0]).waitFor();
   assert((await page.locator('.field-wc').count())>=4);
   const first=card(ids[0]),article=first.locator('..');
   const cards=page.locator('.field-master-card:visible');
   await checkFieldGrid(cards);
   const fullWidth=await article.evaluate(node=>node.closest('.ui-group-grid').clientWidth);
   assert.equal(await card(ids[1]).locator('.field-hub-card-name').innerText(),'亀石 右下（長い圃場名でも文字を省略しない）');
   assert.equal(await page.locator('.field-wc-row,.field-wc-facts,.field-wc-number').count(),0,'Live progress facts belong on home, not the fixed-information list');
   assert((await article.boundingBox()).height<=300,'Management card must remain compact');
   const toggle=article.locator('[data-field-toggle]');
   await toggle.click();
   assert(Math.abs((await article.boundingBox()).width-fullWidth)<1,'Expanded field spans both columns');
   assert((await card(ids[1]).locator('..').boundingBox()).width<=fullWidth/2+1,'Other fields stay compact');
   const conditions=article.locator('.field-conditions');
   assert.deepEqual(await conditions.locator('dt').allTextContents(),['地区','土質','水持ち','排水性']);
   assert.deepEqual(await conditions.locator('dd').allTextContents(),['開パ','粘土質','良い','未設定']);
   const labelBoxes=await conditions.locator('dt').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return{w:r.width,h:r.height,padding:s.padding,align:s.alignItems};}));
   assert.equal(labelBoxes.length,4);
   await toggle.click();
   assert.equal(await conditions.isVisible(),false);
   await checkFieldGrid(cards);
   assert(labelBoxes.every(r=>JSON.stringify(r)===JSON.stringify(labelBoxes[0])),'Fact labels must have identical size and alignment');
   assert.match(await first.innerText(),/開パ|粘土質|水持ち 良い|確認用グループ/);
   assert.match(await card(ids[3]).innerText(),/休耕/);
   assert.match(await card(ids[3]).innerText(),/面積未設定/);
   assert.match(await card(ids[2]).locator('..').innerText(),/収穫済み/);
   const area=await page.locator('[data-field-active-area]').getAttribute('data-area-a');
   await page.locator('[data-field-search]').fill('開パ 下');
   const searchResults=await page.locator('.field-master-card:visible').evaluateAll(nodes=>nodes.map(el=>el.dataset.fieldSearchText));
   assert(searchResults.length>0&&searchResults.every(text=>text.includes('開パ 下')));
   assert(await first.isVisible());
   assert.equal(await page.locator('[data-field-active-area]').getAttribute('data-area-a'),area);
   await page.locator('[data-field-search]').fill('');
   for(const c of await page.locator('.field-wc').all()){
    const clipping=await c.locator('.field-hub-card-name,.field-master-row,.field-master-edit').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2).map(el=>{const s=getComputedStyle(el);return{text:el.textContent,w:el.clientWidth,sw:el.scrollWidth,h:el.clientHeight,sh:el.scrollHeight,font:s.font,whiteSpace:s.whiteSpace,wordBreak:s.wordBreak,overflowWrap:s.overflowWrap,lineBreak:s.lineBreak,letterSpacing:s.letterSpacing};}));
    if(clipping.length)await c.screenshot({path:path.join(os.tmpdir(),'rice-field-management-clipping-'+width+'.png')});
    assert.equal(clipping.length,0,JSON.stringify(clipping));
   }
   await first.scrollIntoViewIfNeeded();
   await article.screenshot({path:path.join(os.tmpdir(),'rice-field-management-card-'+width+'.png')});
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   await page.screenshot({path:path.join(os.tmpdir(),'rice-field-management-'+width+'.png')});
   await first.click();await page.locator('.field-hub-detail').waitFor();
   assert.equal(await page.locator('.field-hub-detail [data-rice-stage],.field-hub-now img').count(),0,'No stage image in the photo-free detail fixture');
   await page.locator('.field-hub-detail img').evaluateAll(nodes=>Promise.all(nodes.map(img=>img.decode())));
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   await page.screenshot({path:path.join(os.tmpdir(),'rice-field-detail-unified-'+width+'.png')});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Field detail must not overflow');
   assert.equal(await page.locator('.field-critical-water.mode-postHeading > p').count(),1,'Post-heading water context has one explanation, not near-duplicate paragraphs');
   const detailClipping=await page.locator('.field-hub-detail h3,.field-hub-master-grid small,.field-hub-master-grid b').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2).map(el=>el.textContent));
   assert.deepEqual(detailClipping,[],'Field detail labels and values must fit');
   assert.equal(await page.locator('.field-hub-back').isVisible(),false,'Only the global Back control is visible');
   await page.locator('[data-field-view="settings"]').click();await page.locator('.field-hub-settings').waitFor();
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   await page.screenshot({path:path.join(os.tmpdir(),'rice-field-settings-unified-'+width+'.png')});
   const sizes=await page.locator('.field-hub-settings :is(input,select,textarea):visible').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().height));
   assert(sizes.every(h=>h>=44),'Settings inputs retain touch target height');
   await page.locator('.field-hub-settings .form-section').evaluateAll(nodes=>nodes.forEach(el=>{el.open=true;}));
   const settingsClipping=await page.locator('.field-hub-settings label,.field-hub-settings summary').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2)).map(el=>el.textContent));
   assert.deepEqual(settingsClipping,[],'Expanded settings labels must not clip');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Expanded settings must not overflow');
   assert.equal(await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),saved,'Viewing detail/settings must not mutate data');
   await page.locator('#appBackButton').click();
   await page.locator('.field-hub-detail').waitFor();
   assert.equal(await page.locator('.field-hub-settings').count(),0,'Back from settings returns to detail before leaving the field');
   await page.locator('.nav-item[data-screen="fields"]:visible').click();
   await card(ids[0]).waitFor();
   await page.locator('[data-field-edit="'+ids[0]+'"]').click();
   await page.locator('.field-hub-settings[data-field-master-id="'+ids[0]+'"]').waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),saved,'Opening direct edit must not alter records');
   const district=page.locator('input[data-field-field="district"]');
   await district.fill('開パ・更新');await district.dispatchEvent('change');
   const updated=await page.evaluate(id=>RiceOS.state.field(id).district,ids[0]);assert.equal(updated,'開パ・更新');
   const nextSaved=await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));
   const before=JSON.parse(saved),after=JSON.parse(nextSaved);
   for(const key of ['fieldWorks','growthLogs','irrigations'])assert.deepEqual(after[key],before[key],'Editing master information must preserve '+key);
   saved=nextSaved;
   await page.locator('.nav-item[data-screen="fields"]:visible').click();
   await page.locator('[data-field-toggle="'+ids[0]+'"]').click();
   assert.match(await card(ids[0]).locator('..').innerText(),/開パ・更新/);
   for(const [index,name] of [[0,'normal'],[1,'long-name'],[2,'harvested'],[3,'fallow-missing']]){
    const item=card(ids[index]).locator('..');
    await item.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await item.screenshot({path:path.join(os.tmpdir(),'rice-field-management-'+name+'-'+width+'.png')});
    const edit=item.locator('[data-field-edit]');
    const hit=await edit.boundingBox(),visible=await edit.locator('span').boundingBox();
    assert(hit.height>=44&&visible.height<=30,'Compact edit surface must retain its touch target');
   }
   await card(ids[1]).click();
   await page.locator('.field-hub-detail').waitFor();
   assert.equal(await page.locator('.field-hub-detail-head h3').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Long detail names must wrap');
   await page.screenshot({path:path.join(os.tmpdir(),'rice-field-detail-long-'+width+'.png')});
   await page.locator('#appBackButton').click();
   await page.locator('.nav-item[data-screen="fields"]:visible').click();
   const groupId=await page.evaluate(id=>RiceOS.state.field(id).fieldGroupId,ids[0]);
   await page.locator('[data-field-group-filter]').selectOption(groupId);
   assert.equal(await page.locator('.field-master-card:visible').count(),ids.length);
   assert.equal(await page.locator('[data-field-active-area]').getAttribute('data-area-a'),area);
   await page.locator('[data-field-group-bulk="'+groupId+'"]').click();
   await page.locator('#screen-field-work.active').waitFor();
   const selected=await page.locator('#fwFields .select-card.selected').evaluateAll(nodes=>nodes.map(el=>el.dataset.id).sort());
   assert.deepEqual(selected,ids.slice().sort(),'Group bulk input must use exactly the master members');
   for(const screen of ['home','fields','calendar','annual','outlook','data']){
    await page.locator('.nav-item[data-screen="'+screen+'"]:visible').click();
    assert.equal(await page.locator('.nav-item:visible').count(),width<900?6:13);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,screen+' horizontal overflow');
   }
   await page.locator('.side-nav').screenshot({path:path.join(os.tmpdir(),'rice-watercolor-nav-'+width+'.png')});
   assert.equal(await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),saved);
   assert.deepEqual(errors,[]);console.log('PASS field management '+width+': no duplicated progress/weather, fixed data, search/global area, detail/direct edit, histories preserved and six tabs');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
