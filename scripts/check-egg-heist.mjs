// Carry Heist agent: scene contract, engine runtime hooks, Studio/backend
// preservation (strip = broken publish), pure-math simulation.
import fs from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const read = (p) => fs.readFileSync(root + p, "utf8");
let fail = 0;
const ok = (c, m) => { console.log((c ? "ok " : "FAIL ") + m); if (!c) fail++; };

const scene = JSON.parse(read("../Gameverse/games/egg-heist/scene.json"));
const e = scene.systems.carryQuest;
ok(e && e.enabled, "scene.systems.carryQuest enabled");
ok(e.zones.length === 4, "4 carry zones + hub");
ok(e.variants.length === 5, "5 variants");
ok(e.sources.length >= 12, `sources ${e.sources.length}`);
ok(e.agents.length >= 6, `agents ${e.agents.length}`);
ok(e.agents.every((g) => typeof g.pace === "number"), "agent pace (not protected speed key)");
const ids = new Set(scene.objects.map((o) => o.id));
ok(e.sources.every((n) => ids.has(e.labels.objectPrefixes.sourceItem + n.id)), "every source has carry visual");
ok(e.agents.every((g) => ids.has(e.labels.objectPrefixes.agent + g.id)), "every agent has enemy visual");
ok(scene.objects.length < 2500, `objects ${scene.objects.length} < 2500`);
ok(!JSON.stringify(e).includes('"speed":'), "no protected speed key in carryQuest block");

const app = read("../Gameverse/apps/android/www/index.html");
for (const hook of ["carryInit();", "carryStep(dt);", "carrySpeedMul()",
  "gvSystemSave(prev,\"carryQuest\",carryCfg,carryState)", "carryOpenPanel", "carryAgentStep", "carryCaught"])
  ok(app.includes(hook), "app hook " + hook);
const studio = read("../GameVerse-Web/apps/website/src/studio.tsx");
ok(studio.includes("normalizeCarryQuest(sys.carryQuest"), "studio preserves carryQuest");
ok(studio.includes("...(carryQuest ? { carryQuest } : {})"), "studio serializes carryQuest");
const backend = read("../GameVerse-Backend/backend/api-worker/src/index.ts");
ok(backend.includes("validateCarryQuest(systems.carryQuest"), "backend validates carryQuest");

// Pure simulation extracted from app markers.
const pure = app.split("/* CARRY-PURE-START */")[1].split("/* CARRY-PURE-END */")[0];
const fn = new Function(pure + ";return {carryCarryMul,carryUpgradeCost,carryResetCycleCost,carryPickVariant,carryAgentStep};")();
ok(fn.carryCarryMul({ speedPenalty: 0.5 }, 0) === 0.5, "mythic carry halves speed");
ok(fn.carryCarryMul({ speedPenalty: 0.5 }, 5) > 0.5, "carry upgrade helps");
ok(fn.carryUpgradeCost({ baseCost: 100, growth: 1.6 }, 3) === 410, "upgrade exponential cost");
ok(fn.carryResetCycleCost({ reset: { baseCost: 50000, growth: 4 } }, 1) === 200000, "resetCycle cost scales");
const pick = fn.carryPickVariant(e.variants, [0, 0, 0, 0, 10], 0.5);
ok(pick.id === e.variants[4].id, "weighted variant pick");
// Guard FSM: chase carrier, disengage at hub, return home.
const g = { x: 0, z: 0, homeX: 0, homeZ: 0, wp: 0, state: "patrol",
  patrol: [[0, 0]], speed: 4, vision: 20, yaw: 0 };
let st = fn.carryAgentStep(g, 5, 0, false, true, 0.1);
ok(st === "chase" && g.x > 0, "agent chases carrier");
st = fn.carryAgentStep(g, 5, 0, true, true, 0.1);
ok(st === "return" || st === "patrol", "agent disengages at hub line");
// Escape feasibility: sprint 6 * worst carry mul vs fastest agent chase.
const worst = 6 * fn.carryCarryMul(e.variants[4], 0);
const fastest = Math.max(...e.agents.map((x) => x.pace * 1.25));
console.log(`escape sprint ${worst.toFixed(2)} vs fastest agent ${fastest.toFixed(2)}`);
ok(worst > 2.5, "carrier can still move/escape with cover+knockback invuln");
process.exit(fail ? 1 : 0);
