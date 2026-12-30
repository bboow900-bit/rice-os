"use strict";
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    const errors = [];
    const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:"ja-JP",timezoneId:"Asia/Tokyo"});
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => {errors.push(d.message());return d.dismiss();});
    await page.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = undefined; });
    await page.route("https://**/*", r=>r.abort());
    await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload({waitUntil:"load"});
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
    const fixture = await page.evaluate(()=>{
      const S = RiceOS.state;
      return {
        field:S.addField("3番"),
        machine:S.saveMachine({name:"収穫用",model:"SR75",category:"コンバイン",meterHours:"150"})
      };
    });
    const tap = selector => page.locator(selector).tap();
    await tap(".app-header #voiceWorkOpen");
    assert.ok(await page.locator("#voice-text").isEditable());
    await tap("[data-voice=cancel]");
    await page.locator("#voice-work").waitFor({state:"detached"});
    assert.ok(await page.locator("#screen-home.active").isVisible());
    await tap("[data-home-quick-record]");
    await page.locator("#toast").waitFor({state:"hidden"});
    await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(),"voice-sheet-390.png")});
    await tap("#sheetVoiceWorkOpen");
    await page.locator("#voice-text").fill("今日3番でSR75を使って1時間半稲刈り");
    await tap("[data-voice=review]");
    const submit = page.locator("[data-voice=apply]");
    assert.ok(await submit.isDisabled());
    await page.locator("[data-voice-harvest]").selectOption("partial");
    await page.screenshot({path:require("node:path").join(require("node:os").tmpdir(),"voice-harvest-390.png")});
    assert.ok(await submit.isEnabled());
    assert.equal(await page.evaluate(()=>RiceOS.state.data().fieldWorks.length),0);
    await submit.tap();
    await page.locator("#voice-work").waitFor({state:"detached"});
    await page.locator("#dateSheet").waitFor({state:"hidden"});
    await page.reload({waitUntil:"load"});
    const result = await page.evaluate(({field,machine})=>{
      const R=RiceOS, works=R.state.data().fieldWorks, m=R.state.machine(machine);
      const w=works[0];
      const inspection=R.storage.inspectJsonText(JSON.stringify(R.state.data()),R.state.data());
      return [works.length,w.workName,w.fieldIds,w.machineId,w.harvestStatusByField[field],
        R.workMeter.estimate(m,works,m.meterReading).minutes,inspection.ok];
    },fixture);
    assert.deepEqual(result,[1,"稲刈り",[fixture.field],fixture.machine,"partial",90,true]);
    assert.deepEqual(errors,[]);
    console.log("PASS offline: sheet entry, unsupported speech, manual transcript, partial harvest, meter, reload, JSON validation");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
