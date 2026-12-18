// Headless CPU benchmark for the GameVerse app runtime (FarmVerse).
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

const pkg = JSON.parse(fs.readFileSync(
  path.join(root, "../Gameverse/games/farmverse/package-v2.6.0.json"), "utf8"));
const scene = pkg.scene || pkg;
sandbox.state.user = { id: "u1", username: "Mehedi", characterType: "boy" };
const ok = sandbox.startGame(
  { id: "farm", title: "FarmVerse", version: "2.6.0" },
  JSON.parse(JSON.stringify(scene)));
console.log("startGame", ok, "objects", scene.objects?.length,
  "platforms", scene.platforms?.length);

let ts = 1000;
function runFrames(n) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const cb = sandbox.__raf; sandbox.__raf = null;
    if (!cb) break;
    ts += 16.7;
    const t0 = performance.now(); cb(ts); times.push(performance.now() - t0);
  }
  return times;
}
// Warmup: drive chunked static/farm builds to completion (they are
// budgeted ~8ms/frame in-game), then settle.
runFrames(10);
let _t0 = performance.now(), _calls = 0, _cache = null;
while (!_cache && _calls < 5000) { _cache = sandbox.buildStaticCache(); _calls++; }
console.log("static build calls", _calls, "ms", Math.round(performance.now() - _t0),
  "ranges", _cache?.ranges?.length ?? _cache?.chunks?.length,
  "staticTris", _cache?.tris, "groups", _cache?.groups?.length);
_t0 = performance.now(); _calls = 0;
while (_calls < 5000) { sandbox.drawFarmCached(); _calls++;
  const sigs = sandbox._farmSigs || {};
  const dirty = Object.keys(sigs).some(k =>
    !sandbox._farmChunks[k] || sandbox._farmChunks[k].sig !== sigs[k]);
  if (!dirty && !sandbox._farmBuildJob && Object.keys(sigs).length) break; }
console.log("farm build calls", _calls, "ms", Math.round(performance.now() - _t0),
  "farmChunks", Object.keys(sandbox._farmChunks || {}).length,
  "farmTris", sandbox.farmCache && Math.round(sandbox.farmCache.count / 3));
runFrames(30);
sandbox.joy.x = 0.6; sandbox.joy.y = 0.6; // simulate moving player
runFrames(30);
const N = Number(process.argv[2]) || 600;
for (const k in stats) stats[k] = 0;
if (globalThis.gc) globalThis.gc();
const heap0 = process.memoryUsage().heapUsed;
const times = runFrames(N);
if (globalThis.gc) globalThis.gc();
const heap1 = process.memoryUsage().heapUsed;
times.sort((a, b) => a - b);
const avg = times.reduce((a, b) => a + b, 0) / times.length;
const p = q => times[Math.min(times.length - 1, Math.floor(times.length * q))];
console.log(JSON.stringify({
  frames: times.length, cpuMsAvg: +avg.toFixed(3), cpuMsP50: +p(0.5).toFixed(3),
  cpuMsP95: +p(0.95).toFixed(3), cpuMsMax: +times[times.length - 1].toFixed(3),
  drawCallsPerFrame: +(stats.drawArrays / N).toFixed(1),
  bufferDataPerFrame: +(stats.bufferData / N).toFixed(2),
  bufferSubDataPerFrame: +(stats.bufferSubData / N).toFixed(2),
  bindBufferPerFrame: +(stats.bindBuffer / N).toFixed(1),
  domTextPerFrame: +(stats.domText / N).toFixed(2),
  domHtmlPerFrame: +(stats.domHtml / N).toFixed(2),
  domStylePerFrame: +(stats.domStyle / N).toFixed(2),
  heapDeltaKB: Math.round((heap1 - heap0) / 1024),
  renderStats: sandbox.renderStats, perfStats: sandbox.perfStats,
  screen: sandbox.state.currentScreen, gameAlive: !!sandbox.game,
}, null, 1));
process.exit(0);
