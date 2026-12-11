import { limitNumber } from "./game.js";
import { title, esc, fmt, icon, option, portrait, gameIcon, imageArt, moduleArt, blueprintArt } from "./view.js";
import { modeOptions } from "./catalog.js";

export function newLab(g) {
  const slots = g.buildSlotLayout().map(() => null);
  slots[0] = {
    type: g.towerIds.includes("normal") ? "normal" : g.towerIds[0],
    level: 1,
    modules: {},
  };
  return {
    wave: 1,
    mode: "campaign",
    map: "default",
    skin: "default",
    coins: 1000,
    diamonds: 30,
    parts: 10,
    sheets: 0,
    slots,
  };
}
const quantities = [
  ["coins", "เหรียญ"],
  ["diamonds", "เพชร"],
  ["parts", "ชิ้นส่วนโมดูล"],
  ["sheets", "พิมพ์เขียวต่อแบบ"],
];
const num = (key, val, lo, hi, disabled = false) =>
  `<input type="number" data-field="${key}" min="${lo}" max="${hi}" step="1" value="${val}" ${disabled ? "disabled" : ""}>`;

function scenarios(g) {
  const presets = [
    {
      id: "boss",
      title: "บอสคำราม",
      objective: "ดูท่าเตือน ระยะวง และดาเมจแต่ละจังหวะ",
      enemy: "boss_ground",
      team: ["sentinel", "healer", "normal"],
    },
    {
      id: "poison",
      title: "บ่อพิษสงกรานต์",
      objective: "สังเกตระเบิดตอนยักษ์ตาย พื้นที่พิษ และสถานะบนป้อม",
      enemy: "brute_ground",
      team: ["soldier", "healer", "gunner"],
      skin: "Songkran",
    },
    {
      id: "freeze",
      title: "แช่แข็งและละลาย",
      objective: "ติดตามผลึกที่คลุมตัวศัตรูและ Slow หลังละลาย",
      enemy: "swarm_fast",
      team: ["glacial_core", "rapid"],
    },
    {
      id: "rewind",
      title: "ย้อนเวลาและกำแพงไฟ",
      objective: "ดูการย้อนตำแหน่ง ระยะกำแพง และความเสียหายจากไฟ",
      enemy: "armored_ground",
      team: ["chrono_rift", "inferno_wall", "normal"],
    },
    {
      id: "festival",
      title: "บอสคำรามสงกรานต์",
      objective: "ดูคลื่นน้ำและจำนวนครั้งที่ป้อมในวงเสีย HP",
      enemy: "boss_ground",
      team: ["sentinel", "barrier_relay", "healer"],
      skin: "Songkran",
    },
  ];
  return presets.filter(
    (p) =>
      g.firstSeen[p.enemy] &&
      p.team.every((id) => Object.hasOwn(g.TOWER_TYPES, id)) &&
      (!p.skin || g.MAP_THEMES.includes(p.skin)),
  );
}
export function applyScenario(g, s, id) {
  const preset = scenarios(g).find((p) => p.id === id);
  if (!preset) return;
  s.mode = "campaign";
  s.wave = g.firstSeen[preset.enemy];
  s.skin = preset.skin || "default";
  s.map = s.skin;
  s.slots = s.slots.map((_, i) =>
    preset.team[i] ? { type: preset.team[i], level: 1, modules: {} } : null,
  );
}

export function labPage(g, s) {
  const campaign = s.mode === "campaign";
  const allowed = g.getTowerLimit(
    campaign ? null : { id: s.mode },
    s.slots.length,
  );
  const chosen = s.slots.filter(Boolean);
  const firstOccupied = s.slots.findIndex(Boolean);
  const skins = [
    ...new Set(
      Object.values(g.SKIN_DATABASE)
        .flat()
        .map((k) => k.id),
    ),
  ];
  const sampleTower = chosen.find(slot => g.SKIN_DATABASE[slot.type]?.some(k => k.id === s.skin))?.type ||
    g.towerIds.find(id => g.SKIN_DATABASE[id]?.some(k => k.id === s.skin)) || g.towerIds[0];
  const sampleEnemy = g.enemyIds.find(id => g.zombieSkinsFor(id).includes(s.skin));
  const describeSkin = (id) =>
    Object.values(g.SKIN_DATABASE)
      .flat()
      .find((k) => k.id === id)?.name || id;
  const slots = s.slots
    .map((slot, index) => {
      const locked =
        allowed === 1 && firstOccupied !== -1 && index !== firstOccupied;
      const types =
        '<select data-slot="type" aria-label="ป้อมช่อง ' +
        (index + 1) +
        '" ' +
        (locked ? "disabled" : "") +
        ">" +
        option("", "ช่องว่าง", slot?.type || "") +
        g.towerIds
          .map((id) => option(id, g.towerName(id), slot?.type))
          .join("") +
        "</select>";
      const mods = ["attack", "utility"]
        .map(
          (key) =>
            "<label>" +
            (key === "attack" ? "โมดูลโจมตี" : "โมดูลเสริม") +
            '<select data-slot="' +
            key +
            '" ' +
            (!campaign ? "disabled" : "") +
            ">" +
            option("", "ไม่ติดตั้ง", slot?.modules?.[key]) +
            Object.entries(g.MODULES)
              .filter(([id]) => g.moduleFits(slot?.type, key, id))
              .map(([id, m]) => option(id, m.name, slot?.modules?.[key]))
              .join("") +
            "</select>" + (campaign && slot?.modules?.[key] ? moduleArt(g,slot.modules[key]) : "") + "</label>",
        )
        .join("");
      return `<div class="slot ${slot ? "occupied" : ""}" data-position="${index}"><header><small>ช่อง ${String(index + 1).padStart(2, "0")}</small>${slot ? '<button type="button" data-clear-slot="' + index + '" aria-label="ล้างช่อง ' + (index + 1) + '">×</button>' : ""}</header><div class="slot-art">${slot ? portrait(g,"tower",slot.type,s.skin) : '<span class="empty-slot">ช่องว่าง</span>'}</div>${types}${slot ? '<div class="slot-settings"><label>เลเวล<input data-slot="level" type="number" min="1" max="' + g.cap(slot.type) + '" value="' + (campaign ? slot.level : 1) + '" ' + (!campaign ? "disabled" : "") + "></label>" + mods + "</div>" : ""}</div>`;
    })
    .join("");
  return (
    title(
      "ADMIN SANDBOX",
      "สนามทดสอบ",
      "เลือกด่าน จัดทีม แล้วเล่นด้วยระบบต่อสู้ของเกมจริง การทดลองแต่ละรอบใช้เซฟชั่วคราวแยกกัน",
    ) +
    `<details class="fold scenario-list"><summary>ชุดทดสอบกลไกและเอฟเฟกต์</summary><div class="mission-grid">${scenarios(
      g,
    )
      .map(
        (p) =>
          '<button type="button" class="mission" data-scenario="' +
          esc(p.id) +
          '"><span class="mission-unit">' + portrait(g,"enemy",p.enemy,p.skin) + '</span><b>' +
          esc(p.title) +
          "</b><small>ด่าน " +
          g.firstSeen[p.enemy] +
          " · " +
          esc(p.objective) +
          "</small>" +
          icon("arrow") +
          "</button>",
      )
      .join("")}</div></details>
    <form id="lab-form"><section class="panel"><h2>ตั้งค่าสนาม</h2><div class="field-grid"><label>โหมด<select data-field="mode">${modeOptions(g, s.mode)}</select></label><label>ด่าน / เลเวลภารกิจ${num("wave", s.wave, 1, 99999)}</label><label>แผนที่<select data-field="map">${g.MAP_THEMES.map((id) => option(id, g.getMapTheme(id).name, s.map)).join("")}</select></label><label>สกินป้อมและศัตรู<select data-field="skin">${skins.map((id) => option(id, describeSkin(id), s.skin)).join("")}</select></label></div><div class="lab-visuals"><figure class="map-sample">${imageArt(g.getMapTheme(s.map).field,"map-art",g.getMapTheme(s.map).name)}<figcaption>${esc(g.getMapTheme(s.map).name)}</figcaption></figure><div class="lab-skin-sample">${portrait(g,"tower",sampleTower,s.skin)}${sampleEnemy ? portrait(g,"enemy",sampleEnemy,s.skin) : ""}<small>${esc(describeSkin(s.skin))}${sampleEnemy ? " · ป้อมและศัตรู" : " · เฉพาะป้อมที่รองรับ"}</small></div></div></section>
    <section class="panel"><div class="section-line"><h2>จัดทีมป้อม</h2><span class="counter">${chosen.length} / ${allowed} ป้อม</span></div>
    ${!campaign ? '<p class="note">' + esc(g.getChallengeDefinition(s.mode, s.wave).description) + " · ทุกป้อมเริ่มที่เลเวล 1 และใช้ทรัพยากรของภารกิจ</p>" : ""}
    <div class="slots">${slots}</div></section>
    ${campaign ? '<section class="panel"><h2>คลังของทดลอง</h2><div class="field-grid">' + quantities.map(([key, label]) => "<label><span class='resource-label'>" + (key === "coins" ? gameIcon(g,"coin") : key === "diamonds" ? gameIcon(g,"gem") : key === "parts" ? moduleArt(g,"parts") : blueprintArt(g,Object.keys(g.BLUEPRINTS)[0])) + " " + esc(label) + "</span>" + num(key, s[key], 0, 999999) + "</label>").join("") + "</div></section>" : ""}
    <div class="launch"><span>ด่าน ${fmt(s.wave)} · ${esc(campaign ? "แคมเปญ" : g.CHALLENGES[s.mode].name)}</span><button class="primary" ${!chosen.length ? "disabled" : ""}>${icon("lab")} เปิดสนามทดสอบ</button></div></form>`
  );
}

export function changeLab(g, s, input) {
  const field = input.dataset.field;
  if (field) {
    if (field === "mode") {
      if (input.value === "one_tower" && s.slots.filter(Boolean).length > 1) {
        const first = s.slots.findIndex(Boolean);
        s.slots = s.slots.map((slot, i) => (i === first ? slot : null));
      }
      s.mode = input.value;
    } else if (field === "skin" || field === "map") s[field] = input.value;
    else {
      s[field] = limitNumber(input.value, Number(input.min), Number(input.max));
      input.value = s[field];
    }
    return ["mode", "wave", "map", "skin"].includes(field);
  }
  const key = input.dataset.slot;
  if (!key) return false;
  const index = Number(input.closest("[data-position]").dataset.position);
  if (key === "type") {
    s.slots[index] = input.value
      ? { type: input.value, level: 1, modules: {} }
      : null;
    return true;
  }
  const slot = s.slots[index];
  if (key === "level") {
    slot.level = limitNumber(input.value, 1, g.cap(slot.type));
    input.value = slot.level;
  } else if (input.value) slot.modules[key] = input.value;
  else delete slot.modules[key];
  return key !== "level";
}

function makeSeed(g, s) {
  const placed = s.slots.flatMap((slot, slotIndex) =>
    slot
      ? [
          {
            ...slot,
            slotIndex,
            totalInvest: g.investmentAtLevel(slot.type, slot.level),
          },
        ]
      : [],
  );
  const ids = (list, value) =>
    Object.fromEntries(list.map((id) => [id, value]));
  return {
    name: "Field Guide",
    balance_version: g.BALANCE_VERSION,
    gacha_rules_version: g.GACHA_RULES_VERSION,
    wave: s.wave,
    best_wave: s.wave,
    run_best_wave: s.wave,
    money: s.coins,
    diamonds: s.diamonds,
    placed_towers: placed,
    tower_inventory: {},
    blueprints: ids(Object.keys(g.BLUEPRINTS), s.sheets),
    modules: {
      parts: s.parts,
      stock: ids(Object.keys(g.MODULES), 1),
      offers: [],
    },
    challenge_progress: s.mode === "campaign" ? {} : { [s.mode]: s.wave - 1 },
    skins: {
      unlocked: Object.fromEntries(
        Object.entries(g.SKIN_DATABASE).map(([id, skins]) => [
          id,
          skins.map((k) => k.id),
        ]),
      ),
      equipped: Object.fromEntries(
        Object.entries(g.SKIN_DATABASE).map(([id, skins]) => [
          id,
          skins.some((k) => k.id === s.skin) ? s.skin : "default",
        ]),
      ),
    },
    zombie_skin: { equipped: g.zombieLoadout(ids(g.enemyIds, s.skin)) },
    map_theme: { owned: g.MAP_THEMES, equipped: s.map },
  };
}

// This function is serialized into an opaque-origin frame. All save surfaces
// and locks live only as long as that frame. The game's normal lock-based
// transaction fallback still serializes overlapping operations within a run.
function installStorage(key, seed) {
  const memory = () => {
    const entries = new Map();
    return {
      get length() {
        return entries.size;
      },
      key: (i) => [...entries.keys()][i] ?? null,
      getItem: (k) => entries.get(String(k)) ?? null,
      setItem: (k, v) => entries.set(String(k), String(v)),
      removeItem: (k) => entries.delete(String(k)),
      clear: () => entries.clear(),
    };
  };
  const local = memory(),
    pending = new Map(),
    held = new Set();
  Object.defineProperties(window, {
    localStorage: { value: local },
    sessionStorage: { value: memory() },
    indexedDB: { value: undefined },
  });
  Object.defineProperty(navigator, "locks", {
    value: {
      request(name, fn) {
        const prior = pending.get(name) || Promise.resolve();
        const current = prior
          .catch(() => {})
          .then(async () => {
            held.add(name);
            try {
              return await fn({ name });
            } finally {
              held.delete(name);
            }
          });
        pending.set(name, current);
        const cleanup = () => {
          if (pending.get(name) === current) pending.delete(name);
        };
        current.then(cleanup, cleanup);
        return current;
      },
      async query() {
        return { held: [...held].map((name) => ({ name })), pending: [] };
      },
    },
  });
  local.setItem(key, JSON.stringify(seed));
}

// Runs inside the frame, after the upstream HTML and ephemeral save are ready.
async function bootBattle({ root, mode, team, token, origin }) {
  const notify = (state, detail = "") =>
    parent.postMessage({ kind: "zvt-guide-run", token, state, detail }, origin);
  async function until(read) {
    const end = performance.now() + 45000;
    while (performance.now() < end) {
      const result = read();
      if (result) return result;
      await new Promise((done) => setTimeout(done, 80));
    }
    throw Error("เกมยังเปิดสนามไม่สำเร็จ ลองเปิดสนามอีกครั้ง");
  }
  try {
    const { init } = await import(root + "scr/main.js");
    await init();
    if (mode === "campaign") document.getElementById("deployBtn").click();
    else {
      document.getElementById("openChallengeBtn").click();
      (
        await until(() =>
          [...document.querySelectorAll("[data-play]")].find(
            (b) => b.dataset.play === mode && !b.disabled,
          ),
        )
      ).click();
    }
    await until(() => document.body.dataset.view === "battle");
    if (mode !== "campaign") {
      const [{ api }, { applyFullGameData }, { updateUI }] = await Promise.all([
        import(root + "scr/systems/api.js"),
        import(root + "scr/systems/saveSystem.js"),
        import(root + "scr/ui/hud.js"),
      ]);
      for (const t of team) {
        const result = await api.placeTower(t.type, t.slotIndex);
        applyFullGameData(result.state);
      }
      updateUI();
    }
    notify("ready");
  } catch (error) {
    notify("error", error.message);
  }
}

const scriptData = (value) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
export async function sessionDocument(g, s, token, signal) {
  const root = new URL(g.root, location.origin).href;
  const res = await fetch(root + "index.html", { signal });
  if (!res.ok) throw Error("โหลดหน้าสนามของเกมไม่สำเร็จ");
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  const original = doc.querySelector(
    'script[type="module"][src$="scr/boot.js"]',
  );
  if (!original) throw Error("เกมรุ่นนี้เปลี่ยนจุดเริ่มต้นสนาม");
  const base = doc.createElement("base");
  base.href = root;
  const seed = makeSeed(g, s);
  const team = seed.placed_towers;
  // Native challenges borrow only unassigned inventory in saved-team builds.
  // Seed the disposable campaign with free stock, then let the native challenge
  // API place the requested roster (also works with pre-team revisions).
  if (s.mode !== "campaign") {
    seed.placed_towers = [];
    for (const tower of team)
      seed.tower_inventory[tower.type] = (seed.tower_inventory[tower.type] || 0) + 1;
  }
  const storage = doc.createElement("script");
  storage.textContent =
    "(" +
    installStorage.toString() +
    ")(" +
    scriptData(g.ROW_KEY) +
    "," +
    scriptData(seed) +
    ");window.guideStorageReady=true;";
  doc.head.prepend(base, storage);
  const boot = doc.createElement("script");
  boot.type = "module";
  const config = {
    root,
    mode: s.mode,
    team,
    token,
    origin: location.origin,
  };
  boot.textContent =
    "if(window.guideStorageReady){(" +
    bootBattle.toString() +
    ")(" +
    scriptData(config) +
    ")}else{parent.postMessage(" +
    scriptData({
      kind: "zvt-guide-run",
      token,
      state: "error",
      detail: "เบราว์เซอร์เปิดเซฟชั่วคราวไม่ได้",
    }) +
    "," +
    scriptData(location.origin) +
    ")}";
  original.replaceWith(boot);
  return "<!doctype html>" + doc.documentElement.outerHTML;
}
