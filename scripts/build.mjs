import { cp, mkdir, mkdtemp, rm, readdir, readFile, writeFile, access, rename } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { walkFiles, moduleGraph, discoverAssets, visualStyles, visualAdapter, traceRuntimeImages, sha256 } from "./source-snapshot.mjs";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const dest=join(root,"dist");
const upstream="https://github.com/tanawutmalirum29-ux/ZombiesVsTowers.git";
let lock;
try { lock=JSON.parse(await readFile(join(root,"game-source.json"),"utf8")); }
catch(error) { if(error.code!=="ENOENT")throw error; }
if(lock && (lock.repository!=="tanawutmalirum29-ux/ZombiesVsTowers" || lock.ref!=="main" || !/^[a-f0-9]{40}$/.test(lock.sha)))throw Error("Invalid game-source.json: expected the verified ZombiesVsTowers main revision");
const ref=process.env.GAME_REF || lock?.sha || "main";
const temp=await mkdtemp(join(tmpdir(),"zvt-preview-"));
const src=process.env.GAME_SOURCE_DIR ? resolve(process.env.GAME_SOURCE_DIR) : join(temp,"game");
const git=(args,cwd)=>execFileSync("git",args,{cwd,encoding:"utf8",maxBuffer:8*1024*1024}).trim();
try{
 if(!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(ref)||ref.includes(".."))throw Error("Invalid GAME_REF");
 if(!process.env.GAME_SOURCE_DIR){
  await mkdir(src);git(["init","-q"],src);
  git(["fetch","--depth=1",upstream,ref],src);
  git(["checkout","--detach","FETCH_HEAD"],src);
 }
 const sha=git(["rev-parse","HEAD"],src);
 if(process.env.GAME_SOURCE_DIR&&process.env.GAME_REF&&(!/^[a-f0-9]{40}$/.test(ref)||ref!==sha))throw Error("GAME_SOURCE_DIR with GAME_REF requires the exact full commit SHA of the local checkout");
 const sourceRef=process.env.GAME_SOURCE_DIR ? sha : ref;
 const sourceCommittedAt=git(["show","-s","--format=%cI","HEAD"],src);
 if(git(["status","--porcelain","--untracked-files=normal"],src))throw Error("Game source must be a clean Git checkout");
 if(process.env.GAME_SOURCE_DIR){
  const origin=git(["remote","get-url","origin"],src).replace(/\.git$/,"").replace(/\/$/,"");
  if(!["https://github.com/tanawutmalirum29-ux/ZombiesVsTowers","git@github.com:tanawutmalirum29-ux/ZombiesVsTowers"].includes(origin))throw Error("GAME_SOURCE_DIR must be a checkout of tanawutmalirum29-ux/ZombiesVsTowers");
 }
 for(const p of ["scr/data/towerTypes.js","scr/data/waveConfig.js","scr/entities/Tower.js","scr/entities/Zombie.js","scr/entities/Bullet.js","scr/render/outpostSprites.js","assets/icons.css"])await access(join(src,p));
 const entry=await readFile(join(src,"index.html"),"utf8");
 if(!/src=["'](?:\.\/)?scr\/boot\.js["']/.test(entry))throw Error("The game entry point changed; update the preview adapter before publishing");
 const runtimeModules=await moduleGraph(src,["scr/boot.js"]);
 const staging=join(temp,"site");
 await mkdir(join(staging,"game"),{recursive:true});
 // Preserve the tracked directory marker; never publish it as an asset.
 await writeFile(join(staging,".gitkeep"),"");
 await writeFile(join(staging,".assetsignore"),".gitkeep\n_worker.js\n_routes.json\n");
 const tracked=new Set(git(["ls-files","-z"],src).split("\0").filter(Boolean));
 // Ignored local artifacts are not part of the recorded source commit.
 const gameFiles=new Set([...tracked].filter(p=>/^(?:scr|assets)\//.test(p)));
 // Include imported browser modules even when the game moves one outside scr/.
 for(const p of runtimeModules.keys())gameFiles.add(p);
 for(const p of gameFiles){
  if(!tracked.has(p))throw Error("Runtime dependency is not tracked in the source commit: "+p);
  await mkdir(dirname(join(staging,"game",p)),{recursive:true});
  await cp(join(src,p),join(staging,"game",p));
 }
 const previewFiles=(await readdir(root,{withFileTypes:true})).filter(e=>e.isFile()&&(/\.(?:js|css)$/.test(e.name)||["index.html","archive.html","404.html","_headers"].includes(e.name))).map(e=>e.name).sort();
 for(const p of previewFiles)await cp(join(root,p),join(staging,p));
 // Discover files, but classify the catalog by the actual entry point and registries.
 // An image merely existing in assets/ is not evidence that the current game uses it.
 const {allImages,references,stylesheets,manifests,addImage:useAsset}=await discoverAssets(join(staging,"game"),entry,runtimeModules);
 const importSource=p=>import(pathToFileURL(join(src,p)).href);
 const [{TOWER_TYPES},{ENEMY_BASE},{SKIN_DATABASE},{ZOMBIE_SKIN_AVAILABILITY},{MAP_THEMES,getMapTheme},{getPlayerRankCatalog}]=await Promise.all([
  importSource("scr/data/towerTypes.js"),importSource("scr/data/waveConfig.js"),
  importSource("scr/render/towerSkins/index.js"),importSource("scr/render/zombieSkins/index.js"),
  importSource("scr/render/mapThemes.js"),importSource("scr/data/playerRanks.js")
 ]);
 for(const id of MAP_THEMES){
  const map=getMapTheme(id);
  for(const url of [map.cover,map.field,...Object.values(map.operations)])useAsset(relative(join(src,"assets"),fileURLToPath(url)),"scr/render/mapThemes.js");
 }
 const ranks=getPlayerRankCatalog({level:1,exp:0});
 for(const rank of ranks)useAsset(`art/ranks/${rank.insignia}.png`,"scr/data/playerRanks.js");
 // Execute the actual upstream image loaders to find computed artwork paths.
 // Older game commits without these features remain build-compatible.
 for(const [modulePath,invoke] of [
  ["scr/render/towerCondition.js",async()=>{
   const {towerConditionSheet}=await importSource("scr/render/towerCondition.js");
   await Promise.all(Object.entries(SKIN_DATABASE).flatMap(([type,skins])=>skins.map(s=>towerConditionSheet(type,s.id).ready)));
  }],
  ["scr/render/zombieDeaths.js",async()=>{
   const {zombieDeathSheet}=await importSource("scr/render/zombieDeaths.js");
   await Promise.all(Object.entries(ZOMBIE_SKIN_AVAILABILITY).flatMap(([skin,types])=>types.map(type=>zombieDeathSheet(type,skin).ready)));
  }],
 ])if(runtimeModules.has(modulePath)){
  for(const image of await traceRuntimeImages(src,invoke))useAsset(image,modulePath);
 }
 const iconCss=await readFile(join(src,"assets/icons.css"),"utf8");
 const icons=[...new Set([...iconCss.matchAll(/\.i-([a-z0-9-]+)/g)].map(m=>m[1]))].sort();
 const images=allImages.filter(p=>references.has(p));
 const archiveImages=allImages.filter(p=>!references.has(p));
 const assets=allImages.map(path=>({path,status:references.has(path)?"active":"unreferenced",referencedBy:[...(references.get(path)||[])].sort()}));
 const current={towers:Object.keys(TOWER_TYPES),zombies:Object.keys(ENEMY_BASE),towerSkins:Object.fromEntries(Object.entries(SKIN_DATABASE).map(([type,skins])=>[type,skins.map(s=>s.id)])),zombieSkins:ZOMBIE_SKIN_AVAILABILITY,maps:MAP_THEMES,ranks:ranks.length};
 if(current.towers.length===0||current.zombies.length===0||current.maps.length===0)throw Error("Current game registries are empty");
 const visuals=await visualStyles(src,stylesheets);
 await writeFile(join(staging,"game-visuals.css"),visuals.css);
 const adapter=await visualAdapter(src);
 await writeFile(join(staging,"game-adapter.js"),adapter.code);
 const generatedFiles=["game-visuals.css","game-adapter.js"];
 // Validate the preview's complete import graph, including browser-only entry modules.
 await moduleGraph(staging,["bootstrap.js",...previewFiles.filter(p=>p.endsWith(".js"))]);
 const integrity={};
 for(const p of await walkFiles(join(staging,"game")))integrity[p]=sha256(await readFile(join(staging,"game",p)));
 const integrityHash=sha256(JSON.stringify(integrity));
 const previewIntegrity={};
 for(const p of [...previewFiles,...generatedFiles].sort())previewIntegrity[p]=sha256(await readFile(join(staging,p)));
 const builderIntegrity={};
 for(const p of ["scripts/build.mjs","scripts/source-snapshot.mjs"])builderIntegrity[p]=sha256(await readFile(join(root,p)));
 const buildId=sha256(JSON.stringify({sha,integrityHash,previewIntegrity,builderIntegrity}));
 const snapshotPath=`snapshots/${buildId}/`;
 const manifest={schemaVersion:2,repository:"tanawutmalirum29-ux/ZombiesVsTowers",entrypoint:"scr/boot.js",sha,ref:sourceRef,sourceCommittedAt,builtAt:new Date().toISOString(),buildId,snapshotPath,integrityHash,integrity,previewIntegrity,builderIntegrity,stylesheets,visualStyles:{sources:visuals.sources,sha256:visuals.sha256},visualAdapter:{sources:adapter.sources,sha256:adapter.sha256},runtimeModules:[...runtimeModules.keys()].sort(),assetManifests:[...manifests.keys()].sort(),current,images,archiveImages,assets,icons};
 await writeFile(join(staging,"catalog.json"),JSON.stringify(manifest,null,2));
 // The document loads one versioned bundle. A tab open during a deployment can
 // never mix an old renderer with new images or CSS under the same URL.
 const snapshot=join(staging,snapshotPath);
 await mkdir(snapshot,{recursive:true});
 for(const p of ["game",...previewFiles.filter(p=>!p.endsWith(".html")&&p!=="_headers"),...generatedFiles,"catalog.json"])await cp(join(staging,p),join(snapshot,p),{recursive:true});
 const page=(await readFile(join(staging,"archive.html"),"utf8")).replace(/((?:src|href)=["'])\.\/([^"']+)(["'])/g,`$1./${snapshotPath}$2$3`);
 await writeFile(join(staging,"archive.html"),page);
 await cp(join(root,"guide"),join(staging,"guide"),{recursive:true});
 // Pages advanced mode uses the same handler as Workers Static Assets.
 await cp(join(root,"worker/index.mjs"),join(staging,"_worker.js"));
 await writeFile(join(staging,"_routes.json"),JSON.stringify({version:1,include:["/api/*","/upstream/*"],exclude:[]}));
 // Stage on the same filesystem and swap only after the complete contract passes.
 const next=join(root,".dist-next"),previous=join(root,".dist-previous");
 await rm(next,{recursive:true,force:true});await cp(staging,next,{recursive:true});
 await rm(previous,{recursive:true,force:true});
 let replaced=false;
 try{await rename(dest,previous);replaced=true;}catch(error){if(error.code!=="ENOENT")throw error;}
 try{await rename(next,dest);}catch(error){if(replaced)await rename(previous,dest);throw error;}
 await rm(previous,{recursive:true,force:true});
 console.log("Preview built from ZombiesVsTowers "+sha+" ("+images.length+" images, "+icons.length+" icons)");
}finally{await rm(temp,{recursive:true,force:true});}
