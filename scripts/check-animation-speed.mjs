// Standard character animation speed check (no browser needed).
// Extracts gvAnimRate + Girl clip multipliers from index.html and the
// clip durations from the rigged asset, then asserts realistic cadence:
// walk 4.2 m/s ~2.8 steps/s, sprint 6 m/s ~3.2 steps/s, idle clip ~1x.
import fs from "node:fs";
import assert from "node:assert";

const html = fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const m = html.match(/function gvAnimRate\(speed, pose\)\{[\s\S]*?\n\}/);
assert(m, "gvAnimRate present");
const gvAnimRate = new Function(m[0] + "; return gvAnimRate;")();
assert(!html.includes("0.6 + speed * 1.35"), "old double-speed rate gone");
assert((html.match(/gvAnimRate\(/g) || []).length >= 4, "local+remote use gvAnimRate");

const buf = fs.readFileSync(new URL("../../Gameverse/apps/android/www/assets/girl-rigged.bin", import.meta.url));
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const hl = new DataView(ab).getUint32(8, true);
const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl)));
const dur = Object.fromEntries(Object.entries(head.clips).map(([k, v]) => [k, v.duration]));
console.log("clip durations", dur);

// Girl clip-time multipliers as wired in queueGirlRigged.
const mult = { idle: 1.67, walk: 0.97, run: 0.52, sit: 0.83, crawl: 0.9, prone: 0.9 };
for (const [clip, v] of Object.entries(mult))
  assert(html.includes(`"${clip}", animT * ${v}`) || html.includes(`"${clip}"; parts`) && html.includes(`animT*${v}`) || html.includes(`animT * ${v}`),
    clip + " multiplier " + v + " wired");

function report(name, speed, pose, clip) {
  const rate = gvAnimRate(speed, pose);
  const boySteps = rate * 2.6 / Math.PI;            // phase=animT*2.6, 2 steps/cycle
  const girlCycle = dur[clip] / (rate * mult[clip]); // seconds per clip loop
  const girlSteps = 2 / girlCycle;
  console.log(`${name}: animRate=${rate.toFixed(2)} boy=${boySteps.toFixed(2)} steps/s ` +
    `girl ${clip} cycle=${girlCycle.toFixed(2)}s ${girlSteps.toFixed(2)} steps/s ` +
    `stride=${(speed * girlCycle).toFixed(2)}m/cycle`);
  return { rate, boySteps, girlCycle, girlSteps };
}
const idle = report("idle", 0, "stand", "idle");
assert(Math.abs(idle.rate * mult.idle - 1) < 0.05, "idle clip plays ~1x real time");
const walk = report("walk", 4.2, "stand", "walk");
assert(walk.boySteps > 2.5 && walk.boySteps < 3.1, "boy walk cadence standard");
assert(walk.girlSteps > 2.5 && walk.girlSteps < 3.1, "girl walk cadence standard");
assert(Math.abs(4.2 * walk.girlCycle - 3.0) < 0.4, "walk stride matches ground speed");
const run = report("sprint", 6, "stand", "run");
assert(run.boySteps > 2.9 && run.boySteps < 3.5, "boy sprint cadence standard");
assert(run.girlSteps > 2.9 && run.girlSteps < 3.5, "girl sprint cadence standard");
const crawl = report("crawl", 1.15, "lie", "crawl");
assert(crawl.girlCycle > 0.8 && crawl.girlCycle < 1.1, "crawl cycle ~0.93s");
const sit = report("sit-move", 1.7, "sit", "sit");
assert(sit.rate === 1.6, "crouch-walk rate");
console.log("animation speed: standard cadence OK");
