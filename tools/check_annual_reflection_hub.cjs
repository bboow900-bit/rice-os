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

const snapshot = page => page.evaluate(() => ({
  raw: localStorage.getItem(RiceOS.schema.STORE_KEY),
  memory: JSON.stringify(RiceOS.state.data()),
  writes: window.auditWrites
}));

async function assertUnchanged(page, before, action) {
  const after = await snapshot(page);
  assert.equal(after.writes, before.writes, `${action}: unexpected storage write`);
  assert(after.raw === before.raw, `${action}: saved JSON changed`);
  assert(after.memory === before.memory, `${action}: in-memory data changed`);
}

async function checkClosureYears(page) {
  const year = page.locator('#annualYear');
  const start = page.locator('[data-close-start]:visible');
  const wizard = page.locator('[data-close-wizard]');
  for (const target of ['2025', '2026']) {
    await year.selectOption(target);
    assert.equal(await year.inputValue(), target);
    assert.equal(await start.getAttribute('data-close-start'), target, 'Normal closure follows the selected year after cancel');
    assert.equal(await page.locator('[data-crop-year-closure-year]').inputValue(), target);
    await start.click();
    await wizard.waitFor();
    assert.equal(await wizard.locator('header h2').innerText(), '年度の締め');
    assert((await wizard.locator(':scope > header').innerText()).includes(`${target}年産`));
    await wizard.locator('[data-close-cancel]').click();
    await wizard.waitFor({ state: 'hidden' });
  }
}

async function openGlobalSourceAndBack(page) {
  const hub = page.locator('.annual-reflection-hub');
  assert.equal(await hub.locator('[data-annual-reflection-mode="all"]').getAttribute('aria-pressed'), 'true');
  await hub.locator('[data-annual-reflection-ideas]').click();
  const memo = page.locator('#annualHubNotes').getByText('AUDIT-GLOBAL-IDEA', { exact: true });
  await memo.waitFor({ timeout: 5000 });
  // Do not scroll the target into view ourselves: the app must reveal the source.
  await page.waitForFunction(el => {
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return el.contains(hit);
  }, await memo.elementHandle(), { timeout: 5000 });
  await page.locator('#appBackButton').click();
  await hub.waitFor();
  assert.equal(await hub.locator('[data-annual-reflection-mode="all"]').getAttribute('aria-pressed'), 'true', 'Global source/back restores mode');
}

async function assertStepThree(page, note, year = '2026') {
  const wizard = page.locator('[data-close-wizard]');
  await wizard.waitFor({ timeout: 5000 });
  assert((await wizard.locator(':scope > header').innerText()).includes(`${year}年産`), `Expected ${year} closure`);
  assert(await wizard.locator('li:nth-child(3)[aria-current="step"]').isVisible(), 'Expected step 3');
  const draft = wizard.locator('[data-close-note]');
  assert(await draft.isVisible(), 'Step 3 note must be visible after returning');
  assert.equal(await draft.inputValue(), note, 'Returning to step 3 must preserve the unsaved note');
}

async function discardClosure(page) {
  const wizard = page.locator('[data-close-wizard]');
  let confirmation;
  page.once('dialog', dialog => {
    confirmation = dialog.type();
    return confirmation === 'confirm' ? dialog.accept() : dialog.dismiss();
  });
  await wizard.locator('[data-close-cancel]').click();
  assert.equal(confirmation, 'confirm', 'Discarding a written closure note must ask for confirmation');
  await wizard.waitFor({ state: 'hidden', timeout: 5000 });
}

async function checkPerformanceYearReturn(page, { fieldId, varietyId }, before) {
  const annual = page.locator('#screen-annual.active');
  const year = annual.locator('#annualYear');
  const back = page.locator('#appBackButton');
  const hub = annual.locator('.annual-reflection-hub');
  const performance = page.locator('#screen-harvest-performance.active');
  const card = performance.locator(`[data-hp-variety="${varietyId}"]`);
  const history = card.locator('[data-hp-section="history"]');
  const note = 'AUDIT-UNSAVED-CLOSURE-2025';

  const assertOriginalPlans = async () => {
    await hub.waitFor({ timeout: 5000 });
    assert.equal(await year.inputValue(), '2025', 'Reflection must restore the closure year');
    assert.match(await hub.locator('.annual-reflection-head').innerText(), /2025年産/);
    assert.equal(await hub.locator('[data-annual-reflection-mode="variety"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await hub.locator('[data-annual-reflection-scope]').inputValue(), varietyId);
    assert.match(await hub.innerText(), /AUDIT-PLAN-2025/);
    assert.doesNotMatch(await hub.innerText(), /AUDIT-PLAN-2026/);
  };
  const assertPerformance = async season => {
    await performance.waitFor({ timeout: 5000 });
    assert.equal(await performance.locator('#hpYear').inputValue(), season, 'Performance year');
    assert.equal(await performance.locator('#hpAddVariety').inputValue(), varietyId, 'Performance variety');
    assert.equal(await card.locator('[name="plan_continue"]').inputValue(), `AUDIT-PLAN-${season}`);
  };
  const assertFieldYear = async () => {
    await annual.waitFor({ timeout: 5000 });
    assert.equal(await year.inputValue(), '2026', 'Annual records must use the performance year');
    assert.equal(await annual.locator('[data-annual-field-switch]').inputValue(), fieldId);
    assert.match(await annual.locator('[data-annual-view-year], [data-annual-record-year]').innerText(), /2026年産/);
  };

  await year.selectOption('2025');
  await annual.locator('[data-close-start="2025"]').click();
  await annual.locator('[data-close-next]').click();
  await annual.locator('[data-close-next]').click();
  await annual.locator('[data-close-note]').fill(note);
  await annual.locator('[data-annual-reflection-open="variety"]').click();
  await hub.locator('[data-annual-reflection-scope]').selectOption(varietyId);
  await assertOriginalPlans();
  await hub.locator('[data-annual-harvest-performance]').click();
  await assertPerformance('2025');
  await performance.locator('#hpYear').selectOption('2026');
  await assertPerformance('2026');

  // Visit both sources without reselecting the year or variety between returns.
  if (!await history.evaluate(el => el.open)) await history.locator(':scope > summary').click();
  await history.locator(`[data-hp-field="${fieldId}"]`).click();
  await assertFieldYear();
  assert(await annual.locator('.annual-story').isVisible(), 'Expected the annual field history');
  assert(await year.isDisabled(), 'The performance year stays fixed during a closure draft');
  assert.equal(await annual.locator('.annual-log-year svg').count(), 0, 'No dropdown affordance on a fixed year');
  await page.evaluate(() => scrollTo(0,0));
  await annual.locator('[data-annual-field-settings]').click();
  await page.locator('#screen-fields.active').waitFor();
  await back.click();
  await assertFieldYear();
  assert(await year.isDisabled(), 'Returning from settings keeps the same performance year');
  const fieldNotes = await annual.locator('.annual-season-notes').innerText();
  assert.match(fieldNotes, /AUDIT-NOTE-2026/);
  assert.doesNotMatch(fieldNotes, /AUDIT-NOTE-2025/);
  await back.click();
  await assertPerformance('2026');
  await assertUnchanged(page, before, 'Returning from the 2026 field history');

  await history.locator(`[data-hp-evidence-row="water-${fieldId}-2026"] [data-hp-source-index]`).click();
  await assertFieldYear();
  const detail = annual.locator('.annual-record-detail');
  assert.match(await detail.locator('[data-annual-record-year]').innerText(), /2026年産/);
  assert.equal(await detail.locator('.annual-record-detail-memo').innerText(), 'AUDIT-WATER-2026');
  await back.click();
  await assertPerformance('2026');
  await back.click();
  await assertOriginalPlans();
  await back.click();
  await assertStepThree(page, note, '2025');
  assert.equal(await year.inputValue(), '2025');
  await assertUnchanged(page, before, 'Returning through 2026 performance to the 2025 closure draft');
  await discardClosure(page);
  assert(await annual.locator('[data-annual-hub-panel="fields"]').isVisible(), 'Cancel restores the normal field list');
  assert(await year.isEnabled(), 'Leaving closure restores year selection');
  assert.equal(await year.inputValue(), '2025');
  await assertUnchanged(page, before, 'Discarding the restored 2025 draft');
}

async function checkWaterSwitch(page, { fieldId, otherFieldId }) {
  await page.locator('[data-annual-hub-view="compare"]').click();
  await page.locator(`[data-annual-hub-compare-field="${fieldId}"]`).click();
  const more = page.locator('details.annual-compare-more');
  const water = more.locator('[data-annual-compare-filter="water"]');
  if (!await more.evaluate(el => el.open)) await more.locator(':scope > summary').click();
  await water.click();
  const field = page.locator('[data-annual-field-switch]');
  const checkWater = async id => {
    assert.equal(await field.inputValue(), id);
    assert(await more.evaluate(el => el.open), 'Comparison must stay expanded');
    assert(await water.isVisible(), 'Water filter must stay visible');
    assert(await water.evaluate(el => el.classList.contains('active') || el.getAttribute('aria-pressed') === 'true'), 'Water filter must stay selected');
    const records = more.locator('.annual-compare-history-grid [data-annual-record-open-id]:visible');
    assert.deepEqual(await records.evaluateAll(rows => rows.map(row => row.dataset.annualRecordOpenId)),
      [`water-${id}-2026`, `water-${id}-2025`], 'Both years must show water records for the selected field');
  };
  await checkWater(fieldId);
  await field.selectOption(otherFieldId);
  await checkWater(otherFieldId);
  await page.locator('#appBackButton').click();
  await page.locator('[data-annual-hub-view="fields"]').click();
}

async function checkFieldNotes(page, fieldId, before) {
  await page.locator(`[data-annual-hub-open-field="${fieldId}"]`).click();
  const story = page.locator('.annual-story');
  await story.waitFor();
  assert.equal(await page.locator('[data-annual-field-switch]').inputValue(), fieldId);

  await page.locator('[data-season-note-add]').click();
  const date = page.locator('[data-season-note-date]');
  const memo = page.locator('[data-season-note-memo]');
  await date.fill('2026-05-14');
  await memo.fill('AUDIT-UNSAVED-NOTE');
  for (const filter of ['[data-annual-history-category="water"]', '[data-annual-record-focus="routine"]']) {
    if (!await story.locator(filter).isVisible()) await story.locator('.annual-history-filter > summary').click();
    await story.locator(filter).click();
    assert.equal(await story.locator(filter).getAttribute('aria-pressed'), 'true');
    assert.equal(await date.inputValue(), '2026-05-14', 'Filtering preserves the note date');
    assert.equal(await memo.inputValue(), 'AUDIT-UNSAVED-NOTE', 'Filtering preserves the note draft');
  }
  await page.locator('[data-season-note-cancel]').click();
  assert(!await memo.isVisible(), 'Season note editor closes on cancel');

  const add = page.locator('[data-carryover-add]');
  const edit = page.locator('[data-carryover-edit]');
  const text = page.locator('[data-carryover-text]');
  const cancel = page.locator('[data-carryover-cancel]');
  await add.click();
  await text.fill('AUDIT-DISCARD-NEW');
  await cancel.click();
  assert(await add.isVisible(), 'New carryover canceled without creating a record');
  await assertUnchanged(page, before, 'Viewing and canceling unsaved notes');

  const save = async value => {
    await text.fill(value);
    await page.locator('[data-carryover-note-save]').click();
    await edit.waitFor({ timeout: 5000 });
    assert(await page.locator('.annual-carryover-notes').getByText(value, { exact: true }).isVisible());
    const saved = await snapshot(page);
    const notes = raw => JSON.parse(raw).fields.flatMap(field => field.seasonNotes || []);
    const target = note => note.fieldId === fieldId && Number(note.season) === 2026 && note.kind === 'carryover';
    const persisted = notes(saved.raw);
    const rows = persisted.filter(target);
    assert.equal(rows.length, 1, 'Exactly one carryover for the selected field and year');
    assert.equal(rows[0].text, value);
    assert(rows[0].noteId, 'Saved carryover must have an ID');
    assert.deepEqual(notes(saved.memory), persisted, 'In-memory and persisted notes agree');
    assert.deepEqual(persisted.filter(row => !target(row)), notes(before.raw), 'Other notes are untouched');
    return rows[0].noteId;
  };
  await add.click();
  assert.equal(await text.inputValue(), '', 'Canceled new draft does not reappear');
  const id = await save('AUDIT-NEW-CARRY');
  await edit.click();
  assert.equal(await text.inputValue(), 'AUDIT-NEW-CARRY');
  assert.equal(await save('AUDIT-EDITED-CARRY'), id, 'Editing must update the original record');

  const edited = await snapshot(page);
  await edit.click();
  await text.fill('AUDIT-DISCARD-EDIT');
  await cancel.click();
  assert(await edit.isVisible(), 'Edit canceled');
  assert(await page.locator('.annual-carryover-notes').getByText('AUDIT-EDITED-CARRY', { exact: true }).isVisible());
  await page.locator('#appBackButton').click();
  await story.waitFor({ state: 'hidden' });
  await assertUnchanged(page, edited, 'Canceling edits and returning to the list');
}

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", isMobile: true, hasTouch: true });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", e => errors.push(e.message));
        await page.route("https://**/*", r => r.abort());
        await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: "networkidle" });
        const fixture = await page.evaluate(() => {
          const S = RiceOS.state, fieldId = S.addField("Audit reflection field"), varietyId = S.addVariety("Audit reflection variety");
          const otherFieldId = S.addField("Audit second field");
          S.updateField(fieldId, { varietyId, areaA: 20 });
          for (const season of [2025, 2026]) {
            // Real water records populate the year selector and identify both comparison columns.
            for (const id of [fieldId, otherFieldId]) {
              const date = `${season}-05-20`;
              if (!S.saveDryPeriod({ dryPeriodId: `water-${id}-${season}`, fieldId: id, cropYear: season,
                date, startDate: date, actualEndDate: `${season}-05-27`, memo: `AUDIT-WATER-${season}` })) throw Error("Water fixture rejected");
            }
            if (!S.saveSeasonNote({ fieldId, season, date: `${season}-09-20`, text: `AUDIT-NOTE-${season}` })) throw Error("Note fixture rejected");
            if (!S.saveCarryoverNote({ fieldId, season, date: `${season}-09-20`, text: `AUDIT-CARRY-${season}` })) throw Error("Carryover fixture rejected");
            if (!S.saveHarvestYearReview({ season, varietyId, fieldIds: [fieldId], plans: { continue: `AUDIT-PLAN-${season}`, change: "", undecided: "" } })) throw Error("Plan fixture rejected");
          }
          if (!S.saveNextSeasonIdea({ text: "AUDIT-GLOBAL-IDEA" })) throw Error("Idea fixture rejected");
          window.auditWrites = 0;
          for (const method of ["setItem", "removeItem", "clear"]) {
            const original = Storage.prototype[method];
            Storage.prototype[method] = function (...args) { window.auditWrites++; return original.apply(this, args); };
          }
          return { fieldId, otherFieldId, varietyId };
        });
        const before = await snapshot(page);
        assert(before.raw, 'Missing saved fixture');
        await page.locator('.nav-item[data-screen="annual"]:visible').click();
        await checkPerformanceYearReturn(page, fixture, before);
        console.log(`PASS ${width}: 2025 closure draft -> 2026 performance, field history and evidence -> 2025 variety and draft, zero writes`);
        await checkClosureYears(page);
        await assertUnchanged(page, before, 'Starting and canceling normal closures');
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
        await openGlobalSourceAndBack(page);
        await hub.locator('[data-close-start]').click();
        await page.locator('[data-close-next]').click();
        await page.locator('[data-close-next]').click();
        const note = 'AUDIT-UNSAVED-CLOSURE';
        await page.locator('[data-close-note]').fill(note);
        await shot('wizard-step3');
        await page.locator('[data-annual-reflection-open="all"]').click();
        await openGlobalSourceAndBack(page);
        await page.locator('#appBackButton').click();
        await assertStepThree(page, note);

        const openCompare = page.locator('[data-close-open-compare]');
        await openCompare.click();
        const comparison = page.locator('.annual-hub-compare');
        await comparison.waitFor();
        const compareField = comparison.locator(`[data-annual-hub-compare-field="${fixture.fieldId}"]`);
        assert(await compareField.isVisible(), 'Comparison list opens');
        assert.match(await comparison.locator('.annual-compare-year-pair').innerText(), /2026.*2025/);
        await page.locator('#appBackButton').click();
        assert(!await comparison.isVisible(), 'Common back leaves the comparison list');
        await assertStepThree(page, note);

        await openCompare.click();
        await compareField.click();
        await page.locator('[data-annual-close-compare]').click();
        await assertStepThree(page, note);

        if (process.env.ANNUAL_REFLECTION_ROUTE_AUDIT === '1') {
          await page.evaluate(({ fieldId }) => {
            if (!RiceOS.navigation.openField(fieldId, { destination: 'annual-compare', season: 2026, origin: 'annual' })) throw Error('Real comparison route rejected');
          }, fixture);
          console.log('ROUTE before', await page.evaluate(() => RiceOS.navigation.current()));
          await page.locator('[data-annual-close-compare]').click();
          await assertStepThree(page, note);
          assert.notEqual(await page.evaluate(() => RiceOS.navigation.current()?.options?.destination), 'annual-compare', 'Close must pop real comparison route');
        }
        await page.locator('[data-annual-reflection-open="field"]').click();
        await hub.locator('[data-annual-reflection-scope]').selectOption(fixture.fieldId);
        await hub.locator(`[data-annual-hub-open-field="${fixture.fieldId}"]`).first().click();
        await page.locator('.annual-story').waitFor();
        await page.locator('#appBackButton').click();
        await hub.waitFor();
        assert.equal(await hub.locator('[data-annual-reflection-scope]').inputValue(), fixture.fieldId, 'Wizard source/back preserves scope');
        await page.locator('#appBackButton').click();
        await assertStepThree(page, note);
        await page.locator('[data-close-next]').click();
        assert(await page.locator('[data-close-save]').isDisabled(), 'Unchecked confirmation prevents closure');
        await page.locator('[data-close-confirm]').check();
        assert(await page.locator('[data-close-save]').isDisabled(), 'No shipments prevents initial closure even after confirmation');
        await discardClosure(page);
        assert(await page.locator('.annual-reflection-hub [data-close-start="2026"]').isVisible(), 'Cancel returns to the originating reflection hub');
        await page.locator('#appBackButton').click();
        assert(await page.locator('[data-annual-hub-panel="fields"]').isVisible(), 'Common back returns to the field list');
        assert.equal(await page.locator('#annualYear').inputValue(), '2026');
        await assertUnchanged(page, before, 'Reflection, comparison and discarding the closure draft');
        await checkWaterSwitch(page, fixture);
        await assertUnchanged(page, before, 'Switching comparison fields');
        await checkFieldNotes(page, fixture.otherFieldId, before);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}: reflection, closure year and draft returns, water comparison, carryover create/edit, zero writes on viewing and cancel`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { server.closeAllConnections(); server.close(); });
