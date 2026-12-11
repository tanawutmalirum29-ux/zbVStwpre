import { waveDetails, statsAt, limitNumber } from "./game.js";
import { towerSources, campaignRewards, earliestSourceWave } from "./progression.js";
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
    ["acquire", "แหล่งรับป้อม", g.towerIds.length, "ทุกวิธีได้รับ", g.root+"assets/art/supply-crate.webp"],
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
    acquire: [
      "ACQUISITION",
      "แหล่งรับป้อมทั้งหมด",
      "ดูของแจก ป้อมฟรี สูตรสร้างจากพิมพ์เขียว และเงื่อนไขอีโวทุกชนิด",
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
    page === "acquire"
      ? [["","ทุกวิธี"],["direct","ป้อมแจก"],["craft","สร้างจากพิมพ์เขียว"],["evo","อีโว"]]
      : page === "towers"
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
  if (page === "acquire") return acquisitionResults(g,q,filter);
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


function verifiedNotice(g) {
  return g.progression?.verified ? "" :
    '<p class="note" role="status">เกมรุ่นนี้เปลี่ยนกฎที่ไม่ได้ส่งออกเป็นข้อมูลสาธารณะ จึงยังยืนยันของแจกและการเกิดใหม่ไม่ได้ ข้อมูลพิมพ์เขียวและอีโวด้านล่างยังอ่านจากเกมจริง</p>';
}
const conditions = {
  armor:"ตรวจเพียงครั้งเดียว ถ้ายังไม่มีป้อมในคลังหรือบนสนามที่ยิงพื้นได้และดาเมจพื้นฐานอย่างน้อยเท่าป้อมทหาร",
  air:"ตรวจเพียงครั้งเดียว ถ้ายังไม่มีป้อมยิงอากาศได้ในคลังหรือบนสนาม ได้สิทธิ์สลับป้อมเดิมด้วยป้อมเสบียงด้วย",
  longAir:"เฉพาะเมื่อยังไม่มีป้อมยิงอากาศได้ที่ระยะพื้นฐานอย่างน้อยเท่าป้อมนี้ ทั้งในคลังและบนสนาม",
};
function grantText(g, s) {
  const label=s.timing==="start"?"เริ่มเกมใหม่":s.timing==="reach"?"ไปถึง ":"ผ่านครั้งแรก ";
  const gate=s.timing==="start"?label:label+waveLink(s.wave);
  return gate+" · รับ "+unitLink(g,"tower",s.id)+" "+fmt(s.count)+" ตัว"+(s.condition?"<small>"+esc(g.progression?.savedTeams ? conditions[s.condition].replace("ในคลังหรือบนสนาม", "ในคลังหรือทุกทีม").replace("ทั้งในคลังและบนสนาม", "ทั้งในคลังและทุกทีม") : conditions[s.condition])+"</small>":'<small>รับได้ครั้งเดียว</small>');
}
function gateList(g, entries) {
  return entries.map(s=>'<div class="grant-row">'+grantText(g,s)+'</div>').join("");
}
function recipeSources(g, recipe) {
  return '<div class="source-list">'+recipe.sources.map(s=>{
    const actual=earliestSourceWave(g,s);
    return '<div class="source-row"><div>'+unitLink(g,"enemy",s.enemy)+'<small>'+esc(g.sourceSchedule(s))+(actual!==null&&actual!==s.from?" · พบจริงครั้งแรกที่ "+waveLink(actual):"")+'</small></div><b>'+fmt(s.percent)+'%</b></div>';
  }).join("")+'</div>';
}
function recipeCost(g, id, recipe, count=1) {
  return '<span class="recipe-cost">'+blueprintArt(g,id)+' '+fmt(recipe.sheets*count)+' แผ่น '+gameIcon(g,"gem")+' '+fmt(recipe.diamonds*count)+' เพชร</span>';
}
function towerAcquisition(g,id,compact=false) {
  const s=towerSources(g,id),r=s.recipe;
  let html='<div class="acquisition-methods">';
  if(s.direct.length) html+='<div class="method"><h4>'+gameIcon(g,"gift")+' รับฟรี / เสบียง</h4>'+gateList(g,s.direct)+'</div>';
  if(s.evolution) {
    html+='<div class="method"><h4>'+gameIcon(g,"upgrade")+' อีโวจากร่างพื้นฐาน</h4><p>'+unitLink(g,"tower",s.base)+' × '+fmt(s.evolution.need)+' → '+unitLink(g,"tower",id)+'</p><small>อีโวในคลังใช้ '+fmt(s.evolution.need)+' ตัว หรือใช้ตัวที่วางอยู่ 1 ตัวกับในคลัง '+fmt(s.evolution.need-1)+' ตัว'+(r?' · ถ้าสร้างทุกตัวใช้ '+recipeCost(g,s.base,r,s.evolution.need):"")+'</small>';
    if(!compact) html+='<h4>แหล่งร่างพื้นฐาน</h4>'+gateList(g,(g.progression?.gates||[]).filter(x=>x.id===s.base))+(r?recipeSources(g,r):"");
    html+='</div>';
  } else if(r) {
    html+='<div class="method"><h4>'+gameIcon(g,"turret")+' สร้างที่โรงสร้างป้อม</h4><p>ไปถึง '+waveLink(r.firstWave)+' ขึ้นไป · '+recipeCost(g,id,r)+' / 1 ป้อม</p>'+recipeSources(g,r)+'</div>';
  }
  if(!s.direct.length&&!r&&!s.evolution) html+='<p class="muted">ไม่พบเส้นทางรับป้อมในข้อมูลรุ่นนี้</p>';
  return html+'</div>';
}
function acquisitionResults(g,q,filter) {
  const found=g.towerIds.filter(id=>{
    const s=towerSources(g,id);
    const terms=[id,g.towerName(id),s.base,g.towerName(s.base),...s.direct.map(x=>x.wave+" "+(x.timing==="reach"?"ไปถึง":"แจกฟรี")),...(s.recipe?.sources||[]).flatMap(x=>[x.enemy,g.ENEMY_BASE[x.enemy]?.name])];
    return matches(q,...terms)&&(!filter||(filter==="direct"?s.direct.length:filter==="craft"?s.recipe&&!s.evolution:filter==="evo"?s.evolution:false));
  }).sort((a,b)=>{
    const priority=id=>{const s=towerSources(g,id);return s.direct.length?Math.min(...s.direct.map(x=>x.wave)):s.recipe?.firstWave??99999;};
    return priority(a)-priority(b);
  });
  return verifiedNotice(g)+'<p class="muted">พบ '+found.length+' / '+g.towerIds.length+' ป้อม · พิมพ์เขียวดรอปต่อการฆ่า 1 ตัว ไม่ใช่ป้อมสำเร็จรูป</p>'+
    (found.length?'<div class="acquisition-grid">'+found.map(id=>'<article class="panel acquisition-card" data-acquisition="'+esc(id)+'"><h3>'+unitLink(g,"tower",id)+'</h3>'+towerAcquisition(g,id,false)+'</article>').join("")+'</div>':nothing);
}
function rewardItems(g, r) {
  const parts=[];
  if(r.money||r.diamonds) parts.push(rewardArt(g,r));
  if(r.parts) parts.push('<span class="reward-art">'+moduleArt(g,"parts")+' '+fmt(r.parts)+' ชิ้นส่วนโมดูล</span>');
  if(r.offer) parts.push('<span class="reward-art">'+imageArt(g.root+"assets/art/supply-crate.webp","reward-crate")+' กล่องโมดูล: เลือก 1 จาก 3 แบบ</span>');
  return parts.join(" ")||"ไม่มีโบนัสผ่านด่าน";
}
function unlockedAfterWave(g,wave) {
  const unlocks=[];
  const p=g.progression?.prestige;
  if(p&&wave+1===p.wave) unlocks.push('<p>'+gameIcon(g,"rank")+' ไปถึงด่าน '+fmt(p.wave)+': เปิดสิทธิ์เกิดใหม่ หากไม่อยู่ระหว่างเวฟและไม่อยู่ในสนามท้าทาย</p>');
  const old=g.researchLimit(wave),next=g.researchLimit(wave+1);
  if(next>old) unlocks.push('<p>'+gameIcon(g,"upgrade")+' ปลดล็อกวิจัยป้อมขั้น '+fmt(next)+' · ค่าใช้จ่าย '+rewardArt(g,{money:g.researchCost(next-1)})+' ต่อชนิด · ต้องมีป้อมร่างพื้นฐานหรืออีโวชนิดนั้นก่อน</p>');
  const recipes=Object.entries(g.BLUEPRINTS).filter(([,r])=>r.firstWave===wave+1);
  if(recipes.length) unlocks.push('<p>เปิดสิทธิ์สร้างเมื่อไปถึงด่าน '+fmt(wave+1)+': '+recipes.map(([id])=>unitLink(g,"tower",id,true)).join(" ")+'</p>');
  return unlocks.length?'<h4>สิ่งที่ปลดล็อกหลังผ่านด่านนี้</h4>'+unlocks.join(""):"";
}
function waveRewardPanel(g,d,wave) {
  if(d.mission) return '<section class="panel"><h3>รางวัลเมื่อผ่านเลเวลภารกิจ</h3><p>'+rewardArt(g,{money:d.mission.rewardMoney,diamonds:d.mission.rewardDiamonds})+'</p><p class="muted">ส่งเข้าฐานเมื่อผ่านเลเวล เหรียญจากการฆ่าใช้ในสนามท้าทาย ไม่ได้ส่งกลับฐาน และไม่มีพิมพ์เขียวหรือ EXP จากการฆ่า</p><p>'+esc(d.mission.description)+'</p></section>';
  const x=campaignRewards(g,wave);
  return '<section class="panel wave-rewards"><h3>ผ่านด่าน '+fmt(wave)+' แล้วได้อะไร</h3><div class="reward-comparison"><div class="reward-case"><h4>'+gameIcon(g,"gift")+' ผ่านครั้งแรกตลอดเซฟ</h4><p>'+rewardItems(g,x.first)+'</p>'+gateList(g,x.clear)+'</div><div class="reward-case"><h4>'+gameIcon(g,"timer")+' ผ่านซ้ำ / ฟาร์ม</h4><p>'+rewardItems(g,x.repeat)+'</p><small>ไม่แจกของผ่านครั้งแรกซ้ำ แม้เกิดใหม่</small></div></div>'+
    (x.reach.length?'<h4>หลังผ่านด่านนี้ → ไปถึงด่าน '+fmt(wave+1)+'</h4>'+gateList(g,x.reach):"")+
    unlockedAfterWave(g,wave)+'<p class="muted">ทั้งสองแบบยังได้รับเหรียญ EXP และมีโอกาสดรอปพิมพ์เขียวจากศัตรูที่กำจัดได้ ตามตารางด้านล่าง</p>'+verifiedNotice(g)+'</section>';
}
function researchOverview(g) {
  const steps=[];
  for(let wave=1;wave<=99999&&steps.length<6;wave++) {
    const rank=g.researchLimit(wave+1);
    if(rank<=g.researchLimit(wave)) continue;
    steps.push('<tr><td>'+waveLink(wave)+'</td><td>ขั้น '+fmt(rank)+'</td><td>'+rewardArt(g,{money:g.researchCost(rank-1)})+'</td><td>+'+fmt((g.researchFactor(rank)-1)*100)+'%</td></tr>');
  }
  return '<section class="panel"><h2>'+gameIcon(g,"upgrade")+' วิจัยป้อมระยะยาว</h2><p>หลังผ่านด่านตามตาราง จะปลดล็อกเพดานขั้นวิจัยใหม่ ต้องมีป้อมชนิดนั้นก่อนและจ่ายเหรียญที่โรงสร้างป้อม โบนัส HP และดาเมจใช้ร่วมกันกับป้อมทุกตัวในชนิดเดียวกัน รวมร่างอีโว ไม่ใช่การแจกป้อม</p><div class="table-wrap" tabindex="0" role="region" aria-label="ขั้นวิจัย"><table><thead><tr><th>ผ่านด่าน</th><th>ขั้นที่ปลด</th><th>ราคาต่อชนิด</th><th>โบนัสสะสม</th></tr></thead><tbody>'+steps.join("")+'</tbody></table></div><small>แสดง 6 ขั้นแรก · ดูขั้นที่ปลดในหน้าข้อมูลของแต่ละด่าน</small></section>';
}
function progressionOverview(g) {
  const p=g.progression?.prestige;
  const first=g.milestoneLoot(5,true),boss=g.milestoneLoot(10,true),repeat=g.milestoneLoot(10,false);
  const specialWaves=[...new Set([5,10,15,20,30,35,40,...Object.keys(g.REWARD_CONFIG.trainingGold).map(Number),...(g.progression?.gates||[]).filter(x=>x.timing==="clear").map(x=>x.wave)])].sort((a,b)=>a-b);
  const timeline=specialWaves.map(w=>{
    const x=campaignRewards(g,w);
    return '<tr><td>'+waveLink(w)+'</td><td>'+rewardItems(g,x.first)+gateList(g,x.clear)+'</td><td>'+rewardItems(g,x.repeat)+'</td></tr>';
  }).join("");
  return '<section class="panel"><h2>เส้นทางรางวัลแคมเปญ</h2>'+verifiedNotice(g)+
    '<div class="reward-comparison"><div class="reward-case"><h4>ผ่านด่าน 5, 15, 25 … ครั้งแรก</h4>'+rewardArt(g,{diamonds:first.firstDiamonds})+'</div><div class="reward-case"><h4>ผ่านบอสทุก 10 ด่าน ครั้งแรก</h4>'+rewardItems(g,{diamonds:boss.firstDiamonds,parts:g.MODULE_COST.firstBoss,offer:true})+'</div><div class="reward-case"><h4>ผ่านบอสซ้ำ</h4>'+rewardItems(g,{diamonds:repeat.repeatDiamonds,parts:g.MODULE_COST.repeatBoss})+'</div></div>'+
    (g.progression?.starter?'<h3>เริ่มเกม / เสบียงเมื่อไปถึงด่าน</h3><p>เริ่มเกม '+rewardArt(g,g.progression.starter)+'</p>'+gateList(g,g.progression.gates.filter(x=>x.timing!=="clear")):"")+
    '<h3>ด่านสำคัญและรางวัลเพิ่มเติม</h3><div class="table-wrap" tabindex="0" role="region" aria-label="รางวัลตามด่าน"><table><thead><tr><th>ผ่านด่าน</th><th>ครั้งแรก</th><th>ผ่านซ้ำ</th></tr></thead><tbody>'+timeline+'</tbody></table></div><p class="muted">ใช้เมนูด่านและบอสเพื่อดูรางวัลของทุกด่าน รวมด่านที่สูงกว่าตารางนี้ · <a href="#acquire">ดูแหล่งรับป้อมครบทุกชนิด</a></p></section>'+
    '<section class="panel prestige-panel"><h2>'+gameIcon(g,"rank")+' เกิดใหม่ (Rebirth / Prestige)</h2>'+
    (p?'<p>ต้อง <b>ไปถึง '+waveLink(p.wave)+' ในรอบปัจจุบัน</b> และจบหรือออกจากเวฟที่กำลังเล่นก่อน ไม่จำเป็นต้องผ่านด่านนั้น</p><div class="reward-comparison"><div class="reward-case"><h4>ได้อะไร</h4><p>โบนัสเหรียญจากศัตรู +'+fmt(p.perLevel*100)+'% ต่อครั้ง (บวกสะสม)</p><p>ปลดความเร็วสูงสุด '+fmt(p.maxSpeed)+'× เมื่อเกิดใหม่ครั้งที่ '+fmt(p.speedFrom)+'</p></div><div class="reward-case"><h4>รีเซ็ตอะไร</h4><p>ด่านกลับเป็น 1 · '+rewardArt(g,{money:p.money})+' · '+(g.progression.savedTeams?'ป้อมจากทุกทีมกลับเข้าคลัง · ล้างตำแหน่งป้อมทุกทีม':'ป้อมบนสนามกลับเข้าคลัง')+' เลเวลป้อมที่วางถูกรีเซ็ตเมื่อวางใหม่ · โมดูลถอดคืนคลัง</p></div><div class="reward-case"><h4>เก็บอะไรไว้</h4><p>ป้อมในคลังและร่างอีโว เพชร พิมพ์เขียว โมดูล วิจัย สถิติสูงสุด EXP ยศ สกิน และสิทธิ์รับรางวัลที่เคยรับแล้ว</p><small>ไม่แจกป้อมใหม่เพราะเกิดใหม่ และไม่คืนเหรียญอัปเลเวลทั่วไป</small></div></div><div class="prestige-calc"><label>จำนวนครั้งที่เกิดใหม่<input id="prestige-level" type="number" value="1" min="0" max="99999"></label><div>'+gameIcon(g,"coin")+' ตัวคูณเหรียญ <b id="prestige-multiplier">'+fmt(1+p.perLevel)+'×</b></div><div>'+gameIcon(g,"timer")+' ความเร็วสูงสุด <b id="prestige-speed">'+fmt(1>=p.speedFrom?p.maxSpeed:p.baseSpeed)+'×</b></div></div>':verifiedNotice(g))+
    '</section>'+researchOverview(g)+'<section class="panel"><h2>ฟาร์มและวิธีรับป้อม</h2><p>ด่านที่ผ่านแล้วสามารถกลับไปฝึกและฟาร์มได้ รางวัลฆ่าศัตรูบันทึกเมื่อกำจัดสำเร็จ แม้ไม่ผ่านเวฟ · พิมพ์เขียวใช้สร้างป้อมที่โรงสร้างพร้อมเพชร · การอีโวใช้ป้อมชนิดเดียวกันตามจำนวนที่กำหนด</p>'+(g.progression?.verified?'<p class="muted">ระบบสุ่มป้อม ซื้อป้อมตรง และแลกแต้มกาชาถูกยกเลิกแล้ว ไม่ใช่แหล่งรับป้อมในเกมรุ่นนี้</p>':"")+'<a class="primary" href="#acquire">แหล่งรับป้อมทั้งหมด '+icon("arrow")+'</a></section>';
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
    <div class="stats">${info("ศัตรูทั้งหมด", fmt(d.count) + " ตัว", gameIcon(g,"skull"))}${info("ชนิดศัตรู", d.roster.length + " ชนิด", gameIcon(g,"target"))}${info("โหมด",d.mission?d.mission.name:"แคมเปญ",gameIcon(g,"gift"))}</div>
    ${waveRewardPanel(g,d,wave)}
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
      "ดูรางวัลครั้งแรก ผ่านซ้ำ เกิดใหม่ ภารกิจ และการปลดล็อก",
    ) + progressionOverview(g) +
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
    '<p class="muted">ภารกิจท้าทายใช้ป้อมที่มีอยู่จริงโดยยืมร่างเดิม แต่เริ่มเลเวล 1 รางวัลเมื่อผ่านเลเวลส่งกลับฐานทันที เลเวลที่เคลียร์แล้วไม่จ่ายซ้ำ ไม่มีป้อมแจกโดยตรง</p><h2>รางวัลผู้เล่น</h2><details class="fold" open><summary>เช็กอินรายวัน</summary><div class="days">' +
    g.DAILY_LOGIN_REWARDS.map(
      (r) =>
        "<div><small>วันที่ " +
        r.day +
        "</small><b>" +
        rewardArt(g,r) +
        "</b></div>",
    ).join("") +
    "</div></details>" +
    '<p class="muted">เช็กอินรับได้วันละครั้ง ต่อเนื่องวนรอบ '+g.DAILY_LOGIN_REWARDS.length+' วัน ขาดวันเริ่มนับใหม่ · ภารกิจสุ่ม '+g.DAILY_QUEST_COUNT+' รายการต่อวัน ภารกิจแรกของชุดมีโบนัสเพชร 1 เม็ด · รางวัลความสำเร็จรับได้ครั้งเดียว</p>' +
    groups("ภารกิจประจำวัน", g.DAILY_QUEST_POOL) +
    groups("ความสำเร็จ", g.ACHIEVEMENTS) +
    '<section class="panel"><h2>ภาพและสกินที่ใช้ได้</h2><p>สกินป้อมและซอมบี้ที่รองรับ รวมทั้งแผนที่ทั้งหมดเปิดให้ใช้ได้ ไม่ต้องสุ่มป้อมหรือเกิดใหม่เพื่อปลดล็อก</p><div class="mission-grid">'+g.MAP_THEMES.map(id=>'<div class="map-sample">'+imageArt(g.getMapTheme(id).cover,"map-art",g.getMapTheme(id).name)+'<b>'+esc(g.getMapTheme(id).name)+'</b></div>').join("")+'</div></section>' +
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
    <h3>แหล่งได้รับป้อมทั้งหมด</h3>${verifiedNotice(g)}${towerAcquisition(g,id)}<p><a class="chip" href="#acquire/${encodeURIComponent(id)}">ดูแหล่งรับป้อมนี้ในสารานุกรม</a></p>${skinGallery(g,kind,id)}`;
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
