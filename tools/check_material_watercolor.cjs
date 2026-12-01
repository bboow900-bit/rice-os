"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:960},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="materials"]').click();
   const check=async name=>{
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    const info=await page.locator("#screen-materials > .screen-head").evaluate(el=>{
     const style=getComputedStyle(el,"::after"),r=el.getBoundingClientRect(),h=el.querySelector("h2").getBoundingClientRect();
     return {image:style.backgroundImage,overlap:h.right>r.right-65,overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.match(info.image,/management-watercolor-approved/);assert.equal(info.overlap,false);assert.equal(info.overflow,false);
    await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-material-watercolor-${name}-${width}.png`});
   };
   await page.locator("[data-material-new]").click();await check("editor");
   await page.locator("#mName").fill("配合肥料（表示確認）");await page.locator("#mUnit").fill("袋");
   await page.locator("#mStockDate").fill("2026-12-01");await page.locator("#mStockQuantity").fill("12");
   await page.locator("#saveMaterialButton").click();await check("detail");
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator("#appBackButton").click();await check("list");
   await page.locator('[data-material-mode="purchases"]').click();await check("purchases");
   await page.locator('[data-material-mode="pending"]').click();await check("pending");
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   console.log(`PASS material watercolor ${width}: editor/detail/list/purchases/pending, image and unchanged records`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
