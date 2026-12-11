import { readCampaignContract } from "./progression.js";
// All rules and images for one view share one immutable game revision.
const commitPattern = /^[a-f0-9]{40}$/;
const checked = (value, pattern) =>
  typeof value === "string" && pattern.test(value);
export const validVersion = (value) => checked(value?.sha, commitPattern);
export const assetRoot = (sha) => "/upstream/" + sha + "/";
export const limitNumber = (value, min, max) =>
  Math.max(min, Math.min(max, Math.trunc(Number(value) || min)));

export async function loadGame(version) {
  if (!validVersion(version)) throw Error("อ่านเลขรุ่นเกมไม่ได้");
  const root = assetRoot(version.sha);
  const paths = [
    "data/towerTypes",
    "data/towerUpgrades",
    "ui/towerLabels",
    "data/specialTowers",
    "data/evolveTree",
    "data/waveConfig",
    "systems/waveGenerator",
    "systems/lootEconomy",
    "data/blueprints",
    "data/challenges",
    "data/modules",
    "data/dailyRewards",
    "data/dailyQuests",
    "data/achievements",
    "render/zombieMotion",
    "core/state",
    "data/playerRanks",
    "data/zombieCombat",
    "render/mapThemes",
    "render/towerSkins/index",
    "render/zombieSkins/index",
    "systems/balanceSave",
    "systems/gachaSave",
    "render/outpostSprites",
    "entities/Tower",
    "ui/gameIcons",
  ];
  const api = Object.assign(
    {},
    ...(await Promise.all(
      paths.map((path) => import(root + "scr/" + path + ".js")),
    )),
  );
  const { TOWER_TYPES, ENEMY_BASE, BLUEPRINTS, CHALLENGES } = api;
  const towerIds = Object.keys(TOWER_TYPES);
  const enemyIds = Object.keys(ENEMY_BASE);
  if (
    !towerIds.length ||
    !enemyIds.length ||
    !Object.keys(BLUEPRINTS).length ||
    !Object.keys(CHALLENGES).length
  )
    throw Error("ข้อมูลเกมรุ่นนี้ไม่ครบ");
  const firstSeen = {};
  const gates = new Set([
    1,
    ...Object.keys(api.SCOUT_WAVES).map(Number),
    ...enemyIds.map((id) => ENEMY_BASE[id].unlockWave),
  ]);
  // Boss cadence and early scouts are resolved by the same function as combat.
  for (const wave of [...gates].sort((a, b) => a - b)) {
    for (const group of api.waveRoster(wave)) firstSeen[group.key] ??= wave;
  }
  let progression = {verified:false,gates:[],starter:null,prestige:null};
  try {
    const res = await fetch(root + "scr/systems/api.js", {signal:AbortSignal.timeout(10000)});
    if (res.ok) {
      const source = await res.text();
      let teamsSource = "";
      if (/\ballMembers\(row\)/.test(source)) {
        const teams = await fetch(root + "scr/systems/savedTeams.js", {signal:AbortSignal.timeout(10000)});
        if (teams.ok) teamsSource = await teams.text();
      }
      progression = readCampaignContract(source, api, teamsSource);
    }
  } catch { /* Public game data remains available if private rules cannot be verified. */ }
  return {
    ...api,
    progression,
    version,
    root,
    towerIds,
    enemyIds,
    firstSeen,
    baseOf: (id) => id.split("_evo")[0],
    cap: (id) => TOWER_TYPES[id].maxLevel || api.MAX_TOWER_LEVEL,
  };
}

export function waveDetails(game, wave, mode = "campaign") {
  const session = mode === "campaign" ? null : { id: mode };
  const mission = session && game.getChallengeDefinition(mode, wave);
  const roster = game.waveRoster(wave, session).map((group) => {
    const rewardWave = wave;
    const multiplier = mission?.rewardMultiplier ?? 1;
    return {
      ...group,
      coins: [0, 1].map((ticket) =>
        game.coinReward(group, rewardWave, multiplier, ticket, !!session),
      ),
      drops: session ? [] : game.blueprintDrops(group.key, rewardWave),
    };
  });
  return {
    roster,
    mission,
    count: roster.reduce((count, group) => count + group.count, 0),
    milestone:
      !session && wave % 5 === 0 ? game.milestoneLoot(wave, true) : null,
    repeat: !session && wave % 5 === 0 ? game.milestoneLoot(wave, false) : null,
  };
}

export function statsAt(game, type, level, modules = {}) {
  const tower = { type, hp: 1, maxHp: 1 };
  game.setTowerStats(tower, level, modules);
  return tower;
}
