#!/usr/bin/env node
// Regression: growing kind invisible + locked/unlocked unclear +
// unlock grouping + run animation while jumping (owner 2026-12-16).
import fs from "node:fs";
import assert from "node:assert";

const root = new URL("../", import.meta.url);
const html = fs.readFileSync(new URL("../Gameverse/apps/android/www/index.html", root), "utf8");
const scene = JSON.parse(fs.readFileSync(
  new URL("../Gameverse/games/farmverse/scene.json", root), "utf8"));
const cpp = fs.readFileSync(new URL("../Gameverse/games/farmverse/farmverse.cpp", root), "utf8");

// Root cause: grow chunk job must not reset every frame.
assert(/scene !== scene\) \{\n    \/\* Pooled/.test(html),
  "growChunkBuildStep job-init block has braces");
assert(!/scene !== scene\)\n    \/\* Pooled/.test(html),
  "grow chunk job does not reset idx every frame");

// Locked = grass texture, unlocked = soil; seedling visible.
assert(html.includes('curTex = 1; // grass'), "locked cell grass texture");
assert(html.includes('hexCol("#57b34c", 1)'), "locked cell grass green");
assert(!html.includes('hexCol("#a8a29e", 1)'), "no pale locked soil");
assert(html.includes("stage === 0 ? 0.22"), "seedling minimum height");

// Next unlock group is the FIRST purchasable, not the last.
assert(html.includes("if (purchasable || !g.purchasable || g.owned) return;"),
  "next group = first purchasable");

// Jump: no run/walk cycle airborne (Girl rig + remote state).
const girlAir = html.slice(html.indexOf("if (!grounded) {"),
  html.indexOf("} else {", html.indexOf("if (!grounded) {")));
assert(girlAir.includes('"idle"') && girlAir.includes('"sit"'),
  "girl jump pose blend");
assert(!girlAir.includes('"run"') && !girlAir.includes('"walk"'),
  "girl no run/walk animation while airborne");
assert(html.includes("r.airborne = st === 3"), "remote airborne state");
assert(html.includes("remote ? !remote.airborne : game.grounded"),
  "remote jump pose wired");
assert(html.includes("var moving = _speed > 0.18 && _grounded;"),
  "boy gait only when grounded");

// Scene groups: 10 per group, one side only, two adjacent lines 5+5,
// south pair before north pair, default group 0 only (first 10 one side).
const cells = scene.systems.growGrid.cells;
const czByLand = [-32, -32, 0, 0, 32, 32];
for (let parcel = 0; parcel < 6; parcel++) {
  const lp = cells.filter((p) => p.parcel === parcel);
  assert.equal(lp.length, 100);
  assert.equal(lp.filter((p) => !p.locked).length, 10,
    `parcel ${parcel} starter cells`);
  for (let g = 0; g < 10; g++) {
    const gp = lp.filter((p) => p.group === g);
    assert.equal(gp.length, 10, `parcel ${parcel} group ${g} size`);
    assert(gp.every((p) => (g % 2 === 0) === (p.z > czByLand[parcel])),
      `parcel ${parcel} group ${g} one side only`);
    const xs = [...new Set(gp.map((p) => Math.abs(p.x)))];
    assert.equal(xs.length, 2, `parcel ${parcel} group ${g} two lines`);
    assert(xs.every((x) =>
      gp.filter((p) => Math.abs(p.x) === x).length === 5),
      `parcel ${parcel} group ${g} 5+5`);
  }
  // Default first 10 ONE side: group 0 south lines 0-1 only.
  const openIds = lp.filter((p) => !p.locked)
    .map((p) => p.localId).sort((a, b) =>
      Number(a.slice(5)) - Number(b.slice(5)));
  assert.deepEqual(openIds,
    [6,7,8,9,10,16,17,18,19,20].map((n) => `plot-${n}`));
  assert(lp.filter((p) => !p.locked).every((p) => p.group === 0 && p.z > czByLand[parcel]));
}
// Locked static cell objects are grass-green too.
const cellObjs = scene.objects.filter((o) => o.type === "cell");
assert(cellObjs.filter((o) => o.texture === "grass").length === 540,
  "locked cell objects grass");
assert(cpp.includes("int side = within < 5 ? 1 : 0"),
  "cpp one-side group formula");

// Run button: slightly up-right default, click toggles sprint lock only
// (hold/release never unlocks), joystick full-push sprint kept.
assert(html.includes("left:calc(34px + env(safe-area-inset-left));bottom:calc(118px"),
  "Run button default moved slightly up-right (34px/118px)");
assert(html.includes("delete gvBtnLayout.btnSprint"),
  "saved Run position migrated once so marked spot shows");
assert(html.includes("keys.sprintBtn = !keys.sprintBtn; /* click = toggle sprint lock */"),
  "Run click toggles sprint lock");
assert(!html.includes("sprintDownAt") && !html.includes("it was a hold"),
  "Run hold-to-sprint removed (lock only)");
assert(html.includes("var sprint = keys.sprint || keys.sprintBtn || mag > 0.92;"),
  "joystick full-hold sprint unchanged");

// Dot/selection system removed entirely; game decides focus/placement.
for (const gone of ["blueprintDot","centerDot","Center dot","growBlueprint",
  "growDotTarget","growSeedGhost","growPlaceableGhost","growPlaceBar"])
  assert(!html.toLowerCase().includes(gone.toLowerCase()), `removed ${gone}`);
for (const needle of ["growPlaceableFrontPoint","growPlaceablePlacement",
  "Math.sin(yaw) * 2.4","growPlaceableDestroy","Math.floor(def.price / 2)",
  "unlockV28","boy-rigged"])
  assert(html.includes(needle), `placement needle ${needle}`);
assert(html.includes("Run button click = auto-run lock"), "run auto-forward");
assert(html.includes('if (keys.sprintBtn && mag <= 0.05'), "auto-run forward");
// Focus is game-declared (scene.interactions); see check-start-id-fix.
assert(html.includes("gvFocusTarget(scene, game, lobby.slot)"), "generic focus");
assert(!html.includes("d <= 2.8"), "no hardcoded cell radius in app");
// Auto-run stops ONLY joystick pull / sit / lie / run click.
for (const needle of ["function gvCancelAutoRun()",
  'e.target.closest("#btnSit,#btnLie")',
  "gvCancelAutoRun(); /* joystick pull stops auto-run */"])
  assert(html.includes(needle), `run-stop needle ${needle}`);
assert(!html.includes("gvCancelAutoRun(); growInteract()"),
  "grow action does not stop auto-run");
assert(!html.includes('"button,input,select,textarea,a,#growHotbar'),
  "other actions do not stop auto-run");
console.log("auto-run: only joystick/sit/lie stop OK");

// Camera zoom remap: old 150% position = new default 100% (3.33m),
// slider scale /1.5 preserving relative range, saved values migrate.
for (const needle of ['id="zoomRange" min="33" max="133" step="1"',
  "zoomPct:100, zoomV:2", "_gs.zoomV !== 2",
  "gameSettings.zoomPct = Number(_gs.zoomPct) / 1.5",
  "return (5 / 1.5) * 100 / gvZoomPct(pct)"])
  assert(html.includes(needle), `zoom remap needle ${needle}`);
{
  const fn = html.match(/function gvZoomPct[\s\S]*?function gvZoom\(v\)[^\n]*/)[0];
  const { gvZoomPct, gvCamDist } = new Function(fn +
    "\n; return { gvZoomPct, gvCamDist };")();
  const oldDist = (pct) => 5 * 100 / pct;
  assert.equal(gvZoomPct(100), 100, "new default label 100");
  assert(Math.abs(gvCamDist(100) - oldDist(150)) < 1e-9,
    "new 100% distance = old 150% distance");
  assert(Math.abs(gvCamDist(100) - 10 / 3) < 1e-9, "default 3.33m");
  // Migrated saved values keep (nearly) the same distance.
  for (const old of [50, 75, 100, 125, 150, 175, 200]) {
    const migrated = gvZoomPct(old / 1.5);
    assert(Math.abs(gvCamDist(migrated) - oldDist(old)) / oldDist(old) < 0.02,
      `saved old ${old}% migrates to ${migrated}% same distance`);
  }
  assert.equal(gvZoomPct(150 / 1.5), 100, "old 150 saved -> new 100 exact");
  assert.equal(gvZoomPct(1), 33, "slider min = old 50/1.5");
  assert.equal(gvZoomPct(999), 133, "slider max = old 200/1.5");
  assert(gvCamDist(33) > gvCamDist(100) && gvCamDist(100) > gvCamDist(133),
    "less percent = farther, more = closer");
  console.log(`zoom remap: 100%=${gvCamDist(100).toFixed(2)}m (old 150%), range 33-133%`);
}
console.log("grow start/unlock/jump/proximity/run/zoom: all regression checks pass");

// Camera sensitivity slider + airborne camera steering.
for (const needle of ['id="sensRange" min="20" max="300" step="5"',
  "Camera sensitivity", "function cameraSensRow()", "data-sens-range",
  "gameSettings.sens = gvCamSens(el.value)",
  "gameSettings.sens = gvCamSens(this.value)",
  "var _sens = gvCamSens()",
  "cam.yaw -= (e.clientX - lastX) * 0.0055 * _sens * inv",
  "not gated on game.grounded",
  "var _airSteer = !game.grounded && cam.dragging && mag <= 0.05",
  "gvAirSteerVelocity(game.vx, game.vz, cam.yaw, dt)",
  'GV_BUILD = "2026-12-17 generic-runtime"'])
  assert(html.includes(needle), `cam-sens needle ${needle}`);
{
  const code = html.split("/*cam-sens-start*/")[1].split("/*cam-sens-end*/")[0];
  const { gvSensPct, gvCamSens, gvAirSteerVelocity } =
    new Function(code + "; return { gvSensPct, gvCamSens, gvAirSteerVelocity };")();
  assert.equal(gvSensPct(100), 100, "default sensitivity 100%");
  assert.equal(gvSensPct(1), 20, "sensitivity min 20%");
  assert.equal(gvSensPct(999), 300, "sensitivity max 300%");
  assert.equal(gvSensPct("x"), 100, "bad sensitivity -> default");
  assert.equal(gvCamSens(100), 1, "100% = old drag speed");
  assert.equal(gvCamSens(200), 2, "200% = double drag speed");
  assert.equal(gvCamSens(50), 0.5, "50% = half drag speed");
  // Drag math: same finger travel, sensitivity scales yaw linearly.
  const yawDelta = (px, pct) => px * 0.0055 * gvCamSens(pct);
  assert(Math.abs(yawDelta(100, 200) - 2 * yawDelta(100, 100)) < 1e-12,
    "sensitivity scales camera yaw");
  // Air steer: momentum turns toward camera forward, speed preserved.
  let vx = 0, vz = 6; // running +z, camera turned to +x (yaw PI/2)
  for (let i = 0; i < 60; i++) [vx, vz] = gvAirSteerVelocity(vx, vz, Math.PI / 2, 1 / 60);
  assert(Math.abs(Math.hypot(vx, vz) - 6) < 1e-9, "air steer preserves speed");
  assert(vx > 5.9 && Math.abs(vz) < 0.5, `jump steered to other side vx=${vx.toFixed(2)} vz=${vz.toFixed(2)}`);
  // Opposite direction reachable too (turn the long way is wrapped).
  let ax = 0, az = 6;
  for (let i = 0; i < 120; i++) [ax, az] = gvAirSteerVelocity(ax, az, Math.PI, 1 / 60);
  assert(az < -5.9, "jump can steer fully opposite");
  // No momentum = no propulsion from camera drag alone.
  assert.deepEqual(gvAirSteerVelocity(0, 0, 1, 1 / 60), [0, 0],
    "standing jump: camera orbits, no fake propulsion");
  console.log("camera sensitivity 20-300% + air steer OK");
}
console.log("store-copy: all regression checks pass");
