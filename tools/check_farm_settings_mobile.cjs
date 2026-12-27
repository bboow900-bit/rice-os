"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

function register() {
  const s = RiceOS.state;
  const tractor = s.saveMachine({ category: "トラクター", name: "トラクター 1号機" });
  const planter = s.saveMachine({ category: "田植機", name: "田植え機 1号機" });
  const varietyId = s.varieties().find(v => v.name === "天のつぶ")?.varietyId || s.addVariety("天のつぶ");
  for (const [name, conditions, depthCm] of [["秋起こし・標準", "乾いた田んぼ", 15], ["秋起こし・浅め", "湿り気のある田んぼ", 12]]) {
    s.saveTractorProfile({ machineId: tractor, workType: "autumnTillage", name, conditions, settings: { depthCm } });
  }
  s.saveTractorProfile({ machineId: tractor, workType: "ridgePlastering", name: "畦塗り", settings: { ridgeHeightCm: 21, engineRpm: 1500 } });
  s.saveTractorProfile({ machineId: tractor, workType: "puddling", name: "代かき", settings: { speedKmh: 0 } });
  for (const [name, plantsPerTsubo] of [["標準植え", "60株"], ["疎植", "50"]]) {
    s.saveTransplanterProfile({ cropYear: 2026, machineId: planter, varietyId, name, settings: { plantsPerTsubo } });
  }
  for (const [name, method, germinatedSeedGPerTray] of [["慣行播種", "conventional", 150], ["密苗播種", "dense", 250]]) {
    RiceOS.seederSettings.saveProfile({ cropYear: 2026, name, method, medium: "soil", germinatedSeedGPerTray });
  }
  return { tractor, planter, varietyId };
}

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    await page.waitForLoadState("load");
    const { tractor, planter, varietyId } = await page.evaluate(register);
    const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
    const before = await raw();
    assert.ok(before);
    for (const [name, screen, key, filters, label, unit, rows] of [
      ["tractor", "tractor", "ts", { tsMachine: tractor, tsWorkType: "autumnTillage" }, "耕深", "cm", [["秋起こし・標準", 15], ["秋起こし・浅め", 12]]],
      ["planter", "transplanter", "tps", { tpsYear: "2026", tpsMachine: planter, tpsVariety: varietyId }, "植付密度", "株/坪", [["標準植え", 60], ["疎植", 50]]],
      ["seeder", "seeder", "ss", {}, "催芽籾", "g/箱", [["慣行播種", 150], ["密苗播種", 250]]]
    ]) {
      await page.locator('.nav-item[data-screen="data"]:visible').tap();
      await page.locator(`[data-jump-screen="${screen}-settings"]`).tap();
      for (const [id, value] of Object.entries(filters)) await page.locator("#" + id).selectOption(value);
      const active = page.locator(".screen.active");
      const buttons = active.locator(`button[data-${key}-open]:visible`);
      await buttons.first().waitFor();
      await page.locator("#toast").waitFor({ state: "hidden" });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await buttons.last().evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      assert.ok(await buttons.last().evaluate(el => {
        const box = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 4));
      }), "Last saved setting scrolls clear of the bottom navigation");
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: path.join(os.tmpdir(), `actual-${name}${width}.png`), animations: "disabled" });
      assert.ok(await active.locator(".machine-heading :is(h1,h2)").evaluate(el =>
        el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1 && el.scrollWidth <= el.clientWidth + 1
      ), "Machine title fits on one line");
      assert.equal(await buttons.count(), 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const [title, amount] of rows) {
        const row = buttons.filter({ hasText: title });
        const expected = label + amount + unit;
        const metric = row.locator(".machine-value");
        assert.equal((await metric.innerText()).replace(/\s/g, ""), expected);
        const box = await row.boundingBox();
        const value = await metric.locator("strong").boundingBox();
        assert.ok(value.x >= box.x + box.width / 2 && value.x + value.width <= box.x + box.width + 1, expected);
        await row.tap();
        const detail = active.locator(".profile-ledger-detail, .ss-detail");
        assert.ok((await detail.innerText()).includes(title));
        assert.equal(await detail.locator("input").count(), 0);
        await page.locator("#appBackButton").tap();
        await row.waitFor();
        assert.equal(await raw(), before);
      }
      if (key === "ts") {
        await page.locator("#tsWorkType").selectOption("ridgePlastering");
        assert.match(await buttons.locator(".machine-value").innerText(), /畦高さ\s*21 cm/);
        await page.locator("#tsWorkType").selectOption("puddling");
        assert.equal(await buttons.locator(".machine-value strong").innerText(), "0 km/h");
        assert.equal(await raw(), before);
      }
      assert.deepEqual(errors, []);
      console.log(`PASS ${name} ${width}: two saved profiles, right-hand values, details, back and unchanged storage`);
    }
  } finally {
    await page.close();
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
