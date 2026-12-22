"use strict";
// Replacement coverage for the removed standalone annual water-history entry.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root = path.resolve(__dirname, "..");
const server = http.createServer((req, res) => {
  const file = path.resolve(root, "." + new URL(req.url, "http://localhost").pathname);
  if (path.relative(root, file).startsWith("..")) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, bytes) => {
    res.writeHead(err ? 404 : 200, { "Content-Type": ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" })[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(err ? "Not found" : bytes);
  });
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", hasTouch: true, isMobile: true });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", e => errors.push(e.message));
        page.on("dialog", d => d.dismiss());
        await page.route("https://**/*", r => r.abort());
        await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: "networkidle" });
        const field = await page.evaluate(() => {
          const S = RiceOS.state, a = S.addField("Category audit A"), b = S.addField("Category audit B");
          const d = RiceOS.utils.clone(S.data());
          for (const [id, fieldId, year, workName] of [["work", a, 2026, "田植え"], ["routine", a, 2026, "草刈り"], ["old", a, 2025, "田植え"], ["foreign", b, 2026, "田植え"]]) {
            d.fieldWorks.push({ workId: `category-${id}`, fieldIds: [fieldId], cropYear: year, date: `${year}-05-14`, workName });
          }
          d.growthLogs.push({ logId: "category-growth", fieldId: a, cropYear: 2026, date: "2026-07-20", panicleLengthMm: 1, memo: "category growth detail" });
          if (!S.replace(d, "Isolated category audit")) throw Error("fixture rejected");
          if (!S.saveDryPeriod({ dryPeriodId: "category-water", fieldId: a, cropYear: 2026, date: "2026-06-25", startDate: "2026-06-25", actualEndDate: "2026-07-11" })) throw Error("water fixture rejected");
          window.categoryWrites = 0;
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function(k, v) { if (k === RiceOS.schema.STORE_KEY) window.categoryWrites++; return set.call(this, k, v); };
          return a;
        });
        const snapshot = () => page.evaluate(() => [localStorage.getItem(RiceOS.schema.STORE_KEY), JSON.stringify(RiceOS.state.data())]);
        const before = await snapshot();
        await page.locator('.nav-item[data-screen="annual"]:visible').click();
        assert.equal(await page.locator('[data-annual-open-water-history]').count(), 0);
        await page.locator('#annualYear').selectOption('2026');
        await page.locator(`[data-annual-hub-open-field="${field}"]`).click();
        const story = page.locator('.annual-story');
        const filter = id => story.locator(`[data-annual-history-category="${id}"]`);
        const ids = () => story.locator('[data-annual-record-open-id]').evaluateAll(nodes => [...new Set(nodes.map(n => n.dataset.annualRecordOpenId))].filter(id => id.startsWith('category-')).sort());
        const showFilters = () => story.locator('.annual-history-filter > summary').click();
        await showFilters();
        assert.deepEqual(await story.locator('.annual-history-filter-menu > button').allTextContents(), ['すべて', '農作業', '生育', '水管理', '写真あり', 'その他']);
        for (const id of ['all', 'work', 'growth', 'water', 'photos', 'other']) {
          assert(await filter(id).isVisible(), `${id} visible in filter menu`);
          const box = await filter(id).boundingBox();
          assert(box.width > 0 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${id} touch size and bounds`);
        }
        assert.equal(await page.locator('[data-annual-open-water-history]').count(), 0);
        for (const [category, expected] of [['all', ['growth', 'routine', 'water', 'work']], ['work', ['routine', 'work']], ['growth', ['growth']], ['water', ['water']]]) {
          if (!await filter(category).isVisible()) await showFilters();
          await filter(category).click();
          assert(!await filter(category).isVisible(), 'Menu closes after selection');
          assert.equal(await filter(category).getAttribute('aria-pressed'), 'true');
          assert.deepEqual(await ids(), expected.map(id => `category-${id}`).sort(), `${category}: category, field, year, routine semantics`);
          const id = `category-${expected[0]}`;
          await story.locator(`[data-annual-record-open-id="${id}"]`).first().click();
          await page.locator('.annual-record-detail').waitFor();
          assert.doesNotMatch(await page.locator('.annual-record-detail').innerText(), /記録を見つけられませんでした/);
          await page.locator('[data-annual-record-detail-back]:visible').click();
          await story.waitFor();
          assert.equal(await filter(category).getAttribute('aria-pressed'), 'true', 'Back retains category');
          assert.equal(await page.locator('#annualYear').inputValue(), '2026');
          assert.equal(await page.locator('[data-annual-field-switch]').inputValue(), field);
          assert.deepEqual(await ids(), expected.map(id => `category-${id}`).sort());
          assert.deepEqual(await snapshot(), before);
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
        await story.locator('.annual-history-controls').scrollIntoViewIfNeeded();
        const dir = process.env.ANNUAL_HISTORY_SCREENSHOT_DIR || os.tmpdir();
        const shot = path.join(dir, `annual-history-categories-${width}.png`);
        await page.screenshot({ path: shot });
        assert.equal(await page.evaluate(() => window.categoryWrites), 0);
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}: six filters, category IDs, detail/Back, zero writes; ${shot}`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { server.closeAllConnections(); server.close(); });
