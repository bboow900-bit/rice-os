"use strict";
const assert=require("node:assert/strict");
const {chromium}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390]) {
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];let approve=false;
   page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>approve?d.accept():d.dismiss());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const f=await page.evaluate(()=>{
    const S=RiceOS.state,H=RiceOS.herbicide,group=S.addFieldGroup("保存確認グループ"),ids=[S.addField("保存確認A"),S.addField("保存確認B")];
    ids.forEach(id=>S.updateField(id,{fieldGroupId:group}));
    const make=name=>H.saveProgram({name,reviewYears:3,steps:[{category:"初期剤",materialName:name+"の資材",plannedTiming:"登録時期",purpose:"保存確認"}]}).programId;
    return {group,ids,first:make("保存確認体系A"),second:make("保存確認体系B")};
   });
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="herbicide"]').click();
   await page.locator(`[data-h-detail="${f.first}"]`).click();await page.locator('[data-h-assign]').click();
   await page.locator('#herbicideAssignmentForm [name="year"]').fill("2026");
   await page.locator('#herbicideAssignTarget').selectOption(`group:${f.group}`);
   await page.locator('#herbicideAssignmentForm [type="submit"]').click();
   assert.equal(await page.locator('[data-h-program-detail]').getAttribute('data-h-program-detail'),f.first);
   const assignments=()=>page.evaluate(ids=>RiceOS.herbicide.assignments().filter(a=>ids.includes(a.fieldId)),f.ids);
   const initial=await assignments();assert.equal(initial.length,2);assert.ok(initial.every(a=>a.active!==false));
   await page.locator('[data-h-assign]').click();await page.locator('#herbicideAssignProgram').selectOption(f.second);
   await page.locator('#herbicideAssignmentForm [name="year"]').fill("2026");
   await page.locator('#herbicideAssignTarget').selectOption(`group:${f.group}`);
   const before=await raw();await page.locator('#herbicideAssignmentForm [type="submit"]').click();
   assert.equal(await raw(),before);assert.equal(await page.locator('#herbicideAssignmentForm').count(),1);
   approve=true;await page.locator('#herbicideAssignmentForm [type="submit"]').click();approve=false;
   const replaced=await assignments();assert.equal(replaced.length,4);assert.equal(replaced.filter(a=>a.active!==false).length,2);
   assert.deepEqual(replaced.filter(a=>a.programId===f.first).map(a=>a.steps),initial.map(a=>a.steps));
   await page.locator('[data-h-edit-secondary]').click();await page.locator('#herbicideProgramForm [name="name"]').fill("編集保存後の体系B");
   await page.evaluate(()=>{window.restoreHerbicideSave=RiceOS.herbicide.saveProgram;RiceOS.herbicide.saveProgram=()=>null;});
   const beforeFail=await raw();await page.locator('#herbicideProgramForm [type="submit"]').click();
   assert.match(await page.locator('#herbicideProgramForm .hm-error').textContent(),/保存できません/);
   assert.equal(await page.locator('#herbicideProgramForm [name="name"]').inputValue(),"編集保存後の体系B");assert.equal(await raw(),beforeFail);
   await page.evaluate(()=>{RiceOS.herbicide.saveProgram=window.restoreHerbicideSave;delete window.restoreHerbicideSave;});
   await page.locator('#herbicideProgramForm [type="submit"]').click();assert.match(await page.locator('.hm-header h1').textContent(),/編集保存後/);
   assert.deepEqual(await assignments(),replaced,"Editing the master must not rewrite assigned snapshots");
   assert.deepEqual(errors,[]);console.log(`PASS herbicide recipe saves ${width}: two-field group save, replacement reject/accept, save failure keeps input, retry and historical snapshots`);
  } finally {await context.close();}
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
