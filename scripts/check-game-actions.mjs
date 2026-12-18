// Game-declared focus/actions: app generic engine, GrowVerse scene declares.
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const scene = JSON.parse(readFileSync(new URL("../../Gameverse/games/farmverse/scene.json", import.meta.url), "utf8"));
const assert = (c, m) => { if (!c) throw new Error(m); };
// App has no grow-specific focus concept: no hardcoded radii/store list.
for (const gone of ["d <= 2.8", "pd <= 3.2", '["shop", growCfg.shop]',
  "near.kind === \"shop\"", "STORE - buy inputs", "Prepare soil\" };"])
  assert(!html.includes(gone), `app still hardcodes focus: ${gone}`);
assert(html.includes("generic-runtime"), "build stamp");
// Scene declares everything.
const ix = scene.interactions;
assert(ix?.version === 1 && ix.focus.mode === "nearest", "interactions v1");
const byId = Object.fromEntries(ix.interactables.map(d => [d.id, d]));
assert(byId["farm-plot"].source === "systems.growGrid.cells" && byId["farm-plot"].radius === 2.8
  && byId["farm-plot"].ownParcelOnly, "cell declaration");
assert(byId["seed-store"].radius === 3.2 && byId["seed-store"].action === "system.grow.openStation", "store decl");
assert(byId["sell-store"].action === "system.grow.openStation", "sell decl");
assert(byId["decor-store"].action === "system.grow.openStation", "placeable decl");
const acts = byId["farm-plot"].states.map(s => s.action);
for (const a of ["system.grow.unlock","system.grow.prepare","system.grow.plant","system.grow.boost","system.grow.harvest"])
  assert(acts.includes(a), `state action ${a}`);
// Run shipped generic engine against shipped scene.
const code = html.split("/*interactions-start*/")[1].split("/*interactions-end*/")[0];
const api = new Function(code + "; return {gvFocusTarget, gvResolveAction, gvFillTemplate};")();
const cell = scene.systems.growGrid.cells.find(p => p.parcel === 0 && !p.locked);
let hit = api.gvFocusTarget(scene, {x:cell.x, y:0, z:cell.z+1}, 0);
assert(hit?.id === cell.localId && hit.kind === "cell", "nearest own cell local id");
assert(api.gvFocusTarget(scene, {x:cell.x, y:0, z:cell.z+1}, 1)?.point?.parcel !== 0,
  "other parcel cell not focused");
hit = api.gvFocusTarget(scene, {x:-10, y:0, z:-47.5}, 0);
assert(hit?.decl.action === "system.grow.openStation", "store focus from declaration");
assert(api.gvFocusTarget(scene, {x:0, y:0, z:50}, 0) === null, "empty ground no action");
// Changing game declaration changes behavior with zero app change:
const mod = structuredClone(scene);
mod.interactables = undefined;
mod.interactions.interactables = mod.interactions.interactables
  .filter(d => d.id !== "seed-store");
assert(api.gvFocusTarget(mod, {x:-10, y:0, z:-47.5}, 0)?.decl.id !== "seed-store",
  "removing declaration removes focus");
const rule = api.gvResolveAction(byId["farm-plot"], {locked:true});
assert(rule.action === "system.grow.unlock" && rule.icon === "coin", "state rule resolve");
assert(api.gvFillTemplate(rule.label, {count:10, price:1500})
  === "Unlock 10 plots for 1500", "template fill");
console.log("start-id-fix: scene-declared focus/action, generic app engine OK");

assert(scene.interactions.interactables[0].states.findIndex(x=>x.when==="ready")<scene.interactions.interactables[0].states.findIndex(x=>x.when==="active.unboosted.authoritative"),"ready before water");
