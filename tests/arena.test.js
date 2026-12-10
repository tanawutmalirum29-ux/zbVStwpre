import test, {after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

// Native combat imports achievement state. Supply only its read boundary before
// importing the game, and fail if any preview simulation tries to save a reward.
const previousStorage = globalThis.localStorage;
const previousFetch = globalThis.fetch;
const storageWrites = [], networkCalls = [];
globalThis.localStorage = {
  getItem: () => null,
  setItem(...args) { storageWrites.push(args); throw new Error("Preview attempted to save game data"); },
  removeItem(...args) { storageWrites.push(args); throw new Error("Preview attempted to remove game data"); },
};

const {Arena, defaultEnemy, compatibleEnemy, normalizeSceneOptions} = await import("../dist/arena.js");
const {state} = await import("../dist/game/scr/core/state.js");
const {playerData} = await import("../dist/game/scr/systems/playerData.js");
const {TOWER_TYPES} = await import("../dist/game/scr/data/towerTypes.js");
const {towerShotPaint} = await import("../dist/game/scr/data/towerWeapons.js");
const {ENEMY_BASE} = await import("../dist/game/scr/data/waveConfig.js");
const {TOWER_DRAW_REGISTRY, SKIN_DATABASE} = await import("../dist/game/scr/render/towerSkins/index.js");
const {DEFAULT_RENDERERS, zombieSkinsFor} = await import("../dist/game/scr/render/zombieSkins/index.js");
const {getPlayerRankCatalog} = await import("../dist/game/scr/data/playerRanks.js");
const {loadZombieAttackManifest, getZombieAttackClip} = await import("../dist/game/scr/render/zombieAttacks.js");
const {hitTower} = await import("../dist/game/scr/entities/Tower.js");
const {queueHealerPulse, SURVIVAL_RULES, rebuildPulseForLevel} = await import("../dist/game/scr/systems/survival.js");
const {calcExpFromReward} = await import("../dist/game/scr/systems/waveScaling.js");

// Attack events are driven by the real manifest, even with no canvas or Image.
// Node fetch does not read file: URLs, so only this startup request is adapted.
const manifestURL = new URL("../dist/game/assets/art/zombie-attacks/manifest.json", import.meta.url);
globalThis.fetch = async input => {
  assert.equal(String(input), manifestURL.href, "only the bundled attack manifest may be loaded");
  return new Response(await readFile(manifestURL));
};
const attackManifest = await loadZombieAttackManifest();
globalThis.fetch = async (...args) => {
  networkCalls.push(args);
  throw new Error("Preview attempted a network request during combat");
};
after(() => {
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
  globalThis.fetch = previousFetch;
  assert.deepEqual(storageWrites, [], "all preview scenarios must leave persisted game data alone");
  assert.deepEqual(networkCalls, [], "all preview scenarios must be local simulations");
});

const STEP = 1 / 60;
const advance = (arena, seconds) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) arena.step(STEP);
};
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-8,
  `${message}: expected ${expected}, received ${actual}`);
function scene(options) {
  const arena = new Arena(null);
  arena.loop = false;
  arena.configure(options);
  return arena;
}

test("manifest identifies the upstream revision and includes its current artwork", async () => {
  const catalog = JSON.parse(await readFile(new URL("../dist/catalog.json", import.meta.url)));
  assert.match(catalog.sha, /^[a-f0-9]{40}$/);
  assert.match(catalog.buildId, /^[a-f0-9]{64}$/);
  assert.ok(catalog.images.length > 10);
  assert.ok(catalog.icons.includes("bolt"));
  for (const path of catalog.images) await readFile(new URL("../dist/game/assets/" + path, import.meta.url));
});

test("every upstream tower uses its native attack, healing, pulse or barrier role", () => {
  for (const [type, cfg] of Object.entries(TOWER_TYPES)) {
    assert.equal(typeof TOWER_DRAW_REGISTRY[type], "function", type + " renderer");
    const arena = scene({mode: "tower", tower: type, enemy: defaultEnemy(type), wave: 1, targets: 8});
    arena.primary.critChance = 0;
    const targets = state.zombies.map(z => ({z, hp: z.hp}));
    advance(arena, 3);
    if (cfg.healPercent) {
      assert.equal(arena.options.mode, "heal", type);
      assert.ok(arena.stats.healed > 0, type + " heals allies");
      assert.equal(arena.stats.shots, 0, type + " does not fabricate projectiles");
    } else if (cfg.shield) {
      assert.equal(arena.options.mode, "shield", type);
      assert.ok(arena.stats.shielded > 0, type + " shields allies");
      assert.equal(arena.stats.shots, 0, type + " does not fabricate projectiles");
    } else if (cfg.pulse) {
      assert.ok(arena.stats.pulses > 0, type + " pulses");
      assert.ok(targets.some(({z, hp}) => z.hp < hp), type + " damages targets");
      assert.equal(arena.stats.shots, 0, type + " uses native area pulses");
    } else {
      assert.ok(arena.stats.shots > 0, type + " fires");
      assert.ok(targets.some(({z, hp}) => z.hp < hp), type + " hits a compatible target");
      if (cfg.chainCount) assert.ok(arena.stats.chain > 1, type + " chains");
      else assert.equal(arena.stats.chain, 0, type + " is not counted as chain lightning");
    }
  }
  for (const [type, skins] of Object.entries(SKIN_DATABASE)) assert.ok(skins.length && TOWER_TYPES[type], type);
});

test("every zombie attacks through its own manifest clip in both current skins without drawing", () => {
  const types = Object.keys(ENEMY_BASE);
  assert.ok(types.length > 0);
  assert.deepEqual(Object.keys(attackManifest.clips).sort(), [...types].sort());
  for (const type of types) {
    const cfg = ENEMY_BASE[type];
    assert.equal(typeof DEFAULT_RENDERERS[type], "function", type + " renderer");
    for (const skin of zombieSkinsFor(type)) {
      const label = `${type}/${skin}`;
      const arena = scene({mode: "zombie", tower: "sentinel", enemy: type, zSkin: skin, wave: cfg.unlockWave, targets: 4});
      const zombie = state.zombies[0], initialHp = arena.primary.hp;
      zombie.critChance = 0;
      const expectedClip = getZombieAttackClip(type, skin);
      assert.equal(expectedClip.type, type, label);
      assert.equal(expectedClip.skin, skin, label);
      assert.deepEqual(expectedClip.event, attackManifest.clips[type].event, label);
      const seen = new Set();
      for (let i = 0; i < 240; i++) {
        arena.step(STEP);
        if (zombie.attackAnimation) seen.add(zombie.attackAnimation.clip);
      }
      assert.deepEqual([...seen], [expectedClip], label + " commits the selected native clip");
      assert.ok(zombie.attackSequence > 0, label + " starts a native attack");
      assert.ok(arena.primary.hp < initialHp || arena.stats.destroyed > 0, label + " damages a tower");
      if (cfg.attackMode === "melee") assert.equal(arena.stats.shots, 0, label + " hits without a projectile");
      else assert.ok(arena.stats.shots > 0, label + " produces native projectiles");
      if (cfg.attackMode === "lightning") {
        assert.ok(arena.stats.chain >= 2, label + " chains through real towers");
        assert.ok(state.towers.slice(1).some(tower => tower.hp < tower.maxHp), label + " damages a chained ally");
      }
    }
  }
});

test("healing drains the native queue once per cooldown and reaches only two allies", () => {
  const arena = scene({mode: "heal", tower: "normal"});
  const allies = state.towers.filter(tower => tower !== arena.primary);
  const initialHp = allies.map(tower => tower.hp);
  arena.step(STEP);
  const healed = allies.filter((tower, i) => tower.hp > initialHp[i]);
  assert.equal(healed.length, TOWER_TYPES.healer.healCount);
  for (const tower of healed) close(tower.hp, tower.maxHp * (.25 + arena.primary.healPercent), "native healing amount");
  const afterPulse = allies.map(tower => tower.hp);
  arena.step(STEP);
  assert.deepEqual(allies.map(tower => tower.hp), afterPulse, "queued healing must not replay on the next frame");
  queueHealerPulse(arena.primary);
  arena.primary.cooldown = 10;
  arena.step(STEP);
  assert.deepEqual(allies.map(tower => tower.hp), afterPulse, "a stale prior phase must not leak into the preview");
  assert.ok(arena.primary.healFx > 0, "native healing visuals are emitted");
});

test("healing assists rebuilding using the current upstream survival rules", () => {
  const arena = scene({mode: "heal", tower: "normal"});
  const allies = state.towers.filter(tower => tower !== arena.primary);
  for (const tower of allies) tower.hp = tower.maxHp;
  const target = allies[0];
  target.dead = true;
  target.respawnProgress = .2;
  target.hp = target.maxHp * .2;
  arena.step(STEP);
  const assisted = rebuildPulseForLevel(arena.primary.level);
  close(target.rebuildAssistUsed, assisted, "native rebuild assistance");
  close(target.respawnProgress, .2 + assisted + STEP * SURVIVAL_RULES.naturalRebuildProgressPerSecond, "one assisted and one natural step");
  close(target.hp, target.maxHp * target.respawnProgress, "rebuild health follows progress");
  assert.equal(target.dead, true, "a partial rebuild remains inactive");
});

test("pulse relay damages three nearest targets and ages its slow and recovery natively", () => {
  const arena = scene({mode: "tower", tower: "pulse_relay", enemy: "ground_melee", targets: 8});
  const cfg = TOWER_TYPES.pulse_relay;
  const targets = state.zombies.map(z => ({z, hp: z.hp, x: z.x, y: z.y}));
  arena.step(STEP);
  const hit = targets.filter(({z, hp}) => z.hp < hp);
  assert.equal(hit.length, cfg.pulse.count);
  for (const {z, hp} of hit) {
    close(z.hp, hp - Math.max(1, arena.primary.damage - z.armor), "native pulse damage");
    close(z.speed, z.baseSpeed * (1 - arena.primary.pulseSlow), "native slow");
    assert.ok(z.pulse.timeLeft < cfg.pulse.duration + cfg.pulse.gap, "the same frame ages the slow");
  }
  assert.equal(arena.stats.pulses, 1);
  assert.equal(arena.stats.shots, 0);
  advance(arena, cfg.pulse.duration);
  for (const {z} of hit) {
    assert.equal(z.pulse.factor, 1, "recovery starts after the slow window");
    close(z.speed, z.baseSpeed, "recovery restores speed");
  }
  advance(arena, cfg.pulse.gap);
  for (const {z} of hit) assert.equal(z.pulse, null, "native recovery expires");
  for (const {z, x, y} of targets) assert.deepEqual([z.x, z.y], [x, y], "training positions stay fixed");
});

test("stationary training targets still regenerate and advance their native motion state", () => {
  const arena = scene({mode: "tower", tower: "normal", enemy: "brute_ground", targets: 1});
  arena.primary.cooldown = 100;
  const zombie = state.zombies[0];
  zombie.hp = zombie.maxHp / 2;
  const initialHp = zombie.hp, position = [zombie.x, zombie.y];
  advance(arena, .5);
  close(zombie.hp, initialHp + zombie.maxHp * zombie.regenPercent * .5, "native regeneration");
  assert.deepEqual([zombie.x, zombie.y], position);
  arena.configure({enemy: "air_melee"});
  arena.primary.cooldown = 100;
  const flying = state.zombies[0], animation = flying.animTime;
  advance(arena, .5);
  assert.ok(flying.animTime > animation, "flying artwork continues its native wing motion");
});

test("barrier preview absorbs damage, cannot refill a spent window, and expires on time", () => {
  const arena = scene({mode: "shield", tower: "sentinel", enemy: "ground_melee"});
  state.zombies = [];
  const allies = state.towers.filter(tower => tower !== arena.primary);
  const cfg = TOWER_TYPES.barrier_relay.shield;
  arena.step(STEP);
  assert.equal(allies.filter(tower => tower.barrier).length, cfg.count);
  for (const tower of allies) {
    const capacity = Math.min(arena.primary.shieldCap, tower.maxHp * cfg.hpFraction);
    assert.deepEqual(tower.barrier, {capacity, remaining: capacity, timeLeft: cfg.duration});
  }
  const target = allies[0], hp = target.hp, capacity = target.barrier.capacity;
  hitTower(target, capacity / 2, false);
  assert.equal(target.hp, hp, "the shield absorbs the first hit");
  close(target.barrier.remaining, capacity / 2, "one shared shield pool");
  hitTower(target, capacity, false);
  close(target.hp, hp - capacity / 2, "only excess damage reaches health");
  assert.equal(target.barrier.remaining, 0);
  arena.primary.cooldown = 0;
  arena.step(STEP);
  assert.equal(target.barrier.remaining, 0, "recasting cannot refill a spent shield in the same window");
  advance(arena, cfg.duration);
  assert.ok(allies.every(tower => tower.barrier === null), "barriers age even without incoming attacks");
  arena.primary.cooldown = 0;
  arena.step(STEP);
  assert.equal(target.barrier.remaining, capacity, "a new window can shield again");
  assert.equal(arena.stats.shielded, allies.reduce((sum, tower) => sum + tower.barrier.capacity, 0));
});

test("tower destruction rebuilds at the native rate and returns to full health", () => {
  const arena = scene({mode: "destroy", tower: "normal", enemy: "ground_melee", wave: 1});
  for (let i = 0; i < 600 && arena.stats.destroyed === 0; i++) arena.step(STEP);
  assert.equal(arena.stats.destroyed, 1);
  state.zombies = [];
  for (let i = 0; i < 120 && arena.primary.respawnProgress >= 1; i++) arena.step(STEP);
  for (let i = 0; i < 120 && arena.primary.waitingRespawn; i++) arena.step(STEP);
  const progress = arena.primary.respawnProgress;
  assert.ok(progress < .1, "native destruction and waiting phases precede rebuilding");
  advance(arena, 1);
  close(arena.primary.respawnProgress, progress + SURVIVAL_RULES.naturalRebuildProgressPerSecond, "one rebuild update per frame");
  advance(arena, 10);
  assert.equal(arena.primary.respawnProgress, 1);
  assert.equal(arena.primary.hp, arena.primary.maxHp);
  assert.equal(arena.primary.dead, false);
  assert.equal(arena.primary.destroying, false);
  assert.equal(arena.stats.destroyed, 1);
});

test("death particles retain the native killing effect color", () => {
  const arena = scene({mode: "loot", tower: "pulse_relay", enemy: "ground_melee", drop: "0"});
  const zombie = state.zombies[0];
  arena.step(STEP);
  assert.ok([arena.primary.color, towerShotPaint(arena.primary.type, "default").color].includes(zombie.defeatColor),
    "the native relay chooses a color from its actual tower or bullet palette");
  assert.equal(arena.stats.kills, 1);
  assert.ok(state.effects.particles.length > 0);
  assert.ok(state.effects.particles.every(particle => particle.color === zombie.defeatColor));
  assert.ok(state.effects.rings.some(ring => ring.color === zombie.defeatColor));
});

test("loot samples use only explicit diamond amounts and never mutate the game economy", () => {
  const economy = () => ({money: state.money, diamonds: state.diamonds,
    confirmedMoney: state.confirmedMoney, confirmedDiamonds: state.confirmedDiamonds,
    kills: state.totalZombiesKilled, exp: playerData.exp, level: playerData.level,
    earned: playerData.totalMoneyEarned});
  const before = economy(), drops = [];
  const arena = new Arena(null, {onLoot: drop => drops.push(drop)});
  arena.loop = false;
  arena.configure({mode: "loot", tower: "normal", enemy: "ground_melee", wave: 1, drop: "5"});
  const reward = state.zombies[0].reward;
  advance(arena, 4);
  assert.equal(drops.length, 1);
  assert.equal(drops[0].diamonds, 5);
  assert.equal(drops[0].money, reward);
  assert.equal(drops[0].exp, calcExpFromReward(reward, false));
  assert.equal(drops[0].forced, true);
  assert.equal(state.zombies.length, 0);
  for (const options of [{mode: "loot", drop: "random"}, {mode: "loot", drop: "999"}, {mode: "tower", drop: "10"}]) {
    arena.configure({...options, targets: 1});
    state.zombies[0].hp = 0;
    arena.resolveDeaths();
    assert.equal(drops.at(-1).diamonds, 0, JSON.stringify(options));
    assert.equal(drops.at(-1).forced, true);
  }
  arena.configure({mode: "loot", drop: "2", challenge: true});
  state.zombies[0].hp = 0;
  arena.resolveDeaths();
  assert.equal(drops.at(-1).diamonds, 2);
  assert.equal(drops.at(-1).exp, 0, "challenge samples do not invent campaign EXP");
  assert.deepEqual(economy(), before);
  assert.deepEqual(storageWrites, []);
  assert.deepEqual(networkCalls, []);
});

test("ranks include every stage and use increasing required EXP", () => {
  const ranks = getPlayerRankCatalog({level: 1, exp: 0});
  assert.ok(ranks.length > 20);
  for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i].requiredExp > ranks[i - 1].requiredExp);
});

test("scene settings reject unavailable art and select the native support mode", () => {
  const options = normalizeSceneOptions({tower: "healer", skin: "obsidian", enemy: "ground_melee", zSkin: "removed", theme: "removed", drop: "999", wave: 0, targets: 99});
  assert.equal(options.skin, "default");
  assert.equal(options.zSkin, "default");
  assert.equal(options.theme, "default");
  assert.equal(options.drop, "0");
  assert.equal(options.wave, 1);
  assert.equal(options.targets, 8);
  assert.equal(options.mode, "heal");
  assert.equal(normalizeSceneOptions({tower: "barrier_relay", mode: "loot"}).mode, "shield");
  assert.equal(normalizeSceneOptions({tower: "pulse_relay"}).mode, "tower");
  assert.equal(normalizeSceneOptions({tower: "normal", skin: "obsidian"}).skin, "obsidian");
  assert.equal(compatibleEnemy("missing", "missing"), false);
});

test("support previews apply the selected skin only where that unit supports it", () => {
  const arena = scene({mode: "heal", tower: "normal", skin: "Songkran"});
  assert.equal(arena.paused, true, "autoplay waits for decoded scene assets");
  assert.equal(arena.primary.type, "healer");
  assert.equal(playerData.skins.equipped.healer, "Songkran");
  assert.equal(playerData.skins.equipped.normal, "Songkran");
  arena.configure({mode: "heal", tower: "normal", skin: "obsidian"});
  assert.equal(playerData.skins.equipped.healer, "default");
  assert.equal(playerData.skins.equipped.normal, "obsidian");
  arena.configure({mode: "shield", tower: "normal", skin: "obsidian"});
  assert.equal(playerData.skins.equipped.barrier_relay, "default");
  assert.equal(playerData.skins.equipped.normal, "obsidian");
});
