#!/usr/bin/env node
/**
 * Build + verify the FarmVerse v2.6.0 C++ publish package.
 *
 * Reads games/farmverse/scene.json (the unchanged v2.4.0 scene),
 * games/farmverse/farmverse.cpp (Studio C++20 logic) and
 * games/farmverse/manifest.json, then:
 *   1. re-checks every crop/plot/coin number encoded in the C++
 *      against scene.json farming (drift = build failure),
 *   2. compiles the C++ with the backend compileCpp (same code the
 *      deploy API runs; Node >= 22 type-stripping imports the .ts
 *      directly, exactly like the test suite does),
 *   3. smoke-runs the bytecode VM (welcome once per program start,
 *      near-zero-cost update, touch/collect score, helper values),
 *   4. writes games/farmverse/package-v2.6.0.json, the exact deploy
 *      payload for POST /api/developer/games/:id/versions:
 *        { version: "2.6.0", scene, clogic: { language: "cpp",
 *          source }, manifest }
 *      scene is byte-for-byte the v2.4.0 scene object (no clogic
 *      placeholder inside it: the deploy API compiles clogic and
 *      embeds { language, source, program, sourceHash } itself),
 *   5. re-reads the written package and verifies scene farming /
 *      objects are identical to scene.json, and prints sizes +
 *      SHA-256 hashes.
 *
 * Usage: node scripts/build-farmverse-cpp.mjs [--no-write]
 * Exit 1 on any failed check. Never touches production.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileCpp, runC } from "../../GameVerse-Backend/backend/api-worker/src/clogic.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const farmDir = join(root, "../Gameverse/games/farmverse");
const VERSION = "2.6.0";
const noWrite = process.argv.includes("--no-write");

const sceneRaw = readFileSync(join(farmDir, "scene.json"), "utf8");
const scene = JSON.parse(sceneRaw);
const source = readFileSync(join(farmDir, "farmverse.cpp"), "utf8");
const manifestFile = JSON.parse(readFileSync(join(farmDir, "manifest.json"), "utf8"));

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
};
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

// ---- 1. C++ numbers must match scene.json farming exactly ----------
const farming = scene.farming ?? {};
const crops = farming.crops ?? [];
check("scene is v2.4.0 FarmVerse scene (format 3d, version 4)",
  scene.format === "3d" && scene.version === 4 && scene.name === "FarmVerse");
check("scene has no embedded clogic (deploy API embeds it)", !("clogic" in scene));
check("28 crops", crops.length === 28, `crops=${crops.length}`);
check("600 plots (6 lands x 100)", (farming.plots ?? []).length === 600,
  `plots=${(farming.plots ?? []).length}`);
check("startingCoins 500", farming.startingCoins === 500);

const tierCode = { rare: 1, epic: 2, legendary: 3, mythic: 4 };
function ifChain(fn, param) {
  const body = new RegExp(`int ${fn}\\(int ${param}\\) \\{([\\s\\S]*?)\\n\\}`).exec(source);
  if (!body) return null;
  const map = new Map();
  for (const m of body[1].matchAll(new RegExp(`if \\(${param} == (\\d+)\\) return (-?\\d+);`, "g")))
    map.set(Number(m[1]), Number(m[2]));
  return map;
}
const cropFields = [
  ["crop_seed_price", (c) => c.seedPrice],
  ["crop_sell_price", (c) => c.sellPrice],
  ["crop_growth_sec", (c) => c.growthSec],
  ["crop_yield", (c) => c.yield],
  ["crop_unlock_level", (c) => c.unlockLevel],
  ["crop_is_premium", (c) => (c.premium ? 1 : 0)],
  ["crop_tier", (c) => tierCode[c.tier] ?? 0],
];
for (const [fn, want] of cropFields) {
  const got = ifChain(fn, "i");
  const bad = !got || got.size !== crops.length ||
    crops.some((c, i) => got.get(i) !== want(c));
  check(`${fn} matches all 28 scene crops`, !bad,
    got ? `entries=${got.size}` : "function not found");
}
const sceneGroups = new Map();
for (const p of farming.plots ?? []) sceneGroups.set(p.group, p.groupPrice);
const cppGroups = ifChain("plot_group_price", "group");
check("plot_group_price matches scene line groups",
  !!cppGroups && cppGroups.size === sceneGroups.size &&
  [...sceneGroups].every(([g, price]) => cppGroups.get(g) === price),
  [...sceneGroups].map(([g, p]) => `${g}:${p}`).join(" "));
const constVal = (name) => {
  const m = new RegExp(`constexpr int ${name} = (-?\\d+);`).exec(source);
  return m ? Number(m[1]) : null;
};
check("STARTING_COINS == scene startingCoins",
  constVal("STARTING_COINS") === farming.startingCoins);
check("CROP_COUNT / PLOTS_PER_LAND / OPEN_PLOTS_PER_LAND",
  constVal("CROP_COUNT") === crops.length &&
  constVal("PLOTS_PER_LAND") === 100 && constVal("OPEN_PLOTS_PER_LAND") === 10);
check("mutation constants golden x5 30 permille, diamond x20 5 permille",
  constVal("GOLDEN_MULT") === 5 && constVal("DIAMOND_MULT") === 20 &&
  constVal("GOLDEN_RATE_PERMILLE") === 30 && constVal("DIAMOND_RATE_PERMILLE") === 5);
check("XP constants level/plant/harvest/sell = 100/2/10/1",
  constVal("XP_PER_LEVEL") === 100 && constVal("XP_PLANT") === 2 &&
  constVal("XP_HARVEST") === 10 && constVal("XP_PER_CROP_SOLD") === 1);
check("safe subset: sdk include, no class/template/STL/switch/pointers",
  source.includes('#include "gv/sdk.hpp"') &&
  !/\b(class|template|virtual|throw|try|catch|new|delete|switch)\b|std::/.test(source));

// ---- 2. Compile with the backend compiler --------------------------
const compiled = compileCpp(source);
check("compileCpp ok, no blocked flags", compiled.ok &&
  !compiled.flags.some((f) => f.severity === "block"),
  `lines=${compiled.stats.lines} functions=${compiled.stats.functions} ` +
  `instructions=${compiled.stats.instructions}` +
  (compiled.ok ? "" : ` errors=${JSON.stringify(compiled.errors)} flags=${JSON.stringify(compiled.flags)}`));

// ---- 3. VM smoke tests ----------------------------------------------
if (compiled.ok) {
  const calls = [];
  const api = (name, args) => { calls.push([name, ...args]); return 0; };
  const run = (fn, args = []) => runC(compiled.program, fn, args, api);

  check("level_from_xp 0/99/100/250/2700 = 1/1/2/3/28",
    [0, 99, 100, 250, 2700].map((xp) => run("level_from_xp", [xp])).join() === "1,1,2,3,28");
  check("mutation_mult 0/1/2 = 1/5/20, roll 4/5/34/35 = 2/1/1/0",
    [0, 1, 2].map((m) => run("mutation_mult", [m])).join() === "1,5,20" &&
    [4, 5, 34, 35].map((r) => run("mutation_from_roll", [r])).join() === "2,1,1,0");
  check("crop helpers: carrot seed/sell, auroraberry seed/unlock",
    run("crop_seed_price", [0]) === 10 && run("crop_sell_price", [0]) === 18 &&
    run("crop_seed_price", [27]) === 150000 && run("crop_unlock_level", [27]) === 28 &&
    run("crop_seed_price", [28]) === -1);
  check("plot lines: price(9)=220000, group_of(99)=9, open(9)=1 open(10)=0",
    run("plot_group_price", [9]) === 220000 && run("plot_group_of", [99]) === 9 &&
    run("plot_open_by_default", [9]) === 1 && run("plot_open_by_default", [10]) === 0);
  check("growth: carrot wet 180s ready stage 4, dry 180s stage 2 (half speed)",
    run("growth_stage", [0, 0, 180]) === 4 && run("growth_stage", [0, 180, 0]) === 2 &&
    run("growth_is_ready", [0, 360, 0]) === 1 &&
    run("growth_remaining_sec", [0, 0, 0, 0]) === 360);

  calls.length = 0; run("gv_on_start");
  check("gv_on_start: exactly one welcome message",
    calls.length === 1 && calls[0][0] === "gv_message" &&
    String(calls[0][1]).includes("500 Farm Coins"), JSON.stringify(calls));
  calls.length = 0;
  for (let i = 0; i < 1200; i++) run("gv_on_update", [0.016]);
  check("gv_on_update x1200: zero API calls (near-zero cost)", calls.length === 0);
  calls.length = 0; run("gv_on_touch", [4]); run("gv_on_touch", [2]); run("gv_on_touch", [0]);
  check("gv_on_touch harvest+plant: add_score 5 then 1, no message",
    JSON.stringify(calls) === JSON.stringify([["gv_add_score", 5], ["gv_add_score", 1]]),
    JSON.stringify(calls));
  calls.length = 0; run("gv_on_collect", [1]);
  check("gv_on_collect: add_score 1 only",
    JSON.stringify(calls) === JSON.stringify([["gv_add_score", 1]]));
}

// ---- 4. Manifest + payload ------------------------------------------
check("manifest.json version is 2.6.0 with cpp language note",
  manifestFile.version === VERSION && manifestFile.language === "cpp",
  `version=${manifestFile.version} language=${manifestFile.language}`);
const manifest = { ...manifestFile, version: VERSION, language: "cpp" };
const payload = {
  version: VERSION,
  scene,
  clogic: { language: "cpp", source },
  manifest,
};
const payloadJson = JSON.stringify(payload);
const embeddedSceneJson = JSON.stringify({
  ...scene,
  clogic: { language: "cpp", source, program: compiled.program, sourceHash: sha256(source) },
});
check("deploy-embedded scene under 2MB server limit",
  Buffer.byteLength(embeddedSceneJson) < 2 * 1024 * 1024,
  `embedded=${Buffer.byteLength(embeddedSceneJson)} bytes`);

const outPath = join(farmDir, `package-v${VERSION}.json`);
if (!noWrite) writeFileSync(outPath, payloadJson + "\n");

// ---- 5. Re-read package: scene identical to v2.4 scene.json ---------
const written = JSON.parse(noWrite ? payloadJson : readFileSync(outPath, "utf8"));
check("package shape {version, scene, clogic:{language,source}, manifest}",
  written.version === VERSION && written.clogic?.language === "cpp" &&
  written.clogic?.source === source && written.manifest?.version === VERSION);
check("package scene identical to scene.json (farming/economy/objects)",
  JSON.stringify(written.scene) === JSON.stringify(scene) &&
  JSON.stringify(written.scene.farming) === JSON.stringify(scene.farming) &&
  JSON.stringify(written.scene.objects) === JSON.stringify(scene.objects),
  `objects=${scene.objects.length} farming.crops=${crops.length} plots=${farming.plots.length}`);

console.log(`\nFarmVerse v${VERSION} C++ package ${failures ? "FAILED" : "OK"}`);
console.log(`  source   games/farmverse/farmverse.cpp  ${Buffer.byteLength(source)} bytes  sha256 ${sha256(source)}`);
console.log(`  scene    games/farmverse/scene.json     ${Buffer.byteLength(sceneRaw)} bytes  sha256 ${sha256(sceneRaw)} (unchanged v2.4.0)`);
console.log(`  payload  games/farmverse/package-v${VERSION}.json  ${Buffer.byteLength(payloadJson)} bytes  sha256 ${sha256(payloadJson)}${noWrite ? "  (not written)" : ""}`);
console.log(`  compile  lines=${compiled.stats.lines} functions=${compiled.stats.functions} instructions=${compiled.stats.instructions}`);
process.exit(failures ? 1 : 0);
