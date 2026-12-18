import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// FarmVerse (scene format v4) compatibility, sibling split-repo layout.
// Wraps scripts/check-farmverse-compat.mjs so `npm test` covers the
// manifest/scene/save-key/economy agreement, plus a negative case
// proving the checker actually fails on a broken package.
const root = join(import.meta.dirname, "..");
const script = join(root, "scripts/check-farmverse-compat.mjs");

function run(extra: string[] = []): { code: number; out: string } {
  try {
    const out = execFileSync("node", [script, ...extra],
      { cwd: root, encoding: "utf8" });
    return { code: 0, out };
  } catch (e: any) {
    return { code: e.status ?? 1, out: String(e.stdout ?? "") };
  }
}

test("farmverse compat: shipped package passes", () => {
  const { code, out } = run();
  assert.equal(code, 0, out);
  assert.match(out, /600 cells total/);
  assert.match(out, /worst-case grow save under backend cap/);
  assert.doesNotMatch(out, /^FAIL/m);
});

test("farmverse compat: checker fails when a parcel loses a cell", () => {
  const scene = JSON.parse(
    readFileSync(join(root, "../Gameverse/games/farmverse/scene.json"), "utf8"));
  scene.systems.growGrid.cells = scene.systems.growGrid.cells.slice(1);
  const dir = mkdtempSync(join(tmpdir(), "farmverse-compat-"));
  const broken = join(dir, "scene.json");
  writeFileSync(broken, JSON.stringify(scene));
  const { code, out } = run(["--scene", broken]);
  assert.equal(code, 1, out);
  assert.match(out, /^FAIL 600 cells total/m);
});
