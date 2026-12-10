import test from "node:test";
import {execFile} from "node:child_process";
import {promisify} from "node:util";

const run = promisify(execFile);
const arenaURL = new URL("../dist/arena.js", import.meta.url).href;
const manifestURL = new URL("../dist/game/assets/art/zombie-attacks/manifest.json", import.meta.url).href;
const enemiesURL = new URL("../dist/game/scr/data/waveConfig.js", import.meta.url).href;

// Atlas loaders intentionally cache both success and failure for a page's life.
// A fresh ESM graph per scenario prevents a prior decode from hiding a failure.
async function isolatedAssets(assertions) {
  const source = `
    import assert from "node:assert/strict";
    import {readFile} from "node:fs/promises";
    globalThis.localStorage = {getItem: () => null, setItem() { throw new Error("unexpected save"); }};
    const requests = [], fetches = [];
    const manifestURL = ${JSON.stringify(manifestURL)};
    const manifest = JSON.parse(await readFile(new URL(manifestURL), "utf8"));
    globalThis.fetch = async input => {
      fetches.push(String(input));
      assert.equal(String(input), manifestURL, "asset preloading may fetch only the bundled manifest");
      return new Response(await readFile(new URL(String(input))));
    };
    function images(decode = () => Promise.resolve()) {
      globalThis.Image = class {
        set src(value) { this.source = String(value); requests.push(this.source); }
        get src() { return this.source; }
        decode() { return decode(this.source); }
      };
    }
    async function until(predicate) {
      for (let i = 0; i < 200; i++) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 1));
      }
      assert.fail("asset loader did not reach the expected state");
    }
    const {prepareTowerPortrait, prepareZombiePortrait, prepareZombieAttack, prepareSceneAssets} = await import(${JSON.stringify(arenaURL)});
    const {ENEMY_BASE} = await import(${JSON.stringify(enemiesURL)});
    ${assertions}
  `;
  await run(process.execPath, ["--input-type=module", "--eval", source], {timeout: 15000, maxBuffer: 1024 * 1024});
}

test("tower portrait waits for only its selected atlas to decode", async () => {
  await isolatedAssets(`
    let decoded, ready = false;
    images(() => new Promise(resolve => { decoded = resolve; }));
    const portrait = prepareTowerPortrait("normal", "Songkran").then(result => { ready = true; return result; });
    await until(() => requests.length === 1);
    assert.equal(ready, false);
    assert.ok(requests[0].endsWith("songkran-towers.webp"));
    decoded();
    assert.deepEqual(await portrait, {type: "normal", skin: "Songkran"});
    assert.equal(requests.length, 1);
    assert.deepEqual(fetches, []);
  `);
});

test("all current zombie portraits use selected motion atlases instead of still artwork", async () => {
  await isolatedAssets(`
    images();
    for (const type of Object.keys(ENEMY_BASE)) {
      for (const skin of ["default", "Songkran"]) {
        assert.deepEqual(await prepareZombiePortrait(type, skin), {type, skin});
      }
    }
    assert.deepEqual(requests.map(url => url.split("/").at(-1)).sort(),
      ["outpost-zombie-motion.webp", "songkran-zombie-motion.webp"]);
    assert.deepEqual(fetches, [], "portrait motion does not need attack sheets");
  `);
});

test("relay portrait offline behavior follows the native game renderer for each upstream revision", async () => {
  await isolatedAssets(`
    images(() => Promise.reject(new Error("atlases offline")));
    assert.deepEqual(await prepareTowerPortrait("normal", "obsidian"), {type: "normal", skin: "obsidian"});
    assert.deepEqual(requests, [], "Obsidian intentionally has no image dependency");
    const {drawOutpostTower} = await import(${JSON.stringify(new URL("./game/scr/render/outpostSprites.js", arenaURL).href)});
    const ctx = new Proxy({canvas:{width:2,height:2}}, {
      get(target,key){ return key in target ? target[key] : () => {}; }
    });
    for (const type of ["pulse_relay", "barrier_relay"]) {
      for (const skin of ["default", "Songkran"]) {
        const result = await prepareTowerPortrait(type, skin).then(() => "ready", error => {
          assert.match(error.message, /โหลดภาพปัจจุบันไม่สำเร็จ/); return "missing-atlas";
        });
        const native = drawOutpostTower(ctx, {type,fireAnim:0}, skin);
        assert.equal(result, native ? "ready" : "missing-atlas",
          "the preview must preserve the native renderer's atlas dependency");
      }
    }
    assert.ok(requests.every(url => url.endsWith("-towers.webp")));
    assert.ok(requests.length <= 2, "shared atlas should be loaded at most once per skin");
    assert.deepEqual(fetches, []);
  `);
});

test("failed current motion rejects even when the legacy still atlas successfully decodes", async () => {
  await isolatedAssets(`
    images(url => url.includes("-zombie-motion.webp") ? Promise.reject(new Error("motion offline")) : Promise.resolve());
    for (const skin of ["default", "Songkran"]) {
      await assert.rejects(prepareZombiePortrait("ground_melee", skin), /ภาพเคลื่อนไหว/);
    }
    assert.deepEqual(requests.map(url => url.split("/").at(-1)).sort(), [
      "outpost-zombie-motion.webp", "outpost-zombies.webp",
      "songkran-zombie-motion.webp", "songkran-zombies.webp",
    ]);
  `);
});

test("missing ordinary tower and zombie artwork reports a failure instead of fallback success", async () => {
  await isolatedAssets(`
    images(() => Promise.reject(new Error("atlas offline")));
    await assert.rejects(prepareTowerPortrait("normal"), /สกินป้อม default/);
    await assert.rejects(prepareZombiePortrait("ground_melee"), /สกินซอมบี้ default/);
    assert.deepEqual(requests.map(url => url.split("/").at(-1)).sort(), [
      "outpost-towers.webp", "outpost-zombie-motion.webp", "outpost-zombies.webp",
    ]);
    assert.deepEqual(fetches, []);
  `);
});

test("healing scenes load the selected tower and map without unused zombie assets", async () => {
  await isolatedAssets(`
    images(url => url.includes("zombie") ? Promise.reject(new Error("unused zombie art offline")) : Promise.resolve());
    const scene = await prepareSceneAssets({mode: "heal", tower: "normal", skin: "Songkran", theme: "forest"});
    assert.equal(scene.mode, "heal");
    assert.deepEqual(requests.map(url => url.split("/").at(-1)).sort(),
      ["battlefield-forest.webp", "songkran-towers.webp"]);
    assert.deepEqual(fetches, []);
  `);
});

test("tower scenes wait for the selected motion, tower and map decodes together", async () => {
  await isolatedAssets(`
    const decodes = new Map();
    images(url => new Promise(resolve => decodes.set(url.split("/").at(-1), resolve)));
    let ready = false;
    const preparation = prepareSceneAssets({mode: "tower", skin: "Songkran", zSkin: "Songkran", theme: "Songkran"})
      .then(result => { ready = true; return result; });
    await until(() => decodes.size === 3);
    assert.deepEqual([...decodes.keys()].sort(), ["battlefield-songkran.webp", "songkran-towers.webp", "songkran-zombie-motion.webp"]);
    assert.equal(ready, false);
    decodes.get("songkran-towers.webp")();
    decodes.get("songkran-zombie-motion.webp")();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(ready, false, "the scene cannot start before its map is ready");
    decodes.get("battlefield-songkran.webp")();
    assert.equal((await preparation).theme, "Songkran");
    assert.deepEqual(fetches, [], "stationary target scenes do not preload unused attacks");
  `);
});

for (const mode of ["zombie", "destroy", "shield"]) {
  test(`${mode} scene waits for the selected native attack sheet and uses the selected skin`, async () => {
    await isolatedAssets(`
      const mode = ${JSON.stringify(mode)}, type = "air_gunship", skin = "Songkran";
      const selectedSheet = manifest.clips[type].skins[skin].sheet;
      let attackDecoded, ready = false;
      images(url => url.endsWith("/" + selectedSheet)
        ? new Promise(resolve => { attackDecoded = resolve; }) : Promise.resolve());
      const preparation = prepareSceneAssets({mode, tower: "sentinel", skin, enemy: type, zSkin: skin, theme: "Songkran"})
        .then(result => { ready = true; return result; });
      await until(() => typeof attackDecoded === "function");
      assert.equal(ready, false, "walking artwork alone cannot make an attack scene ready");
      const attacks = requests.filter(url => url.includes("/zombie-attacks/"));
      assert.equal(attacks.length, Object.keys(ENEMY_BASE).length);
      assert.ok(attacks.every(url => url.includes("/zombie-attacks/Songkran/")));
      assert.ok(requests.some(url => url.endsWith("songkran-zombie-motion.webp")));
      assert.ok(!requests.some(url => url.endsWith("songkran-zombies.webp")));
      attackDecoded();
      assert.equal((await preparation).mode, mode);
      assert.deepEqual(fetches, [manifestURL]);
      const clip = await prepareZombieAttack(type, skin);
      assert.equal(clip.type, type);
      assert.equal(clip.skin, skin);
      assert.equal(clip.sheet, selectedSheet);
    `);
  });
}

test("a missing selected attack sheet rejects instead of substituting walking or another skin", async () => {
  await isolatedAssets(`
    images(url => url.endsWith("/Songkran/air_gunship.png") ? Promise.reject(new Error("selected attack offline")) : Promise.resolve());
    await assert.rejects(prepareSceneAssets({mode: "zombie", tower: "sentinel", enemy: "air_gunship", zSkin: "Songkran"}),
      new RegExp("ท่าโจมตี air_gunship / Songkran"));
    assert.ok(requests.some(url => url.endsWith("songkran-zombie-motion.webp")), "motion loaded successfully");
    assert.ok(!requests.some(url => url.includes("/zombie-attacks/default/")), "the selected attack cannot fall back to another skin");
  `);
});

test("an invalid current attack manifest fails before an attack scene can autoplay", async () => {
  await isolatedAssets(`
    images();
    manifest.layout.frameCount = 1;
    globalThis.fetch = async () => new Response(JSON.stringify(manifest));
    await assert.rejects(prepareSceneAssets({mode: "zombie", enemy: "ground_melee"}), /Invalid zombie attack layout/);
    assert.ok(!requests.some(url => url.includes("/zombie-attacks/")));
  `);
});

test("a failed selected battlefield is reported even when unit art is ready", async () => {
  await isolatedAssets(`
    console.warn = () => {};
    images(url => url.endsWith("battlefield-lava.webp") ? Promise.reject(new Error("selected map offline")) : Promise.resolve());
    await assert.rejects(prepareSceneAssets({mode: "tower", theme: "lava"}), /แผนที่/);
    assert.ok(requests.some(url => url.endsWith("outpost-zombie-motion.webp")));
    assert.ok(requests.some(url => url.endsWith("outpost-towers.webp")));
  `);
});

test("invalid portrait selections reject before requesting a different unit or skin", async () => {
  await isolatedAssets(`
    images();
    await assert.rejects(prepareTowerPortrait("removed", "default"), /ไม่พบป้อม/);
    await assert.rejects(prepareTowerPortrait("healer", "obsidian"), /ไม่พบป้อม/);
    await assert.rejects(prepareZombiePortrait("removed", "default"), /ไม่พบซอมบี้/);
    await assert.rejects(prepareZombiePortrait("ground_melee", "obsidian"), /ไม่พบซอมบี้/);
    assert.deepEqual(requests, []);
    assert.deepEqual(fetches, []);
  `);
});
