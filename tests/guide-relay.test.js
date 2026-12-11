import test from "node:test";
import assert from "node:assert/strict";
import { relay, sourcePath, resolveMain } from "../worker/index.mjs";

const sha = "a".repeat(40);
const url = (path) => new Request("https://guide.example" + path);

test("public relay serves only revision-pinned game files, with executable MIME and CORS", async () => {
  for (const path of [
    "/upstream/main/scr/main.js",
    "/upstream/" + sha + "/README.md",
    "/upstream/" + sha + "/assets/.secret.js",
    "/upstream/" + sha + "/scr/../README.js",
    "/upstream/" + sha + "/assets/a.exe",
  ])
    assert.equal(sourcePath(path), null);
  assert.equal(await relay(url("/guide/styles.css")), null);
  let target;
  const response = await relay(url("/upstream/" + sha + "/scr/main.js"), {
    fetcher: async (href) => {
      target = href;
      return new Response("export {}");
    },
  });
  assert.equal(
    target,
    "https://raw.githubusercontent.com/tanawutmalirum29-ux/ZombiesVsTowers/" +
      sha +
      "/scr/main.js",
  );
  assert.equal(await response.text(), "export {}");
  assert.match(response.headers.get("Content-Type"), /javascript/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(response.headers.get("Cache-Control"), /immutable/);
  const audio = await relay(
    url("/upstream/" + sha + "/assets/audio/sample.flac"),
    { fetcher: () => new Response("audio") },
  );
  assert.equal(audio.headers.get("Content-Type"), "audio/flac");
});

test("main ref expires independently of immutable game bytes and bypasses REST limits", async () => {
  const fetcher = async (href) =>
    href.includes("api.github")
      ? new Response(null, { status: 403 })
      : new Response("003f" + sha + " refs/heads/main\n0000");
  assert.deepEqual(await resolveMain(fetcher), { sha });
  const head = await relay(url("/api/game-version"), { fetcher });
  assert.deepEqual(await head.json(), { sha });
  assert.equal(head.headers.get("Cache-Control"), "public, max-age=60");
  const failure = await relay(url("/api/game-version"), {
    fetcher: () => new Response(null, { status: 503 }),
  });
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get("Cache-Control"), "no-store");
  const missing = await relay(url("/upstream/" + sha + "/assets/no.png"), {
    fetcher: () => new Response(null, { status: 404 }),
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("Cache-Control"), "no-store");
});
