const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function checkArt(locator) {
  const art = await locator.evaluate(async image => {
    await image.decode();
    const css = getComputedStyle(image);
    return { fit:css.objectFit, visible:image.clientWidth > 0 && image.clientHeight > 0 };
  });
  assert.equal(art.visible,true,'Watercolor has a visible image box');
  assert.equal(art.fit,'contain','Watercolors must not crop');
}

async function checkCards(page) {
  const cards = page.locator('[data-outlook-field]');
  assert.equal(await cards.locator('img').count(),0,'No stage art in the outlook list');
  const [a,b] = await cards.evaluateAll(nodes => nodes.map(node => {
    const { left, right, top, width } = node.getBoundingClientRect();
    return { left, right, top, width };
  }));
  assert(a && b && a.width > 0 && a.right <= b.left && Math.abs(a.top-b.top) < 1 &&
    Math.abs(a.width-b.width) < 1,'Two equal outlook columns');
}

async function checkDetailHeader(detail) {
  const header = detail.locator('.outlook-watercolor-head > img');
  await checkArt(header);
  assert.equal(await header.getAttribute('src'),'assets/img/tab-outlook.webp','Fixed outlook heading across growth stages');
  assert.equal(await detail.locator('.outlook-preview-art,[data-rice-stage]').count(),0);
}

async function checkSingleLine(heading) {
  assert(await heading.evaluate(el => el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1),
    "Short titles must fit on one line");
}

async function checkLayout(page, state) {
  const overflow = await page.locator('#screen-outlook').evaluate(screen => {
    const nodes = screen.querySelectorAll('h2,h3,button,.outlook-source,.outlook-source img,.outlook-window,.outlook-reading,.outlook-preview-date,summary');
    return [...nodes].filter(el => {
      if (!el.getClientRects().length) return false;
      const r = el.getBoundingClientRect();
      return r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1;
    }).map(el => el.className || el.tagName);
  });
  assert.deepEqual(overflow,[],`Outlook ${state}: horizontal overflow`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,state);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("https://**/*", r => r.abort());
      await page.clock.setFixedTime(new Date("2026-08-10T03:00:00Z"));
      await page.goto("http://127.0.0.1:4182/index.html");
      const id = await page.evaluate(() => {
        const S = RiceOS.state, id = S.addField("開パ 下"), groupId = S.addFieldGroup("東地区");
        const second = S.addField("亀石 右下");
        const d = RiceOS.utils.clone(S.data());
        delete d.meta.weatherLocation;
        Object.assign(d.fields.find(f => f.fieldId === id), { fieldGroupId: groupId, areaA: 20 });
        Object.assign(d.fields.find(f => f.fieldId === second), { fieldGroupId: groupId, areaA: 30,
          varietyId: S.varieties().find(v => v.name === "コシヒカリ")?.varietyId || S.varieties()[0].varietyId });
        d.fieldWorks.push({ workId: "outlook-second", fieldIds:[second], date:"2026-05-18", cropYear:2026, workName:"田植え" });
        d.fieldWorks.push({ workId: "outlook-plant", fieldIds:[id], date:"2026-05-14", cropYear:2026, workName:"田植え" });
        d.growthLogs.push({ logId:"outlook-heading",fieldId:id,date:"2026-08-03",cropYear:2026,headingObserved:true });
        if (!S.replace(d,"Isolated outlook fixture")) throw Error("fixture rejected");
        return { id, groupId, second };
      });
      const storage = () => page.evaluate(() => localStorage.getItem(RiceOS.schema.STORE_KEY));
      const before = await storage();
      await page.locator('.nav-item[data-screen="outlook"]:visible').click();
      await page.locator('[data-outlook-group]').selectOption(id.groupId);
      await page.locator('#toast').waitFor({state:'hidden',timeout:10000});
      const card = page.locator(`[data-outlook-field="${id.id}"]`);
      assert.match(await card.innerText(), /出穂確認済み[\s\S]*収穫の目安/);
      assert.match(await page.locator('.outlook-toolbar').innerText(), /対象 2圃場/);
      const second = page.locator(`[data-outlook-field="${id.second}"]`);
      assert.match(await second.innerText(), /出穂の目安/);
      assert.doesNotMatch(await second.innerText(), /出穂確認済み/);
      await checkSingleLine(page.locator('.outlook-head h2'));
      await checkArt(page.locator('.outlook-head > img'));
      await checkCards(page);
      await checkLayout(page,'list');
      await card.scrollIntoViewIfNeeded();
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      await page.screenshot({ path:path.join(os.tmpdir(),`rice-outlook-list-${width}.png`) });
      assert.match(await page.locator('.outlook-head h2').evaluate(el=>getComputedStyle(el).fontFamily),/Mincho|Serif|serif/);
      const clipping=await page.locator('[data-outlook-field] :is(b,small,span,strong)').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2)).map(el=>el.textContent));
      assert.deepEqual(clipping,[],'Outlook card text must fit');
      await card.click();
      const detail = page.locator(".outlook-detail");
      await detail.waitFor();
      await checkSingleLine(detail.locator("h2"));
      await checkDetailHeader(detail);
      assert.match(await detail.innerText(), /見通しの根拠/);
      const sources = detail.locator('.outlook-source');
      assert.ok(await sources.count(),'Evidence rows are present');
      for (const row of await sources.all()) {
        const icon = row.locator('img');
        assert.equal(await icon.count(),1,'Each evidence row has an icon');
        assert.ok(await icon.evaluate(async image => {
          await image.decode();
          return image.naturalWidth > 0 && image.clientWidth > 0 && image.clientHeight > 0;
        }),'Each evidence icon loads and renders');
      }
      const weather = detail.locator('button[data-outlook-weather]');
      assert.ok(await weather.isVisible() && await weather.isEnabled(),'Detail weather action is available');
      assert.match(await weather.innerText(),/気象/);
      await checkLayout(page,'detail');
      const sourceClipping=await detail.locator('.outlook-source span,.outlook-source small').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2)).map(el=>el.textContent));
      assert.deepEqual(sourceClipping,[],'Source labels and explanations must wrap');
      await detail.locator(".outlook-reference-fold").first().locator(":scope > summary").click();
      assert.equal(await detail.locator(".outlook-reference-fold[open]").count(),1);
      await checkLayout(page,'expanded reference');
      await detail.locator(".outlook-reference-fold[open] > summary").click();
      await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
      await page.screenshot({ path:path.join(os.tmpdir(),`rice-outlook-detail-${width}.png`) });
      // Exercise the actual action without requesting device location or network access.
      await page.evaluate(() => {
        window.qaLocationRequests = 0;
        RiceOS.weather.ensureLocation = async () => { window.qaLocationRequests++; throw Error("QA location unavailable"); };
      });
      await weather.click();
      assert.equal(await page.evaluate(() => window.qaLocationRequests),1);
      assert.equal(await detail.locator('h2').innerText(),'開パ 下','Weather failure retains the selected field');
      assert.equal(await storage(),before,'Weather failure must leave records untouched');
      await page.locator("#appBackButton").click();
      await card.waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await storage(),before);
      await page.evaluate(fieldId=>{
        const d=RiceOS.utils.clone(RiceOS.state.data());
        d.fieldWorks=d.fieldWorks.filter(row=>!(row.fieldIds||[]).includes(fieldId));
        d.growthLogs=d.growthLogs.filter(row=>row.fieldId!==fieldId);
        RiceOS.state.replace(d,'Isolated missing-record fixture');
      },id.id);
      await page.locator('#toast').waitFor({state:'hidden',timeout:10000});
      await page.locator('.nav-item[data-screen="outlook"]:visible').click();
      await page.locator('[data-outlook-group]').selectOption(id.groupId);
      assert.equal(await card.locator('.outlook-preview-date.is-missing').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),14,'Missing-data wording must not use the large date font');
      await page.screenshot({path:path.join(os.tmpdir(),`rice-outlook-missing-${width}.png`)});
      await page.evaluate(fieldId=>RiceOS.state.updateField(fieldId,{name:'開パ下・用水路沿いの長い名前の圃場'}),id.id);
      await checkCards(page);
      assert.equal(await card.locator('h3').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Long outlook field names must wrap');
      await checkLayout(page,'missing records and long field name');
      await card.click();
      await checkDetailHeader(detail);
      assert.equal(await page.locator('.outlook-detail-head h2').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Long outlook detail names must wrap');
      await checkLayout(page,'long field name detail');
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(`PASS outlook ${width}: list, actual heading, evidence, reference, back, no writes`);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
