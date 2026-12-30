"use strict";

const assert = require("node:assert/strict");
const os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: true, hasTouch: true,
    locale: "ja-JP", timezoneId: "Asia/Tokyo", serviceWorkers: "block"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", dialog => {
      if (dialog.type() === "confirm" && dialog.message().includes("削除")) return dialog.accept();
      errors.push(dialog.message());
      return dialog.dismiss();
    });
    await page.route("https://**/*", route => route.abort());
    await page.clock.setFixedTime(new Date("2026-05-14T00:00:00Z"));
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "load" });
    const fixture = await page.evaluate(() => {
      const S = RiceOS.state, group = S.addFieldGroup("機械連携試験");
      const fields = ["田んぼA", "田んぼB"].map(name => S.addField(name));
      const varietyId = S.varieties()[0].varietyId;
      for (const id of fields) S.updateField(id, {fieldGroupId: group, varietyId});
      const add = (category, name, meterHours) => S.saveMachine({category, name, meterHours, model: {"コンバイン":"SR75","田植機":"NSU65","トラクター":"GM64"}[category]});
      const planter = add("田植機", "田植機1号", "200");
      const second = add("田植機", "田植機2号", "400");
      const combine = add("コンバイン", "コンバイン1号", "600");
      const tractor = add("トラクター", "トラクター1号", "800");
      const profile = S.saveTransplanterProfile({name: "2号機の設定", cropYear: S.defaultCropYear(),
        machineId: second, varietyId, settings: {plantSpacing:"18cm"}});
      return {group, fields, planter, second, combine, tractor, profile:profile.profileId};
    });
    const {group, fields, planter, second, combine, tractor, profile} = fixture;
    assert.ok(group && planter && second && combine && tractor && profile);
    const tap = selector => page.locator(selector).tap();
    const name = page.locator("#fwName"), machine = page.locator("#fwWorkMachineId");
    const hours = page.locator("#fwHours");
    const open = async () => {
      await tap('.nav-item[data-screen="home"]:visible');
      await tap("[data-home-quick-record]");
      await tap('[data-sheet-add="work"]');
      await page.locator("#sheetTargetMode").selectOption("group");
      await page.locator("#sheetGroup").selectOption(group);
      await tap("#sheetOpenRecord");
      await page.locator("#screen-field-work.active").waitFor();
    };
    const action = async (id, type) => {
      await open();
      const button = page.locator(`[data-work-action="${type}"][data-id="${id}"]`);
      for (const section of await button.locator("xpath=ancestor::details").all()) {
        if (!await section.evaluate(el => el.open)) await section.locator(":scope > summary").tap();
      }
      await button.tap();
    };
    const state = () => page.evaluate(({fields, planter, second, combine, tractor}) => {
      const S = RiceOS.state, works = S.data().fieldWorks;
      const estimates = [planter, second, combine, tractor].map(id => {
        const m = S.machine(id);
        const estimate=RiceOS.workMeter.estimate(m, works, m.meterReading).hours;
        if (!RiceOS.serviceCenter.enabled(m) || RiceOS.serviceCenter.details(m).hours!==estimate) throw Error("整備画面の積算不一致");
        return estimate;
      });
      const rows = works.filter(w => w.fieldIds?.includes(fields[0])).map(w => ({
        id:w.workId, fields:w.fieldIds.slice().sort(), machine:w.machineId, harvest:w.harvestStatusByField,
        profile:w.transplanterSettingsSnapshot?.machineId
      }));
      return { estimates, rows };
    }, fixture);
    const save = async () => {
      await tap('#fieldWorkForm button[type="submit"]');
      assert.deepEqual(errors, []);
      return state();
    };
    const checkOptions = async ids => {
      assert.equal(await machine.count(), 1);
      assert.equal(await machine.isVisible(), true);
      assert.equal(await machine.inputValue(), "");
      assert.deepEqual(await machine.evaluate(el => [...el.options].map(o => o.value).filter(Boolean).sort()), ids.slice().sort());
    };
    const shot = async label => {
      await page.locator("#toast").waitFor({state:"hidden"});
      await machine.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({path:path.join(os.tmpdir(), `fleet-work-${label}-${width}.png`), animations:"disabled"});
    };

    await open();
    await name.selectOption("田植え");
    await checkOptions([planter, second]);
    await machine.selectOption(planter);
    await name.selectOption("稲刈り");
    await checkOptions([combine]);
    await machine.selectOption(combine);
    await name.selectOption("田植え");
    await checkOptions([planter, second]);
    await machine.selectOption(planter);
    await hours.fill("1時間30分");
    await shot("plant");
    assert.deepEqual((await state()).estimates, [200,400,600,800]);
    const planted = await save();
    assert.deepEqual(planted.estimates, [201.5,400,600,800]);
    assert.equal(planted.rows.length, 1);
    const planting = planted.rows[0];
    assert.deepEqual(planting.fields, fields.slice().sort());
    assert.equal(planting.machine, planter);

    await action(planting.id,"edit");
    assert.equal(await machine.inputValue(), planter);
    await page.locator("#fwTransplanterProfile").selectOption(profile);
    assert.equal(await machine.inputValue(), second);
    await hours.fill("45分");
    const edited = await save();
    assert.deepEqual(edited.estimates, [200,400.75,600,800]);
    assert.equal(edited.rows[0].profile,second);
    assert.equal(edited.rows[0].id,planting.id);

    await open();
    await name.selectOption("稲刈り");
    await checkOptions([combine]);
    await machine.selectOption(combine);
    await hours.fill("2時間");
    await shot("harvest");
    const statuses = {[fields[0]]:"complete", [fields[1]]:"partial"};
    for (const id of fields) await page.locator(`[data-harvest-field="${id}"][value="${statuses[id]}"]`).check();
    const harvested = await save();
    assert.deepEqual(harvested.estimates, [200,400.75,602,800]);
    assert.equal(harvested.rows.length,2);
    const harvest = harvested.rows.find(r => r.machine === combine);
    assert.deepEqual(harvest.harvest,statuses);
    await page.reload({waitUntil:"load"});
    assert.deepEqual(await state(), harvested);

    await action(harvest.id,"edit");
    assert.equal(await machine.inputValue(), combine);
    await hours.fill("30分");
    const corrected = await save();
    assert.deepEqual(corrected.estimates, [200,400.75,600.5,800]);
    assert.deepEqual(corrected.rows.find(r => r.id === harvest.id).harvest,statuses);
    await action(harvest.id,"edit");
    await machine.selectOption("");
    const cleared = await save();
    assert.deepEqual(cleared.estimates, [200,400.75,600,800]);
    assert.equal(cleared.rows.find(r => r.id === harvest.id).machine,"");
    await action(planting.id,"delete");
    assert.deepEqual((await state()).estimates, [200,400,600,800]);
    assert.deepEqual(errors, []);
    console.log(`PASS fleet work ${width}px: category switch, group totals, profile, harvest status, reload, correction, unlink and deletion`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROME_EXE });
  try { for (const width of [360,390]) await check(browser, width); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
