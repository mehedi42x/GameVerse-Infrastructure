#!/usr/bin/env node
/**
 * Generates games/parkour-adventure/scene.json — "Parkour Adventure",
 * Mehedi's 10-stage, ~30-minute colorful low-poly floating-island
 * parkour (docs/PARKOUR_ADVENTURE_SPEC.md). Deterministic (seeded).
 *
 * Scene format v4 (generic runtime mechanics, nothing hardcoded):
 * platforms + objects (island/spike/hammer/crystal/cloud/ladder/
 * spring/gate/balloon), animation move/spin/bob/swing with phase,
 * cycle {period,on,phase} timed platforms, crumble, climb,
 * logic collect/kill/spring, stages metadata, sky, bounds.
 *
 * Physics (apps/android/www/index.html): walk 4.2, sprint 6,
 * gravity 18, jump 6.57 (max rise 1.20), player half 0.35, h 1.8.
 * Every surface-to-surface transition is validated below:
 * normal jumps at WALK speed with margin (long-jump modules are
 * sprint-validated and counted), moving-platform boarding/alighting
 * at nearest approach, spring launches ballistically, ladders by
 * climb adjacency, bridges by contiguous planks. Throws on any
 * impossible transition.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WALK = 4.2, SPRINT = 6, GRAV = 18, JUMP = 6.57;
const MAX_RISE = (JUMP * JUMP) / (2 * GRAV); // 1.199

let seed = 0x51ab3c9d;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => a + rand() * (b - a);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const r2 = (v) => Math.round(v * 100) / 100;

const STAGES = [
  /* v1.1 mature premium palette (no candy pastel / checker):
     deep mineral tones, stone/metal/wood, one luminous accent. */
  { name: "Green Starter Island", diff: 0.38,
    tops: ["#1f9d63", "#178a52", "#27b06e", "#2f9e6e"], under: "#5d4630",
    rim: "#14532d", accent: "#e8b33c", accent2: "#2dd4bf", tex: "grass" },
  { name: "Floating Sky World", diff: 0.48,
    tops: ["#2b7fc1", "#2563eb", "#38a3d1", "#3b82c4"], under: "#475569",
    rim: "#1e3a5f", accent: "#f2c14e", accent2: "#67e8f9", tex: "stone" },
  { name: "Rotating Machine Island", diff: 0.56,
    tops: ["#8c3b2e", "#a34a2a", "#7c2d3e", "#96502c"], under: "#292524",
    rim: "#431407", accent: "#f59e0b", accent2: "#38bdf8", tex: "metal" },
  { name: "Narrow Bridge Valley", diff: 0.63,
    tops: ["#8a5a2b", "#75502e", "#5f7a3a", "#4d6b35"], under: "#44403c",
    rim: "#3f2d18", accent: "#38bdf8", accent2: "#e8b33c", tex: "wood" },
  { name: "Climbing Mountain", diff: 0.70,
    tops: ["#4d7c4f", "#3e6b45", "#8d8577", "#6f6a5e"], under: "#3f3a33",
    rim: "#2c3a2e", accent: "#e8b33c", accent2: "#fb923c", tex: "stone" },
  { name: "Spike and Trap Island", diff: 0.78,
    tops: ["#4c2a72", "#3b1f5e", "#334155", "#5e2445"], under: "#171226",
    rim: "#1e1033", accent: "#f43f5e", accent2: "#f2c14e", tex: "stone" },
  { name: "Lava Volcano World", diff: 0.92,
    tops: ["#9a3d16", "#83350f", "#57534e", "#44403c"], under: "#1c1917",
    rim: "#2a1206", accent: "#fbbf24", accent2: "#ef4444", tex: "stone" },
  { name: "Extreme Jump World", diff: 0.85,
    tops: ["#6d28a8", "#5b21b6", "#8b2f7d", "#4338a8"], under: "#2e1065",
    rim: "#2a0a4a", accent: "#67e8f9", accent2: "#f2c14e", tex: "stone" },
  { name: "Advanced Parkour City", diff: 0.97,
    tops: ["#155e75", "#1d4e89", "#3b2f7a", "#6d2455"], under: "#1e293b",
    rim: "#0f2233", accent: "#f2c14e", accent2: "#2dd4bf", tex: "metal" },
  { name: "Final Extreme Castle", diff: 1.0,
    tops: ["#c9a227", "#b8860b", "#d9c27a", "#a86a1c"], under: "#5c3d12",
    rim: "#4a2f08", accent: "#dc2626", accent2: "#7c3aed", tex: "brick" },
];

const platforms = [], objects = [], checkpoints = [], surfaces = [];
let oid = 0;
function obj(type, x, y, z, sx, sy, sz, o = {}) {
  const it = { id: "o" + (oid++), type, x: r2(x), y: r2(y), z: r2(z),
    sx: r2(sx), sy: r2(sy), sz: r2(sz) };
  if (o.rotY) it.rotY = r2(o.rotY);
  if (o.color) it.color = o.color;
  if (o.color2) it.color2 = o.color2;
  if (o.texture && o.texture !== "none") it.texture = o.texture;
  if (o.solid !== undefined) it.solid = o.solid;
  if (o.animation) it.animation = o.animation;
  if (o.logic) it.logic = o.logic;
  if (o.cycle) it.cycle = o.cycle;
  if (o.crumble) it.crumble = true;
  if (o.climb) it.climb = true;
  objects.push(it);
  return it;
}
function plat(x, top, z, w, d, color, tex, h = 1.0) {
  const p = { x: r2(x), y: r2(top - h), z: r2(z), w: r2(w), d: r2(d),
    h: r2(h), color };
  if (tex && tex !== "none") p.texture = tex;
  platforms.push(p);
  return p;
}

/* Cursor: current landing surface + heading (radians, dir=sin/cos). */
let cur = null, heading = 0, stageIdx = 0, pathLen = 0;
const dir = () => [Math.sin(heading), Math.cos(heading)];
const perp = () => [Math.cos(heading), -Math.sin(heading)];
const extent = (w, d) => {
  const [dx, dz] = dir();
  return (w * Math.abs(dx) + d * Math.abs(dz)) / 2;
};
function surface(x, z, top, w, d, kind, extra = {}) {
  const s = { x, z, top, w, d, kind, stage: stageIdx, wait: 0, ...extra };
  if (cur) pathLen += Math.hypot(x - cur.x, z - cur.z);
  surfaces.push(s);
  cur = s;
  return s;
}
function islandAt(x, z, top, w, d, st, color) {
  obj("island", x, top - 1.46, z, Math.max(1.2, w - 0.18), 3.0,
    Math.max(1.2, d - 0.18),
    { color, color2: st.under, texture: st.tex, solid: false });
}
/** A landing pad: platform + floating-island visual. */
function padAt(x, z, top, w, d, kind = "pad", extra = {}) {
  const st = STAGES[stageIdx];
  const color = extra.color || pick(st.tops);
  plat(x, top, z, w, d, st.rim, st.tex, 0.85);
  plat(x, top + 0.05, z, Math.max(0.8, w - 0.55),
    Math.max(0.8, d - 0.55), color, st.tex, 0.14);
  if (!extra.noIsland) islandAt(x, z, top, w, d, st, color);
  return surface(x, z, top, w, d, kind, extra);
}
/** Next pad ahead: gap = edge-to-edge along heading, lat = sideways. */
function nextPad(gap, dy, w, d, lat = 0, kind = "pad", extra = {}) {
  const [dx, dz] = dir(), [px, pz] = perp();
  let step = extent(cur.w, cur.d) + gap + extent(w, d);
  let x = cur.x + dx * step + px * lat;
  let z = cur.z + dz * step + pz * lat;
  /* Diagonal headings + lateral offset inflate the true AABB gap
     past the intended gap; pull the pad back until it matches. */
  const gapOf = (cx, cz) => Math.hypot(
    Math.max(0, Math.abs(cx - cur.x) - (cur.w + w) / 2),
    Math.max(0, Math.abs(cz - cur.z) - (cur.d + d) / 2));
  let guard = 0;
  while (gapOf(x, z) > gap + 0.12 && guard++ < 60) {
    step -= 0.12;
    x = cur.x + dx * step + px * lat;
    z = cur.z + dz * step + pz * lat;
  }
  heading += between(-0.055, 0.055) * (1 + STAGES[stageIdx].diff);
  return padAt(x, z, cur.top + dy, w, d, kind, extra);
}
function coinArc(x, y, z, n = 3) {
  const [dx, dz] = dir();
  for (let i = 0; i < n; i++)
    obj("coin", x + dx * (i - (n - 1) / 2) * 1.1,
      y + Math.sin((i + 0.5) / n * Math.PI) * 0.7,
      z + dz * (i - (n - 1) / 2) * 1.1, 0.68, 0.68, 0.16,
      { color: "#e8b33c", solid: false,
        animation: { kind: "spin", speed: 140, phase: i * 0.4 },
        logic: { onTouch: "collect", amount: 10 } });
}
function dressSide(st, big = false) {
  /* Off-path floating dressing island: tree/rock/crystal/cloud/house. */
  const [px, pz] = perp();
  const side = rand() < 0.5 ? -1 : 1;
  const dist = between(11, 22);
  const x = cur.x + px * side * dist + between(-4, 4);
  const z = cur.z + pz * side * dist + between(-4, 4);
  const top = cur.top + between(-3.5, 2.5);
  const w = big ? between(7, 10) : between(3.5, 6);
  const color = pick(st.tops);
  plat(x, top, z, w, w, color, st.tex, 0.9);
  islandAt(x, z, top, w, w, st, color);
  const kind = pick(["tree", "tree", "rock", "crystal", "gate", "rock"]);
  if (kind === "tree")
    obj("tree", x, top + 1.9, z, 2.4, 4.0, 2.4,
      { color: pick(["#14532d", "#166534", "#1b5e3b"]), solid: false });
  else if (kind === "rock")
    obj("rock", x, top + 0.6, z, 2.2, 1.5, 2.2,
      { color: "#94a3b8", solid: false });
  else if (kind === "crystal")
    obj("crystal", x, top + 1.1, z, 1.3, 2.4, 1.3,
      { color: st.accent, solid: false,
        animation: { kind: "bob", distance: 0.25, speed: 0.7,
          phase: between(0, 6) } });
  else /* ruined monument arch on its own islet */
    obj("gate", x, top + 2.0, z, 4.6, 4.2, 0.6,
      { color: st.rim, color2: st.accent,
        rotY: between(0, 360), solid: false });
  if (rand() < 0.22)
    obj("cloud", x + between(-9, 9), top - between(4, 8), z + between(-9, 9),
      between(4, 7), 1.4, between(2.5, 4),
      { color: "#eaf4fc", solid: false,
        animation: { kind: "move", axis: "x", distance: 2.2, speed: 0.5,
          phase: between(0, 9) } });
}

/* ---- Obstacle modules. Each advances the cursor and records
   surfaces for validation. diff 0..1 scales gap/size/speed. ---- */
function mJumps(n, opt = {}) {
  const st = STAGES[stageIdx], d = st.diff;
  for (let i = 0; i < n; i++) {
    const size = opt.size || between(2.95 - d * 0.75, 3.85 - d * 0.9);
    const gap = opt.gap || between(2.0 + d * 0.7, 2.6 + d * 0.8);
    const dy = opt.dy !== undefined ? opt.dy : between(-0.62, 0.62) * (0.75 + d * 0.55);
    const lat = opt.lat ? (i % 2 ? opt.lat : -opt.lat) : between(-1.0, 1.0) * (0.45 + d);
    /* Long gap + big rise is the impossible combo: cap rise there. */
    const dyC = gap > 2.55 ? Math.min(dy, 0.22) : dy;
    const prev = cur;
    nextPad(gap, dyC, size, size, lat);
    if (i % 6 === 2) coinArc((prev.x + cur.x) / 2, Math.max(prev.top, cur.top) + 1.1,
      (prev.z + cur.z) / 2, 2);
  }
}
function mStairs(n, up = true) {
  for (let i = 0; i < n; i++)
    nextPad(between(0.95, 1.45), (up ? 1 : -1) * between(0.5, 0.72),
      between(2.6, 3.3), between(2.6, 3.3), between(-0.65, 0.65));
}
function mBridge(planks, width, broken = false, rails = true) {
  const st = STAGES[stageIdx];
  const [dx, dz] = dir(), [px, pz] = perp();
  const start = cur;
  let cx = cur.x, cz = cur.z;
  const stepLen = 1.55;
  for (let i = 0; i < planks; i++) {
    const gapHere = broken && i > 0 && i % 4 === 3;
    const adv = extent(cur.w, cur.d) + (gapHere ? 1.15 : 0.22) + stepLen / 2;
    cx = cur.x + dx * adv; cz = cur.z + dz * adv;
    const sway = Math.sin(i * 0.9) * 0.18;
    const top = start.top + Math.sin(i / Math.max(1, planks - 1) * Math.PI) * 0.35;
    plat(cx, top, cz, width, stepLen,
      gapHere ? "#c2410c" : pick(["#7c4a21", "#8a5a2b", "#6b4423"]),
      "wood", 0.32);
    surface(cx, cz, top, width, stepLen, "bridge",
      { wait: i === 0 ? 0.4 : 0 });
    if (rails && i % 3 === 0) {
      for (const sd of [-1, 1])
        obj("cylinder", cx + px * sd * (width / 2 - 0.08), top + 0.45,
          cz + pz * sd * (width / 2 - 0.08), 0.14, 0.9, 0.14,
          { color: "#7c4a21", solid: false });
    }
    if (i % 5 === 2) coinArc(cx, top + 1.2, cz, 1);
  }
  /* support island under bridge middle */
  islandAt((start.x + cx) / 2, (start.z + cz) / 2, start.top - 0.4,
    4.5, 4.5, st, pick(st.tops));
  nextPad(1.2, 0, 4.6, 4.6, 0);
}
function mMoving(vertical = false, perpMove = false) {
  const st = STAGES[stageIdx];
  const amp = vertical ? between(1.1, 1.6) : between(2.2, 3.0);
  const size = 3.1;
  const gap = vertical ? 1.5 : 2.6;
  const [dx, dz] = dir();
  const step = extent(cur.w, cur.d) + gap + amp + size / 2;
  const x = cur.x + dx * step, z = cur.z + dz * step;
  const top = cur.top + (vertical ? 0.4 : 0);
  const axis = vertical ? "y" : (Math.abs(dx) > Math.abs(dz) ? "x" : "z");
  const speed = 1.85 + st.diff * 1.15;
  obj("box", x, top - 0.3, z, size, 0.6, size,
    { color: st.accent, color2: st.under, texture: st.tex, solid: true,
      animation: { kind: "move", axis, distance: r2(amp),
        speed: r2(speed), phase: between(0, 4) } });
  /* Guide rails + end stops: the block's full travel is visible,
     so it never looks "shifted away from the middle" — the player
     reads exactly where it goes and waits for it. */
  const [px2, pz2] = perp();
  for (const sd of [-1, 1]) {
    if (vertical)
      obj("box", x + px2 * sd * (size / 2 + 0.35), top - 0.3,
        z + pz2 * sd * (size / 2 + 0.35), 0.16, amp * 2 + 1.6, 0.16,
        { color: st.rim, color2: st.accent, solid: false });
    else
      obj("box", x + px2 * sd * (size / 2 + 0.35), top - 0.85,
        z + pz2 * sd * (size / 2 + 0.35),
        axis === "x" ? amp * 2 + size : 0.16, 0.14,
        axis === "z" ? amp * 2 + size : 0.16,
        { color: st.rim, color2: st.accent, solid: false });
  }
  surface(x, z, top, size, size, "moving",
    { amp: vertical ? 0 : amp, ampY: vertical ? amp : 0, wait: 1.1 });
  nextPad(vertical ? 1.5 : 2.4, vertical ? 0.9 : 0, 4.4, 4.4, 0);
}
function mRotDisc() {
  const st = STAGES[stageIdx];
  const [dx, dz] = dir();
  const step = extent(cur.w, cur.d) + 1.7 + 1.9;
  const x = cur.x + dx * step, z = cur.z + dz * step;
  const top = cur.top + 0.15;
  obj("cylinder", x, top - 0.3, z, 3.8, 0.6, 3.8,
    { color: st.rim, color2: st.accent, texture: st.tex, solid: true,
      animation: { kind: "spin", speed: 58 + st.diff * 48,
        phase: between(0, 4) } });
  obj("cylinder", x, top + 0.55, z, 0.5, 1.1, 0.5,
    { color: st.under, solid: true });
  surface(x, z, top, 3.4, 3.4, "disc", { wait: 0.7 });
  nextPad(1.7, 0, 4.4, 4.4, 0);
}
function mDisappear(n, crumble = false) {
  const st = STAGES[stageIdx];
  for (let i = 0; i < n; i++) {
    const size = 2.65 - st.diff * 0.5;
    const gap = between(1.95, 2.5 + st.diff * 0.6);
    const [dx, dz] = dir();
    const step = extent(cur.w, cur.d) + gap + size / 2;
    const x = cur.x + dx * step, z = cur.z + dz * step;
    const top = cur.top + between(-0.3, 0.3);
    const period = 3.4 - st.diff * 0.9;
    obj("box", x, top - 0.28, z, size, 0.56, size,
      { color: crumble ? pick(st.tops) : st.accent,
        color2: st.accent2, texture: st.tex, solid: true,
        ...(crumble ? { crumble: true }
          : { cycle: { period: r2(period), on: r2(period * 0.5),
              /* Engine: ph=(t+phase)%period, solid while ph<on, so a
                 plate turns ON at t=(-phase) mod period — bigger phase
                 = earlier. Phase must DECREASE along the player's
                 entry->exit path or the appear wave runs backwards
                 (far plate first). phase=(period - i*period/n)%period
                 makes plate i turn on at t=i*period/n: one by one,
                 forward, in the direction the player travels. */
              phase: r2((period - i * period / n) % period) } }) });
    surface(x, z, top, size, size, crumble ? "crumble" : "timed",
      { wait: crumble ? 0.25 : 0.8 });
  }
  nextPad(1.5, 0, 4.6, 4.6, 0);
}
function hazardPad(kind) {
  /* Big pad with a timed hazard crossing it; jump over / time it. */
  const st = STAGES[stageIdx];
  const s = nextPad(1.6, 0, 5.8, 5.8, 0, "hazard", { wait: 0.9 });
  const [dx, dz] = dir();
  const headingDeg = heading * 180 / Math.PI;
  if (kind === "spinner") {
    obj("cylinder", s.x, s.top + 0.55, s.z, 0.55, 1.1, 0.55,
      { color: st.under, solid: true });
    obj("box", s.x, s.top + 0.55, s.z, 5.6, 0.5, 0.55,
      { color: "#b91c1c", color2: "#e8b33c", solid: false,
        animation: { kind: "spin", speed: 78 + st.diff * 62,
          phase: between(0, 4) },
        logic: { onTouch: "knockback", amount: Math.round(11 + st.diff * 5), message: "Spinning bar!" } });
  } else if (kind === "hammer") {
    const arm = 3.6;
    obj("hammer", s.x, s.top + arm, s.z, 1.7, 1.5, 1.7,
      { color: "#991b1b", color2: "#e8b33c", rotY: headingDeg,
        solid: false,
        animation: { kind: "swing", distance: arm,
          speed: 3.3 + st.diff * 1.4, amplitude: 0.98,
          phase: between(0, 4) },
        logic: { onTouch: "knockback", amount: Math.round(12 + st.diff * 5), message: "Hammer hit!" } });
    /* support arch over the pad */
    const [px, pz] = perp();
    for (const sd of [-1, 1])
      obj("box", s.x + px * sd * 3.1, s.top + 2.2, s.z + pz * sd * 3.1,
        0.45, 4.4, 0.45, { color: st.under, solid: false });
    obj("box", s.x, s.top + 4.55, s.z, 6.8, 0.45, 0.45,
      { color: st.under, rotY: headingDeg + 90, solid: false });
  } else if (kind === "ball") {
    const [px, pz] = perp();
    const axis = Math.abs(px) > Math.abs(pz) ? "x" : "z";
    obj("sphere", s.x, s.top + 1.0, s.z, 1.7, 1.7, 1.7,
      { color: "#334155", texture: "metal", solid: false,
        animation: { kind: "move", axis, distance: 2.3,
          speed: 3.1 + st.diff * 1.5, phase: between(0, 4) },
        logic: { onTouch: "knockback", amount: Math.round(11 + st.diff * 5), message: "Swinging ball!" } });
    obj("cone", s.x, s.top + 2.6, s.z, 0.5, 1.2, 0.5,
      { color: "#94a3b8", solid: false });
  } else if (kind === "crusher") {
    obj("box", s.x, s.top + 2.5, s.z, 3.4, 1.6, 3.4,
      { color: "#475569", color2: "#ef4444", texture: "metal",
        solid: false,
        animation: { kind: "move", axis: "y", distance: 1.55,
          speed: 2.6 + st.diff * 1.2, phase: between(0, 4) },
        logic: { onTouch: "kill", message: "Crushed!" } });
    obj("spike", s.x, s.top + 1.55, s.z, 3.0, 0.7, 3.0,
      { color: "#e2e8f0", color2: "#334155", solid: false,
        animation: { kind: "move", axis: "y", distance: 1.55,
          speed: 2.6 + st.diff * 1.2, phase: 0 },
        logic: { onTouch: "kill", message: "Crushed!" } });
    objects[objects.length - 1].animation.phase =
      objects[objects.length - 2].animation.phase;
  } else if (kind === "spikes") {
    obj("spike", s.x, s.top + 0.4, s.z, 5.6, 0.8, 1.5,
      { color: "#e2e8f0", color2: "#334155", rotY: headingDeg,
        solid: false,
        logic: { onTouch: "kill", message: "Spikes!" } });
  }
  return s;
}
function mLavaStones(n) {
  const st = STAGES[stageIdx];
  const start = cur;
  const [dx, dz] = dir();
  /* lava pool below the stones */
  const poolLen = n * 4.6 + 6;
  const px = start.x + dx * (poolLen / 2), pz = start.z + dz * (poolLen / 2);
  plat(px, start.top - 1.5, pz, 13, poolLen, "#f97316", "lava", 0.5);
  obj("box", px, start.top - 1.28, pz, 12.6, 0.45, poolLen - 0.4,
    { color: "#ea580c", texture: "lava", solid: false,
      logic: { onTouch: "kill", message: "Lava!" } });
  for (let i = 0; i < n; i++) {
    const size = between(2.5, 3.2) - st.diff * 0.3;
    nextPad(between(1.6, 2.2), between(-0.25, 0.35), size, size,
      between(-0.9, 0.9), "lava-stone", { color: pick(["#57534e", "#78716c", "#44403c"]) });
    if (i % 3 === 1) coinArc(cur.x, cur.top + 1.3, cur.z, 1);
  }
  nextPad(1.6, 0.3, 5.2, 5.2, 0);
}
function mSpring() {
  const st = STAGES[stageIdx];
  const s = nextPad(1.4, 0, 3.6, 3.6, 0, "spring-pad", { wait: 0.5 });
  obj("spring", s.x, s.top + 0.26, s.z, 1.5, 0.52, 1.5,
    { color: "#f43f5e", solid: false,
      logic: { onTouch: "spring", amount: 11.5 } });
  /* launch target: rise 2.6, gap 4.2 — ballistic-validated */
  nextPad(3.95, 2.75, 3.6, 3.6, 0, "spring-target", { via: "spring" });
  coinArc((s.x + cur.x) / 2, cur.top + 0.6, (s.z + cur.z) / 2, 3);
}
function mLadder(height = 4.2) {
  const st = STAGES[stageIdx];
  const base = nextPad(1.3, 0, 4.4, 4.4, 0, "ladder-base", { wait: 0.4 });
  const [dx, dz] = dir();
  const topX = base.x + dx * 3.4, topZ = base.z + dz * 3.4;
  const topY = base.top + height;
  /* cliff wall + top ledge */
  plat(topX, topY, topZ, 5.2, 5.2, pick(st.tops), st.tex, height + 1.2);
  islandAt(topX, topZ, topY, 5.2, 5.2, st, pick(st.tops));
  const ladX = base.x + dx * 1.55, ladZ = base.z + dz * 1.55;
  obj("ladder", ladX, base.top + height / 2, ladZ, 1.3, height + 0.6, 0.4,
    { color: "#b45309", color2: "#f59e0b",
      rotY: heading * 180 / Math.PI, solid: false, climb: true });
  surface(topX, topZ, topY, 5.2, 5.2, "ladder-top",
    { via: "climb", climbH: height, wait: height / 2.9 });
}
function mBeam(len = 9) {
  const st = STAGES[stageIdx];
  const [dx, dz] = dir();
  const bw = 0.78 - STAGES[stageIdx].diff * 0.18;
  const w = Math.abs(dx) > Math.abs(dz) ? len : bw;
  const d = Math.abs(dx) > Math.abs(dz) ? bw : len;
  let step = extent(cur.w, cur.d) + 0.9 + len / 2;
  let x = cur.x + dx * step, z = cur.z + dz * step;
  /* Diagonal heading inflates the true AABB gap to a narrow beam;
     pull back until the entry gap is the intended ~0.9 (this was
     the "block shifted / missing in the middle" class of bug). */
  const gapOf = (cx, cz) => Math.hypot(
    Math.max(0, Math.abs(cx - cur.x) - (cur.w + w) / 2),
    Math.max(0, Math.abs(cz - cur.z) - (cur.d + d) / 2));
  let guard = 0;
  while (gapOf(x, z) > 1.05 && guard++ < 80) {
    step -= 0.12; x = cur.x + dx * step; z = cur.z + dz * step;
  }
  const top = cur.top + 0.1;
  plat(x, top, z, w, d, pick(st.tops), st.tex, 0.5);
  surface(x, z, top, w, d, "beam", { wait: 0.8 });
  nextPad(1.2, 0, 4.4, 4.4, 0);
}
function mTimedGate() {
  const st = STAGES[stageIdx];
  const s = nextPad(1.4, 0, 5.6, 5.6, 0, "gate-pad", { wait: 1.0 });
  const [dx, dz] = dir();
  const gx = s.x + dx * 2.2, gz = s.z + dz * 2.2;
  obj("door", gx, s.top + 1.5, gz, 3.4, 3.0, 0.4,
    { color: st.accent, rotY: heading * 180 / Math.PI, solid: true,
      cycle: { period: 4.2, on: 2.2, phase: between(0, 3) } });
  nextPad(1.6, 0, 4.6, 4.6, 0);
}
function checkpointIsland(label) {
  const st = STAGES[stageIdx];
  const s = nextPad(1.6, 0.2, 9.5, 9.5, 0, "checkpoint",
    { color: "#178a52" });
  checkpoints.push({ x: r2(s.x), y: r2(s.top), z: r2(s.z) });
  const [dx, dz] = dir(), [px, pz] = perp();
  obj("gate", s.x - dx * 3.4, s.top + 2.3, s.z - dz * 3.4, 5.6, 4.6, 0.6,
    { color: st.accent, color2: st.accent2,
      rotY: heading * 180 / Math.PI, solid: false });
  for (const sd of [-1, 1]) {
    obj("tree", s.x + px * sd * 3.6, s.top + 1.6, s.z + pz * sd * 3.6,
      2.3, 3.8, 2.3, { color: "#14532d", solid: false });
    obj("crystal", s.x + px * sd * 2.4 - dx * 2.4, s.top + 0.9,
      s.z + pz * sd * 2.4 - dz * 2.4, 0.9, 1.7, 0.9,
      { color: st.accent, solid: false,
        animation: { kind: "bob", distance: 0.22, speed: 0.8,
          phase: sd } });
  }
  obj("sign", s.x + px * 3.4 + dx * 2.6, s.top + 0.9,
    s.z + pz * 3.4 + dz * 2.6, 1.8, 1.8, 0.25,
    { color: "#b45309", rotY: heading * 180 / Math.PI, solid: false,
      logic: { onTouch: "message", message: label } });
  coinArc(s.x + dx * 2.8, s.top + 1.3, s.z + dz * 2.8, 3);
  return s;
}

/* ---- Assemble the 10 stages ---- */
const stageStats = [];
let lastDressAt = 0;
function maybeDress(st) {
  if (surfaces.length - lastDressAt >= 14) {
    lastDressAt = surfaces.length;
    dressSide(st, rand() < 0.3);
  }
}
function runModules(st, modules, targetSurfaces) {
  const startCount = surfaces.length;
  let i = 0, guard = 0;
  while (surfaces.length - startCount < targetSurfaces && guard++ < 80) {
    const [fn, ...args] = modules[i % modules.length];
    fn(...args);
    maybeDress(st);
    i++;
  }
}

/* Spawn island (stage 1 start) */
stageIdx = 0;
{
  const st = STAGES[0];
  const s = padAt(0, 0, 12, 11, 11, "spawn", { color: "#1f9d63" });
  obj("gate", 0, s.top + 2.5, -3.6, 6.4, 5.0, 0.6,
    { color: "#c9a227", color2: "#178a52", solid: false });
  obj("sign", 3.6, s.top + 0.9, 1.5, 1.9, 1.9, 0.25,
    { color: "#b45309", solid: false,
      logic: { onTouch: "message",
        message: "Parkour Adventure! Reach the castle. Coins = score." } });
  for (const sd of [-1, 1]) {
    obj("tree", sd * 4.0, s.top + 1.7, -2.5, 2.5, 4.1, 2.5,
      { color: "#14532d", solid: false });
    obj("crystal", sd * 3.2, s.top + 0.9, 3.4, 0.9, 1.7, 0.9,
      { color: "#2dd4bf", solid: false,
        animation: { kind: "bob", distance: 0.22, speed: 0.8, phase: sd } });
  }
  dressSide(st, true);
}
const spawn = { x: 0, y: 12, z: -1.5 };

const PLANS = [
  /* 1 Green Starter — hard from the start: zigzag, narrow bridge,
     spinner, timed pads, hammer; no baby steps. */
  [[mJumps, 7, { lat: 1.6 }], [mBridge, 9, 2.1, true], [hazardPad, "spinner"],
   [mMoving], [mDisappear, 4], [mRotDisc], [mJumps, 6],
   [hazardPad, "hammer"], [mBridge, 8, 1.9, true], [mMoving, true]],
  /* 2 Sky: moving h/v, disappearing, rotating, narrow, timed */
  [[mJumps, 6, { lat: 1.7 }], [mMoving], [mDisappear, 5], [mRotDisc],
   [mJumps, 6, { size: 2.35 }], [mMoving, true], [hazardPad, "ball"],
   [mBeam, 9], [mJumps, 6], [mMoving]],
  /* 3 Machine: hammers, spinning bars, swinging balls, discs, gates */
  [[mJumps, 5], [hazardPad, "spinner"], [hazardPad, "hammer"],
   [mRotDisc], [hazardPad, "ball"], [mTimedGate], [mJumps, 5, { lat: 1.7 }],
   [hazardPad, "spinner"], [mMoving], [hazardPad, "hammer"]],
  /* 4 Bridge Valley: narrow/broken/swinging bridges, falling blocks */
  [[mBridge, 14, 1.9], [mJumps, 5], [mBridge, 13, 1.65, true],
   [mDisappear, 5, true], [mBeam, 11], [mBridge, 14, 1.75],
   [hazardPad, "hammer"], [mMoving], [mBridge, 12, 1.55, true]],
  /* 5 Mountain: ladders, ledges, vertical movers, high gaps */
  [[mStairs, 6, true], [mLadder, 4.6], [mJumps, 5, { lat: 1.6 }],
   [mMoving, true], [mBeam, 10], [mLadder, 5.4], [mJumps, 6],
   [hazardPad, "ball"], [mDisappear, 5], [mLadder, 5.0]],
  /* 6 Trap: spikes, balls, crushers, spike walls, timed doors */
  [[hazardPad, "spikes"], [mJumps, 5, { lat: 1.7 }], [hazardPad, "crusher"],
   [hazardPad, "ball"], [mTimedGate], [mDisappear, 5, true],
   [hazardPad, "spinner"], [mJumps, 5], [hazardPad, "crusher"],
   [hazardPad, "spikes"]],
  /* 7 Lava: lava stones, moving lava blocks, fire bars, crumbling */
  [[mLavaStones, 7], [mJumps, 5], [hazardPad, "spinner"],
   [mDisappear, 5, true], [mLavaStones, 8], [mMoving],
   [hazardPad, "hammer"], [mBeam, 10], [mLavaStones, 7]],
  /* 8 Extreme Jump: springs, tiny pads, disappearing, towers */
  [[mSpring], [mJumps, 6, { size: 2.15, gap: 2.9 }], [mDisappear, 5],
   [mSpring], [mMoving], [mJumps, 6, { size: 2.0, gap: 3.05 }],
   [mRotDisc], [mSpring], [mDisappear, 5], [mStairs, 6, true]],
  /* 9 City: combos, hammer bridge, wall jumps, stairs, spike bridge */
  [[mMoving], [hazardPad, "hammer"], [mJumps, 6, { lat: 1.9 }],
   [mStairs, 6, true], [hazardPad, "spikes"], [mDisappear, 5],
   [mSpring], [mTimedGate], [hazardPad, "spinner"], [hazardPad, "crusher"]],
  /* 10 Castle: giant hammers, lava, moving bridges, spike wheels */
  [[hazardPad, "hammer"], [mLavaStones, 7], [mBridge, 9, 1.7, true],
   [hazardPad, "spinner"], [mJumps, 6, { size: 2.2, gap: 3.0 }],
   [mLadder, 5.6], [mDisappear, 5, true], [hazardPad, "crusher"],
   [mSpring], [mBeam, 11]],
];
const TARGETS = [126, 104, 102, 152, 106, 102, 106, 104, 102, 108];
for (let si = 0; si < 10; si++) {
  stageIdx = si;
  const st = STAGES[si];
  const startSurf = surfaces.length, startPlat = platforms.length,
    startObj = objects.length, startPath = pathLen;
  if (si === 9) {
    runModules(st, PLANS[si], Math.floor(TARGETS[si] / 2));
    checkpointIsland("Final Castle — halfway! Keep going!");
    runModules(st, PLANS[si], Math.ceil(TARGETS[si] / 2));
  } else {
    runModules(st, PLANS[si], TARGETS[si]);
    checkpointIsland("Stage " + (si + 2) + ": " + STAGES[si + 1].name);
  }
  stageStats.push({ stage: si + 1, name: st.name,
    surfaces: surfaces.length - startSurf,
    platforms: platforms.length - startPlat,
    objects: objects.length - startObj,
    path: Math.round(pathLen - startPath) });
}

/* Finish: golden castle island */
stageIdx = 9;
const fin = nextPad(2.0, 0.3, 13, 13, 0, "finish", { color: "#d9c27a" });
{
  const [dx, dz] = dir(), [px, pz] = perp();
  obj("gate", fin.x, fin.top + 2.8, fin.z, 7.2, 5.6, 0.7,
    { color: "#c9a227", color2: "#991b1b",
      rotY: heading * 180 / Math.PI, solid: false });
  for (const sd of [-1, 1]) {
    const tx = fin.x + px * sd * 5.2 + dx * 3.4;
    const tz = fin.z + pz * sd * 5.2 + dz * 3.4;
    obj("cylinder", tx, fin.top + 2.6, tz, 2.6, 5.2, 2.6,
      { color: "#e7d8a8", texture: "brick", solid: false });
    obj("cone", tx, fin.top + 6.3, tz, 2.0, 2.4, 2.0,
      { color: "#991b1b", solid: false });
    obj("crystal", fin.x + px * sd * 3.4 - dx * 3.6, fin.top + 1.1,
      fin.z + pz * sd * 3.4 - dz * 3.6, 1.1, 2.1, 1.1,
      { color: "#facc15", solid: false,
        animation: { kind: "bob", distance: 0.25, speed: 0.9, phase: sd } });
  }
  obj("house", fin.x + dx * 4.6, fin.top + 1.9, fin.z + dz * 4.6,
    5.4, 4.0, 5.0, { color: "#e7d8a8", rotY: heading * 180 / Math.PI + 180,
      solid: false });
  obj("star", fin.x, fin.top + 2.2, fin.z, 1.6, 1.6, 0.5,
    { color: "#e8b33c", solid: false,
      animation: { kind: "spin", speed: 90 },
      logic: { onTouch: "collect", amount: 100 } });
  coinArc(fin.x - dx * 4.4, fin.top + 1.4, fin.z - dz * 4.4, 5);
}

/* ---- Validation: every transition makeable ---- */
function maxJumpDistance(rise, speed) {
  const disc = JUMP * JUMP - 2 * GRAV * rise;
  if (disc < 0) return 0;
  return speed * ((JUMP + Math.sqrt(disc)) / GRAV);
}
function aabbGap(a, b) {
  const dx = Math.max(0, Math.abs(b.x - a.x) - (a.w + b.w) / 2);
  const dz = Math.max(0, Math.abs(b.z - a.z) - (a.d + b.d) / 2);
  return Math.hypot(dx, dz);
}
let sprintRequired = 0, worstWalkRatio = 0, worstSprintRatio = 0;
let estSec = 0;
const stageSec = new Array(10).fill(0);
for (let i = 1; i < surfaces.length; i++) {
  const a = surfaces[i - 1], b = surfaces[i];
  const rise = b.top - a.top;
  const gap = aabbGap(a, b);
  const centerDist = Math.hypot(b.x - a.x, b.z - a.z);
  let t;
  if (b.via === "spring") {
    const vy = 11.5;
    const disc = vy * vy - 2 * GRAV * rise;
    if (disc < 0 || rise > 0.8 * vy * vy / (2 * GRAV))
      throw new Error(`surface ${i} spring rise ${rise.toFixed(2)} too high`);
    const air = (vy + Math.sqrt(disc)) / GRAV;
    if (gap > 0.78 * SPRINT * air)
      throw new Error(`surface ${i} spring gap ${gap.toFixed(2)} > 78% of launch range ${(SPRINT * air).toFixed(2)}`);
    t = 1.6;
  } else if (b.via === "climb") {
    if (centerDist > 6.5 || b.climbH > 6)
      throw new Error(`surface ${i} climb unreachable dist ${centerDist.toFixed(2)} h ${b.climbH}`);
    t = 1.2 + b.climbH / 2.9;
  } else {
    const effGap = Math.max(0, gap - (a.amp || 0) - (b.amp || 0));
    const effRise = rise - (a.ampY || 0) - (b.ampY || 0);
    if (effRise > 0.85 * MAX_RISE)
      throw new Error(`surface ${i} (${a.kind}->${b.kind}) rise ${effRise.toFixed(2)} > 85% max jump`);
    const walkMax = maxJumpDistance(effRise, WALK);
    const sprintMax = maxJumpDistance(effRise, SPRINT);
    if (effGap <= 0.80 * walkMax) {
      worstWalkRatio = Math.max(worstWalkRatio, effGap / walkMax);
    } else if (effGap <= 0.82 * sprintMax) {
      sprintRequired++;
      worstSprintRatio = Math.max(worstSprintRatio, effGap / sprintMax);
    } else {
      throw new Error(`surface ${i} (${a.kind}->${b.kind} stage ${b.stage + 1}) gap ${effGap.toFixed(2)} rise ${effRise.toFixed(2)} impossible (walk max ${walkMax.toFixed(2)}, sprint max ${sprintMax.toFixed(2)})`);
    }
    t = b.kind === "bridge" ? Math.max(0.48, centerDist / 3.4)
      : Math.max(0.95, centerDist / 4.9);
  }
  t += b.wait || 0;
  estSec += t;
  stageSec[b.stage] += t;
}
for (const cp of checkpoints) {
  const onPad = platforms.some((p) =>
    Math.abs(cp.x - p.x) <= p.w / 2 && Math.abs(cp.z - p.z) <= p.d / 2
    && Math.abs(cp.y - (p.y + p.h)) < 0.05);
  if (!onPad) throw new Error(`checkpoint ${cp.x},${cp.z} not on a platform`);
}
if (checkpoints.length !== 10)
  throw new Error("expected 10 checkpoints, got " + checkpoints.length);
if (objects.length > 1950) throw new Error("objects " + objects.length + " > 1950");
if (platforms.length > 4900) throw new Error("platforms " + platforms.length + " > 4900");

const minTop = Math.min(...surfaces.map((s) => s.top));
const xs = platforms.map((p) => p.x), zs = platforms.map((p) => p.z);
const scene = {
  format: "3d",
  version: 4,
  name: "Parkour Adventure",
  spawn,
  finish: { x: r2(fin.x), y: r2(fin.top), z: r2(fin.z), w: 5, d: 5, h: 4.5 },
  voidY: r2(minTop - 26),
  sky: { color: "#4a90c9", fogColor: "#bfe0f2", fog: 300 },
  bounds: {
    minX: r2(Math.min(...xs) - 45), maxX: r2(Math.max(...xs) + 45),
    minZ: r2(Math.min(...zs) - 45), maxZ: r2(Math.max(...zs) + 45),
  },
  rules: { winCondition: "finish" },
  stages: STAGES.map((s, i) => ({ name: s.name, fromCheckpoint: i - 1 })),
  platforms,
  objects,
  checkpoints,
  // Package-carried runtime declaration: stages/checkpoints/objects/
  // triggers above are the game rules; the app only runs generic
  // physics/animation/streaming/input/HUD/multiplayer/save primitives.
  runtime: {
    version: 1, enabled: true,
    capabilities: ["entities", "physics", "animation",
      "terrain-streaming", "hud", "input-actions", "audio", "vfx",
      "multiplayer", "save"],
    variables: { concept: "checkpoint-course", jumps: 0, runs: 0 },
    formulas: {
      scoreValue: "max(0, vars._args.coins * 10 - vars._args.falls * 25)",
    },
    entities: [],
    terrain: { streaming: { cellSize: 32, loadRadius: 262,
      unloadRadius: 326 } },
    inputActions: [
      { id: "jump", control: "jump", trigger: "pressed",
        label: "Jump", do: [{ op: "add", path: "vars.jumps", amount: 1 }] },
      { id: "run", control: "run", trigger: "pressed",
        label: "Run", do: [{ op: "add", path: "vars.runs", amount: 1 }] },
    ],
    hud: { elements: [] },
    multiplayer: { enabled: true, maxPlayers: 20, authority: "server",
      replicate: ["vars.jumps", "vars.runs"], tickRate: 20,
      interestRadius: 262 },
    save: { enabled: true, version: 1, autosave: true,
      include: ["variables", "player", "entities", "quests"] },
    events: { onStart: [{ op: "emit", event: "gameStart" }] },
  },
};
const compact = JSON.stringify(scene);
if (Buffer.byteLength(compact) > 1900000)
  throw new Error("scene too big: " + Buffer.byteLength(compact));
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Gameverse", "games", "parkour-adventure");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "scene.json"), compact + "\n");
const coins = objects.filter((o) => o.type === "coin").length;
const hazards = objects.filter((o) => o.logic?.onTouch === "kill").length;
console.log(JSON.stringify({
  platforms: platforms.length,
  objects: objects.length,
  surfaces: surfaces.length,
  checkpoints: checkpoints.length,
  coins, hazards,
  sceneBytes: Buffer.byteLength(compact),
  pathUnits: Math.round(pathLen),
  sprintRequiredJumps: sprintRequired,
  worstWalkGapPct: Math.round(worstWalkRatio * 100),
  worstSprintGapPct: Math.round(worstSprintRatio * 100),
  estCleanMinutes: +(estSec * 1.18 / 60).toFixed(1),
  estFirstRunMinutes: +(estSec * 1.18 * 1.22 / 60).toFixed(1),
  stageMinutes: stageSec.map((s) => +(s * 1.18 / 60).toFixed(2)),
  stages: stageStats,
}, null, 2));
