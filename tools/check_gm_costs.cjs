"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const mobile = width <= 390;
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block",
    timezoneId: "Asia/Tokyo", acceptDownloads: true
  });
  try {
    const page = await context.newPage(), errors = [], alerts = [];
    page.setDefaultTimeout(12000);
    page.setDefaultNavigationTimeout(30000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", async d => { alerts.push(d.message()); await d.dismiss(); });
    await page.clock.setFixedTime(new Date("2026-04-15T03:00:00Z"));
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const [id, other] = await page.evaluate(() => {
      const s = RiceOS.state;
      const ids = ["試験1号機", "試験2号機"].map(name =>
        s.saveMachine({ name, category: "トラクター", maker: "クボタ", model: "GM64", meterHours: "1850" }));
      s.saveMaintenanceRecord({ machineId: ids[0], date: "2025-04-10", item: "旧整備", cost: "500" });
      return ids;
    });
    assert.ok(id && other && id !== other);
    const gm = page.locator("#gm");
    const tap = loc => mobile ? loc.tap() : loc.click();
    const go = name => tap(gm.locator(`button.btn[data-go="${name}"]:visible`));
    const back = () => tap(page.locator("#appBackButton"));
    const input = name => gm.locator(`[name="${name}"]`);
    const read = key => page.evaluate(key => RiceOS.serviceBooks.get(RiceOS.state.machine(key)), key);
    const save = async (next, button = 'button[type="submit"]') => {
      await tap(gm.locator(button));
      await gm.locator(next).waitFor();
    };
    const open = async () => {
      await tap(page.locator('.nav-item[data-screen="data"]:visible'));
      await tap(page.locator('#screen-data [data-jump-screen="machines"]'));
      await tap(gm.locator(`[data-machine-open="${id}"]`));
    };
    const shot = async name => {
      await page.locator("#toast").waitFor({ state: "hidden" });
      await page.evaluate(() => scrollTo({top: 0, behavior: "instant"}));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
      await page.screenshot({ path: path.join(os.tmpdir(), `gm-${name}${width}.png`), animations: "disabled" });
    };
    const otherBefore = await read(other);
    await open();
    await go("stock");
    await go("stock-edit");
    await input("itemId").selectOption("engine-oil");
    for (const [name, value] of Object.entries({ name: "試験用オイル", qty: "12", unit: "L", need: "10.5", price: "800", partNo: "QA-01" })) {
      await input(name).fill(value);
    }
    await shot("stock-edit");
    const saveStock = () => save(".gm-row", "button.primary");
    await saveStock();
    assert.match(await gm.innerText(), /1回分あり/);
    await tap(gm.locator(".gm-row button"));
    await input("qty").fill("15");
    await saveStock();
    const stock = (await read(id)).stock[0];
    assert.deepEqual(stock.moves.map(m => m.delta), [12, 3]);
    await back();
    await go("check");
    await gm.locator('[name="task"][value="engine-oil"]').check();
    const usage = input("use-" + stock.id);
    await usage.fill("16");
    await tap(gm.locator(".gm-sticky button"));
    assert.match(alerts.shift() || "", /在庫/);
    assert.equal((await read(id)).stock[0].qty, 15);
    assert.equal((await read(id)).records.length, 0);
    await usage.fill("10.5");
    const openCosts = () => tap(gm.locator("summary").filter({ hasText: "費用" }));
    await openCosts();
    await input("cost-oil").fill("8400");
    await save('[data-go="meter"]');
    assert.equal((await read(id)).stock[0].qty, 4.5);
    await go("history");
    await go("edit");
    await input("reason").fill("実使用量に訂正");
    await usage.fill("10");
    await openCosts();
    await input("cost-oil").fill("8000");
    await shot("edit");
    await save('[data-history="0"]');
    const corrected = await read(id);
    assert.equal(corrected.records.length, 1);
    assert.equal(corrected.corrections.length, 1);
    assert.equal(corrected.corrections[0].reason, "実使用量に訂正");
    assert.equal(corrected.stock[0].qty, 5);
    assert.deepEqual(corrected.stock[0].moves.map(m => m.delta), [12, 3, -10.5, 0.5]);
    await back();
    await go("stock");
    assert.match(await gm.innerText(), /不足 5.5L/);
    await shot("stock");
    await back();
    await go("sim");
    await input("target").fill("2050");
    await save(".gm-box");
    assert.match(await gm.innerText(), /8,400 円/);
    assert.match(await gm.innerText(), /不足 5.5/);
    await shot("sim");
    assert.deepEqual(await read(id), corrected, "A simulation cannot affect stock or costs");
    await back();
    await go("repair");
    await input("name").fill("補修テスト");
    await openCosts();
    await input("cost-labor").fill("1200");
    await input("cost-parts").fill("300");
    await shot("repair");
    await save('[data-go="meter"]');
    const repaired = await read(id);
    assert.equal(repaired.records.length, 2);
    assert.equal(repaired.records[1].name, "補修テスト");
    await go("history");
    await tap(gm.locator("[data-history]").filter({ hasText: "補修テスト" }).locator('[data-go="edit"]'));
    await input("name").fill("カバー補修");
    await input("reason").fill("補修箇所の明記");
    await save('[data-history="0"]');
    const saved = await read(id);
    assert.equal(saved.records.length, 2);
    assert.equal(saved.records[1].name, "カバー補修");
    assert.equal(saved.corrections[1].name, "補修テスト");
    assert.deepEqual(saved.stock, corrected.stock);
    await back();
    await go("costs");
    assert.match(await gm.innerText(), /9,500円/);
    assert.match(await gm.innerText(), /10,000円/);
    assert.match(await gm.innerText(), /算出不可/);
    assert.match(await gm.innerText(), /試験2号機/);
    await shot("costs");
    const [download] = await Promise.all([page.waitForEvent("download"), tap(gm.locator('[data-gm-form="csv"] button').first())]);
    const csv = await fs.readFile(await download.path(), "utf8");
    assert.ok(csv.includes('"試験1号機","300","8000","1200","0","0","9500"'));
    assert.ok(csv.includes('"試験2号機","0","0","0","0","0","0"'));
    await input("year").selectOption("2025");
    await tap(gm.locator('[data-gm-form="year"] button'));
    assert.match(await gm.innerText(), /2025年の維持費\s*500円/);
    await page.reload({waitUntil: "networkidle"});
    await open();
    await go("stock");
    assert.match(await gm.innerText(), /不足 5.5L/);
    assert.deepEqual(await read(id), saved);
    assert.deepEqual(await read(other), otherBefore);
    assert.deepEqual([errors, alerts], [[], []]);
    console.log("PASS GM64 costs, CSV, stock, correction, simulation, repair and reload " + width);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try { await Promise.all([360, 390, 1280].map(width => check(browser, width))); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
