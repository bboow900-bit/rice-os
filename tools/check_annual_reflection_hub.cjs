"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root = path.resolve(__dirname, "..");
const os = require("node:os");
const server = http.createServer((req, res) => {
  const file = path.resolve(root, "." + new URL(req.url, "http://localhost").pathname);
  if (path.relative(root, file).startsWith("..")) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, bytes) => {
    res.writeHead(err ? 404 : 200, { "Content-Type": ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" })[path.extname(file)] || "application/octet-stream" });
    res.end(err ? "Not found" : bytes);
  });
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", isMobile: true, hasTouch: true });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", e => errors.push(e.message));
        page.on("dialog", d => d.dismiss());
        await page.route("https://**/*", r => r.abort());
        await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: "networkidle" });
        const fixture = await page.evaluate(() => {
          const S = RiceOS.state, fieldId = S.addField("Audit reflection field"), varietyId = S.addVariety("Audit reflection variety");
          S.updateField(fieldId, { varietyId, areaA: 20 });
          for (const season of [2025, 2026]) {
            if (!S.saveSeasonNote({ fieldId, season, date: `${season}-09-20`, text: `AUDIT-NOTE-${season}` })) throw Error("Note fixture rejected");
            if (!S.saveCarryoverNote({ fieldId, season, date: `${season}-09-20`, text: `AUDIT-CARRY-${season}` })) throw Error("Carryover fixture rejected");
            if (!S.saveHarvestYearReview({ season, varietyId, plans: { continue: `AUDIT-PLAN-${season}`, change: "", undecided: "" } })) throw Error("Plan fixture rejected");
          }
          if (!S.saveNextSeasonIdea({ text: "AUDIT-GLOBAL-IDEA" })) throw Error("Idea fixture rejected");
          window.auditWrites = 0;
          for (const method of ["setItem", "removeItem", "clear"]) {
            const original = Storage.prototype[method];
            Storage.prototype[method] = function (...args) { window.auditWrites++; return original.apply(this, args); };
          }
          return { fieldId, varietyId };
        });
        const snapshot = () => page.evaluate(() => [localStorage.getItem(RiceOS.schema.STORE_KEY), JSON.stringify(RiceOS.state.data())]);
        const before = await snapshot();
        await page.locator('.nav-item[data-screen="annual"]:visible').click();
        await page.locator('#annualYear').selectOption('2026');
        await page.locator('[data-annual-reflection-open]').click();
        const hub = page.locator('.annual-reflection-hub');
        assert.equal(await hub.count(), 1, "Integration must render one reflection hub");
        await hub.locator('[data-annual-reflection-scope]').selectOption(fixture.fieldId);
        const shot = async name => {
          await page.evaluate(async () => {
            await document.fonts.ready;
            window.scrollTo({ top: 0, behavior: 'instant' });
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
          assert.equal(await page.evaluate(() => window.scrollY), 0, 'Screenshot starts at y0');
          const file = path.join(process.env.ANNUAL_REFLECTION_SCREENSHOT_DIR || os.tmpdir(), `annual-reflection-${name}-${width}.png`);
          await page.screenshot({ path: file, fullPage: true });
          console.log(`SCREENSHOT ${file}`);
        };
        await shot('field');
        const text = await hub.innerText();
        for (const token of ['AUDIT-NOTE-2026', 'AUDIT-CARRY-2026']) assert(text.includes(token), `Missing real-schema aggregate: ${token}`);
        assert(!text.includes('AUDIT-PLAN-2026'), 'Field notes and variety plans occupy separate modes');
        for (const token of ['AUDIT-NOTE-2025', 'AUDIT-CARRY-2025', 'AUDIT-PLAN-2025']) assert(!text.includes(token), `Wrong-year leakage: ${token}`);
        assert.equal(await page.locator('[data-close-start]:visible').count(), 1, 'One normal close entry');
        assert.equal(await page.locator('[data-crop-year-close]:visible').count(), 0, 'No duplicate direct close bypass');
        assert(await hub.locator('.annual-reflection-link').count() > 0, 'Source navigation required');
        await hub.locator('[data-annual-reflection-scope]').selectOption(fixture.fieldId);
        await hub.locator(`[data-annual-hub-open-field="${fixture.fieldId}"]`).first().click();
        await page.locator('.annual-story').waitFor();
        await page.locator('#appBackButton').click();
        await hub.waitFor();
        assert.equal(await hub.locator('[data-annual-reflection-mode="field"]').getAttribute('aria-pressed'), 'true');
        assert.equal(await hub.locator('[data-annual-reflection-scope]').inputValue(), fixture.fieldId, 'Source/back preserves field scope');
        await hub.locator('[data-annual-reflection-mode="variety"]').click();
        await hub.locator('[data-annual-reflection-scope]').selectOption(fixture.varietyId);
        await shot('variety');
        assert.match(await hub.innerText(), /AUDIT-PLAN-2026/);
        await hub.locator('[data-annual-harvest-performance]').click();
        await page.locator('#appBackButton').click();
        await hub.waitFor();
        assert.equal(await hub.locator('[data-annual-reflection-mode="variety"]').getAttribute('aria-pressed'), 'true');
        assert.equal(await hub.locator('[data-annual-reflection-scope]').inputValue(), fixture.varietyId, 'Source/back preserves variety scope');
        await hub.locator('[data-annual-reflection-mode="all"]').click();
        await shot('all');
        assert.match(await hub.innerText(), /AUDIT-GLOBAL-IDEA/);
        assert.doesNotMatch(await hub.innerText(), /AUDIT-NOTE|AUDIT-CARRY|AUDIT-PLAN/);
        await hub.locator('[data-annual-reflection-ideas]').click();
        await page.locator('#appBackButton').click();
        await hub.waitFor();
        assert.equal(await hub.locator('[data-annual-reflection-mode="all"]').getAttribute('aria-pressed'), 'true', 'Global source/back restores mode');
        await hub.locator('[data-close-start]').click();
        await page.locator('[data-close-next]').click();
        await page.locator('[data-close-next]').click();
        await page.locator('[data-close-note]').fill('AUDIT-UNSAVED-CLOSURE');
        await shot('wizard-step3');
        if (process.env.ANNUAL_REFLECTION_ROUTE_AUDIT === '1') {
          await page.evaluate(({ fieldId }) => {
            if (!RiceOS.navigation.openField(fieldId, { destination: 'annual-compare', season: 2026, origin: 'annual' })) throw Error('Real comparison route rejected');
          }, fixture);
          console.log('ROUTE before', await page.evaluate(() => RiceOS.navigation.current()));
          await page.locator('[data-annual-close-compare]').click();
          assert.equal(await page.locator('[data-close-note]').inputValue(), 'AUDIT-UNSAVED-CLOSURE', 'Real comparison route preserves draft note and step');
          assert.notEqual(await page.evaluate(() => RiceOS.navigation.current()?.options?.destination), 'annual-compare', 'Close must pop real comparison route');
        }
        await page.locator('[data-annual-reflection-open="field"]').click();
        await hub.locator('[data-annual-reflection-scope]').selectOption(fixture.fieldId);
        await hub.locator(`[data-annual-hub-open-field="${fixture.fieldId}"]`).first().click();
        await page.locator('.annual-story').waitFor();
        await page.locator('#appBackButton').click();
        await hub.waitFor();
        assert.equal(await hub.locator('[data-annual-reflection-scope]').inputValue(), fixture.fieldId, 'Wizard source/back preserves scope');
        await hub.locator('[data-annual-reflection-back]').click();
        assert.equal(await page.locator('[data-close-note]').inputValue(), 'AUDIT-UNSAVED-CLOSURE', 'Reflection excursion preserves wizard note and step');
        await page.locator('[data-close-next]').click();
        assert(await page.locator('[data-close-save]').isDisabled(), 'Unchecked confirmation prevents closure');
        await page.locator('[data-close-confirm]').check();
        assert(await page.locator('[data-close-save]').isDisabled(), 'No shipments prevents initial closure even after confirmation');
        await page.locator('[data-close-cancel]').click();
        assert.deepEqual(await snapshot(), before, 'Viewing must preserve persisted and in-memory records');
        assert.equal(await page.evaluate(() => window.auditWrites), 0, 'Viewing must perform zero storage writes');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}: real-schema aggregates/year isolation/global ideas, unique protected closure entry, zero writes`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { server.closeAllConnections(); server.close(); });
