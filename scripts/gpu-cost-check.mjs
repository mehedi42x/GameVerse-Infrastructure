// Static GPU-cost estimate for the app renderer (Mali-G52 / Galaxy M12).
// Counts expensive fragment-shader ops in the main program, checks the
// WebGL context attributes, blend/cull state and HUD backdrop-blur.
// This is a cost model, NOT device FPS. Usage:
//   node scripts/gpu-cost-check.mjs [path/to/index.html]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2]
  || path.join(root, "../Gameverse/apps/android/www/index.html");
const html = fs.readFileSync(file, "utf8");

// Main fragment shader: from initGL's fs assembly to gl_FragColor line.
const start = html.indexOf("Procedural textures (v4)");
const end = html.indexOf("gl_FragColor = vec4(mix(col, fogCol, f), alpha);");
const fsSrc = start >= 0 && end > start ? html.slice(start, end) : "";
const count = re => (fsSrc.match(re) || []).length;

const hudSelectors = ["#hudCenter", ".hudIconBtn", "#fpsBadge", "#joyBase",
  ".touch button", ".farmChip", "#farmHotbar", ".nameplate"];
let hudBlur = 0;
for (const sel of hudSelectors) {
  const i = html.indexOf(sel + "{");
  if (i < 0) continue;
  const block = html.slice(i, html.indexOf("}", i));
  if (block.includes("backdrop-filter")) hudBlur++;
}

const report = {
  file,
  contextAntialiasOff: /antialias:\s*false/.test(html),
  contextAlphaOff: /alpha:\s*false/.test(html),
  blendDisabledOpaque: html.includes("gl.disable(gl.BLEND)"),
  backfaceCulling: html.includes("gl.enable(gl.CULL_FACE)"),
  hudBackdropBlurElements: hudBlur,
  fragment: {
    sin: count(/\bsin\(/g),
    pow: count(/\bpow\(/g),
    normalize: count(/\bnormalize\(/g),
    hashCalls: count(/\bhash\(/g),
    derivatives: count(/\b(dFdx|dFdy|fwidth)\(/g),
    detailGated: html.includes("uDetail"),
  },
};
// Rough per-fragment cost units (Mali: transcendental >> ALU).
const f = report.fragment;
report.fragmentCostUnits =
  f.sin * 8 + f.pow * 16 + f.normalize * 6 + f.hashCalls * 10
  + f.derivatives * 6;
console.log(JSON.stringify(report, null, 1));
