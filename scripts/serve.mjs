import * as http from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve, extname, sep } from "node:path";
import { Readable } from "node:stream";
import { mime, relay, sourcePath } from "../worker/index.mjs";

const root = resolve("dist");
const fixture = process.env.GUIDE_GAME_DIR;
const sha =
  fixture &&
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: fixture,
    encoding: "utf8",
  }).trim();
if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY)
  http.setGlobalProxyFromEnv?.();
http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const pathname = decodeURIComponent(url.pathname);
      let response;
      if (fixture && pathname === "/api/game-version") {
        response = Response.json({ sha });
      } else if (fixture && pathname.startsWith("/upstream/")) {
        const source = sourcePath(pathname);
        if (!source || source.sha !== sha)
          throw Error("Unknown revision or path");
        response = new Response(await readFile(resolve(fixture, source.file)), {
          headers: {
            "Content-Type": source.type,
            "Access-Control-Allow-Origin": "*",
          },
        });
      } else {
        response = await relay(new Request(url, { method: req.method }));
      }
      if (!response) {
        const path = resolve(
          root,
          "." + (pathname === "/" ? "/index.html" : pathname),
        );
        if (!path.startsWith(root + sep)) throw Error("Unknown path");
        response = new Response(await readFile(path), {
          headers: {
            "Content-Type":
              mime[extname(path).slice(1)] || "application/octet-stream",
            "Cache-Control": "no-cache",
          },
        });
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body && req.method !== "HEAD")
        Readable.fromWeb(response.body).pipe(res);
      else res.end();
    } catch {
      res.writeHead(404).end("Not found");
    }
  })
  .listen(Number(process.env.PORT || 4173), "0.0.0.0", function () {
    console.log("Preview: http://localhost:" + this.address().port);
  });
