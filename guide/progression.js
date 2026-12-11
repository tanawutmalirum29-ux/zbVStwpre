// Read-only projection of native progression. Never import or call the
// save-writing API in the guide's origin. Private constants are read as text
// at the same immutable revision, and an unrecognized contract is explicit.
export function readCampaignContract(source, g, teamsSource = "") {
  try {
    const number = (name) => {
      const m = source.match(new RegExp("\\bconst\\s+" + name + "\\s*=\\s*(\\d+(?:\\.\\d+)?);"));
      if (!m) throw Error(name);
      return Number(m[1]);
    };
    const body = (name) => {
      const start = source.indexOf("function " + name + "(");
      if (start < 0) throw Error(name);
      const end = source.indexOf("\n}", start);
      if (end < 0) throw Error(name);
      return source.slice(start, end);
    };
    const compact = s => s.replace(/\s+/g, "");
    const check = (s, ...tokens) => {
      if (!tokens.every(t => compact(s).includes(compact(t)))) throw Error("changed progression contract");
    };
    const starter = body("createDefaultRow");
    const inventory = starter.match(/tower_inventory:\s*\{([^}]+)\}/);
    const money = starter.match(/\bmoney:\s*(\d+),/);
    const diamonds = starter.match(/\bdiamonds:\s*(\d+),/);
    if (!inventory || !money || !diamonds) throw Error("starter");
    const starterTowers = inventory[1].split(",").filter(s => s.trim()).map(s => {
      const m = s.trim().match(/^([a-zA-Z0-9_]+):\s*(\d+)$/);
      if (!m || !g.TOWER_TYPES[m[1]]) throw Error("starter inventory");
      return { id:m[1], count:Number(m[2]), timing:"start", wave:1 };
    });
    const armor = body("issueArmorSupply"), air = body("issueAirSupply"), healer = body("issueHealerSupply");
    // Saved teams changed ownership checks from the active field to all teams.
    // Verify the helper at the same immutable revision before trusting grants.
    const savedTeams = /\ballMembers\(row\)/.test(armor + air);
    const members = savedTeams ? "allMembers(row)" : "row.placed_towers";
    if (savedTeams) {
      if (!/import\s*\{[^}]*\ballMembers\b[^}]*\}\s*from\s*["']\.\/savedTeams\.js["']/.test(source))
        throw Error("saved teams import");
      check(teamsSource, "export function allMembers(row) { return [...row.placed_towers, ...(row.saved_teams?.teams.flatMap(t => t.towers || []) || [])]; }");
      check(armor, "allMembers(row).some(t => countersArmor(t.type))");
      check(air, "allMembers(row).some(t => canAttackAir(t.type))");
    }
    check(armor, "row.armor_supply_checked || row.wave < ARMOR_SCOUT_WAVE", 't.target === "both" || t.target === "ground"', "t.damage >= TOWER_TYPES.soldier.damage", members + ".some", "row.tower_inventory", "row.armor_supply_checked = true");
    check(air, "row.air_supply_checked || row.wave < ENEMY_BASE.air_melee.unlockWave", "if (ownsAir) return false", members + ".some", "row.tower_inventory", "row.air_supply_swap = true");
    check(healer, "row.best_wave - 1", "HEALER_SUPPLY_MILESTONES.forEach", "row.healer_supply_claims[key]", "row.healer_supply_claims[key] = true");
    const grant = s => {
      const m = s.match(/row\.tower_inventory\.([a-zA-Z0-9_]+)\s*=\s*\(row\.tower_inventory\.\1\s*\|\|\s*0\)\s*\+\s*(\d+)/);
      if (!m || !g.TOWER_TYPES[m[1]]) throw Error("supply");
      return {id:m[1],count:Number(m[2])};
    };
    const gates = [
      ...starterTowers,
      {...grant(armor),timing:"reach",wave:g.ARMOR_SCOUT_WAVE,condition:"armor"},
      {...grant(air),timing:"reach",wave:g.ENEMY_BASE.air_melee.unlockWave,condition:"air"},
      ...g.HEALER_SUPPLY_MILESTONES.map(wave=>({...grant(healer),timing:"clear",wave})),
    ];
    check(source, "row.best_wave < recipe.firstWave", "row.blueprints[type] -= recipe.sheets", "row.diamonds -= recipe.diamonds", "row.tower_inventory[type] = owned + 1", "row.claimed_first_clears[activeWave.wave] = true", "activeWave.wave % 5 === 0", "first = !activeWave.practice", "row.first_clear_legacy_through", "row.modules.offers.push({ wave: activeWave.wave, choices: rollModuleOffer() })", 'supplyTower === "sharpshooter1"', "TOWER_TYPES[type].range >= TOWER_TYPES.sharpshooter1.range");
    if (savedTeams) check(source, "allMembers(row).some(t => longAir(t.type))");
    // The public milestone function is authoritative, including future fixed
    // supply gates within the guide's supported wave range (1–99999).
    for (let wave=5; wave<=99999; wave+=5) {
      const m = g.milestoneLoot(wave,true);
      if (m.tower) {
        if (!g.TOWER_TYPES[m.tower]) throw Error("unknown milestone tower");
        gates.push({id:m.tower,count:1,timing:"clear",wave,condition:m.tower==="sharpshooter1"?"longAir":""});
      }
    }
    const prestigeStart = source.indexOf("  prestige: async");
    const prestigeEnd = source.indexOf("\n  getChallenges:", prestigeStart);
    if (prestigeStart<0 || prestigeEnd<0) throw Error("prestige");
    const prestigeBody=source.slice(prestigeStart,prestigeEnd);
    check(prestigeBody,"row.run_best_wave < PRESTIGE_REQUIRED_WAVE","row.placed_towers = []","row.wave = 1","row.run_best_wave = 1","row.money = PRESTIGE_START_MONEY","returnModules(row, tower)","row.tower_inventory[tower.type] = (row.tower_inventory[tower.type] || 0) + 1","row.interrupted_waves = {}","row.upgrade_credit += tower.creditInvest || 0","const moneyMultiplier = 1 + nextLevel * PRESTIGE_MONEY_BONUS_PER_LEVEL");
    check(prestigeBody, "for (const tower of " + members + ")");
    if (savedTeams) check(prestigeBody, "for (const team of row.saved_teams.teams) if (team.towers) team.towers = []", "row.saved_teams.generation++");
    const retained=["diamonds","blueprints","tower_research","claimed_first_clears","healer_supply_claims","armor_supply_checked","air_supply_checked","best_wave","level","exp","skins","map_theme","challenge_progress"];
    if(retained.some(key=>new RegExp("\\brow\\."+key+"\\s*=(?!=)").test(prestigeBody))) throw Error("prestige reset contract");
    const speed=source.match(/maxBattleSpeed:\s*level\s*>=\s*(\d+)\s*\?\s*(\d+)\s*:\s*(\d+)/);
    if(!speed) throw Error("prestige speed");
    check(source,'throw apiError("ปิดการสุ่มป้อมแล้ว")','throw apiError("ยกเลิกการซื้อป้อมโดยตรงแล้ว")','throw apiError("ยกเลิกการแลกแต้มกาชาแล้ว")');
    return {gates:gates.sort((a,b)=>a.wave-b.wave),starter:{money:+money[1],diamonds:+diamonds[1]},prestige:{wave:number("PRESTIGE_REQUIRED_WAVE"),perLevel:number("PRESTIGE_MONEY_BONUS_PER_LEVEL"),money:number("PRESTIGE_START_MONEY"),speedFrom:+speed[1],maxSpeed:+speed[2],baseSpeed:+speed[3]},savedTeams,verified:true};
  } catch {
    return {verified:false,gates:[],starter:null,prestige:null};
  }
}
export function towerSources(g,id) {
  const base=g.baseOf(id);
  const recipe=g.BLUEPRINTS[base];
  const evolution=id!==base ? g.EVOLVE_TREE[base] : null;
  const direct=(g.progression?.gates||[]).filter(x=>x.id===id);
  return {id,base,recipe,evolution,direct};
}
export function campaignRewards(g,wave) {
  const first=wave%5===0?g.milestoneLoot(wave,true):null;
  const repeat=wave%5===0?g.milestoneLoot(wave,false):null;
  const boss=wave%10===0;
  const gates=(g.progression?.gates||[]);
  return {
    first:{money:first?.gold||0,diamonds:first?.firstDiamonds||0,parts:boss?g.MODULE_COST.firstBoss:0,offer:boss&&!!first?.firstDiamonds},
    repeat:{money:0,diamonds:repeat?.repeatDiamonds||0,parts:boss?g.MODULE_COST.repeatBoss:0,offer:false},
    clear:gates.filter(x=>x.timing==="clear"&&x.wave===wave),
    reach:gates.filter(x=>x.timing==="reach"&&x.wave===wave+1),
  };
}
export function earliestSourceWave(g, source) {
  // Distinguish eligibility from an actual appearance (especially bosses).
  for(let w=source.from; w<=Math.min(99999,source.from+100);w++)
    if(g.waveRoster(w).some(z=>z.key===source.enemy&&z.count>0)) return w;
  return null;
}
