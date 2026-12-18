#!/usr/bin/env node
/**
 * Convert existing scene.json game packages to native .gvpkg (format v2),
 * and verify/inspect native packages. Node >= 22 type-stripping imports
 * the .ts source directly, same as scripts/build-farmverse-cpp.mjs.
 *
 *   node scripts/convert-gvpkg.mjs --game ../Gameverse/games/farmverse --out /tmp/farmverse.gvpkg
 *   node scripts/convert-gvpkg.mjs --all --out-dir /tmp/gvpkg
 *   node scripts/convert-gvpkg.mjs --verify /tmp/farmverse.gvpkg
 *   node scripts/convert-gvpkg.mjs --inspect /tmp/farmverse.gvpkg
 *
 * Conversion is offline and read-only w.r.t. the game folders: it never
 * touches the backend, Studio/portal, or the published v1 packages.
 * Publishing a converted package is a separate, owner-approved step
 * (docs/NATIVE_PACKAGE_MIGRATION.md).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import {
  convertScenePackage, parseNativePackage, isNativePackage,
} from "../../GameVerse-Backend/packages/game-package/src/native.ts";

const KNOWN_GAMES = ["../Gameverse/games/farmverse", "../Gameverse/games/parkour-adventure", "../Gameverse/games/egg-heist"];
const EXTRA_CANDIDATES = ["thumbnail.webp", "thumbnail.png", "thumbnail.jpg"];

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

async function convertGame(dir) {
  const manifestBytes = readFileSync(join(dir, "manifest.json"));
  const legacyManifest = JSON.parse(manifestBytes.toString("utf8"));
  const entryScene = legacyManifest.entryScene ?? "scene.json";
  const sceneBytes = readFileSync(join(dir, entryScene));
  const extraFiles = new Map();
  for (const name of EXTRA_CANDIDATES) {
    const p = join(dir, name);
    if (existsSync(p)) { extraFiles.set(name, readFileSync(p)); break; } // one thumbnail
  }
  return convertScenePackage({
    gameIdHint: basename(dir),
    legacyManifest,
    legacyManifestBytes: new Uint8Array(manifestBytes),
    sceneBytes: new Uint8Array(sceneBytes),
    extraFiles,
  });
}

function summarize(label, built) {
  console.log(
    `${label}: ${built.manifest.gameId} v${built.manifest.version} ` +
    `${built.bytes.length} bytes sha256=${built.sha256} ` +
    `assets=[${built.assets.map((a) => `${a.path}:${a.size}`).join(", ")}]`,
  );
  for (const w of built.conversionWarnings ?? []) console.log(`  warning: ${w}`);
}

async function verify(path, inspect) {
  const bytes = new Uint8Array(readFileSync(path));
  if (!isNativePackage(bytes)) {
    console.error(`${path}: not a native v2 .gvpkg (v1 JSON container or other)`);
    process.exitCode = 1;
    return;
  }
  const parsed = await parseNativePackage(bytes);
  console.log(`${path}: ok=${parsed.ok} game=${parsed.manifest?.gameId} ` +
    `version=${parsed.manifest?.version} assets=${parsed.assets.length}`);
  for (const e of parsed.report.errors) console.error(`  error [${e.code}] ${e.message}`);
  for (const w of parsed.report.warnings) console.log(`  warning [${w.code}] ${w.message}`);
  if (inspect && parsed.manifest) {
    console.log(JSON.stringify({
      manifest: { ...parsed.manifest, legacy: "<omitted>" },
      declarations: parsed.declarations,
      assets: parsed.assets,
    }, null, 2));
  }
  if (!parsed.ok) process.exitCode = 1;
}

const verifyPath = arg("--verify");
const inspectPath = arg("--inspect");
if (verifyPath) await verify(verifyPath, false);
else if (inspectPath) await verify(inspectPath, true);
else if (process.argv.includes("--all")) {
  const outDir = arg("--out-dir") ?? "/tmp/gvpkg";
  mkdirSync(outDir, { recursive: true });
  for (const dir of KNOWN_GAMES) {
    const built = await convertGame(dir);
    const out = join(outDir, `${built.manifest.gameId}-${built.manifest.version}.gvpkg`);
    writeFileSync(out, built.bytes);
    summarize(out, built);
    // Round-trip every artifact we just wrote; a converter that cannot
    // read its own output must fail here, not on a player's phone.
    const parsed = await parseNativePackage(new Uint8Array(readFileSync(out)));
    if (!parsed.ok) {
      console.error(`round-trip FAILED for ${out}: ${JSON.stringify(parsed.report.errors)}`);
      process.exitCode = 1;
    }
  }
} else if (arg("--game")) {
  const built = await convertGame(arg("--game"));
  const out = arg("--out") ?? `${built.manifest.gameId}-${built.manifest.version}.gvpkg`;
  writeFileSync(out, built.bytes);
  summarize(out, built);
} else {
  console.error("usage: convert-gvpkg.mjs --game <dir> [--out f] | --all [--out-dir d] | --verify f | --inspect f");
  process.exitCode = 2;
}
