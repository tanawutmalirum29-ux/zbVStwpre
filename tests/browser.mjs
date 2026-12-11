import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { mockUpstream, verifyCurrentArtwork } from "./browser-art.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),dist=join(root,"dist");
const catalog=JSON.parse(await readFile(join(dist,"catalog.json"),"utf8"));
const require=createRequire(import.meta.url);
let chromium;
try{({chromium}=require("playwright"));}
catch{({chromium}=require(join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,"playwright")));}
const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".json":"application/json",".webp":"image/webp",".png":"image/png",".woff":"font/woff",".woff2":"font/woff2"};
const server=createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  const path=resolve(dist,"."+(pathname==="/"?"/index.html":pathname));
  if(!path.startsWith(dist+sep))return res.writeHead(403).end();
  const data=await readFile(path);res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream","Cache-Control":"no-store"}).end(data);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base=`http://127.0.0.1:${server.address().port}/archive.html`;
const output=process.env.PREVIEW_QA_OUTPUT||join(root,".qa-browser");await mkdir(output,{recursive:true});
const launch={headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]};
if(process.env.PREVIEW_CHROMIUM)launch.executablePath=process.env.PREVIEW_CHROMIUM;
if(process.env.PREVIEW_CHROMIUM_MODULE){
 const {default:binary}=await import(pathToFileURL(process.env.PREVIEW_CHROMIUM_MODULE).href);
 launch.executablePath=await binary.executablePath();launch.args=binary.args;
}
let browser;const failures=[],samples=[],errors=[];
try{
 browser=await chromium.launch(launch);
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
 await mockUpstream(page,catalog);
 page.on("pageerror",error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem("tvz_player","preview-must-not-change-this-save"));
 await page.goto(base);await page.waitForFunction(()=>document.body.dataset.ready==="ready");
 await page.evaluate(()=>document.fonts.ready);
 async function sample(label){
  const result=await page.evaluate(()=>{
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden";
   const targets=[...document.querySelectorAll("button,input,select,summary,#focusBody,#focusVisual,.stage,.log,.scene-note[open] p")].filter(visible);
   const bad=targets.flatMap(e=>{
    const r=e.getBoundingClientRect(),name=e.id||e.dataset.controlTab||e.textContent.trim().slice(0,35);
    const out=r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5;
    const overflow=e.id==="focusBody"&&(e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1);
    return out||overflow?[{name,out,overflow,rect:{x:r.x,y:r.y,w:r.width,h:r.height},scroll:e.scrollHeight,client:e.clientHeight}]:[];
   });
   const canvas=document.querySelector("#arena").getBoundingClientRect();
   const pageOverflow=document.documentElement.scrollHeight>innerHeight+1||document.documentElement.scrollWidth>innerWidth+1;
   return {size:[innerWidth,innerHeight],view:document.body.dataset.view,pageOverflow,bad,canvas:{width:canvas.width,height:canvas.height}};
  });
  samples.push({label,...result});
  if(result.pageOverflow||result.bad.length)failures.push({label,...result});
 }
 const sizes=[[1440,900],[1280,720],[1024,768],[768,1024],[390,844],[375,667],[844,390],[667,375]];
 for(const [width,height]of sizes){
  await page.setViewportSize({width,height});await page.locator("button[data-view=lab]").click();
  for(const panel of ["units","appearance","scenario"]){
   await page.locator(`[data-control-tab=${panel}]`).click();await sample(`lab/${panel}/${width}x${height}`);
  }
  await page.locator(".scene-note summary").click();await sample(`lab/note/${width}x${height}`);await page.locator(".scene-note summary").click();
  await page.screenshot({path:join(output,`lab-${width}x${height}.png`)});
  await page.locator("button[data-view=focus]").click();
  for(const category of ["towers","zombies","skins","effects","icons","art","ranks","maps","gacha","waves","rewards","sound"]){
   await page.locator("#categorySelect").selectOption(category);
   await sample(`focus/${category}/${width}x${height}`);
   while(await page.locator("#detailNext").isEnabled()){
    await page.locator("#detailNext").click();await sample(`focus/${category}/details/${width}x${height}`);
   }
  }
  await page.locator("#categorySelect").selectOption("towers");
  await page.locator("#collection").selectOption("legacy");await sample(`focus/legacy/${width}x${height}`);
  await page.locator("#collection").selectOption("active");
  await page.screenshot({path:join(output,`focus-${width}x${height}.png`)});
 }

 await writeFile(join(output,"layout-report.json"),JSON.stringify({samples,failures,errors},null,2));
 console.log(`Viewport pass completed: ${samples.length} samples, ${failures.length} layout failures`);
 // Current and fallback art have separate controls, including Obsidian and unused files.
 await page.setViewportSize({width:1280,height:720});
 await page.locator("#categorySelect").selectOption("skins");await page.locator("#search").fill("obsidian");
 assert.match(await page.locator("#focusTitle").textContent(),/Obsidian/);
 assert.equal(await page.locator("#focusViewer").getAttribute("data-collection"),"active");
 await page.locator("#search").fill("");await page.locator("#categorySelect").selectOption("art");
 const archivedImage=catalog.archiveImages[0];
 if(archivedImage){
  await page.locator("#search").fill(archivedImage);
  assert.equal(await page.locator("#focusPosition").textContent(),"0 / 0");
  await page.locator("#collection").selectOption("legacy");assert.ok((await page.locator("#focusKey").textContent()).includes(archivedImage));
  assert.equal(await page.locator("#focusActions button").count(),0,"archived assets are not combat choices");
 }
 await page.locator("#search").fill("");await page.locator("#collection").selectOption("active");

 // Diamond amounts are explicitly selected visual examples. The source game
 // no longer exposes a random client payout to simulate.
 await page.locator("#categorySelect").selectOption("effects");await page.locator("#search").fill("บอสตาย / ตัวอย่างเพชร");
 assert.match(await page.locator("#focusTitle").textContent(),/ตัวอย่างเพชร/);
 assert.doesNotMatch(await page.locator("#focusActions").textContent(),/สุ่ม 10,000/);
 assert.equal(await page.locator('#drop option[value="random"]').count(),0,"preview does not invent random diamond payouts");
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await sample("reward-example-after-resize");
 await page.locator("#focusActions button").filter({hasText:"เล่นเอฟเฟกต์"}).click();
 await page.waitForFunction(()=>document.body.dataset.ready==="ready");
 await page.locator("#loop").uncheck();await page.waitForSelector("#fieldLoot .field-pickup");
 await page.locator("#fieldLoot").evaluate(layer=>layer.getAnimations({subtree:true}).forEach(animation=>animation.pause()));
 assert.equal(await page.locator("#fieldLoot .crystals .currency-value").textContent(),"10","the selected reward example reaches the game's field loot renderer");
 await sample("reward-example-in-scene");await page.screenshot({path:join(output,"reward-example.png")});
 assert.equal(await page.evaluate(()=>localStorage.getItem("tvz_player")),"preview-must-not-change-this-save");
 await page.locator("button[data-view=overview]").click();
 assert.equal(await page.locator("#focusViewer").isVisible(),false);
 assert.equal(await page.locator("#catalog").isVisible(),true);

 // A cold Songkran scene must remain hidden until its selected atlas is decoded.
 const slow=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});
 await mockUpstream(slow,catalog);
 let release;const gate=new Promise(resolve=>release=resolve);let requested=false;
 await slow.route("**/songkran-towers.webp",async route=>{requested=true;await gate;await route.continue();});
 await slow.goto(base);await slow.waitForFunction(()=>document.body.dataset.ready==="ready");
 await slow.locator("[data-control-tab=appearance]").click();await slow.locator("#skin").selectOption("Songkran");await slow.locator("#zSkin").selectOption("Songkran");await slow.locator("#theme").selectOption("Songkran");
 await slow.locator("#apply").click();
 await slow.waitForFunction(()=>getComputedStyle(document.querySelector("#arena")).visibility==="hidden");
 assert.ok(requested,"the selected festival atlas is requested");release();
 await slow.waitForFunction(()=>document.body.dataset.ready==="ready");
 assert.equal(await slow.locator("#skin").inputValue(),"Songkran");
 await slow.screenshot({path:join(output,"songkran-current-art.png")});await slow.close();

 // A missing current atlas is an explicit error, never a silently substituted legacy picture.
 const broken=await browser.newPage({viewport:{width:1280,height:720}});
 await mockUpstream(broken,catalog);
 await broken.route("**/outpost-towers.webp",route=>route.abort());
 await broken.goto(base);await broken.waitForFunction(()=>document.body.dataset.ready==="error");
 assert.match(await broken.locator("#error").textContent(),/โหลดภาพปัจจุบันไม่สำเร็จ/);
 assert.equal(await broken.locator("#arena").evaluate(e=>getComputedStyle(e).visibility),"hidden");await broken.close();
 assert.deepEqual(errors,[],"no uncaught browser exceptions");
 await writeFile(join(output,"report.json"),JSON.stringify({samples,failures,errors},null,2));
 if(failures.length)console.log(JSON.stringify(failures,null,2));
 assert.deepEqual(failures,[],"focused pages and all controls fit the viewport without scrolling or clipped details");
 await verifyCurrentArtwork({browser,base,output,catalog});
 console.log(`Browser checks passed: ${samples.length} layout/detail samples across ${sizes.length} screen sizes; current/fallback isolation, preserved saves, delayed art and failed art verified.`);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
