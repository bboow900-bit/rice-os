"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, timezoneId: "Asia/Tokyo", serviceWorkers: "block"
  });
  try {
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-06-18T12:00:00+09:00"));
    await page.addInitScript(() => {
      window.permissionRequests = 0;
      Notification.requestPermission = async () => {
        window.permissionRequests++;
        return "default";
      };
    });
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    await page.waitForLoadState("load");
    const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
    const screen = page.locator("#screen-notices.active");
    const list = screen.locator("#noticeList");
    const cards = list.locator(".notice-card");
    const empty = list.locator(".notice-empty");
    const fields = await page.evaluate(() => {
      const s = RiceOS.state;
      return ["亀石 左上", "亀石 右上", "開パ 上", "梨畑"].map(name => s.addField(name));
    });
    await page.locator('.nav-item[data-screen="data"]:visible').click();
    for (const mode of ["empty", "due"]) {
      await page.evaluate(({ mode, fields }) => {
        const s = RiceOS.state;
        const rows = mode === "empty" ? [
          ["2026-06-19", "未来の予定", [fields[0]], "予定"],
          ["2026-06-18", "実施済みの予定", [fields[1]], "実施済み"],
          ["2026-06-15", "完了した予定", [fields[2]], "手動完了"]
        ] : [
          ["2026-06-18", "中干し開始", [fields[2]], "予定"],
          ["2026-06-16", "畦畔の草刈り", fields.slice(0, 2), "予定"],
          ["2026-06-18", "生育調査", [fields[3]], "予定"]
        ];
        for (const [date, title, fieldIds, status] of rows) {
          if (!s.saveSchedule({ date, title, fieldIds, status })) throw Error("Cannot save " + title);
        }
      }, { mode, fields });
      const before = await raw();
      assert.ok(before);
      await page.locator('[data-jump-screen="notices"]').click();
      assert.equal(await screen.locator("h2").innerText(), "予定通知");
      const text = (await screen.innerText()).replace(/\s/g, "");
      assert.match(text, /6月18日/);
      assert.doesNotMatch(text, /未来の予定|実施済みの予定|完了した予定/);
      assert.equal(await cards.count(), mode === "due" ? 3 : 0);
      if (mode === "due") {
        assert.equal(await empty.count(), 0);
        assert.match(text, /期限超過1件.*今日の予定2件/);
        const overdue = (await cards.first().innerText()).replace(/\s/g, "");
        for (const value of ["畦畔の草刈り", "亀石左上・亀石右上", "6/16", "2日超過"]) assert.ok(overdue.includes(value), overdue);
        for (const [title, field] of [["中干し開始", "開パ上"], ["生育調査", "梨畑"]]) {
          const today = (await cards.filter({ hasText: title }).innerText()).replace(/\s/g, "");
          for (const value of [field, "6/18", "今日"]) assert.ok(today.includes(value), today);
        }
      } else {
        assert.match(await empty.innerText(), /今日の予定と期限超過はありません/);
      }
      const enable = screen.locator('[data-action="enable-notifications"]');
      assert.ok(await enable.isVisible());
      assert.ok((await enable.boundingBox()).height >= 44);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator("#toast").waitFor({ state: "hidden" });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: path.join(os.tmpdir(), `notice-${mode}${width}.png`), animations: "disabled" });
      assert.equal(await raw(), before);
      await page.locator("#appBackButton").click();
      await page.locator("#screen-data.active").waitFor();
      assert.equal(await raw(), before);
      assert.equal(await page.evaluate(() => window.permissionRequests), 0);
      assert.deepEqual(errors, []);
    }
    await page.evaluate(() => {
      const s = RiceOS.state;
      const fieldIds = s.fields().map(f => f.fieldId);
      s.saveSchedule({ date: "2025-12-31", title: "年越しの予定" + "長い作業名".repeat(10), fieldIds, status: "予定" });
    });
    const stored = await raw();
    await page.locator('[data-jump-screen="notices"]').click();
    assert.match(await cards.first().innerText(), /2025\/12\/31/);
    assert.ok(await cards.first().evaluate(el => {
      const date = el.querySelector("strong").getBoundingClientRect();
      return el.scrollWidth <= el.clientWidth && [...el.querySelectorAll("b,span")].every(text =>
        text.getBoundingClientRect().right <= date.left && text.scrollWidth <= text.clientWidth + 1);
    }));
    assert.equal(await page.evaluate(() => window.permissionRequests), 0);
    page.once("dialog", dialog => dialog.dismiss());
    await screen.locator('[data-action="enable-notifications"]').click();
    assert.equal(await page.evaluate(() => window.permissionRequests), 1);
    assert.equal(await raw(), stored);
    assert.deepEqual(errors, []);
    console.log(`PASS notices ${width}: due, empty, future/completed excluded, no permission request or data changes, back`);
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
