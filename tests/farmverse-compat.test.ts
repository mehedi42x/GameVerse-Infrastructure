import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Phase 14-16 QA: FarmVerse v2.4.0 (scene format v4) compatibility.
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

test("farmverse compat: shipped v2.4.0 package passes", () => {
  const { code, out } = run();
  assert.equal(code, 0, out);
  assert.match(out, /60 plots/);
  assert.match(out, /worst-case farm save under backend cap/);
  assert.doesNotMatch(out, /^FAIL/m);
});

test("farmverse compat: checker fails when a land loses a plot", () => {
  const scene = JSON.parse(
    readFileSync(join(root, "games/farmverse/scene.json"), "utf8"));
  scene.farming.plots = scene.farming.plots.filter(
    (p: any) => p.id !== "land0-plot-60");
  const dir = mkdtempSync(join(tmpdir(), "farmverse-compat-"));
  const broken = join(dir, "scene.json");
  writeFileSync(broken, JSON.stringify(scene));
  const { code, out } = run(["--scene", broken]);
  assert.equal(code, 1, out);
  assert.match(out, /^FAIL land 0: 60 plots/m);
});
