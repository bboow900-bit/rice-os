"use strict";

const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block"
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => {
      if (dialog.type() === "confirm" && dialog.message().includes("削除")) return dialog.accept();
      errors.push(dialog.message());
      return dialog.dismiss();
    });
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const fixture = await page.evaluate(() => {
      const S = RiceOS.state;
      const group = S.addFieldGroup("アワー確認用");
      const fields = ["確認用 A", "確認用 B"].map(name => S.addField(name));
      for (const id of fields) S.updateField(id, { fieldGroupId: group });
      const machine = name => S.saveMachine({ name, category: "トラクター", model: "GM64", meterHours: "100" });
      const first = machine("確認用 1号"), second = machine("確認用 2号");
      const profile = S.saveTractorProfile({ machineId: second, name: "設定付き", workType: "autumnTillage", settings: {engineRpm: 1700} });
      return { group, fields, first, second, profile: profile.profileId };
    });
    assert.ok(fixture.first && fixture.second && fixture.profile);
    const tap = selector => page.locator(selector).tap();
    const open = async () => {
      await tap('.nav-item[data-screen="home"]:visible');
      await tap("[data-home-quick-record]");
      await tap('[data-sheet-add="work"]');
      await page.locator("#sheetTargetMode").selectOption("group");
      await page.locator("#sheetGroup").selectOption(fixture.group);
      await tap("#sheetOpenRecord");
      await page.locator("#screen-field-work.active").waitFor();
    };
    const status = () => page.evaluate(({first, second}) => {
      const S = RiceOS.state, works = S.data().fieldWorks;
      const estimates = [first, second].map(id => {
        const machine = S.machine(id);
        return RiceOS.workMeter.estimate(machine, works, machine.meterReading).hours;
      });
      const linked = works.filter(row => [first, second].includes(row.machineId));
      return { estimates, linked };
    }, fixture);
    const checkMeterScreen = async (id, total, label) => {
      await tap('.nav-item[data-screen="data"]:visible');
      await tap('#screen-data [data-jump-screen="machines"]');
      const row = page.locator(`[data-machine-open="${id}"]:visible`);
      assert.ok((await row.innerText()).includes(total + " h"));
      await row.tap();
      assert.equal(await page.locator("#gm .reading").innerText(), String(total));
      assert.ok((await page.locator("#gm .meterNow").innerText()).includes(label));
    };
    const workAction = async (id, action) => {
      await open();
      const button = page.locator(`[data-work-action="${action}"][data-id="${id}"]`);
      for (const section of await button.locator("xpath=ancestor::details").all()) {
        if (!await section.evaluate(el => el.open)) await section.locator(":scope > summary").tap();
      }
      await button.tap();
    };
    const save = async () => {
      await tap('#fieldWorkForm button[type="submit"]');
      assert.deepEqual(errors, []);
    };
    const picker = page.locator("#fwWorkMachineId");
    const hours = page.locator("#fwHours");
    await open();
    await page.locator("#fwName").selectOption("耕起");
    assert.equal(await picker.inputValue(), "");
    await picker.selectOption(fixture.first);
    await hours.fill("1時間30分");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual((await status()).estimates, [100, 100], "Draft must not affect an estimate");
    await save();
    const created = await status();
    assert.deepEqual(created.estimates, [101.5, 100]);
    assert.equal(created.linked.length, 1);
    const work = created.linked[0];
    assert.deepEqual(work.fieldIds.slice().sort(), fixture.fields.slice().sort());
    assert.equal(work.machineId, fixture.first);
    await page.reload({ waitUntil: "networkidle" });
    assert.deepEqual(await status(), created, "Machine, work and estimate survive reload");

    await checkMeterScreen(fixture.first, 101.5, "推定値");
    const edit = () => workAction(work.workId, "edit");
    await edit();
    assert.equal(await picker.inputValue(), fixture.first);
    await hours.fill("45分");
    await save();
    assert.deepEqual((await status()).estimates, [100.75, 100]);
    await edit();
    await hours.fill("");
    await save();
    assert.deepEqual((await status()).estimates, [100, 100], "Clearing hours removes the increment");
    await edit();
    await hours.fill("2時間");
    await picker.selectOption("");
    await save();
    assert.equal((await status()).linked.length, 0, "Clearing the machine unlinks the work");

    await edit();
    assert.equal(await picker.inputValue(), "");
    await page.locator("#fwTractorProfile").selectOption(fixture.profile);
    assert.equal(await picker.inputValue(), fixture.second);
    assert.equal(await picker.isDisabled(), true);
    await save();
    const withProfile = await status();
    assert.deepEqual(withProfile.estimates, [100, 102]);
    assert.equal(withProfile.linked[0].tractorSettingsSnapshot.machineId, fixture.second);
    await checkMeterScreen(fixture.second, 102, "推定値");
    await workAction(work.workId, "delete");
    assert.deepEqual(await status(), { estimates: [100, 100], linked: [] });
    await checkMeterScreen(fixture.second, 100, "実測値");
    assert.deepEqual(errors, []);
    // A tractor can also be used for a job without a settings profile.
    await open();
    await page.locator("#fwName").selectOption("草刈り");
    await tap('[data-work-mode-select="detail"]');
    assert.equal(await picker.isVisible(),true);
    await picker.selectOption(fixture.first);
    await tap('[data-work-mode-select="simple"]');
    assert.equal(await picker.isVisible(), true);
    assert.equal(await picker.inputValue(),fixture.first);
    await hours.fill("2時間");
    await save();
    await checkMeterScreen(fixture.first, 102, "推定値");
    const service = async measured => {
      await tap('#gm .btn[data-go=check]');
      await tap('#gm [value="starter"]');
      if (measured) {
        await page.fill("#gm [name=hours]", "103");
        await tap('#gm [name=measured]');
      }
      await tap('#gm [type=submit]');
      await page.waitForSelector("#gm .reading");
      return page.evaluate(id => {
        const m = RiceOS.state.machine(id);
        return { base: m.meterReading.hours, last: RiceOS.serviceBooks.get(m).records.at(-1).estimated };
      },fixture.first);
    };
    assert.deepEqual(await service(false), {base:100,last:true});
    assert.deepEqual(await service(true), {base:103,last:false});
    assert.deepEqual((await status()).estimates, [103,100]);
    assert.deepEqual(errors, []);
    console.log(`PASS work meter ${width}px: tractor selection, shared work, reload, edits, clearing, profile and deletion`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
