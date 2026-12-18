// Headless Boy/Girl geometry + CPU check. DOM/WebGL are stubs, so this
// measures generated triangles and JS cost only -- not device FPS.
// Run: node scripts/character-headless.mjs [iterations]
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "../Gameverse/apps/android/www/index.html"), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
function makeEl(id) {
  const el = { id: id || "", children: [], dataset: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    remove() {}, addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] ?? null; },
    querySelectorAll() { return []; }, querySelector() { return makeEl(); },
    getContext() { return glStub; }, offsetWidth: 100, offsetHeight: 100,
    isConnected: true, value: "", disabled: false, width: 1600, height: 800,
    textContent: "", innerHTML: "" };
  el.style = new Proxy({}, { get: (t, k) => t[k] ?? "", set: (t, k, v) => { t[k] = v; return true; } });
  return new Proxy(el, { get(t, k) { if (k in t) return t[k]; return t[k] = ""; },
    set(t, k, v) { t[k] = v; return true; } });
}
const glStub = new Proxy({}, { get(t, k) {
  if (k === "getExtension") return () => null;
  if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
  if (k === "getAttribLocation") return () => 0;
  if (k === "getUniformLocation") return () => ({});
  if (["createBuffer", "createShader", "createProgram", "createTexture"].includes(k)) return () => ({});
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

sandbox.game = { x: 0, y: 0, z: 0, yaw: 0.4, speed2d: 0, grounded: true, vy: 0,
  animT: 1.25, sitT: 0, lieT: 0, _squash: 0 };
sandbox.frameDt = 1 / 60;
sandbox.dynMode = true;
const iterations = Math.max(10, Number(process.argv[2]) || 300);
const poses = [
  ["idle", { speed2d: 0, grounded: true, sitT: 0, lieT: 0 }],
  ["walk", { speed2d: 4.2, grounded: true, sitT: 0, lieT: 0 }],
  ["run", { speed2d: 6, grounded: true, sitT: 0, lieT: 0 }],
  ["jump", { speed2d: 3, grounded: false, vy: 3, sitT: 0, lieT: 0 }],
  ["sit", { speed2d: 0, grounded: true, sitT: 1, lieT: 0 }],
  ["crouchWalk", { speed2d: 1.7, grounded: true, sitT: 1, lieT: 0 }],
  ["lie", { speed2d: 0, grounded: true, sitT: 0, lieT: 1 }],
  ["crawl", { speed2d: 1.15, grounded: true, sitT: 0, lieT: 1 }],
];
for (const character of ["boy", "girl"]) {
  sandbox.state.character = character;
  for (const [name, pose] of poses) {
    Object.assign(sandbox.game, pose, { animT: 1.25 });
    sandbox.dynN = 0; sandbox.lodScale = 1;
    sandbox.drawCharacter();
    const tris = sandbox.dynN / 24;
    let minY = Infinity, maxY = -Infinity, finite = true;
    for (let i = 0; i < sandbox.dynN; i += 8) {
      const y = sandbox.dynData[i + 1];
      if (!Number.isFinite(y) || !Number.isFinite(sandbox.dynData[i]) ||
          !Number.isFinite(sandbox.dynData[i + 2])) finite = false;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) {
      sandbox.game.animT = 1.25 + i * 0.016;
      sandbox.dynN = 0;
      sandbox.drawCharacter();
    }
    const ms = (performance.now() - t0) / iterations;
    console.log(JSON.stringify({ character, pose: name, tris,
      cpuMsPerCharacter: +ms.toFixed(3), minY: +minY.toFixed(3),
      maxY: +maxY.toFixed(3), finite }));
    if (!finite || !tris) process.exitCode = 1;
  }
}
