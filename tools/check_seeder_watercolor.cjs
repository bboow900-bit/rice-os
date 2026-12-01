"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:960},serviceWorkers:"block"});
  try {
   const page=await context.newPage();page.on("dialog",d=>d.accept());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   await page.evaluate(()=>RiceOS.seederSettings.saveProfile({cropYear:2026,name:"春の播種設定（表示確認）",method:"conventional",medium:"soil",germinatedSeedGPerTray:180,bedThicknessCm:2,coverThicknessCm:0.5,rimGapCm:0.4,dial:"02",intent:"苗の様子と作業時の設定を翌年に残す。"}));
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="seeder-settings"]').click();
   const check=async name=>{
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    const art=page.locator(".ss-header-art");await art.waitFor();
    assert.match(await art.evaluate(el=>getComputedStyle(el).backgroundImage),/management-watercolor-approved/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const rect=await art.boundingBox(),heading=await page.locator(".ss-header h1").boundingBox();
    assert.ok(heading.x+heading.width<=rect.x);
    await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-seeder-watercolor-${name}-${width}.png`});
   };
   await check("list");await page.locator("[data-ss-open]").first().click();await check("detail");
   await page.locator("[data-ss-edit]").click();await check("editor");
   await page.locator("[data-ss-cancel]").click();assert.equal(await raw(),baseline);
   console.log(`PASS seeder watercolor ${width}: list/detail/editor image, no overlap, cancel unchanged`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
