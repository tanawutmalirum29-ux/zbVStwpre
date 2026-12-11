import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

// Browser tests must not depend on a public API rate limit or a newer upstream
// commit appearing halfway through one run. The checked snapshot is our oracle.
export async function mockUpstream(page,catalog,{sha=catalog.sha,unavailable=false}={}){
 await page.route("https://api.github.com/**",route=>unavailable?route.abort():route.fulfill({
  status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},
  body:JSON.stringify({sha,commit:{committer:{date:catalog.sourceCommittedAt}}})
 }));
}

async function ready(page,base){
 await page.goto(base);
 await page.waitForFunction(()=>["ready","error"].includes(document.body.dataset.ready));
 assert.equal(await page.locator("body").getAttribute("data-ready"),"ready",await page.locator("#error").textContent());
}

export async function verifyCurrentArtwork({browser,base,output,catalog}){
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:"reduce"});
 const errors=[];page.on("pageerror",error=>errors.push(error.message));
 // Use one raster backend for both visible preview and detached pixel oracle.
 // Chromium otherwise promotes visible canvases to GPU and can antialias the
 // identical procedural path differently from a software offscreen canvas.
 await page.addInitScript(()=>{
  const getContext=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,options){return getContext.call(this,type,type==="2d"?{...options,willReadFrequently:true}:options);};
 });
 await mockUpstream(page,catalog);await ready(page,base);
 // Import beside the actual entrypoint. Importing /arena.js would create a second
 // state graph when the live page is using a versioned snapshot.
 const moduleBase=await page.evaluate(()=>new URL(".",document.querySelector('script[type="module"]').src).href);
 assert.ok(moduleBase.includes(`/snapshots/${catalog.buildId}/`),"the whole preview runs from its immutable build snapshot");
 assert.equal(await page.locator("body").getAttribute("data-build-id"),catalog.buildId);
 await page.locator("button[data-view=overview]").click();
 await page.locator('[data-tab="skins"]').click();

 const portraits=await page.evaluate(async moduleBase=>{
  const [{TOWER_TYPES},{ENEMY_BASE},{Tower},{drawTowerUnit,SKIN_DATABASE,defaultTowerSkin},{getZombieSkinDrawFn,zombieSkinsFor}]=await Promise.all([
   import(new URL("game/scr/data/towerTypes.js",moduleBase)),import(new URL("game/scr/data/waveConfig.js",moduleBase)),
   import(new URL("game/scr/entities/Tower.js",moduleBase)),import(new URL("game/scr/render/towerSkins/index.js",moduleBase)),
   import(new URL("game/scr/render/zombieSkins/index.js",moduleBase))
  ]);
  const expectedKeys=[...Object.keys(TOWER_TYPES).flatMap(type=>(SKIN_DATABASE[type]||[defaultTowerSkin]).map(skin=>`${type} / ${skin.id}`)),
   ...Object.keys(ENEMY_BASE).flatMap(type=>zombieSkinsFor(type).map(skin=>`${type} / ${skin}`))];
  await Promise.all([...document.querySelectorAll("#catalog canvas")].map(cv=>cv.previewDraw?.()));
  const results=[];
  for(const card of document.querySelectorAll("#catalog .entry")){
   const key=card.querySelector(".key").textContent,[type,skin]=key.split(" / "),cv=card.querySelector("canvas");
   if(!cv){results.push({key,error:card.querySelector(".assetWarning")?.title||"missing canvas"});continue;}
   const expected=document.createElement("canvas");expected.width=cv.width;expected.height=cv.height;
   const ctx=expected.getContext("2d");
   if(Object.hasOwn(TOWER_TYPES,type)){
    ctx.save();ctx.translate(cv.width/2,cv.height/2);const scale=Math.min(cv.width/84,cv.height/58);ctx.scale(scale,scale);
    drawTowerUnit(ctx,new Tower(0,0,type),-.3,skin);ctx.restore();
   }else{
    const cfg=ENEMY_BASE[type];
    getZombieSkinDrawFn(skin,type)(ctx,{preview:true,subtype:type,isBoss:type.startsWith("boss_"),x:cv.width/2,y:cv.height/2,
     moveType:cfg.type,attackMode:cfg.attackMode,hp:1,maxHp:1,electricTime:0,aimAngle:Math.PI,animTime:Math.PI/2});
   }
   const actual=cv.getContext("2d").getImageData(0,0,cv.width,cv.height).data,wanted=ctx.getImageData(0,0,cv.width,cv.height).data;
   let different=0,opaque=0;for(let i=0;i<actual.length;i++){if(actual[i]!==wanted[i])different++;if(i%4===3&&actual[i])opaque++;}
   results.push({key,ready:cv.dataset.artReady,different,opaque});
  }
  return {expectedKeys,results};
 },moduleBase);
 assert.deepEqual(portraits.results.map(item=>item.key).sort(),portraits.expectedKeys.sort(),"all current tower and zombie skin variants have visible catalog canvases");
 assert.deepEqual(portraits.results.filter(item=>item.error||item.ready!=="true"||item.different||!item.opaque),[],"every displayed portrait has the original renderer's pixels and colors, including procedural relay heads and Obsidian");
 await page.screenshot({path:join(output,"all-current-skins.png"),fullPage:true});

 const combat=await page.evaluate(async moduleBase=>{
  const [{Arena,prepareSceneAssets,resetField},{state},{MAP_THEMES,getMapTheme},{ENEMY_BASE},{zombieSkinsFor}]=await Promise.all([
   import(new URL("arena.js",moduleBase)),import(new URL("game/scr/core/state.js",moduleBase)),import(new URL("game/scr/render/mapThemes.js",moduleBase)),
   import(new URL("game/scr/data/waveConfig.js",moduleBase)),import(new URL("game/scr/render/zombieSkins/index.js",moduleBase))
  ]);
  const canvas=document.createElement("canvas");canvas.width=480;canvas.height=300;
  const arena=new Arena(canvas);arena.loop=false;const maps=[],attacks=[];
  for(const theme of MAP_THEMES){
   await prepareSceneAssets({mode:"zombie",theme});arena.configure({mode:"zombie",theme});resetField();arena.primary=null;arena.draw();
   const expected=document.createElement("canvas");expected.width=canvas.width;expected.height=canvas.height;
   const ctx=expected.getContext("2d");ctx.drawImage(getMapTheme(theme).image,0,0,expected.width,expected.height);
   const actual=arena.ctx.getImageData(0,0,canvas.width,canvas.height).data,wanted=ctx.getImageData(0,0,canvas.width,canvas.height).data;
   let different=0;for(let i=0;i<actual.length;i++)if(actual[i]!==wanted[i])different++;
   maps.push({theme,different});
  }
  const drawImage=arena.ctx.drawImage.bind(arena.ctx);let calls=[];
  arena.ctx.drawImage=(source,...args)=>{if(source.src?.includes("/zombie-attacks/"))calls.push({src:source.src,args});return drawImage(source,...args);};
  for(const type of Object.keys(ENEMY_BASE))for(const skin of zombieSkinsFor(type)){
   await prepareSceneAssets({mode:"zombie",enemy:type,zSkin:skin});
   arena.configure({mode:"zombie",tower:"normal",enemy:type,zSkin:skin,targets:1,wave:ENEMY_BASE[type].unlockWave});
   arena.loop=false;arena.primary.hp=arena.primary.maxHp=1e9;
   const zombie=state.zombies[0];zombie.x=arena.primary.x-30;zombie.y=arena.primary.y;zombie.targetTower=arena.primary;zombie.aimAngle=0;
   let events=0;const resolveAttack=zombie.resolveAttack.bind(zombie);zombie.resolveAttack=(...args)=>{events++;return resolveAttack(...args);};
   zombie.startAttack();const attack=zombie.attackAnimation;
   if(!attack){attacks.push({type,skin,error:"the current attack manifest did not start an animation"});continue;}
   // One slow, real simulation step per sample exposes every frame. No test sets
   // attack.frame or substitutes the original game's event/renderer functions.
   zombie.attackTimer=100;const frames=[],frameErrors=[],expectedSheet=new URL(`game/assets/art/zombie-attacks/${attack.clip.sheet}`,moduleBase).href;
   let previous=-1;
   for(let steps=0;steps<10000&&zombie.attackAnimation===attack;steps++){
    if(attack.frame!==previous){
     previous=attack.frame;calls=[];arena.draw();frames.push(attack.frame);
     const layout=attack.clip.layout,expectedArgs=[(attack.frame%layout.columns)*layout.frameWidth,Math.floor(attack.frame/layout.columns)*layout.frameHeight,
      layout.frameWidth,layout.frameHeight,-layout.pivot.x,-layout.pivot.y,layout.frameWidth,layout.frameHeight];
     if(calls.length!==1||calls[0].src!==expectedSheet||JSON.stringify(calls[0].args)!==JSON.stringify(expectedArgs))frameErrors.push({frame:attack.frame,calls,expectedSheet,expectedArgs});
    }
    arena.step(.001);
   }
   for(let i=0;i<200&&state.zombieProjectiles.length;i++)arena.step(.01);
   calls=[];arena.draw();
   attacks.push({type,skin,frames,expectedFrames:attack.clip.layout.frameCount,frameErrors,events,damage:1e9-arena.primary.hp,
    finished:zombie.attackAnimation===null,returnedToMotion:calls.length===0});
  }
  return {maps,attacks};
 },moduleBase);
 assert.deepEqual(combat.maps.filter(item=>item.different),[],"all maps preserve source image colors without a preview tint");
 for(const attack of combat.attacks){
  assert.equal(attack.error,undefined,`${attack.type}/${attack.skin}: current attack available`);
  assert.deepEqual(attack.frames,Array.from({length:attack.expectedFrames},(_,i)=>i),`${attack.type}/${attack.skin}: every manifest frame renders once in order`);
  assert.deepEqual(attack.frameErrors,[],`${attack.type}/${attack.skin}: the renderer uses the correct decoded sheet and crop`);
  assert.equal(attack.events,1,`${attack.type}/${attack.skin}: one attack emits one gameplay event`);
  assert.ok(attack.damage>0,`${attack.type}/${attack.skin}: the original event damages its target`);
  assert.ok(attack.finished&&attack.returnedToMotion,`${attack.type}/${attack.skin}: attack ends and returns to the motion sheet`);
 }

 const styles=await page.evaluate(async({moduleBase,stylesheets})=>{
  const iframe=document.createElement("iframe");iframe.style.cssText="position:fixed;left:-2000px;top:0;width:1000px;height:700px";
  const loaded=new Promise((resolve,reject)=>{iframe.onload=resolve;iframe.onerror=reject;});
  iframe.srcdoc=`<!doctype html><html><head>${stylesheets.map(path=>`<link rel="stylesheet" href="${new URL(`game/${path}`,moduleBase).href}">`).join("")}</head><body></body></html>`;
  document.body.append(iframe);await loaded;await iframe.contentDocument.fonts.ready;
  const fixtures=[];
  for(const tier of ["gold","blue","purple","rainbow"])for(const count of tier==="rainbow"?[1,2,3]:[1,3,5])fixtures.push({
   name:`rank/${tier}/${count}`,html:`<span class="rank-stars rank-stars--${tier}" style="--star-count:${count};--star-size:17px"></span>`,selector:".rank-stars",
   props:["width","height","background-image","background-size","background-position","image-rendering"]
  });
  const currencies=["credit","crystals","challenge-credit","challenge-crystals"];
  for(const currency of currencies)fixtures.push({name:`currency/${currency}`,html:`<span class="currency-amount ${currency}"><i class="ico i-coin"></i><b class="currency-value">123</b></span>`,selector:".currency-value",props:["color"]});
  for(const strength of ["light","medium","heavy"])fixtures.push({name:`icon/${strength}`,html:`<i class="ico i-damage" data-strength="${strength}"></i>`,selector:".ico",props:["color","mask-image","mask-position","mask-size"]});
  const pickup='<div class="field-pickup" style="--map-x:.4"><span class="field-pickup-values"><span class="currency-amount credit"><i class="ico i-coin"></i><b class="currency-value">25</b></span><span class="currency-amount crystals"><i class="ico i-gem"></i><b class="currency-value">3</b></span></span></div>';
  fixtures.push({name:"field-pickup/values",html:pickup,selector:".field-pickup-values",field:true,
   props:["display","flex-direction","align-items","gap","font-family","font-size","font-weight","line-height","text-shadow","background-color","border-top-width","padding-top","padding-left"]});
  fixtures.push({name:"field-pickup/icon",html:pickup,selector:".ico",field:true,props:["font-size","background-image","background-position","background-size"]});
  fixtures.push({name:"field-pickup/plus",html:pickup,selector:".currency-value",pseudo:"::before",field:true,props:["content","color"]});
  const results=[];
  for(const fixture of fixtures){
   const actual=document.createElement("div"),expected=iframe.contentDocument.createElement("div");
   for(const node of [actual,expected]){node.className="portrait";node.innerHTML=fixture.html;}
   (fixture.field?document.querySelector("#fieldLoot"):document.body).append(actual);
   const sourceParent=iframe.contentDocument.createElement("div");if(fixture.field)sourceParent.id="fieldLoot";sourceParent.append(expected);iframe.contentDocument.body.append(sourceParent);
   const a=getComputedStyle(actual.querySelector(fixture.selector),fixture.pseudo),e=iframe.contentWindow.getComputedStyle(expected.querySelector(fixture.selector),fixture.pseudo);
   const differences=fixture.props.flatMap(property=>a.getPropertyValue(property)===e.getPropertyValue(property)?[]:[{property,actual:a.getPropertyValue(property),expected:e.getPropertyValue(property)}]);
   results.push({name:fixture.name,differences});actual.remove();sourceParent.remove();
  }
  iframe.remove();return results;
 },{moduleBase,stylesheets:catalog.stylesheets});
 assert.deepEqual(styles.filter(item=>item.differences.length),[],"rank sprites, currency/strength colors and field pickups match the game's loaded CSS cascade");
 assert.deepEqual(errors,[],"all current art renders without uncaught errors");await page.close();

 const failures=[];
 for(const [name,pattern]of [["motion","**/outpost-zombie-motion.webp"],["attack","**/zombie-attacks/default/ground_melee.png"],["manifest","**/zombie-attacks/manifest.json"]]){
  const broken=await browser.newPage({viewport:{width:1280,height:720}});await mockUpstream(broken,catalog);
  await broken.route(pattern,route=>route.abort());await broken.goto(base);
  if(name!=="motion"){
   await broken.waitForFunction(()=>document.body.dataset.ready==="ready");
   await broken.locator("#mode").selectOption("zombie");await broken.locator("#apply").click();
  }
  await broken.waitForFunction(()=>document.body.dataset.ready==="error");
  const message=await broken.locator("#error").textContent();
  assert.ok(message.trim(),`${name}: loading failures explain which current art could not load`);
  assert.equal(await broken.locator("#arena").evaluate(element=>getComputedStyle(element).visibility),"hidden",`${name}: failed current art never displays a legacy fallback as current`);
  failures.push({name,message});await broken.close();
 }

 const slow=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});await mockUpstream(slow,catalog);
 let releaseAttack;const attackGate=new Promise(resolve=>releaseAttack=resolve);
 await slow.route("**/zombie-attacks/Songkran/ground_melee.png",async route=>{await attackGate;await route.continue();});
 try{
  await ready(slow,base);await slow.locator("#mode").selectOption("zombie");
  await slow.locator("[data-control-tab=appearance]").click();await slow.locator("#zSkin").selectOption("Songkran");
  const requested=slow.waitForRequest("**/zombie-attacks/Songkran/ground_melee.png");await slow.locator("#apply").click();await requested;
  await slow.waitForFunction(()=>getComputedStyle(document.querySelector("#arena")).visibility==="hidden");
  assert.equal(await slow.locator("body").getAttribute("data-ready"),"loading","the scene waits for the selected attack atlas to decode");releaseAttack();
  await slow.waitForFunction(()=>document.body.dataset.ready==="ready");
  await slow.screenshot({path:join(output,"songkran-attack-ready.png")});
 }finally{releaseAttack();await slow.close();}

 const freshness=[];
 for(const [state,options]of [["current",{}],["stale",{sha:"a".repeat(40)}],["unknown",{unavailable:true}]]){
  const statusPage=await browser.newPage({viewport:{width:1280,height:720}});await mockUpstream(statusPage,catalog,options);await ready(statusPage,base);
  await statusPage.waitForFunction(state=>document.querySelector("#syncStatus")?.dataset.state===state,state);
  freshness.push({state,text:await statusPage.locator("#syncStatus").textContent()});await statusPage.close();
 }

 // Simulate a complete newer publication becoming visible to an already-open
 // tab. Keep the HTTP fixture deterministic while exercising real navigation
 // and the app's scene/catalog restoration code after that navigation.
 const refreshed=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});await mockUpstream(refreshed,catalog);
 const nextBuild="b".repeat(64),publication={...catalog,buildId:nextBuild,snapshotPath:`snapshots/${nextBuild}/`};let publish=false;
 await refreshed.route(new URL("catalog.json",base).href,route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(publish?publication:catalog)}));
 await refreshed.route(new URL(`snapshots/${nextBuild}/catalog.json`,base).href,route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(publication)}));
 refreshed.on("framenavigated",frame=>{if(frame===refreshed.mainFrame()&&frame.url().includes(`preview-build=${nextBuild.slice(0,16)}`))publish=false;});
 await ready(refreshed,base);await refreshed.waitForFunction(()=>document.querySelector("#syncStatus").dataset.state==="current");
 await refreshed.locator("#tower").selectOption("pulse_relay");
 await refreshed.locator("[data-control-tab=appearance]").click();await refreshed.locator("#skin").selectOption("Songkran");await refreshed.locator("#theme").selectOption("forest");
 await refreshed.locator("[data-control-tab=scenario]").click();await refreshed.locator("#wave").fill("72");await refreshed.locator("#targets").fill("4");
 await refreshed.locator("#apply").click();await refreshed.waitForFunction(()=>document.body.dataset.ready==="ready");
 await refreshed.locator("#speed").selectOption("0.25");await refreshed.locator("#loop").uncheck();
 await refreshed.locator("button[data-view=focus]").click();await refreshed.locator("#categorySelect").selectOption("skins");await refreshed.locator("#search").fill("pulse_relay");await refreshed.locator("#focusNext").click();
 const viewBefore=await refreshed.evaluate(()=>({view:document.body.dataset.view,category:document.querySelector("#categorySelect").value,
  search:document.querySelector("#search").value,key:document.querySelector("#focusKey").textContent,
  playback:{speed:document.querySelector("#speed").value,loop:document.querySelector("#loop").checked,paused:document.querySelector("#pause").getAttribute("aria-pressed")},
  scene:Object.fromEntries(["mode","tower","enemy","skin","zSkin","theme","wave","targets","drop"].map(id=>[id,document.getElementById(id).value]))}));
 publish=true;await refreshed.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
 await refreshed.waitForURL(url=>url.searchParams.get("preview-build")===nextBuild.slice(0,16));
 await refreshed.waitForFunction(()=>document.body.dataset.ready==="ready");
 const viewAfter=await refreshed.evaluate(()=>({view:document.body.dataset.view,category:document.querySelector("#categorySelect").value,
  search:document.querySelector("#search").value,key:document.querySelector("#focusKey").textContent,
  playback:{speed:document.querySelector("#speed").value,loop:document.querySelector("#loop").checked,paused:document.querySelector("#pause").getAttribute("aria-pressed")},
  scene:Object.fromEntries(["mode","tower","enemy","skin","zSkin","theme","wave","targets","drop"].map(id=>[id,document.getElementById(id).value]))}));
 assert.deepEqual(viewAfter,viewBefore,"publishing a complete new snapshot automatically refreshes and preserves selected scene, skin, map and catalog position");
 const refresh={automatic:true,url:refreshed.url(),before:viewBefore,after:viewAfter};await refreshed.close();
 await writeFile(join(output,"art-fidelity.json"),JSON.stringify({source:catalog.sha,buildId:catalog.buildId,portraits:portraits.results,...combat,styles,failures,freshness,refresh,errors},null,2));
 console.log(`Art fidelity passed: ${portraits.results.length} skin portraits, ${combat.maps.length} maps, ${combat.attacks.length} complete attacks, ${styles.length} CSS fixtures, decode failures and freshness states.`);
}
