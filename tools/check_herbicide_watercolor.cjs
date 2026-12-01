"use strict";
const assert=require("node:assert/strict");
const {chromium,devices}=require("C:/Users/Keisuke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try {for(const width of [360,390,412,1280]) {
  const context=await browser.newContext({...(width===412?devices["Pixel 7"]:{}),viewport:{width,height:1000},serviceWorkers:"block"});
  try {
   const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
   await page.route("https://**/*",r=>r.abort());await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"networkidle"});
   await page.locator('.nav-item[data-screen="data"]:visible').click();await page.locator('[data-jump-screen="herbicide"]').click();
   const shot=async name=>{
    await page.locator("#toast:not(.hidden)").waitFor({state:"hidden",timeout:30000});
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.match(await page.locator(".hm-header > div").evaluate(el=>getComputedStyle(el,"::after").backgroundImage),/management-watercolor-approved/);
    await page.screenshot({path:`C:/Users/Keisuke/AppData/Local/Temp/rice-herbicide-watercolor-${name}-${width}.png`,fullPage:true});
   };
   await page.locator("[data-h-new]").click();await shot("new");
   await page.locator('#herbicideProgramForm [name="name"]').fill("今年の除草体系（表示確認）");
   await page.locator("[data-h-category]").fill("初期剤");await page.locator("[data-h-material-name]").fill("確認用の初期剤");
   await page.locator("[data-h-timing]").fill("登録した予定時期");await page.locator("[data-h-purpose]").fill("前年の記録と見比べるための設定");
   await page.locator("[data-h-add-step]").click();
   await page.locator("[data-h-category]").nth(1).fill("中期剤");await page.locator("[data-h-material-name]").nth(1).fill("確認用の中期剤");
   await page.locator("[data-h-timing]").nth(1).fill("登録した予定時期");await page.locator("[data-h-purpose]").nth(1).fill("残草状況を履歴に残す");
   await page.locator('#herbicideProgramForm button[type="submit"]').click();await shot("detail");
   const raw=()=>page.evaluate(()=>localStorage.getItem(RiceOS.schema.STORE_KEY)),baseline=await raw();
   await page.locator("[data-h-edit]").click();await shot("editor");await page.locator("[data-h-cancel-program]").click();
   await page.locator("[data-h-assign]").click();await shot("assignment");await page.locator("[data-h-cancel-assignment]").click();
   await page.locator("#appBackButton").click();await shot("list");
   assert.equal(await raw(),baseline);assert.deepEqual(errors,[]);
   console.log(`PASS herbicide watercolor ${width}: list/detail/new/editor/assignment, cancel unchanged`);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
