#!/usr/bin/env node
/* Static scan: fail if the Android app script references an undeclared
   variable. The app runs under "use strict", so an undeclared loop
   variable (e.g. `for (i = -1; ...)`) throws ReferenceError at runtime
   ("i is not defined") and the game cannot open. node --check cannot
   catch this; scope analysis can.
   Requires @babel/parser + @babel/traverse (present in the workspace
   dependency tree). Usage: node scripts/check-app-undeclared.mjs */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "../Gameverse/apps/android/www/index.html"), "utf8");
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1]);

let parser, traverse;
try {
  parser = await import("@babel/parser");
  const trav = await import("@babel/traverse");
  traverse = trav.default?.default || trav.default || trav;
} catch {
  console.error("check-app-undeclared: @babel/parser/@babel/traverse not installed; run npm install first");
  process.exit(2);
}

// Browser / JS built-in globals the app may legitimately reference.
const GLOBALS = new Set([
  ...Object.getOwnPropertyNames(globalThis),
  "window", "document", "navigator", "localStorage", "sessionStorage",
  "location", "history", "screen", "Capacitor", "requestAnimationFrame",
  "cancelAnimationFrame", "fetch", "WebSocket", "AudioContext",
  "webkitAudioContext", "RTCPeerConnection", "RTCSessionDescription",
  "RTCIceCandidate", "Image", "Audio", "Blob", "FileReader", "URL",
  "TextEncoder", "TextDecoder", "atob", "btoa", "crypto", "performance",
  "alert", "confirm", "prompt", "matchMedia", "getComputedStyle",
  "innerWidth", "innerHeight", "devicePixelRatio", "addEventListener",
  "removeEventListener", "dispatchEvent", "scrollTo", "scrollBy",
  "CustomEvent", "Event", "ResizeObserver", "IntersectionObserver",
  "MutationObserver", "createImageBitmap", "caches", "Response",
  "AbortController", "undefined", "NaN", "Infinity", "scheduler",
]);

const problems = [];
scripts.forEach((code, idx) => {
  const ast = parser.parse(code, { sourceType: "script" });
  traverse(ast, {
    ReferencedIdentifier(path) {
      const name = path.node.name;
      if (GLOBALS.has(name)) return;
      if (!path.scope.getBinding(name)) {
        problems.push(
          `script ${idx} line ${path.node.loc.start.line}: undeclared "${name}"`
        );
      }
    },
  });
});

if (problems.length) {
  console.error("Undeclared variable references in apps/android/www/index.html:");
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}
console.log("check-app-undeclared: OK (no undeclared references)");
