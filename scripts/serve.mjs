import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
const root=resolve("dist");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",".jpg":"image/jpeg",".gif":"image/gif"};
createServer(async(req,res)=>{
 try{
  const name=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  const path=resolve(root,"."+(name==="/" ? "/index.html":name));
  if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
  res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream","Cache-Control":"no-store"}).end(await readFile(path));
 }catch{if(!res.headersSent)res.writeHead(404);res.end("Not found");}
}).listen(Number(process.env.PORT||4173),"0.0.0.0",()=>console.log("Preview: http://localhost:"+(process.env.PORT||4173)));
