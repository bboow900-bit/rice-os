"use strict";
const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXE});
  try {
    for (const width of [360,390,1280]) {
      const ctx=await browser.newContext({viewport:{width,height:810},isMobile:width<600,hasTouch:true,serviceWorkers:"block",locale:"ja-JP"});
      const page=await ctx.newPage(), errors=[];
      await page.route("https://**/*",r=>r.abort());
      page.on("pageerror",e=>errors.push(e.message));
      await page.goto("http://127.0.0.1:4182/index.html",{waitUntil:"load"});
      const result=await page.evaluate(async()=>{
        const failures=[], screens=[...document.querySelectorAll(".screen[id^=screen-]")];
        for(const screen of screens) {
          const name=screen.id.slice(7);
          RiceOS.app.show(name,{scrollTop:0});
          if(!screen.classList.contains("active")) throw Error("Missing screen: "+name);
          const button=document.getElementById("voiceWorkOpen");
          for(const top of [0,500]) {
            window.scrollTo({top,behavior:"instant"});
            await new Promise(requestAnimationFrame);
            const r=button.getBoundingClientRect();
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if(!button.contains(hit) || r.height<43 || r.right>innerWidth || r.top<0) {
              failures.push([name,top,r.x,r.y,r.width,r.height,hit?.id||hit?.className]);
            }
          }
        }
        return {count:screens.length,failures};
      });
      console.log("Header",width,JSON.stringify(result));
      assert.deepEqual(result.failures,[]);
      assert.deepEqual(errors,[]);
      await ctx.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
