const VIEW_KEY="zvt-preview-view";
const REVISION=/^[a-f0-9]{40}$/;
const BUILD=/^[a-f0-9]{64}$/;

// Unknown must never be presented as current, including rate limits / offline.
export function freshnessState(loaded,latest){
 if(!REVISION.test(loaded?.sha)||!REVISION.test(latest?.sha))return "unknown";
 return loaded.sha===latest.sha?"current":"stale";
}

export function readRestoredView(storage=globalThis.sessionStorage){
 try{
  const saved=JSON.parse(storage.getItem(VIEW_KEY)||"null");
  if(!saved||Date.now()-saved.savedAt>=30*60*1000)return null;
  // Consume the view once while retaining the short-lived reload-loop guard.
  const view=saved.view;storage.setItem(VIEW_KEY,JSON.stringify({...saved,view:null}));
  return view;
 }catch{return null;}
}

async function json(fetcher,url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetcher(url,{cache:"no-store",signal:controller.signal});
  if(!response.ok)throw Error("HTTP "+response.status);
  return await response.json();
 }finally{clearTimeout(timer);}
}

export function watchForUpdates(manifest,{node,capture=()=>({}),fetcher=globalThis.fetch,reload=url=>location.replace(url)}={}){
 if(!node)return ()=>{};
 let stopped=false,busy=false,latest=null,lastSourceCheck=0,sourceFailed=false,reloading=false;
 const liveURL=new URL("./catalog.json",document.baseURI);
 const sourceURL="https://api.github.com/repos/"+manifest.repository+"/commits/main";
 const show=(state,label,detail="")=>{
  if(stopped||reloading&&state!=="updating")return;
  node.dataset.state=state;node.textContent=label;node.title=detail;
 };
 async function check(){
  if(stopped||busy||document.hidden||reloading)return;
  busy=true;
  try{
   // Root catalog is the publication pointer; all loaded code/art remains inside
   // one immutable snapshot until a complete newer publication is available.
   const live=await json(fetcher,liveURL);
   if(live.repository!==manifest.repository||!REVISION.test(live.sha)||!BUILD.test(live.buildId))throw Error("invalid publication manifest");
   if(live.buildId!==manifest.buildId){
    const url=new URL(location.href);
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem(VIEW_KEY)||"null");}catch{}
    if(url.searchParams.get("preview-build")===live.buildId.slice(0,16)||saved?.target===live.buildId&&Date.now()-saved.savedAt<120000){
     show("unknown","กรุณารีเฟรชรุ่นใหม่","เว็บมีรุ่นใหม่ แต่เบราว์เซอร์ยังเปิดรุ่นเดิมอยู่");return;
    }
    const snapshot=await json(fetcher,new URL("./snapshots/"+live.buildId+"/catalog.json",document.baseURI));
    if(snapshot.buildId!==live.buildId||snapshot.sha!==live.sha)throw Error("incomplete publication");
    try{sessionStorage.setItem(VIEW_KEY,JSON.stringify({target:live.buildId,savedAt:Date.now(),view:capture()}));}catch{}
    show("updating","กำลังเปิดรุ่นใหม่…");reloading=true;
    url.searchParams.set("preview-build",live.buildId.slice(0,16));
    reload(url.href);return;
   }
   if(!lastSourceCheck||Date.now()-lastSourceCheck>=5*60*1000){
    lastSourceCheck=Date.now();
    try{
     const head=await json(fetcher,sourceURL);
     if(!REVISION.test(head.sha))throw Error("invalid source revision");
     latest=head;sourceFailed=false;
    }catch{sourceFailed=true;}
   }
   const status=sourceFailed?"unknown":freshnessState(manifest,latest);
   if(status==="current")show(status,"ตรงกับเกมหลัก","ตรวจล่าสุด "+new Date(lastSourceCheck).toLocaleString("th-TH",{timeZone:"Asia/Bangkok"})+" · "+manifest.sha);
   else if(status==="stale")show(status,"รออัปเดตตามเกมหลัก","เกมหลัก "+latest.sha.slice(0,12)+" · ตรวจและทดสอบอัตโนมัติทุก 15 นาที (คิวอาจล่าช้า)");
   else show(status,"ตรวจรุ่นล่าสุดไม่ได้","ตรวจ GitHub ไม่สำเร็จ จึงยังยืนยันว่าเป็นรุ่นล่าสุดไม่ได้");
  }catch{show("unknown","ตรวจรุ่นล่าสุดไม่ได้","ตรวจเว็บที่เผยแพร่ไม่สำเร็จ กำลังใช้ชุดภาพและข้อมูลรุ่นเดิม");}
  finally{busy=false;}
 }
 const visible=()=>{if(!document.hidden)void check();};
 document.addEventListener("visibilitychange",visible);
 const timer=setInterval(()=>void check(),60000);
 void check();
 return ()=>{stopped=true;clearInterval(timer);document.removeEventListener("visibilitychange",visible);};
}
