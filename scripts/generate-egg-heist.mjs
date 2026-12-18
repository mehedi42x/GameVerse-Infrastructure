#!/usr/bin/env node
/**
 * Generates games/egg-heist/scene.json + manifest.json — "Egg Heist",
 * an original low-poly egg-stealing simulator (Steal-an-Egg-inspired
 * loop, all names/art/layout original). Deterministic (seeded).
 *
 * Layout: Safe Hub at z -38..2 (spawn, shops, golden-egg monument),
 * then four gated zones along +Z, each 56 wide x 60 deep:
 *   Meadow  z   2..62   (free)        Crystal z  62..122 (400)
 *   Volcano z 122..182  (3,000)       Void    z 182..242 (12,000)
 * Every boundary is a themed wall with one arch chokepoint gap
 * (10/8/7/6 m); the carryQuest runtime enforces the locked-zone line
 * at zone.minZ and disengages agents inside the safeZone radius.
 *
 * Contract (scene.systems.carryQuest, generic system; game-specific
 * text/data in labels):
 * {enabled,legacySaveKey:"egg",labels{...},currencyName,
 *  startingCoins,safeZone{x,y,z,r},
 *  zones[{id,name,minZ,maxZ,unlockCost,agentSpeed,agentCount,
 *         variantWeights[common,uncommon,rare,epic,mythic]}],
 *  sources[{id,zone,x,y,z}], agents[{id,zone,archetype,x,y,z,
 *         patrol[[x,z]..],pace,vision,catchR}],
 *  variants[{id,name,color,weight,speedPenalty,transformSec,
 *            sellValue,yieldRate}],
 *  upgrades[{id,name,role,baseCost,growth,max}],
 *  reset{baseCost,growth,label,yieldBonus}}
 * Visuals: labels.objectPrefixes declare egg-<sourceId> sphere per
 * source and guard-<agentId> enemy per agent; the runtime
 * moves/hides/recolours them. Notes vs runtime:
 *  - source y is the nest base; runtime rests the egg at y+0.55.
 *  - agent chase speed = pace*1.25 in the runtime.
 *  - yieldRate is Egg Coins per SECOND per hatched pet.
 *  - upgrade ids speed/carry/hatch/income are preserved (save keys);
 *    role maps them to speed/carry/transform/yield (+4% move, -8%
 *    carry penalty, -10% hatch time, +15% pet income per level).
 *
 * Balance vs platform movement (walk 4.2, sprint 6): guard chase
 * speeds 3.6/4.1/4.6/5.1 — escapable sprinting with a light egg,
 * deadly with an epic/mythic egg until Swift Boots levels stack.
 * Cover is visual/stealth routing (runtime vision is distance-based).
 *
 * Area-stream friendly: ground is 14x10 m tiles, path in 10 m
 * strips, no object wider than ~14 m, decor spread evenly so 32 m
 * streaming cells each hold a modest slice. Total objects < 2,500
 * (asserted). Throws on any contract/layout violation.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "..", "Gameverse", "games", "egg-heist");

let seed = 0x5eed1234;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => a + rand() * (b - a);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const r2 = (v) => Math.round(v * 100) / 100;

/* ---------------- world constants ---------------- */
const HALF_W = 28;                 // playable x: -28..28
const HUB = { x: 0, y: 0, z: -20, r: 16 };
const ZONES = [
  { id: "meadow", name: "Meadow", minZ: 2, maxZ: 62, unlockCost: 0,
    guardSpeed: 2.9, guardCount: 2, eggWeights: [70, 22, 6, 2, 0],
    archetype: "sprout-sentinel", vision: 13, catchR: 1.4, gap: 10,
    ground: ["#3f9e4d", "#379145"], path: "#c9a86a", wall: "#7a5a36",
    wallTex: "wood", accent: "#f2c14e", guard: "#2e7d32",
    trees: ["#2e8b47", "#3aa655", "#57b34c"], rock: "#8d99ae",
    sign: "Meadow — free. Steal an egg, run it back to the hub!" },
  { id: "crystal", name: "Crystal", minZ: 62, maxZ: 122, unlockCost: 400,
    guardSpeed: 3.3, guardCount: 3, eggWeights: [35, 38, 20, 6, 1],
    archetype: "crystal-golem", vision: 15, catchR: 1.5, gap: 8,
    ground: ["#a8bfd4", "#9db2c9"], path: "#d7e6f2", wall: "#5b7a99",
    wallTex: "stone", accent: "#22d3ee", guard: "#2563eb",
    trees: ["#2f6f6a", "#3b8a80", "#4aa79b"], rock: "#7c93ad",
    sign: "Crystal — unlock for 400 Egg Coins. Faster golems!" },
  { id: "volcano", name: "Volcano", minZ: 122, maxZ: 182, unlockCost: 3000,
    guardSpeed: 3.7, guardCount: 4, eggWeights: [15, 30, 35, 16, 4],
    archetype: "magma-brute", vision: 17, catchR: 1.6, gap: 7,
    ground: ["#4a4038", "#403730"], path: "#6b5a4a", wall: "#2b211c",
    wallTex: "stone", accent: "#f97316", guard: "#dc2626",
    trees: ["#3f2d20", "#4a3423", "#33241a"], rock: "#57534e",
    sign: "Volcano — unlock for 3,000 Egg Coins. Magma brutes!" },
  { id: "void", name: "Void", minZ: 182, maxZ: 242, unlockCost: 12000,
    guardSpeed: 4.1, guardCount: 5, eggWeights: [5, 18, 35, 30, 12],
    archetype: "void-wraith", vision: 19, catchR: 1.7, gap: 6,
    ground: ["#2a2140", "#241c38"], path: "#43356b", wall: "#171126",
    wallTex: "brick", accent: "#e879f9", guard: "#7c3aed",
    trees: ["#3b2a5e", "#472f6e", "#2f2150"], rock: "#4c3a75",
    sign: "Void — unlock for 12,000 Egg Coins. Mythic eggs await!" },
];
const NEST_XZ = {
  meadow: [[-18, 14], [16, 16], [-8, 30], [20, 36], [-20, 48], [6, 54]],
  crystal: [[-20, 74], [14, 78], [-10, 90], [21, 98], [-18, 110], [8, 116]],
  volcano: [[-19, 134], [17, 136], [-9, 148], [22, 154], [-21, 166],
            [10, 170], [0, 177]],
  void: [[-20, 194], [18, 196], [-11, 208], [22, 214], [-21, 226],
         [9, 230], [0, 237]],
};
/* guard home + patrol rectangle half-extents [cx,cz,rx,rz] */
const GUARD_HOME = {
  meadow: [[-12, 32, 9, 14], [13, 42, 9, 13]],
  crystal: [[-13, 92, 10, 16], [14, 96, 9, 15], [0, 112, 16, 7]],
  volcano: [[-14, 150, 9, 16], [15, 152, 9, 16], [-12, 170, 11, 8],
            [13, 168, 10, 9]],
  void: [[-14, 210, 10, 16], [15, 212, 9, 16], [-13, 230, 11, 8],
         [14, 228, 10, 9], [0, 200, 18, 6]],
};
const RARITIES = [
  { id: "common", name: "Common", color: "#f5edd8", weight: 50,
    speedPenalty: 0.05, hatchSec: 20, sellValue: 30, petIncome: 0.3 },
  { id: "uncommon", name: "Uncommon", color: "#4ade80", weight: 28,
    speedPenalty: 0.10, hatchSec: 60, sellValue: 100, petIncome: 1 },
  { id: "rare", name: "Rare", color: "#38bdf8", weight: 14,
    speedPenalty: 0.16, hatchSec: 180, sellValue: 400, petIncome: 3.5 },
  { id: "epic", name: "Epic", color: "#c084fc", weight: 6,
    speedPenalty: 0.24, hatchSec: 480, sellValue: 1600, petIncome: 12 },
  { id: "mythic", name: "Mythic", color: "#fbbf24", weight: 2,
    speedPenalty: 0.34, hatchSec: 1200, sellValue: 7000, petIncome: 45 },
];
const UPGRADES = [
  { id: "speed", name: "Swift Boots", baseCost: 150, growth: 1.6, max: 12 },
  { id: "carry", name: "Egg Satchel", baseCost: 200, growth: 1.8, max: 7 },
  { id: "hatch", name: "Warm Incubator", baseCost: 250, growth: 1.7, max: 7 },
  { id: "income", name: "Pet Treats", baseCost: 300, growth: 1.75, max: 15 },
];

/* ---------------- builders ---------------- */
const platforms = [], objects = [];
let oid = 0;
function obj(type, x, y, z, sx, sy, sz, o = {}) {
  const it = { id: o.id || "o" + (oid++), type, x: r2(x), y: r2(y), z: r2(z),
    sx: r2(sx), sy: r2(sy), sz: r2(sz), color: o.color || "#ffffff" };
  if (o.color2) it.color2 = o.color2;
  if (o.texture) it.texture = o.texture;
  if (o.rotY) it.rotY = r2(o.rotY);
  if (o.solid != null) it.solid = o.solid;
  if (o.animation) it.animation = o.animation;
  if (o.logic) it.logic = o.logic;
  for (const k of ["role", "sign", "paint", "accent", "goods",
      "profile"])
    if (o[k] != null) it[k] = o[k];
  objects.push(it);
  return it;
}
const sign = (x, z, color, message, rotY = 0, s = 1) =>
  obj("sign", x, 1.05 * s, z, 2.2 * s, 2.1 * s, 0.28,
    { color, texture: "wood", rotY,
      logic: { onTouch: "message", message } });
const bob = (d = 0.22, sp = 0.8) =>
  ({ kind: "bob", distance: d, speed: sp, phase: r2(between(-3, 3)) });
const NO_ANIM = { kind: "none", axis: "y", distance: 0, speed: 0 };

/* clearance registry: scatter must avoid these (x,z,r) + main path */
const keepClear = [];
const clearOf = (x, z, pad = 0) =>
  Math.abs(x) > 4.6 + pad &&
  keepClear.every(([cx, cz, cr]) =>
    Math.hypot(x - cx, z - cz) > cr + pad);
function scatterSpot(minZ, maxZ, pad = 0) {
  for (let i = 0; i < 40; i++) {
    const x = between(-HALF_W + 2, HALF_W - 2);
    const z = between(minZ + 2, maxZ - 2);
    if (clearOf(x, z, pad)) return [x, z];
  }
  return null;
}

/* ---------------- ground tiles + paths ---------------- */
function groundTiles(minZ, maxZ, shades, tex) {
  for (let z = minZ; z < maxZ; z += 10)
    for (let cx = 0; cx < 4; cx++)
      platforms.push({ x: -21 + cx * 14, y: -0.55, z: z + 5, w: 14, d: 10,
        h: 1.1, color: shades[(cx + (z / 10 | 0)) % 2], texture: tex });
}
function pathStrips(minZ, maxZ, color, tex) {
  for (let z = minZ; z < maxZ; z += 10)
    platforms.push({ x: 0, y: -0.2, z: z + 5, w: 6, d: 10, h: 0.5,
      color, texture: tex });
}
groundTiles(-38, 2, ["#46a758", "#3f9e4d"], "grass");
pathStrips(-38, 2, "#d9c08a", "stone");
for (const zn of ZONES) {
  groundTiles(zn.minZ, zn.maxZ, zn.ground,
    zn.id === "meadow" ? "grass" : "stone");
  pathStrips(zn.minZ, zn.maxZ, zn.path,
    zn.id === "meadow" ? "wood" : "stone");
}

/* ---------------- perimeter walls ---------------- */
function wallRun(x0, z0, x1, z1, color, tex, h = 2.6) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / 8);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, seg = len / n;
    const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    obj("box", x0 + (x1 - x0) * t, h / 2, z0 + (z1 - z0) * t,
      horiz ? seg : 1.2, h, horiz ? 1.2 : seg,
      { color, texture: tex, solid: true });
  }
}
const bands = [{ minZ: -38, maxZ: 2, wall: "#7a5a36", wallTex: "wood" },
  ...ZONES];
for (const b of bands) {
  wallRun(-HALF_W - 0.6, b.minZ, -HALF_W - 0.6, b.maxZ, b.wall, b.wallTex);
  wallRun(HALF_W + 0.6, b.minZ, HALF_W + 0.6, b.maxZ, b.wall, b.wallTex);
}
wallRun(-HALF_W, -38.6, HALF_W, -38.6, "#7a5a36", "wood", 3);
wallRun(-HALF_W, 242.6, HALF_W, 242.6, "#171126", "brick", 3.4);

/* ---------------- gated chokepoints ---------------- */
for (const zn of ZONES) {
  const z = zn.minZ, g = zn.gap / 2;
  keepClear.push([0, z, zn.gap / 2 + 3]);
  for (const side of [-1, 1]) {
    const from = side * g, to = side * HALF_W;
    const n = Math.ceil(Math.abs(to - from) / 4);
    for (let i = 0; i < n; i++) {
      const cx = from + (to - from) * (i + 0.5) / n;
      obj("box", cx, 1.6, z, Math.abs(to - from) / n, 3.2, 1.2,
        { color: zn.wall, texture: zn.wallTex, solid: true });
      obj("box", cx, 3.35, z, Math.abs(to - from) / n, 0.3, 1.5,
        { color: zn.accent, solid: false }); // glowing trim line
    }
    /* pillar + egg topper + torch at each side of the gap */
    obj("cylinder", side * (g + 0.7), 2.3, z, 1.4, 4.6, 1.4,
      { color: zn.wall, texture: zn.wallTex, solid: true });
    obj("sphere", side * (g + 0.7), 5.15, z, 1.05, 1.35, 1.05,
      { color: zn.accent, solid: false, animation: bob(0.14, 0.7) });
    obj("cylinder", side * (g + 2.1), 1.1, z - 1.6, 0.22, 2.2, 0.22,
      { color: "#3f2d20", texture: "wood", solid: true });
    obj("sphere", side * (g + 2.1), 2.45, z - 1.6, 0.55, 0.7, 0.55,
      { color: zn.accent, solid: false, animation: bob(0.1, 1.6) });
  }
  obj("gate", 0, 3.1, z, zn.gap + 3.4, 6.2, 0.7,
    { color: zn.accent, color2: zn.wall, solid: false });
  sign(g + 3.6, z - 2.6, zn.wall, zn.sign, -18, 1.15);
}

/* ---------------- safe hub ---------------- */
keepClear.push([0, HUB.z, 7], [-19, -26, 7], [19, -26, 7],
  [-19, -11, 7], [19, -11, 7], [0, -33, 4]);
/* plaza rings + golden egg monument */
obj("cylinder", 0, 0.06, HUB.z, 17, 0.12, 17,
  { color: "#e8dcc0", texture: "stone", solid: false });
obj("cylinder", 0, 0.1, HUB.z, 13.4, 0.12, 13.4,
  { color: "#d9c08a", texture: "stone", solid: false });
obj("cylinder", 0, 0.14, HUB.z, 9.6, 0.12, 9.6,
  { color: "#b45309", texture: "stone", solid: false });
obj("cylinder", 0, 0.65, HUB.z, 4.6, 1.3, 4.6,
  { color: "#8a6a42", texture: "stone", solid: true });
obj("cylinder", 0, 1.45, HUB.z, 3.4, 0.35, 3.4,
  { color: "#c9a227", texture: "metal", solid: true });
obj("sphere", 0, 3.35, HUB.z, 2.3, 3.1, 2.3,
  { color: "#fbbf24", solid: false, animation: bob(0.18, 0.6) });
for (let i = 0; i < 8; i++) {
  const a = i / 8 * Math.PI * 2;
  obj("crystal", Math.cos(a) * 5.6, 0.85, HUB.z + Math.sin(a) * 5.6,
    0.7, 1.7, 0.7, { color: i % 2 ? "#22d3ee" : "#e879f9",
      solid: false, animation: bob(0.12, 0.9) });
}
/* hub shops: hatchery / sell / upgrades / rebirth + keepers.
   shop/market become generic station objects (sign/paint/accent/
   goods/role declared); the rebirth barn becomes a building with
   profile "barn" so its current visual is preserved. */
const hubShops = [
  ["station", -19, -26, "#dc2626", 90, "HATCHERY — stolen eggs hatch here into pets that earn Egg Coins.",
    { role: "transform", sign: "HATCHERY", paint: "#dc2626",
      accent: "#991b1b",
      goods: ["#22c55e", "#84cc16", "#eab308", "#16a34a", "#facc15"] }],
  ["station", 19, -26, "#16a34a", -90, "SELL — rarer eggs are worth far more. Check the Egg panel.",
    { role: "sell", sign: "SELL", paint: "#16a34a",
      accent: "#166534",
      goods: ["#f97316", "#f59e0b", "#84cc16", "#eab308", "#22c55e"] }],
  ["house", -19, -11, "#2563eb", 90, "UPGRADES — Swift Boots, Egg Satchel, Warm Incubator, Pet Treats.",
    { role: "upgrades", sign: "UPGRADES", paint: "#2563eb" }],
  ["building", 19, -11, "#7c3aed", -90, "REBIRTH SHRINE — reset for a permanent +25% pet income.",
    { role: "reset", sign: "REBIRTH SHRINE", paint: "#7c3aed",
      profile: "barn" }],
];
for (const [type, x, z, color, rotY, msg, decl] of hubShops) {
  obj(type, x, 2.4, z, 7.2, 4.8, 6.4,
    { color, texture: "wood", rotY, solid: true, ...decl });
  obj("cone", x, 5.9, z, 8.4, 2.2, 7.6,
    { color: "#5d4630", texture: "wood", rotY, solid: false });
  const fx = x + (x < 0 ? 4.6 : -4.6);
  sign(fx, z, color, msg, x < 0 ? 90 : -90);
  obj("npc", fx, 0.9, z + 2.6, 0.9, 1.8, 0.9,
    { color, solid: true, animation: NO_ANIM,
      logic: { onTouch: "message", message: msg } });
}
/* welcome arch + sign at spawn, benches, lamps along hub path */
obj("gate", 0, 3.1, -35.5, 11, 6.2, 0.7,
  { color: "#c9a227", color2: "#2e7d32", solid: false });
sign(4.4, -33.5, "#166534",
  "EGG HEIST — steal eggs from the zones, escape the guards, " +
  "bring eggs back inside this safe hub to hatch pets!", -15, 1.2);
for (const [x, z, rotY] of [[-7, -27, 90], [7, -27, -90],
                            [-7, -13, 90], [7, -13, -90]]) {
  obj("box", x, 0.45, z, 2.6, 0.25, 0.9,
    { color: "#8a5a2b", texture: "wood", rotY, solid: true });
  obj("box", x, 0.95, z, 2.6, 0.8, 0.18,
    { color: "#75502e", texture: "wood", rotY, solid: true });
}
function lamp(x, z, glow) {
  obj("cylinder", x, 1.5, z, 0.24, 3, 0.24,
    { color: "#334155", texture: "metal", solid: true });
  obj("sphere", x, 3.25, z, 0.62, 0.62, 0.62,
    { color: glow, solid: false, animation: bob(0.06, 1.2) });
}
for (let z = -34; z <= 238; z += 12) {
  const zn = ZONES.find((q) => z >= q.minZ && z < q.maxZ);
  lamp(-4.8, z, zn ? zn.accent : "#fde68a");
  lamp(4.8, z, zn ? zn.accent : "#fde68a");
  keepClear.push([-4.8, z, 1.2], [4.8, z, 1.2]);
}

/* ---------------- nests + eggs + guards (config) ---------------- */
const nests = [], guards = [];
for (const zn of ZONES) {
  NEST_XZ[zn.id].forEach(([x, z], i) => {
    const id = zn.id + "-" + (i + 1);
    nests.push({ id, zone: zn.id, x, y: 0.6, z });
    keepClear.push([x, z, 4.2]);
    /* nest visual: straw bowl, dark inner, rim tufts, glow ring */
    obj("cylinder", x, 0.28, z, 3.1, 0.56, 3.1,
      { color: "#a97c3f", texture: "wood", solid: false });
    obj("cylinder", x, 0.52, z, 2.3, 0.3, 2.3,
      { color: "#6b4a24", texture: "wood", solid: false });
    obj("cylinder", x, 0.05, z, 4.3, 0.1, 4.3,
      { color: zn.accent, solid: false });
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 + i;
      obj("cone", x + Math.cos(a) * 1.45, 0.62, z + Math.sin(a) * 1.45,
        0.55, 0.85, 0.55, { color: "#c9a86a", texture: "wood",
          rotY: a * 57.3, solid: false });
    }
    obj("sphere", x, 1.15, z, 1.05, 1.35, 1.05,
      { id: "egg-" + id, color: "#f5edd8", solid: false,
        animation: NO_ANIM });
  });
  GUARD_HOME[zn.id].forEach(([cx, cz, rx, rz], i) => {
    const id = zn.id + "-" + (i + 1);
    const sy = 2.2 + ZONES.indexOf(zn) * 0.35;
    guards.push({ id, zone: zn.id, archetype: zn.archetype,
      x: cx, y: r2(sy / 2), z: cz,
      patrol: [[cx - rx, cz - rz], [cx + rx, cz - rz],
               [cx + rx, cz + rz], [cx - rx, cz + rz]],
      pace: zn.guardSpeed,
      vision: zn.vision, catchR: zn.catchR });
    obj("enemy", cx, sy / 2, cz, 1.15 + ZONES.indexOf(zn) * 0.22, sy,
      1.0 + ZONES.indexOf(zn) * 0.18,
      { id: "guard-" + id, color: zn.guard, solid: true,
        animation: NO_ANIM });
  });
}

/* ---------------- cover (stealth routing) ---------------- */
const coverKinds = {
  meadow: ["hay", "bush", "rock", "fence"],
  crystal: ["crystal", "rock", "ice", "crystal"],
  volcano: ["rock", "obsidian", "rock", "obsidian"],
  void: ["crystal", "obsidian", "mushroom", "rock"],
};
for (const zn of ZONES) {
  const rows = [12, 24, 36, 48];
  rows.forEach((dz, ri) => {
    for (let x of (ri % 2 ? [-17, -7.5, 12] : [-12, 7.5, 17])) {
      const z = zn.minZ + dz + between(-2, 2);
      /* never bury a nest / landmark under cover: nudge sideways */
      if (!clearOf(x, z, 1.0)) x += x < 0 ? -5.5 : 5.5;
      if (!clearOf(x, z, 0.4)) continue;
      const kind = pick(coverKinds[zn.id]);
      keepClear.push([x, z, 3.4]);
      if (kind === "hay") {
        obj("cylinder", x, 0.95, z, 2.6, 1.9, 2.6,
          { color: "#d9b45c", texture: "wood", solid: true });
        obj("cylinder", x, 1.95, z, 1.9, 0.25, 1.9,
          { color: "#c9a86a", texture: "wood", solid: false });
      } else if (kind === "bush") {
        obj("sphere", x, 1.0, z, 3.2, 2.0, 3.2,
          { color: pick(zn.trees), texture: "grass", solid: true });
        obj("sphere", x + 1.2, 0.7, z + 0.8, 1.9, 1.4, 1.9,
          { color: pick(zn.trees), texture: "grass", solid: true });
      } else if (kind === "fence") {
        obj("box", x, 0.85, z, 4.2, 1.7, 0.35,
          { color: "#8a5a2b", texture: "wood",
            rotY: ri % 2 ? 0 : 90, solid: true });
      } else if (kind === "crystal") {
        obj("crystal", x, 1.25, z, 1.7, 2.5, 1.7,
          { color: zn.accent, solid: true, rotY: between(0, 360) });
        obj("crystal", x + 1.3, 0.8, z + 0.6, 1.0, 1.6, 1.0,
          { color: zn.id === "void" ? "#22d3ee" : "#a5f3fc",
            solid: true, rotY: between(0, 360) });
      } else if (kind === "ice") {
        obj("box", x, 1.0, z, 3.4, 2.0, 1.6,
          { color: "#cfe8f7", texture: "stone",
            rotY: between(-25, 25), solid: true });
      } else if (kind === "obsidian") {
        obj("cone", x, 1.3, z, 2.2, 2.6, 2.2,
          { color: zn.id === "void" ? "#241c38" : "#1c1917",
            texture: "stone", solid: true });
        obj("cone", x + 1.4, 0.85, z + 0.5, 1.4, 1.7, 1.4,
          { color: zn.accent, solid: false });
      } else if (kind === "mushroom") {
        obj("cylinder", x, 0.8, z, 0.8, 1.6, 0.8,
          { color: "#e9d5ff", solid: true });
        obj("sphere", x, 1.85, z, 3.0, 1.5, 3.0,
          { color: "#a855f7", solid: true });
      } else {
        obj("rock", x, 0.95, z, 3.1, 1.9, 2.6,
          { color: zn.rock, texture: "stone",
            rotY: between(0, 360), solid: true });
        obj("rock", x + 1.6, 0.55, z + 0.9, 1.7, 1.1, 1.5,
          { color: zn.rock, texture: "stone",
            rotY: between(0, 360), solid: true });
      }
    }
  });
}

/* ---------------- landmarks ---------------- */
/* Meadow: giant tree + pond */
keepClear.push([-23, 56, 6], [20, 24, 7]);
obj("tree", -23, 4.6, 56, 6.5, 9.2, 6.5,
  { color: "#1f7a3a", texture: "grass", solid: true });
obj("sphere", -23, 9.6, 56, 5.4, 3.6, 5.4,
  { color: "#2e8b47", texture: "grass", solid: false });
obj("cylinder", 20, 0.07, 24, 11, 0.14, 8,
  { color: "#38bdf8", solid: false });
obj("cylinder", 20, 0.1, 24, 8.6, 0.14, 6,
  { color: "#7dd3fc", solid: false });
for (let i = 0; i < 5; i++)
  obj("sphere", 20 + between(-3.4, 3.4), 0.22, 24 + between(-2.2, 2.2),
    0.8, 0.18, 0.8, { color: "#22c55e", solid: false });
/* Crystal: giant cluster + floating shards */
keepClear.push([23, 116, 6], [-23, 68, 5]);
obj("crystal", 23, 4.4, 116, 3.4, 8.8, 3.4,
  { color: "#22d3ee", solid: true, rotY: 20 });
obj("crystal", 20.6, 2.9, 113.6, 2.2, 5.8, 2.2,
  { color: "#a855f7", solid: true, rotY: 65 });
obj("crystal", 25.2, 2.2, 113.2, 1.7, 4.4, 1.7,
  { color: "#67e8f9", solid: true, rotY: 140 });
obj("crystal", -23, 3.2, 68, 2.6, 6.4, 2.6,
  { color: "#818cf8", solid: true, rotY: 40 });
for (let i = 0; i < 7; i++)
  obj("crystal", between(-22, 22), between(5.5, 8.5), between(68, 118),
    0.9, 1.9, 0.9, { color: pick(["#22d3ee", "#a855f7", "#67e8f9"]),
      solid: false, animation: bob(0.35, 0.7) });
/* Volcano: cone + lava cap + smoke + lava pools */
keepClear.push([-22, 176, 9], [21, 164, 6], [-20, 140, 6]);
obj("cone", -22, 5.5, 176, 13, 11, 13,
  { color: "#3a2e28", texture: "stone", solid: true });
obj("cylinder", -22, 10.6, 176, 4.2, 0.8, 4.2,
  { color: "#f97316", texture: "lava", solid: false });
obj("cylinder", -22, 11.05, 176, 2.6, 0.5, 2.6,
  { color: "#fbbf24", texture: "lava", solid: false });
for (let i = 0; i < 5; i++)
  obj("sphere", -22 + between(-1.6, 1.6), 12.4 + i * 1.5,
    176 + between(-1.6, 1.6), 2.2 + i * 0.7, 1.7 + i * 0.5, 2.2 + i * 0.7,
    { color: "#78716c", solid: false, animation: bob(0.3, 0.45) });
for (const [x, z, s] of [[21, 164, 9], [-20, 140, 7.5], [14, 128, 6]]) {
  obj("cylinder", x, 0.07, z, s, 0.14, s * 0.75,
    { color: "#ea580c", texture: "lava", solid: false });
  obj("cylinder", x, 0.11, z, s * 0.62, 0.14, s * 0.46,
    { color: "#fbbf24", texture: "lava", solid: false });
}
/* Void: portal behind the final nest + floating isles + stars */
keepClear.push([0, 240.5, 7]);
obj("gate", 0, 4.6, 240.5, 13, 9.2, 0.8,
  { color: "#e879f9", color2: "#171126", solid: false });
obj("sphere", 0, 4.6, 240.2, 3.4, 4.4, 1.2,
  { color: "#7c3aed", solid: false, animation: bob(0.25, 0.55) });
for (let i = 0; i < 8; i++) {
  const a = i / 8 * Math.PI * 2;
  obj("crystal", Math.cos(a) * 5.4, 4.6 + Math.sin(a) * 4.2, 240.2,
    0.8, 1.8, 0.8, { color: i % 2 ? "#22d3ee" : "#e879f9",
      solid: false, animation: bob(0.18, 0.8) });
}
for (let i = 0; i < 6; i++)
  obj("island", between(-24, 24), between(7, 11), between(190, 238),
    between(3.5, 5.5), 1.8, between(3.5, 5.5),
    { color: "#43356b", color2: "#241c38", texture: "stone",
      solid: false, animation: bob(0.4, 0.5) });
for (let i = 0; i < 26; i++)
  obj("star", between(-26, 26), between(9, 17), between(184, 240),
    0.85, 0.85, 0.3, { color: pick(["#fde68a", "#e879f9", "#67e8f9"]),
      solid: false,
      animation: { kind: "spin", speed: between(40, 110),
        phase: r2(between(0, 6)) } });

/* ---------------- scatter decor ---------------- */
function scatterBand(minZ, maxZ, theme) {
  const nTree = theme.trees, nRock = theme.rocks;
  for (let i = 0; i < nTree; i++) {
    const p = scatterSpot(minZ, maxZ, 0.6); if (!p) continue;
    const s = between(2.0, 3.4);
    obj("tree", p[0], s * 1.05, p[1], s, s * 2.1, s,
      { color: pick(theme.treeCols), texture: "grass",
        rotY: between(0, 360), solid: true });
  }
  for (let i = 0; i < nRock; i++) {
    const p = scatterSpot(minZ, maxZ, 0.4); if (!p) continue;
    const s = between(1.1, 2.3);
    obj("rock", p[0], s * 0.36, p[1], s, s * 0.72, s * 0.9,
      { color: theme.rock, texture: "stone",
        rotY: between(0, 360), solid: true });
  }
  for (let i = 0; i < theme.crystals; i++) {
    const p = scatterSpot(minZ, maxZ, 0.3); if (!p) continue;
    const s = between(0.8, 1.7);
    obj("crystal", p[0], s * 0.85, p[1], s * 0.62, s * 1.7, s * 0.62,
      { color: pick(theme.crystalCols), rotY: between(0, 360),
        solid: s > 1.25 });
    if (rand() < 0.6)
      obj("crystal", p[0] + between(-0.9, 0.9), s * 0.45,
        p[1] + between(-0.9, 0.9), s * 0.4, s * 0.95, s * 0.4,
        { color: pick(theme.crystalCols), rotY: between(0, 360),
          solid: false });
  }
  for (let i = 0; i < theme.tufts; i++) {
    const p = scatterSpot(minZ, maxZ, -0.6); if (!p) continue;
    const s = between(0.4, 0.68);
    obj("cone", p[0], s * 0.55, p[1], s, s * 1.15, s,
      { color: pick(theme.tuftCols), solid: false });
  }
  for (let i = 0; i < theme.bushes; i++) {
    const p = scatterSpot(minZ, maxZ, 0.4); if (!p) continue;
    const s = between(1.2, 2.1);
    obj("sphere", p[0], s * 0.42, p[1], s, s * 0.85, s,
      { color: pick(theme.treeCols), texture: "grass", solid: true });
  }
}
scatterBand(-38, 2, { trees: 14, rocks: 6, crystals: 4, tufts: 46,
  bushes: 10, treeCols: ZONES[0].trees, rock: "#8d99ae",
  crystalCols: ["#f2c14e", "#22d3ee"],
  tuftCols: ["#f43f5e", "#f2c14e", "#ffffff", "#57b34c", "#e879f9"] });
scatterBand(2, 62, { trees: 30, rocks: 13, crystals: 3, tufts: 62,
  bushes: 16, treeCols: ZONES[0].trees, rock: ZONES[0].rock,
  crystalCols: ["#f2c14e"],
  tuftCols: ["#f43f5e", "#f2c14e", "#ffffff", "#57b34c", "#fb923c"] });
scatterBand(62, 122, { trees: 20, rocks: 14, crystals: 30, tufts: 30,
  bushes: 8, treeCols: ZONES[1].trees, rock: ZONES[1].rock,
  crystalCols: ["#22d3ee", "#a855f7", "#67e8f9", "#818cf8"],
  tuftCols: ["#d7e6f2", "#a5f3fc", "#c4b5fd"] });
scatterBand(122, 182, { trees: 16, rocks: 20, crystals: 10, tufts: 26,
  bushes: 4, treeCols: ZONES[2].trees, rock: ZONES[2].rock,
  crystalCols: ["#f97316", "#ef4444", "#fbbf24"],
  tuftCols: ["#f97316", "#78716c", "#ef4444"] });
scatterBand(182, 242, { trees: 18, rocks: 14, crystals: 30, tufts: 34,
  bushes: 10, treeCols: ZONES[3].trees, rock: ZONES[3].rock,
  crystalCols: ["#e879f9", "#22d3ee", "#a855f7"],
  tuftCols: ["#e879f9", "#67e8f9", "#a855f7", "#43356b"] });
/* clouds over hub + meadow/crystal (void gets stars instead) */
for (let i = 0; i < 16; i++)
  obj("cloud", between(-30, 30), between(16, 24), between(-36, 150),
    between(4, 7), 1.5, between(2.6, 4),
    { color: "#f2f8fd", solid: false,
      animation: { kind: "move", axis: "x", distance: between(1.5, 3),
        speed: between(0.3, 0.6), phase: r2(between(0, 6)) } });

/* ---------------- polish pass ---------------- */
/* path edge stones, perimeter post caps, gate banners, hub planters */
for (let z = -36; z <= 240; z += 4) {
  const zn = ZONES.find((q) => z >= q.minZ && z < q.maxZ);
  for (const side of [-1, 1])
    obj("sphere", side * 3.45, 0.16, z + (side > 0 ? 2 : 0),
      0.55, 0.34, 0.55, { color: zn ? zn.accent : "#c9a227",
        solid: false });
}
for (let z = -34; z <= 238; z += 8) {
  const zn = ZONES.find((q) => z >= q.minZ && z < q.maxZ);
  for (const side of [-1, 1])
    obj("sphere", side * (HALF_W + 0.6), 2.95, z, 0.85, 1.05, 0.85,
      { color: zn ? zn.accent : "#f2c14e", solid: false,
        animation: bob(0.08, 0.9) });
}
for (const zn of ZONES)
  for (const side of [-1, 1]) {
    obj("box", side * (zn.gap / 2 + 0.7), 3.6, zn.minZ - 0.85,
      1.15, 2.3, 0.14, { color: zn.accent, solid: false });
    obj("sphere", side * (zn.gap / 2 + 0.7), 3.85, zn.minZ - 0.95,
      0.62, 0.8, 0.2, { color: "#ffffff", solid: false });
  }
for (const [x, z] of [[-11, -31], [11, -31], [-11, -6], [11, -6],
                      [-24, -19], [24, -19]]) {
  obj("cylinder", x, 0.4, z, 2.6, 0.8, 2.6,
    { color: "#8a5a2b", texture: "wood", solid: true });
  for (let i = 0; i < 7; i++)
    obj("cone", x + between(-0.85, 0.85), 1.05, z + between(-0.85, 0.85),
      0.5, 0.6, 0.5, { color: pick(["#f43f5e", "#f2c14e", "#e879f9",
        "#ffffff"]), solid: false });
}
/* zone floor medallions at each zone centre (off-path) */
for (const zn of ZONES)
  for (const side of [-1, 1]) {
    const x = side * 14, z = (zn.minZ + zn.maxZ) / 2;
    obj("cylinder", x, 0.05, z, 7, 0.1, 7,
      { color: zn.accent, solid: false });
    obj("cylinder", x, 0.09, z, 5.2, 0.1, 5.2,
      { color: zn.ground[0], solid: false });
  }

/* ---------------- scene + manifest ---------------- */
/* Game-specific labels/data for the generic carryQuest system:
   every egg-flavoured string and object prefix lives here in the
   package, never hardcoded in the engine. */
const CARRY_LABELS = {
  item: "egg", items: "eggs", variant: "rarity", variants: "rarities",
  source: "nest", sources: "nests", agent: "guard", agents: "guards",
  safeZone: "hub", safeZoneLabel: "safe hub",
  transformed: "pet", transformedPlural: "pets",
  transform: "hatch", transforming: "hatching",
  yield: "pet income", reset: "rebirth", resetLabel: "Rebirth",
  panelTitle: "Egg Heist", panelName: "Egg panel",
  objectPrefixes: { sourceItem: "egg-", agent: "guard-" },
  stations: {
    transform: { role: "transform", label: "HATCHERY",
      sign: "HATCHERY", paint: "#dc2626", accent: "#991b1b",
      goods: ["#22c55e", "#84cc16", "#eab308", "#16a34a", "#facc15"] },
    sell: { role: "sell", label: "SELL", sign: "SELL",
      paint: "#16a34a", accent: "#166534",
      goods: ["#f97316", "#f59e0b", "#84cc16", "#eab308", "#22c55e"] },
    upgrades: { role: "upgrades", label: "UPGRADES",
      sign: "UPGRADES", paint: "#2563eb" },
    reset: { role: "reset", label: "REBIRTH SHRINE",
      sign: "REBIRTH SHRINE", paint: "#7c3aed", profile: "barn" },
  },
  messages: {
    welcome: "Steal eggs from the zones and bring them back to " +
      "this safe hub to hatch pets!",
    welcomeToast: "Steal an egg, escape the guards, hatch a pet!",
    offline: "Pets earned +{amount} {currencyName} offline.",
    caught: "Caught! The egg went back to its nest.",
    secured: "{variant} egg secured! Hatching in {seconds}s",
    transformed: "Hatched a {variant} pet!",
    picked: "{variant} egg picked \u2014 RUN to the hub!",
    chasing: "\u26A0 GUARD CHASING \u2014 RUN!",
    carrying: "Carrying {variant} egg \u2192 hub",
    picking: "Picking\u2026 stay close",
    transforming: "Hatching\u2026 {seconds}s \u00B7 Pets {count}",
    status: "Pets {count} \u00B7 Stolen {picked}",
    lockedZone: "{zone} locked \u2014 unlock it in the Egg panel " +
      "({cost} {currencyName})",
    resetDone: "Rebirth! Permanent +25% pet income.",
    resetRow: "Rebirth \u00D7{count} (+25% pet income each)",
    noTransformed: "No pets yet",
  },
};
const UPGRADE_ROLE = { speed: "speed", carry: "carry",
  hatch: "transform", income: "yield" };
const carryQuest = {
  enabled: true, legacySaveKey: "egg", legacyStateKeys:{pending:"incubating",collectibles:"pets",resetCycles:"rebirths",picked:"stolen",transformed:"hatched",variant:"rarity"}, labels: CARRY_LABELS,
  currencyName: "Egg Coins", startingCoins: 100,
  safeZone: HUB,
  zones: ZONES.map((z) => ({ id: z.id, name: z.name, minZ: z.minZ,
    maxZ: z.maxZ, unlockCost: z.unlockCost,
    agentSpeed: z.guardSpeed, agentCount: z.guardCount,
    variantWeights: z.eggWeights })),
  sources: nests, agents: guards,
  variants: RARITIES.map((r) => ({ id: r.id, name: r.name,
    color: r.color, weight: r.weight, speedPenalty: r.speedPenalty,
    transformSec: r.hatchSec, sellValue: r.sellValue,
    yieldRate: r.petIncome })),
  upgrades: UPGRADES.map((u) => ({ ...u, role: UPGRADE_ROLE[u.id] })),
  reset: { baseCost: 60000, growth: 4, label: "Rebirth",
    yieldBonus: 0.25 },
};
const scene = {
  format: "3d", version: 4, name: "Egg Heist",
  spawn: { x: 0, y: 0, z: -33 },
  voidY: -25,
  sky: { color: "#7ec8f7", fogColor: "#cfeaf7", fog: 260 },
  bounds: { minX: -29.2, maxX: 29.2, minZ: -39.2, maxZ: 243.2 },
  rules: {},
  checkpoints: [],
  triggers: [{ x: 0, y: 1, z: -31, r: 5, action: "message",
    message: "Steal eggs from the zones and bring them back to " +
      "this safe hub to hatch pets!" }],
  platforms, objects, systems: { carryQuest },
  // Package-carried formulas/rules for the generic runtime. carryQuest
  // declarations above carry zones/sources/agents/variants/upgrades;
  // these formulas are evaluated by the app's safe expression engine.
  runtime: {
    version: 1, enabled: true,
    capabilities: ["entities", "ai", "physics", "inventory", "economy",
      "terrain-streaming", "hud", "input-actions", "audio", "vfx",
      "multiplayer", "save"],
    variables: { concept: "carryQuest" },
    formulas: {
      carryMultiplier: "1 - clamp(vars._args.penalty, 0, 0.6) * max(0.4, 1 - 0.08 * vars._args.carryLevel)",
      upgradeCost: "ceil(vars._args.baseCost * pow(max(1.05, vars._args.growth), vars._args.level))",
      resetCost: "ceil(vars._args.baseCost * pow(max(1.5, vars._args.growth), vars._args.cycles))",
      incomeMultiplier: "(1 + 0.25 * vars._args.resetCycles) * (1 + 0.15 * vars._args.incomeLevel)",
    },
    entities: [],
    terrain: { streaming: { cellSize: 32, loadRadius: 262,
      unloadRadius: 326 } },
    // No always-on context action: grow/carry interactions are
    // declared by the system/interactions data, so the engine context
    // button only appears for a real declared target.
    inputActions: [],
    hud: { elements: [] },
    multiplayer: { enabled: true, maxPlayers: 20, authority: "server",
      replicate: ["vars.concept"], tickRate: 20, interestRadius: 262 },
    save: { enabled: true, version: 1, autosave: true,
      include: ["variables", "player", "entities", "quests"] },
    events: { onStart: [{ op: "emit", event: "gameStart" }] },
  },
};
const manifest = {
  id: "egg-heist", title: "Egg Heist", version: "1.0.0",
  category: "simulator",
  description: "Steal eggs from guarded nests across four gated " +
    "zones — Meadow, Crystal, Volcano and the Void — escape the " +
    "guards, and hatch pets in the safe hub that earn Egg Coins " +
    "for upgrades, deeper zones and rebirth. Rarer eggs slow you " +
    "down but hatch into far richer pets.",
  entryScene: "scene.json", sceneFormat: "3d", sceneVersion: 4,
  maxPlayers: 20,
  characterSystem: { animation: "platform-controlled",
    characters: ["boy", "girl"], movement: "platform-controlled",
    protected: true },
  rules: { checkpoints: 0, fallRespawn: "spawn",
    scoring: "egg-coins", timerSec: 0, winCondition: "open-ended" },
  runtime: { version: 1, capabilities: ["ai", "inventory", "economy",
    "multiplayer", "save", "terrain-streaming"] },
  systems: { carryQuest: { legacySaveKey: "egg",
    currencyName: "Egg Coins", startingCoins: 100,
    zones: ZONES.length, sources: nests.length,
    agents: guards.length, variants: RARITIES.length } },
};

/* ---------------- validation ---------------- */
const fail = (m) => { throw new Error("egg-heist: " + m); };
if (objects.length >= 2500) fail(objects.length + " objects >= 2500");
const ids = new Set();
for (const o of objects) {
  if (ids.has(o.id)) fail("duplicate object id " + o.id);
  ids.add(o.id);
  if (Math.max(o.sx, o.sz) > 17.5) fail("oversized object " + o.id);
}
for (const zn of ZONES) {
  if (zn.eggWeights.length !== 5 ||
      zn.eggWeights.reduce((a, b) => a + b, 0) !== 100)
    fail(zn.id + " eggWeights must be 5 values summing to 100");
  const znNests = nests.filter((n) => n.zone === zn.id);
  const znGuards = guards.filter((g) => g.zone === zn.id);
  if (znGuards.length !== zn.guardCount)
    fail(zn.id + " guardCount mismatch");
  if (!znNests.length) fail(zn.id + " has no nests");
  for (const n of znNests) {
    if (n.z <= zn.minZ + 2 || n.z >= zn.maxZ - 2 || Math.abs(n.x) > 25)
      fail("nest " + n.id + " outside its zone");
    const egg = objects.find((o) => o.id === "egg-" + n.id);
    if (!egg || egg.type !== "sphere" || egg.x !== n.x || egg.z !== n.z)
      fail("egg visual missing/misplaced for nest " + n.id);
    for (const o of objects)
      if (o.solid && !o.id.startsWith("guard-") &&
          Math.hypot(o.x - n.x, o.z - n.z) < 2.9)
        fail("solid " + o.id + " blocks nest " + n.id);
  }
  for (const g of znGuards) {
    const vis = objects.find((o) => o.id === "guard-" + g.id);
    if (!vis || vis.type !== "enemy" || vis.x !== g.x || vis.z !== g.z)
      fail("guard visual missing/misplaced for " + g.id);
    if (g.pace !== zn.guardSpeed || "speed" in g)
      fail("guard " + g.id + " pace mismatch / protected speed key");
    for (const [px, pz] of g.patrol)
      if (pz <= zn.minZ + 1 || pz >= zn.maxZ - 1 || Math.abs(px) > 26)
        fail("guard " + g.id + " patrol leaves its zone");
  }
  /* gate gap corridor must be free of low solid objects */
  for (const o of objects) {
    if (o.solid && Math.abs(o.z - zn.minZ) < 1.4 &&
        Math.abs(o.x) < zn.gap / 2 - 0.4 && o.y - o.sy / 2 < 2.2)
      fail("gate gap blocked by " + o.id + " at " + zn.id);
  }
}
if (Math.hypot(scene.spawn.x - HUB.x, scene.spawn.z - HUB.z) > HUB.r)
  fail("spawn outside safeZone radius");
if (objects.some((o) => o.type === "shop" || o.type === "market"
    || o.type === "barn" || o.type === "plot"))
  fail("legacy object types shop/market/barn/plot present");
if (objects.filter((o) => o.type === "station").length !== 2
    || objects.filter((o) => o.type === "building"
      && o.profile === "barn").length !== 1)
  fail("expected 2 station objects + 1 barn-profile building");
if (carryQuest.sources.length !== 26 || carryQuest.agents.length !== 14
    || carryQuest.zones.length !== 4 || carryQuest.variants.length !== 5
    || scene.eggsteal)
  fail("carryQuest schema counts wrong / legacy eggsteal present");
for (const v of carryQuest.variants)
  if (!(v.transformSec > 0) || !(v.yieldRate > 0))
    fail("variant " + v.id + " missing transformSec/yieldRate");
for (const u of UPGRADES)
  if (!["speed", "carry", "hatch", "income"].includes(u.id))
    fail("upgrade id " + u.id + " not applied by runtime");

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "scene.json"), JSON.stringify(scene));
writeFileSync(join(outDir, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n");

const byType = {};
for (const o of objects) byType[o.type] = (byType[o.type] || 0) + 1;
console.log("Egg Heist generated:");
console.log("  objects:", objects.length,
  JSON.stringify(byType));
console.log("  platforms:", platforms.length,
  "| sources:", nests.length, "| agents:", guards.length,
  "| zones:", ZONES.length);
console.log("  scene.json:", JSON.stringify(scene).length, "bytes");
for (const zn of ZONES)
  console.log("  " + zn.name + ": z " + zn.minZ + ".." + zn.maxZ +
    " unlock " + zn.unlockCost + " guards " + zn.guardCount +
    " chase " + (zn.guardSpeed * 1.25).toFixed(2) +
    " sources " + nests.filter((n) => n.zone === zn.id).length);
