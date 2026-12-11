export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const fmt = (number) =>
  new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 }).format(number);
export const option = (value, label, selected = "") =>
  '<option value="' +
  esc(value) +
  '"' +
  (String(value) === String(selected) ? " selected" : "") +
  ">" +
  esc(label) +
  "</option>";
export const waveLink = (w) =>
  '<a class="chip" href="#waves/' + w + '">ด่าน ' + fmt(w) + "</a>";
export const cash = (r) =>
  [r.money && fmt(r.money) + " เหรียญ", r.diamonds && fmt(r.diamonds) + " เพชร"]
    .filter(Boolean)
    .join(" · ") || "—";
// Use the game's renderer and exact revision, not a blueprint in place of a unit.
export function portrait(g, category, id, skin = "default") {
  const available = category === "tower"
    ? g.SKIN_DATABASE[id]?.some(s => s.id === skin)
    : g.zombieSkinsFor(id).includes(skin);
  const requested = skin;
  if (!available) skin = "default";
  const hint = requested === skin ? "" : ' title="สกินนี้ไม่มีสำหรับตัวละครนี้ · ใช้สกินปกติ"';
  return `<canvas class="game-portrait" width="128" height="128" data-portrait="${esc(category)}" data-unit="${esc(id)}" data-skin="${esc(skin)}" data-art-state="loading" aria-hidden="true"${hint}></canvas>`;
}
const cache = new WeakMap();
async function renderPortrait(g, kind, id, skin) {
  let images = cache.get(g);
  if (!images) cache.set(g, images = new Map());
  const key = [kind,id,skin].join("/");
  if (!images.has(key)) {
    const job = (async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext("2d");
      if (kind === "tower") {
        await g.loadTowerSprites(skin);
        const tower = new g.Tower(0, 0, id);
        ctx.translate(64, 64);
        ctx.scale(1.85, 1.85);
        // Obsidian is an intentional native procedural skin.
        if (skin !== "obsidian" && !g.towerAtlasReady(id, skin))
          throw Error("Current tower artwork unavailable");
        g.drawTowerUnit(ctx, tower, -.32, skin);
      } else {
        await g.loadZombieSprites(skin);
        const cfg = g.ENEMY_BASE[id];
        if (!g.drawOutpostZombie(ctx, {
          preview: true, subtype: id, isBoss: id.startsWith("boss_"),
          x: 64, y: 64, moveType: cfg.type, attackMode: cfg.attackMode,
          hp: 1, maxHp: 1, aimAngle: Math.PI, animTime: 0,
        }, id, skin)) throw Error("Current zombie artwork unavailable");
      }
      return canvas;
    })();
    images.set(key, job);
    job.catch(() => images.delete(key));
  }
  return images.get(key);
}
export function hydratePortraits(g, scope = document) {
  for (const canvas of scope.querySelectorAll('canvas[data-portrait][data-art-state="loading"]')) {
    canvas.dataset.artState = "drawing";
    const { portrait: kind, unit: id, skin } = canvas.dataset;
    renderPortrait(g, kind, id, skin).then(image => {
      if (!canvas.isConnected) return;
      canvas.getContext("2d").drawImage(image, 0, 0);
      canvas.dataset.artState = "ready";
    }, () => {
      if (!canvas.isConnected) return;
      canvas.dataset.artState = "error";
      canvas.title = "โหลดภาพเกมไม่ได้";
      canvas.removeAttribute("aria-hidden");
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", canvas.title);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#67584c";
      ctx.font = "bold 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("โหลดภาพ", 64, 58);
      ctx.fillText("ไม่ได้", 64, 83);
    });
  }
}
export const gameIcon = (g, name) => g.icon(name);
export const imageArt = (src, cls = "", alt = "") =>
  `<img class="game-image ${esc(cls)}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
export const blueprintArt = (g, id) => imageArt(g.blueprintArt(g.baseOf(id)), "blueprint-art");
export const moduleArt = (g, id) => imageArt(g.root + "assets/art/modules/" + id + ".webp", "mod-art");
export function rankArt(g, rank) {
  // Same sprite coordinates as the game's rank badge: winged rainbow
  // stars occupy the final three rows of the original 5 x 6 atlas.
  const count = rank.tier === "rainbow" ? rank.stars + 2 : rank.stars;
  const row = rank.tier === "rainbow" ? count : ({gold:0,blue:1,purple:2})[rank.tier] ?? 0;
  return `<span class="rank-visual">${imageArt(g.root + "assets/art/ranks/" + rank.insignia + ".png","rank-art")}<span class="guide-rank-stars" aria-hidden="true" style="--rank-count:${count};--rank-row:${row};--rank-sheet:url('${esc(g.root)}assets/art/ranks/rank-stars.png')"></span></span>`;
}
export const rewardArt = (g, r, challenge = false) => {
  const items = [
    r.money && `<span>${gameIcon(g, challenge ? "challenge-coin" : "coin")} ${fmt(r.money)} เหรียญ</span>`,
    r.diamonds && `<span>${gameIcon(g, challenge ? "challenge-gem" : "gem")} ${fmt(r.diamonds)} เพชร</span>`,
  ].filter(Boolean);
  return items.length ? '<span class="reward-art">' + items.join("") + '</span>' : "—";
};
export const skinGallery = (g, kind, id) => {
  const skins = kind === "tower" ? g.SKIN_DATABASE[id] : g.zombieSkinsFor(id).map(id => ({id, name: id === "default" ? "ฐานป่าสน" : id === "Songkran" ? "สงกรานต์" : id}));
  return '<h3>สกินในเกม</h3><div class="skin-gallery">' + skins.map(s =>
    `<div class="skin-sample">${portrait(g,kind,id,s.id)}<small>${esc(s.name)}</small></div>`
  ).join("") + '</div>';
};
const icons = {
  home: "M3 10 12 3l9 7 M5 9v12h5v-7h4v7h5V9",
  waves: "M3 18h4v-4h5V9h5V5h4",
  towers: "M5 21h14 M7 18l2-8h6l2 8z M8 10V6h8v4 M12 6V2",
  enemies: "M5 17v-7a7 7 0 0 1 14 0v7l-3-1-2 3-2-2-2 2-2-3z M8 11h2 M14 11h2",
  acquire: "M3 12h18 M12 3v18 M5 5h14v14H5z",
  drops: "M3 7l9-4 9 4-9 5z M3 7v10l9 5 9-5V7 M12 12v10",
  lab: "M9 3h6 M10 3v6L4 19q0 2 2 2h12q2 0 2-2l-6-10V3 M7 15h10",
  rewards:
    "M4 8h16v4H4z M6 12v9h12v-9 M12 8v13 M12 8C2 9 5 0 9 4l3 4c10 1 7-8 3-4z",
  search: "M15 15l6 6 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  right: "m9 5 7 7-7 7",
  arrow: "M4 12h16 m-7-7 7 7-7 7",
};
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  icons[name] +
  '"/></svg>';
export const sections = {
  home: ["ภาพรวม", "Field Guide"],
  waves: ["ด่านและบอส", "Waves"],
  towers: ["ป้อมปืน", "Towers"],
  enemies: ["ศัตรู", "Enemies"],
  acquire: ["แหล่งรับป้อม", "Acquisition"],
  drops: ["ของดรอป", "Loot"],
  rewards: ["รางวัลและภารกิจ", "Rewards"],
  lab: ["สนามทดสอบ", "Sandbox"],
};
export function title(tag, heading, description = "") {
  return (
    '<header class="section-title"><div class="kicker">' +
    esc(tag) +
    "</div><h1>" +
    esc(heading) +
    "</h1>" +
    (description ? "<p>" + esc(description) + "</p>" : "") +
    "</header>"
  );
}
export const info = (label, value, symbol = "") =>
  '<div class="stat"><small>' +
  symbol + (symbol ? " " : "") + esc(label) +
  "</small><strong>" +
  esc(value) +
  "</strong></div>";
export function unitLink(g, kind, id, blueprint = false) {
  const text = kind === "tower" ? g.towerName(id) : g.ENEMY_BASE[id]?.name || id;
  return '<button class="inline illustrated-link" data-' + kind + '="' +
    esc(id) + '">' + (blueprint ? blueprintArt(g, id) : portrait(g, kind, id)) +
    '<span>' + esc(text) + '</span></button>';
}
