// Regression: character primitives must emit OUTWARD winding.
// Root cause of "outfit/head visible, body missing": cSeg/cFrustum/
// cCone were inward-wound, so once backface culling was enabled
// (M12 GPU fix) their front faces were culled. Head (cSphere) and
// box/ring were outward and stayed visible.
import fs from "node:fs";
import assert from "node:assert";
const html = fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const block = html.slice(html.indexOf("var _hexCache"), html.indexOf("function joint(pivot"));
const fn = new Function(block + `return {setCT,cSphere,cSeg,cCap,cCapsule,cFrustum,cBox,cRing,cCone,hexCol,
  get dyn(){return {data:dynData,n:dynN}}, setDyn(v){dynMode=v}, reset(){dynN=0}};`);
const A = fn(), col = A.hexCol("#ff0000", 1);
function signedVolume(draw, center) {
  A.setDyn(true); A.reset(); A.setCT(0, 0, 0, 0, 1, 1, 0); draw();
  const { data, n } = A.dyn; let vol = 0;
  for (let i = 0; i < n; i += 24) {
    const a = [data[i]-center[0], data[i+1]-center[1], data[i+2]-center[2]];
    const b = [data[i+8]-center[0], data[i+9]-center[1], data[i+10]-center[2]];
    const c = [data[i+16]-center[0], data[i+17]-center[1], data[i+18]-center[2]];
    vol += a[0]*(b[1]*c[2]-b[2]*c[1]) - a[1]*(b[0]*c[2]-b[2]*c[0]) + a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return vol;
}
const cases = [
  ["cSphere", () => A.cSphere([0,1.7,0],[.23,.27,.24],col,14), [0,1.7,0]],
  ["cCapsule", () => A.cCapsule([0,1,0],[0,.5,0],.08,col,.06), [0,.75,0]],
  ["cSeg", () => A.cSeg([0,1,0],[0,.5,0],[.08,.06],col,10), [0,.75,0]],
  ["cFrustum", () => A.cFrustum(0,0,.7,1.1,[.34,.28],[.22,.17],col), [0,.9,0]],
  ["cBox", () => A.cBox([0,1,0],[.3,.3,.3],col,0), [0,1,0]],
  ["cRing", () => A.cRing([0,1,0],.22,.02,col,0), [0,1,0]],
  ["cCone", () => A.cCone([0,.8,0],[0,1.2,0],.1,col), [0,1,0]],
];
for (const [name, draw, center] of cases) {
  const v = signedVolume(draw, center);
  assert(v > 0, name + " inward winding, signed volume " + v);
  console.log(name, "outward OK", v.toFixed(5));
}
assert(html.includes("gl.disable(gl.CULL_FACE);\n  gl.frontFace(gl.CW)"), "girl rig double-sided draw");
assert(html.includes("ensureRigBuffers(_rig)) {"), "rig shader checked before queue");
console.log("character winding: all outward");
