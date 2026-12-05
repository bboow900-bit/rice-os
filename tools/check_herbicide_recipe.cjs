"use strict";
const assert = require("node:assert/strict");
const { chromium, devices } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

(async () => {
  const browser = await chromium.launch({ headless:true, executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe" });
  try {
    for (const width of [360,390,412,1280]) {
      const context = await browser.newContext({ ...(width === 412 ? devices["Pixel 7"] : {}), viewport:{ width, height:1000 }, serviceWorkers:"block" });
      try {
        const page = await context.newPage(), errors = [];
        let approve = false;
        page.on("pageerror", error => errors.push(error.message));
        page.on("dialog", dialog => approve ? dialog.accept() : dialog.dismiss());
        await page.route("https://**/*", route => route.abort());
        await page.goto("http://127.0.0.1:4182/index.html", { waitUntil:"networkidle" });
        const fixture = await page.evaluate(() => {
          const S = RiceOS.state, H = RiceOS.herbicide;
          const first = S.addField("確認用 A"), second = S.addField("確認用 B");
          const program = H.saveProgram({ name:"残草対策体系 A", reviewYears:3, steps:[
            { category:"初期剤", materialName:"初期剤 A", plannedTiming:"田植え時", purpose:"前年の記録を踏まえた選択" },
            { category:"初中期剤", materialName:"一発処理剤 B", plannedTiming:"田植え後", purpose:"圃場で確認した雑草を記録" },
            { category:"中後期剤", materialName:"中後期剤 C", plannedTiming:"残草を見て判断", purpose:"登録した選択理由" }
          ] });
          const unknown = H.saveProgram({ name:"未割当・任意区分", reviewYears:2, steps:[{ category:"独自の確認区分", materialName:"自由入力の長い除草剤名が省略されても詳細ですべて読める確認用資材", plannedTiming:"未定", purpose:"<script>は文字として表示" }] });
          if (!program || !unknown) throw Error("program fixture failed");
          const old = H.assignProgram({ programId:program.programId, year:2025, fieldIds:[first] });
          const replaced = H.assignProgram({ programId:program.programId, year:2026, fieldIds:[first,second] });
          H.assignProgram({ programId:program.programId, year:2026, fieldIds:[first,second] });
          H.saveObservation({ assignmentId:old[0].assignmentId, fieldId:first, date:"2025-08-01", status:"一部残草", weeds:["記録した雑草"], memo:"前年の効果メモを保持" });
          H.saveObservation({ assignmentId:replaced[0].assignmentId, fieldId:first, date:"2026-08-01", status:"良好", memo:"変更前の観察も保持" });
          return { program:program.programId, unknown:unknown.programId, assignments:H.assignments().filter(a => a.programId === program.programId).length };
        });
        const raw = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
        const baseline = await raw();
        const shot = async name => {
          await page.evaluate(() => scrollTo({ top:0, behavior:"instant" }));
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} horizontal overflow`);
          await page.screenshot({ path:`C:/Users/Keisuke/AppData/Local/Temp/rice-herbicide-recipe-${name}-${width}.png`, fullPage:true });
        };
        await page.locator('.nav-item[data-screen="data"]:visible').click();
        await page.locator('[data-jump-screen="herbicide"]').click();
        await shot("list");
        await page.locator(`[data-h-detail="${fixture.program}"]`).click();
        assert.equal(await page.locator('.hm-treatment-summary').count(),3);
        assert.equal(await page.locator('.hm-growth-art').count(),0);
        assert.equal(await page.locator('.hm-treatment-summary .hm-step-art').count(),3);
        assert.equal(await page.locator('.hm-treatment-summary .hm-treatment-title b').first().textContent(),"初期剤 A");
        assert.match(await page.locator('.hm-header').textContent(),/残草対策体系 A/);
        assert.match(await page.locator('.hm-assignment-entry').textContent(),/2026/);
        assert.match(await page.locator('.hm-assignment-entry').textContent(),/2/);
        await shot("detail");
        const first = page.locator('.hm-treatment-summary').first();
        if (width === 412) await first.tap(); else await first.click();
        assert.equal(await first.locator('..').getAttribute('open'),"");
        await shot("step-open");
        await first.click();
        await page.locator('[data-h-reasons] > summary').click();
        assert.match(await page.locator('[data-h-reasons]').textContent(),/前年の記録/);
        await page.locator('[data-h-reasons] > summary').click();
        await page.locator('.hm-assignment-history > summary').click();
        assert.equal(await page.locator('.hm-assignment-history .hm-assignment-record').count(),fixture.assignments);
        for (const summary of await page.locator('.hm-assignment-history .hm-assignment-record > summary').all()) await summary.click();
        assert.match(await page.locator('.hm-assignment-history').textContent(),/前年の効果メモを保持/);
        assert.match(await page.locator('.hm-assignment-history').textContent(),/変更前の観察も保持/);
        await shot("history");
        await page.locator('[data-h-edit-secondary]').click();
        const input = page.locator('#herbicideProgramForm [name="name"]');
        await input.fill("取消確認");
        await page.locator('#appBackButton').click();
        assert.equal(await input.inputValue(),"取消確認");
        assert.equal(await raw(),baseline);
        await shot("editor");
        approve = true;
        await page.locator('#appBackButton').click();
        approve = false;
        await page.locator('[data-h-assign]').click();
        await shot("assignment");
        await page.locator('[data-h-cancel-assignment]').click();
        await page.locator('#appBackButton').click();
        await page.locator(`[data-h-detail="${fixture.unknown}"]`).click();
        assert.match(await page.locator('.hm-treatment-summary').textContent(),/独自の確認区分/);
        assert.match(await page.locator('.hm-assignment-entry').textContent(),/未割当/);
        await page.locator('.hm-treatment-summary').click();
        assert.match(await page.locator('.hm-treatment-item').textContent(),/<script>は文字として表示/);
        await shot("unknown");
        await page.locator('[data-h-edit]').click();
        assert.equal(await page.locator('[data-h-category]').inputValue(),"独自の確認区分");
        await page.locator('[data-h-cancel-program]').click();
        const asset = await page.evaluate(async () => {
          const image = new Image(); image.src = 'assets/images/herbicide/recipe-watercolor-atlas.png'; await image.decode();
          const c = document.createElement('canvas'); c.width=image.width; c.height=image.height;
          const ctx=c.getContext('2d'); ctx.drawImage(image,0,0);
          const d=ctx.getImageData(0,0,c.width,c.height).data;
          let painted=0, transparent=0;
          for(let i=3;i<d.length;i+=4) { if(d[i]>128)painted++; if(d[i]===0)transparent++; }
          return { painted,transparent,width:image.width };
        });
        assert.ok(asset.painted>10000 && asset.transparent>10000,JSON.stringify(asset));
        assert.equal(await raw(),baseline);
        assert.deepEqual(errors,[]);
        console.log(`PASS recipe herbicide ${width}: all views, treatment folds, five snapshots, observations, unknown category, dirty guard and unchanged data; art ${asset.width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
