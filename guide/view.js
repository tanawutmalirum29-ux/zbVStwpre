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
export function portrait(g, category, id) {
  if (category === "tower") {
    const base = g.baseOf(id);
    if (g.BLUEPRINTS[base])
      return (
        '<img class="tower-art" src="' +
        esc(g.blueprintArt(base)) +
        '" alt="" loading="lazy">'
      );
    return '<span class="no-art" aria-hidden="true">⌖</span>';
  }
  const art = g.ZOMBIE_ART[id];
  if (!art) return "";
  return (
    '<span aria-hidden="true" class="enemy-art" style="--row:' +
    Math.floor(art.row / 4) +
    ";--col:" +
    (art.row % 4) +
    ";--atlas:url(" +
    g.root +
    'assets/art/outpost-zombies.webp)"></span>'
  );
}
const icons = {
  home: "M3 10 12 3l9 7 M5 9v12h5v-7h4v7h5V9",
  waves: "M3 18h4v-4h5V9h5V5h4",
  towers: "M5 21h14 M7 18l2-8h6l2 8z M8 10V6h8v4 M12 6V2",
  enemies: "M5 17v-7a7 7 0 0 1 14 0v7l-3-1-2 3-2-2-2 2-2-3z M8 11h2 M14 11h2",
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
export const info = (label, value) =>
  '<div class="stat"><small>' +
  esc(label) +
  "</small><strong>" +
  esc(value) +
  "</strong></div>";
export function unitLink(g, kind, id) {
  const text =
    kind === "tower" ? g.towerName(id) : g.ENEMY_BASE[id]?.name || id;
  return (
    '<button class="inline" data-' +
    kind +
    '="' +
    esc(id) +
    '">' +
    esc(text) +
    "</button>"
  );
}
