// Parkour Adventure: scene + generic runtime mechanics proof.
// Run: node scripts/check-parkour-adventure.mjs
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const scene = JSON.parse(readFileSync(
  new URL("../../Gameverse/games/parkour-adventure/scene.json", import.meta.url), "utf8"));
const assert = (c, m) => { if (!c) throw new Error(m); };

assert(html.includes('"2026-12-17 generic-runtime"'), "build stamp");
assert(scene.format === "3d" && scene.version === 4, "scene v4");
assert(scene.platforms.length >= 900 && scene.platforms.length <= 5000,
  "platform count " + scene.platforms.length);
assert(scene.objects.length >= 1500 && scene.objects.length <= 2000,
  "object count " + scene.objects.length);
assert(scene.checkpoints.length === 10, "10 checkpoints");
assert(scene.stages.length === 10, "10 stages");
assert(scene.finish && scene.spawn, "spawn+finish");
const bytes = Buffer.byteLength(JSON.stringify(scene));
assert(bytes < 2 * 1024 * 1024, "scene under 2MiB: " + bytes);

// No protected/control keys anywhere (backend rejects these).
const bad = new Set(["character","characters","boy","girl","model","rig",
  "movement","controller","avatar","speed","jump","gravity","controls",
  "hud","joystick","buttons","input"]);
const walk = (v, path) => {
  if (Array.isArray(v)) return v.forEach((x, i) => walk(x, path + "[" + i + "]"));
  if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      const norm = k.toLowerCase().replace(/[_-]/g, "");
      const objAnim = /\.objects\[\d+\]\.animation$/.test(path) && k === "speed";
      const runtimeDecl = path === "scene.runtime"
        && (k === "hud" || k === "inputActions");
      assert(!bad.has(norm) || objAnim || runtimeDecl || (k === "animation" && /\.objects\[\d+\]$/.test(path)),
        "protected key " + path + "." + k);
      walk(x, path + "." + k);
    }
};
walk(scene, "scene");

// Mechanics present in the shipped scene.
const types = {};
for (const o of scene.objects) types[o.type] = (types[o.type] || 0) + 1;
for (const t of ["island","spike","hammer","crystal","cloud","ladder",
    "spring","gate","coin","tree"])
  assert(types[t] > 0, "object type present: " + t);
const kills = scene.objects.filter((o) => o.logic?.onTouch === "kill");
const knockbacks = scene.objects.filter((o) => o.logic?.onTouch === "knockback");
const springs = scene.objects.filter((o) => o.logic?.onTouch === "spring");
const cycles = scene.objects.filter((o) => o.cycle);
const crumbles = scene.objects.filter((o) => o.crumble);
const climbs = scene.objects.filter((o) => o.climb);
const swings = scene.objects.filter((o) => o.animation?.kind === "swing");
const movers = scene.objects.filter((o) => o.animation?.kind === "move" && o.solid);
assert(kills.length >= 40, "hazards " + kills.length);
assert(knockbacks.length >= 60, "knockback traps " + knockbacks.length);
assert(knockbacks.every((o) => o.logic.amount >= 11 && o.animation),
  "every knockback trap is animated with throw power");
assert(!scene.objects.some((o) => o.type === "spike" && o.animation?.kind === "move" && !o.logic),
  "moving crusher spikes must kill, not pass through");
assert(springs.length >= 6, "springs " + springs.length);
assert(cycles.length >= 30, "timed platforms " + cycles.length);
assert(crumbles.length >= 10, "crumbling " + crumbles.length);
assert(climbs.length >= 8, "ladders " + climbs.length);
assert(swings.length >= 8, "hammers " + swings.length);
assert(movers.length >= 15, "moving platforms " + movers.length);

// Pure runtime helpers, extracted from the shipped app.
const code = html.split("/* GV4-PURE-START */")[1].split("/* GV4-PURE-END */")[0];
const api = new Function(code + `; return {gvCycleState, gvSpringVy, gvKnockbackVelocity,
  gvClimbVy, gvStageIndex, gvNormObj, gvAnimPos, gvRules};`)();
// cycle: period 4, on 2.4 -> on, warning, gone, wraps
assert(api.gvCycleState({ period: 4, on: 2.4, phase: 0 }, 0.5) === 1, "cycle on");
assert(api.gvCycleState({ period: 4, on: 2.4, phase: 0 }, 2.0) === 2, "cycle warn");
assert(api.gvCycleState({ period: 4, on: 2.4, phase: 0 }, 3.0) === 0, "cycle gone");
assert(api.gvCycleState({ period: 4, on: 2.4, phase: 0 }, 4.5) === 1, "cycle wraps");
assert(api.gvCycleState(null, 1) === 1, "no cycle = solid");
assert(api.gvSpringVy(11.5) === 11.5 && api.gvSpringVy(999) === 20
  && api.gvSpringVy(0) === 11, "spring velocity clamp");
assert(api.gvClimbVy(1, false) > 0 && api.gvClimbVy(-1, false) < 0
  && api.gvClimbVy(0, false) === 0 && api.gvClimbVy(0, true) > 0, "climb vy");
assert(api.gvStageIndex(scene.stages, -1) === 0, "stage at spawn");
assert(api.gvStageIndex(scene.stages, 0) === 1, "stage after cp1");
assert(api.gvStageIndex(scene.stages, 9) === 9, "final stage");
// swing: head below pivot, swings in z, phase offsets it
const hammer = api.gvNormObj({ type: "hammer", x: 0, y: 10, z: 0,
  sx: 1.7, sy: 1.5, sz: 1.7,
  animation: { kind: "swing", distance: 3.6, speed: 3, amplitude: 0.92, phase: 0 },
  logic: { onTouch: "kill" } }, 0);
hammer._animKind = "swing";
const h0 = api.gvAnimPos(hammer, 0);
const h1 = api.gvAnimPos(hammer, 0.6);
assert(Math.abs(h0.y - (10 - 3.6)) < 0.01 && Math.abs(h0.z) < 0.01,
  "hammer hangs below pivot");
assert(Math.abs(h1.z) > 1 && h1.y > h0.y, "hammer swings up/sideways");
// moving platform position actually changes (carry delta source)
const mover = api.gvNormObj({ type: "box", x: 0, y: 5, z: 0,
  sx: 3, sy: 0.6, sz: 3, solid: true,
  animation: { kind: "move", axis: "z", distance: 2.6, speed: 1.8, phase: 0 } }, 1);
mover._animKind = "move";
const m0 = api.gvAnimPos(mover, 0), m1 = api.gvAnimPos(mover, 0.8);
assert(Math.abs(m1.z - m0.z) > 1, "moving platform travels");
// runtime source agents: carry delta fix, kill/spring/climb wired
for (const needle of ["hadPos ? pos.x - px", 'action === "kill"',
    'action === "spring"', "scene._climbObjs", "Checkpoint activated!",
    "_cycleState === 0", "hudProgress", "drawGhostFrame",
    "ghost frame shows its return spot"])
  assert(html.includes(needle), "runtime wired: " + needle);
// GrowVerse regression anchors still present
for (const needle of ["station", "growApplyParcelSlot", "btnSprint",
    "girl-boy-lowpoly".replace("girl-boy-lowpoly", "boy-rigged")])
  assert(html.includes(needle), "grow anchor: " + needle);

console.log("parkour-adventure OK:", JSON.stringify({
  platforms: scene.platforms.length, objects: scene.objects.length,
  checkpoints: scene.checkpoints.length, bytes,
  kills: kills.length, springs: springs.length, cycles: cycles.length,
  crumbles: crumbles.length, climbs: climbs.length, swings: swings.length,
  movers: movers.length, types,
}));

// v1.1 redesign agents: no candy checker/balloon, guide rails present
assert(!scene.objects.some((o) => o.texture === "checker"),
  "no checker texture (childish)");
assert(!scene.platforms.some((p) => p.texture === "checker"),
  "no checker platforms");
assert(types.balloon === undefined && (types.house || 0) <= 1,
  "no balloon/house dressing");
const rails = scene.objects.filter((o) => o.type === "box" && !o.solid
  && o.sy <= 0.16 && (o.sx > 4 || o.sz > 4));
assert(rails.length >= 20, "moving-platform guide rails " + rails.length);
const candy = ["#f472b6", "#86efac", "#a3e635", "#fde047", "#fb7185"];
assert(!scene.objects.some((o) => candy.includes(o.color)),
  "no candy pastel object colours");
console.log("parkour v1.1 agents OK: rails", rails.length);

// v1.1.1 invisible-object regression: the old whole-scene
// 3,000,000-float cap filled from far cells first (staticTris was
// exactly 125,000, 158/272 ranges zero incl. all spawn ranges,
// chunksDrawn 0). Per-cell buffers + spawn-first progressive draw
// must stay; no whole-scene cap may come back.
assert(!html.includes("STATIC_MAX_FLOATS"),
  "no whole-scene static cap (objects skipped)");
for (const needle of ["function gvStreamRadii()",
    "function finalizeSub(cell)",
    "Near area (64 m) always completes",
    "Unload far cells/groups",
    "gl.bindBuffer(gl.ARRAY_BUFFER, rc.buf)"])
  assert(html.includes(needle), "per-cell chunk fix: " + needle);
console.log("parkour chunk-cap regression agents OK");

// v1.2 trap knockback + Studio-strip regression: Studio used to drop
// kill/spring/swing/hammer/spike on publish (pass-through traps).
const studio = readFileSync(new URL("../../GameVerse-Web/apps/website/src/studio.tsx", import.meta.url), "utf8");
for (const needle of ['"island" | "spike" | "hammer"', '"swing"',
    '"kill" | "spring" | "knockback"', "cycle?:", "crumble?: boolean",
    "phase?: number; amplitude?: number"])
  assert(studio.includes(needle), "studio preserves: " + needle);
for (const needle of ['action === "knockback"', "gvKnockbackVelocity",
    "Swept overlap", "_prevPos", "Rotating disc: carry"])
  assert(html.includes(needle), "trap runtime: " + needle);
// Spinner throw is tangential+outward, never zero / through-bar.
const kv = api.gvKnockbackVelocity(
  { animation: { kind: "spin", speed: 100 } },
  { x: 0, z: 0 }, { x: 0, z: 0 }, 2, 0, 14, 1 / 60);
assert(Math.hypot(kv[0], kv[2]) > 13 && kv[1] > 6 && Math.abs(kv[2]) > 5,
  "spinner throws tangentially: " + kv);
console.log("parkour v1.2 knockback agents OK: knockbacks", knockbacks.length);

// v1.2.1 timed-plate wave direction: engine ph=(t+phase)%period,
// solid while ph<on, so a plate turns ON at t=(-phase) mod period.
// Consecutive cycle-box runs are built entry->exit along the path;
// turn-on times must step FORWARD by period/n plate to plate, or
// the appear wave runs backwards (far plate first, player stranded
// — Mehedi's stage-1 report 2026-12-17).
const timedRuns = [];
let run = [];
scene.objects.forEach((o, i) => {
  if (o.cycle && o.type === "box") {
    if (run.length && i !== run[run.length - 1].i + 1) {
      timedRuns.push(run); run = [];
    }
    run.push({ i, ...o });
  }
});
if (run.length) timedRuns.push(run);
assert(timedRuns.length >= 10, "timed plate sequences " + timedRuns.length);
let timedPlates = 0;
for (const g of timedRuns) {
  timedPlates += g.length;
  const period = g[0].cycle.period, step = period / g.length;
  const turnOn = g.map((o) =>
    (((-o.cycle.phase) % period) + period) % period);
  for (let k = 1; k < g.length; k++) {
    let d = (turnOn[k] - turnOn[k - 1]) % period;
    if (d < 0) d += period;
    assert(Math.abs(d - step) < 0.02,
      "timed wave forward: run@" + g[0].i + " plate " + k +
      " turn-on delta " + d.toFixed(2) + " != step " + step.toFixed(2) +
      " (wave reversed?)");
  }
}
console.log("parkour v1.2.1 timed-wave agents OK:",
  timedRuns.length, "sequences,", timedPlates, "plates forward");
