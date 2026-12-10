import {Arena,MODES,defaultEnemy,compatibleEnemy,prepareSceneAssets,prepareTowerPortrait,prepareZombiePortrait} from "./arena.js";
import {LEGACY_PREVIEWS,LEGACY_LABEL,LEGACY_NOTE} from "./legacy.js";
import {TOWER_TYPES,MAX_TOWER_LEVEL} from "./game/scr/data/towerTypes.js";
import {ENEMY_BASE} from "./game/scr/data/waveConfig.js";
import {Tower} from "./game/scr/entities/Tower.js";
import {towerName,roleInfo,targetLabel} from "./game/scr/ui/towerLabels.js";
import {zombieTraits} from "./game/scr/ui/zombieLabels.js";
import {drawTowerUnit,SKIN_DATABASE,defaultTowerSkin} from "./game/scr/render/towerSkins/index.js";
import {getZombieSkinDrawFn,zombieSkinsFor} from "./game/scr/render/zombieSkins/index.js";
import {MAP_THEMES,getMapTheme} from "./game/scr/render/mapThemes.js";
import {playerData} from "./game/scr/systems/playerData.js";
import {getEnemyStats} from "./game/scr/systems/waveScaling.js";
import {generateWave} from "./game/scr/systems/waveGenerator.js";
import {getPlayerRankCatalog} from "./game/scr/data/playerRanks.js";
import {GACHA_POOLS,poolChance,poolRollCost} from "./game/scr/data/gachaPools.js";
import {EVOLVE_TREE} from "./game/scr/data/evolveTree.js";
import {ACHIEVEMENTS} from "./game/scr/data/achievements.js";
import {DAILY_QUEST_POOL} from "./game/scr/data/dailyQuests.js";
import {DAILY_LOGIN_REWARDS} from "./game/scr/data/dailyRewards.js";
import {CHALLENGES,getChallengeDefinition,generateChallengeWave} from "./game/scr/data/challenges.js";
import {showFieldLoot} from "./game/scr/ui/fieldLoot.js";
import {SIMULATION_STEP} from "./game/scr/core/state.js";
import {watchForUpdates,readRestoredView} from "./sync-status.js";
import {playSFX,syncVolumes} from "./game/scr/systems/soundSystem.js";

const $=id=>document.getElementById(id);
const fmt=x=>Number(x).toLocaleString("th-TH",{maximumFractionDigits:2});
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const asset=p=>new URL("./game/assets/"+p.split("/").map(encodeURIComponent).join("/"),import.meta.url).href;
const sprite=(name,attrs={})=>{const e=el("i","ico i-"+name);e.setAttribute("aria-hidden","true");for(const [k,v] of Object.entries(attrs))e.dataset[k]=v;return e;};
const addOption=(s,value,label)=>{const o=el("option",null,label);o.value=value;s.append(o);};
function options(id,items,selected){const s=$(id);s.replaceChildren();for(const [v,label] of items)addOption(s,v,label);if([...s.options].some(o=>o.value===selected))s.value=selected;}
const towerSkins=key=>SKIN_DATABASE[key]||[defaultTowerSkin];
const mapNames=Object.fromEntries(MAP_THEMES.map(key=>[key,getMapTheme(key).name]));
const iconGuide={
 skull:["ซอมบี้ / การกำจัด","จำนวนศัตรูหรือการกำจัด"],grid:["ตาราง","ช่องวางป้อม / รายการ"],shield:["การป้องกัน","ฐานและการป้องกัน"],coin:["เหรียญ","เงินปกติสำหรับซื้อและอัปเกรด"],gem:["เพชร","ทรัพยากรพรีเมียมในเกม"],gear:["ตั้งค่า","เสียง ความเร็ว และการตั้งค่า"],play:["เล่น","เริ่มหรือเล่นต่อ"],book:["คู่มือ","ข้อมูลและวิธีเล่น"],target:["เป้าหมาย","เป้าหมายการโจมตี"],pin:["ตำแหน่ง","จุดบนแผนที่"],gift:["ของขวัญ","รางวัลและของดรอป"],arrow:["ลูกศร","ทิศทางหรือไปต่อ"],back:["ย้อนกลับ","กลับไปหน้าก่อน"],trophy:["ถ้วยรางวัล","ความสำเร็จและอันดับ"],turret:["ป้อม","หน่วยป้องกัน"],chart:["สถิติ","ข้อมูลความคืบหน้า"],timer:["เวลา / คูลดาวน์","ระยะเวลารอระหว่างการโจมตี"],plus:["เพิ่ม","เพิ่มจำนวนหรือค่า"],check:["สำเร็จ","ยืนยันหรือผ่านแล้ว"],rank:["ยศ","ขั้นยศของผู้เล่น"],home:["หน้าหลัก","กลับล็อบบี้"],pause:["หยุดชั่วคราว","พักการทดลอง"],damage:["ดาเมจ / ประชิด","ความเสียหายต่อเป้าหมาย"],range:["ระยะยิง","ระยะที่หน่วยเข้าถึง"],heart:["HP","พลังชีวิต"],ground:["ภาคพื้น","เป้าหมายหรือหน่วยพื้นดิน"],air:["อากาศ","เป้าหมายหรือหน่วยบิน"],nearest:["ใกล้ที่สุด","เลือกเป้าหมายที่อยู่ใกล้"],"low-hp":["เลือดต่ำ","เลือกเป้าหมาย HP ต่ำ"],heavy:["หนัก","ตัวถึกหรือดาเมจหนัก"],light:["เบา","ตัวเบาหรือดาเมจเบา"],skin:["สกิน","รูปลักษณ์หน่วย"],store:["ร้านค้า","ซื้อหรือสุ่ม"],ranged:["ระยะไกล","การโจมตีด้วยกระสุน"],bolt:["สายฟ้า","โจมตีด้วยไฟฟ้าและลูกโซ่"],upgrade:["อัปเกรด","เพิ่มระดับป้อม"],heal:["รักษา","ฟื้น HP ป้อม"],armor:["เกราะ","ลดความเสียหายที่ได้รับ"],boss:["บอส","ศัตรูพิเศษ"],"challenge-coin":["เหรียญท้าทาย","เงินเฉพาะโหมดท้าทาย"],"challenge-gem":["เพชรท้าทาย","เพชรเฉพาะโหมดท้าทาย"],close:["ปิด","ปิดหน้าต่าง"],star:["ดาว","ความหายากหรือขั้นยศ"],lock:["ล็อก","ยังไม่ปลดล็อก"]
};
const artGuide={"art/battlefield.webp":"พื้นสนามรบจริง","art/favicon.png":"ไอคอนเว็บไซต์","art/field-icons.png":"แผ่นรวมภาพไอคอนสนามรบ","art/interface.png":"แผ่นรวมไอคอนอินเทอร์เฟซ","art/zombie-movement.png":"ไอคอนเดิน/บิน แยกความเร็ว","art/outpost-towers.webp":"แผ่นรวมภาพป้อมที่เกมตัดเฟรมมาวาด","art/outpost-zombies.webp":"แผ่นรวมภาพซอมบี้","art/outpost.webp":"ภาพฐาน/ฉากล็อบบี้","art/field-radio.webp":"ภาพอุปกรณ์วิทยุ","art/power-core.webp":"ภาพแกนพลังงาน","art/supply-crate.webp":"ภาพกล่องเสบียง","art/resources.png":"ภาพทรัพยากร","art/ranks/rank-stars.png":"ภาพดาวยศ"};
const manifest=await fetch(new URL("./catalog.json",import.meta.url),{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error("ไม่พบ catalog.json กรุณา Build ก่อน");return r.json();});
if(manifest.schemaVersion!==2||manifest.repository!=="tanawutmalirum29-ux/ZombiesVsTowers")throw Error("ข้อมูลพรีวิวคนละรุ่น กรุณา Build จากเกมหลักใหม่");
const ranks=getPlayerRankCatalog({level:1,exp:0});
for(const [key,actual] of [["towers",Object.keys(TOWER_TYPES)],["zombies",Object.keys(ENEMY_BASE)],["maps",MAP_THEMES]]){
 if(JSON.stringify(manifest.current[key])!==JSON.stringify(actual))throw Error("ไฟล์เกมและ catalog ไม่ตรงกัน กรุณาโหลดหน้าใหม่");
}
let view="lab",tab="towers",collection="active",entries=[],focusIndex=0,detailIndex=0,detailPages=[];
let sceneReady=false,sceneRequest=0;
document.body.dataset.ready="loading";
document.body.dataset.buildId=manifest.buildId;
for(const [n,label] of [[Object.keys(TOWER_TYPES).length,"ป้อม"],[Object.keys(ENEMY_BASE).length,"ซอมบี้"],[manifest.icons.length,"ไอคอน"],[manifest.images.length,"ภาพ"],[ranks.length,"ขั้นยศ"]]){
 const chip=el("span");chip.append(el("b",null,n),document.createTextNode(label));$("summary").append(chip);
}
$("summary").firstChild?.nodeType===3&&$("summary").firstChild.remove();
const rev=el("a",null,manifest.sha.slice(0,12));rev.href="https://github.com/tanawutmalirum29-ux/ZombiesVsTowers/commit/"+manifest.sha;rev.target="_blank";rev.rel="noopener";
$("source").append("ต้นฉบับ ",rev," · Build "+new Date(manifest.builtAt).toLocaleString("th-TH",{timeZone:"Asia/Bangkok"})+" · "+manifest.ref);
$("sourceCompact")?.append(rev.cloneNode(true));
let arena;
function log(message){const row=el("li");row.append(el("time",null,(arena?.time||0).toFixed(1)+"s"),document.createTextNode(message));$("events").prepend(row);while($("events").children.length>1)$("events").lastChild.remove();}
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
arena=new Arena($("arena"),{onLoot:({x,y,money,diamonds,forced})=>{showFieldLoot(x,y,money,diamonds);if(forced)log("ตัวอย่างดรอปแบบกำหนดเอง ไม่ใช่การสุ่มจริง");},onEvent:log});
options("mode",Object.entries(MODES),"tower");
options("tower",Object.keys(TOWER_TYPES).map(k=>[k,towerName(k)]),"lightning");
options("enemy",Object.entries(ENEMY_BASE).map(([k,v])=>[k,v.name]),"ground_melee");
options("theme",MAP_THEMES.map(k=>[k,mapNames[k]||k]),"default");
function skinOptions(reset=false){
 options("skin",towerSkins($("tower").value).map(s=>[s.id,s.name]),reset?"default":$("skin").value);
 options("zSkin",zombieSkinsFor($("enemy").value).map(s=>[s,s==="default"?"ค่าเริ่มต้น":s]),reset?"default":$("zSkin").value);
}
skinOptions(true);
const notes={
 tower:"เป้าฝึกยืนนิ่งและเพิ่ม HP เพื่อดูการยิง · ค่าป้อมเลเวล 1",
 zombie:"ดูการเดินและโจมตี · ป้อมไม่ยิงสวน · ใช้ท่าและจังหวะโจมตีจากเกม",
 shield:"โล่จากเกมจริง · ป้อมฝ่ายเดียวกันไม่ยิงสวน เพื่อดูการรับดาเมจ",
 heal:"ป้อมเริ่มที่ HP 25% · ฮีลตามคูลดาวน์และจำนวนเป้าจริง",
 destroy:"ลด HP เริ่มต้นเพื่อดูป้อมพังและฟื้นตัว",
 loot:"ลด HP เป้าเพื่อดูตัวอย่างรางวัล · จำนวนเพชรเลือกเพื่อดูภาพ ไม่ใช่อัตราดรอป"
};
function readScene(){return {mode:$("mode").value,tower:$("tower").value,enemy:$("enemy").value,skin:$("skin").value,zSkin:$("zSkin").value,wave:$("wave").value,targets:$("targets").value,theme:$("theme").value,drop:$("drop").value,challenge:$("challenge").checked};}
function updateNote(){
 const mode=$("mode").value,t=$("tower").value,e=$("enemy").value;
 let note=notes[mode];if((mode==="tower"||mode==="loot")&&!TOWER_TYPES[t].healPercent&&!compatibleEnemy(t,e))note+=" · ป้อมยิงเป้าชนิดนี้ไม่ได้";
 if((mode==="tower"||mode==="loot")&&TOWER_TYPES[t].healPercent)note+=" · เลือกโหมดฟื้นพลัง";
 $("scenarioNote").textContent=note;$("dropLabel").hidden=mode!=="loot";
}
function pauseLabel(){$("pause").replaceChildren(sprite(arena.paused?"play":"pause"),document.createTextNode(arena.paused?" เล่นต่อ":" หยุด"));$("pause").setAttribute("aria-pressed",String(arena.paused));}
async function start(openLab=false){
 const request=++sceneRequest;
 if(openLab)setView("lab");
 sceneReady=false;arena.paused=true;pauseLabel();document.body.dataset.ready="loading";
 $("arena").style.visibility="hidden";
 $("scenarioTitle").textContent="กำลังเตรียมภาพฉากที่เลือก…";
 $("error").hidden=true;
 try{
  const scene=await prepareSceneAssets(readScene());
  if(request!==sceneRequest)return;
  $("fieldLoot").replaceChildren();$("events").replaceChildren();
  arena.configure(scene);arena.paused=reduced;arena.loop=$("loop").checked;arena.speed=Number($("speed").value);
  for(const [key,value] of Object.entries(scene))if($(key)&&$(key).type!=="checkbox")$(key).value=value;
  $("scenarioTitle").textContent=MODES[scene.mode]+" · "+(scene.mode==="zombie"?ENEMY_BASE[scene.enemy].name:scene.mode==="heal"?towerName("healer"):scene.mode==="shield"?towerName("barrier_relay"):towerName(scene.tower));
  sceneReady=true;$("arena").style.visibility="visible";
  updateNote();pauseLabel();arena.draw();refreshMetrics();
  document.body.dataset.ready="ready";
 }catch(error){
  if(request!==sceneRequest)return;
  $("scenarioTitle").textContent="โหลดภาพฉากไม่สำเร็จ";
  $("error").textContent=error.message;$("error").hidden=false;
  document.body.dataset.ready="error";
 }
}
async function launch(change){
 for(const [k,v] of Object.entries(change))if($(k))$(k).value=v;
 skinOptions(false);
 if(change.skin!==undefined)$("skin").value=change.skin;
 if(change.zSkin!==undefined)$("zSkin").value=change.zSkin;
 await start(true);
 // Explicit Play actions may animate even when the initial scene respects the
 // user's reduced-motion preference and starts paused.
 if(sceneReady){arena.paused=false;pauseLabel();}
}
$("tower").addEventListener("change",()=>{
 if(TOWER_TYPES[$("tower").value].healPercent)$("mode").value="heal";
 else if(TOWER_TYPES[$("tower").value].shield)$("mode").value="shield";
 else if(["heal","shield"].includes($("mode").value))$("mode").value="tower";
 if(!compatibleEnemy($("tower").value,$("enemy").value))$("enemy").value=defaultEnemy($("tower").value);
 skinOptions(true);updateNote();
});
$("enemy").addEventListener("change",()=>{skinOptions(true);updateNote();});
$("mode").addEventListener("change",()=>{if(TOWER_TYPES[$("tower").value].healPercent&&["tower","loot"].includes($("mode").value))$("mode").value="heal";if(TOWER_TYPES[$("tower").value].shield&&["tower","loot"].includes($("mode").value))$("mode").value="shield";updateNote();});
$("apply").addEventListener("click",()=>start());
$("restart").addEventListener("click",()=>start());
$("pause").addEventListener("click",()=>{if(!sceneReady)return;arena.paused=!arena.paused;if(!arena.paused&&arena.endAt!==null&&arena.time>=arena.endAt)arena.restart();pauseLabel();});
$("speed").addEventListener("change",()=>arena.speed=Number($("speed").value));
$("loop").addEventListener("change",()=>arena.loop=$("loop").checked);
$("sound").addEventListener("change",()=>{playerData.settings.sound=$("sound").checked;syncVolumes();if($("sound").checked)playSFX("button");});
const metricDefs=[["shots","นัด / กระสุน"],["chain","เป้าสูงสุดต่อสายฟ้า"],["kills","ซอมบี้ตาย"],["destroyed","ป้อมพัง"],["healed","HP ที่ฟื้น"],["diamonds","เพชรจำลอง"],["towers","ป้อมในฉาก"],["zombies","ซอมบี้เหลือ"]];
const metricNodes={};for(const [k,label] of metricDefs){const node=el("div","metric"),n=el("b",null,"0");node.append(n,el("span",null,label));$("metrics").append(node);metricNodes[k]=n;}
function refreshMetrics(){const s=arena.stats;const support=TOWER_TYPES[arena.options.tower];metricNodes.shots.textContent=fmt(support.pulse?s.pulses:s.shots);metricNodes.shots.nextSibling.textContent=support.pulse?"พัลส์จากป้อม":"นัด / กระสุน";metricNodes.diamonds.nextSibling.textContent=arena.options.mode==="shield"?"โล่สูงสุดที่กาง":"เพชรตัวอย่าง";s.shots=support.pulse?s.pulses:s.shots;s.diamonds=arena.options.mode==="shield"?s.shielded:s.diamonds;$("clock").textContent=s.time.toFixed(1)+" s";for(const [k] of metricDefs)metricNodes[k].textContent=fmt(s[k]);}
updateNote();
let last=performance.now(),lastHud=0,wasPaused=arena.paused,simulationTime=0;
function frame(now){
 const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
 if(view==="lab"&&sceneReady&&!document.hidden&&!arena.paused){simulationTime+=dt*arena.speed;while(simulationTime+1e-9>=SIMULATION_STEP){arena.step(SIMULATION_STEP);simulationTime=Math.max(0,simulationTime-SIMULATION_STEP);}arena.draw();}else simulationTime=0;
 if(now-lastHud>120){refreshMetrics();if(wasPaused!==arena.paused){wasPaused=arena.paused;pauseLabel();}lastHud=now;}
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const searchMatch=(...parts)=>parts.join(" ").toLocaleLowerCase().includes($("search").value.trim().toLocaleLowerCase());
function card(title,key,cls=""){const c=el("article","entry "+cls);const h=el("h3",null,title),k=el("div","key",key);c.append(h,k);return c;}
function portrait(c){const p=el("div","portrait");c.prepend(p);return p;}
function makeCanvas(p,w=180,h=126){const c=el("canvas");c.width=w;c.height=h;p.append(c);return c;}
const portraitLoads=new Map();
function readyPortrait(scene){
 const key=JSON.stringify(scene);
 if(!portraitLoads.has(key))portraitLoads.set(key,scene.tower?prepareTowerPortrait(scene.tower,scene.skin):prepareZombiePortrait(scene.enemy,scene.zSkin));
 return portraitLoads.get(key);
}
function previewCanvas(container,draw,ready=Promise.resolve()){
 const cv=makeCanvas(container,360,240);
 cv.previewDraw=async()=>{
  try{await ready;if(!cv.isConnected)return;draw(cv,cv.getContext("2d"));cv.dataset.artReady="true";}
  catch(error){
   if(!cv.isConnected)return;
   const message=el("span","assetWarning","ภาพปัจจุบันโหลดไม่สำเร็จ");message.title=error.message;
   cv.replaceWith(message);
  }
 };
 void cv.previewDraw();return cv;
}
function towerPortrait(c,type,skin="default"){
 c.dataset.unit="tower";c.dataset.type=type;c.dataset.skin=skin;
 previewCanvas(portrait(c),(cv,ctx)=>{
  const t=new Tower(0,0,type);ctx.clearRect(0,0,cv.width,cv.height);ctx.save();
  ctx.translate(cv.width/2,cv.height/2);const scale=Math.min(cv.width/84,cv.height/58);ctx.scale(scale,scale);drawTowerUnit(ctx,t,-.3,skin);ctx.restore();
 },readyPortrait({tower:type,skin}));
}
function zombiePortrait(c,type,skin="default"){
 c.dataset.unit="zombie";c.dataset.type=type;c.dataset.skin=skin;
 previewCanvas(portrait(c),(cv,ctx)=>{
  const cfg=ENEMY_BASE[type],draw=getZombieSkinDrawFn(skin,type);ctx.clearRect(0,0,cv.width,cv.height);
  draw?.(ctx,{preview:true,subtype:type,isBoss:type.startsWith("boss_"),x:cv.width/2,y:cv.height/2,moveType:cfg.type,attackMode:cfg.attackMode,hp:1,maxHp:1,electricTime:0,aimAngle:Math.PI,animTime:Math.PI/2});
 },readyPortrait({enemy:type,zSkin:skin}));
}
function imagePortrait(c,p,cls=""){
 const img=el("img",cls);img.loading="lazy";img.alt=p;img.src=asset(p);
 img.addEventListener("error",()=>{img.replaceWith(el("span","hint","ไม่พบภาพ "+p));});portrait(c).append(img);
}
function info(c,text){c.append(el("p",null,text));}
function stats(c,rows){const d=el("dl");for(const [label,val,ico] of rows){if(val===undefined||val===null)continue;const dt=el("dt");if(ico)dt.append(sprite(ico));dt.append(document.createTextNode(label));d.append(dt,el("dd",null,typeof val==="number"?fmt(val):String(val)));}c.append(d);}
function action(c,label,fn){const b=el("button",null,label);b.type="button";b.addEventListener("click",fn);c.append(b);return b;}
const sources={towers:"scr/data/towerTypes.js",zombies:"scr/data/waveConfig.js",skins:"scr/render/towerSkins/index.js",effects:"scr/entities/Bullet.js",icons:"assets/icons.css",art:"assets",ranks:"scr/data/playerRanks.js",maps:"scr/render/mapThemes.js",gacha:"scr/data/gachaPools.js",waves:"scr/systems/waveGenerator.js",rewards:"scr/data/achievements.js",sound:"scr/systems/soundSystem.js"};
function append(c,source=sources[tab],status="active"){
 c.dataset.collection=status;
 const badge=el("span","entryBadge "+status,status==="active"?"ใช้จริงในเกม":"ภาพสำรอง / เก่า");c.querySelector(".portrait")?.append(badge);
 const link=el("a","sourceLink","ดูที่มา");link.href="https://github.com/"+manifest.repository+"/blob/"+manifest.sha+"/"+source;link.target="_blank";link.rel="noopener";c.append(link);
 entries.push(c);$("catalog").append(c);
}
function reward(c,r){stats(c,[["เหรียญ",r.money??0,"coin"],["เพชร",r.diamonds??0,"gem"]]);}
const tabs={
 towers:"ป้อมทั้งหมด",zombies:"ซอมบี้ทั้งหมด",skins:"สกิน",effects:"เอฟเฟกต์ / ดรอป",icons:"ไอคอน",art:"ภาพทั้งหมด",ranks:"ยศ",maps:"แผนที่",gacha:"กาชา / วิวัฒนาการ",waves:"เวฟ / ท้าทาย",rewards:"ภารกิจ / รางวัล",sound:"เสียง"
};
for(const [k,name] of Object.entries(tabs)){const b=el("button",null,name);b.type="button";b.dataset.tab=k;b.setAttribute("aria-pressed",String(k===tab));b.addEventListener("click",()=>{tab=k;focusIndex=0;detailIndex=0;render();});$("tabs").append(b);}
function render(){
 entries=[];
 for(const b of $("tabs").children)b.setAttribute("aria-pressed",String(b.dataset.tab===tab));
 $("catalog").replaceChildren();
 if(collection!=="legacy"){
 if(tab==="towers"){
  for(const [key,cfg] of Object.entries(TOWER_TYPES)){
   const [role,desc]=roleInfo(key);if(!searchMatch(key,towerName(key),role,desc,targetLabel[cfg.target]))continue;
   const c=card(towerName(key),key);towerPortrait(c,key);info(c,role+" · "+desc);
   stats(c,[["เป้าหมาย",targetLabel[cfg.target]||cfg.target,"target"],["ดาเมจ",cfg.damage,"damage"],["คูลดาวน์ (วิ)",cfg.cooldown,"timer"],["ระยะ",cfg.range,"range"],["HP",cfg.hp,"heart"],["ราคาเหรียญพื้นฐาน",cfg.cost>0?cfg.cost:null,"coin"],["เลเวลสูงสุด",cfg.maxLevel||MAX_TOWER_LEVEL,"upgrade"],["เป้าหมายสายฟ้าสูงสุด",cfg.chainCount?cfg.chainCount+1:null,"bolt"],["ระยะลูกโซ่",cfg.chainRange,"range"],["ดาเมจต่อโซ่",cfg.chainDecay!=null?fmt(cfg.chainDecay*100)+"%":null],["รักษาต่อครั้ง",cfg.healPercent?fmt(cfg.healPercent*100)+"%":null,"heal"],["จำนวนป้อมที่รักษา",cfg.healCount],["เป้าพัลส์ต่อครั้ง",cfg.pulse?.count],["เวลาชะลอ (วิ)",cfg.pulse?.duration],["ชะลอพัลส์",cfg.pulse?fmt(cfg.pulse.slow*100)+"%":null],["ป้อมที่รับโล่",cfg.shield?.count],["โล่สูงสุดต่อป้อม",cfg.shield?.cap],["สัดส่วน HP ที่กางโล่",cfg.shield?fmt(cfg.shield.hpFraction*100)+"%":null],["เวลาโล่ (วิ)",cfg.shield?.duration],["ชะลอเหลือ",cfg.slowFactor?fmt(cfg.slowFactor*100)+"%":null],["เจาะเกราะเต็ม",cfg.armorPierce?"ใช่":null,"armor"],["โบนัสปิดงาน",cfg.executeBonus?fmt(cfg.executeBonus*100)+"%":null]]);
   action(c,"▶ ทดลอง "+(cfg.healPercent?"รักษา":cfg.shield?"กางโล่":"โจมตี"),()=>launch({mode:cfg.healPercent?"heal":cfg.shield?"shield":"tower",tower:key,enemy:defaultEnemy(key),skin:"default",zSkin:"default",wave:1,targets:cfg.chainCount?8:3}));
   action(c,"ทดลองป้อมพัง",()=>launch({mode:"destroy",tower:key,enemy:"ground_melee",wave:1}));append(c);
  }
 }else if(tab==="zombies"){
  for(const [key,cfg] of Object.entries(ENEMY_BASE)){
   const trait=zombieTraits(cfg);if(!searchMatch(key,cfg.name,trait.label))continue;
   const c=card(cfg.name,key);zombiePortrait(c,key);info(c,trait.label);
   const s=getEnemyStats(key,cfg.unlockWave);
   stats(c,[["เริ่มพบเวฟ",cfg.unlockWave],["HP เมื่อเริ่มพบ",s.hp,"heart"],["ดาเมจ",s.damage,"damage"],["ความเร็ว",s.speed],["เกราะ",s.armor,"armor"],["ฟื้น HP/วินาที",s.regenPercent?fmt(s.regenPercent*100)+"%":null,"heal"]]);
   action(c,"▶ ทดลองซอมบี้โจมตี",()=>launch({mode:"zombie",enemy:key,zSkin:"default",wave:cfg.unlockWave,targets:3}));
   action(c,"▶ ทดลองดรอปของ",()=>launch({mode:"loot",tower:cfg.type==="air"?"diamond_cannon":"normal",enemy:key,wave:cfg.unlockWave,drop:"0",zSkin:"default"}));append(c);
  }
 }else if(tab==="skins"){
  for(const key of Object.keys(TOWER_TYPES))for(const s of towerSkins(key)){
   if(!searchMatch(key,towerName(key),s.name,s.id))continue;
   const c=card(towerName(key)+" · "+s.name,key+" / "+s.id);towerPortrait(c,key,s.id);action(c,"▶ ทดลองสกิน",()=>launch({mode:TOWER_TYPES[key].healPercent?"heal":TOWER_TYPES[key].shield?"shield":"tower",tower:key,skin:s.id,enemy:defaultEnemy(key),zSkin:"default"}));append(c);
  }
  for(const key of Object.keys(ENEMY_BASE))for(const skin of zombieSkinsFor(key)){
   if(!searchMatch(key,ENEMY_BASE[key].name,skin))continue;
   const c=card(ENEMY_BASE[key].name+" · "+skin,key+" / "+skin);zombiePortrait(c,key,skin);action(c,"▶ ทดลองสกิน",()=>launch({mode:"zombie",enemy:key,zSkin:skin,wave:ENEMY_BASE[key].unlockWave}));append(c,"scr/render/zombieSkins/index.js");
  }
 }else if(tab==="effects"){
  const demos=[
   ["กระสุน / แฟลชปากกระบอก","กระสุนจริงจาก Bullet และแฟลช VFX","damage",{mode:"tower",tower:"normal",enemy:"ground_melee",targets:2,wave:1}],
   ["สายฟ้าลูกโซ่ป้อม","สายฟ้าต่อจากเป้าแรกไปหลายตัวและดาเมจลดลงตาม chainDecay","bolt",{mode:"tower",tower:"lightning",enemy:"ground_melee",targets:8,wave:1}],
   ["สายฟ้าซอมบี้","ZombieLightning ส่งสายฟ้าไปยังป้อมใกล้กัน","bolt",{mode:"zombie",enemy:"ground_lightning",tower:"sentinel",targets:3,wave:70}],
   ["ชะลอศัตรู","Cryo ใช้ slowFactor จริงเมื่อกระสุนโดน","timer",{mode:"tower",tower:"cryo",enemy:"ground_melee",targets:3,wave:1}],
   ["พัลส์ชะลอ","ใช้ค่าพัลส์และสีจากเกมหลัก","timer",{mode:"tower",tower:"pulse_relay",targets:6}],
   ["โล่ป้องกัน","กางโล่และรับดาเมจด้วยระบบ Barrier Relay","shield",{mode:"shield",tower:"barrier_relay",enemy:"ground_melee",wave:1}],
   ["รักษาหลายป้อม","เส้นฮีลและตัวเลข HP จาก Healer","heal",{mode:"heal",tower:"healer"}],
   ["ป้อมแตกและฟื้นตัว","การสั่น ชิ้นส่วน วงแสง และฟื้นคืนสภาพตาม Tower.update","turret",{mode:"destroy",tower:"normal",enemy:"ground_melee",wave:1}],
   ["กำจัดซอมบี้ / EXP / เหรียญ","ตัวอย่างรางวัลและเอฟเฟกต์ตายจากเกม","gift",{mode:"loot",tower:"normal",enemy:"ground_melee",wave:1,drop:"0"}],
   ["บอสตาย / ตัวอย่างเพชร","บอสตายและตัวอย่าง 10 เพชร เพื่อดูภาพเท่านั้น","boss",{mode:"loot",tower:"diamond_cannon",enemy:"boss_ground",wave:10,drop:"10"}]
  ];
  for(const [name,desc,ico,cfg] of demos){if(!searchMatch(name,desc,ico))continue;const c=card(name,cfg.mode);portrait(c).append(sprite(ico));info(c,desc);action(c,"▶ เล่นเอฟเฟกต์",()=>launch(cfg));append(c,cfg.mode==="zombie"?"scr/entities/ZombieProjectiles.js":["heal","destroy"].includes(cfg.mode)?"scr/entities/Tower.js":cfg.mode==="loot"?"scr/systems/vfxSystem.js":"scr/entities/Bullet.js");}

 }else if(tab==="icons"){
  const entries=manifest.icons.map(k=>({k,name:iconGuide[k]?.[0]||k,desc:iconGuide[k]?.[1]||"สัญลักษณ์จาก CSS เกม — ตรวจการใช้งานในต้นฉบับเพื่อระบุความหมาย"}));
  for(const type of ["ground","air"])for(const [pace,name] of [["slow","ช้า"],["steady","ปกติ"],["fast","เร็ว"]])entries.push({k:type,attrs:{pace},name:(type==="ground"?"เดิน / วิ่ง":"บิน")+" "+name,desc:"ความเร็วการเคลื่อนที่ของซอมบี้"});
  for(const k of ["damage","ranged","bolt"])for(const [strength,name] of [["light","เบา"],["medium","ปานกลาง"],["heavy","แรง"]])entries.push({k,attrs:{strength},name:iconGuide[k][0]+" · "+name,desc:"สีแสดงระดับดาเมจของซอมบี้"});
  for(const i of entries){if(!searchMatch(i.k,i.name,i.desc))continue;const c=card(i.name,"i-"+i.k+(i.attrs?" / "+Object.values(i.attrs).join(", "):""));portrait(c).append(sprite(i.k,i.attrs));info(c,i.desc);append(c);}
 }else if(tab==="art"){
  for(const p of manifest.images){const desc=artGuide[p]||(p.includes("/ranks/")?"เครื่องหมายยศจากเกม":"ภาพจาก assets ของเกม");if(!searchMatch(p,desc))continue;const c=card(p.split("/").at(-1),p,"asset");imagePortrait(c,p);info(c,desc);const a=el("a","asset-open","เปิดภาพต้นฉบับ ↗");a.href=asset(p);a.target="_blank";a.rel="noopener";c.append(a);append(c,"assets/"+p);}
 }else if(tab==="ranks"){
  for(const r of ranks){if(!searchMatch(r.label,r.insignia,r.tier))continue;const c=card(r.label,r.insignia);imagePortrait(c,"art/ranks/"+r.insignia+".png","rank");const stars=el("span","rank-stars rank-stars--"+r.tier);stars.style.setProperty("--star-count",r.stars);stars.setAttribute("role","img");stars.setAttribute("aria-label",r.stars+" "+r.starName);c.querySelector(".portrait").append(stars);stats(c,[["EXP สะสมที่ต้องใช้",r.requiredExp],["จำนวนดาว",r.stars],["ระดับ",r.starName]]);append(c);}
 }else if(tab==="maps"){
  for(const key of MAP_THEMES){
   if(!searchMatch(key,mapNames[key]))continue;
   const map=getMapTheme(key),c=card(map.name,key);imagePortrait(c,new URL(map.field).pathname.split("/game/assets/")[1]);
   info(c,"สนามรบและภาพหน้าฐานของธีมเดียวกัน");
   action(c,"ใช้ในสนามทดลอง",()=>launch({theme:key}));append(c);
  }
 }else if(tab==="gacha"){
  for(const [key,pool] of Object.entries(GACHA_POOLS)){if(!searchMatch(key,...pool.towers.map(towerName)))continue;const c=card("ตู้ "+key,key);portrait(c).append(sprite("gift"));stats(c,[["สุ่ม 1 ครั้ง",poolRollCost(pool,1),pool.currency==="diamond"?"gem":"coin"],["สุ่ม 10 ครั้ง",poolRollCost(pool,10),pool.currency==="diamond"?"gem":"coin"]]);if(pool.unlockAfter)info(c,"อัตราหลังปลดล็อกครบทุกป้อม · แสดงเวฟที่ต้องผ่านตามเกม");for(const t of pool.towers){const row=el("div","rowtext");row.append(el("span",null,towerName(t)+(pool.unlockAfter?.[t]?" · ผ่านเวฟ "+pool.unlockAfter[t]:"")),el("b",null,fmt(poolChance(pool,t))+"%"));c.append(row);}append(c);}
  for(const [key,e] of Object.entries(EVOLVE_TREE)){if(!searchMatch(key,towerName(key),e.next,towerName(e.next)))continue;const c=card(towerName(key)+" → "+towerName(e.next),key+" / "+e.next);towerPortrait(c,e.next);info(c,"ใช้ป้อมต้นแบบ "+e.need+" ตัวเพื่อวิวัฒนาการตามข้อมูลเกม");action(c,"ทดลองป้อมวิวัฒนาการ",()=>launch({mode:"tower",tower:e.next,enemy:defaultEnemy(e.next),skin:"default"}));append(c,"scr/data/evolveTree.js");}
 }else if(tab==="waves"){
  const w=Number($("wave").value)||1;const wave=Math.max(1,Math.min(1000000,Math.trunc(w)));
  const c=card("องค์ประกอบเวฟ "+fmt(wave),"generateWave","wide");
  const controls=el("div","pair");const field=el("input");field.type="number";field.min=1;field.max=1000000;field.value=wave;
  const b=el("button",null,"แสดงเวฟ");b.addEventListener("click",()=>{$("wave").value=field.value;render();});controls.append(field,b);c.append(controls);info(c,"ข้อมูลสร้างเวฟจากสูตรเกมต้นฉบับ (จำกัดช่องกรอกพรีวิวที่ 1,000,000 เพื่อความปลอดภัยเชิงตัวเลข)");
  for(const g of generateWave(wave).enemies){const row=el("div","rowtext");row.append(el("span",null,ENEMY_BASE[g.key]?.name+" ×"+g.count),el("b",null,"HP "+fmt(g.hp)+" / DMG "+fmt(g.damage)));c.append(row);}append(c);
  for(const [id,def] of Object.entries(CHALLENGES)){if(!searchMatch(id,def.name,def.description||""))continue;const mission=getChallengeDefinition(id,wave);const item=card(def.name+" · เลเวล "+fmt(wave),id);info(item,mission.description);stats(item,[["HP scale",mission.hpScale],["Damage scale",mission.damageScale],["เงินเริ่มต้น",mission.startingMoney,"coin"],["รางวัลเหรียญ",mission.rewardMoney,"challenge-coin"],["รางวัลเพชร",mission.rewardDiamonds,"challenge-gem"]]);for(const g of generateChallengeWave({id},wave)){item.append(el("div","rowtext",ENEMY_BASE[g.key]?.name+" ×"+g.count));}append(item,"scr/data/challenges.js");}
 }else if(tab==="rewards"){
  for(const item of [...ACHIEVEMENTS,...DAILY_QUEST_POOL]){if(!searchMatch(item.name,item.id,item.desc))continue;const c=card(item.name,item.id);portrait(c).append(sprite(ACHIEVEMENTS.includes(item)?"trophy":"book"));info(c,item.desc);reward(c,item.reward||{});append(c,ACHIEVEMENTS.includes(item)?"scr/data/achievements.js":"scr/data/dailyQuests.js");}
  for(const item of DAILY_LOGIN_REWARDS){if(!searchMatch("รายวัน","วันที่ "+item.day))continue;const c=card("รางวัลล็อกอิน วันที่ "+item.day,"daily-login");portrait(c).append(sprite("gift"));reward(c,item);append(c,"scr/data/dailyRewards.js");}
 }else if(tab==="sound"){
  for(const [name,label] of Object.entries({shoot:"ยิง",hit:"โดนเป้า",death:"ซอมบี้ตาย",towerDestroy:"ป้อมพัง",upgrade:"อัปเกรด",button:"กดปุ่ม",gacha:"สุ่มกาชา",success:"สำเร็จ",fail:"ล้มเหลว",boss:"บอส"})){if(!searchMatch(name,label))continue;const c=card(label,name);portrait(c).append(sprite("play"));info(c,"เสียง Web Audio จาก soundSystem ของเกม");action(c,"▶ เล่นเสียง",()=>{playerData.settings.sound=true;$("sound").checked=true;syncVolumes();playSFX(name);});append(c);}
 }
 }
 if(collection!=="active")renderLegacy();
 if(!entries.length)$("catalog").append(el("div","empty","ไม่พบข้อมูลที่ตรงกับคำค้น"));
 $("categorySelect").value=tab;
 $("collectionNote")&&($("collectionNote").textContent=collection==="active"?"ข้อมูลและภาพที่เกมปัจจุบันใช้งาน":LEGACY_NOTE);
 focusIndex=Math.min(focusIndex,Math.max(0,entries.length-1));
 if(view==="focus")renderFocus();
}
function renderLegacy(){
 const kinds={towers:"tower",zombies:"zombie",maps:"map"};
 if(["towers","zombies","maps","skins","art"].includes(tab)){
  for(const item of LEGACY_PREVIEWS){
   if(kinds[tab]&&item.kind!==kinds[tab])continue;
   if(tab==="skins"&&item.kind==="map")continue;
   if(!searchMatch(item.title,item.key,item.skin,item.sourcePath,LEGACY_LABEL))continue;
   const c=card(item.title,item.key+" / "+item.skin,"legacyEntry");
   previewCanvas(portrait(c),(cv,ctx)=>item.draw(ctx,cv));info(c,item.note);
   stats(c,[["รูปแบบ",item.kind==="map"?getMapTheme(item.key).name:item.skin==="Songkran"?"สงกรานต์":"ค่าเริ่มต้น"],["การใช้งาน","ภาพวาดสำรอง"]]);
   append(c,item.sourcePath,"legacy");
  }
 }
 if(tab==="art")for(const path of manifest.archiveImages){
  if(!searchMatch(path,"ไฟล์เก่า ไม่พบการอ้างอิง"))continue;
  const c=card(path.split("/").at(-1),path,"asset legacyEntry");imagePortrait(c,path);
  info(c,"ไฟล์ที่ยังอยู่ในคลัง แต่ไม่พบการอ้างอิงจากหน้าเกมหรือ registry ปัจจุบัน จึงไม่รวมกับภาพที่ใช้จริง");append(c,"assets/"+path,"legacy");
 }
}

// A single record is shown at a time. Details use actual available height,
// so long stat tables remain accessible through pages instead of hidden overflow.
function focusParts(card){
 if(card.focusParts)return card.focusParts;
 const title=card.querySelector("h3").textContent,key=card.querySelector(".key").textContent;
 const visual=card.querySelector(".portrait")||el("div","portrait");
 const actions=[...card.children].filter(n=>n.tagName==="BUTTON"||n.tagName==="A");
 const detailNodes=[...card.children].filter(n=>n!==visual&&!actions.includes(n)&&!n.matches("h3,.key"));
 card.focusParts={title,key,visual,actions,detailNodes};return card.focusParts;
}
function detailUnits(nodes){
 const units=[];
 for(const node of nodes){
  if(node.tagName==="DL"){
   const children=[...node.children];
   for(let i=0;i<children.length;i+=2){const dl=el("dl");dl.append(children[i].cloneNode(true),children[i+1].cloneNode(true));units.push(dl);}
  }else if(node.tagName==="P"){
   // Natural sentence boundaries keep source notes readable on compact screens.
   const parts=node.textContent.split(" · ");for(const part of parts)units.push(el("p",node.className,part));
  }else if(node.children.length>1&&!node.matches(".pair,.rowtext"))units.push(...detailUnits([...node.children]));
  else units.push(node.matches(".pair")?node:node.cloneNode(true));
 }
 return units;
}
function renderFocus(){
 const c=entries[focusIndex];
 $("focusPosition").textContent=entries.length?(focusIndex+1)+" / "+entries.length:"0 / 0";
 $("focusPrev").disabled=focusIndex===0;$("focusNext").disabled=focusIndex>=entries.length-1;
 if(!c){
  $("focusTitle").textContent="ไม่พบรายการ";$("focusKey").textContent="ลองเปลี่ยนหมวดหรือคำค้น";
  $("focusVisual").replaceChildren();$("focusBody").replaceChildren(el("p",null,collection==="legacy"?"หมวดนี้ไม่มีภาพสำรองเดิมที่แยกไว้":"ไม่มีข้อมูลตรงกับคำค้น"));$("focusActions").replaceChildren();
  detailPages=[];updateDetailControls();return;
 }
 const p=focusParts(c);
 $("focusTitle").textContent=p.title;$("focusKey").textContent=p.key;
 $("focusViewer").dataset.collection=c.dataset.collection;
 $("focusVisual").replaceChildren(p.visual);$("focusActions").replaceChildren(...p.actions);
 for(const cv of p.visual.querySelectorAll("canvas")){cv.width=720;cv.height=480;void cv.previewDraw?.();}
 const body=$("focusBody");body.replaceChildren();
 const available=body.clientHeight;
 detailPages=[];let page=[];
 const units=detailUnits(p.detailNodes);
 for(const unit of units){
  body.append(unit);
  if(page.length&&body.scrollHeight>available+1){detailPages.push(page);page=[unit];body.replaceChildren(unit);}
  else page.push(unit);
 }
 if(page.length)detailPages.push(page);
 detailIndex=Math.min(detailIndex,Math.max(0,detailPages.length-1));
 showDetailPage();
}
function updateDetailControls(){
 $("detailPrev").disabled=detailIndex===0;$("detailNext").disabled=detailIndex>=detailPages.length-1;
 $("detailPosition").textContent=detailPages.length?"ข้อมูล "+(detailIndex+1)+" / "+detailPages.length:"ไม่มีข้อมูลเพิ่มเติม";
}
function showDetailPage(){$("focusBody").replaceChildren(...(detailPages[detailIndex]||[]));updateDetailControls();}
function setView(next){
 if(!["focus","lab","overview"].includes(next))return;
 view=next;document.body.dataset.view=next;
 for(const b of document.querySelectorAll("button[data-view]"))b.setAttribute("aria-pressed",String(b.dataset.view===next));
 window.scrollTo(0,0);
 if(next==="focus")renderFocus();
 if(next==="overview")render();
 if(next==="lab"&&sceneReady)arena.draw();
 history.replaceState(null,"","#"+next);
}
document.querySelector(".brand").addEventListener("click",event=>{event.preventDefault();setView("lab");});
for(const b of document.querySelectorAll("button[data-view]"))b.addEventListener("click",()=>setView(b.dataset.view));
for(const b of document.querySelectorAll("[data-control-tab]"))b.addEventListener("click",()=>{
 for(const button of document.querySelectorAll("[data-control-tab]"))button.setAttribute("aria-pressed",String(button===b));
 for(const panel of document.querySelectorAll("[data-control-panel]"))panel.hidden=panel.dataset.controlPanel!==b.dataset.controlTab;
});
options("categorySelect",Object.entries(tabs),tab);
$("categorySelect").addEventListener("change",()=>{tab=$("categorySelect").value;focusIndex=0;detailIndex=0;render();});
$("collection").addEventListener("change",()=>{collection=$("collection").value;focusIndex=0;detailIndex=0;render();});
$("search").addEventListener("input",()=>{focusIndex=0;detailIndex=0;render();});
$("focusPrev").addEventListener("click",()=>{focusIndex=Math.max(0,focusIndex-1);detailIndex=0;renderFocus();});
$("focusNext").addEventListener("click",()=>{focusIndex=Math.min(entries.length-1,focusIndex+1);detailIndex=0;renderFocus();});
$("detailPrev").addEventListener("click",()=>{detailIndex=Math.max(0,detailIndex-1);showDetailPage();});
$("detailNext").addEventListener("click",()=>{detailIndex=Math.min(detailPages.length-1,detailIndex+1);showDetailPage();});
window.addEventListener("keydown",event=>{
 if(view!=="focus"||event.altKey||event.ctrlKey||event.metaKey||/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName))return;
 if(event.key==="ArrowLeft")$("focusPrev").click();if(event.key==="ArrowRight")$("focusNext").click();
});
let layoutFrame;
window.addEventListener("resize",()=>{cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(()=>{if(view==="focus")renderFocus();});});
const restored=readRestoredView();
if(restored){
 if(tabs[restored.tab])tab=restored.tab;
 if(["active","legacy","all"].includes(restored.collection))collection=restored.collection;
 $("collection").value=collection;$("search").value=restored.search||"";
 if([...$("speed").options].some(option=>Number(option.value)===Number(restored.playback?.speed)))$("speed").value=restored.playback.speed;
 if(typeof restored.playback?.loop==="boolean")$("loop").checked=restored.playback.loop;
 for(const [key,value] of Object.entries(restored.scene||{}))if($(key)&&!["skin","zSkin"].includes(key)){if($(key).type==="checkbox")$(key).checked=!!value;else $(key).value=value;}
 skinOptions();for(const key of ["skin","zSkin"])if([...$(key).options].some(o=>o.value===restored.scene?.[key]))$(key).value=restored.scene[key];
 focusIndex=Math.max(0,Number(restored.focusIndex)||0);
}
render();setView(restored?.view||location.hash.slice(1)||"lab");
watchForUpdates(manifest,{node:$("syncStatus"),capture:()=>({view,tab,collection,focusIndex,search:$("search").value,scene:readScene(),playback:{paused:arena.paused,speed:arena.speed,loop:arena.loop}})});
await start();
if(sceneReady&&typeof restored?.playback?.paused==="boolean"){arena.paused=restored.playback.paused;pauseLabel();}
await document.fonts.ready;
if(view==="focus")renderFocus();
