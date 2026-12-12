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
     const art=getComputedStyle(el,"::after"), style=getComputedStyle(el), box=el.getBoundingClientRect();
     const w=parseFloat(art.width),h=parseFloat(art.height);
     const right=box.right-parseFloat(art.right),bottom=box.bottom-parseFloat(art.bottom);
     const artBox={left:right-w,right,top:bottom-h,bottom};
     const textRects=Array.from(el.querySelectorAll("h2,small,.eyebrow")).flatMap(node=>{
      const range=document.createRange();range.selectNodeContents(node);return Array.from(range.getClientRects());
     });
     const overlap=textRects.some(r=>r.width>0&&r.height>0&&r.left<artBox.right&&r.right>artBox.left&&r.top<artBox.bottom&&r.bottom>artBox.top);
     return {image:art.backgroundImage,width:art.width,height:art.height,padding:parseFloat(style.paddingRight),overlap,artBox,box:{left:box.left,right:box.right,top:box.top,bottom:box.bottom},textCount:textRects.length,overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.match(result.image,/maintenance-input\/maintenance-notebook\.png/); assert.equal(result.width,"138px"); assert.equal(result.height,"102px");
    assert.ok(result.padding>=124,"Heading reserves space for notebook art");
    assert.ok(result.textCount>0,"Heading text geometry exists");
    assert.ok(result.artBox.left>=result.box.left&&result.artBox.right<=result.box.right+1,"Art stays inside heading horizontally");
    assert.ok(result.artBox.top>=result.box.top-1&&result.artBox.bottom<=result.box.bottom+1,"Art stays inside heading vertically");
    const loaded=await page.evaluate(async image=>{const img=new Image();img.src=image.match(/url\(["']?(.*?)["']?\)/)[1];await img.decode();return img.naturalWidth>0&&img.naturalHeight>0;},result.image);
    assert.equal(loaded,true,"Notebook art decodes");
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
