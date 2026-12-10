import test from "node:test";
import assert from "node:assert/strict";
import {freshnessState,readRestoredView} from "../sync-status.js";

test("freshness requires a verified matching upstream commit",()=>{
 const sha="1".repeat(40);
 assert.equal(freshnessState({sha},{sha}),"current");
 assert.equal(freshnessState({sha},{sha:"2".repeat(40)}),"stale");
 for(const unknown of [null,{}, {sha:"main"},{sha:""}])assert.equal(freshnessState({sha},unknown),"unknown");
 assert.equal(freshnessState({}, {sha}),"unknown");
});

test("automatic publication reload restores selection once and retains loop guard",()=>{
 const scene={mode:"zombie",enemy:"ground_ranged",zSkin:"Songkran"},view={view:"lab",scene};
 let record=JSON.stringify({target:"f".repeat(64),savedAt:Date.now(),view});
 const storage={getItem:()=>record,setItem:(_key,value)=>record=value};
 assert.deepEqual(readRestoredView(storage),view);
 assert.equal(readRestoredView(storage),null);
 assert.equal(JSON.parse(record).target,"f".repeat(64));
 record=JSON.stringify({savedAt:Date.now()-31*60*1000,view});
 assert.equal(readRestoredView(storage),null);
 assert.equal(readRestoredView({getItem(){throw Error("storage blocked");}}),null);
});
