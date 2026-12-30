"use strict";
const assert = require("node:assert/strict");
const os = require("node:os"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", timezoneId: "Asia/Tokyo"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-04-15T03:00:00Z"));
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const [id, other] = await page.evaluate(() => ["1号機", "2号機"].map((name, i) =>
      RiceOS.state.saveMachine({ name, category: "トラクター", maker: "クボタ", model: "GM64", meterHours: i ? "500" : "1850" })));
    assert.ok(id && other && id !== other);
    const gm = page.locator("#gm");
    const go = name => gm.locator(`button.btn[data-go="${name}"]:visible`).tap();
    const form = gm.locator("form[data-gm-form]:visible");
    const submit = async () => {
      await form.locator('button[type="submit"]').tap();
      await gm.locator('[data-go="meter"]:visible').waitFor();
    };
    const shot = async name => {
      await page.locator("#toast").waitFor({ state: "hidden" });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
      await page.screenshot({ path: path.join(os.tmpdir(), `service-${name}${width}.png`), animations: "disabled" });
    };
    const machine = key => page.locator(`[data-machine-open="${key}"]:visible`);
    const read = key => page.evaluate(key => {
      const m = RiceOS.state.machine(key), book = RiceOS.serviceBooks.get(m);
      return { meter: Number(m.meterHours), book };
    }, key);
    const openList = async () => {
      await page.locator('.nav-item[data-screen="data"]:visible').tap();
      await page.locator('#screen-data [data-jump-screen="machines"]').tap();
      await machine(id).waitFor();
      await machine(other).waitFor();
    };
    const task = key => form.locator(`input[name="task"][value="${key}"]`);
    const setHours = async hours => {
      assert.equal(await form.locator('[name="date"]').inputValue(), "2026-04-15");
      await form.locator('[name="hours"]').fill(String(hours));
    };
    const otherBefore = await read(other);
    await openList();
    await shot("list");
    await machine(id).tap();
    await gm.locator('[data-go="meter"]:visible').waitFor();
    await shot("home");
    await go("check");
    assert.equal(Number(await form.locator('[name="hours"]').inputValue()), 1850);
    await setHours(1850);
    assert.equal(await form.locator('input[name="task"]:visible').count(), 44);
    for (const key of ["engine-oil", "hydraulic-filter", "starter"]) assert.ok(await task(key).isVisible(), key);
    await task("engine-oil").check();
    await task("hydraulic-filter").check();
    await shot("check");
    await submit();
    const first = await read(id);
    assert.deepEqual(first.book.records.map(r => r.itemId).sort(), ["engine-oil", "hydraulic-filter"]);
    assert.ok(first.book.records.every(r => Number(r.meterHours) === 1850));

    await go("daily");
    const done = form.locator('[name="done"]');
    await done.first().check();
    const dailyId = await done.first().inputValue();
    await shot("daily");
    await submit();
    assert.deepEqual((await read(id)).book.daily["2026-04-15"].done, [dailyId]);

    await go("meter");
    await setHours(2051);
    await submit();
    const updated = await read(id);
    assert.equal(updated.meter, 2051);
    assert.deepEqual(updated.book.records, first.book.records, "Meter updates never complete a service");
    await go("check");
    await setHours(2051);
    await task("engine-oil").check();
    assert.equal(await task("hydraulic-filter").isChecked(), false);
    await submit();
    const saved = await read(id);
    assert.equal(saved.book.records.length, 3);
    const status = await page.evaluate(id => {
      const m = RiceOS.state.machine(id), p = RiceOS.servicePlan;
      const rows = p.evaluate(p.models.GM64.items, RiceOS.serviceBooks.get(m).records, m.meterHours, RiceOS.utils.today());
      return Object.fromEntries(rows.map(row => [row.id, [row.status, row.remaining]]));
    }, id);
    assert.deepEqual(status["engine-oil"], ["ok", 200]);
    assert.deepEqual(status["hydraulic-filter"], ["due", -1]);
    assert.match(await gm.innerText(), /油圧オイルフィルター/);
    await go("history");
    await shot("history");
    assert.match(await gm.innerText(), /エンジンオイル交換/);
    assert.deepEqual(await read(other), otherBefore);

    const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
    const beforeReload = await raw();
    await page.clock.setFixedTime(new Date("2026-04-16T03:00:00Z"));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(key => {
      try {
        const m = RiceOS.state.machine(key);
        return m.serviceKey && RiceOS.serviceBooks.get(m).records.length === 3;
      } catch { return false; }
    }, id);
    assert.deepEqual(await read(id), saved, "IndexedDB records must survive reload");
    assert.deepEqual(await read(other), otherBefore);
    await openList();
    await machine(id).tap();
    await go("daily");
    assert.equal(await form.locator('[name="date"]').inputValue(), "2026-04-16");
    assert.equal(await form.locator('[name="done"]:checked').count(), 0, "Yesterday's checks must not carry over");
    assert.equal(await raw(), beforeReload);
    assert.deepEqual(errors, []);
    console.log(`PASS GM64 ${width}: two machines, partial service, daily rollover, meter, history and IndexedDB reload`);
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
