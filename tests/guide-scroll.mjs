import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

if (!process.env.GUIDE_GAME_DIR) throw Error("Set GUIDE_GAME_DIR");
const server = spawn(process.execPath, ["scripts/serve.mjs"], {
  env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const [line] = await once(createInterface({ input: server.stdout }), "line");
const base = new URL(line.replace("Preview: ", "")).origin;
const sizes = [
  {width:1360,height:850}, {width:1180,height:820}, {width:1024,height:704},
  {width:768,height:1024}, {width:390,height:844}, {width:844,height:390}, {width:320,height:568},
];
await mkdir(".qa-browser", {recursive:true});
async function navigate(page, id) {
  await page.evaluate(id => { location.hash=id; }, id);
  await page.waitForFunction(id => document.querySelector('a[data-nav="'+id.split("/")[0]+'"]')?.getAttribute("aria-current")==="page", id);
}
async function geometry(page) {
  return page.evaluate(() => {
    const rect = sel => {
      const r=document.querySelector(sel).getBoundingClientRect();
      return [r.x,r.y,r.width,r.height].map(v=>Math.round(v));
    };
    const root=document.scrollingElement;
    const content=document.querySelector("#section-scroll");
    const header=document.querySelector("#section-head");
    const headerRect=header.getBoundingClientRect();
    const clippedControls=[...header.querySelectorAll("input, select, button")].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.left<headerRect.left-1||r.right>headerRect.right+1||
        r.top<headerRect.top-1||r.bottom>headerRect.bottom+1;
    }).map(el=>el.name||el.id||el.textContent.trim());
    return {
      rail:rect(".rail"),bar:rect(".bar"),header:rect("#section-head"),content:rect("#section-scroll"),
      root:[scrollX,scrollY,root.scrollLeft,root.scrollTop],
      body:[document.body.scrollLeft,document.body.scrollTop],
      width:innerWidth,height:innerHeight,rootWidth:root.scrollWidth,rootHeight:root.scrollHeight,
      contentOverflow:content.scrollWidth-content.clientWidth,
      headerOverflow:header.scrollWidth-header.clientWidth,
      headerVerticalOverflow:header.scrollHeight-header.clientHeight,
      clippedControls,
    };
  });
}
function checkRoot(g, label) {
  assert.deepEqual(g.root,[0,0,0,0],label+" root scroll");
  assert.deepEqual(g.body,[0,0],label+" body scroll");
  assert.ok(g.rootWidth<=g.width+1 && g.rootHeight<=g.height+1,label+" root overflow "+JSON.stringify(g));
  assert.ok(g.bar[3]<=46,label+" oversized breadcrumb "+g.bar[3]);
  assert.ok(g.header[3]<=(g.width>=1180?100:124),label+" oversized pinned header "+g.header[3]);
  assert.ok(g.content[3]>=g.height*.58,label+" less than 58% of viewport available for content "+JSON.stringify(g));
  assert.ok(g.headerOverflow<=2&&g.headerVerticalOverflow<=2,label+" header scroll/overflow "+JSON.stringify(g));
  assert.deepEqual(g.clippedControls,[],label+" clipped header controls");
  assert.ok(g.contentOverflow<=1,label+" hidden horizontal content overflow "+g.contentOverflow);
  assert.ok(g.rail[0]>=0 && g.rail[1]>=0 && g.bar[1]>=0 && g.content[1]+g.content[3]<=g.height+1,label+" outside viewport");
}
function sameChrome(a,b,label) {
  for(const key of ["rail","bar","header","content"]) assert.deepEqual(b[key],a[key],label+" shifted "+key);
  checkRoot(b,label);
}
async function state(page, selector) {
  return page.locator(selector).evaluate(e=>({x:e.scrollLeft,y:e.scrollTop,w:e.scrollWidth-e.clientWidth,h:e.scrollHeight-e.clientHeight}));
}
async function move(page, selector, x, y) {
  await page.locator(selector).evaluate((e,{x,y})=>e.scrollTo(x,y),{x,y});
}
async function touchSwipe(client, x, y, dx, dy) {
  await client.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  for(let n=1;n<=8;n++) {
    await client.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+dx*n/8,y:y+dy*n/8}]});
    await new Promise(r=>setTimeout(r,16));
  }
  await client.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
}
try {
  for(const [engine,kind] of [["chromium",chromium],["webkit",webkit]]) {
    const browser=await kind.launch();
    try {
      for(const viewport of sizes) {
        const label=engine+" "+viewport.width+"x"+viewport.height;
        const page=await browser.newPage({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:1});
        try {
          const errors=[];
          page.on("pageerror",e=>errors.push(e.message));
          await page.goto(base+"/#rewards");
          await page.waitForSelector("#section-head .section-title");
          await page.waitForFunction(()=>document.body.dataset.ready==="ready");
          await page.evaluate(async()=>{await document.fonts.ready;});
          await page.evaluate(()=>document.querySelectorAll("#section-scroll details").forEach(d=>d.open=true));
          const initial=await geometry(page);
          checkRoot(initial,label);
          const content=await state(page,"#section-scroll");
          assert.ok(content.h>10,label+" content must scroll");
          await page.evaluate(()=>window.scrollTo(999,999));
          await move(page,"#section-scroll",0,99999);
          assert.ok((await state(page,"#section-scroll")).y>0,label+" inner vertical scroll");
          sameChrome(initial,await geometry(page),label+" vertical");
          const table=page.locator("#section-scroll .table-wrap").last();
          await table.evaluate(e=>e.scrollIntoView({block:"center"}));
          const beforeTable=await state(page,"#section-scroll");
          await table.evaluate(e=>e.scrollTo(99999,99999));
          assert.ok(await table.evaluate(e=>e.scrollHeight<=e.clientHeight+1||e.scrollTop>0),label+" inner table vertical scroll");
          assert.equal((await state(page,"#section-scroll")).y,beforeTable.y,label+" table moved outer scroller");
          sameChrome(initial,await geometry(page),label+" table vertical");
          if(viewport.width<=800) {
            const nav=await state(page,"#nav");
            if(nav.w>0) {
              await move(page,"#nav",99999,0);
              assert.ok((await state(page,"#nav")).x>0,label+" horizontal menu");
              assert.equal((await state(page,"#section-scroll")).y,beforeTable.y,label+" nav moved content");
              sameChrome(initial,await geometry(page),label+" horizontal nav");
            }
          }
          await navigate(page,"waves/60/campaign");
          const wave=await geometry(page);checkRoot(wave,label+" waves");
          if(viewport.width===1180||viewport.width===390)
            await page.screenshot({path:".qa-browser/compact-waves-"+engine+"-"+viewport.width+".png"});
          const waveTable=page.locator("#section-scroll .table-wrap").first();
          await waveTable.evaluate(e=>e.scrollIntoView({block:"center"}));
          const prior=await state(page,"#section-scroll");
          if(await waveTable.evaluate(e=>e.scrollWidth>e.clientWidth+1)) {
            await waveTable.evaluate(e=>e.scrollLeft=e.scrollWidth);
            assert.ok(await waveTable.evaluate(e=>e.scrollLeft>0),label+" table horizontal");
            assert.equal((await state(page,"#section-scroll")).y,prior.y,label+" horizontal moved body");
            sameChrome(wave,await geometry(page),label+" table horizontal");
            if(engine==="chromium" && viewport.width===390) {
              await waveTable.evaluate(e=>e.scrollLeft=0);
              const b=await waveTable.boundingBox();
              const client=await page.context().newCDPSession(page);
              const y=Math.max(wave.content[1]+12,Math.min(b.y+b.height/2,wave.content[1]+wave.content[3]-12));
              await touchSwipe(client,b.x+b.width*.85,y,-b.width*.65,0);
              await page.waitForFunction(()=>document.querySelector("#section-scroll .table-wrap").scrollLeft>0);
              sameChrome(wave,await geometry(page),label+" table touch swipe");
              assert.equal((await state(page,"#section-scroll")).x,0);
              await client.detach();
            }
          }
          await navigate(page,"towers");
          checkRoot(await geometry(page),label+" towers");
          if(viewport.width===1180||viewport.width===390) {
            await page.waitForFunction(()=>[...document.querySelectorAll(".unit-card canvas")].every(c=>c.dataset.artState==="ready"));
            await page.screenshot({path:".qa-browser/compact-towers-"+engine+"-"+viewport.width+".png"});
          }
          await page.locator("[data-tower=normal]").first().click();
          const close=await page.locator("#close-detail").boundingBox();
          const detailHeader=await page.locator(".detail-bar").boundingBox();
          await move(page,"#detail-content",0,99999);
          assert.deepEqual(await page.locator("#close-detail").boundingBox(),close,label+" detail close moved");
          assert.deepEqual(await page.locator(".detail-bar").boundingBox(),detailHeader,label+" detail header moved");
          checkRoot(await geometry(page),label+" modal");
          await page.locator("#close-detail").click();
          await navigate(page,"lab");
          const lab=await geometry(page);checkRoot(lab,label+" lab");
          await move(page,"#section-scroll",0,99999);
          const labTop=(await state(page,"#section-scroll")).y;
          await page.locator("[data-field=map]").evaluate(el=>{
            el.value="Songkran";el.dispatchEvent(new Event("change",{bubbles:true}));
          });
          const after=await state(page,"#section-scroll");
          assert.ok(Math.abs(after.y-Math.min(labTop,after.h))<=2,label+" rerender changed scroll");
          sameChrome(lab,await geometry(page),label+" lab rerender");
          await navigate(page,"acquire");
          checkRoot(await geometry(page),label+" acquisition");
          assert.ok(await page.locator("[data-acquisition]").count());
          await navigate(page,"enemies");
          checkRoot(await geometry(page),label+" enemies");
          assert.equal((await state(page,"#section-scroll")).y,0,label+" route did not reset");
          await page.waitForFunction(()=>[...document.querySelectorAll(".unit-card canvas")].every(c=>c.dataset.artState==="ready"));
          assert.deepEqual(errors,[],label+" page errors");
          await page.screenshot({path:".qa-browser/scroll-"+engine+"-"+viewport.width+"x"+viewport.height+".png"});
          await navigate(page,"drops");
          checkRoot(await geometry(page),label+" drops");
          await navigate(page,"home");
          checkRoot(await geometry(page),label+" home");
          await page.evaluate(()=>{location.hash="search/glacial";});
          await page.waitForFunction(()=>document.querySelector("#crumb")?.textContent==="ค้นหา");
          checkRoot(await geometry(page),label+" search");
          console.log(label+" compact headers and independent shell, menu, table, content and modal scroll passed");
        } finally { await page.close(); }
      }
    } finally { await browser.close(); }
  }
  console.log("Scroll isolation passed in Chromium and WebKit across 7 viewports each.");
} finally { server.kill(); }
