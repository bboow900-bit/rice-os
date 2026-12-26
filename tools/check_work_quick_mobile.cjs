"use strict";
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: width === 360 ? 800 : 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const fieldId = await page.evaluate(() => RiceOS.state.addField("入力テスト"));
    const stored = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
    const baseline = await stored();
    assert.ok(baseline);
    await page.evaluate(() => RiceOS.app.openInput("field-work", "home"));
    await page.evaluate(id => RiceOS.screens.fieldWork.prefillField(id), fieldId);
    await page.locator("#toast").waitFor({ state: "hidden" });
    assert.ok(await page.evaluate(() => {
      const save = document.querySelector("#fieldWorkForm button[type=submit]").getBoundingClientRect();
      return save.bottom <= document.querySelector(".side-nav").getBoundingClientRect().top;
    }), "Save must be above the bottom navigation for one field");
    const name = page.locator("#fwName"), quick = page.locator("[data-fw-quick]");
    const names = ["田植え", "草刈り", "追肥", "稲刈り"];
    const checkSelection = async work => {
      assert.equal(await name.inputValue(), work);
      for (const button of await quick.all()) {
        const selected = await button.getAttribute("data-fw-quick") === work;
        assert.equal(await button.getAttribute("aria-pressed"), String(selected), work);
      }
    };
    assert.deepEqual(await quick.evaluateAll(nodes => nodes.map(n => n.dataset.fwQuick)), names);
    await name.selectOption("代かき");
    await checkSelection("代かき");
    for (const work of names) {
      await page.locator(`[data-fw-quick="${work}"]`).tap();
      await checkSelection(work);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), work);
    }
    await name.selectOption("追肥");
    await checkSelection("追肥");
    const today = await page.evaluate(() => RiceOS.utils.today());
    await page.locator("#fwDate").fill(today === "2026-05-14" ? "2026-05-13" : "2026-05-14");
    await page.locator("#fwToday").tap();
    assert.equal(await page.locator("#fwDate").inputValue(), today);
    const hours = page.locator("#fwHours");
    await hours.fill("1時間30分");
    await page.locator('[data-fw-hours-step="15"]').tap();
    assert.equal(await hours.inputValue(), "1時間45分");
    await page.locator('[data-fw-hours-step="-15"]').tap();
    await page.locator('[data-work-mode-select="detail"]').tap();
    assert.ok(await page.locator("#fwWorkDetails").isVisible());
    assert.ok(await page.locator(".fw-detail-link").isHidden());
    await page.locator('[data-work-mode-select="simple"]').tap();
    assert.equal(await hours.inputValue(), "1時間30分");
    await checkSelection("追肥");
    await page.locator("#fwPhotoSection > summary").tap();
    await page.locator("#fwMemo").fill("確認用");
    await page.locator("#fwPhoto").fill("写真メモ");
    assert.ok(await page.locator("#fwPhotoSection").evaluate(el =>
      el.scrollLeft === 0 && el.scrollWidth <= el.clientWidth), "Memo section must not clip after focus");
    await page.locator("#fwTargetScope").selectOption("offField");
    assert.equal(await page.locator("[data-fw-quick]:visible").count(), 0);
    await name.selectOption("播種");
    assert.equal(await name.inputValue(), "播種");
    assert.equal(await stored(), baseline, "Unsaved work must not change farm data");
    assert.deepEqual(errors, []);
    console.log(`PASS quick work ${width}px: selection, today, time, mode retention, off-field, unchanged records`);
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
