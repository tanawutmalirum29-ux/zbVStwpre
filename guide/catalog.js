import { waveDetails, statsAt, limitNumber } from "./game.js";
import {
  esc,
  fmt,
  icon,
  option,
  waveLink,
  title,
  info,
  portrait,
  unitLink, gameIcon, imageArt, blueprintArt, moduleArt, rewardArt, skinGallery, rankArt,
} from "./view.js";

const waveForm = (
  wave = "",
  mode = "",
) => `<form class="wave-form" data-wave-form>
  <label>เลขด่าน<input type="number" name="wave" min="1" max="99999" value="${esc(wave)}" placeholder="เช่น 60" required></label>
  ${mode && '<label>โหมด<select name="mode">' + mode + "</select></label>"}
  <button class="primary">ดูข้อมูลด่าน ${icon("arrow")}</button></form>`;

export function home(g) {
  const links = [
    [
      "towers",
      "ป้อมปืน",
      g.towerIds.length,
      "ชนิดและร่างอีโว",
      null,
    ],
    ["enemies", "ศัตรู", g.enemyIds.length, "ชนิดในสนาม"],
    [
      "drops",
      "พิมพ์เขียว",
      Object.keys(g.BLUEPRINTS).length,
      "แบบสำหรับสร้างป้อม",
      g.root + "assets/art/supply-crate.webp",
    ],
  ];
  return `<header class="section-title home-title"><div class="kicker">ZOMBIES VS TOWERS</div><h1>สารานุกรมภาคสนาม<span>.</span></h1>
    <p>ค้นข้อมูลจากเกมจริง แล้วนำทีมลงทดสอบในด่านที่เลือก</p></header>
    <section class="hero" style="--cover:url('${g.root}assets/art/outpost.webp')"><div class="hero-copy"><div class="hero-label">${icon("waves")} สำรวจด่าน</div>
    <h2>ด่านนี้เจออะไร?</h2><p>ดูศัตรู บอส ของดรอป และสิ่งที่จะปลดล็อกต่อไป</p>${waveForm()}</div></section>
    <div class="section-line"><h2>เปิดพจนานุกรม</h2><form class="quick-search" data-search-form>${icon("search")}<input name="q" type="search" aria-label="ค้นหาทุกหมวด" placeholder="ค้นชื่อป้อม ศัตรู หรือไอเทม"><button aria-label="ค้นหา">↵</button></form></div>
    <div class="categories">${links.map(([key, name, count, unit, art]) => `<a class="category" href="#${key}"><div class="category-art ${key}">${art ? '<img alt="" src="' + esc(art) + '">' : key === "towers" ? portrait(g, "tower", g.towerIds[0]) : portrait(g, "enemy", g.ENEMY_BASE.boss_ground ? "boss_ground" : g.enemyIds[0])}</div><div><h3>${name}</h3><p><b>${count}</b> ${unit}</p></div><span>${icon("right")}</span></a>`).join("")}</div>
    <a class="lab-banner" href="#lab"><span class="lab-symbol">${icon("lab")}</span><span><strong>สนามทดสอบแอดมิน</strong><small>เลือกโหมด จัดทีม ปรับเลเวล แล้วลงเล่นด้วยเซฟทดลอง</small></span>${icon("arrow")}</a>`;
}

const modeOptions = (g, selected) =>
  option("campaign", "แคมเปญ", selected) +
  Object.entries(g.CHALLENGES)
    .map(([key, c]) => option(key, c.name, selected))
    .join("");
export { modeOptions };
const enemyType = (g) => (g.type === "air" ? "อากาศ" : "พื้นดิน");
const matches = (query, ...values) =>
  values.some((value) =>
    String(value ?? "")
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
const nothing = '<p class="empty">ไม่พบรายการที่ตรงกับคำค้น</p>';
export function searchBox(q, extra = "") {
  return `<div class="filters"><label class="search">${icon("search")}<input id="filter" type="search" placeholder="พิมพ์ชื่อไทย อังกฤษ หรือรหัส" aria-label="ค้นหารายการ" value="${esc(q)}"></label>${extra}</div>`;
}
export function card(g, kind, id) {
  const tower = kind === "tower";
  const name = tower ? g.towerName(id) : g.ENEMY_BASE[id].name;
  const note = tower
    ? g.roleInfo(id)[0]
    : enemyType(g.ENEMY_BASE[id]) +
      " · พบด่าน " +
      (g.firstSeen[id] || g.ENEMY_BASE[id].unlockWave);
  return `<button class="unit-card" data-${kind}="${esc(id)}"><span class="tile ${kind}">${portrait(g, kind, id)}</span><span><b>${esc(name)}</b><small>${esc(note)}</small></span>${icon("right")}</button>`;
}
const rows = (headers, body) =>
  `<div class="table-wrap" tabindex="0" role="region" aria-label="ตาราง ${esc(headers.join(" / "))}"><table><thead><tr>${headers.map((h) => '<th scope="col">' + esc(h) + "</th>").join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
const dropRow = (g, id, source) =>
  `<tr><td>${unitLink(g, "tower", id, true)}</td><td>${unitLink(g, "enemy", source.enemy)}</td><td>${waveLink(source.from)} <small>${esc(g.sourceSchedule(source))}</small></td><td class="num">${fmt(source.percent)}%</td></tr>`;

export function catalog(g, page, q = "", filter = "") {
  const labels = {
    towers: [
      "TOWERS",
      "ป้อมปืน",
      "เปิดดูพลังตามเลเวล เป้าหมาย สูตรสร้าง และเส้นทางอีโว",
    ],
    enemies: [
      "BESTIARY",
      "ศัตรู",
      "ตรวจด่านที่พบ วิธีโจมตี และพิมพ์เขียวที่ศัตรูแต่ละชนิดทิ้ง",
    ],
    drops: [
      "LOOT TABLE",
      "ของดรอป",
      "โอกาสต่อการกำจัดศัตรูหนึ่งตัวในแคมเปญ ดรอปได้สูงสุดหนึ่งแผ่นต่อตัว",
    ],
    search: [
      "SEARCH",
      "ผลการค้นหา",
      "ค้นข้ามหมวดป้อม ศัตรู พิมพ์เขียว และโมดูล",
    ],
  };
  const filters =
    page === "towers"
      ? [
          ["", "ทุกร่าง"],
          ["base", "ร่างปกติ"],
          ["evo", "ร่างอีโว"],
        ]
      : page === "enemies"
        ? [
            ["", "ทุกประเภท"],
            ["ground", "พื้นดิน"],
            ["air", "อากาศ"],
          ]
        : [];
  const dropdown = filters.length
    ? '<select id="kind-filter" aria-label="กรองประเภท">' +
      filters.map(([id, label]) => option(id, label, filter)).join("") +
      "</select>"
    : "";
  return (
    title(...labels[page]) +
    searchBox(q, dropdown) +
    '<div id="results">' +
    catalogResults(g, page, q, filter) +
    "</div>"
  );
}

export function catalogResults(g, page, q, filter = "") {
  const towers = g.towerIds.filter(
    (id) =>
      matches(q, id, g.towerName(id), ...g.roleInfo(id)) &&
      (filter === "evo"
        ? id !== g.baseOf(id)
        : filter !== "base" || id === g.baseOf(id)),
  );
  const enemies = g.enemyIds.filter(
    (id) =>
      matches(q, id, g.ENEMY_BASE[id].name, enemyType(g.ENEMY_BASE[id])) &&
      (!filter || g.ENEMY_BASE[id].type === filter),
  );
  const cards = (ids, kind) =>
    '<div class="card-grid">' +
    ids.map((id) => card(g, kind, id)).join("") +
    "</div>";
  if (page === "towers")
    return towers.length ? cards(towers, "tower") : nothing;
  if (page === "enemies")
    return enemies.length ? cards(enemies, "enemy") : nothing;
  const sources = Object.entries(g.BLUEPRINTS)
    .flatMap(([id, recipe]) =>
      recipe.sources
        .filter((s) =>
          matches(q, id, g.towerName(id), s.enemy, g.ENEMY_BASE[s.enemy].name),
        )
        .map((s) => [id, s]),
    )
    .sort((a, b) => a[1].from - b[1].from);
  const dropTable = sources.length
    ? rows(
        ["พิมพ์เขียว", "ศัตรูที่ทิ้ง", "เริ่มดรอป / รอบที่พบ", "โอกาส"],
        sources.map(([id, s]) => dropRow(g, id, s)).join(""),
      )
    : "";
  if (page === "drops") return dropTable || nothing;
  const mods = Object.entries(g.MODULES).filter(([id, m]) =>
    matches(q, id, m.name, m.effect),
  );
  return (
    [
      towers.length ? "<h2>ป้อมปืน</h2>" + cards(towers, "tower") : "",
      enemies.length ? "<h2>ศัตรู</h2>" + cards(enemies, "enemy") : "",
      dropTable ? "<h2>พิมพ์เขียว</h2>" + dropTable : "",
      mods.length ? "<h2>โมดูล</h2>" + moduleCards(g, mods) : "",
    ].join("") || nothing
  );
}

export function waves(g, wave, mode) {
  const d = waveDetails(g, wave, mode);
  const next = Math.min(
    ...Object.values(g.firstSeen).filter((w) => w > wave),
    ...Object.values(g.BLUEPRINTS)
      .map((r) => r.firstWave)
      .filter((w) => w > wave),
  );
  const groups = d.roster
    .map(
      (z) =>
        `<tr><td><span class="unit-cell"><span>${unitLink(g, "enemy", z.key)}<small>${z.isBoss ? "บอส" : enemyType(z)}${!d.mission && g.SCOUT_WAVES[wave]?.key === z.key ? " · หน่วยลาดตระเวน" : ""}${z.spawnAt != null ? " · วินาทีที่ " + fmt(z.spawnAt) : ""}</small></span></span></td><td>${fmt(z.count)}</td><td>${fmt(z.hp)}</td><td>${fmt(z.damage)}</td><td>${fmt(z.armor || 0)}</td><td><span class="reward-art">${gameIcon(g,d.mission?"challenge-coin":"coin")} ${fmt(z.coins[0])}–${fmt(z.coins[1])}</span></td><td>${z.drops.map((s) => '<span class="drop-item">' + unitLink(g, "tower", s.type, true) + " " + fmt(s.percent) + "%</span>").join("") || "—"}</td></tr>`,
    )
    .join("");
  const reward = d.mission
    ? rewardArt(g, { money: d.mission.rewardMoney, diamonds: d.mission.rewardDiamonds }, true)
    : d.milestone
      ? rewardArt(g, { money: d.milestone.gold, diamonds: d.milestone.firstDiamonds })
      : gameIcon(g,"coin") + " เหรียญและพิมพ์เขียวจากศัตรู";
  const notes = [];
  if (d.mission)
    notes.push(
      esc(d.mission.description),
      "โหมดท้าทายให้เหรียญจากศัตรูและรางวัลผ่านเลเวล พิมพ์เขียวดรอปในแคมเปญ",
    );
  else {
    if (d.milestone?.tower)
      notes.push(
        "ป้อมเสบียง " +
          unitLink(g,"tower",d.milestone.tower) +
          (d.milestone.tower === "sharpshooter1"
            ? " หากยังขาดป้อมยิงอากาศระยะไกล"
            : ""),
      );
    if (g.HEALER_SUPPLY_MILESTONES.includes(wave))
      notes.push("ผ่านครั้งแรกได้รับ " + unitLink(g,"tower","healer") + " 1 ตัว");
    if (d.repeat?.repeatDiamonds)
      notes.push("ผ่านบอสซ้ำ " + rewardArt(g,{diamonds:d.repeat.repeatDiamonds}));
    if (wave % 10 === 0)
      notes.push(
        moduleArt(g,"parts") + " ชิ้นส่วนโมดูล " +
          g.MODULE_COST.firstBoss +
          " ชิ้นเมื่อผ่านครั้งแรก / " +
          g.MODULE_COST.repeatBoss +
          " ชิ้นเมื่อผ่านซ้ำ",
      );
  }
  const nextNames = Number.isFinite(next)
    ? [
        ...g.enemyIds
          .filter((id) => g.firstSeen[id] === next)
          .map((id) => unitLink(g,"enemy",id)),
        ...Object.keys(g.BLUEPRINTS)
          .filter((id) => g.BLUEPRINTS[id].firstWave === next)
          .map((id) => unitLink(g,"tower",id,true)),
      ]
    : [];
  const path = "#waves/" + wave + "/" + mode;
  return (
    title(
      "WAVE INTEL",
      "ด่านและบอส",
      "ตรวจรายชื่อศัตรู ค่าพลังต่อหนึ่งตัว และโอกาสดรอปก่อนจัดทีม",
    ) +
    waveForm(wave, modeOptions(g, mode)) +
    `<div class="wave-head"><h2>ด่าน ${fmt(wave)} <small>${d.mission ? esc(d.mission.name) : "แคมเปญ"}</small></h2><div class="stepper">${wave > 1 ? '<a aria-label="ด่านก่อนหน้า" href="' + path.replace("/" + wave + "/", "/" + (wave - 1) + "/") + '">←</a>' : ""}${wave < 99999 ? '<a aria-label="ด่านถัดไป" href="#waves/' + (wave + 1) + "/" + mode + '">→</a>' : ""}</div></div>
    <div class="stats">${info("ศัตรูทั้งหมด", fmt(d.count) + " ตัว", gameIcon(g,"skull"))}${info("ชนิดศัตรู", d.roster.length + " ชนิด", gameIcon(g,"target"))}<div class="stat"><small>${gameIcon(g,"gift")} รางวัลผ่านด่าน</small><strong>${reward}</strong></div></div>
    ${notes.length ? '<p class="note">' + notes.join(" · ") + "</p>" : ""}
    ${rows(["ศัตรู", "จำนวน", "HP", "ดาเมจ", "เกราะ", "เหรียญ/ตัว¹", "พิมพ์เขียว/ตัว"], groups)}<p class="caption">¹ ช่วงเหรียญก่อนโบนัส Prestige</p>
    <div class="next-box"><div><h3>หลังด่านนี้</h3><p>${!d.mission && nextNames.length ? "พบครั้งแรกในด่าน " + waveLink(next) + " · " + nextNames.join(" ") : "ดูชุดศัตรูและรางวัลของด่านถัดไป"}</p></div><a class="primary" href="#lab/${wave}/${mode}">ทดลองทีมด่านนี้ ${icon("arrow")}</a></div>`
  );
}

function moduleCards(g, entries) {
  return (
    '<div class="card-grid">' +
    entries
      .map(
        ([id, m]) =>
          `<div class="unit-card">${moduleArt(g,id)}<span><b>${esc(m.name)}</b><small>${esc(m.effect)}</small></span></div>`,
      )
      .join("") +
    "</div>"
  );
}
export function rewards(g) {
  const groups = (name, arr) =>
    `<details class="fold"><summary>${name} <span>${arr.length}</span></summary>${rows(["ชื่อ", "เงื่อนไข", "รางวัล"], arr.map((x) => "<tr><td>" + gameIcon(g, ({kill:"skull",wave:"rank",craft:"turret",money:"coin",boss:"heavy"})[x.type] || "trophy") + " " + esc(x.name) + "</td><td>" + esc(x.desc) + "</td><td>" + rewardArt(g,x.reward) + "</td></tr>").join(""))}</details>`;
  const ranks = g.getPlayerRankCatalog({ level: 1, exp: 0 });
  return (
    title(
      "REWARDS",
      "รางวัลและภารกิจ",
      "ตรวจเงื่อนไขรับไอเทม รางวัลรายวัน และความก้าวหน้าของผู้เล่น",
    ) +
    '<h2>โมดูลป้อม</h2><p class="muted reward-art">' + moduleArt(g,"parts") + ' ผ่านบอสแคมเปญเพื่อรับชิ้นส่วน · สร้างด้วย ' +
    g.MODULE_COST.craft +
    " ชิ้น / แยกได้ " +
    g.MODULE_COST.salvage +
    " ชิ้น</p>" +
    moduleCards(g, Object.entries(g.MODULES)) +
    '<h2>โหมดท้าทาย</h2><div class="mission-grid">' +
    Object.keys(g.CHALLENGES)
      .map((id) => {
        const m = g.getChallengeDefinition(id, 1);
        return (
          '<a class="mission" href="#waves/1/' +
          esc(id) +
          '"><span class="mission-unit">' + portrait(g,"enemy",m.specialist) + '</span><b>' +
          esc(m.name) +
          "</b><small>" +
          esc(m.description) +
          "</small>" +
          icon("arrow") +
          "</a>"
        );
      })
      .join("") +
    "</div>" +
    '<h2>รางวัลผู้เล่น</h2><details class="fold" open><summary>เช็กอินรายวัน</summary><div class="days">' +
    g.DAILY_LOGIN_REWARDS.map(
      (r) =>
        "<div><small>วันที่ " +
        r.day +
        "</small><b>" +
        rewardArt(g,r) +
        "</b></div>",
    ).join("") +
    "</div></details>" +
    groups("ภารกิจประจำวัน", g.DAILY_QUEST_POOL) +
    groups("ความสำเร็จ", g.ACHIEVEMENTS) +
    '<details class="fold"><summary>ยศผู้เล่น <span>' +
    ranks.length +
    "</span></summary>" +
    rows(
      ["ยศ", "EXP สะสม"],
      ranks
        .map(
          (r) =>
            "<tr><td>" +
            rankArt(g,r) + " " + esc(r.label) +
            "</td><td>" +
            fmt(r.requiredExp) +
            "</td></tr>",
        )
        .join(""),
    ) +
    "</details>"
  );
}

export function detail(g, kind, id, level = 1) {
  if (kind === "tower") {
    const cfg = g.TOWER_TYPES[id],
      base = g.baseOf(id),
      recipe = g.BLUEPRINTS[base];
    level = limitNumber(level, 1, g.cap(id));
    const stats = statsAt(g, id, level),
      power = g.towerPowerStat(cfg, stats),
      evo = g.EVOLVE_TREE[id];
    const special = g.specialDescription(id, level, stats.damage);
    return `<div class="detail-heading"><span class="tile tower">${portrait(g, kind, id)}</span><div><small>TOWER / ${esc(id)}</small><h2>${esc(g.towerName(id))}</h2></div></div><p>${esc(g.roleInfo(id).join(" · "))}</p>
    <label class="level">เลเวลป้อม <input id="tower-level" type="number" min="1" max="${g.cap(id)}" value="${level}"> / ${g.cap(id)}</label>
    <div class="stats">${info("HP", fmt(stats.maxHp), gameIcon(g,"heart"))}${info(power.label, power.value, gameIcon(g,power.symbol))}${info("ระยะ", fmt(stats.range), gameIcon(g,"range"))}${info("คูลดาวน์", fmt(stats.cooldownMax) + " วิ", gameIcon(g,"timer"))}${info("เป้าหมาย", g.targetLabel[cfg.target], gameIcon(g,"target"))}${info("อัปเลเวลถัดไป", level === g.cap(id) ? "เต็มแล้ว" : fmt(g.upgradePrice(id, level)) + " เหรียญ",gameIcon(g,"coin"))}</div>
    ${special ? '<p class="note">' + esc(special) + "</p>" : ""}${evo ? "<h3>อีโวถัดไป</h3><p>" + unitLink(g, kind, evo.next) + " · ใช้ " + fmt(evo.need) + " ตัว</p>" : ""}
    ${id !== base ? "<h3>สร้างจากร่างพื้นฐาน</h3>" + unitLink(g, kind, base) : recipe ? "<h3>สร้างจากพิมพ์เขียว</h3><p class='blueprint-recipe'>" + blueprintArt(g,base) + fmt(recipe.sheets) + " แผ่น · " + gameIcon(g,"gem") + fmt(recipe.diamonds) + " เพชร · " + esc(g.BLUEPRINT_TIERS[recipe.tier]) + "</p>" + rows(["ศัตรูที่ทิ้ง", "ด่านที่มีสิทธิ์", "โอกาส/ตัว"], recipe.sources.map((s) => "<tr><td>" + unitLink(g, "enemy", s.enemy) + "</td><td>" + waveLink(s.from) + "<small>" + esc(g.sourceSchedule(s)) + "</small></td><td>" + fmt(s.percent) + "%</td></tr>").join("")) : ""}${skinGallery(g,kind,id)}`;
  }
  const enemy = g.ENEMY_BASE[id],
    first = g.firstSeen[id] || enemy.unlockWave,
    group = g.waveRoster(first).find((z) => z.key === id);
  const attack = g.zombieAttackProfile(enemy.attackMode);
  const sources = Object.entries(g.BLUEPRINTS).flatMap(([type, r]) =>
    r.sources.filter((s) => s.enemy === id).map((s) => dropRow(g, type, s)),
  );
  const ability =
    group?.isBoss && g.BOSS_ROAR
      ? "คำราม " +
        g.BOSS_ROAR.pulses +
        " ครั้งต่อรอบ ทุก " +
        g.BOSS_ROAR.interval +
        " วินาที รัศมี " +
        g.BOSS_ROAR.radius
      : id === "brute_ground" && g.BRUTE_POISON
        ? "เมื่อตายจะระเบิดรัศมี " +
          g.BRUTE_POISON.radius +
          " และทิ้งบ่อพิษ " +
          g.BRUTE_POISON.poolSeconds +
          " วินาที พิษทำดาเมจทุก " +
          g.BRUTE_POISON.tickSeconds +
          " วินาที"
        : "";
  return `<div class="detail-heading"><span class="tile enemy">${portrait(g, kind, id)}</span><div><small>ENEMY / ${esc(id)}</small><h2>${esc(enemy.name)}</h2></div></div><p>${enemyType(enemy)} · พบครั้งแรก ${waveLink(first)} · ปลดล็อกตามตารางหลัก ${waveLink(enemy.unlockWave)}</p>
    <div class="stats">${info("HP ที่พบครั้งแรก", fmt(group?.hp || enemy.baseHp),gameIcon(g,"heart"))}${info("ระยะโจมตี", fmt(attack.range),gameIcon(g,"range"))}${info("คูลดาวน์", fmt(attack.cooldown) + " วิ",gameIcon(g,"timer"))}</div>
    ${ability ? '<p class="note">' + esc(ability) + "</p>" : ""}<h3>พิมพ์เขียวที่ดรอป</h3>${sources.length ? rows(["พิมพ์เขียว", "ศัตรู", "ด่าน", "โอกาส"], sources.join("")) : "<p>ไม่มีพิมพ์เขียวในตารางของเกม</p>"}
    ${skinGallery(g,kind,id)}<a class="primary" href="#lab/${first}/campaign">ทดสอบด่านที่พบครั้งแรก ${icon("arrow")}</a>`;
}
