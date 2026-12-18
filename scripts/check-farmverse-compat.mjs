#!/usr/bin/env node
/**
 * GrowVerse compatibility check (Phase 14-16 QA increment).
 *
 * Verifies that the shipped FarmVerse package (sibling
 * Gameverse/games/farmverse/, scene format v4) still agrees with:
 *   - its own manifest (cells/parcels/itemKinds/economy numbers),
 *   - the backend scene validator limits
 *     (../GameVerse-Backend/backend/api-worker/src/index.ts),
 *   - the legacy Android runtime save keys/shape
 *     (../Gameverse/apps/android/www/index.html; Capacitor-era shell,
 *     kept as a save-format reference, not native-app proof),
 *   - the economy-service defaults
 *     (../GameVerse-Backend/backend/economy-service/src/economy.ts).
 *
 * Read-only: never writes, never touches production. Exit 1 on any FAIL.
 * WARN = hoSource gap that cannot be proven from the repo (e.g. live
 * economy config), not a pass.
 *
 * Usage: node scripts/check-farmverse-compat.mjs [--json]
 *        [--scene <path>] [--manifest <path>]   (for negative tests)
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : dflt;
};
const scenePath = opt("--scene", join(root, "../Gameverse/games/farmverse/scene.json"));
const manifestPath = opt("--manifest", join(root, "../Gameverse/games/farmverse/manifest.json"));
const asJson = args.includes("--json");

const results = [];
const check = (name, ok, detail = "") =>
  results.push({ name, status: ok ? "PASS" : "FAIL", detail });
const warn = (name, detail) => results.push({ name, status: "WARN", detail });

const scene = JSON.parse(readFileSync(scenePath, "utf8"));
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const backend = readFileSync(join(root, "../GameVerse-Backend/backend/api-worker/src/index.ts"), "utf8");
const runtime = readFileSync(join(root, "../Gameverse/apps/android/www/index.html"), "utf8");
const economy = readFileSync(join(root, "../GameVerse-Backend/backend/economy-service/src/economy.ts"), "utf8");

const constNum = (src, name) => {
  const m = new RegExp(`${name}\\s*=\\s*([0-9_ *]+);`).exec(src);
  return m ? Function(`"use strict";return (${m[1].replace(/_/g, "")})`)() : null;
};

// ---- Package identity: game v2.6.0 on scene format v4 -------------------
check("manifest version is SemVer", /^\d+\.\d+\.\d+$/.test(manifest.version ?? ""), `version=${manifest.version}`);
check("manifest sceneVersion is 4", manifest.sceneVersion === 4, `sceneVersion=${manifest.sceneVersion}`);
check("scene format/version/name", scene.format === "3d" && scene.version === 4 && scene.name === "FarmVerse",
  `${scene.format}/v${scene.version}/${scene.name}`);
check("manifest entryScene is scene.json", manifest.entryScene === "scene.json");
check("protected Boy/Girl, platform-controlled",
  manifest.characterSystem?.protected === true &&
  JSON.stringify(manifest.characterSystem?.characters) === '["boy","girl"]' &&
  manifest.characterSystem?.movement === "platform-controlled" &&
  manifest.characterSystem?.animation === "platform-controlled");

// ---- Farming block vs manifest -------------------------------------------
const f = scene.systems.growGrid ?? {};
const mf = manifest.systems?.growGrid ?? {};
check("growGrid enabled", f.enabled === true);
check("multiplayer: 6 players / 6 parcels / 100 cells per parcel",
  f.multiplayer?.enabled === true && f.multiplayer?.maxPlayers === 6 &&
  f.multiplayer?.parcels === 6 && f.multiplayer?.cellsPerParcel === 100 &&
  manifest.maxPlayers === 6 && mf.maxPlayers === 6 && mf.parcels === 6 && mf.cellsPerParcel === 100,
  JSON.stringify(f.multiplayer));
check("parcels array: 6 slots 0-5 with boardIds",
  Array.isArray(f.parcels) && f.parcels.length === 6 &&
  f.parcels.every((l, i) => l.slot === i && l.boardId === `board-land-${i}`));

const cells = Array.isArray(f.cells) ? f.cells : [];
const itemKinds = Array.isArray(f.itemKinds) ? f.itemKinds : [];
check("600 cells total, manifest agrees", cells.length === 600 && mf.cells === 600, `cells=${cells.length}`);
check("28 itemKinds, manifest agrees", itemKinds.length === 28 && mf.itemKinds === 28, `itemKinds=${itemKinds.length}`);
check("cell ids unique", new Set(cells.map((p) => p.id)).size === cells.length);
check("kind ids unique", new Set(itemKinds.map((c) => c.id)).size === itemKinds.length);

for (let parcel = 0; parcel < 6; parcel++) {
  const lp = cells.filter((p) => p.parcel === parcel);
  const groups = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => lp.filter((p) => p.group === g));
  const prices = groups.map((g) => [...new Set(g.map((p) => p.groupPrice))]);
  check(`parcel ${parcel}: 100 cells, localId cell-1..100`,
    lp.length === 100 &&
    new Set(lp.map((p) => p.localId)).size === 100 &&
    lp.every((p) => p.id === `land${parcel}-${p.localId}`));
  const cz = [-32, -32, 0, 0, 32, 32][parcel];
  check(`parcel ${parcel}: 10 one-side unlock groups of 10, default group0 only`,
    groups.every((g) => g.length === 10) &&
    groups.every((g, gi) => g.every((p) => (gi % 2 === 0) === (p.z > cz))) &&
    groups.every((g) => new Set(g.map((p) => Math.abs(p.x))).size === 2) &&
    groups[0].filter((p) => !p.locked).length === 10 &&
    groups.slice(1).every((g) => g.every((p) => p.locked)));
  check(`parcel ${parcel}: group prices single-valued and rising`,
    prices.every((p) => p.length === 1) &&
    prices.every((p, i) => i === 0 || p[0] > prices[i - 1][0]),
    `groupPrices=${prices.map((p) => p[0]).join("/")}`);
}
check("manifest unlockedCells=10 matches default group0",
  mf.unlockedCellsPerParcel === 10 &&
  cells.filter((p) => p.parcel === 0 && !p.locked).length === 10);

// ---- Scene objects mirror the growGrid block ------------------------------
const objects = Array.isArray(scene.objects) ? scene.objects : [];
const byId = new Map(objects.map((o) => [o.id, o]));
check("object ids unique", byId.size === objects.length, `objects=${objects.length}`);
check("every growGrid cell has a cell object and vice versa",
  cells.every((p) => byId.get(p.id)?.type === "cell") &&
  objects.filter((o) => o.type === "cell").length === cells.length);
check("parcel boards, shop, market objects present",
  (f.parcels ?? []).every((l) => byId.get(l.boardId)?.type === "sign") &&
  byId.get("shop")?.type === "station" && byId.get("market")?.type === "station");
const b = scene.bounds ?? {};
const inBounds = (p) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;
check("spawn, cells, shop, market inside bounds",
  inBounds(scene.spawn) && cells.every(inBounds) && inBounds(f.stations.primary) && inBounds(f.stations.sell),
  JSON.stringify(b));

// ---- Crops / in-scene economy config --------------------------------------
check("currency: Grow Coins, 500 starting, manifest agrees",
  f.currencyName === "Farm Coins" && mf.currencyName === "Farm Coins" &&
  f.startingCoins === 500 && mf.startingCoins === 500);
check("itemKinds: positive prices/growth/yield, collect value > input cost",
  itemKinds.every((c) => c.inputPrice > 0 && c.sellPrice > 0 && c.growthSec > 0 &&
    c.yield >= 1 && c.sellPrice * c.yield > c.inputPrice));
check("itemKinds: unlockLevel 1..28 in order, tiers in allowed set",
  itemKinds.every((c, i) => c.unlockLevel === i + 1) &&
  itemKinds.every((c) => c.tier === undefined ||
    ["rare", "epic", "legendary", "mythic"].includes(c.tier)));
// Grow Coins are save-based game-local currency: no GV conversion may be
// baked into the scene/manifest (that lives in the economy service).
const pkgText = JSON.stringify({ scene: f, manifest });
check("no GV/exchange-rate fields baked into scene or manifest",
  !/"(exchangeRate|gvCoin|gCoin|conversionRate)"/i.test(pkgText));

// ---- Backend validator limits (parsed, not copied) ------------------------
const maxPlots = constNum(backend, "MAX_FARMING_PLOTS");
const maxCrops = constNum(backend, "MAX_FARMING_CROPS");
const maxSave = constNum(backend, "MAX_SAVE_BYTES");
check("backend limits parsed", maxPlots !== null && maxCrops !== null && maxSave !== null,
  `MAX_FARMING_PLOTS=${maxPlots} MAX_FARMING_CROPS=${maxCrops} MAX_SAVE_BYTES=${maxSave}`);
check("scene within backend growGrid limits",
  cells.length <= maxPlots && itemKinds.length <= maxCrops &&
  f.startingCoins >= 0 && f.startingCoins <= 100000);

// ---- Save keys / shape (Android runtime) ----------------------------------
for (const needle of ['"gv_save_" + gameId', '"gv_save_queue"',
  '"/api/player/games/" + encodeURIComponent(gameId) + "/save"',
  "gvSystemSave(save,\"growGrid\",growCfg,growState)", "gameVersion:", "cloudVersion:"]) {
  check(`runtime save wiring contains ${needle}`, runtime.includes(needle));
}
const growStateKeys = ["coins", "inputs", "outputsInv", "cells", "xp", "level",
  "starterGranted", "tutorialStep", "equip", "held", "unlockedCells", "mutInv"];
check("growNormState save keys present in runtime",
  growStateKeys.every((k) => runtime.includes(k)) &&
  runtime.includes("function growNormState") && runtime.includes("function growSave"));

// Worst-case save: own parcel fully growing, every group on every parcel in
// unlockedCells, full inventories. Must stay under the backend cap.
const worstPlots = {};
for (let i = 1; i <= 100; i++) worstPlots[`parcel0-cell-${i}`] = {
  state: "growing", kindId: "auroraberry", startedAt: 1797322668000,
  boosted: true, boostedAt: 1797322668000, mutation: "diamond" };
const inv = Object.fromEntries(itemKinds.map((c) => [c.id, 9999]));
const worstSave = { checkpoint: -1, time: 0, falls: 0, gameVersion: manifest.version,
  grow: { coins: 999999999, inputs: inv, outputsInv: inv, cells: worstPlots,
    xp: 999999, level: 99, starterGranted: true, tutorialStep: 5,
    equip: [{ kind: "input", kindId: "auroraberry" }, { kind: "tool", tool: "basket" }],
    held: 0, unlockedCells: cells.map((p) => p.id),
    mutInv: { golden: inv, diamond: inv } },
  updatedAt: new Date(0).toISOString(), cloudVersion: 999 };
const worstBytes = Buffer.byteLength(JSON.stringify(worstSave));
check("worst-case grow save under backend cap", worstBytes < maxSave,
  `${worstBytes} bytes vs cap ${maxSave}`);

// ---- Economy service defaults (repo side only) ----------------------------
check("economy defaults: G Coin off, exchange_rate 100 until developer sets it",
  /g_coin_enabled:\s*0/.test(economy) && /exchange_rate:\s*100/.test(economy));
warn("live GrowVerse economy config (enabled/rate in production D1)",
  "not in repo and not checked here; no production access in this QA pass");

const failed = results.filter((r) => r.status === "FAIL");
if (asJson) {
  console.log(JSON.stringify({ results, worstSaveBytes: worstBytes,
    sceneBytes: Buffer.byteLength(JSON.stringify(scene)) }, null, 1));
} else {
  for (const r of results)
    console.log(`${r.status.padEnd(4)} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed` +
    ` (${results.filter((r) => r.status === "WARN").length} warn), ` +
    `scene=${Buffer.byteLength(JSON.stringify(scene))}B worstSave=${worstBytes}B`);
}
process.exit(failed.length ? 1 : 0);
