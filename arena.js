import { state } from "./game/scr/core/state.js";
import { setCanvas } from "./game/scr/core/canvasRef.js";
import { TOWER_TYPES } from "./game/scr/data/towerTypes.js";
import { ENEMY_BASE } from "./game/scr/data/waveConfig.js";
import { Tower, destroyTower, resolveHealerPulses } from "./game/scr/entities/Tower.js";
import { Zombie, setZombieMapConfig } from "./game/scr/entities/Zombie.js";
import { playerData } from "./game/scr/systems/playerData.js";
import { getEnemyStats, calcRewardByWave, calcExpFromReward } from "./game/scr/systems/waveScaling.js";
import { clearHealerPulses } from "./game/scr/systems/survival.js";
import { advanceBarriers } from "./game/scr/systems/relays.js";
import { updateZombies, updateProjectiles } from "./game/scr/systems/combatStep.js";
import { updateVFX, drawVFX, spawnDeathBurst, getScreenShake } from "./game/scr/systems/vfxSystem.js";
import { updateDamagePopups, drawDamagePopups, spawnDamage } from "./game/scr/systems/damageSystem.js";
import { updateBlood } from "./game/scr/systems/bloodSystem.js";
import { playSFX } from "./game/scr/systems/soundSystem.js";
import { MAP_THEMES, getMapTheme, loadBattlefield, drawMapTheme } from "./game/scr/render/mapThemes.js";
import { SKIN_DATABASE, defaultTowerSkin } from "./game/scr/render/towerSkins/index.js";
import { zombieSkinsFor } from "./game/scr/render/zombieSkins/index.js";
import { loadTowerSprites, loadZombieSprites, drawOutpostTower, drawOutpostZombie } from "./game/scr/render/outpostSprites.js";
import { POSE_TILE } from "./game/scr/render/zombieMotion.js";
import { loadZombieAttackSprites, getZombieAttackClip, zombieAttackReady } from "./game/scr/render/zombieAttacks.js";
import { DEATH_COLORS } from "./game-adapter.js";

export const MODES={tower:"ป้อมโจมตี",zombie:"ซอมบี้โจมตี",heal:"ฟื้นพลังป้อม",shield:"กางโล่ป้องกัน",destroy:"ป้อมพัง / ฟื้นตัว",loot:"ซอมบี้ตาย / ตัวอย่างรางวัล"};
const DEFAULT_SCENE={mode:"tower",tower:"lightning",enemy:"ground_melee",wave:1,targets:6,skin:"default",zSkin:"default",theme:"default",drop:"0",challenge:false};
const DROP_CHOICES=new Set(["0","1","2","3","5","10"]);
const towerSkin=(type,skin)=>(SKIN_DATABASE[type]||[defaultTowerSkin]).some(s=>s.id===skin)?skin:"default";
export function normalizeSceneOptions(options={}){
 const o={...DEFAULT_SCENE,...options};
 if(!Object.hasOwn(TOWER_TYPES,o.tower))o.tower=DEFAULT_SCENE.tower;
 if(!Object.hasOwn(ENEMY_BASE,o.enemy))o.enemy=DEFAULT_SCENE.enemy;
 if(!Object.hasOwn(MODES,o.mode))o.mode=DEFAULT_SCENE.mode;
 o.skin=towerSkin(o.tower,o.skin);
 if(!zombieSkinsFor(o.enemy).includes(o.zSkin))o.zSkin="default";
 if(!MAP_THEMES.includes(o.theme))o.theme="default";
 o.wave=Math.min(1000000,Math.max(1,Math.trunc(Number(o.wave)||1)));
 o.targets=Math.min(8,Math.max(1,Math.trunc(Number(o.targets)||1)));
 o.drop=String(o.drop);if(!DROP_CHOICES.has(o.drop))o.drop="0";
 if(["tower","loot"].includes(o.mode)&&TOWER_TYPES[o.tower].healPercent)o.mode="heal";
 if(["tower","loot"].includes(o.mode)&&TOWER_TYPES[o.tower].shield)o.mode="shield";
 o.challenge=o.challenge===true;
 return o;
}

// The game deliberately resolves failed loads and draws its procedural fallback.
// A current-art preview must report that failure instead of presenting old art as current.
// Probe the public draw functions after their loaders settle; they return false when
// the matching atlas has not decoded. No game state or visible canvas is changed here.
function artProbe(){
 const draws=[];
 const ctx={canvas:{width:2,height:2},drawImage(...args){draws.push(args);}};
 for(const name of ["save","restore","translate","scale","rotate","beginPath","closePath","arc","fill","stroke","fillRect","moveTo","lineTo"])ctx[name]=()=>{};
 return {ctx,draws};
}
const currentArtError=label=>new Error("โหลดภาพปัจจุบันไม่สำเร็จ: "+label+" · กรุณาโหลดหน้าใหม่เพื่อลองอีกครั้ง");
export async function prepareTowerPortrait(type,skin="default"){
 if(!Object.hasOwn(TOWER_TYPES,type)||!(SKIN_DATABASE[type]||[defaultTowerSkin]).some(item=>item.id===skin))throw new Error("ไม่พบป้อมหรือสกินที่เลือกในเกมปัจจุบัน");
 // Obsidian is an intentional current procedural skin, not an atlas fallback.
 if(type==="normal"&&skin==="obsidian")return {type,skin};
 await loadTowerSprites(skin);
 if(!drawOutpostTower(artProbe().ctx,{type,fireAnim:0},skin))throw currentArtError("สกินป้อม "+skin);
 return {type,skin};
}
export async function prepareZombiePortrait(type,skin="default"){
 if(!Object.hasOwn(ENEMY_BASE,type)||!zombieSkinsFor(type).includes(skin))throw new Error("ไม่พบซอมบี้หรือสกินที่เลือกในเกมปัจจุบัน");
 await loadZombieSprites(skin);
 const probe=artProbe();
 const drawn=drawOutpostZombie(probe.ctx,{preview:true,subtype:type,moveType:ENEMY_BASE[type].type,animTime:0,aimAngle:0},type,skin);
 if(!drawn||!probe.draws.some(args=>args[3]===POSE_TILE&&args[4]===POSE_TILE))throw currentArtError("สกินซอมบี้ "+skin+" (ภาพเคลื่อนไหว)");
 return {type,skin};
}
export async function prepareZombieAttack(type,skin="default"){
 await loadZombieAttackSprites(skin);
 const clip=getZombieAttackClip(type,skin);
 if(!clip||clip.type!==type||clip.skin!==skin||!zombieAttackReady(clip))throw currentArtError("ท่าโจมตี "+type+" / "+skin);
 return clip;
}
export async function prepareSceneAssets(options={}){
 const o=normalizeSceneOptions(options),map=getMapTheme(o.theme);
 const ready=[];
 if(o.mode==="heal"){
  ready.push(prepareTowerPortrait("healer",towerSkin("healer",o.skin)));
  ready.push(prepareTowerPortrait(o.tower==="healer"?"normal":o.tower,o.tower==="healer"?"default":o.skin));
 }else if(o.mode==="shield"){
  ready.push(prepareTowerPortrait("barrier_relay",towerSkin("barrier_relay",o.skin)),prepareTowerPortrait(o.tower==="barrier_relay"?"normal":o.tower,o.tower==="barrier_relay"?"default":o.skin),prepareZombiePortrait(o.enemy,o.zSkin),prepareZombieAttack(o.enemy,o.zSkin));
 }else{
  ready.push(prepareTowerPortrait(o.tower,o.skin),prepareZombiePortrait(o.enemy,o.zSkin));
  if(o.mode==="zombie"||o.mode==="destroy")ready.push(prepareZombieAttack(o.enemy,o.zSkin));
 }
 await Promise.all([...ready,loadBattlefield(map)]);
 if(!map.image)throw currentArtError("แผนที่ "+map.name);
 return o;
}

export function compatibleEnemy(towerType,enemyType){
 if(!Object.hasOwn(TOWER_TYPES,towerType)||!Object.hasOwn(ENEMY_BASE,enemyType))return false;
 const target=TOWER_TYPES[towerType].target;
 return target==="both"||target===ENEMY_BASE[enemyType].type;
}
export function defaultEnemy(type){return TOWER_TYPES[type]?.target==="air"?"air_melee":"ground_melee";}
export function newZombie(key,wave,x,y){
 const cfg=ENEMY_BASE[key],boss=key.startsWith("boss_"),s=getEnemyStats(key,wave);
 const z=new Zombie(cfg.type,s.hp,s.speed,s.damage,calcRewardByWave(wave,boss),boss,cfg.attackMode,s.armor,null,s.regenPercent,key);
 z.x=x;z.y=y;return z;
}
export function resetField(){
 clearHealerPulses();
 for(const k of ["towers","zombies","bullets","zombieProjectiles"])state[k]=[];
 state.effects={particles:[],rings:[],shake:0,blood:[],stains:[],damage:[]};
 state.focusedZombie=null;state.challengeSession=null;
 state.inBattle=false;state.planning=false;state.waveOutcome=null;
}
export class Arena{
 constructor(canvas,{onLoot=()=>{},onEvent=()=>{}}={}){
  this.canvas=canvas;this.ctx=canvas?.getContext("2d")||null;
  this.onLoot=onLoot;this.onEvent=onEvent;this.paused=true;this.speed=1;this.loop=true;
  playerData.settings.sound=false;playerData.settings.music=false;
  this.configure();
 }
 configure(options={}){
  this.options=normalizeSceneOptions({...this.options,...options});
  this.restart();
 }
 restart(){
  resetField();const o=this.options;
  this.time=0;this.endAt=null;this.kills=0;this.shots=0;this.maxChain=0;this.destroyed=0;this.healed=0;this.lootCount=0;this.pulses=0;this.shielded=0;
  this.lastDrawStep=0;this.lastShotKey=null;
  playerData.skins.equipped={ [o.tower]:o.skin };
  if(o.mode==="heal")playerData.skins.equipped.healer=towerSkin("healer",o.skin);
  if(o.mode==="shield")playerData.skins.equipped.barrier_relay=towerSkin("barrier_relay",o.skin);
  playerData.zombieSkin.equipped={ [o.enemy]:o.zSkin };
  playerData.mapTheme.equipped=o.theme;
  state.challengeSession=o.challenge?{id:"preview"}:null;
  if(this.canvas)setCanvas(this.canvas);
  setZombieMapConfig(this.canvas||{width:480,height:300});
  const addTower=(type,x,y)=>{const t=new Tower(x,y,type);state.towers.push(t);return t;};
  const addZombie=(key,x,y)=>{const z=newZombie(key,o.wave,x,y);state.zombies.push(z);return z;};
  if(o.mode==="tower"||o.mode==="loot"){
   this.primary=addTower(o.tower,95,150);
   if(this.primary.isHealer){this.onEvent("ป้อมนี้เป็นหน่วยรักษา เลือกโหมดฟื้นพลังเพื่อทดลอง");return;}
   const pos=[[177,150],[221,95],[234,202],[285,145],[332,91],[338,207],[394,150],[388,56]];
   const count=o.mode==="loot"?1:o.targets;
   for(let i=0;i<count;i++){
    const z=addZombie(o.enemy,...pos[i]);z.aimAngle=Math.PI;
    if(o.mode==="tower"){
     // Keep targets alive long enough to show the original firing and chain animations.
     z.hp=z.maxHp=Math.max(z.hp,this.primary.damage*4+z.armor);
    }else{z.hp=Math.min(z.hp,Math.max(1,this.primary.damage-z.armor));}
   }
   if(!compatibleEnemy(o.tower,o.enemy))this.onEvent("ประเภทเป้าหมายนี้อยู่นอกความสามารถของป้อม");
  }else if(o.mode==="heal"){
   this.primary=addTower("healer",235,155);
   for(const [x,y] of [[130,125],[340,125],[155,225],[315,225]]){
    const t=addTower(o.tower==="healer"?"normal":o.tower,x,y);t.hp=t.maxHp*.25;
   }
  }else if(o.mode==="shield"){
   this.primary=addTower("barrier_relay",275,150);
   const allied=o.tower==="barrier_relay"?"normal":o.tower;
   addTower(allied,190,105);addTower(allied,190,205);
   addZombie(o.enemy,80,105);addZombie(o.enemy,80,205);
  }else{
   this.primary=addTower(o.tower,305,150);
   if(o.mode==="destroy"){
    const s=getEnemyStats(o.enemy,o.wave);this.primary.hp=Math.min(this.primary.maxHp,Math.max(1,s.damage*1.8));
   }else if(ENEMY_BASE[o.enemy].attackMode==="lightning"){
    const extra=Math.min(2,o.targets-1);
    for(let i=0;i<extra;i++)addTower(o.tower,365, i===0?95:205);
   }
   addZombie(o.enemy,105,150);
  }
  this.onEvent("เริ่มฉากใหม่ · "+MODES[o.mode]);
 }
 resolveDeaths(){
  for(let i=state.zombies.length-1;i>=0;i--){
   const z=state.zombies[i];if(z.hp>0&&!z.dead)continue;
   state.zombies.splice(i,1);z.dead=true;this.kills++;
   spawnDeathBurst(z.x,z.y,z.defeatColor??DEATH_COLORS[z.isBoss?"boss":"normal"],z.isBoss);
   playSFX(z.isBoss?"boss":"death");
   const choice=this.options.drop;
   // These are explicit visual samples. The preview never fabricates random
   // economy rules or invokes the game's persistence / reward API.
   const diamonds=this.options.mode==="loot"?Number(choice):0;
   const exp=this.options.challenge?0:calcExpFromReward(z.reward,z.isBoss);
   this.lootCount+=diamonds;
   if(exp)spawnDamage(z.x,z.y-(diamonds?43:22),"+"+exp+" EXP","exp");
   this.onLoot({x:z.x,y:z.y,money:z.reward,diamonds,exp,forced:true});
   this.onEvent("ซอมบี้ถูกกำจัด · "+z.reward+" เหรียญ / "+diamonds+" เพชร / "+exp+" EXP");
  }
 }
 step(dt){
  if(!Number.isFinite(dt)||dt<=0)return;
  dt=Math.min(.05,dt);this.time+=dt;
  const o=this.options;
  const beforeHp=state.towers.map(t=>t.hp);
  clearHealerPulses();advanceBarriers(state.towers,dt);
  const updated=new Set();
  if(["tower","loot","heal","shield"].includes(o.mode)&&this.primary){
   const cooldown=this.primary.cooldown;
   this.primary.update(dt);updated.add(this.primary);
   if(TOWER_TYPES[this.primary.type].pulse&&this.primary.cooldown>cooldown)this.pulses++;
  }
  resolveHealerPulses();
  this.shielded=Math.max(this.shielded,state.towers.reduce((sum,t)=>sum+(t.barrier?.remaining||0),0));
  if(o.mode==="tower"||o.mode==="loot"){
   // Let the original engine age slows, regen and animation. Training targets
   // have no opponent and stay at their marked positions.
   const towers=state.towers,positions=state.zombies.map(z=>[z,z.x,z.y]);
   try{state.towers=[];for(const [z] of positions)z.targetTower=null;updateZombies(dt);}
   finally{state.towers=towers;for(const [z,x,y] of positions){z.x=x;z.y=y;z.moving=false;z.aimAngle=Math.PI;}}
  }else if(o.mode!=="heal")updateZombies(dt);
  // Track the actual projectile objects produced by the engine, not a fabricated animation.
  for(const list of [state.bullets,state.zombieProjectiles]){
   for(let i=list.length-1;i>=0;i--){
    const p=list[i];
    if(!p.previewCounted){p.previewCounted=true;this.shots++;
     const n=p.strikes?.length||p.chainTargets?.length||0;
     if(n>this.maxChain){this.maxChain=n;if(n>1)this.onEvent("สายฟ้าลูกโซ่โดน "+n+" เป้าหมายในนัดเดียว");}
    }
   }
  }
  updateProjectiles(dt);
  for(let i=0;i<state.towers.length;i++){
   const t=state.towers[i];
   if(o.mode==="heal"&&t.hp>beforeHp[i])this.healed+=t.hp-beforeHp[i];
   if(t.hp<=0&&!t.dead&&!t.destroying)destroyTower(t);
   if(t.destroying&&!t.previewDestroyCounted){t.previewDestroyCounted=true;this.destroyed++;this.onEvent("ป้อมถูกทำลาย · เริ่มฟื้นตัว");}
   if(t.destroying||t.waitingRespawn||t.respawnProgress<1||t.dead){
    if(!updated.has(t))t.update(dt);if(!t.dead&&!t.destroying&&t.respawnProgress>=1){t.previewDestroyCounted=false;this.onEvent("ป้อมฟื้นคืนสภาพ");if(o.mode==="destroy")this.endAt=this.time+1;}
   }
  }
  this.resolveDeaths();updateVFX(dt);updateDamagePopups(dt);
  if((o.mode==="tower"||o.mode==="loot")&&state.zombies.length===0&&this.endAt===null)this.endAt=this.time+1.6;
  if(o.mode==="heal"&&state.towers.every(t=>t.hp>=t.maxHp)&&this.endAt===null)this.endAt=this.time+1.6;
  if(["zombie","shield"].includes(o.mode)&&this.time>12&&this.endAt===null)this.endAt=this.time+1;
  if(o.mode==="tower"&&this.time>18&&this.endAt===null)this.endAt=this.time+1;
  if(o.mode==="destroy"&&this.time>35&&this.endAt===null)this.endAt=this.time+1;
  if(o.mode==="loot"&&this.time>12&&this.endAt===null)this.endAt=this.time+1;
  if(this.loop&&this.endAt!==null&&this.time>=this.endAt)this.restart();
  else if(this.endAt!==null&&this.time>=this.endAt)this.paused=true;
  this.lastDrawStep+=dt;
 }
 draw(){
  if(!this.ctx)return;
  const ctx=this.ctx;setCanvas(this.canvas);
  ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
  ctx.save();
  const shake=getScreenShake();if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  drawMapTheme();
  if(this.options.mode==="tower"&&this.primary&&!this.primary.isHealer){
   ctx.beginPath();ctx.arc(this.primary.x,this.primary.y,this.primary.aimRange,0,Math.PI*2);
   ctx.strokeStyle="#e4e9ac88";ctx.setLineDash([5,7]);ctx.stroke();ctx.setLineDash([]);
  }
  updateBlood(this.paused?0:this.lastDrawStep,ctx);this.lastDrawStep=0;
  for(const t of state.towers)t.draw(ctx);
  for(const z of [...state.zombies].sort((a,b)=>a.moveType!==b.moveType?(a.moveType==="ground"?-1:1):a.y-b.y))if(z.hp>0)z.draw(ctx);
  for(const p of [...state.bullets,...state.zombieProjectiles]){ctx.save();p.draw(ctx);ctx.restore();}
  drawVFX(ctx);drawDamagePopups(ctx);ctx.restore();
 }
 get stats(){return {time:this.time,shots:this.shots,chain:this.maxChain,kills:this.kills,destroyed:this.destroyed,healed:Math.round(this.healed),diamonds:this.lootCount,pulses:this.pulses,shielded:this.shielded,towers:state.towers.length,zombies:state.zombies.length};}
}
