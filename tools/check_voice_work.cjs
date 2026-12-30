"use strict";
const assert = require("node:assert/strict");
const os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const speech = "今日、朝8時から11時まで、1番と2番の田んぼをGM64で代かきした";
async function check(browser, width) {
  const context = await browser.newContext({
    viewport: {width, height:844}, isMobile:true, hasTouch:true, timezoneId:"Asia/Tokyo",
    locale:"ja-JP", serviceWorkers:"block"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => {
      if (d.type() === "confirm") return d.accept();
      errors.push(d.message());
      return d.dismiss();
    });
    await page.route("https://**/*", r => r.abort());
    await page.clock.setFixedTime(new Date("2026-05-12T04:00:00Z"));
    // Simulate the browser's recognition events only. Real app routing, parser,
    // data storage, confirmation, and work-meter calculation are all exercised.
    await page.addInitScript(() => {
      class Recognition extends EventTarget {
        emit(type, extra = {}) {
          const event = Object.assign(new Event(type), extra);
          this.dispatchEvent(event);
          this["on" + type]?.(event);
        }
        start() {
          window.recognition = this;
          this.emit("start");
        }
        say(transcript, isFinal) {
          const result = Object.assign([{transcript, confidence:0.98}], {isFinal});
          this.emit("result", {resultIndex:0, results:[result]});
        }
        stop() {
          this.stopped = true;
          queueMicrotask(() => this.emit("end"));
        }
        abort() { this.stop(); }
      }
      window.SpeechRecognition = window.webkitSpeechRecognition = Recognition;
    });
    await page.goto("http://127.0.0.1:4182/index.html", {waitUntil:"load"});
    const fixture = await page.evaluate(() => {
      const S = RiceOS.state, group = S.addFieldGroup("音声テスト");
      const fields = ["1番","2番","11番"].map(name => S.addField(name));
      for (const id of fields) S.updateField(id, {fieldGroupId:group,varietyId:S.varieties()[0].varietyId});
      const machine = S.saveMachine({category:"トラクター", name:"トラクター", model:"GM64", meterHours:"1850"});
      return {group, fields, machine};
    });
    assert.ok(fixture.machine && fixture.group && fixture.fields.every(Boolean));
    const tap = selector => page.locator(selector).tap();
    const dialog = page.locator("#voice-work[open]");
    const action = name => dialog.locator("[data-voice=" + name + "]").tap();
    const stored = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
    const result = () => page.evaluate(id => {
      const R = RiceOS, m = R.state.machine(id), works = R.state.data().fieldWorks;
      const estimate = R.workMeter.estimate(m, works, m.meterReading);
      return {
        estimate, rows: works.map(w => [w.date, w.workName, w.fieldIds.slice().sort(), w.machineId, w.hours, w.totalHours, w.timeAccounting])
      };
    }, fixture.machine);
    const shot = async label => {
      await page.locator("#toast").waitFor({state:"hidden"});
      assert.ok(await page.evaluate(() => {
        const panel = document.querySelector("#voice-work[open]");
        return document.documentElement.scrollWidth <= innerWidth && (!panel || panel.scrollWidth <= panel.clientWidth);
      }), "Horizontal overflow on " + label);
      // Wait for Chromium to fade out its transient blue tap highlight.
      await page.waitForTimeout(350);
      await page.screenshot({path:path.join(os.tmpdir(), "voice-" + label + "-" + width + ".png"), animations:"disabled"});
    };
    // Exercise the real common launcher from every primary screen, without
    // entering the work editor or changing the persisted farm records.
    const launcher = page.locator(".app-header #voiceWorkOpen");
    await launcher.waitFor();
    assert.equal(await page.locator("#screen-field-work #voiceWorkOpen").count(),0);
    for (const screen of ["fields","calendar","annual","outlook","data","home"]) {
      await tap('.nav-item[data-screen="'+screen+'"]:visible');
      const origin = page.locator("#screen-"+screen+".active");
      await origin.waitFor();
      const originalData = await stored();
      if (screen==="home" || screen==="data") await shot(screen);
      await launcher.tap();
      await dialog.waitFor();
      assert.ok(await origin.isVisible(),screen);
      assert.equal(await page.evaluate(()=>window.recognition.lang),"ja-JP");
      if (screen==="annual") {
        await page.evaluate(()=>{
          window.recognition.say("昨日の代かきは何時間？",true);
          window.recognition.emit("end");
        });
        await shot("inquiry");
        assert.equal(await dialog.locator("[data-voice=apply]").count(),0,"A question must not become a work entry");
      }
      await action("cancel");
      await dialog.waitFor({state:"hidden"});
      assert.ok(await origin.isVisible(),screen);
      assert.equal(await stored(),originalData,screen+" must remain unchanged");
    }
    console.log("PASS voice assistant",width,"six screens, inquiry, cancellation, original screen and data preserved");
    await tap('[data-home-quick-record]');
    await shot("sheet");
    const snapshot = await stored();
    await page.evaluate(() => {
      window.testRecognition = window.SpeechRecognition;
      window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    });
    await tap("#sheetVoiceWorkOpen");
    await dialog.waitFor();
    assert.ok(await dialog.locator("#voice-text").isEditable());
    await action("cancel");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await stored(), snapshot);
    await page.evaluate(() => { window.SpeechRecognition = window.webkitSpeechRecognition = window.testRecognition; });
    await tap('[data-sheet-add="work"]');
    await page.locator("#sheetTargetMode").selectOption("group");
    await page.locator("#sheetGroup").selectOption(fixture.group);
    await tap("#sheetOpenRecord");
    await page.locator("#voiceWorkOpen").waitFor();
    await page.evaluate(() => scrollTo({top:0,behavior:"instant"}));
    await shot("input");
    await page.evaluate(()=>{
      const memo=document.querySelector("#fwMemo");
      memo.value="手入力の下書き";
      memo.dispatchEvent(new Event("input",{bubbles:true}));
    });
    const before = await stored();
    assert.ok(before);
    const initial = await result();
    assert.deepEqual(initial, {estimate:{hours:1850,minutes:0},rows:[]});
    await tap("#voiceWorkOpen");
    await dialog.waitFor();
    await action("cancel");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await page.evaluate(() => window.recognition.stopped), true);
    await page.evaluate(text => window.recognition.say(text, true), speech);
    assert.equal(await dialog.count(), 0, "A late result reopened a cancelled draft");
    assert.equal(await stored(), before);

    // A denied microphone must not prevent reviewing a transcript from keyboard dictation.
    await tap("#voiceWorkOpen");
    await page.evaluate(() => {
      window.recognition.emit("error", {error:"not-allowed"});
      window.recognition.emit("end");
    });
    await dialog.locator("#voice-text").fill("今日、1番の田んぼをGM64で代かきした");
    await shot("fallback");
    await action("review");
    await dialog.locator("[data-voice=apply]").waitFor();
    assert.ok(await dialog.locator("[data-voice=apply]").isDisabled());
    await shot("question");
    await action("add");
    await page.evaluate(() => {
      window.recognition.say("2時間", true);
      window.recognition.emit("end");
    });
    assert.equal(await dialog.locator("[name=minutes]").inputValue(), "120");
    assert.equal(await dialog.locator("[name=work]").inputValue(), "代かき");
    assert.ok(await dialog.locator("[data-voice=apply]").isEnabled());
    await dialog.locator("[data-voice-time] > summary").tap();
    await dialog.locator("[name=minutes]").fill("45");
    assert.equal(await dialog.locator("#vw-total").innerText(), "45分");
    await shot("edit");
    await action("close");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await stored(), before);
    assert.deepEqual(await result(), initial);

    await tap("#voiceWorkOpen");
    assert.equal(await page.evaluate(() => window.recognition.lang), "ja-JP");
    await page.evaluate(text => window.recognition.say(text, false), speech);
    await shot("listening");
    await page.evaluate(text => window.recognition.say(text, true), speech);
    await action("stop");
    await dialog.locator("[data-voice=apply]").waitFor();
    await shot("review");
    assert.match(await dialog.locator("#vw-meter").innerText(), /＋3時間[\s\S]*2圃場合わせて1回だけ加算/);
    const expected = fixture.fields.slice(0,2).sort();
    assert.equal(await dialog.locator("[name=date]").inputValue(), "2026-05-12");
    assert.equal(await dialog.locator("[name=work]").inputValue(), "代かき");
    assert.equal(await dialog.locator("[name=machineId]").inputValue(), fixture.machine);
    assert.deepEqual(await dialog.locator("[name=fieldId]:checked").evaluateAll(list => list.map(e => e.value).sort()), expected);
    assert.equal(await dialog.locator("[name=start]").inputValue(), "08:00");
    assert.equal(await dialog.locator("[name=end]").inputValue(), "11:00");
    assert.equal(await stored(), before);
    assert.deepEqual(await result(), initial);
    // A failed write must leave the reviewed draft intact for a retry.
    await page.evaluate(()=>{
      const S=RiceOS.state, original=S.saveFieldWork;
      S.saveFieldWork=()=>{ S.saveFieldWork=original; return null; };
    });
    await action("apply");
    assert.ok(await dialog.isVisible());
    assert.ok(await dialog.locator("[data-voice=apply]").isEnabled());
    assert.equal(await stored(),before);
    await action("apply");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await page.inputValue("#fwMemo"),"手入力の下書き");
    assert.ok(!(await stored()).includes("手入力の下書き"));
    const saved = await result();
    assert.deepEqual(saved, {estimate:{hours:1853,minutes:180},rows:[["2026-05-12","代かき",expected,fixture.machine,"3時間","3時間","shared"]]});
    assert.ok(!(await stored()).includes(speech), "The raw transcript was persisted");
    await page.reload({waitUntil:"load"});
    assert.deepEqual(await result(), saved);
    assert.deepEqual(errors, []);
    console.log("PASS voice work", width, "cancel, late event, denied microphone, review, two fields, single meter increment, reload");
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_EXE});
  try { for (const width of [360,390]) await check(browser,width); }
  finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
