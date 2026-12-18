#!/usr/bin/env node
/**
 * Generates games/parkour/scene.json — Sky Parkour v3, a very long 3D
 * third-person parkour course (~30+ minutes for a typical player),
 * deployable from a developer account. Deterministic (seeded PRNG).
 *
 * Scene format v3 (consumed by the Android app's generic 3D runtime;
 * NO level data is built into the app):
 *   { format:"3d", spawn:{x,y,z}, platforms:[{x,y,z,w,d,h,color}],
 *     checkpoints:[{x,y,z}], finish:{x,y,z,w,d,h}, voidY }
 * Platform x/z are the box CENTER, y is the box base, top = y + h.
 * Spawn/checkpoint y is the player's feet height (standing on a pad top).
 *
 * Runtime physics (apps/android/www/index.html), units ~metres:
 *   walk 4.2 u/s, sprint 6 u/s, gravity 18 u/s^2, jump velocity 6.57 u/s,
 *   player AABB half-width 0.35, height 1.8.
 * Max jump height = 6.57^2/(2*18) = 1.20u.
 * Airtime to land `rise` higher: t = (6.57 + sqrt(6.57^2 - 2*18*rise))/18.
 * Every jump is validated at WALK speed (no sprint needed) with margin:
 * edge-to-edge AABB gap (incl. lateral offset) <= 75% of max walk jump
 * distance at that rise, rise <= 70% of max jump height.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WALK = 4.2, SPRINT = 6, GRAV = 18, JUMP = 6.57;
const MAX_RISE = (JUMP * JUMP) / (2 * GRAV); // 1.20
const TOTAL = 1400;
const CHECKPOINT_EVERY = 50;
const TOP_MIN = 0, TOP_MAX = 70;

let seed = 0x9e3779b9;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => a + rand() * (b - a);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const r2 = (v) => Math.round(v * 100) / 100;

function maxJumpDistance(rise, speed = WALK) {
  const disc = JUMP * JUMP - 2 * GRAV * rise;
  if (disc < 0) return 0;
  return speed * ((JUMP + Math.sqrt(disc)) / GRAV);
}
function aabbGap(a, b) {
  const dx = Math.max(0, Math.abs(b.x - a.x) - (a.w + b.w) / 2);
  const dz = Math.max(0, Math.abs(b.z - a.z) - (a.d + b.d) / 2);
  return Math.hypot(dx, dz);
}

const SECTIONS = [
  { name: "Warm-up flats",    color: "#4a6fd6", gap: [1.2, 1.9], size: [4.5, 6],   dy: [-0.4, 0.4],  turn: 0.004, lat: 0.3 },
  { name: "First gaps",       color: "#4a9ed6", gap: [1.6, 2.3], size: [4, 5.5],   dy: [-0.6, 0.6],  turn: 0.010, lat: 0.5 },
  { name: "Rolling hills",    color: "#3fbfae", gap: [1.8, 2.5], size: [3.8, 5],   dy: [-0.9, 0.9],  turn: 0.016, lat: 0.7 },
  { name: "Stair climbs",     color: "#57c785", gap: [1.5, 2.2], size: [3.5, 4.8], dy: "stairs",      turn: 0.012, lat: 0.5 },
  { name: "Narrow ledges",    color: "#a8c256", gap: [2.0, 2.7], size: [2.8, 3.8], dy: [-0.8, 0.8],  turn: 0.020, lat: 0.9 },
  { name: "High drops",       color: "#d6a84a", gap: [2.0, 2.8], size: [3.2, 4.5], dy: [-1.6, 0.6],  turn: 0.018, lat: 0.8 },
  { name: "Long jumps",       color: "#d67c4a", gap: [2.5, 3.2], size: [3.2, 4.5], dy: [-0.5, 0.5],  turn: 0.008, lat: 0.4 },
  { name: "Precision steps",  color: "#d65a6e", gap: [2.1, 2.8], size: [2.8, 3.4], dy: [-1.0, 1.0],  turn: 0.024, lat: 1.1 },
  { name: "Sky stairs",       color: "#9a5cd6", gap: [1.8, 2.6], size: [2.8, 4],   dy: "stairs-hard", turn: 0.020, lat: 0.8 },
  { name: "Final gauntlet",   color: "#6e4ad6", gap: [2.3, 3.1], size: [2.8, 4], dy: [-1.2, 1.1],  turn: 0.028, lat: 1.2 },
];
const PER_SECTION = TOTAL / SECTIONS.length;
const H = 1.2;

const platforms = [];
const checkpoints = [];
let top = 10;
platforms.push({ x: 0, y: r2(top - H), z: 0, w: 9, d: 9, h: H, color: "#7c5cff" });
let heading = 0;
let turnDir = 1, turnRun = 0;
let stairDir = 1, stairRun = 0;
let pathLength = 0;

for (let i = 1; i < TOTAL; i++) {
  const section = SECTIONS[Math.min(SECTIONS.length - 1, Math.floor(i / PER_SECTION))];
  const isCheckpoint = i % CHECKPOINT_EVERY === 0;
  const isFinish = i === TOTAL - 1;
  if (turnRun <= 0) { turnDir = pick([-1, 1]); turnRun = 18 + Math.floor(rand() * 30); }
  turnRun--;
  heading += turnDir * section.turn * between(0.4, 1.4);
  const dirX = Math.sin(heading), dirZ = Math.cos(heading);
  const perpX = dirZ, perpZ = -dirX;
  let dy;
  if (section.dy === "stairs" || section.dy === "stairs-hard") {
    if (stairRun <= 0) { stairDir = pick([-1, 1]); stairRun = 6 + Math.floor(rand() * 6); }
    stairRun--;
    dy = stairDir * between(section.dy === "stairs" ? 0.3 : 0.45, section.dy === "stairs" ? 0.55 : 0.8);
  } else {
    dy = between(section.dy[0], section.dy[1]);
  }
  let nextTop = Math.min(TOP_MAX, Math.max(TOP_MIN, top + dy));
  if (nextTop - top > 0.7 * MAX_RISE) nextTop = top + 0.7 * MAX_RISE;
  const size = isFinish ? 11 : isCheckpoint ? 6.5 : between(section.size[0], section.size[1]);
  const w = r2(size * between(0.85, 1.25));
  const d = r2(size * between(0.85, 1.25));
  const prev = platforms[platforms.length - 1];
  const extent = (p) => (p.w * Math.abs(dirX) + p.d * Math.abs(dirZ)) / 2;
  const maxGap = 0.75 * maxJumpDistance(nextTop - top);
  const gap = Math.min(between(section.gap[0], section.gap[1]), maxGap);
  const step = extent(prev) + gap + extent({ w, d });
  const lat = isCheckpoint || isFinish ? 0 : between(-section.lat, section.lat);
  const p = {
    x: r2(prev.x + dirX * step + perpX * lat),
    y: r2(nextTop - H),
    z: r2(prev.z + dirZ * step + perpZ * lat),
    w, d, h: H,
    color: isCheckpoint ? "#2fbf71" : isFinish ? "#ffd23f" : section.color,
  };
  let guard = 0;
  while (aabbGap(prev, p) > 0.75 * maxJumpDistance(nextTop - top) && guard++ < 40) {
    p.x = r2(p.x - dirX * 0.15); p.z = r2(p.z - dirZ * 0.15);
  }
  platforms.push(p);
  if (isCheckpoint && !isFinish) checkpoints.push({ x: p.x, y: r2(nextTop), z: p.z });
  pathLength += Math.hypot(p.x - prev.x, p.z - prev.z);
  top = nextTop;
}

const finishPad = platforms[platforms.length - 1];
const finishTop = finishPad.y + finishPad.h;
const minTop = Math.min(...platforms.map((p) => p.y + p.h));
const scene = {
  format: "3d",
  name: "Sky Parkour — The Long Run 3D",
  version: "3.0.0",
  spawn: { x: 0, y: r2(platforms[0].y + platforms[0].h), z: -2 },
  finish: { x: finishPad.x, y: r2(finishTop), z: finishPad.z, w: 5, d: 5, h: 4 },
  voidY: r2(minTop - 30),
  platforms,
  checkpoints,
};

let worstGapRatio = 0, worstRiseRatio = 0;
for (let i = 1; i < platforms.length; i++) {
  const a = platforms[i - 1], b = platforms[i];
  const rise = (b.y + b.h) - (a.y + a.h);
  const gap = aabbGap(a, b);
  const maxDist = maxJumpDistance(rise);
  if (gap > 0.75 * maxDist) throw new Error(`platform ${i}: gap ${gap.toFixed(2)} > 75% of max ${maxDist.toFixed(2)} (rise ${rise.toFixed(2)})`);
  if (rise > 0.7 * MAX_RISE) throw new Error(`platform ${i}: rise ${rise.toFixed(2)} too high`);
  if (b.w < 2 || b.d < 2) throw new Error(`platform ${i}: too narrow for player`);
  worstGapRatio = Math.max(worstGapRatio, gap / maxDist);
  worstRiseRatio = Math.max(worstRiseRatio, Math.max(0, rise) / MAX_RISE);
}
for (const cp of checkpoints) {
  const onPad = platforms.some((p) =>
    Math.abs(cp.x - p.x) <= p.w / 2 && Math.abs(cp.z - p.z) <= p.d / 2
    && Math.abs(cp.y - (p.y + p.h)) < 0.01);
  if (!onPad) throw new Error(`checkpoint at ${cp.x},${cp.z} not standing on a platform`);
}

const bytes = Buffer.byteLength(JSON.stringify(scene));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Gameverse", "games", "parkour", "scene.json");
writeFileSync(out, JSON.stringify(scene, null, 1) + "\n");
console.log(JSON.stringify({
  format: "3d",
  platforms: platforms.length,
  checkpoints: checkpoints.length,
  pathLengthUnits: Math.round(pathLength),
  sceneJsonBytesCompact: bytes,
  worstGapPctOfWalkMax: Math.round(worstGapRatio * 100),
  worstRisePctOfMax: Math.round(worstRiseRatio * 100),
  pureSprintMinutes: +(pathLength / SPRINT / 60).toFixed(1),
  pureWalkMinutes: +(pathLength / WALK / 60).toFixed(1),
  typicalMinutesAt1_4sPerPlatform: +(platforms.length * 1.4 / 60).toFixed(1),
  sections: SECTIONS.map((s) => s.name),
}, null, 2));
