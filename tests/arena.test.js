import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Arena,defaultEnemy} from "../dist/arena.js";
import {state} from "../dist/game/scr/core/state.js";
import {TOWER_TYPES} from "../dist/game/scr/data/towerTypes.js";
import {ENEMY_BASE} from "../dist/game/scr/data/waveConfig.js";
import {TOWER_DRAW_REGISTRY,SKIN_DATABASE} from "../dist/game/scr/render/towerSkins/index.js";
import {DEFAULT_RENDERERS,zombieSkinsFor} from "../dist/game/scr/render/zombieSkins/index.js";
import {getPlayerRankCatalog} from "../dist/game/scr/data/playerRanks.js";
const advance=(a,seconds)=>{for(let i=0;i<seconds*60;i++)a.step(1/60);};
test("manifest uses a valid upstream revision and contains real art",async()=>{
 const c=JSON.parse(await readFile(new URL("../dist/catalog.json",import.meta.url)));
 assert.match(c.sha,/^[a-f0-9]{40}$/);assert.ok(c.images.length>10);assert.ok(c.icons.includes("bolt"));
 for(const p of c.images)await readFile(new URL("../dist/game/assets/"+p,import.meta.url));
});
test("every upstream tower has art and can fire at a compatible target",()=>{
 const a=new Arena(null);a.loop=false;
 for(const [type,cfg] of Object.entries(TOWER_TYPES)){
  assert.equal(typeof TOWER_DRAW_REGISTRY[type],"function",type);
  a.configure({mode:cfg.healPercent?"heal":"tower",tower:type,enemy:defaultEnemy(type),wave:1,targets:8});
  advance(a,3);
  if(cfg.healPercent)assert.ok(a.stats.healed>0,type);
  else assert.ok(a.stats.shots>0,type);
  if(cfg.chainCount)assert.ok(a.stats.chain>1,type+" chain");
 }
 for(const [type,skins] of Object.entries(SKIN_DATABASE))assert.ok(skins.length&&TOWER_TYPES[type]);
});
test("every zombie has art and can damage a tower with its actual attack",()=>{
 const a=new Arena(null);a.loop=false;
 for(const type of Object.keys(ENEMY_BASE)){
  assert.equal(typeof DEFAULT_RENDERERS[type],"function",type);assert.ok(zombieSkinsFor(type).length);
  a.configure({mode:"zombie",tower:"sentinel",enemy:type,wave:ENEMY_BASE[type].unlockWave,targets:4});
  const hp=a.primary.hp;advance(a,4);
  assert.ok(a.primary.hp<hp||a.stats.destroyed>0,type);
  if(ENEMY_BASE[type].attackMode==="lightning")assert.ok(a.stats.chain>=2,type);
 }
});
test("tower destruction and real respawn",()=>{
 const a=new Arena(null);a.loop=false;
 a.configure({mode:"destroy",tower:"normal",enemy:"ground_melee",wave:1});
 advance(a,4);assert.ok(a.stats.destroyed>0);
 advance(a,12);assert.ok(a.primary.respawnProgress>.9||a.stats.destroyed>1);
});
test("simulated death emits loot without a save or network",()=>{
 const drops=[];const a=new Arena(null,{onLoot:x=>drops.push(x)});a.loop=false;
 a.configure({mode:"loot",tower:"normal",enemy:"ground_melee",wave:1,drop:"5"});
 advance(a,4);assert.ok(drops.length);assert.equal(drops[0].diamonds,5);assert.ok(drops[0].money>0&&drops[0].exp>0);
 assert.equal(state.zombies.length,0);
});
test("ranks include every stage and use increasing required EXP",()=>{
 const ranks=getPlayerRankCatalog({level:1,exp:0});assert.ok(ranks.length>20);
 for(let i=1;i<ranks.length;i++)assert.ok(ranks[i].requiredExp>ranks[i-1].requiredExp);
});
