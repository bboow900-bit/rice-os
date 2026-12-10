"use strict";
const assert = require("node:assert/strict");
const { chromium, devices } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  try { for (const width of [360, 390, 412, 1280]) {
    const context = await browser.newContext({ ...(width === 412 ? devices["Pixel 7"] : {}), viewport: { width, height: 1000 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage(), errors = []; let approve = false;
      page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => approve ? d.accept() : d.dismiss());
      await page.route("https://**/*", r => r.abort()); await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
      const f = await page.evaluate(() => {
        RiceOS.utils.today = () => "2026-07-21";
        const S = RiceOS.state, a = S.addField("開パ上 UI確認"), b = S.addField("開パ下 UI確認"), g = S.addFieldGroup("水管理 UI確認");
        for (const id of [a, b]) S.updateField(id, { fieldGroupId: g, areaA: 20 });
        const movements = [{ movementId: "m1", phase: "flood", startDate: "2026-07-11", endDate: "2026-07-13" }, { movementId: "m2", phase: "drain", startDate: "2026-07-14", endDate: "2026-07-17" }, { movementId: "m3", phase: "flood", startDate: "2026-07-18", endDate: "2026-07-20" }, { movementId: "m4", phase: "wait", startDate: "2026-07-21", endDate: "" }];
        S.saveIrrigation({ irrigationId: "qa-notebook-water-a", fieldId: a, method: "間断灌水", date: "2026-07-11", startDate: "2026-07-11", actualEndDate: "", status: "入水待ち", periodStatus: "実施中", waterMovements: movements, memo: "田面の水がなくなった。", batchId: "qa-water-batch", batchFieldIds: [a, b] });
        S.saveIrrigation({ irrigationId: "qa-notebook-water-b", fieldId: b, method: "間断灌水", date: "2026-07-11", startDate: "2026-07-11", actualEndDate: "", status: "落水中", periodStatus: "実施中", waterMovements: [movements[0], { ...movements[1], endDate: "" }], batchId: "qa-water-batch", batchFieldIds: [a, b] });
        return { a, b, g };
      });
      const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
      const row = id => page.evaluate(id => RiceOS.state.data().irrigations.find(r => r.irrigationId === id), id);
      const view = async v => assert.equal(await page.locator('#screen-irrigation').getAttribute('data-water-view'), v);
      const tab = v => page.locator(`[data-water-view-select="${v}"]`);
      const fold = async selector => { if (!await page.locator(selector).evaluate(e => e.open)) await page.locator(`${selector} > summary`).click(); };
      const shot = async label => {
        await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 });
        await page.evaluate(async () => { await document.fonts.ready; document.activeElement?.blur?.(); scrollTo({ top: 0, behavior: 'instant' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflow`);
        assert.ok(await page.locator('#appBackButton').isVisible());
        const layout = await page.evaluate(() => {
          const head = document.querySelector('.water-notebook-head').getBoundingClientRect(), tabs = document.querySelector('.water-view-tabs').getBoundingClientRect();
          const root = document.getElementById('screen-irrigation'), active = document.getElementById(root.dataset.waterView === 'detail' ? 'waterLedgerDetail' : root.dataset.waterView === 'edit' ? 'waterEditContext' : root.dataset.waterView === 'list' ? 'waterLedgerToolbar' : 'waterTargetMode').getBoundingClientRect();
          return { headBottom: head.bottom, tabsTop: tabs.top, tabsBottom: tabs.bottom, activeTop: active.top };
        });
        assert.ok(layout.tabsTop >= layout.headBottom - 1 && layout.activeTop >= layout.tabsBottom - 1, `${label}: tabs remain above content ${JSON.stringify(layout)}`);
        const ids = await page.locator('#screen-irrigation [id]').evaluateAll(ns => ns.map(n => n.id)); assert.equal(ids.length, new Set(ids).size);
        await page.screenshot({ path: `C:/Users/Keisuke/AppData/Local/Temp/rice-water-notebook-${label}-${width}.png`, fullPage: true });
      };
      const failures = async on => page.evaluate(on => {
        if (on) { window.qaWaterNotebookSet = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v) { if (k === RiceOS.schema.STORE_KEY) throw Error('QA water notebook failure'); return window.qaWaterNotebookSet.call(this, k, v); }; }
        else { Storage.prototype.setItem = window.qaWaterNotebookSet; delete window.qaWaterNotebookSet; }
      }, on);
      await page.locator('[data-home-quick-record]').click(); await page.locator('[data-sheet-add="water"]').click();
      await page.locator('#sheetTargetMode').selectOption('field'); await page.locator('#sheetField').selectOption(f.a);
      await page.locator('#sheetOpenRecord').click(); await page.locator('[data-sheet-water-type="intermittent"]:visible').click(); await view('input');
      await page.locator('#waterDate').fill('2026-07-21'); await page.locator('#waterDate').dispatchEvent('change');
      assert.deepEqual(errors, []);
      assert.match(await page.locator('[data-water-type-card="intermittent"] .water-active-phase').textContent(), /入水待ち.*1日目/);
      assert.ok(await page.locator('[data-water-movement="intermittent-wait"]').isDisabled());
      const widths = await page.locator('[data-water-type-card="intermittent"] .water-movement-timeline-bar > span').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
      assert.equal(widths.length, 4); assert.ok(Math.abs(widths[1] / widths[0] - 4 / 3) < .08 && Math.abs(widths[3] / widths[0] - 1 / 3) < .08, 'bar widths are proportional to recorded days');
      await shot('input'); const initial = await raw(), original = await row('qa-notebook-water-a');
      await tab('list').click(); await view('list');
      await page.locator('[data-water-ledger-target]').selectOption(`field:${f.a}`); await page.locator('[data-water-ledger-year]').selectOption('2026'); await page.locator('[data-water-ledger-type]').selectOption('intermittent');
      await shot('list'); await tab('input').click(); await tab('list').click();
      assert.equal(await page.locator('[data-water-ledger-target]').inputValue(), `field:${f.a}`); assert.equal(await page.locator('[data-water-ledger-type]').inputValue(), 'intermittent');
      await page.locator('[data-water-open="irrigation"][data-id="qa-notebook-water-a"]').click(); await view('detail');
      assert.equal(await page.locator('#waterLedgerDetail .water-detail-movement-row').count(), 4); assert.equal(await raw(), initial);
      await shot('detail'); await page.locator('#waterLedgerDetail [data-water-edit]').click(); await view('edit'); await shot('edit');
      await page.locator('#waterEditMemo').fill('取り消すメモ'); await tab('input').click(); await view('edit'); assert.equal(await page.locator('#waterEditMemo').inputValue(), '取り消すメモ');
      await page.locator('[data-water-cancel-edit]').click(); await view('detail'); assert.equal(await raw(), initial);
      await page.locator('#waterLedgerDetail [data-water-edit]').click(); await page.locator('#waterEditMemo').fill('確認したメモ');
      await failures(true); await page.locator('#waterEditSubmit').click(); assert.equal(await raw(), initial); await view('edit'); assert.equal(await page.locator('#waterEditMemo').inputValue(), '確認したメモ'); await failures(false);
      await page.locator('#waterEditSubmit').click(); await view('detail'); const updated = await row('qa-notebook-water-a');
      for (const key of ['waterMovements', 'startDate', 'actualEndDate', 'batchId', 'batchFieldIds']) assert.deepEqual(updated[key], original[key], key);
      assert.equal(updated.memo, '確認したメモ');
      await page.locator('#appBackButton').click(); await view('list'); await tab('input').click();
      await page.locator('#waterDate').fill('2026-07-22'); await page.locator('#waterDate').dispatchEvent('change');
      const beforeMovement = await raw(); await page.locator('[data-water-movement="intermittent-flood"]').click(); assert.equal(await raw(), beforeMovement);
      approve = true; await failures(true); await page.locator('[data-water-movement="intermittent-flood"]').click(); assert.equal(await raw(), beforeMovement); await failures(false);
      await page.locator('[data-water-movement="intermittent-flood"]').click(); const moved = await row('qa-notebook-water-a'); assert.equal(moved.waterMovements.at(-2).endDate, '2026-07-21'); assert.equal(moved.waterMovements.at(-1).phase, 'flood');
      await fold('.water-other-types'); await page.locator('[data-water-action="saturated-start"]').click();
      await page.locator('#waterDate').fill('2026-07-23'); await page.locator('#waterDate').dispatchEvent('change');
      await page.locator('[data-water-movement="saturated-wait"]').click();
      assert.match(await page.locator('[data-water-type-card="saturated"] .water-active-phase').textContent(), /給水待ち.*1日目/);
      await shot('saturated'); await page.locator('#waterDate').fill('2026-07-24'); await page.locator('#waterDate').dispatchEvent('change'); await page.locator('[data-water-action="saturated-end"]').click();
      const saturated = await page.evaluate(id => RiceOS.state.data().irrigations.find(r => r.fieldId === id && r.method === '飽水管理'), f.a);
      assert.equal(saturated.actualEndDate, '2026-07-24'); assert.equal(saturated.waterMovements.at(-1).endDate, '2026-07-24');
      await page.evaluate(() => { const row = RiceOS.state.data().irrigations.find(r => r.irrigationId === 'qa-notebook-water-a'); RiceOS.state.saveIrrigation({ ...row, waterMovements: row.waterMovements.map((m, i) => i === row.waterMovements.length - 1 ? { ...m, startDate: '2026-07-26' } : m) }); });
      await page.locator('#waterTargetMode').selectOption('group'); await page.locator('#waterGroup').selectOption(f.g); await page.locator('#waterDate').fill('2026-07-26'); await page.locator('#waterDate').dispatchEvent('change');
      assert.match(await page.locator('[data-water-type-card="intermittent"] .water-active-phase').textContent(), /圃場ごと/);
      assert.equal(await page.locator('[data-water-movement="intermittent-flood"]').isDisabled(), false); await shot('group');
      const countA = (await row('qa-notebook-water-a')).waterMovements.length;
      await page.locator('[data-water-movement="intermittent-flood"]').click(); assert.equal((await row('qa-notebook-water-a')).waterMovements.length, countA); assert.equal((await row('qa-notebook-water-b')).waterMovements.at(-1).phase, 'flood');
      await tab('list').click(); assert.equal(await page.locator('[data-water-ledger-target]').inputValue(), `field:${f.a}`);
      await page.locator('[data-water-open="irrigation"][data-id="qa-notebook-water-a"]').click(); await page.locator('#waterLedgerDetail [data-water-edit]').click();
      approve = false; const beforeDelete = await raw(); await page.locator('#waterDeleteButton').click(); assert.equal(await raw(), beforeDelete);
      approve = true; await failures(true); await page.locator('#waterDeleteButton').click(); assert.equal(await raw(), beforeDelete); await view('edit'); await failures(false);
      await page.locator('#waterDeleteButton').click(); await view('list'); assert.equal(await row('qa-notebook-water-a'), undefined); assert.ok(await row('qa-notebook-water-b'));
      const legacyField = await page.evaluate(id => {
        const S = RiceOS.state, c = S.addField('以前の水管理 UI確認');
        S.replace({ ...S.data(), fieldWorks: [...S.data().fieldWorks, { workId: 'qa-daily-legacy', fieldIds: [c], date: '2026-07-11', workName: '間断灌水開始', legacyWaterRecord: true, memo: '元のメモを維持' }] });
        RiceOS.app.openInput('irrigation', 'home'); RiceOS.screens.irrigation.prefillFields('2026-07-27', [id, c], 'intermittent'); return c;
      }, f.b);
      const beforeLegacyPhase = await raw(), dataBeforeLegacyPhase = await page.evaluate(() => JSON.stringify(RiceOS.state.data()));
      await failures(true); await page.locator('[data-water-movement="intermittent-wait"]').click();
      assert.equal(await raw(), beforeLegacyPhase); assert.equal(await page.evaluate(() => JSON.stringify(RiceOS.state.data())), dataBeforeLegacyPhase, 'failed legacy/group phase save has no adoption side effects');
      await failures(false); await page.locator('[data-water-movement="intermittent-wait"]').click();
      const adoptedDaily = await page.evaluate(id => RiceOS.state.data().irrigations.find(r => r.fieldId === id && (r.referenceRecordIds || []).includes('qa-daily-legacy')), legacyField);
      assert.ok(adoptedDaily); assert.equal(adoptedDaily.waterMovements.at(-1).phase, 'wait'); assert.match(adoptedDaily.memo, /元のメモを維持/);
      assert.equal((await row('qa-notebook-water-b')).waterMovements.at(-1).phase, 'wait');
      assert.deepEqual(errors, []); console.log(`PASS water notebook ${width}: views, wait, intervals, group phases, save/delete failure, edit preservation, filters and back`);
    } finally { await context.close(); }
  }} finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
