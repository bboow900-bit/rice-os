"use strict";
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path"), os = require("node:os");
const sourceFile = path.join(__dirname, "check_pop_ui_mobile.cjs");
let source = fs.readFileSync(sourceFile, "utf8");
source = source.replace('"Horizontal overflow"', 'JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll("body *")].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(el=>({tag:el.tagName,cls:el.className,width:el.getBoundingClientRect().width,right:el.getBoundingClientRect().right}))))');
source = source.replace('await page.locator(`[data-home-summary-action="${key}"] b`).innerText(),"1"', 'parseInt(await page.locator(`[data-home-summary-action="${key}"] b`).innerText(),10),1');
source = source.replace('"山あいの用水路沿い・東側の長い名前の圃場"', '"開パ 下・用水路沿いの長い名前の圃場"');
source = source.replace('if (!S.replace(d,"QA pop fixture"))', `
        d.schedules.push({scheduleId:"qa-pop-plan",date:"2026-08-20",title:"追肥",fieldIds:[growing],status:"予定"});
        if (!S.replace(d,"QA pop fixture"))`);
// The seasonal watercolor now fades behind the title. Its painted layer must
// stay behind the text, and the title must not intersect the record button.
source = source.replace('await noOverlap(homeArt,page.locator(".home-pop-header h1"));', `
      const heading = page.locator(".home-pop-header h1");
      assert.equal(await heading.innerText(),"今日の田んぼ");
      await noOverlap(heading,page.locator("[data-home-quick-record]"));
      assert(await homeArt.evaluate(img => {
        const css=getComputedStyle(img),title=img.parentElement.querySelector("h1");
        return Number(css.zIndex)<0 && css.maskImage!=="none" && title.scrollWidth<=title.clientWidth+1;
      }),"The watercolor must fade behind an unclipped title");`);
const start = source.indexOf('      await page.locator(\'.nav-item[data-screen="annual"]:visible\').click();');
const end = source.indexOf('    } finally { await context.close(); }', start);
if (start < 0 || end < 0) throw Error("Home test source hook not found");
source = source.slice(0, start) + `
      const summary = page.locator('.home-decision-summary > button');
      const boxes = await summary.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};}));
      assert.equal(boxes.length,4);
      assert(Math.abs(boxes[0].y-boxes[1].y)<1,'Summary first pair must share a row');
      assert(Math.abs(boxes[2].y-boxes[3].y)<1,'Summary second pair must share a row');
      assert(boxes[2].y>boxes[0].y,'Summary must be two rows');
      assert(boxes.every(r=>r.h>=44),'Summary targets at least44px');
      const colors = await summary.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
      assert.equal(new Set(colors).size,4,'Each status has a distinct background');
      assert.match(await page.locator('[data-home-summary-action="water"]').innerText(),/水管理中/);
      assert(await page.locator('[data-home-plan="qa-pop-plan"]').isVisible());
      const headings=await page.locator('.home-pop-header h1,.home-summary-heading,.home-decision-section-head h3').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).fontFamily));
      assert(headings.every(font=>/Mincho|Serif|serif/.test(font)),'Heading font follows watercolor reference');
      const active = page.locator('.home-decision-card').filter({hasText:'開パ 下'}).first();
      await active.scrollIntoViewIfNeeded();
      await active.locator('img.stage').evaluate(img=>img.decode());
      const clipped = await active.locator('b,small,.home-water-quick-action,.home-water-quick-open').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length && (el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+2)).map(el=>el.textContent.trim()));
      assert.equal(clipped.length,0,'Home card text must fit without clipping: '+clipped.join(' / '));
      await active.screenshot({path:path.join(os.tmpdir(),'rice-home-watercolor-card-'+width+'.png')});
      await active.locator('[data-home-toggle-field]').click();
      assert.equal(await active.locator('[data-home-toggle-field]').getAttribute('aria-expanded'),'true');
      assert.equal(await raw(),baseline,'Expanding must not mutate stored data');
      await active.locator('[data-home-toggle-field]').click();
      await page.locator('[data-home-summary-action="overdue"]').click();
      await page.locator('#screen-calendar.active').waitFor();
      assert.match(await page.locator('#selectedDateTitle').innerText(),/8月19日/);
      await page.locator('.nav-item[data-screen="home"]:visible').click();
      await page.locator('[data-home-plans-calendar]').click();
      await page.locator('#screen-calendar.active').waitFor();
      assert.match(await page.locator('#selectedDateTitle').innerText(),/8月20日/,'Calendar shortcut restores today after viewing overdue plans');
      assert.equal(await page.locator('#selectedDateEntries [data-calendar-action="complete"][data-id="qa-pop-plan"]').count(),1);
      assert.equal(await raw(),baseline,'Calendar shortcuts leave the pending plan unchanged');
      await page.locator('.nav-item[data-screen="home"]:visible').click();
      await page.locator('[data-home-summary-action="candidate"]').click();
      assert.equal(await raw(),baseline,'Summary shortcuts must not mutate farm records');
      await page.locator('.nav-item[data-screen="home"]:visible').click();
      await page.evaluate(()=>window.scrollTo(0,0));
      await shot('home-final');
      assert.deepEqual(errors,[]);
      console.log('PASS watercolor home '+width+': 2x2 summary, routes, expansion, no storage writes');
` + source.slice(end);
vm.runInNewContext(source, { require, __dirname, __filename: sourceFile, console, process, Buffer, setTimeout, clearTimeout }, {filename:sourceFile});
