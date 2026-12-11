import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

if (!process.env.GUIDE_GAME_DIR)
  throw Error("Set GUIDE_GAME_DIR to a checkout of ZombiesVsTowers");
const game = resolve(process.env.GUIDE_GAME_DIR);
const sha = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: game,
  encoding: "utf8",
}).trim();
const upstream = (p) =>
  import(pathToFileURL(join(game, "scr", p + ".js")).href);
const [
  { waveRoster },
  { blueprintDrops },
  { TOWER_TYPES },
  { getChallengeDefinition },
] = await Promise.all(
  [
    "systems/waveGenerator",
    "data/blueprints",
    "data/towerTypes",
    "data/challenges",
  ].map(upstream),
);
const server = spawn(process.execPath, ["scripts/serve.mjs"], {
  env: { ...process.env, GUIDE_GAME_DIR: game, PORT: "0" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [line] = await once(createInterface({ input: server.stdout }), "line");
  const base = new URL(line.replace("Preview: ", "")).origin;
  browser = await chromium.launch({
    executablePath: process.env.PREVIEW_CHROMIUM || undefined,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 850 },
  });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  // Hash navigation schedules a separate task. A completed click does not
  // mean the new view has rendered yet; wait for its actual active marker.
  async function waitForNav(id) {
    await page.waitForSelector('a[data-nav="' + id + '"][aria-current="page"]');
  }
  async function navigate(id) {
    await page.locator('a[data-nav="' + id + '"]').click();
    await waitForNav(id);
  }
  await mkdir(".qa-browser", { recursive: true });
  await page.goto(base);
  await page.waitForFunction((sha) => document.body.dataset.sha === sha, sha);
  await page.evaluate(() =>
    localStorage.setItem("tvz_local_player", "sentinel-original-save"),
  );
  assert.match(await page.locator("main").innerText(), /สารานุกรมภาคสนาม/);
  await page.screenshot({ path: ".qa-browser/guide-desktop.png" });
  await page.locator("[data-wave-form] input").fill("60");
  await page.locator("[data-wave-form] button").click();
  const roster = waveRoster(60);
  await page.waitForSelector(".wave-head");
  assert.equal(await page.locator("tbody tr").count(), roster.length);
  for (const enemy of roster) {
    const row = page
      .locator("tr")
      .filter({ has: page.locator('[data-enemy="' + enemy.key + '"]') });
    assert.equal(
      await row.locator("td").nth(1).textContent(),
      String(enemy.count),
    );
    for (const drop of blueprintDrops(enemy.key, 60))
      assert.equal(
        await row.locator('[data-tower="' + drop.type + '"]').count(),
        1,
      );
  }
  await navigate("towers");
  await page.waitForFunction(() => [...document.querySelectorAll(".unit-card canvas")].every(c => c.dataset.artState === "ready"));
  assert.equal(await page.locator(".unit-card canvas[data-art-state=ready]").count(), Object.keys(TOWER_TYPES).length);
  assert.notEqual(
    await page.locator('[data-tower=normal] canvas').evaluate(c => c.toDataURL()),
    await page.locator('[data-tower=normal_evo1] canvas').evaluate(c => c.toDataURL()),
    "Evolution must not reuse base artwork",
  );
  assert.equal(
    await page.locator(".unit-card").count(),
    Object.keys(TOWER_TYPES).length,
  );
  await page.locator("#filter").fill("glacial");
  await page.locator("[data-tower=glacial_core]").first().click();
  await page.waitForSelector('dialog .skin-sample canvas[data-art-state=ready][data-skin=Songkran]');
  const hp = await page.locator("dialog .stat strong").first().textContent();
  await page.locator("#tower-level").fill("2");
  await page.locator("#tower-level").press("Tab");
  assert.notEqual(
    await page.locator("dialog .stat strong").first().textContent(),
    hp,
  );
  await page.locator("#close-detail").click();
  await navigate("acquire");
  assert.equal(await page.locator("[data-acquisition]").count(),Object.keys(TOWER_TYPES).length);
  await page.locator("#kind-filter").selectOption("direct");
  assert.equal(await page.locator("[data-acquisition]").count(),6);
  await page.locator("#filter").fill("rapid");
  assert.equal(await page.locator("[data-acquisition]").count(),1);
  assert.match(await page.locator("[data-acquisition=rapid]").innerText(),/ไปถึง.*ด่าน 12/s);
  await page.locator("#filter").fill("");
  await page.locator("#kind-filter").selectOption("evo");
  assert.ok((await page.locator("[data-acquisition]").count())>0);
  await navigate("waves");
  await page.goto(base+"/#waves/5/campaign");
  await page.waitForSelector(".wave-rewards");
  await page.waitForFunction(()=>document.querySelector(".wave-rewards h3")?.textContent.includes("5"));
  assert.match(await page.locator(".wave-rewards").innerText(),/ผ่านครั้งแรก/);
  assert.ok(await page.locator(".wave-rewards [data-tower=coil]").count());
  await page.goto(base+"/#waves/7/campaign");
  await page.waitForFunction(()=>document.querySelector(".wave-rewards h3")?.textContent.includes("7"));
  assert.ok(await page.locator(".wave-rewards [data-tower=soldier]").count());
  await page.goto(base+"/#waves/10/campaign");
  await page.waitForFunction(()=>document.querySelector(".wave-rewards h3")?.textContent.includes("10"));
  assert.match(await page.locator(".wave-rewards").innerText(),/20 เพชร/);
  assert.match(await page.locator(".wave-rewards").innerText(),/2 เพชร/);
  await page.goto(base+"/#waves/99/campaign");
  await page.waitForFunction(()=>document.querySelector(".wave-rewards h3")?.textContent.includes("99"));
  assert.match(await page.locator(".wave-rewards").innerText(),/เปิดสิทธิ์เกิดใหม่/);
  await page.goto(base+"/#waves/100/campaign");
  await page.waitForFunction(()=>document.querySelector(".wave-rewards h3")?.textContent.includes("100"));
  assert.match(await page.locator(".wave-rewards").innerText(),/ปลดล็อกวิจัยป้อมขั้น 1/);
  await navigate("drops");
  await page.locator("#filter").fill("brute_ground");
  assert.ok((await page.locator("tbody tr").count()) > 0);
  await page.locator("tbody .blueprint-art").first().evaluate(async img => { img.loading="eager"; await img.decode(); });
  await page.waitForSelector('tbody canvas[data-art-state=ready]');
  await page.locator("tbody [data-enemy=brute_ground]").first().click();
  assert.match(await page.locator("dialog").innerText(), /บ่อพิษ/);
  await page.locator("#close-detail").click();
  await navigate("rewards");
  assert.ok((await page.locator(".mission").count()) > 0);
  assert.ok((await page.locator(".days .i-coin").count()) > 0);
  assert.match(await page.locator(".prestige-panel").innerText(),/ด่าน 100/);
  await page.locator("#prestige-level").fill("4");
  assert.equal(await page.locator("#prestige-multiplier").textContent(),"1.2×");
  assert.equal(await page.locator("#prestige-speed").textContent(),"2×");
  await page.locator('summary').filter({hasText:"ยศผู้เล่น"}).click();
  await page.locator(".rank-art").first().evaluate(async img => { img.loading="eager"; await img.decode(); });
  assert.ok((await page.locator(".guide-rank-stars").count()) > 0);
  assert.match(await page.locator(".guide-rank-stars").first().evaluate(el => getComputedStyle(el).backgroundImage), /rank-stars\.png/);
  await navigate("enemies");
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll(".unit-card canvas")];
    return cards.length > 0 && cards.every(c => c.dataset.artState === "ready");
  });
  await page.screenshot({path:".qa-browser/guide-enemies.png"});
  await page.goto(base + "/#lab/60/campaign");
  await waitForNav("lab");
  await page.waitForSelector("#lab-form");
  await page
    .locator('[data-position="0"] [data-slot=type]')
    .selectOption("glacial_core");
  await page.locator("[data-slot=level]").fill("3");
  await page.locator("[data-slot=utility]").selectOption("optics");
  await page.locator("[data-field=skin]").selectOption("Songkran");
  await page.locator("[data-field=map]").selectOption("Songkran");
  await page.waitForSelector('[data-position="0"] canvas[data-skin=Songkran][data-art-state=ready]');
  await page.locator(".map-art").evaluate(async img => { img.loading="eager"; await img.decode(); });
  assert.match(await page.locator(".map-art").getAttribute("src"), /battlefield-songkran\.webp$/);
  assert.ok((await page.locator('[data-position="0"] .mod-art').count()) > 0);
  await page.locator("[data-field=coins]").fill("4567");
  await page.locator("[data-field=sheets]").fill("12");
  let previousLabTop;
  async function launch() {
    await page.locator("#lab-form button.primary").scrollIntoViewIfNeeded();
    previousLabTop = await page.locator("#section-scroll").evaluate(e=>e.scrollTop);
    await page.locator("#lab-form button.primary").click();
    await page.waitForFunction(
      () =>
        ["ready", "error"].includes(
          document.querySelector("#session").dataset.state,
        ),
      null,
      { timeout: 65000 },
    );
    assert.equal(
      await page.locator("#session").getAttribute("data-state"),
      "ready",
      await page.locator("#run-state").innerText(),
    );
    const geometry = await page.evaluate(() => {
      const frame = document.querySelector("#session iframe").getBoundingClientRect();
      return { frameHeight: frame.height, top: frame.top, bottom: frame.bottom, viewport: innerHeight, mainHidden: document.querySelector("main").hidden };
    });
    assert.ok(geometry.frameHeight > 250 && geometry.top >= 0 && geometry.bottom <= geometry.viewport + 1 && geometry.mainHidden, JSON.stringify(geometry));
    return page.frames().find((f) => f.parentFrame() === page.mainFrame());
  }
  // A failed upstream HTML request must stop loading and allow a clean retry.
  const arenaURL = base + "/upstream/" + sha + "/index.html";
  await page.route(arenaURL, (route) =>
    route.fulfill({ status: 503, body: "unavailable" }),
  );
  await page.locator("#lab-form button.primary").click();
  await page.waitForSelector('#session[data-state="error"]');
  assert.match(await page.locator("#run-state").innerText(), /โหลดหน้าสนาม/);
  await page.locator("[data-end-run]").click();
  await page.unroute(arenaURL);
  let frame = await launch();
  assert.equal(await frame.locator("#wave").textContent(), "60");
  const seeded = await frame.evaluate(() =>
    JSON.parse(localStorage.getItem("tvz_local_player")),
  );
  assert.equal(seeded.money, 4567);
  assert.equal(seeded.blueprints.glacial_core, 12);
  assert.equal(seeded.placed_towers[0].level, 3);
  assert.equal(seeded.placed_towers[0].modules.utility, "optics");
  assert.equal(seeded.skins.equipped.glacial_core, "Songkran");
  assert.equal(seeded.map_theme.equipped, "Songkran");
  // A high-wave fresh save can queue several lessons. The native game shows
  // the next lesson synchronously on dismissal, reusing the same button.
  // Drain the queue before Playwright waits for the locator to disappear.
  await page.addLocatorHandler(
    page.frameLocator("iframe").locator("#mechanicTipCloseBtn"),
    async (button) => {
      for (let n = 0; n < 10 && (await button.isVisible()); n++) {
        await button.click();
      }
      assert.equal(await button.isVisible(), false, "Mechanic tip queue did not close");
    },
  );
  await frame.locator("#startWaveBtn").click();
  await frame.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("tvz_local_player")).active_wave?.wave ===
      60,
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem("tvz_local_player")),
    "sentinel-original-save",
  );
  await page.locator("[data-end-run]").click();
  assert.ok(Math.abs(await page.locator("#section-scroll").evaluate(e=>e.scrollTop)-previousLabTop)<=2,"Closing the arena must restore the lab scroll position");
  for (const mode of ["one_tower", "no_upgrade", "speedrun"]) {
    await page.locator("[data-field=mode]").selectOption(mode);
    await page.locator("[data-field=wave]").fill("10");
    await page.locator("[data-field=wave]").press("Tab");
    assert.equal(await page.locator("[data-slot=level]").isDisabled(), true);
    if (mode === "one_tower")
      assert.equal(await page.locator("[data-slot=type]:enabled").count(), 1);
    frame = await launch();
    assert.equal(
      await frame.locator("body").getAttribute("data-mode"),
      "challenge",
    );
    const live = await frame.evaluate(
      async (root) => {
        const { api } = await import(root + "scr/systems/api.js");
        return api.getState();
      },
      base + "/upstream/" + sha + "/",
    );
    assert.equal(live.playerData.challengeSession.id, mode);
    assert.equal(live.wave, 10);
    assert.equal(live.placedTowers[0].type, "glacial_core");
    assert.equal(live.placedTowers[0].level, 1);
    assert.equal(live.money, getChallengeDefinition(mode, 10).startingMoney);
    await page.locator("[data-end-run]").click();
  }
  await navigate("home");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: ".qa-browser/guide-mobile.png" });
  for (const width of [390,768]) {
    await page.setViewportSize({width,height:844});
    for (const id of ["waves","towers","enemies","acquire","drops","rewards","lab","home"]) {
      await navigate(id);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,id+" overflows at "+width);
      if (id === "lab") await page.screenshot({path:".qa-browser/guide-lab-"+width+".png"});
    }
  }
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  // Change the reported game revision and one registry export while continuing
  // to serve the exact same guide HTML, JS and CSS. No build or deployment occurs.
  const next = (sha.startsWith("a") ? "b" : "a").repeat(40);
  const nextPath = "/upstream/" + next + "/",
    currentPath = "/upstream/" + sha + "/";
  await page.route("**" + nextPath + "**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      nextPath,
      currentPath,
    );
    if (path.endsWith("/ui/towerLabels.js")) {
      await route.fulfill({
        contentType: "text/javascript",
        body:
          'export * from "' +
          path +
          '";import { towerName as original } from "' +
          path +
          '";export const towerName=id=>id==="normal"?"Live revision tower":original(id);',
      });
    } else
      await route.fulfill({
        response: await route.fetch({ url: base + path }),
      });
  });
  let offline = false;
  await page.route("**/api/game-version", (r) =>
    offline
      ? r.fulfill({ status: 503, body: "offline" })
      : r.fulfill({ json: { sha: next } }),
  );
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await page.waitForFunction((sha) => document.body.dataset.sha === sha, next);
  await navigate("towers");
  assert.equal(
    await page.locator("[data-tower=normal] b").textContent(),
    "Live revision tower",
  );
  offline = true;
  await page.locator("#refresh").click();
  await page.waitForSelector("#version[data-state=stale]");
  assert.equal(await page.locator("body").getAttribute("data-sha"), next);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("tvz_local_player")),
    "sentinel-original-save",
  );
  await page.waitForFunction(() => [...document.querySelectorAll(".unit-card canvas")].every(c => c.dataset.artState === "ready"));
  await page.unrouteAll({ behavior: "wait" });
  // Compare the guide's read-only projection to actual native API mutations
  // inside a new disposable browser context, never the player's guide save.
  const probe=await browser.newPage({viewport:{width:1000,height:800}});
  try {
    await probe.goto(base);
    await probe.waitForFunction(()=>document.body.dataset.ready==="ready");
    const report=await probe.evaluate(async root=>{
      const {api}=await import(root+"scr/systems/api.js");
      const {loadGame}=await import("/guide/game.js");
      const g=await loadGame({sha:root.split("/").filter(Boolean).at(-1)});
      const key=g.ROW_KEY;
      localStorage.removeItem(key);
      const starter=await api.getState();
      const seed=JSON.parse(localStorage.getItem(key));
      // A native commit is stamped with a monotonically increasing revision.
      // Import a fresh unversioned scenario instead of replaying a stale stamp.
      const set=(patch)=>{
        const row={...structuredClone(seed),...patch};
        delete row._campaignRevision;
        // Native saved-team saves require stable IDs for all assigned towers.
        if(row.saved_teams) row.placed_towers.forEach((t,i)=>{t.id??="probe-active-"+i;});
        localStorage.setItem(key,JSON.stringify(row));
      };
      const reach=[];
      for(const grant of g.progression.gates.filter(x=>x.timing==="reach")) {
        set({wave:grant.wave,best_wave:grant.wave,run_best_wave:grant.wave,tower_inventory:{normal:3}});
        const before=await api.getState();
        const after=await api.getState();
        reach.push({id:grant.id,expected:grant.count,received:before.towerInventory[grant.id]||0,again:after.towerInventory[grant.id]||0});
      }
      const parked=[];
      if(g.progression.savedTeams) {
        for(const grant of g.progression.gates.filter(x=>x.timing==="reach")) {
          const book=structuredClone(seed.saved_teams);
          book.teams.find(t=>t.id!==book.active&&t.unlocked).towers=[{id:"probe-parked",type:grant.id,level:1,slotIndex:0,totalInvest:0}];
          set({wave:grant.wave,best_wave:grant.wave,run_best_wave:grant.wave,tower_inventory:{normal:3},saved_teams:book});
          const state=await api.getState();
          parked.push({id:grant.id,received:state.towerInventory[grant.id]||0});
        }
      }
      set({wave:5,best_wave:5,run_best_wave:5,placed_towers:[{type:"normal",level:1,slotIndex:0,totalInvest:0}]});
      const encounter=await api.startWave();
      const first=await api.completeWave(encounter.encounterId);
      const practice=await api.startWave({practice:true,practiceStage:5});
      const repeated=await api.completeWave(practice.encounterId);
      const p=g.progression.prestige;
      set({wave:p.wave,best_wave:p.wave,run_best_wave:p.wave,money:900,diamonds:11,claimed_first_clears:{5:true},blueprints:{normal:7},placed_towers:[{type:"normal",level:3,slotIndex:0,totalInvest:100}]});
      if(g.progression.savedTeams) {
        const row=JSON.parse(localStorage.getItem(key));
        row.saved_teams.teams.find(t=>t.id!==row.saved_teams.active&&t.unlocked).towers=[{id:"probe-parked-prestige",type:"normal",level:1,slotIndex:0,totalInvest:0}];
        localStorage.setItem(key,JSON.stringify(row));
      }
      const eligibility=await api.getPrestige();
      const reborn=await api.prestige();
      const speed=await api.getPrestige();
      return {verified:g.progression.verified,savedTeams:g.progression.savedTeams,parked,parkedAfter:JSON.parse(localStorage.getItem(key)).saved_teams?.teams.flatMap(t=>t.towers||[]).length,starter:{money:starter.money,diamonds:starter.diamonds,inventory:starter.towerInventory},expectedStarter:g.progression.starter,reach,first:{diamonds:first.firstClearDiamonds,tower:first.supplyTower},repeated:{diamonds:repeated.firstClearDiamonds,tower:repeated.supplyTower},eligibility,reborn:{wave:reborn.state.wave,money:reborn.state.money,diamonds:reborn.state.diamonds,blueprints:reborn.state.playerData.blueprints,claims:reborn.state.playerData.claimedFirstClears,multiplier:reborn.moneyMultiplier,inventory:reborn.state.towerInventory},speed:speed.maxBattleSpeed};
    },"/upstream/"+sha+"/");
    assert.equal(report.verified,true);
    assert.equal(report.starter.inventory.normal,3);
    assert.equal(report.starter.money,report.expectedStarter.money);
    assert.equal(report.starter.diamonds,report.expectedStarter.diamonds);
    for(const grant of report.reach) {
      assert.equal(grant.received,grant.expected,grant.id);
      assert.equal(grant.again,grant.expected,grant.id+" must not duplicate");
    }
    assert.deepEqual(report.first,{diamonds:4,tower:"coil"});
    assert.deepEqual(report.repeated,{diamonds:0,tower:null});
    assert.equal(report.eligibility.canPrestige,true);
    assert.equal(report.reborn.wave,1);
    assert.equal(report.reborn.money,100);
    assert.equal(report.reborn.diamonds,11);
    assert.equal(report.reborn.blueprints.normal,7);
    assert.equal(report.reborn.claims["5"],true);
    assert.equal(report.reborn.inventory.normal,report.savedTeams?5:4);
    if(report.savedTeams) {
      assert.equal(report.parked.length,report.reach.length);
      for(const grant of report.parked) assert.equal(grant.received,0,grant.id+" must count towers parked in inactive teams");
      assert.equal(report.parkedAfter,0,"Prestige must return parked towers too");
    }
    assert.equal(report.reborn.multiplier,1.05);
    assert.equal(report.speed,2);
    console.log("Native API agrees with starter, conditional supplies, first clear and Rebirth guide.");
  } finally { await probe.close(); }
  assert.deepEqual(problems, []);
  console.log(
    "Live guide, all three arena modes, isolated save, responsive view and revision change passed.",
  );
} finally {
  await browser?.close();
  server.kill();
}
