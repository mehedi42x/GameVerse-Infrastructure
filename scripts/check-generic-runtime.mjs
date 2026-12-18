// Generic Runtime v1 proof: app has no named-game concepts; packages
// declare formulas/entities/components/instructions/HUD/input/quests/
// dialogue/economy/vehicle/terrain/multiplayer/save. Synthetic genre
// fixtures + existing FarmVerse/Parkour/Egg Heist declarations run
// through the shipped pure runtime extracted from the app.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const assert = (c, m) => { if (!c) throw new Error(m); };
const app = read("../Gameverse/apps/android/www/index.html");

// Proof grep: no named game / genre concept words in the app shell.
// ("guard" remains only as a generic AI behavior name.)
for (const word of ["farm", "egg", "parkour", "crop", "seed", "plant",
  "harvest", "plot", "nest", "hatch", "pet", "steal"]) {
  const hits = app.match(new RegExp("\\b" + word + "\\b", "gi")) || [];
  assert(hits.length === 0, `app contains game concept word ${word}: ${hits.length}`);
}
for (const title of ["FarmVerse", "Egg Heist", "Parkour Adventure"])
  assert(!app.includes(title), `app hardcodes game title ${title}`);
for (const hook of ["GV-RUNTIME-PURE-START", "gvRtCreate", "gvRtStep",
  "gvRtInstructions", "gvRtHudValues", "gvRtNetworkSnapshot",
  "gvRuntimeInit", "gvRuntimeStep", "gvRuntimeDraw",
  "gvRuntimeContext", "gvRuntimeLobbyPayload"])
  assert(app.includes(hook), "runtime hook " + hook);

const pure = app.split("/* GV-RUNTIME-PURE-START */")[1]
  .split("/* GV-RUNTIME-PURE-END */")[0];
const gvNum = (v, d) => isFinite(Number(v)) ? Number(v) : d;
const R = new Function("gvNum", pure + `; return {
  gvRtCreate, gvRtStep, gvRtInstruction, gvRtInstructions,
  gvRtFormula, gvRtHudValues, gvRtSerialize, gvRtNetworkSnapshot,
  gvRtApplyNetwork, gvRtTerrainHeight, gvRtParseExpr, gvRtEvalAst
};`)(gvNum);

// Existing games: declarations live in packages, formulas evaluate.
const existing = [
  ["../Gameverse/games/farmverse/scene.json", "growGrid", 6],
  ["../Gameverse/games/egg-heist/scene.json", "carryQuest", 20],
  ["../Gameverse/games/parkour-adventure/scene.json", null, 20],
];
for (const [file, system, maxPlayers] of existing) {
  const scene = JSON.parse(read(file));
  assert(scene.runtime?.version === 1 && scene.runtime.enabled,
    file + " runtime v1");
  assert(scene.runtime.multiplayer.maxPlayers === maxPlayers,
    file + " developer lobby size");
  assert(scene.runtime.save.enabled, file + " save declaration");
  assert(scene.runtime.terrain.streaming.loadRadius === 262,
    file + " streaming declaration");
  if (system) assert(scene.systems[system].enabled, file + " " + system);
  const st = R.gvRtCreate(scene.runtime, null, {});
  R.gvRtStep(st, 1 / 60, { axisX: 0, axisY: 1 }, {});
  assert(R.gvRtSerialize(st), file + " runtime save serializes");
  assert(R.gvRtNetworkSnapshot(st), file + " network snapshot");
}
{
  const egg = JSON.parse(read("../Gameverse/games/egg-heist/scene.json"));
  const st = R.gvRtCreate(egg.runtime, null, {});
  st.variables._args = { penalty: 0.5, carryLevel: 0 };
  assert(R.gvRtFormula(st, "carryMultiplier", {}) === 0.5,
    "package carry formula");
  st.variables._args = { baseCost: 100, growth: 1.6, level: 3 };
  assert(R.gvRtFormula(st, "upgradeCost", {}) === 410,
    "package upgrade formula");
  const farm = JSON.parse(read("../Gameverse/games/farmverse/scene.json"));
  const fst = R.gvRtCreate(farm.runtime, null, {});
  fst.variables._args = { elapsedMs: 5000, boosted: 0, dryMs: 0,
    boostedElapsedMs: 0, totalMs: 10000 };
  assert(R.gvRtFormula(fst, "growthProgress", {}) === 0.25,
    "package growth formula");
}

// Synthetic genre declaration: survival + fighting + shooting +
// vehicle + quest/dialogue in one package, zero app changes.
const decl = {
  version: 1, enabled: true,
  capabilities: ["entities", "components", "physics", "ai", "combat",
    "projectiles", "health", "inventory", "economy", "quests",
    "dialogue", "vehicles", "terrain", "streaming", "hud",
    "input-actions", "audio", "vfx", "multiplayer", "save"],
  variables: { hunger: 80, kills: 0, bossPhase: 1 },
  formulas: {
    damage: "(vars._args.base ? vars._args.base : 20) * (1 + vars.bossPhase * 0.25)",
    hungerRate: "clamp(100 - vars.hunger, 0, 100)",
  },
  player: { health: { max: 120, current: 120 },
    stamina: { max: 50, current: 50 },
    inventory: { ration: 2 }, currencies: { coins: 100 }, tags: ["hero"] },
  economy: {
    currencies: { coins: { name: "Coins", starting: 100 } },
    items: { ration: { name: "Ration", price: 10, currency: "coins" },
      arrow: { name: "Arrow", price: 3, currency: "coins" } },
  },
  terrain: {
    heightfield: { origin: { x: -10, y: -3, z: -10 }, cellSize: 10,
      rows: 3, cols: 3, heights: [[0, 1, 2], [1, 3, 4], [2, 4, 6]] },
    streaming: { cellSize: 32, loadRadius: 60, unloadRadius: 90 },
  },
  entities: [
    { id: "wolf", name: "Wolf", tags: ["hostile", "enemy"],
      transform: { x: 3, y: 1, z: 0 },
      components: {
        render: { type: "enemy", sx: 1, sy: 1.4, sz: 1.6, color: "#64748b" },
        physics: { body: "dynamic", solid: true, gravityScale: 1,
          collider: { shape: "capsule", sx: 1, sy: 1.4, sz: 1.6 } },
        health: { max: 40, current: 40 },
        ai: { behavior: "seek", target: "player", speed: 3, vision: 30,
          attackRange: 1.6, damage: 7, cooldown: 0.5 },
        combat: { damage: 7, range: 1.6, cooldown: 0.5, team: "wild" },
        inventory: { items: { meat: 1 } },
        economy: { currencies: { coins: 5 } },
        animation: { state: "idle", speed: 1,
          states: { seek: { kind: "bob", distance: 0.1 },
            attack: { kind: "bob", distance: 0.2 } } },
        audio: { ambient: "growl", interval: 2, radius: 30 },
        vfx: { ambient: "glow", interval: 0.5, color: "#ef4444" },
        network: { replicated: true, owner: "server", interestRadius: 80 },
        save: { persistent: true },
      } },
    { id: "archer", name: "Archer", tags: ["hostile"],
      transform: { x: 8, y: 1, z: 0 },
      components: {
        render: { type: "npc", sx: 0.8, sy: 1.8, sz: 0.6 },
        physics: { body: "static", solid: true,
          collider: { sx: 0.8, sy: 1.8, sz: 0.6 } },
        health: { max: 60, current: 60 },
        ai: { behavior: "attack", target: "player", speed: 0,
          vision: 40, attackRange: 30, damage: 9, cooldown: 0.4 },
        combat: { damage: 9, range: 30, cooldown: 0.4, team: "wild",
          projectile: { speed: 40, gravity: 0.1, life: 2,
            radius: 0.15, color: "#facc15", type: "sphere" } },
        network: { replicated: true },
      } },
    { id: "cart", name: "Cart", tags: ["vehicle"],
      transform: { x: 1, y: 0.6, z: 2 },
      components: {
        render: { type: "box", sx: 2, sy: 1.2, sz: 3, color: "#b45309" },
        physics: { body: "kinematic", solid: true,
          collider: { sx: 2, sy: 1.2, sz: 3 } },
        vehicle: { seats: 2, maxSpeed: 14, acceleration: 10,
          turnRate: 1.8, brake: 16, enterRadius: 4,
          fuel: 50, fuelUse: 0.5 },
        network: { replicated: true },
      } },
    { id: "wall", name: "Wall", tags: ["static"],
      transform: { x: 0, y: 1, z: -4 },
      components: {
        render: { type: "box", sx: 6, sy: 2, sz: 1 },
        physics: { body: "static", solid: true,
          collider: { sx: 6, sy: 2, sz: 1 } },
      } },
  ],
  zones: [{ id: "camp", shape: "sphere", center: { x: 0, y: 0, z: 0 },
    radius: 5, onEnter: [{ op: "emit", event: "zone", target: "camp" }] }],
  quests: [{ id: "survive", title: "Survive the wild", autoStart: true,
    objectives: [
      { id: "kill-wolf", label: "Defeat a wolf", event: "kill",
        target: "wolf", count: 1 },
      { id: "reach-camp", label: "Reach camp", event: "zone",
        target: "camp", count: 1 },
    ],
    rewards: [{ op: "give", item: "ration", amount: 1 },
      { op: "add", path: "vars.kills", amount: 1 }] }],
  dialogues: [{ id: "elder", start: "hello", nodes: {
    hello: { speaker: "Elder", text: "The wild is hungry.",
      choices: [{ label: "I will help", next: "thanks",
        do: [{ op: "questStart", quest: "survive" }] }] },
    thanks: { speaker: "Elder", text: "Take this.",
      choices: [{ label: "Thanks", next: "",
        do: [{ op: "give", item: "arrow", amount: 5 }] }] },
  } }],
  inputActions: [
    { id: "shoot", control: "context", trigger: "pressed",
      label: "Shoot", do: [{ op: "projectile",
        target: "nearestHostile", damage: "=formula.damage" }] },
    { id: "talk", control: "sit", trigger: "pressed", label: "Talk",
      do: [{ op: "dialogue", dialogue: "elder" }] },
    { id: "drive", control: "joystick", trigger: "axis",
      do: [{ op: "emit", event: "drive" }] },
  ],
  hud: { elements: [
    { id: "health", kind: "bar", label: "Health",
      value: "=player.health", max: "=player.maxHealth",
      anchor: "top-left" },
    { id: "hunger", kind: "chip", label: "Hunger",
      value: "=vars.hunger", anchor: "top-left" },
    { id: "coins", kind: "counter", label: "Coins",
      value: "=currency('coins')", anchor: "top-right" },
  ] },
  multiplayer: { enabled: true, maxPlayers: 50, authority: "server",
    replicate: ["vars.hunger", "vars.kills"], tickRate: 20,
    interestRadius: 120 },
  save: { enabled: true, version: 1, autosave: true },
  events: { onStart: [{ op: "message", text: "Survive" }] },
};
const events = [];
const st = R.gvRtCreate(decl, null, {
  message: (p) => events.push(["message", p.text]),
  sound: (p) => events.push(["sound", p.sound]),
});
st.player.x = 0; st.player.y = 0; st.player.z = 0;
assert(R.gvRtTerrainHeight(st, 0, 0) === 0, "terrain heightfield sample");
R.gvRtInstructions(st, decl.events.onStart, {});
assert(events[0][1] === "Survive", "onStart instruction");

// AI seek + attack, projectile combat, physics/zone/quest.
for (let i = 0; i < 90; i++)
  R.gvRtStep(st, 1 / 60, { axisX: 0, axisY: 0 }, { groundHeight: () => 0 });
assert(st.byId.wolf.transform.x < 3, "AI seek moved wolf toward player");
assert(st.player.health < 120, "AI/combat damaged player");
assert(st.quests.survive.progress["reach-camp"] === 1, "zone quest objective");
R.gvRtStep(st, 1 / 60, { context: true, axisX: 0, axisY: 0 },
  { groundHeight: () => 0 });
assert(st.projectiles.length + (st.byId.wolf.components.health.current < 40
  || st.byId.archer.components.health.current < 60 ? 1 : 0) > 0,
  "input action fired projectile");
for (let i = 0; i < 60; i++)
  R.gvRtStep(st, 1 / 60, { axisX: 0, axisY: 0 }, { groundHeight: () => 0 });
assert(st.byId.wolf.components.health.current < 40
  || st.byId.archer.components.health.current < 60,
  "projectile hit hostile");

// Dialogue + economy/inventory + instruction interpreter.
R.gvRtStep(st, 1 / 60, { sit: true, axisX: 0, axisY: 0 }, {});
assert(st.dialogue?.speaker === "Elder", "dialogue opened by engine button");
R.gvRtInstruction(st, { op: "dialogueChoice", index: 0 }, {});
R.gvRtInstruction(st, { op: "dialogueChoice", index: 0 }, {});
assert(st.player.inventory.arrow === 5, "dialogue reward inventory");
assert(R.gvRtInstruction(st, { op: "buy", item: "ration", amount: 2 }, {}),
  "economy buy");
assert(st.player.currencies.coins === 80, "economy currency deducted");
assert(R.gvRtInstruction(st, { op: "sell", item: "ration", amount: 1 }, {}),
  "economy sell");
R.gvRtInstructions(st, [
  { op: "if", condition: "vars.hunger > 50",
    then: [{ op: "add", path: "vars.hunger", amount: -10 }],
    else: [{ op: "set", path: "vars.hunger", value: 0 }] },
  { op: "repeat", count: 3,
    do: [{ op: "spawn", prefab: "", id: "spark",
      entity: { tags: ["fx"], transform: { x: 0, y: 2, z: 0 },
        components: { render: { type: "sphere" } } } }] },
  { op: "vfx", kind: "burst", color: "#a855f7" },
  { op: "sound", sound: "levelup" },
], {});
assert(st.variables.hunger === 70, "formula/if instruction");
assert(st.entities.filter((e) => e.id.startsWith("spark")).length === 3,
  "spawn instruction");
assert(st.particles.length > 0, "VFX particle");

// Vehicle drive through engine joystick axes.
st.player.x = 1; st.player.z = 2;
assert(R.gvRtInstruction(st,
  { op: "vehicleEnter", target: "entity:cart" }, {}), "vehicle enter");
const cartZ = st.byId.cart.transform.z;
for (let i = 0; i < 60; i++)
  R.gvRtStep(st, 1 / 60, { axisX: 0, axisY: 1 }, { groundHeight: () => 0 });
assert(st.byId.cart.transform.z > cartZ + 1, "vehicle drove forward");
assert(Math.abs(st.player.z - st.byId.cart.transform.z) < 0.01,
  "player seated in vehicle");
R.gvRtInstruction(st, { op: "vehicleExit" }, {});

// Kill -> quest complete + rewards; HUD; save; network replication.
R.gvRtInstruction(st, { op: "damage", target: "entity:wolf",
  amount: 999 }, {});
assert(!st.byId.wolf.alive, "health/death");
assert(st.quests.survive.status === "complete", "quest complete");
assert(st.variables.kills === 1, "quest reward formula/instruction");
const hud = R.gvRtHudValues(st);
assert(hud.some((h) => h.id === "health" && h.kind === "bar"), "HUD bar");
assert(hud.some((h) => h.id === "coins" && h.value === 95), "HUD counter");
const saved = R.gvRtSerialize(st);
assert(saved.player.inventory.arrow === 5 && saved.quests.survive.status
  === "complete", "save shape");
const restored = R.gvRtCreate(decl, saved, {});
assert(restored.player.inventory.arrow === 5
  && restored.quests.survive.status === "complete", "save restore");
const snap = R.gvRtNetworkSnapshot(st);
assert(snap.entities.some((e) => e.id === "cart"), "network replicated entity");
const remote = R.gvRtCreate(decl, null, {});
assert(R.gvRtApplyNetwork(remote, snap, "player-2"), "network apply");
assert(remote.byId["player-2:cart"], "remote entity replicated");

// Synthetic genre fixtures, when present, must run through runtime.
const fixtureDir = path.join(root, "../Gameverse/games/runtime-fixtures");
let fixtureCount = 0;
if (fs.existsSync(fixtureDir)) {
  for (const file of fs.readdirSync(fixtureDir).filter((f) => f.endsWith(".json"))) {
    const scene = JSON.parse(fs.readFileSync(path.join(fixtureDir, file), "utf8"));
    assert(scene.runtime?.version === 1, file + " runtime v1");
    const fst = R.gvRtCreate(scene.runtime, null, {});
    fst.player.x = scene.spawn?.x || 0;
    fst.player.y = scene.spawn?.y || 0;
    fst.player.z = scene.spawn?.z || 0;
    R.gvRtInstructions(fst, scene.runtime.events?.onStart || [], {});
    for (let i = 0; i < 30; i++)
      R.gvRtStep(fst, 1 / 60,
        { context: i === 0, sit: i === 1, axisX: 0.2, axisY: 1 },
        { groundHeight: () => 0 });
    assert(R.gvRtSerialize(fst), file + " save");
    assert(Array.isArray(R.gvRtHudValues(fst)), file + " HUD");
    fixtureCount++;
  }
}

// Backend validator must accept every fixture + existing game scene.
const { validateScene } = await import(
  "../../GameVerse-Backend/backend/api-worker/src/index.ts");
for (const file of fs.readdirSync(fixtureDir).filter((f) => f.endsWith(".json"))) {
  const scene = JSON.parse(fs.readFileSync(path.join(fixtureDir, file), "utf8"));
  assert(validateScene(scene) === null,
    file + " backend validateScene: " + validateScene(scene));
}
for (const [file] of existing) {
  const scene = JSON.parse(read(file));
  assert(validateScene(scene) === null,
    file + " backend validateScene: " + validateScene(scene));
}

console.log(`generic-runtime OK: no named-game concepts in app, ` +
  `existing games + synthetic genre simulation + ${fixtureCount} fixtures`);
