// Area streaming proof: spawn visible first frame, only radius cells
// loaded, far cells unloaded, return reloads. Headless stubs.
// Headless CPU benchmark for the GameVerse app runtime (GrowVerse).
// DOM + WebGL are stubs: this measures JS frame cost, draw-call count
// and DOM writes -- NOT device FPS / GPU time. Run:
//   node --expose-gc scripts/perf-headless.mjs [frames]
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "../Gameverse/apps/android/www/index.html"), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

const stats = { drawArrays: 0, bufferData: 0, bufferSubData: 0, bindBuffer: 0,
  domText: 0, domHtml: 0, domStyle: 0 };
function makeEl(id) {
  const el = { id: id || "", children: [], dataset: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    remove() {}, addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] ?? null; },
    querySelectorAll() { return []; }, querySelector() { return makeEl(); },
    getContext() { return glStub; }, offsetWidth: 100, offsetHeight: 100,
    isConnected: true, value: "", disabled: false, width: 1600, height: 800 };
  let text = "", htmlv = "";
  Object.defineProperty(el, "textContent", { get: () => text,
    set: v => { stats.domText++; text = String(v); } });
  Object.defineProperty(el, "innerHTML", { get: () => htmlv,
    set: v => { stats.domHtml++; htmlv = String(v); } });
  el.style = new Proxy({}, { get: (t, k) => t[k] ?? "",
    set: (t, k, v) => { stats.domStyle++; t[k] = v; return true; } });
  return new Proxy(el, { get(t, k) { if (k in t) return t[k]; return t[k] = ""; },
    set(t, k, v) { t[k] = v; return true; } });
}
const glStub = new Proxy({}, { get(t, k) {
  if (k === "getExtension") return () => null;
  if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
  if (k === "getAttribLocation") return () => 0;
  if (k === "getUniformLocation") return () => ({});
  if (["createBuffer", "createShader", "createProgram", "createTexture"].includes(k))
    return () => ({});
  if (k === "drawArrays") return () => { stats.drawArrays++; };
  if (k === "bufferData") return () => { stats.bufferData++; };
  if (k === "bufferSubData") return () => { stats.bufferSubData++; };
  if (k === "bindBuffer") return () => { stats.bindBuffer++; };
  if (typeof k === "string" && /^[A-Z_0-9]+$/.test(k)) return 1;
  return () => {};
}, set() { return true; } });

const els = {}, listeners = {}, store = {};
const sandbox = { console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval,
  requestAnimationFrame: cb => { sandbox.__raf = cb; return 1; }, cancelAnimationFrame: () => {},
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = String(v),
    removeItem: k => delete store[k], key: i => Object.keys(store)[i],
    get length() { return Object.keys(store).length; } },
  navigator: { onLine: true, userAgent: "Android" }, location: { href: "capacitor://localhost/" },
  innerWidth: 800, innerHeight: 400, devicePixelRatio: 2,
  document: { getElementById: id => els[id] || (els[id] = makeEl(id)),
    querySelectorAll: () => [], querySelector: () => makeEl(),
    createElement: () => makeEl(), addEventListener: (e, f) => listeners[e] = f,
    hidden: false, body: makeEl("body") },
  fetch: async () => ({ ok: true, json: async () => ({ ok: true, games: [] }) }),
  AbortController, Promise, JSON, Math, Date, performance,
  screen: { orientation: { lock: async () => {} } },
  Image: function () { return makeEl(); }, AudioContext: undefined,
  Capacitor: { Plugins: { ScreenOrientation: { lock: async () => {} },
    App: { addListener: () => {}, getLaunchUrl: async () => ({}) }, Filesystem: {} } },
  addEventListener: (e, f) => listeners[e] = f, scrollTo: () => {},
  confirm: () => true, alert: () => {}, URL, Blob, atob, btoa,
  TextEncoder, TextDecoder, crypto: globalThis.crypto };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox, { filename: "index.html" });


const scene = JSON.parse(fs.readFileSync(path.join(root,"../Gameverse/games/parkour-adventure/scene.json"),"utf8"));
sandbox.state.user={id:"u1",username:"Mehedi",characterType:"boy"};
const ok=sandbox.startGame({id:"parkour",title:"Parkour Adventure",version:"1.1.1"},JSON.parse(JSON.stringify(scene)));
const assert=(c,m)=>{if(!c)throw new Error(m)};
assert(ok,"startGame");
let ts=1000;
function frames(n){for(let i=0;i<n;i++){const cb=sandbox.__raf;sandbox.__raf=null;if(!cb)break;ts+=16.7;cb(ts);}}
frames(1);
const s1={...sandbox.__gvStream};
console.log("first frame stream",s1,"chunksDrawn",sandbox.renderStats.chunksDrawn);
assert(s1.ranges>0,"spawn ranges visible first frame");
assert(sandbox.renderStats.chunksDrawn>0,"spawn chunks drawn first frame");
frames(30);
const s2={...sandbox.__gvStream};
console.log("spawn settled",s2);
assert(s2.loaded>0 && s2.loaded<s2.cells,"only area cells loaded, not whole map: "+s2.loaded+"/"+s2.cells);
// teleport far along course (checkpoint area), stream must unload spawn + load new area
const cp=scene.checkpoints[5];
sandbox.game.x=cp.x; sandbox.game.y=cp.y+1; sandbox.game.z=cp.z;
frames(60);
const s3={...sandbox.__gvStream};
console.log("far area",s3,"at",cp);
assert(s3.unloaded>0,"far cells unloaded");
assert(s3.loaded>0 && s3.loaded<s3.cells,"new area loaded only");
assert(sandbox.renderStats.chunksDrawn>0,"far area drawn");
// back to spawn reloads
sandbox.game.x=scene.spawn.x; sandbox.game.y=scene.spawn.y+1; sandbox.game.z=scene.spawn.z;
sandbox.buildStaticCache(); frames(30);
console.log("back spawn",{...sandbox.__gvStream},"drawn",sandbox.renderStats.chunksDrawn);
assert(sandbox.renderStats.chunksDrawn>0,"spawn redrawn after return");
console.log("area-stream OK");
process.exit(0);
