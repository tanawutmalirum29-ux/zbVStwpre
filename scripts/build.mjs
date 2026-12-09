import { cp, mkdir, mkdtemp, rm, readdir, readFile, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const dest=join(root,"dist");
const upstream="https://github.com/tanawutmalirum29-ux/ZombiesVsTowers.git";
const ref=process.env.GAME_REF || "main";
const temp=await mkdtemp(join(tmpdir(),"zvt-preview-"));
const src=process.env.GAME_SOURCE_DIR ? resolve(process.env.GAME_SOURCE_DIR) : join(temp,"game");
const git=(args,cwd)=>execFileSync("git",args,{cwd,encoding:"utf8",maxBuffer:8*1024*1024}).trim();
async function walk(dir,prefix=""){
 const out=[];
 for(const e of await readdir(dir,{withFileTypes:true})){
  const name=prefix+e.name;
  if(e.isDirectory()) out.push(...await walk(join(dir,e.name),name+"/"));
  else if(e.isFile()) out.push(name);
 }
 return out.sort();
}
try{
 if(!process.env.GAME_SOURCE_DIR){
  if(!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(ref)||ref.includes(".."))throw Error("Invalid GAME_REF");
  await mkdir(src);git(["init","-q"],src);
  git(["fetch","--depth=1",upstream,ref],src);
  git(["checkout","--detach","FETCH_HEAD"],src);
 }
 const sha=git(["rev-parse","HEAD"],src);
 const sourceRef=process.env.GAME_SOURCE_DIR ? sha : ref;
 if(git(["status","--porcelain","--untracked-files=normal"],src))throw Error("Game source must be a clean Git checkout");
 if(process.env.GAME_SOURCE_DIR){
  const origin=git(["remote","get-url","origin"],src).replace(/\.git$/,"").replace(/\/$/,"");
  if(!["https://github.com/tanawutmalirum29-ux/ZombiesVsTowers","git@github.com:tanawutmalirum29-ux/ZombiesVsTowers"].includes(origin))throw Error("GAME_SOURCE_DIR must be a checkout of tanawutmalirum29-ux/ZombiesVsTowers");
 }
 for(const p of ["scr/data/towerTypes.js","scr/data/waveConfig.js","scr/entities/Tower.js","scr/entities/Zombie.js","scr/entities/Bullet.js","scr/render/outpostSprites.js","assets/icons.css","assets/art/outpost-towers.webp","assets/art/outpost-zombies.webp"])await access(join(src,p));
 const staging=join(temp,"site");
 await mkdir(join(staging,"game"),{recursive:true});
 // Preserve the tracked directory marker; never publish it as an asset.
 await writeFile(join(staging,".gitkeep"),"");
 await writeFile(join(staging,".assetsignore"),".gitkeep\n");
 for(const p of ["scr","assets"])await cp(join(src,p),join(staging,"game",p),{recursive:true});
 for(const p of ["index.html","bootstrap.js","app.js","arena.js","legacy.js","styles.css","404.html","_headers"])await cp(join(root,p),join(staging,p));
 // Discover files, but classify the catalog by the actual entry point and registries.
 // An image merely existing in assets/ is not evidence that the current game uses it.
 const allImages=(await walk(join(src,"assets"))).filter(x=>/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(x));
 const references=new Map();
 function useAsset(path,source){
  const clean=path.split(/[?#]/)[0];
  if(!allImages.includes(clean))throw Error(`Current game asset is missing: ${clean} (${source})`);
  if(!references.has(clean))references.set(clean,new Set());
  references.get(clean).add(source);
 }
 const importSource=p=>import(pathToFileURL(join(src,p)).href);
 const [{TOWER_TYPES},{ENEMY_BASE},{SKIN_DATABASE},{ZOMBIE_SKIN_AVAILABILITY},{MAP_THEMES,getMapTheme},{getPlayerRankCatalog}]=await Promise.all([
  importSource("scr/data/towerTypes.js"),importSource("scr/data/waveConfig.js"),
  importSource("scr/render/towerSkins/index.js"),importSource("scr/render/zombieSkins/index.js"),
  importSource("scr/render/mapThemes.js"),importSource("scr/data/playerRanks.js")
 ]);
 const entry=await readFile(join(src,"index.html"),"utf8");
 if(!/src=["'](?:\.\/)?scr\/boot\.js["']/.test(entry))throw Error("The game entry point changed; update the preview adapter before publishing");
 const cssPaths=[...entry.matchAll(/href=["'](?:\.\/)?(assets\/[^"']+\.css)["']/g)].map(m=>m[1]);
 for(const p of cssPaths){
  const css=await readFile(join(src,p),"utf8");
  for(const match of css.matchAll(/url\(\s*["']?([^\s)'"?#]+\.(?:png|jpe?g|webp|gif|svg|avif))["']?\s*\)/gi)){
   useAsset(relative(join(src,"assets"),resolve(src,dirname(p),match[1])),p);
  }
 }
 for(const m of entry.matchAll(/(?:href|src)=["'](?:\.\/)?assets\/([^"']+\.(?:png|jpe?g|webp|gif|svg|avif))["']/g))useAsset(m[1],"index.html");
 const atlasSource=await readFile(join(src,"scr/render/outpostSprites.js"),"utf8");
 for(const m of atlasSource.matchAll(/file:\s*["']([^"']+\.(?:webp|png))["']/g))useAsset("art/"+m[1],"scr/render/outpostSprites.js");
 for(const id of MAP_THEMES){
  const map=getMapTheme(id);
  for(const url of [map.cover,map.field,...Object.values(map.operations)])useAsset(relative(join(src,"assets"),fileURLToPath(url)),"scr/render/mapThemes.js");
 }
 const ranks=getPlayerRankCatalog({level:1,exp:0});
 for(const rank of ranks)useAsset(`art/ranks/${rank.insignia}.png`,"scr/data/playerRanks.js");
 const iconCss=await readFile(join(src,"assets/icons.css"),"utf8");
 const icons=[...new Set([...iconCss.matchAll(/\.i-([a-z0-9-]+)/g)].map(m=>m[1]))].sort();
 const images=allImages.filter(p=>references.has(p));
 const archiveImages=allImages.filter(p=>!references.has(p));
 const assets=allImages.map(path=>({path,status:references.has(path)?"active":"unreferenced",referencedBy:[...(references.get(path)||[])].sort()}));
 const current={towers:Object.keys(TOWER_TYPES),zombies:Object.keys(ENEMY_BASE),towerSkins:Object.fromEntries(Object.entries(SKIN_DATABASE).map(([type,skins])=>[type,skins.map(s=>s.id)])),zombieSkins:ZOMBIE_SKIN_AVAILABILITY,maps:MAP_THEMES,ranks:ranks.length};
 if(current.towers.length===0||current.zombies.length===0||current.maps.length===0)throw Error("Current game registries are empty");
 await writeFile(join(staging,"catalog.json"),JSON.stringify({schemaVersion:2,repository:"tanawutmalirum29-ux/ZombiesVsTowers",entrypoint:"scr/boot.js",sha,ref:sourceRef,builtAt:new Date().toISOString(),current,images,archiveImages,assets,icons},null,2));
 // Only replace the last build after the entire snapshot has been collected.
 await rm(dest,{recursive:true,force:true});await cp(staging,dest,{recursive:true});
 console.log("Preview built from ZombiesVsTowers "+sha+" ("+images.length+" images, "+icons.length+" icons)");
}finally{await rm(temp,{recursive:true,force:true});}
