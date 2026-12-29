"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function offlinePage(browser, errors) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    timezoneId: "Asia/Tokyo", acceptDownloads: true
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => {
    if (dialog.type() === "confirm" && /完全に置き換え|同じIDではない/.test(dialog.message())) return dialog.accept();
    errors.push(dialog.message());
    return dialog.dismiss();
  });
  await page.route("https://**/*", route => route.abort());
  await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const paths = await page.evaluate(async () => {
    const cache = await caches.open("rice-karte-" + RiceOS.schema.APP_VERSION.replace("_ver", "-"));
    return (await cache.keys()).map(req => new URL(req.url).pathname);
  });
  for (const asset of ["css/service-center.css", "js/core/work-meter.js", "js/core/service-plan.js",
    "js/core/service-books.js", "js/screens/service-costs.js", "js/screens/service-center.js"]) {
    assert.ok(paths.includes("/assets/" + asset), "Missing offline asset: " + asset);
  }
  await context.setOffline(true);
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => !!window.RiceOS?.app && !!navigator.serviceWorker.controller);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  return page;
}

async function dataPanel(page) {
  await page.locator('.nav-item[data-screen="data"]:visible').tap();
  await page.locator('[data-action="open-system-settings"]').tap();
}

async function openMachine(page, id) {
  await page.locator('.nav-item[data-screen="data"]:visible').tap();
  await page.locator('#screen-data [data-jump-screen="machines"]').tap();
  await page.locator(`[data-machine-open="${id}"]`).tap();
  await page.locator('#gm [data-go="meter"]:visible').waitFor();
}

async function readBook(page, id) {
  return page.evaluate(async id => {
    const machine = RiceOS.state.machine(id);
    await RiceOS.serviceBooks.prepare([machine]);
    return RiceOS.serviceBooks.get(machine);
  }, id);
}

async function checkHistory(page, id, expected) {
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => !!window.RiceOS?.app && !!navigator.serviceWorker.controller);
  assert.deepEqual(await readBook(page, id), expected);
  await openMachine(page, id);
  await page.locator('#gm [data-go="history"]:visible').tap();
  const row = page.locator("#gm [data-history]");
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /オフライン記録/);
  assert.match(await row.innerText(), /3250円/);
  await row.locator("img").evaluate(image => { image.loading = "eager"; return image.decode(); });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  const errors = [];
  try {
    const source = await offlinePage(browser, errors);
    const id = await source.evaluate(() => RiceOS.state.saveMachine({
      name: "整備復元テスト", maker: "クボタ", category: "トラクター", model: "GM64", meterHours: "800"
    }));
    assert.ok(id);
    await openMachine(source, id);
    await source.locator('#gm [data-go="check"]:visible').tap();
    const form = source.locator("form[data-gm-form]:visible");
    await form.locator('[name="task"][value="engine-oil"]').check();
    await form.locator("summary").filter({ hasText: "時刻・費用" }).tap();
    await form.locator('[name="memo"]').fill("オフライン記録");
    await form.locator('[name="cost-oil"]').fill("3250");
    await form.locator('[name="before"]').setInputFiles({
      name: "sample.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1kAAAAASUVORK5CYII=", "base64")
    });
    await form.locator('[type="submit"]').tap();
    await source.locator('#gm [data-go="meter"]:visible').waitFor();
    const original = await readBook(source, id);
    assert.equal(original.records.length, 1);
    assert.ok(original.photos[original.records[0].before]);
    await checkHistory(source, id, original);
    await dataPanel(source);
    const [download] = await Promise.all([source.waitForEvent("download"), source.locator('[data-action="export-json"]').tap()]);
    const buffer = await fs.readFile(await download.path());
    const json = JSON.parse(buffer);
    assert.deepEqual(json.serviceBooks, [original]);
    const originalKey = json.machines.find(m => m.machineId === id).serviceKey;
    assert.ok(originalKey);
    await source.context().close();

    const target = await offlinePage(browser, errors);
    assert.equal(await target.evaluate(id => RiceOS.state.machine(id), id), null);
    for (const mode of ["replace", "merge"]) {
      await dataPanel(target);
      await target.locator("#dataImportOptions > summary").tap();
      await target.locator("#importFile").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer });
      const submit = target.locator('[data-action="import-json"]');
      await submit.tap();
      const report = target.locator("#dataImportReport");
      await report.waitFor();
      assert.match(await report.innerText(), /JSON検査結果/);
      assert.match(await report.innerText(), /整備台帳 1台分/);
      await target.locator("#importMode").selectOption(mode);
      await submit.tap();
      await report.filter({ hasText: mode === "replace" ? "完全置換しました" : "追加・統合しました" }).waitFor();
      const key = await target.evaluate(id => RiceOS.state.machine(id).serviceKey, id);
      assert.ok(key && key !== originalKey);
      await checkHistory(target, id, original);
    }
    assert.deepEqual(errors, []);
    console.log("PASS offline GM64: SW, service entry and photo, reload, JSON download, fresh-context restore and duplicate-free merge");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
