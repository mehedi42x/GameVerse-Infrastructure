// Regression: new lowpoly Girl asset (52 joints) must skin cleanly in
// every shipped clip: bind pose identity, feet grounded, no seam
// tearing (coincident verts stay coincident), bounded edge stretch.
import fs from "node:fs";
import assert from "node:assert";

function load(file) {
  const buf = fs.readFileSync(new URL(file, import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const hl = new DataView(ab).getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl)));
  const sec = (name, Type) => {
    const s = head.sections[name];
    return new Type(ab, s[0], s[1] / Type.BYTES_PER_ELEMENT);
  };
  const clips = {};
  for (const k of Object.keys(head.clips)) clips[k] = sec("clip_" + k, Int16Array);
  return { head, pos: sec("pos", Float32Array), joints: sec("joints", Uint8Array),
    weights: sec("weights", Uint8Array), idx: sec("idx", Uint16Array),
    ibm: sec("ibm", Float32Array), clips };
}
const d = load("../../Gameverse/apps/android/www/assets/girl-rigged.gvchar");
const { head } = d;
assert.equal(head.joints, 52);
assert.equal(head.tris, 15222);
assert.equal(head.verts, 10108);
for (const n of ["Hips", "Head", "LeftHandIndex3", "RightHandPinky3",
  "LeftHandThumb3", "RightToeBase"])
  assert(head.names.includes(n), "joint " + n);
for (const c of ["idle", "walk", "run", "sit", "prone", "crawl"])
  assert(head.clips[c]?.frames > 10, c + " clip");
assert(Math.abs(head.boundsMin[1]) < 0.001, "feet at y=0: " + head.boundsMin[1]);
assert(head.boundsMax[1] > 0.99 && head.boundsMax[1] < 1.01,
  "height ~1.0: " + head.boundsMax[1]);

function matMul(a, b) { // column-major
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
      a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function bonesFor(clip, frame) {
  const J = head.joints, data = d.clips[clip];
  const world = [], bones = [];
  for (let j = 0; j < J; j++) {
    const a = (frame * J + j) * 7;
    const [qx, qy, qz, qw] = [data[a + 3] / 32767, data[a + 4] / 32767,
      data[a + 5] / 32767, data[a + 6] / 32767];
    const l = Math.hypot(qx, qy, qz, qw) || 1;
    const [x, y, z, w] = [qx / l, qy / l, qz / l, qw / l];
    const m = new Float64Array([
      1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
      data[a] / 1000, data[a + 1] / 1000, data[a + 2] / 1000, 1]);
    world[j] = head.parent[j] < 0 ? m : matMul(world[head.parent[j]], m);
    bones[j] = matMul(world[j], d.ibm.subarray(j * 16, j * 16 + 16));
  }
  return bones;
}
function skin(bones) {
  const nv = head.verts, out = new Float64Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const sx = d.pos[v * 3], sy = d.pos[v * 3 + 1], sz = d.pos[v * 3 + 2];
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < 4; k++) {
      const wgt = d.weights[v * 4 + k] / 255;
      if (!wgt) continue;
      const b = bones[d.joints[v * 4 + k]];
      px += wgt * (b[0] * sx + b[4] * sy + b[8] * sz + b[12]);
      py += wgt * (b[1] * sx + b[5] * sy + b[9] * sz + b[13]);
      pz += wgt * (b[2] * sx + b[6] * sy + b[10] * sz + b[14]);
    }
    out[v * 3] = px; out[v * 3 + 1] = py; out[v * 3 + 2] = pz;
  }
  return out;
}
// coincident seam groups in bind pose
const groups = new Map();
for (let v = 0; v < head.verts; v++) {
  const key = [0, 1, 2].map(k => Math.round(d.pos[v * 3 + k] * 1e5)).join(",");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(v);
}
const seams = [...groups.values()].filter(g => g.length > 1);
const bindEdges = [];
for (let i = 0; i < d.idx.length; i += 3)
  for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const va = d.idx[i + a], vb = d.idx[i + b];
    bindEdges.push([va, vb, Math.hypot(
      d.pos[va * 3] - d.pos[vb * 3], d.pos[va * 3 + 1] - d.pos[vb * 3 + 1],
      d.pos[va * 3 + 2] - d.pos[vb * 3 + 2])]);
  }

for (const clip of Object.keys(head.clips)) {
  const frames = head.clips[clip].frames;
  let seamMax = 0, stretchP95 = 0, minY = 1e9, maxY = -1e9;
  for (let f = 0; f < frames; f++) {
    const V = skin(bonesFor(clip, f));
    assert([...V].every(Number.isFinite), clip + " finite frame " + f);
    for (const g of seams)
      for (let i = 1; i < g.length; i++) {
        const a = g[0], b = g[i];
        seamMax = Math.max(seamMax, Math.hypot(
          V[a * 3] - V[b * 3], V[a * 3 + 1] - V[b * 3 + 1], V[a * 3 + 2] - V[b * 3 + 2]));
      }
    const ratios = [];
    for (const [a, b, bl] of bindEdges) {
      if (bl < 1e-6) continue;
      ratios.push(Math.hypot(V[a * 3] - V[b * 3], V[a * 3 + 1] - V[b * 3 + 1],
        V[a * 3 + 2] - V[b * 3 + 2]) / bl);
    }
    ratios.sort((x, y) => x - y);
    stretchP95 = Math.max(stretchP95, ratios[Math.floor(ratios.length * 0.95)]);
    for (let v = 0; v < head.verts; v++) {
      minY = Math.min(minY, V[v * 3 + 1]); maxY = Math.max(maxY, V[v * 3 + 1]);
    }
  }
  console.log(clip, "frames", frames, "seamMax", seamMax.toFixed(6),
    "stretchP95", stretchP95.toFixed(3),
    "yRange", minY.toFixed(3), maxY.toFixed(3));
  assert(seamMax < 0.002, clip + " seam tearing " + seamMax);
  assert(stretchP95 < 1.6, clip + " stretch p95 " + stretchP95);
  if (clip === "idle" || clip === "walk" || clip === "run")
    assert(minY > -0.06 && minY < 0.06, clip + " grounded minY " + minY);
}
console.log("girl-lowpoly: asset, clips, seams, grounding OK; seam groups", seams.length);
