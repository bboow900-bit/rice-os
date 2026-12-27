"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: "block", acceptDownloads: true
  });
  try {
    const page = await context.newPage(), errors = [], dialogs = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", async dialog => {
      dialogs.push({ type: dialog.type(), message: dialog.message() });
      await dialog.dismiss();
    });
    await page.route("https://**/*", route => route.abort());
    await page.clock.setFixedTime(new Date("2026-06-18T03:00:00Z"));
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const s = RiceOS.state, fieldId = s.addField("動作確認用の圃場");
      if (!s.saveSchedule({ date: "2026-06-22", title: "水管理の確認", fieldIds: [fieldId] })) throw Error("Schedule fixture failed");
      s.mutate(d => { d.meta.lastJsonExportAt = "2026-06-12T03:00:00.000Z"; });
    });
    const snapshot = () => page.evaluate(() => ({
      current: localStorage.getItem(RiceOS.schema.STORE_KEY),
      backup: localStorage.getItem(RiceOS.schema.BACKUP_KEY),
      memory: JSON.stringify(RiceOS.state.data())
    }));
    const before = await snapshot();
    assert.ok(before.current && before.backup);
    const panel = page.locator("#systemSettingsPanel");
    const action = name => panel.locator(`[data-action="${name}"]`);
    const read = panel.locator("#dataImportOptions"), recovery = panel.locator("#dataRecoveryOptions");
    const mode = read.locator("#importMode");
    const shot = async name => {
      await page.locator("#toast").waitFor({ state: "hidden" });
      const anchor = name === "main" ? panel : name === "report" ? report : read;
      await anchor.evaluate((el, offset) => {
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset, behavior: "instant" });
      }, name === "main" ? 58 : 120);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal((await page.locator(".app-header").boundingBox()).y, 0, "Back button stays within header");
      await page.screenshot({ path: path.join(os.tmpdir(), `data-${name}${width}.png`), animations: "disabled" });
    };
    await page.locator('.nav-item[data-screen="data"]:visible').click();
    await page.locator('[data-action="open-system-settings"]').click();
    await panel.waitFor();
    assert.equal(await panel.locator("details[open]").count(), 0);
    assert.ok(await action("export-json").isVisible());
    await shot("main");

    await read.locator(":scope > summary").click();
    assert.equal(await mode.inputValue(), "inspect");
    assert.match(await read.innerText(), /記録は変わりません/);
    await shot("import");
    await read.locator(":scope > summary").click();
    await recovery.locator(":scope > summary").click();
    const warning = await recovery.innerText();
    assert.match(warning, /現在の記録が変わります/);
    assert.match(warning, /先にJSONで保存/);
    await shot("restore");
    assert.deepEqual(dialogs, []);
    for (const name of ["undo-last-save", "restore-backup"]) {
      await action(name).click();
      assert.equal(dialogs.length, 1);
      const dialog = dialogs.pop();
      assert.equal(dialog.type, "confirm");
      assert.match(dialog.message, /戻|復旧/);
      assert.deepEqual(await snapshot(), before, "Cancelled recovery must preserve current records and the backup");
    }
    await recovery.locator(":scope > summary").click();

    const [download] = await Promise.all([page.waitForEvent("download"), action("export-json").click()]);
    assert.match(download.suggestedFilename(), /\.json$/i);
    const file = await download.path();
    const backup = JSON.parse(await fs.readFile(file, "utf8"));
    const after = await snapshot();
    // Export records its timestamp. The actual farm records remain identical.
    const records = data => Object.fromEntries(Object.entries(data).filter(([, value]) => Array.isArray(value)));
    const expected = records(JSON.parse(before.current));
    assert.ok(expected.schedules.some(row => row.title === "水管理の確認"));
    assert.deepEqual(records(backup), expected);
    assert.deepEqual(records(JSON.parse(after.current)), expected);
    assert.deepEqual(records(JSON.parse(after.memory)), expected);

    await read.locator(":scope > summary").click();
    assert.equal(await mode.inputValue(), "inspect");
    await read.locator("#importFile").setInputFiles(file);
    await action("import-json").click();
    const report = read.locator("#dataImportReport");
    await report.waitFor();
    assert.match(await report.innerText(), /JSON検査結果/);
    assert.equal(await report.locator(".error").count(), 0);
    await shot("report");
    assert.deepEqual(await snapshot(), after, "Inspection must not write data");
    assert.deepEqual(dialogs, []);
    await mode.selectOption("replace");
    assert.match(await read.innerText(), /すべて置き換え/);
    await Promise.all([page.waitForEvent("dialog"), action("import-json").click()]);
    assert.equal(dialogs.length, 1);
    assert.match(dialogs[0].message, /完全に置き換え/);
    await read.locator(":scope > summary").click();
    await read.locator(":scope > summary").click();
    assert.equal(await mode.inputValue(), "inspect");
    await mode.selectOption("replace");
    await read.locator("#importFile").setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{broken") });
    assert.equal(await mode.inputValue(), "inspect");
    assert.equal(await report.isVisible(), false);
    await action("import-json").click();
    await report.waitFor();
    assert.match(await report.innerText(), /検査で問題/);
    assert.equal(dialogs.length, 1);
    await page.locator("#appBackButton").click();
    assert.ok(await page.locator('[data-action="open-system-settings"]').isVisible());
    assert.deepEqual(await snapshot(), after);
    assert.deepEqual(errors, []);
    console.log(`PASS data panel ${width}: warnings, cancelled recovery, downloaded JSON inspection and unchanged records`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
