import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { TOWER_TYPES } from "../dist/game/scr/data/towerTypes.js";
import { ENEMY_BASE } from "../dist/game/scr/data/waveConfig.js";
import { SKIN_DATABASE } from "../dist/game/scr/render/towerSkins/index.js";
import { ZOMBIE_SKIN_AVAILABILITY } from "../dist/game/scr/render/zombieSkins/index.js";
import { MAP_THEMES, getMapTheme } from "../dist/game/scr/render/mapThemes.js";
import { getPlayerRankCatalog } from "../dist/game/scr/data/playerRanks.js";
import { loadTowerSprites, loadZombieSprites } from "../dist/game/scr/render/outpostSprites.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const game = join(dist, "game");
const assetRoot = join(game, "assets");
const manifest = JSON.parse(await readFile(join(dist, "catalog.json"), "utf8"));
const sorted = values => [...values].sort();
const imagePath = url => relative(assetRoot, fileURLToPath(url));

async function filesBelow(path, prefix = "") {
  const files = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await filesBelow(join(path, entry.name), name + "/"));
    else if (entry.isFile()) files.push(name);
  }
  return files;
}

test("manifest identifies one game snapshot and matches its active registries", async () => {
  assert.equal(manifest.schemaVersion, 2);
  assert.equal(manifest.repository, "tanawutmalirum29-ux/ZombiesVsTowers");
  assert.equal(manifest.entrypoint, "scr/boot.js");
  assert.match(manifest.sha, /^[a-f0-9]{40}$/);
  assert.ok(Number.isFinite(Date.parse(manifest.builtAt)));
  await access(join(game, manifest.entrypoint));
  assert.deepEqual(sorted(manifest.current.towers), sorted(Object.keys(TOWER_TYPES)));
  assert.deepEqual(sorted(manifest.current.zombies), sorted(Object.keys(ENEMY_BASE)));
  assert.deepEqual(sorted(manifest.current.maps), sorted(MAP_THEMES));
  assert.deepEqual(manifest.current.towerSkins, Object.fromEntries(
    Object.entries(SKIN_DATABASE).map(([type, skins]) => [type, skins.map(skin => skin.id)])
  ));
  assert.deepEqual(manifest.current.zombieSkins, ZOMBIE_SKIN_AVAILABILITY);
  assert.equal(manifest.current.ranks, getPlayerRankCatalog({ level: 1, exp: 0 }).length);
  assert.ok(manifest.current.towerSkins.normal.includes("obsidian"), "Obsidian is a current skin");
});

test("every bundled image belongs to exactly one evidenced or unreferenced collection", async () => {
  const images = (await filesBelow(assetRoot)).filter(path => /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(path));
  const listed = [...manifest.images, ...manifest.archiveImages];
  assert.equal(new Set(listed).size, listed.length, "collections are disjoint and have no duplicates");
  assert.deepEqual(sorted(listed), sorted(images), "discovered images are neither lost nor invented");
  assert.deepEqual(sorted(manifest.assets.map(asset => asset.path)), sorted(images));
  for (const asset of manifest.assets) {
    assert.ok(!asset.path.startsWith("/") && !asset.path.split("/").includes(".."));
    const active = manifest.images.includes(asset.path);
    assert.equal(asset.status, active ? "active" : "unreferenced", asset.path);
    assert.equal(asset.referencedBy.length > 0, active, asset.path + " needs evidence to be current");
    for (const source of asset.referencedBy) {
      // The original entry page is inspected at build time but intentionally not
      // shipped as an executable second game inside the preview.
      if (source !== "index.html") await access(join(game, source));
    }
  }
  const oldResources = manifest.assets.find(asset => asset.path === "art/resources.png");
  if (oldResources) {
    const runtimeFiles = [
      ...(await filesBelow(join(game, "scr"))).map(path => join(game, "scr", path)),
      ...(await filesBelow(assetRoot)).filter(path => path.endsWith(".css")).map(path => join(assetRoot, path)),
    ];
    const sources = await Promise.all(runtimeFiles.map(path => readFile(path, "utf8")));
    if (!sources.some(source => source.includes("resources.png")) && !oldResources.referencedBy.includes("index.html")) {
      assert.equal(oldResources.status, "unreferenced");
      assert.ok(manifest.archiveImages.includes(oldResources.path));
      assert.ok(!manifest.images.includes(oldResources.path));
    }
  }
});

test("current map artwork, rank insignia, CSS images and actual sprite requests are current assets", async () => {
  const requireCurrent = path => assert.ok(manifest.images.includes(path), path + " is used by the current game");
  for (const key of MAP_THEMES) {
    const map = getMapTheme(key);
    for (const url of [map.cover, map.field, ...Object.values(map.operations)]) requireCurrent(imagePath(url));
  }
  for (const rank of getPlayerRankCatalog({ level: 1, exp: 0 })) requireCurrent(`art/ranks/${rank.insignia}.png`);
  // Check CSS image references independently of the build script's selector scan.
  for (const name of ["icons.css", "player.css"]) {
    const css = await readFile(join(assetRoot, name), "utf8");
    for (const match of css.matchAll(/url\(([^)]+)\)/g)) {
      const path = match[1].trim().replace(/^["']|["']$/g, "").split(/[?#]/)[0];
      if (/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(path)) requireCurrent(join(dirname(name), path));
    }
  }
  const requests = [];
  const OriginalImage = globalThis.Image;
  globalThis.Image = class {
    set src(value) { this.url = value; requests.push(value); }
    async decode() { await access(fileURLToPath(this.url)); }
  };
  try {
    const towerSkins = new Set(Object.values(SKIN_DATABASE).flatMap(skins => skins.map(skin => skin.id)));
    await Promise.all([
      ...[...towerSkins].map(skin => loadTowerSprites(skin)),
      ...Object.keys(ZOMBIE_SKIN_AVAILABILITY).map(skin => loadZombieSprites(skin)),
    ]);
    assert.ok(requests.length > 0);
    for (const url of requests) requireCurrent(imagePath(url));
  } finally {
    if (OriginalImage === undefined) delete globalThis.Image;
    else globalThis.Image = OriginalImage;
  }
});

test("catalog icon names are real selectors in the current icon stylesheet", async () => {
  const css = (await readFile(join(assetRoot, "icons.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(match => match[1]);
  const names = new Set(selectors.flatMap(selector => [...selector.matchAll(/\.i-([a-z0-9-]+)/g)].map(match => match[1])));
  assert.deepEqual(sorted(manifest.icons), sorted(names));
  for (const name of manifest.icons) assert.match(name, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
  for (const required of ["coin", "gem", "challenge-coin", "challenge-gem", "ground", "air", "bolt", "star"]) {
    assert.ok(names.has(required), required + " is used by the preview");
  }
});

test("all bundled game bytes and snapshot resources match the recorded source proof", async () => {
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.match(manifest.buildId, /^[a-f0-9]{64}$/);
  assert.equal(manifest.snapshotPath, `snapshots/${manifest.buildId}/`);
  const files = await filesBelow(game);
  assert.deepEqual(sorted(Object.keys(manifest.integrity)), sorted(files));
  for (const path of files) {
    const bytes = await readFile(join(game, path));
    assert.equal(hash(bytes), manifest.integrity[path], path + " still matches recorded original bytes");
    assert.deepEqual(await readFile(join(dist, manifest.snapshotPath, "game", path)), bytes, path + " has the same bytes in the versioned bundle");
    if (process.env.GAME_SOURCE_DIR) assert.deepEqual(await readFile(join(process.env.GAME_SOURCE_DIR, path)), bytes, path + " was copied without edits");
  }
  assert.equal(hash(JSON.stringify(manifest.integrity)), manifest.integrityHash);
  const page = await readFile(join(dist, "archive.html"), "utf8");
  for (const match of page.matchAll(/(?:href|src)=["']\.\/([^"']+)["']/g)) {
    assert.ok(match[1].startsWith(manifest.snapshotPath), match[1] + " is locked to this deployment");
    await access(join(dist, match[1]));
  }
  const versionedCatalog = JSON.parse(await readFile(join(dist, manifest.snapshotPath, "catalog.json"), "utf8"));
  assert.equal(versionedCatalog.sha, manifest.sha);
  assert.equal(versionedCatalog.buildId, manifest.buildId);
  assert.equal(hash(await readFile(join(dist, manifest.snapshotPath, "game-visuals.css"))), manifest.visualStyles.sha256);
});

test("all live attack frames remain in the current collection with manifest evidence", async () => {
  const path = "assets/art/zombie-attacks/manifest.json";
  assert.ok(manifest.assetManifests.includes(path));
  const attack = JSON.parse(await readFile(join(game, path), "utf8"));
  for (const type of manifest.current.zombies) {
    const clip = attack.clips[type];
    assert.ok(clip, type + " has current attack art");
    for (const [skin, variant] of Object.entries(clip.skins)) {
      const sheet = join("art/zombie-attacks", variant.sheet);
      const asset = manifest.assets.find(item => item.path === sheet);
      assert.equal(asset?.status, "active", type + "/" + skin);
      assert.ok(asset.referencedBy.includes(path));
      assert.ok(!manifest.archiveImages.includes(sheet));
    }
  }
});

test("runtime-computed current tower and zombie art stays in the active catalog", async () => {
  const { traceRuntimeImages } = await import("../scripts/source-snapshot.mjs");
  const contracts = [
    ["scr/render/towerCondition.js", async () => {
      const { towerConditionSheet } = await import("../dist/game/scr/render/towerCondition.js");
      await Promise.all(Object.entries(SKIN_DATABASE).flatMap(([type, skins]) =>
        skins.map(skin => towerConditionSheet(type, skin.id).ready)));
    }],
    ["scr/render/zombieDeaths.js", async () => {
      const { zombieDeathSheet } = await import("../dist/game/scr/render/zombieDeaths.js");
      const { ZOMBIE_SKIN_AVAILABILITY } = await import("../dist/game/scr/render/zombieSkins/index.js");
      await Promise.all(Object.entries(ZOMBIE_SKIN_AVAILABILITY).flatMap(([skin, types]) =>
        types.map(type => zombieDeathSheet(type, skin).ready)));
    }],
  ];
  for (const [source, invoke] of contracts) {
    if (!manifest.runtimeModules.includes(source)) continue;
    const requested = await traceRuntimeImages(game, invoke);
    assert.ok(requested.length, source + " must identify live images");
    for (const path of requested) {
      const entry = manifest.assets.find(asset => asset.path === path);
      assert.equal(entry?.status, "active", path + " was wrongly archived");
      assert.ok(entry.referencedBy.includes(source), path + " lacks its real loader source");
      assert.ok(!manifest.archiveImages.includes(path), path + " must not appear in the old-art gallery");
    }
  }
});
