import test from "node:test";
import assert from "node:assert/strict";
import {prepareTowerPortrait,prepareZombiePortrait,prepareSceneAssets} from "../dist/arena.js";

function mockImages(t,decode){
 const previous=globalThis.Image,requests=[];
 globalThis.Image=class{set src(value){requests.push(value);}decode(){return decode();}};
 t.after(()=>{if(previous===undefined)delete globalThis.Image;else globalThis.Image=previous;});
 return requests;
}

test("tower portrait loads only its selected tower atlas",async t=>{
 let decoded;
 const requests=mockImages(t,()=>new Promise(resolve=>{decoded=resolve;}));
 let ready=false;
 const portrait=prepareTowerPortrait("normal","Songkran").then(result=>{ready=true;return result;});
 await Promise.resolve();assert.equal(ready,false);
 assert.equal(requests.length,1);assert.ok(requests[0].endsWith("songkran-towers.webp"));
 decoded();assert.deepEqual(await portrait,{type:"normal",skin:"Songkran"});
});

test("zombie portrait loads only its selected zombie atlas",async t=>{
 const requests=mockImages(t,()=>Promise.resolve());
 assert.deepEqual(await prepareZombiePortrait("air_ranged","Songkran"),{type:"air_ranged",skin:"Songkran"});
 assert.equal(requests.length,1);assert.ok(requests[0].endsWith("songkran-zombies.webp"));
});

test("active Obsidian portrait works without any image dependency",async t=>{
 const requests=mockImages(t,()=>Promise.reject(new Error("unrelated images offline")));
 assert.deepEqual(await prepareTowerPortrait("normal","obsidian"),{type:"normal",skin:"obsidian"});
 assert.deepEqual(requests,[]);
});

test("failed current tower or zombie portrait rejects instead of drawing fallback",async t=>{
 const requests=mockImages(t,()=>Promise.reject(new Error("atlas offline")));
 await assert.rejects(prepareTowerPortrait("normal"),/สกินป้อม default/);
 await assert.rejects(prepareZombiePortrait("ground_melee"),/สกินซอมบี้ default/);
 assert.equal(requests.length,2);
 assert.ok(requests.every(url=>!url.includes("battlefield")));
});

test("healing scene ignores a failed unused zombie atlas",async t=>{
 const requests=mockImages(t,()=>Promise.resolve());
 const scene=await prepareSceneAssets({mode:"heal",tower:"normal",skin:"Songkran",theme:"forest"});
 assert.equal(scene.mode,"heal");
 assert.equal(requests.length,1);assert.ok(requests[0].endsWith("battlefield-forest.webp"));
});

test("portrait selection rejects missing types and skins instead of substituting another unit",async()=>{
 await assert.rejects(prepareTowerPortrait("removed","default"),/ไม่พบป้อม/);
 await assert.rejects(prepareTowerPortrait("healer","obsidian"),/ไม่พบป้อม/);
 await assert.rejects(prepareZombiePortrait("removed","default"),/ไม่พบซอมบี้/);
 await assert.rejects(prepareZombiePortrait("ground_melee","obsidian"),/ไม่พบซอมบี้/);
});
