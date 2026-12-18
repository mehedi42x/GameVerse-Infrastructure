// Regression: focus id must be localId, world-key saves repair,
// locked north itemKinds transStart to one-side cells, growth finishes.
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const scene = JSON.parse(readFileSync(new URL("../../Gameverse/games/farmverse/scene.json", import.meta.url), "utf8"));
const assert = (c, m) => { if (!c) throw new Error(m); };
assert(html.includes('GV_BUILD = "2026-12-17 generic-runtime"'), "stamp");
assert(scene.interactions.interactables[0].idField === "localId", "scene idField");
// Run shipped generic engine: hit id is local, not world.
const code = html.split("/*interactions-start*/")[1].split("/*interactions-end*/")[0];
const api = new Function(code + "; return {gvFocusTarget};")();
const cell = scene.systems.growGrid.cells.find(p => p.parcel === 0 && p.localId === "plot-6");
const hit = api.gvFocusTarget(scene, {x:cell.x, y:0, z:cell.z+1}, 0);
assert(hit.id === "plot-6", `focus id local, got ${hit.id}`);
// Run shipped grow pure functions with owner-state save.
const pure = html.split("/* GROW-PURE-START */")[1].split("/* GROW-PURE-END */")[0];
const gvNum = (v, d) => isFinite(Number(v)) ? Number(v) : d;
const gvLegacyVal = (raw, cfg, key) => {
  if (!raw || typeof raw !== "object") return undefined;
  if (raw[key] != null) return raw[key];
  const lk = cfg && cfg.legacyStateKeys && cfg.legacyStateKeys[key];
  return lk ? raw[lk] : undefined;
};
const gvLabel = (cfg, key, fallback) => {
  const v = cfg && cfg.labels && (cfg.labels[key] != null
    ? cfg.labels[key] : cfg.labels.messages && cfg.labels.messages[key]);
  return v != null && String(v) !== "" ? String(v) : fallback;
};
const F = new Function("gvNum", "gvLegacyVal", "gvLabel", pure + `; return {growNormConfig, growNormState,
  growCellUnlocked, growReady, growProgress, growCollect, growWater};`)(gvNum, gvLegacyVal, gvLabel);
const cfg = F.growNormConfig(scene.systems.growGrid, scene.objects);
cfg.cells.forEach(p => { p.id = p.parcel === 0 ? p.localId : p.worldId; });
const now = Date.now();
const raw = { coins: 5404, starterGranted: true, unlockV28: true,
  unlockedCells: ["plot-1","plot-2","plot-3","plot-4","plot-5",
    "plot-6","plot-7","plot-8","plot-9","plot-10","land0-plot-16"],
  cells: {
    // old mango on locked north starter, ready long ago
    "plot-2": { state:"growing", kindId:"mango", startedAt: now-7200e3,
      boosted:true, boostedAt: now-7200e3 },
    // new start saved under world key (invisible bug)
    "land0-plot-7": { state:"growing", kindId:"carrot",
      startedAt: now-1000, boosted:false, boostedAt:null },
  } };
const st = F.growNormState(raw, cfg);
assert(!st.cells["land0-plot-7"], "world key merged away");
assert(st.cells["plot-7"]?.kindId === "carrot", "new start visible at local key");
assert(st.cells["plot-2"].state === "empty", "locked north cell emptied by transStart");
const mangoHome = Object.keys(st.cells).find(id => st.cells[id].kindId === "mango");
assert(mangoHome && ["plot-6","plot-8","plot-9","plot-10",
  "plot-16","plot-17","plot-18","plot-19","plot-20"].includes(mangoHome),
  `mango transGrowing one-side, got ${mangoHome}`);
assert(!F.growCellUnlocked(st, cfg, "plot-2"), "north starter locked again");
assert(F.growCellUnlocked(st, cfg, mangoHome), "mango home unlocked");
const mango = cfg.itemKinds.find(c => c.id === "mango");
assert(F.growReady(st.cells[mangoHome], mango, now), "old start finishes (ready)");
assert(F.growCollect(st, cfg, mangoHome, now).ok, "old start harvests");
console.log("start-id-fix: focus localId, world-key repair, transStart, collect OK");
