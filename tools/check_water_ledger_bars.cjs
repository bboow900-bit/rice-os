"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

(async () => {
  const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: "block" });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", error => errors.push(error.message));
        page.on("dialog", dialog => dialog.dismiss());
        await page.route("https://**/*", route => route.abort());
        await page.goto(process.env.WATER_AUDIT_URL || "http://127.0.0.1:4182/index.html", { waitUntil: "networkidle", timeout: 15000 });
        const ids = await page.evaluate(() => {
          const R = RiceOS, S = R.state;
          R.utils.today = () => "2026-07-21";
          const fieldId = S.addField("Ledger bars audit");
          const movement = (phase, startDate, endDate = "") => ({ phase, startDate, endDate });
          const fixtures = {
            short: { startDate: "2026-07-11", actualEndDate: "2026-07-14", waterMovements: [movement("flood", "2026-07-11", "2026-07-11"), movement("drain", "2026-07-12", "2026-07-14")] },
            many: { startDate: "2026-06-01", actualEndDate: "2026-06-30", waterMovements: Array.from({ length: 30 }, (_, i) => movement(["flood", "drain", "wait"][i % 3], `2026-06-${String(i + 1).padStart(2, "0")}`, `2026-06-${String(i + 1).padStart(2, "0")}`)) },
            missing: { startDate: "2026-07-11", waterMovements: [] },
            ongoing: { startDate: "2026-07-19", waterMovements: [movement("wait", "2026-07-19")] },
            endedOpen: { startDate: "2026-07-11", actualEndDate: "2026-07-13", waterMovements: [movement("flood", "2026-07-11")] },
            future: { startDate: "2026-08-01", waterMovements: [movement("flood", "2026-08-01", "2026-08-03")] },
            planned: { startDate: "", plannedStartDate: "2026-08-01", periodStatus: "予定", status: "予定", waterMovements: [movement("flood", "2026-08-01", "2026-08-03")] },
            invalid: { startDate: "2026-07-01", actualEndDate: "2026-07-20", waterMovements: [movement("flood", "2026-02-30", "2026-03-02"), movement("drain", "not-a-date"), movement("wait", "2026-07-18", "2026-07-17")] },
            clampToday: { startDate: "2026-07-19", waterMovements: [movement("flood", "2026-07-19", "2026-08-01")] },
            clampEnd: { startDate: "2026-07-11", actualEndDate: "2026-07-13", waterMovements: [movement("drain", "2026-07-11", "2026-07-20")] },
            futureSegment: { startDate: "2026-07-19", waterMovements: [movement("flood", "2026-07-19", "2026-07-25"), movement("drain", "2026-07-26")] },
            overlaps: { startDate: "2026-07-11", actualEndDate: "2026-07-20", waterMovements: [movement("flood", "2026-07-11", "2026-07-18"), movement("drain", "2026-07-18", "2026-07-20")] },
            unknown: { startDate: "2026-07-19", actualEndDate: "2026-07-21", waterMovements: [movement("alien-phase", "2026-07-19", "2026-07-21")] },
            gaps: { startDate: "2026-07-11", actualEndDate: "2026-07-20", waterMovements: [movement("flood", "2026-07-11", "2026-07-12"), movement("drain", "2026-07-18", "2026-07-20")] }
          };
          const records = Object.entries(fixtures).map(([name, row]) => ({ irrigationId: `audit-bars-${name}`, fieldId, date: row.startDate || row.plannedStartDate, method: "間断灌水", memo: name, ...row }));
          S.replace({ ...S.data(), irrigations: records });
          R.app.openInput("irrigation", "home");
          R.screens.irrigation.enterLedger("intermittent");
          return Object.keys(fixtures);
        });
        const baseline = await page.evaluate(() => ({ stored: localStorage.getItem(RiceOS.schema.STORE_KEY), data: JSON.stringify(RiceOS.state.data()) }));
        await page.evaluate(() => {
          window.auditBarWrites = 0;
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) { if (key === RiceOS.schema.STORE_KEY) window.auditBarWrites++; return original.call(this, key, value); };
        });
        const observations = {};
        for (const name of ids) {
          const button = page.locator(`[data-water-open="irrigation"][data-id="audit-bars-${name}"]`);
          assert.equal(await button.count(), 1, `${name}: fixture appears in history`);
          observations[name] = await button.evaluate(button => {
            const card = button.closest("article");
            const segments = Array.from(card.querySelectorAll(".water-movement-timeline-bar > span"));
            return { text: card.textContent, titles: segments.map(el => el.title), days: segments.map(el => Number(el.style.getPropertyValue("--movement-days"))),
              widths: segments.map(el => el.getBoundingClientRect().width),
              active: segments.filter(el => el.classList.contains("active")).length,
              overflow: segments.some(el => { const box = el.getBoundingClientRect(); return Array.from(el.children).some(child => { const style = getComputedStyle(child), rect = child.getBoundingClientRect(); return style.visibility !== "hidden" && (rect.left < box.left - 1 || rect.right > box.right + 1); }); }) };
          });
          await button.click();
          assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "detail");
          await page.locator("#appBackButton").click();
          assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "list");
        }
        await page.locator('[data-water-open="irrigation"][data-id="audit-bars-short"]').click();
        await page.locator('#waterLedgerDetail [data-water-edit]').click();
        assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "edit");
        await page.locator("#waterEditMemo").fill("discard audit edit");
        await page.locator('[data-water-view-select="input"]').click();
        assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "edit", "declined discard stays in edit");
        assert.equal(await page.locator("#waterEditMemo").inputValue(), "discard audit edit", "declined discard preserves input");
        await page.locator('[data-water-cancel-edit]').click();
        assert.equal(await page.locator("#screen-irrigation").getAttribute("data-water-view"), "detail");
        await page.locator('#appBackButton').click();
        assert.deepEqual(await page.evaluate(() => ({ stored: localStorage.getItem(RiceOS.schema.STORE_KEY), data: JSON.stringify(RiceOS.state.data()) })), baseline, "viewing and back leave persisted and in-memory records unchanged");
        assert.equal(await page.evaluate(() => window.auditBarWrites), 0, "viewing performs no saves");
        for (const [name, expected] of Object.entries({ short: [1, 3], many: Array(30).fill(1), ongoing: [3], endedOpen: [3], clampToday: [3], clampEnd: [3], futureSegment: [3] })) {
          assert.deepEqual(observations[name].days, expected, `${name}: inclusive days clipped to today/period end`);
          assert.equal(observations[name].overflow, false, `${name}: labels stay inside segments`);
          assert.ok(observations[name].widths.every(w => w > 0), `${name}: nonblank segments`);
        }
        const short = observations.short.widths;
        assert.ok(Math.abs(short[1] / short[0] - 3) < 0.1, "segment widths proportional to days");
        assert.equal(observations.ongoing.active, 1, "open phase retains active semantics");
        assert.match(observations.ongoing.text, /継続中/, "ongoing phase says ongoing");
        assert.equal(observations.endedOpen.active, 0, "ended parent closes phase presentation");
        for (const name of ["missing", "invalid", "unknown", "gaps", "overlaps"]) {
          assert.equal(observations[name].days.length, 0, `${name}: no invented segments`);
          assert.match(observations[name].text, /未記録|記録なし|確認/, `${name}: explains missing/unreliable history`);
        }
        for (const name of ["future", "planned"]) assert.equal(observations[name].days.length, 0, `${name}: not factual history`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
        assert.deepEqual(errors, []);
        await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 });
        await page.evaluate(async () => { await document.fonts.ready; document.activeElement?.blur?.(); scrollTo({ top: 0, behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 400)); });
        await page.screenshot({ path: path.join(process.env.WATER_AUDIT_SCREENSHOT_DIR || os.tmpdir(), `water-ledger-bars-${width}.png`), fullPage: true });
        console.log(JSON.stringify({ width, observations: Object.fromEntries(Object.entries(observations).map(([key, row]) => [key, { days: row.days, active: row.active, widths: row.widths, overflow: row.overflow }])) }));
        console.log(`PASS water ledger bars routes/data ${width}`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
