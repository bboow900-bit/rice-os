"use strict";
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, timezoneId: "Asia/Tokyo", serviceWorkers: "block" });
      page.setDefaultTimeout(4000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.clock.setFixedTime(new Date("2027-01-02T03:00:00Z"));
      await page.route("https://**/*", route => route.abort());
      await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
      await page.evaluate(() => {
        const { state } = RiceOS;
        ["育苗箱の枚数を見直す", "1番の田んぼの排水を改善する", "田植え前に植付爪を点検する", "排水路の点検", "今年の新規メモ"].forEach((text, i) =>
          state.saveNextSeasonIdea({ text, ideaId: "test" + i, createdAt: [2026,2026,2026,2025,2027][i] + "-01-01" }));
        RiceOS.app.show("home");
      });
      const shot = async name => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.screenshot({path: "/tmp/rice-" + name + "-" + width + ".png"});
      };
      const boxes = page.locator("[data-home-idea]");
      await page.reload({waitUntil:"networkidle"});
      await page.clock.setFixedTime(new Date("2026-12-31T14:59:59Z"));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      assert.equal(await boxes.count(), 1);
      await page.clock.setFixedTime(new Date("2027-01-02T03:00:00Z"));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await shot("home");
      assert.equal(await boxes.count(), 3);
      assert.match(await page.locator(".home-carryover-head").innerText(), /未完了 4件/);
      await boxes.first().tap();
      await page.reload({waitUntil:"networkidle"});
      assert.match(await page.locator(".home-carryover-head").innerText(), /未完了 3件/);
      await page.locator("[data-home-ideas]").tap();
      await shot("ideas");
      const notes = page.locator(".next-season-ideas:visible");
      assert.equal(await notes.locator(".idea-row").count(), 3);
      assert.doesNotMatch(await notes.innerText(), /今年の新規メモ/);
      await notes.locator("summary").first().tap();
      await notes.locator("[data-idea-edit]").first().tap();
      await shot("idea-edit");
      await notes.locator("[data-next-season-idea-add]").tap();
      await page.locator('[data-idea-filter="done"]').tap();
      assert.equal(await notes.locator(".idea-row").count(), 1);
      await notes.locator("input").tap();
      await page.locator("#appBackButton").tap();
      assert.match(await page.locator(".home-carryover-head").innerText(), /未完了 4件/);
      for (let i = 0; i < 4; i++) await boxes.first().tap();
      assert.equal(await page.locator(".home-carryover").count(), 0);
      assert.equal(await page.evaluate(() => RiceOS.state.nextSeasonIdeas().filter(i => i.done).length), 4);
      await page.locator('.nav-item[data-screen="annual"]:visible').tap();
      await page.locator('[data-annual-reflection-open]:visible').first().tap();
      await page.locator('[data-annual-reflection-mode="all"]').tap();
      await page.locator('[data-annual-reflection-ideas]').tap();
      await page.locator('[data-idea-filter="all"]').tap();
      assert.equal(await notes.locator(".idea-row").count(), 5);
      assert.match(await notes.innerText(), /今年の新規メモ/);
      assert.deepEqual(errors, []);
      console.log("PASS home ideas", width);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
