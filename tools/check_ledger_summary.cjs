"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

// Called only in a fresh, isolated browser context.
function seedLedger() {
  const s = RiceOS.state;
  const varietyId = s.addVariety("天のつぶ"), other = s.addVariety("コシヒカリ");
  const packages = bags => [{ kg: 30, bags }];
  for (const [season, bags] of [[2026, 240], [2025, 2]]) {
    if (!s.saveMillingRecord({ date: season + "-10-18", season, varietyId, fieldIds: [], packages: packages(bags), looseKg: 0 })) {
      throw Error("Milling fixture failed");
    }
  }
  if (!s.saveHarvestYearReview({ season: 2026, varietyId, areaA: 150, targetBalesPer10a: 8.5, completed: true })) {
    throw Error("Yield fixture failed");
  }
  for (const [date, id, kind, recipient, bags, price] of [
    ["2026-10-24", varietyId, "shipment", "農協", 160, 24000],
    ["2026-10-28", varietyId, "gift", "おすそ分け", 4],
    ["2026-11-02", varietyId, "household", "", 6],
    ["2026-11-08", varietyId, "sale", "直売所", 20, 24000],
    ["2026-11-09", other, "shipment", "別の販売先", 90, 24000],
    ["2025-11-09", varietyId, "sale", "単価未登録", 4]
  ]) {
    if (!s.saveShipment({ date, season: Number(date.slice(0, 4)), varietyId: id, kind, recipient, riceType: "brown",
      packages: packages(bags), ...(price === undefined ? {} : { pricePer60Kg: price }) })) throw Error("Shipment fixture failed: " + date);
  }
  return varietyId;
}

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600, serviceWorkers: "block"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-11-12T03:00:00Z"));
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const id = await page.evaluate(seedLedger);
    const stored = () => page.evaluate(() => [localStorage.getItem(RiceOS.schema.STORE_KEY), JSON.stringify(RiceOS.state.data())]);
    const before = await stored();
    assert.ok(before[0]);
    await page.locator('.nav-item[data-screen="data"]:visible').click();
    await page.locator("[data-open-harvest-ledger]").click();
    const ledger = page.locator("#screen-harvest-ledger.active");
    const text = async selector => (await ledger.locator(selector).innerText()).replace(/\s/g, "");
    const shot = async (name, bottom) => {
      await page.evaluate(end => scrollTo({ top: end ? document.querySelector(".hl-quantity-details").getBoundingClientRect().top + scrollY - 70 : 0, behavior: "instant" }), bottom);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(os.tmpdir(), `ledger-${name}${width}.png`), animations: "disabled" });
    };
    const season = ledger.locator("#harvestLedgerSeason");
    await season.selectOption("2026");
    await ledger.locator("#harvestLedgerVariety").selectOption(id);
    await page.locator("#toast").waitFor({ state: "hidden" });
    const annual = "[data-harvest-ledger-annual-sales-amount]";
    const selected = "[data-harvest-ledger-sales]";
    const balance = "[data-harvest-ledger-remaining]";
    assert.equal(await text(annual), "3,240,000円");
    assert.equal(await text(selected), "2,160,000円");
    assert.equal(await text(balance), "25俵");
    assert.match(await text(".hl-balance"), /1,500kg.*30kg袋で50袋/);
    assert.match(await text(".hl-primary-quantities"), /収穫量120俵.*出荷・販売90俵/);
    assert.equal(await ledger.locator('[role="alert"]:visible').count(), 0);
    const details = ledger.locator(".hl-quantity-details");
    assert.equal(await details.evaluate(el => el.open), false);
    await shot("top", false);
    await details.locator(":scope > summary").click();
    assert.match(await text(".hl-quantity-details dl"), /おすそ分け2俵.*自家用3俵/);
    const order = [".hl-quantity-details", ".hl-actions", ".hl-performance"];
    const sections = await ledger.locator(order.join(", ")).evaluateAll((nodes, selectors) =>
      nodes.map(el => ({ name: selectors.find(s => el.matches(s)), top: el.getBoundingClientRect().top })), order);
    assert.deepEqual(sections.map(row => row.name), order);
    assert.ok(sections[0].top < sections[1].top && sections[1].top < sections[2].top);
    assert.equal(await text("[data-harvest-ledger-yield]"), "8.0俵");
    assert.match(await text(".hl-performance"), /目標8\.5俵/);
    const history = ledger.locator("[data-harvest-ledger-record]");
    assert.equal(await history.count(), 5);
    assert.match(await text(".hl-history"), /直売所600kg.*自家用180kg.*おすそ分け120kg.*農協4,800kg.*収量.*7,200kg/);
    await shot("bottom", true);
    assert.deepEqual(await stored(), before);
    await season.selectOption("2025");
    assert.equal(await text(annual), "未計算");
    assert.equal(await text(selected), "未計算");
    assert.equal(await text(balance), "-1俵");
    assert.match(await text('[role="alert"]'), /出荷数量が収量を超えています/);
    assert.match(await text("[data-harvest-ledger-annual-sales]"), /未計算1件/);
    assert.deepEqual(await stored(), before);
    assert.deepEqual(errors, []);
    console.log(`PASS ledger ${width}: annual and variety sales, balance, breakdown, yield, history, warnings, unchanged records`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390, 1280]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
