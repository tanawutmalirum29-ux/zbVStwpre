import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEGACY_PREVIEWS } from "../dist/legacy.js";
import { TOWER_TYPES } from "../dist/game/scr/data/towerTypes.js";
import { ENEMY_BASE } from "../dist/game/scr/data/waveConfig.js";
import { MAP_THEMES, getMapTheme } from "../dist/game/scr/render/mapThemes.js";
import { SKIN_DATABASE } from "../dist/game/scr/render/towerSkins/index.js";
import { state } from "../dist/game/scr/core/state.js";
import { canvasRef } from "../dist/game/scr/core/canvasRef.js";
import { playerData } from "../dist/game/scr/systems/playerData.js";

test("archived art references existing source functions and keeps Obsidian current", async () => {
  assert.equal(new Set(LEGACY_PREVIEWS.map(item => item.id)).size, LEGACY_PREVIEWS.length);
  assert.ok(SKIN_DATABASE.normal.some(skin => skin.id === "obsidian"));
  assert.ok(LEGACY_PREVIEWS.every(item => item.skin !== "obsidian"));
  for (const item of LEGACY_PREVIEWS) {
    assert.equal(typeof item.draw, "function", item.id);
    const source = await readFile(new URL("../dist/game/" + item.sourcePath, import.meta.url), "utf8");
    assert.ok(source.includes("function " + item.functionName + "("), item.sourcePath + " / " + item.functionName);
    if (item.kind === "tower") assert.ok(TOWER_TYPES[item.key], item.id);
    if (item.kind === "zombie") assert.ok(ENEMY_BASE[item.currentKey], item.id);
    if (item.kind === "map") {
      assert.ok(MAP_THEMES.includes(item.key), item.id);
      assert.equal(item.title, getMapTheme(item.key).name);
    }
  }
});

test("drawing fallback references does not load atlases or change the running scene", () => {
  const canvas = { width: 180, height: 126 };
  const calls = [];
  let depth = 0;
  const ctx = new Proxy({ canvas }, {
    get(target, name) {
      if (name in target) return target[name];
      return (...args) => {
        calls.push(name);
        assert.notEqual(name, "drawImage", "legacy drawings must not silently switch to current atlases");
        for (const value of args) if (typeof value === "number") assert.ok(Number.isFinite(value), String(name));
        if (name === "save") depth++;
        if (name === "restore") assert.ok(--depth >= 0, "unbalanced canvas state");
        if (name === "createLinearGradient") return { addColorStop() {} };
      };
    },
  });
  const before = {
    towers: state.towers, zombies: state.zombies,
    canvas: canvasRef.canvas, ctx: canvasRef.ctx,
    skins: JSON.stringify(playerData.skins), zombieSkin: JSON.stringify(playerData.zombieSkin),
    map: JSON.stringify(playerData.mapTheme),
  };
  for (const item of LEGACY_PREVIEWS) {
    calls.length = 0;
    item.draw(ctx, canvas);
    assert.ok(calls.includes("fill") || calls.includes("fillRect"), item.id + " draws visible geometry");
    assert.equal(depth, 0, item.id);
  }
  assert.equal(state.towers, before.towers);
  assert.equal(state.zombies, before.zombies);
  assert.equal(canvasRef.canvas, before.canvas);
  assert.equal(canvasRef.ctx, before.ctx);
  assert.equal(JSON.stringify(playerData.skins), before.skins);
  assert.equal(JSON.stringify(playerData.zombieSkin), before.zombieSkin);
  assert.equal(JSON.stringify(playerData.mapTheme), before.map);
});
