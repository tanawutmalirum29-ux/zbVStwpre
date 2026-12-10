import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { moduleGraph, discoverAssets, traceRuntimeImages, visualStyles, visualAdapter, cssBlocks } from "../scripts/source-snapshot.mjs";

async function fixture(t, files) {
  const root = await mkdtemp(join(tmpdir(), "preview-contract-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [path, contents] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), contents);
  }
  return root;
}

test("removed or moved upstream runtime dependencies fail with the importing file named", async t => {
  const root = await fixture(t, {
    "bootstrap.js": 'import("./app.js");',
    "app.js": 'import { rollDiamondDrop } from "./game/scr/systems/dropSystem.js";',
  });
  await assert.rejects(moduleGraph(root, ["bootstrap.js"]), /app\.js imports missing game\/scr\/systems\/dropSystem\.js/);
});

test("the graph follows shared modules outside scr and rejects paths outside the snapshot", async t => {
  const root = await fixture(t, {
    "scr/boot.js": 'import("./main.js");',
    "scr/main.js": 'export { colors } from "../shared/palette.js";',
    "shared/palette.js": 'export const colors = ["#c04b6a"];',
  });
  const graph = await moduleGraph(root, ["scr/boot.js"]);
  assert.ok(graph.has("shared/palette.js"));
  await writeFile(join(root, "shared/palette.js"), 'import "../../secret.js";');
  await assert.rejects(moduleGraph(root, ["scr/boot.js"]), /escapes snapshot/);
  await writeFile(join(root, "shared/palette.js"), 'import(selectedModule);');
  await assert.rejects(moduleGraph(root, ["scr/boot.js"]), /Computed module imports/);
});

test("new attack sheets referenced through a live JSON manifest are current, disconnected art stays archived", async t => {
  const root = await fixture(t, {
    "scr/boot.js": 'import "./render/attacks.js";',
    "scr/render/attacks.js": 'const assetRoot = new URL("../../assets/attacks/", import.meta.url);\nfetch(new URL("manifest.json", assetRoot));',
    "scr/retired.js": 'const file="old.png";',
    "assets/attacks/manifest.json": JSON.stringify({ clips: { new_type: { skins: { default: { sheet: "default/new.png" }, event: { sheet: "festival/new.png" } } } } }),
    "assets/attacks/default/new.png": "new pixels",
    "assets/attacks/festival/new.png": "festival pixels",
    "assets/old.png": "old pixels",
  });
  const result = await discoverAssets(root, '<script src="scr/boot.js"></script>', await moduleGraph(root, ["scr/boot.js"]));
  assert.deepEqual([...result.references.keys()].sort(), ["attacks/default/new.png", "attacks/festival/new.png"]);
  assert.ok(result.references.get("attacks/default/new.png").has("assets/attacks/manifest.json"));
  assert.ok(!result.references.has("old.png"));
  await rm(join(root, "assets/attacks/festival/new.png"));
  await assert.rejects(discoverAssets(root, "", await moduleGraph(root, ["scr/boot.js"])), /Current game asset is missing: attacks\/festival\/new\.png/);
});

test("generated visuals follow upstream palette, sprite URLs and conditional overrides without copying shell layout", async t => {
  const root = await fixture(t, {
    "assets/theme.css": ':root { --coin-color: #ffd064; --gem-color: #67deff; --font-mono: monospace; --layout-width: 999px; } body { width: var(--layout-width); }',
    "assets/player.css": '.rank-stars { background: url("ranks/stars.png"); color: #123456; } @media (prefers-reduced-motion: no-preference) { .rank-stars::after { animation: shimmer 4s infinite; } } @keyframes shimmer { from { opacity: 0; } to { opacity: 1; } }',
    "assets/command.css": ':root { --coin-color: #ebac23; --font-mono: "Kanit", monospace; } @media (forced-colors: active) { :root { --coin-color: CanvasText; } } .field-pickup { font-family: var(--font-mono); color: #2f5678; }',
  });
  const first = await visualStyles(root, ["assets/theme.css", "assets/player.css", "assets/command.css"]);
  assert.ok(first.css.indexOf("#ffd064") < first.css.indexOf("#ebac23"), "original cascade order is preserved");
  assert.match(first.css, /@media \(forced-colors: active\)\{\n:root\{\n  --coin-color: CanvasText;/);
  assert.match(first.css, /url\("\.\/game\/assets\/ranks\/stars\.png"\)/);
  assert.match(first.css, /@keyframes shimmer/);
  assert.ok(!first.css.includes("--layout-width") && !first.css.includes("body {"));
  assert.match(first.css, /\.portrait,#fieldLoot\{\n  --font-mono:/);
  await writeFile(join(root, "assets/player.css"), (await readFile(join(root, "assets/player.css"), "utf8")).replace("#123456", "#654321"));
  const changed = await visualStyles(root, ["assets/theme.css", "assets/player.css", "assets/command.css"]);
  assert.notEqual(changed.sha256, first.sha256, "a source color change changes generated output and fingerprint");
  assert.match(changed.css, /#654321/);
});

test("CSS boundaries ignore braces in comments and strings", () => {
  const blocks = cssBlocks('/* { old } */ .rank-stars /* annotation */ { content: "}"; color: #123456; } .field-pickup { color: red; }');
  assert.deepEqual(blocks.map(block => block.selector), [".rank-stars", ".field-pickup"]);
});

test("death-effect colors follow the authoritative source and reject a changed expression", async t => {
  const path = "scr/systems/zombieRuntime.js";
  const call = 'spawnDeathBurst(z.x, z.y, z.defeatColor ?? (z.isBoss ? "#ffb000" : "#d84a4a"), !!z.isBoss);';
  const root = await fixture(t, { [path]: call });
  const first = await visualAdapter(root);
  const load = async code => (await import("data:text/javascript," + encodeURIComponent(code))).DEATH_COLORS;
  assert.deepEqual(await load(first.code), { boss: "#ffb000", normal: "#d84a4a" });
  await writeFile(join(root, path), call.replace("#ffb000", "#3478ab").replace("#d84a4a", "#bc28de"));
  const changed = await visualAdapter(root);
  assert.deepEqual(await load(changed.code), { boss: "#3478ab", normal: "#bc28de" });
  assert.notEqual(changed.sha256, first.sha256);
  await writeFile(join(root, path), call.replace("z.isBoss ?", "z.enraged ?"));
  await assert.rejects(visualAdapter(root), /death-color contract changed/);
});

test("a local source override cannot silently build a different explicitly requested commit", async t => {
  const root = await fixture(t, { "source.txt": "test source\n" });
  const git = args => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git(["init", "-q"]); git(["add", "source.txt"]);
  git(["-c", "user.name=Preview contract", "-c", "user.email=contract@example.invalid", "commit", "-qm", "Source fixture"]);
  for (const ref of ["a".repeat(40), "main"]) {
    const run = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/build.mjs", import.meta.url))], {
      env: { ...process.env, GAME_SOURCE_DIR: root, GAME_REF: ref }, encoding: "utf8",
    });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /GAME_SOURCE_DIR with GAME_REF requires the exact full commit SHA/);
  }
});

test("computed image URLs are sourced from game requests and the temporary Image shim is restored", async t => {
  const root = await fixture(t, {
    "assets/art/tower-condition/default/new_gun.webp": "tower atlas",
    "assets/art/zombie-deaths-48f/Songkran/new_enemy.webp": "death atlas",
  });
  const before = globalThis.Image;
  const found = await traceRuntimeImages(root, async () => {
    for (const name of ["art/tower-condition/default/new_gun.webp", "art/zombie-deaths-48f/Songkran/new_enemy.webp"]) {
      const image = new Image();
      image.src = pathToFileURL(join(root, "assets", name)).href;
      await assert.rejects(image.decode(), /tracing does not decode/i);
    }
  });
  assert.deepEqual(found, ["art/tower-condition/default/new_gun.webp", "art/zombie-deaths-48f/Songkran/new_enemy.webp"]);
  assert.equal(globalThis.Image, before);
  await assert.rejects(traceRuntimeImages(root, async () => {
    const image = new Image();
    image.src = pathToFileURL(join(root, "..", "outside.webp")).href;
  }), /unsupported image path/);
  assert.equal(globalThis.Image, before);
});
