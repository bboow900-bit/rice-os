"use strict";
const assert = require("node:assert/strict");
const { chromium, devices } = require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async () => {
 const browser = await chromium.launch({headless:true, executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try { for (const width of [360,390,412,1280]) {
  const context = await browser.newContext({...(width === 412 ? devices["Pixel 7"] : {}), viewport:{width,height:920}, serviceWorkers:"block"});
  try {
   const page = await context.newPage(), errors=[];
   page.on("pageerror", e=>errors.push(e.message)); page.on("dialog",d=>d.dismiss());
   await page.route("https://**/*",r=>r.abort());
   await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   const id = await page.evaluate(()=>RiceOS.state.saveMachine({name:"SR75",category:"コンバイン",maker:"確認用"}));
   const baseline = await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY));
   await page.locator('.nav-item[data-screen="data"]:visible').click();
   await page.locator('[data-jump-screen="machines"]').click();
   const check = async name => {
    const result = await page.locator("#screen-machines .machine-head > div").evaluate(el=>{
     const art=getComputedStyle(el,"::after"), box=el.getBoundingClientRect();
     const heading=el.querySelector("h2").getBoundingClientRect();
     return {image:art.backgroundImage,width:art.width,overlap:heading.right>box.right-65,overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.match(result.image,/management-watercolor-approved/); assert.equal(result.width,"65px");
    assert.equal(result.overlap,false); assert.equal(result.overflow,false);
    await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-machine-heading-${name}-${width}.png`});
   };
   await check("list");
   await page.locator(`[data-machine-open="${id}"]`).click(); await check("detail");
   await page.locator(`[data-machine-edit="${id}"]`).click(); await check("editor");
   await page.locator('#machineForm [data-machine-back]').click();
   await page.locator('[data-maintenance-add="エンジンオイル"]').click(); await check("maintenance");
   await page.locator('#maintenanceForm [data-machine-detail-back]').click();
   assert.equal(await page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline);
   assert.deepEqual(errors,[]); console.log(`PASS machine heading ${width}: list/detail/editor/maintenance, cancel and data unchanged`);
  } finally { await context.close(); }
 }} finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
