// These are the fallback drawing functions still shipped by the main game.
// They are an art reference, not another roster or a source of combat stats.
import { Tower } from "./game/scr/entities/Tower.js";
import { ENEMY_BASE } from "./game/scr/data/waveConfig.js";
import { towerName } from "./game/scr/ui/towerLabels.js";
import { drawEmplacement } from "./game/scr/render/outpostSprites.js";
import { MAP_THEMES, getMapTheme } from "./game/scr/render/mapThemes.js";
import * as towerBase from "./game/scr/render/towerSkins/base.js";
import * as towerEvo from "./game/scr/render/towerSkins/evo1.js";
import * as towerNew from "./game/scr/render/towerSkins/newRoster.js";
import * as towerFestival from "./game/scr/render/towerSkins/songkran.js";
import * as zombieBase from "./game/scr/render/zombieSkins/base.js";
import * as zombieFestival from "./game/scr/render/zombieSkins/songkran.js";

export const LEGACY_LABEL = "ภาพสำรอง / รูปแบบเดิม";
export const LEGACY_NOTE = "ภาพวาดสำรองจากเกมหลัก ใช้เมื่อไฟล์ภาพของสกินโหลดไม่ได้ แยกไว้เพื่อเทียบรูปลักษณ์ ไม่ใช่หน่วยที่เลิกใช้งาน";

// Mirror only the explicit fallback bindings in the upstream skin registries.
// A filename containing 'base' or an early tower name does not make a unit retired.
const towerGroups = [
  ["base", towerBase, {
    normal: "drawNormalTower", rapid: "drawRapidTower", diamond_cannon: "drawDiamondCannon",
    soldier: "drawSoldierTower", sharpshooter1: "drawSharpshooter1Tower", gunner: "drawGunnerTower",
    lightning: "drawLightningTower", healer: "drawHealerTower", sharpshooter2: "drawSharpshooter2Tower",
    crusher: "drawCrusherTower", storm: "drawStormTower", executioner: "drawExecutionerTower",
    vanguard: "drawVanguardTower", pomegranate_storm: "drawPomegranateStorm",
  }],
  ["evo1", towerEvo, {
    normal_evo1: "drawNormalEvo1", rapid_evo1: "drawRapidEvo1", diamond_cannon_evo1: "drawDiamondCannonEvo1",
    soldier_evo1: "drawSoldierEvo1", sharpshooter1_evo1: "drawSharpshooter1Evo1", gunner_evo1: "drawGunnerEvo1",
    lightning_evo1: "drawLightningEvo1", sharpshooter2_evo1: "drawSharpshooter2Evo1",
  }],
  ["newRoster", towerNew, {
    sentinel: "drawSentinelTower", coil: "drawCoilTower", flak: "drawFlakTower", cryo: "drawCryoTower",
    artillery: "drawArtilleryTower", seismic: "drawSeismicTower", breacher: "drawBreacherTower",
    prism_cannon: "drawPrismCannonTower",
  }],
  ["songkran", towerFestival, {
    normal: "drawNormalSongkran", rapid: "drawRapidSongkran",
    diamond_cannon: "drawDiamondCannonSongkran", pomegranate_storm: "drawPomegranateStormSongkran",
  }],
];

function drawPortrait(ctx, canvas, draw) {
  ctx.save();
  try {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw();
  } finally {
    ctx.restore();
  }
}

function towerPreview(key, skin, renderer) {
  return (ctx, canvas = ctx.canvas) => drawPortrait(ctx, canvas, () => {
    const tower = new Tower(0, 0, key);
    const scale = Math.min(canvas.width / 90, canvas.height / 80);
    ctx.translate(canvas.width * .46, canvas.height * .52);
    ctx.scale(scale, scale);
    drawEmplacement(ctx, tower, skin);
    ctx.rotate(-.3);
    renderer(ctx, tower);
  });
}

const towerPreviews = towerGroups.flatMap(([file, renderers, bindings]) => {
  const skin = file === "songkran" ? "Songkran" : "default";
  return Object.entries(bindings).map(([key, functionName]) => ({
    id: `fallback/tower/${key}/${skin}`,
    title: towerName(key) + (skin === "Songkran" ? " · สงกรานต์" : ""),
    key, kind: "tower", skin,
    sourcePath: `scr/render/towerSkins/${file}.js`,
    functionName,
    note: key === "normal" && skin === "default"
      ? LEGACY_NOTE + " · สกิน Obsidian ยังใช้ภาพวาดนี้โดยตั้งใจ และยังอยู่ในรายการสกินปัจจุบัน"
      : LEGACY_NOTE,
    draw: towerPreview(key, skin, renderers[functionName]),
  }));
});

// Boss fallback names use the old group suffix. currentKey identifies the actual
// current enemy record, so these groups are never offered as extra enemies.
const zombieGroups = [
  ["base", zombieBase, {
    ground_melee: ["ground_melee", "drawGroundMelee"],
    ground_ranged: ["ground_ranged", "drawGroundRanged"],
    ground_lightning: ["ground_lightning", "drawGroundLightning"],
    air_melee: ["air_melee", "drawAirMelee"],
    air_ranged: ["air_ranged", "drawAirRanged"],
    air_lightning: ["air_lightning", "drawAirLightning"],
    boss_ground_melee: ["boss_ground", "drawBossGroundMelee"],
    boss_air_melee: ["boss_air", "drawBossAirMelee"],
  }],
  ["songkran", zombieFestival, {
    ground_melee: ["ground_melee", "drawGroundMeleeSongkran"],
    ground_ranged: ["ground_ranged", "drawGroundRangedSongkran"],
    air_melee: ["air_melee", "drawAirMeleeSongkran"],
  }],
];

function zombiePreview(key, renderer) {
  return (ctx, canvas = ctx.canvas) => drawPortrait(ctx, canvas, () => {
    const cfg = ENEMY_BASE[key];
    const isBoss = key.startsWith("boss_");
    const air = cfg.type === "air";
    const width = isBoss ? 160 : 110;
    const height = isBoss ? (air ? 190 : 150) : (air ? 120 : 100);
    const scale = Math.min(canvas.width / width, canvas.height / height);
    ctx.translate(canvas.width / 2, canvas.height / 2 + (air ? 10 : -5) * scale);
    ctx.scale(scale, scale);
    renderer(ctx, {
      subtype: key, isBoss, moveType: cfg.type, attackMode: cfg.attackMode,
      x: 0, y: 0, hp: 1, maxHp: 1, electricTime: 0,
      aimAngle: 0, animTime: Math.PI / 2,
    });
  });
}

const zombiePreviews = zombieGroups.flatMap(([file, renderers, bindings]) => {
  const skin = file === "songkran" ? "Songkran" : "default";
  return Object.entries(bindings).map(([key, [currentKey, functionName]]) => ({
    id: `fallback/zombie/${key}/${skin}`,
    title: ENEMY_BASE[currentKey].name + (skin === "Songkran" ? " · สงกรานต์" : ""),
    key, currentKey, kind: "zombie", skin,
    sourcePath: `scr/render/zombieSkins/${file}.js`,
    functionName,
    note: LEGACY_NOTE + " · ภาพต้นแบบของกลุ่มการเคลื่อนที่และการโจมตี อาจใช้ร่วมกับชนิดย่อย",
    draw: zombiePreview(currentKey, renderers[functionName]),
  }));
});

const mapPreviews = MAP_THEMES.map(key => {
  const map = getMapTheme(key);
  return {
    id: `fallback/map/${key}`,
    title: map.name, key, kind: "map", skin: key,
    sourcePath: "scr/render/mapThemes.js",
    functionName: map.fallback.name,
    note: "ภาพสนามสำรองจากเกมหลัก ใช้เมื่อไฟล์ภาพสนามโหลดไม่ได้ แผนที่ปัจจุบันใช้ภาพสนามที่แยกตามธีม",
    draw: (ctx, canvas = ctx.canvas) => drawPortrait(ctx, canvas, () => {
      // Use field dimensions so the fallback's fixed defense area is not enlarged
      // to cover a small portrait. No shared canvasRef or equipped theme is changed.
      ctx.scale(canvas.width / 480, canvas.height / 300);
      map.fallback(ctx, { width: 480, height: 300 });
    }),
  };
});

export const LEGACY_PREVIEWS = [...towerPreviews, ...zombiePreviews, ...mapPreviews];
