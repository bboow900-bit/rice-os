"use strict";
const assert = require("node:assert/strict"), path = require("node:path"), os = require("node:os");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async () => {
 const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE});
 try { for (const width of [360,390]) {
  const context = await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
  try {
   const page = await context.newPage(), errors = []; let accept = false;
   page.on("pageerror",error => errors.push(error.message)); page.on("dialog",dialog => accept ? dialog.accept() : dialog.dismiss());
   await page.route("https://**/*",route => route.abort()); await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const f = await page.evaluate(() => {
    const S = RiceOS.state, v = S.varieties()[0].varietyId, other = S.addVariety("QA other planting variety"), a = S.addField("QA planting A"), b = S.addField("QA planting B"), group = S.addFieldGroup("QA planting group");
    for (const id of [a,b]) S.updateField(id,{fieldGroupId:group,varietyId:v});
    S.updateVariety(v,{rowSpacing:"30cm",plantSpacing:"21cm",seedlingScrapeAmount:"旧かき取り4",transplanterSetting:"旧メモ：年度不明"});
    const machineId = S.saveMachine({category:"田植機",name:"QA existing planter",maker:"QA maker",model:"QA model"});
    const prior = S.saveTransplanterProfile({cropYear:2025,machineId,varietyId:v,name:"QA prior setting",settings:{rowSpacing:"29cm",plantSpacing:"16cm"},intent:"Prior intent",memo:"Prior memo"});
    if (!prior) throw Error("Core profile fixture failed");
    return {v,other,a,b,group,machineId,prior,date:RiceOS.utils.today(),year:"2026"};
   });
   const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
   const profiles = () => page.evaluate(() => RiceOS.state.transplanterProfilesFor({}));
   const master = async () => { await page.locator('.nav-item[data-screen="data"]:visible').click(); await page.locator('[data-jump-screen="transplanter-settings"]').click(); await page.locator("#screen-transplanter-settings.active").waitFor(); };
   const fillMemo = async value => { const sections = await page.locator("#fwMemo").locator("xpath=ancestor::details").all(); for (const section of sections) if (!await section.evaluate(el => el.open)) await section.locator(":scope > summary").click(); await page.locator("#fwMemo").fill(value); };
   const fail = on => page.evaluate(on => { if (on) { window.qaPlanterSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(key,value) { if (key === RiceOS.schema.STORE_KEY) throw Error("QA persistence failure"); return window.qaPlanterSetItem.call(this,key,value); }; } else { Storage.prototype.setItem = window.qaPlanterSetItem; delete window.qaPlanterSetItem; } },on);
   const shot = async name => { assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),false); const file = path.join(os.tmpdir(),`rice-transplanter-settings-${name}-${width}.png`); await page.screenshot({path:file}); console.log(file); };
   await master(); assert.equal(await page.locator('.nav-item:visible').count(),6); await page.locator("#tpsYear").selectOption(f.year); await page.locator("#tpsMachine").selectOption(f.machineId); await page.locator("#tpsVariety").selectOption(f.v);
   const baseline = await raw();
   await page.locator("[data-tps-new]").click(); await page.locator('#transplanterProfileForm [name="name"]').fill("QA annual standard"); await page.locator("#tps-rowSpacing").fill("30cm"); await page.locator("#tps-plantSpacing").fill("18cm"); await page.locator('#transplanterProfileForm [name="intent"]').fill("Recorded intent");
   await page.locator("#transplanterProfileForm .ts-details > summary").click(); await page.locator("#tps-depthCm").fill("2.8");
   await fail(true); await page.locator('#transplanterProfileForm button[type="submit"]').click(); assert.equal(await raw(),baseline); assert.equal(await page.locator("#tps-plantSpacing").inputValue(),"18cm"); await fail(false); await page.locator('#transplanterProfileForm button[type="submit"]').click();
   const standard = (await profiles()).find(row => row.name === "QA annual standard"); assert.ok(standard); assert.equal(standard.cropYear,2026);
   await page.locator(`[data-tps-open="${standard.profileId}"]`).click();
   await page.locator(`[data-tps-edit="${standard.profileId}"]`).click(); await page.locator("#tps-plantSpacing").fill("22cm"); const beforeCancel = await raw(); await page.locator("[data-tps-cancel]").click(); assert.equal(await raw(),beforeCancel);
   await page.locator("[data-tps-list]:visible").click();
   const copySection = page.locator("[data-tps-copy-previous]").locator("xpath=ancestor::details[1]"); await copySection.locator(":scope > summary").click();
   await page.locator("[data-tps-copy-previous]").click(); assert.equal(await raw(),beforeCancel); assert.equal(await page.locator("#tps-rowSpacing").inputValue(),"29cm"); await page.locator('#transplanterProfileForm button[type="submit"]').click();
   const copied = (await profiles()).find(row => row.name.includes("前年コピー")); assert.ok(copied); assert.notEqual(copied.profileId,f.prior.profileId); assert.equal(copied.cropYear,2026); assert.deepEqual((await profiles()).find(row => row.profileId === f.prior.profileId),f.prior);
   await page.locator("[data-tps-import]").locator("xpath=ancestor::details[1]").locator(":scope > summary").click(); await page.locator("[data-tps-import]").click(); assert.equal(await page.locator("#tps-plantSpacing").inputValue(),"21cm"); assert.match(await page.locator('#transplanterProfileForm [name="memo"]').inputValue(),/年度は不明/);
   const beforeImportCancel = await raw(); await page.locator("[data-tps-cancel]").click(); assert.equal(await raw(),beforeImportCancel);
   await page.locator("[data-tps-import]").locator("xpath=ancestor::details[1]").locator(":scope > summary").click(); await page.locator("[data-tps-import]").click(); await page.locator('#transplanterProfileForm button[type="submit"]').click(); assert.equal((await profiles()).filter(row => row.cropYear === 2026).length,3);
   const importRow = (await profiles()).find(row => row.name === "旧レシピ取込"); assert.equal(importRow.cropYear,2026); assert.equal(importRow.settings.seedlingScrapeAmount,"旧かき取り4");
   await page.locator(`[data-tps-open="${standard.profileId}"]`).click();
   await page.locator(`[data-tps-copy="${standard.profileId}"]`).click(); await page.locator('#transplanterProfileForm [name="name"]').fill("QA disposable copy"); await page.locator('#transplanterProfileForm button[type="submit"]').click(); const disposable = (await profiles()).find(row => row.name === "QA disposable copy"); assert.ok(disposable);
   await page.locator("[data-tps-list]:visible").click();
   await page.locator(`[data-tps-open="${disposable.profileId}"]`).click();
   const beforeDeleteCancel = await raw(); await page.locator(`[data-tps-delete="${disposable.profileId}"]`).click(); assert.equal(await raw(),beforeDeleteCancel); accept = true; await page.locator(`[data-tps-delete="${disposable.profileId}"]`).click(); accept = false;
   await page.locator("#tpsProfiles").scrollIntoViewIfNeeded(); await shot("master");
   await page.locator('.nav-item[data-screen="home"]:visible').click(); await page.locator("[data-home-quick-record]").click(); await page.locator('[data-sheet-add="work"]').click(); await page.locator("#sheetTargetMode").selectOption("group"); await page.locator("#sheetGroup").selectOption(f.group); await page.locator("#sheetOpenRecord").click(); await page.locator("#screen-field-work.active").waitFor();
   await page.locator("#fwName").selectOption("田植え"); await page.locator("#fwCropYear").fill(f.year); await page.locator("#fwTransplanterProfile").selectOption(standard.profileId); assert.equal(await page.locator("#fwTransplanter-plantSpacing").inputValue(),"18cm"); await page.locator("#fwTransplanter-plantSpacing").fill("17cm"); await fillMemo("QA planting frozen snapshot");
   await page.locator("#fwTransplanterProfile").scrollIntoViewIfNeeded(); await shot("work"); const beforeWorkFail = await raw(); await fail(true); await page.locator('#fieldWorkForm button[type="submit"]').click(); assert.equal(await raw(),beforeWorkFail); assert.equal(await page.locator("#fwTransplanter-plantSpacing").inputValue(),"17cm"); await fail(false); await page.locator('#fieldWorkForm button[type="submit"]').click();
   const work = await page.evaluate(() => RiceOS.state.data().fieldWorks.find(row => row.memo === "QA planting frozen snapshot")); assert.ok(work); assert.deepEqual(work.fieldIds.slice().sort(),[f.a,f.b].sort()); assert.equal(work.transplanterSettingsSnapshot.cropYear,2026); assert.equal(work.transplanterSettingsSnapshot.settings.plantSpacing,"17cm"); const snapshot = JSON.stringify(work.transplanterSettingsSnapshot);
   await master(); await page.locator(`[data-tps-open="${standard.profileId}"]`).click(); await page.locator(`[data-tps-edit="${standard.profileId}"]`).click(); await page.locator("#tps-plantSpacing").fill("25cm"); await page.locator('#transplanterProfileForm button[type="submit"]').click(); assert.equal(await page.evaluate(id => RiceOS.state.data().fieldWorks.find(row => row.workId === id).transplanterSettingsSnapshot.settings.plantSpacing,work.workId),"17cm");
   const beforeDeleteFail = await raw(); await fail(true); accept = true; await page.locator(`[data-tps-delete="${standard.profileId}"]:visible`).click(); accept = false; assert.equal(await raw(),beforeDeleteFail); assert.match(await page.locator("#tpsError").innerText(),/削除できません/); await fail(false); accept = true; await page.locator(`[data-tps-delete="${standard.profileId}"]:visible`).click(); accept = false;
   await page.locator('.nav-item[data-screen="annual"]:visible').click(); await page.locator("#annualYear").selectOption(f.year); await page.locator(`[data-annual-open-field="${f.a}"]`).click(); await page.locator(`[data-annual-record-open-kind="fieldWork"][data-annual-record-open-id="${work.workId}"]`).click(); await page.locator(".annual-record-detail").waitFor(); assert.match(await page.locator(".annual-record-detail").innerText(),/17cm/); assert.equal((await page.locator(".annual-record-detail").innerText()).includes("25cm"),false); await page.locator(".annual-record-detail-row").filter({hasText:"株間"}).first().scrollIntoViewIfNeeded(); await shot("annual");
   await page.evaluate(id => { RiceOS.app.openInput("field-work","annual"); RiceOS.screens.fieldWork.editWork(id); },work.workId); assert.equal(await page.locator("#fwTransplanter-plantSpacing").inputValue(),"17cm"); const beforeEditCancel = await raw(); await page.locator("#fwTransplanter-plantSpacing").fill("19cm"); await page.locator('[data-action="reset-field-work"]').click(); assert.equal(await raw(),beforeEditCancel);
   await page.evaluate(({id,other,a,b}) => { for (const fieldId of [a,b]) RiceOS.state.updateField(fieldId,{varietyId:other}); RiceOS.screens.fieldWork.editWork(id); },{id:work.workId,other:f.other,a:f.a,b:f.b});
   await fillMemo("QA historical planting memo only"); await page.locator('#fieldWorkForm button[type="submit"]').click(); const edited = await page.evaluate(id => RiceOS.state.data().fieldWorks.find(row => row.workId === id),work.workId); assert.equal(JSON.stringify(edited.transplanterSettingsSnapshot),snapshot); assert.equal(edited.workId,work.workId);
   await page.evaluate(row => { if (!RiceOS.state.saveFieldWork({...row,workName:"田植"})) throw Error("Alias fixture failed"); },edited);
   const aliasEdit = page.locator(`[data-work-action="edit"][data-id="${work.workId}"]`); for (const section of await aliasEdit.locator("xpath=ancestor::details").all()) if (!await section.evaluate(el => el.open)) await section.locator(":scope > summary").click(); await aliasEdit.click(); assert.equal(await page.locator("#fwName").inputValue(),"田植"); assert.equal(await page.locator("#fwTransplanter-plantSpacing").inputValue(),"17cm"); await fillMemo("QA alias memo"); await page.locator('#fieldWorkForm button[type="submit"]').click(); assert.equal(await page.evaluate(id => JSON.stringify(RiceOS.state.data().fieldWorks.find(row => row.workId === id).transplanterSettingsSnapshot),work.workId),snapshot);
   const beforeReload = await raw(); await page.reload({waitUntil:"networkidle"}); assert.equal(await raw(),beforeReload); assert.deepEqual(errors,[]); console.log(`PASS transplanter settings ${width}`);
  } finally { await context.close(); }
 }} finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
