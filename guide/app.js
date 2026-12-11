import { loadGame, validVersion, limitNumber } from "./game.js";
import { icon, esc, sections, hydratePortraits } from "./view.js";
import {
  home,
  catalog,
  catalogResults,
  waves,
  rewards,
  detail,
} from "./catalog.js";
import {
  newLab,
  labPage,
  changeLab,
  applyScenario,
  sessionDocument,
} from "./lab.js";

const $ = (id) => document.getElementById(id);
const main = $("content"),
  sectionHead = $("section-head"),
  sectionScroll = $("section-scroll"),
  dialog = $("detail"),
  session = $("session"),
  version = $("version");
const source = "https://github.com/tanawutmalirum29-ux/ZombiesVsTowers";
const savedKey = "zvt-guide.last-version";
let g,
  lab,
  pending,
  checking = false,
  profile,
  run,
  previousHash;
let route = { page: "home" };
const gameNavIcons = {home:"home",waves:"chart",towers:"turret",enemies:"skull",acquire:"store",drops:"gift",rewards:"trophy",lab:"target"};
const link = (id, label) =>
  '<a href="#' +
  id +
  '" data-nav="' +
  id +
  '">' +
  (g ? g.icon(gameNavIcons[id]) : icon(id)) +
  "<span>" +
  esc(label) +
  "</span></a>";
$("nav").innerHTML = Object.entries(sections)
  .map(([id, [label]]) => link(id, label))
  .join("");
function readRoute() {
  const [key = "", a = "", b = ""] = location.hash.slice(1).split("/");
  let query = "";
  try {
    query = decodeURIComponent(a);
  } catch {}
  return {
    page: Object.hasOwn(sections, key) || key === "search" ? key : "home",
    wave: limitNumber(a, 1, 99999),
    mode: g && Object.hasOwn(g.CHALLENGES, b) ? b : "campaign",
    query,
    hasWave: /^\d+$/.test(a),
  };
}
// Keep the application chrome outside all content scroll regions.
function renderPage(markup, keepScroll = false) {
  const top = keepScroll ? sectionScroll.scrollTop : 0;
  const openScenario = keepScroll && !!sectionScroll.querySelector(".scenario-list[open]");
  const active = document.activeElement;
  let focusSelector;
  if (keepScroll && main.contains(active)) {
    if (active.dataset.field) focusSelector = '[data-field="' + CSS.escape(active.dataset.field) + '"]';
    if (active.dataset.slot) focusSelector = '[data-position="' + CSS.escape(active.closest("[data-position]").dataset.position) + '"] [data-slot="' + CSS.escape(active.dataset.slot) + '"]';
  }
  const template = document.createElement("template");
  template.innerHTML = markup;
  const fragment = template.content;
  sectionHead.replaceChildren();
  while (fragment.firstElementChild?.matches(".section-title, .filters, .wave-form"))
    sectionHead.append(fragment.firstElementChild);
  sectionScroll.replaceChildren(fragment);
  if (openScenario) sectionScroll.querySelector(".scenario-list")?.setAttribute("open","");
  if (focusSelector) main.querySelector(focusSelector)?.focus({preventScroll:true});
  sectionScroll.scrollTop = top;
  sectionScroll.scrollLeft = 0;
}
function render() {
  if (!g) return;
  route = readRoute();
  const { page, wave, mode, query } = route;
  if (page === "lab" && route.hasWave && previousHash !== location.hash) {
    lab.wave = wave;
    changeLab(g, lab, { dataset: { field: "mode" }, value: mode });
  }
  const label = sections[page]?.[0] || "ค้นหา";
  $("crumb").textContent = label;
  document.title = label + " · ZVT Field Guide";
  $("nav")
    .querySelectorAll("a")
    .forEach((a) => {
      if (a.dataset.nav === page) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  const sameRoute = previousHash === location.hash;
  const currentQuery = sameRoute ? $("filter")?.value : undefined;
  const currentFilter = sameRoute ? $("kind-filter")?.value : undefined;
  let markup;
  if (page === "home") markup = home(g);
  else if (page === "waves") markup = waves(g, wave, mode);
  else if (page === "rewards") markup = rewards(g);
  else if (page === "lab") markup = labPage(g, lab);
  else markup = catalog(g, page, currentQuery ?? (page === "search" || page === "acquire" ? query : ""), currentFilter ?? "");
  renderPage(markup, sameRoute);
  hydratePortraits(g, main);
  document.body.dataset.ready = "ready";
  previousHash = location.hash;
}
function setVersion(state, text, hint) {
  version.dataset.state = state;
  version.textContent = text;
  version.title = hint;
  version.setAttribute("aria-label", text + " · " + hint);
  version.href = g
    ? source + "/commit/" + g.version.sha
    : source + "/commits/main";
}
function useGame(next) {
  const old = lab;
  g = next;
  let gameCSS = document.getElementById("guide-game-icons");
  if (!gameCSS) {
    gameCSS = document.createElement("link");
    gameCSS.id = "guide-game-icons";
    gameCSS.rel = "stylesheet";
    document.head.append(gameCSS);
  }
  gameCSS.href = g.root + "assets/icons.css";
  $("nav").innerHTML = Object.entries(sections).map(([id,[label]]) => link(id,label)).join("");
  lab = newLab(g);
  if (old) {
    for (const key of ["wave", "coins", "diamonds", "parts", "sheets"])
      lab[key] = old[key];
    lab.mode = Object.hasOwn(g.CHALLENGES, old.mode) ? old.mode : "campaign";
    lab.map = g.MAP_THEMES.includes(old.map) ? old.map : "default";
    lab.skin = Object.values(g.SKIN_DATABASE).some((skins) =>
      skins.some((s) => s.id === old.skin),
    )
      ? old.skin
      : "default";
    lab.slots = lab.slots.map((_, i) => {
      const t = old.slots[i];
      if (!t || !Object.hasOwn(g.TOWER_TYPES, t.type)) return null;
      return {
        ...t,
        level: Math.min(t.level, g.cap(t.type)),
        modules: Object.fromEntries(
          Object.entries(t.modules).filter(([k, id]) =>
            g.moduleFits(t.type, k, id),
          ),
        ),
      };
    });
  }
  if (dialog.open) dialog.close();
  document.body.dataset.sha = g.version.sha;
  try {
    localStorage.setItem(savedKey, JSON.stringify(g.version));
  } catch {}
  render();
}
async function sync() {
  if (checking) return;
  checking = true;
  $("refresh").disabled = true;
  try {
    const res = await fetch("/api/game-version", {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error("เชื่อมต่อแหล่งข้อมูลไม่ได้");
    const latest = await res.json();
    if (!validVersion(latest)) throw Error("เลขรุ่นจากเกมไม่สมบูรณ์");
    if (latest.sha !== g?.version.sha) {
      const next =
        pending?.version.sha === latest.sha ? pending : await loadGame(latest);
      if (run) {
        pending = next;
        setVersion(
          "pending",
          "มีรุ่นเกมใหม่",
          "สนามนี้ใช้รุ่น " + g.version.sha.slice(0, 8) + " จนกว่าจะปิด",
        );
        return;
      }
      pending = null;
      useGame(next);
    } else {
      // A newer candidate may have been superseded or reverted upstream.
      pending = null;
    }
    setVersion(
      "live",
      "main · " + g.version.sha.slice(0, 7),
      "ตรวจแล้ว " +
        new Date().toLocaleTimeString("th-TH") +
        " · เปิด commit ของเกม",
    );
  } catch (error) {
    // Never promote an unverified candidate to "live" on closing the arena.
    pending = null;
    if (!g) {
      try {
        const last = JSON.parse(localStorage.getItem(savedKey));
        if (validVersion(last)) useGame(await loadGame(last));
      } catch {}
    }
    if (g)
      setVersion(
        "stale",
        "รุ่นที่โหลดไว้ · " + g.version.sha.slice(0, 7),
        "ยืนยัน main ล่าสุดไม่ได้ กดตรวจอีกครั้ง",
      );
    else {
      document.body.dataset.ready = "error";
      setVersion(
        "stale",
        "เชื่อมต่อไม่ได้",
        "กดตรวจข้อมูลเกมล่าสุดเพื่อลองอีกครั้ง",
      );
      renderPage(
        '<section class="empty"><h1>เปิดข้อมูลเกมยังไม่ได้</h1><p>' +
        esc(error.message) +
        '</p><button class="primary" data-retry>ลองอีกครั้ง</button></section>');
    }
  } finally {
    checking = false;
    $("refresh").disabled = false;
  }
}
async function openRun() {
  endRun();
  const frame = document.createElement("iframe");
  frame.title = "สนามทดสอบ Zombies vs Towers";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.allow = "autoplay; fullscreen";
  frame.allowFullscreen = true;
  const token = crypto.randomUUID();
  const controller = new AbortController();
  run = { frame, token, controller, scrollTop: sectionScroll.scrollTop };
  main.hidden = true;
  session.hidden = false;
  session.dataset.state = "loading";
  session.innerHTML =
    '<div class="run-head"><div><h2>สนามทดสอบ</h2><p id="run-state" role="status">กำลังเปิดเกม…</p></div><button data-end-run>ปิดสนาม</button></div>';
  session.append(frame);
  session.querySelector("[data-end-run]").focus({ preventScroll: true });
  try {
    const html = await sessionDocument(
      g,
      structuredClone(lab),
      token,
      AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    );
    if (run?.token === token) frame.srcdoc = html;
  } catch (error) {
    if (run?.token === token) {
      $("run-state").textContent =
        error.name === "TimeoutError"
          ? "โหลดหน้าสนามนานเกินไป ลองเปิดสนามอีกครั้ง"
          : String(error.message || "เปิดสนามไม่ได้");
      session.dataset.state = "error";
    }
  }
}
function endRun() {
  const wasRunning = Boolean(run);
  const top = run?.scrollTop;
  run?.controller.abort();
  run = null;
  session.replaceChildren();
  session.hidden = true;
  main.hidden = false;
  if (pending) {
    const next = pending;
    pending = null;
    useGame(next);
    setVersion(
      "live",
      "main · " + g.version.sha.slice(0, 7),
      "อัปเดตข้อมูลแล้ว",
    );
  }
  if (wasRunning) {
    main.querySelector("#lab-form button.primary")?.focus({ preventScroll: true });
    sectionScroll.scrollTop = top;
  }
}
window.addEventListener("message", (event) => {
  if (
    !run ||
    event.source !== run.frame.contentWindow ||
    event.origin !== "null" ||
    event.data?.token !== run.token ||
    event.data.kind !== "zvt-guide-run"
  )
    return;
  const ready = event.data.state === "ready";
  $("run-state").textContent = ready
    ? "สนามพร้อม · กดเริ่มเวฟในเกมเพื่อทดสอบ"
    : String(event.data.detail || "เปิดสนามไม่ได้");
  session.dataset.state = ready ? "ready" : "error";
});
function showDetail(kind, id, level = 1) {
  if (!Object.hasOwn(kind === "tower" ? g.TOWER_TYPES : g.ENEMY_BASE, id))
    return;
  const body = $("detail-content");
  const same = dialog.open && profile?.kind === kind && profile?.id === id;
  const top = same ? body.scrollTop : 0;
  profile = { kind, id };
  const template = document.createElement("template");
  template.innerHTML = detail(g, kind, id, level);
  const fragment = template.content;
  $("detail-title").replaceChildren(fragment.firstElementChild);
  body.replaceChildren(fragment);
  if (!dialog.open) dialog.showModal();
  body.scrollTop = top;
  hydratePortraits(g, dialog);
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest("button,a");
  if (!btn) return;
  if (btn.matches(".skip")) {
    event.preventDefault();
    (main.hidden ? session.querySelector("[data-end-run]") : sectionScroll)?.focus({preventScroll:true});
    return;
  }
  if (btn.hasAttribute("data-retry")) sync();
  if (btn.hasAttribute("data-end-run")) endRun();
  if (btn.dataset.scenario) {
    applyScenario(g, lab, btn.dataset.scenario);
    render();
    const form = $("lab-form");
    sectionScroll.scrollTop += form.getBoundingClientRect().top - sectionScroll.getBoundingClientRect().top;
  }
  if (btn.dataset.tower) showDetail("tower", btn.dataset.tower);
  if (btn.dataset.enemy) showDetail("enemy", btn.dataset.enemy);
  if (btn.dataset.clearSlot !== undefined) {
    lab.slots[Number(btn.dataset.clearSlot)] = null;
    render();
  }
  if (dialog.open && btn.matches('a[href^="#"]')) dialog.close();
});
document.addEventListener("submit", (event) => {
  const form = event.target;
  event.preventDefault();
  if (form.matches("#lab-form")) {
    openRun();
    return;
  }
  const values = new FormData(form);
  if (form.hasAttribute("data-wave-form"))
    location.hash =
      "waves/" +
      limitNumber(values.get("wave"), 1, 99999) +
      "/" +
      (values.get("mode") || "campaign");
  if (form.hasAttribute("data-search-form"))
    location.hash = "search/" + encodeURIComponent(values.get("q").trim());
});
document.addEventListener("input", (event) => {
  if (event.target.id === "prestige-level" && g?.progression?.prestige) {
    const p=g.progression.prestige;
    const n=limitNumber(event.target.value,0,99999);
    $("prestige-multiplier").textContent=new Intl.NumberFormat("th-TH",{maximumFractionDigits:2}).format(1+n*p.perLevel)+"×";
    $("prestige-speed").textContent=(n>=p.speedFrom?p.maxSpeed:p.baseSpeed)+"×";
  }
  if (event.target.id === "filter") {
    $("results").innerHTML = catalogResults(g, route.page, event.target.value, $("kind-filter")?.value);
    sectionScroll.scrollTop = 0;
    hydratePortraits(g, $("results"));
  }
});
document.addEventListener("change", (event) => {
  const input = event.target;
  if (input.id === "kind-filter") {
    $("results").innerHTML = catalogResults(g, route.page, $("filter").value, input.value);
    sectionScroll.scrollTop = 0;
    hydratePortraits(g, $("results"));
  }
  if (input.id === "tower-level")
    showDetail(profile.kind, profile.id, input.value);
  if (input.closest("#lab-form") && changeLab(g, lab, input)) render();
});
$("close-detail").onclick = () => dialog.close();
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
$("refresh").onclick = sync;
window.addEventListener("hashchange", () => {
  if (dialog.open) dialog.close();
  if (run) endRun();
  render();
  sectionScroll.scrollTop = 0;
  sectionScroll.scrollLeft = 0;
  main.focus({ preventScroll: true });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) sync();
});
setInterval(() => {
  if (!document.hidden) sync();
}, 120000);
sync();
