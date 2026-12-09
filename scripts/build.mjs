import { cp, mkdir, mkdtemp, rm, readdir, readFile, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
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
 if(git(["status","--porcelain","--untracked-files=normal"],src))throw Error("Game source must be a clean Git checkout");
 for(const p of ["scr/data/towerTypes.js","scr/data/waveConfig.js","scr/entities/Tower.js","scr/entities/Zombie.js","scr/entities/Bullet.js","scr/render/outpostSprites.js","assets/icons.css","assets/art/outpost-towers.webp","assets/art/outpost-zombies.webp"])await access(join(src,p));
 const staging=join(temp,"site");
 await mkdir(join(staging,"game"),{recursive:true});
 // Preserve the tracked directory marker; never publish it as an asset.
 await writeFile(join(staging,".gitkeep"),"");
 await writeFile(join(staging,".assetsignore"),".gitkeep\n");
 for(const p of ["scr","assets"])await cp(join(src,p),join(staging,"game",p),{recursive:true});
 for(const p of ["index.html","app.js","arena.js","styles.css","404.html","_headers"])await cp(join(root,p),join(staging,p));
 // Discover all artwork recursively, not just a hardcoded list of existing sprites.
 const images=(await walk(join(src,"assets"))).filter(x=>/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(x));
 const cssFiles=(await walk(join(src,"assets"))).filter(x=>x.endsWith(".css"));
 const css=(await Promise.all(cssFiles.map(p=>readFile(join(src,"assets",p),"utf8")))).join("\n");
 const icons=[...new Set([...css.matchAll(/\.i-([a-z0-9-]+)/g)].map(m=>m[1]))].sort();
 await writeFile(join(staging,"catalog.json"),JSON.stringify({sha,ref,builtAt:new Date().toISOString(),images,icons},null,2));
 // Only replace the last build after the entire snapshot has been collected.
 await rm(dest,{recursive:true,force:true});await cp(staging,dest,{recursive:true});
 console.log("Preview built from ZombiesVsTowers "+sha+" ("+images.length+" images, "+icons.length+" icons)");
}finally{await rm(temp,{recursive:true,force:true});}
