"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root = path.resolve(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json" };
const server = http.createServer((request, response) => {
  const file = path.resolve(root, "." + new URL(request.url, "http://localhost").pathname);
  const relative = path.relative(root, file);
  if (relative.startsWith("..") || path.isAbsolute(relative)) { response.writeHead(403); response.end(); return; }
  fs.readFile(file, (error, bytes) => {
    response.writeHead(error ? 404 : 200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(error ? "Not found" : bytes);
  });
});

(async () => {
  if (!process.env.ANNUAL_WATER_URL) await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = process.env.ANNUAL_WATER_URL || `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  const findings = [];
  try {
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", isMobile: true, hasTouch: true });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", error => errors.push(error.message));
        page.on("dialog", dialog => dialog.dismiss());
        await page.route("https://**/*", route => route.abort());
        await page.goto(url, { waitUntil: "networkidle" });
        const fields = await page.evaluate(() => {
          const R = RiceOS, S = R.state;
          R.utils.today = () => "2026-07-21";
          const a = S.addField("Annual water audit A"), b = S.addField("Annual water audit B");
          for (const [id, fieldId, year] of [["a25", a, "2025"], ["a26", a, "2026"], ["b25", b, "2025"]]) {
            S.saveIrrigation({ irrigationId: `audit-annual-water-${id}`, fieldId, date: `${year}-07-01`, startDate: `${year}-07-01`, actualEndDate: `${year}-07-05`, method: "間断灌水", memo: id, waterMovements: [{ phase: "flood", startDate: `${year}-07-01`, endDate: `${year}-07-05` }] });
          }
          return { a, b };
        });
        const original = await page.evaluate(() => ({ stored: localStorage.getItem(RiceOS.schema.STORE_KEY), data: JSON.stringify(RiceOS.state.data()) }));
        await page.evaluate(() => { window.auditWaterEntryWrites = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === RiceOS.schema.STORE_KEY) window.auditWaterEntryWrites++; return set.call(this, key, value); }; });
        const snapshot = () => page.evaluate(() => ({ stored: localStorage.getItem(RiceOS.schema.STORE_KEY), data: JSON.stringify(RiceOS.state.data()) }));
        await page.locator('.nav-item[data-screen="annual"]:visible').click();
        const initialYear = await page.locator('#annualYear').inputValue();
        for (const year of [...new Set([initialYear, '2025', 'all'])]) {
          if (await page.locator('#annualYear').inputValue() !== year) await page.locator('#annualYear').selectOption(year);
          const entry = page.locator('[data-annual-open-water-history]');
          assert.equal(await entry.count(), 1, 'one hub water-history button before any field selection');
          assert.ok(await entry.isVisible(), 'hub button visible after real bottom-nav entry');
          const box = await entry.boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= 900, 'hub button appears within initial viewport');
          assert.equal(await page.locator('[data-annual-field-switch]').count(), 0, 'hub case has no field detail open');
          await entry.click();
          assert.ok(await page.locator('#screen-irrigation.active').count());
          assert.equal(await page.locator('#screen-irrigation').getAttribute('data-water-view'), 'list');
          assert.equal(await page.locator('[data-water-ledger-target]').inputValue(), 'all', 'hub passes all-fields scope');
          assert.equal(await page.locator('[data-water-ledger-year]').inputValue(), year, 'hub passes selected year');
          const ids = await page.locator('#waterHistory [data-water-open="irrigation"]').evaluateAll(nodes => nodes.map(node => node.dataset.id).filter(id => id.startsWith('audit-annual-water-')).sort());
          const expected = year === 'all' ? ['a25', 'a26', 'b25'] : year === '2025' ? ['a25', 'b25'] : year === '2026' ? ['a26'] : [];
          assert.deepEqual(ids, expected.map(id => `audit-annual-water-${id}`).sort(), 'hub includes both fields and only the selected year');
          assert.deepEqual(await snapshot(), original, 'hub viewing leaves all data unchanged');
          assert.equal(await page.evaluate(() => window.auditWaterEntryWrites), 0, 'hub viewing performs zero saves');
          await page.locator('#appBackButton').click();
          assert.ok(await page.locator('#screen-annual.active').count(), 'hub Back restores annual');
          assert.equal(await page.locator('#annualYear').inputValue(), year, 'hub Back restores year');
          assert.equal(await page.locator('[data-annual-field-switch]').count(), 0, 'hub Back does not open a field');
          assert.ok(await page.locator('[data-annual-hub-panel="fields"]').isVisible(), 'hub Back restores the initial panel');
          assert.ok(await page.locator('[data-annual-open-water-history]').isVisible());
          assert.deepEqual(await snapshot(), original, 'hub Back leaves all data unchanged');
        }
        console.log(`PASS annual initial bottom-nav hub button, all-fields/year, Back, zero saves ${width}`);
        await page.locator('#annualYear').selectOption('2025');
        await page.locator(`[data-annual-hub-open-field="${fields.a}"]`).click();
        const checkAnnual = async year => {
          assert.ok(await page.locator("#screen-annual.active").count(), "returned to annual");
          assert.equal(await page.locator("#annualYear").inputValue(), year, "annual year restored");
          assert.equal(await page.locator("[data-annual-field-switch]").inputValue(), fields.a, "annual field restored");
          assert.equal(await page.locator('[data-annual-history-category="water"]').getAttribute('aria-pressed'), 'true', "annual history filter restored");
        };
        for (const year of ["2025", "all"]) {
          if (year === "all") {
            await page.locator('#appBackButton').click();
            await page.locator("#annualYear").selectOption("all");
            await page.locator(`[data-annual-hub-open-field="${fields.a}"]`).click();
          }
          await page.locator('.annual-history-filter > summary').click();
          await page.locator('[data-annual-history-category="water"]').click();
          const entry = page.locator("[data-annual-open-water-history]");
          assert.equal(await entry.count(), 1, "one direct-entry button");
          await entry.click();
          assert.ok(await page.locator("#screen-irrigation.active").count());
          assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "list");
          assert.equal(await page.locator("[data-water-ledger-target]").inputValue(), `field:${fields.a}`, "target field passed");
          assert.equal(await page.locator("[data-water-ledger-year]").inputValue(), year, "year passed");
          const expected = year === "all" ? ["audit-annual-water-a25", "audit-annual-water-a26"] : ["audit-annual-water-a25"];
          const rows = await page.locator('#waterHistory [data-water-open="irrigation"]').evaluateAll(nodes => nodes.map(node => node.dataset.id));
          if (JSON.stringify([...rows].sort()) !== JSON.stringify([...expected].sort())) findings.push(`${width} ${year}: history rows ${JSON.stringify(rows)}, expected ${JSON.stringify(expected)}`);
          const selectedText = await page.locator('[data-water-ledger-year] option:checked').textContent();
          if (year === "all" && !/全年度/.test(selectedText)) findings.push(`${width} all: selected label is ${JSON.stringify(selectedText)}, expected all-years label`);
          if (rows.includes(expected[0])) {
            await page.locator(`[data-water-open="irrigation"][data-id="${expected[0]}"]`).click();
            assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "detail");
            await page.locator('#waterLedgerDetail [data-water-edit]').click();
            await page.locator('#waterEditMemo').fill('cancel audit draft');
            await page.locator('#appBackButton').click();
            assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "edit", "rejecting dirty discard retains editor");
            assert.equal(await page.locator('#waterEditMemo').inputValue(), 'cancel audit draft');
            await page.locator('[data-water-cancel-edit]').click();
            assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "detail");
            await page.locator('#appBackButton').click();
            assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "list");
          }
          assert.deepEqual(await snapshot(), original, "view/cancel must not alter records");
          assert.equal(await page.evaluate(() => window.auditWaterEntryWrites), 0, "no persistence while viewing/canceling");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
          await page.locator('[data-water-ledger-target]').selectOption(`field:${fields.b}`);
          await page.locator('[data-water-ledger-year]').selectOption('2026');
          await page.locator('#appBackButton').click();
          await checkAnnual(year);
          assert.deepEqual(await snapshot(), original);
        }
        assert.deepEqual(errors, []);
        await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 });
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: path.join(process.env.ANNUAL_WATER_SCREENSHOT_DIR || os.tmpdir(), `annual-water-entry-${width}.png`), fullPage: true });
        console.log(`PASS annual water entry route, year/field return, edit cancel, zero saves ${width}`);
      } finally { await context.close(); }
    }
    assert.deepEqual(findings, [], findings.join("\n"));
    console.log("PASS annual water entry history selection and all-years semantics");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { server.closeAllConnections(); server.close(); });
