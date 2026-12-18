#!/usr/bin/env node
/**
 * Generates games/farmverse/scene.json — FarmVerse, a cozy 3D farming
 * game scene (scene format v4 + scene.systems.growGrid), deployable from a
 * developer account. Deterministic (seeded PRNG for flowers only;
 * everything else is fixed layout). NO level data is built into the app.
 *
 * Layout MULTIPLAYER (units ~metres, ground top y=0):
 *   - One long central road; 6 lands, 3 on each side of the road.
 *     Lobby max 6 players, one land (slot 0-5) per player, 100 small
 *     plots per land in 10 lines: a small road (path) runs down the
 *     middle of the land, each line has 5 plots on each side of it.
 *     Unlock is 10 plots on ONE side at a time (two adjacent lines,
 *     5+5 on the same side, never 5+5 across the road), pair by pair
 *     from the gate end: south pair first (free), then north pair,
 *     then escalating group prices. Each land: vine-covered wooden
 *     fence with a gate to the road + a small solid house turned
 *     sideways at the far end of the small road, door facing it.
 *   - Single-room STORE + SELL STORE at the north end only; every wall,
 *     counter and awning is inside the solid footprint (character
 *     cannot enter), keeper bots behind counters.
 *   - Big + small trees around the map edges, flowers.
 *   - Owner board at the front (road side) of each land; the app
 *     renders the owner's name as 3D text ON the board (canvas
 *     texture), never as a screen overlay. Empty land: "Empty".
 *   - Hedge + scene.bounds invisible wall; grounded, no overlaps.
 *
 * GrowGrid contract (generic system; game-specific text/data below):
 *   systems.growGrid: { enabled, legacySaveKey:"farm", ownerName,
 *              labels:{...}, currencyName, startingCoins, multiplayer,
 *              parcels:[{slot,x,z,boardId}],
 *              cells:[{id,localId,parcel,x,y,z,locked,price,group,
 *                      groupPrice}],
 *              stations:{primary,sell,decor} (each {role,label,sign,
 *                      paint,accent,goods,objectId,keeperId,x,y,z}),
 *              itemKinds:[{id,name,inputPrice,sellPrice,growthSec,
 *                      yield,color,unlockLevel,shape,icon,
 *                      visual:{profile,height,scale,count}}] }
 *   Interactions source systems.growGrid.cells / .stations.<role>;
 *   actions are generic system.grow.* (see scene.interactions).
 * "Farm Coins" are this game's own in-game currency only — not GV Coin
 * and not real money.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let seed = 0x5eedfa12;
const rand = () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const r2 = (v) => Math.round(v * 100) / 100;

// --- Crops: growth 3-16 minutes, unlock levels 1-10 ---------------------
const CROPS = [
  { id: "carrot",     name: "Carrot",     seedPrice: 10,  sellPrice: 18,  growthSec: 180, yield: 3, color: "#f97316", unlockLevel: 1, shape: "long" },
  { id: "potato",     name: "Potato",     seedPrice: 15,  sellPrice: 28,  growthSec: 240, yield: 3, color: "#b45309", unlockLevel: 2, shape: "round" },
  { id: "tomato",     name: "Tomato",     seedPrice: 25,  sellPrice: 48,  growthSec: 300, yield: 4, color: "#dc2626", unlockLevel: 3, shape: "round" },
  { id: "wheat",      name: "Wheat",      seedPrice: 20,  sellPrice: 42,  growthSec: 360, yield: 5, color: "#eab308", unlockLevel: 4, shape: "tall" },
  { id: "corn",       name: "Corn",       seedPrice: 35,  sellPrice: 70,  growthSec: 420, yield: 3, color: "#facc15", unlockLevel: 5, shape: "tall" },
  { id: "cabbage",    name: "Cabbage",    seedPrice: 45,  sellPrice: 95,  growthSec: 480, yield: 2, color: "#22c55e", unlockLevel: 6, shape: "leafy" },
  { id: "strawberry", name: "Strawberry", seedPrice: 60,  sellPrice: 140, growthSec: 600, yield: 4, color: "#ec4899", unlockLevel: 7, shape: "round" },
  { id: "pumpkin",    name: "Pumpkin",    seedPrice: 90,  sellPrice: 220, growthSec: 720, yield: 2, color: "#ea580c", unlockLevel: 8, shape: "round" },
  { id: "sunflower",  name: "Sunflower",  seedPrice: 110, sellPrice: 280, growthSec: 840, yield: 3, color: "#f59e0b", unlockLevel: 9, shape: "tall" },
  { id: "watermelon", name: "Watermelon", seedPrice: 150, sellPrice: 400, growthSec: 960, yield: 2, color: "#16a34a", unlockLevel: 10, shape: "round" },
  // Premium plants: expensive, slow, high sell, level-locked.
  { id: "pineapple",  name: "Pineapple",  seedPrice: 400,  sellPrice: 1100,  growthSec: 1800,  yield: 2, color: "#eab308", unlockLevel: 11, shape: "spiky", premium: true },
  { id: "grape",      name: "Grape",      seedPrice: 600,  sellPrice: 1700,  growthSec: 2400,  yield: 4, color: "#7c3aed", unlockLevel: 12, shape: "bunch", premium: true },
  { id: "mango",      name: "Mango",      seedPrice: 900,  sellPrice: 2600,  growthSec: 3600,  yield: 3, color: "#f59e0b", unlockLevel: 13, shape: "round", premium: true },
  { id: "dragonfruit",name: "Dragon Fruit",seedPrice: 1400, sellPrice: 4200, growthSec: 5400,  yield: 2, color: "#db2777", unlockLevel: 14, shape: "spiky", premium: true },
  { id: "coffee",     name: "Coffee",     seedPrice: 2000, sellPrice: 6500,  growthSec: 7200,  yield: 5, color: "#92400e", unlockLevel: 15, shape: "bunch", premium: true },
  { id: "saffron",    name: "Saffron",    seedPrice: 3500, sellPrice: 12000, growthSec: 10800, yield: 2, color: "#a855f7", unlockLevel: 16, shape: "leafy", premium: true },
  // Rare / Epic / Legendary / Mythic tiers: very expensive, slow,
  // huge sell price, high level, glowing distinct models in-engine.
  { id: "goldenapple", name: "Golden Apple", seedPrice: 5000, sellPrice: 18000, growthSec: 14400, yield: 2, color: "#fbbf24", unlockLevel: 17, shape: "round", premium: true, tier: "rare" },
  { id: "crystalberry", name: "Crystal Berry", seedPrice: 7000, sellPrice: 26000, growthSec: 18000, yield: 3, color: "#67e8f9", unlockLevel: 18, shape: "bunch", premium: true, tier: "rare" },
  { id: "starfruit", name: "Star Fruit", seedPrice: 9000, sellPrice: 34000, growthSec: 21600, yield: 3, color: "#facc15", unlockLevel: 19, shape: "spiky", premium: true, tier: "rare" },
  { id: "moonmelon", name: "Moon Melon", seedPrice: 12000, sellPrice: 48000, growthSec: 28800, yield: 2, color: "#e0e7ff", unlockLevel: 20, shape: "round", premium: true, tier: "epic" },
  { id: "dragonpepper", name: "Dragon Pepper", seedPrice: 16000, sellPrice: 65000, growthSec: 36000, yield: 3, color: "#dc2626", unlockLevel: 21, shape: "long", premium: true, tier: "epic" },
  { id: "rainbowcorn", name: "Rainbow Corn", seedPrice: 20000, sellPrice: 85000, growthSec: 43200, yield: 3, color: "#e879f9", unlockLevel: 22, shape: "tall", premium: true, tier: "epic" },
  { id: "phoenixflower", name: "Phoenix Flower", seedPrice: 30000, sellPrice: 130000, growthSec: 57600, yield: 2, color: "#f97316", unlockLevel: 23, shape: "leafy", premium: true, tier: "legendary" },
  { id: "emeraldgrape", name: "Emerald Grape", seedPrice: 40000, sellPrice: 180000, growthSec: 72000, yield: 4, color: "#10b981", unlockLevel: 24, shape: "bunch", premium: true, tier: "legendary" },
  { id: "royalsaffron", name: "Royal Saffron", seedPrice: 55000, sellPrice: 250000, growthSec: 86400, yield: 2, color: "#c026d3", unlockLevel: 25, shape: "leafy", premium: true, tier: "legendary" },
  { id: "diamondrose", name: "Diamond Rose", seedPrice: 80000, sellPrice: 380000, growthSec: 129600, yield: 2, color: "#a5f3fc", unlockLevel: 26, shape: "leafy", premium: true, tier: "mythic" },
  { id: "cosmicpumpkin", name: "Cosmic Pumpkin", seedPrice: 110000, sellPrice: 550000, growthSec: 172800, yield: 1, color: "#7c3aed", unlockLevel: 27, shape: "round", premium: true, tier: "mythic" },
  { id: "auroraberry", name: "Aurora Berry", seedPrice: 150000, sellPrice: 800000, growthSec: 259200, yield: 3, color: "#34d399", unlockLevel: 28, shape: "bunch", premium: true, tier: "mythic" },
];

// --- Item-kind visuals/icons (preserved per-crop declarations) -----------
// visual.height = mature height (m), scale = fruit scale vs the stylised
// shape, count = plants per 1.6m cell. profile names the generic visual
// profile that reproduces this crop's current in-engine look.
const CROP_VISUAL = {
  carrot:["root-top",0.35,0.5,5], potato:["tuber-bush",0.55,0.7,5],
  tomato:["vine-fruit",1.25,0.45,3], wheat:["grain-stalk",1.05,0.7,5],
  corn:["cob-stalk",2.25,0.8,3], cabbage:["leaf-ball",0.4,1,3],
  strawberry:["berry-mound",0.28,0.45,5], pumpkin:["ribbed-gourd",0.45,1,1],
  sunflower:["flower-head",2.1,1,3], watermelon:["striped-oval",0.4,1,1],
  pineapple:["spiky-fruit",0.85,0.8,3], grape:["bunch-bush",1.7,0.55,1],
  mango:["fruit-tree",3.2,0.65,1], dragonfruit:["cactus-fruit",1.6,0.7,1],
  coffee:["bunch-bush",1.6,0.45,1], saffron:["crocus",0.3,0.7,5],
  goldenapple:["glow-tree",3.0,0.55,1],
  crystalberry:["crystal-bunch",1.1,0.6,3],
  starfruit:["star-fruit",2.6,0.6,1], moonmelon:["moon-tree",2.8,0.8,1],
  dragonpepper:["pepper-bush",1.1,0.7,3],
  rainbowcorn:["rainbow-cob",2.25,0.8,3],
  phoenixflower:["petal-flower",0.8,1,3],
  emeraldgrape:["gem-bunch",1.7,0.55,1],
  royalsaffron:["petal-flower",0.35,0.8,5],
  diamondrose:["petal-flower",0.9,1,3],
  cosmicpumpkin:["cosmic-gourd",0.5,1,1],
  auroraberry:["gem-bunch",1.1,0.6,3],
};
const CROP_ICON = { carrot:"\u{1F955}", potato:"\u{1F954}",
  tomato:"\u{1F345}", wheat:"\u{1F33E}", corn:"\u{1F33D}",
  cabbage:"\u{1F96C}", strawberry:"\u{1F353}", pumpkin:"\u{1F383}",
  sunflower:"\u{1F33B}", watermelon:"\u{1F349}", pineapple:"\u{1F34D}",
  grape:"\u{1F347}", mango:"\u{1F96D}", dragonfruit:"\u{1F409}",
  coffee:"\u2615", saffron:"\u{1FABB}", goldenapple:"\u{1F34E}",
  crystalberry:"\u{1F48E}", starfruit:"\u2B50", moonmelon:"\u{1F319}",
  dragonpepper:"\u{1F336}\uFE0F", rainbowcorn:"\u{1F308}",
  phoenixflower:"\u{1F525}", emeraldgrape:"\u{1F347}",
  royalsaffron:"\u{1F451}", diamondrose:"\u{1F339}",
  cosmicpumpkin:"\u{1F383}", auroraberry:"\u{1F30C}" };
const ITEM_KINDS = CROPS.map((c) => {
  const v = CROP_VISUAL[c.id];
  if (!v || !CROP_ICON[c.id]) throw new Error(`missing visual/icon for ${c.id}`);
  const { seedPrice, ...rest } = c;
  return { ...rest, inputPrice: seedPrice, icon: CROP_ICON[c.id],
    visual: { profile: v[0], height: v[1], scale: v[2], count: v[3] } };
});
// Station declarations: one mini-store design; only role/label/sign,
// paint/accent and goods palette differ per station.
const STATION_META = {
  primary: { role:"primary", label:"STORE", sign:"STORE",
    paint:"#dc2626", accent:"#991b1b",
    goods:["#22c55e","#84cc16","#eab308","#16a34a","#facc15"],
    objectId:"shop", keeperId:"shopkeeper",
    actionLabel:"STORE - buy seeds" },
  sell: { role:"sell", label:"SELL STORE", sign:"SELL STORE",
    paint:"#16a34a", accent:"#166534",
    goods:["#f97316","#f59e0b","#84cc16","#eab308","#22c55e"],
    objectId:"market", keeperId:"marketkeeper",
    actionLabel:"SELL STORE - sell crops" },
  decor: { role:"decor", label:"DECOR STORE", sign:"DECOR STORE",
    paint:"#db2777", accent:"#a855f7",
    goods:["#ec4899","#a855f7","#f59e0b","#22c55e","#38bdf8"],
    objectId:"decorstore", keeperId:"decorstorekeeper",
    actionLabel:"DECOR STORE - buy decorations" },
};
// Game-specific labels/data for the generic growGrid system: every
// farm-flavoured string, catalog and legacy pattern lives here in the
// package, never hardcoded in the engine.
const GROW_LABELS = {
  parcel:"land", parcels:"lands", cell:"plot", cells:"plots",
  item:"crop", items:"crops", input:"seed", inputs:"seeds",
  placeable:"decoration", placeablesLabel:"decorations",
  emptyParcelLabel:"Empty", eventAliases:{start:"plant",boost:"water",collect:"harvest"},
  actions:{ prepare:"Prepare soil", plant:"Plant seed",
    boost:"Water crop", harvest:"Harvest",
    unlock:"Unlock {count} plots for {price}",
    growing:"Growing {pct}%" },
  messages:{
    started:"Planted {name}!", boosted:"Watered!",
    boostedFull:"Watered \u2014 growing at full speed!",
    collected:"Harvested +{amount} {name}!",
    noInputs:"No {inputs} yet \u2014 walk to {station}",
    noInputLeft:"No {inputs} left \u2014 walk to {station}",
    chooseInput:"Choose a {input} for this {cell}.",
    noPlaceables:"No {placeables} \u2014 buy at {station}.",
    noItems:"No {items} yet \u2014 collect a ready {cell}.",
    toolsHeading:"Tools", specialHeading:"Special" },
  stations: STATION_META,
  tiers:{ rare:"RARE", epic:"EPIC", legendary:"LEGENDARY",
    mythic:"MYTHIC" },
  mutations:[
    { id:"golden", label:"Golden", rate:0.03, mult:5, color:"#fbbf24" },
    { id:"diamond", label:"Diamond", rate:0.005, mult:20,
      color:"#a5f3fc" } ],
  dailyTasks:[
    { id:"plant3", event:"plant", target:3, reward:60,
      icon:"\u{1F331}", label:"Plant 3 crops" },
    { id:"water3", event:"water", target:3, reward:50,
      icon:"\u{1F4A7}", label:"Water 3 crops" },
    { id:"harvest3", event:"harvest", target:3, reward:90,
      icon:"\u{1F9FA}", label:"Harvest 3 crops" },
    { id:"sell5", event:"sell", target:5, reward:80,
      icon:"\u{1FA99}", label:"Sell 5 crops" },
    { id:"buy3", event:"buy", target:3, reward:40,
      icon:"\u{1F6D2}", label:"Buy 3 seeds" },
    { id:"plant6", event:"plant", target:6, reward:120,
      icon:"\u{1F33F}", label:"Plant 6 crops" },
    { id:"harvest6", event:"harvest", target:6, reward:180,
      icon:"\u{1F33E}", label:"Harvest 6 crops" },
    { id:"sell10", event:"sell", target:10, reward:160,
      icon:"\u{1F4B0}", label:"Sell 10 crops" } ],
  dailyTitle:"\u2605 Daily Tasks", dailyButtonLabel:"Daily Mission",
  placeables:[
    { id:"flower-bed", name:"Flower Bed", icon:"\u{1F338}", price:120,
      color:"#ec4899" },
    { id:"wooden-fence", name:"Wooden Fence", icon:"\u{1FAB5}",
      price:150, color:"#92400e" },
    { id:"lamp-post", name:"Lamp Post", icon:"\u{1F3EE}", price:300,
      color:"#facc15" },
    { id:"stone-path", name:"Stone Path", icon:"\u{1FAA8}", price:80,
      color:"#a8a29e" },
    { id:"scarecrow", name:"Scarecrow", icon:"\u{1F383}", price:450,
      color:"#d97706" },
    { id:"pond", name:"Pond", icon:"\u26F2", price:800,
      color:"#38bdf8" },
    { id:"windmill", name:"Windmill", icon:"\u{1F32C}\uFE0F",
      price:2500, color:"#e7e5e4" } ],
  tools:[
    { id:"hoe", name:"Hoe", icon:"hoe", role:"prepare" },
    { id:"water", name:"Watering Can", icon:"watering", role:"boost" },
    { id:"basket", name:"Basket", icon:"basket", role:"harvest" } ],
  tutorial:{
    title:"Farm tutorial",
    welcome:"Welcome! +{startingCoins} {currencyName}. " +
      "Walk to a soil plot and tap Prepare Soil.",
    start:"Farm tutorial: walk to a soil plot and tap Prepare Soil.",
    ready:"{count} crop(s) ready to harvest!",
    steps:[
      { event:"prepare",
        messageWithInput:"Soil ready! Tap Plant Seed.",
        message:"Soil ready! Walk to the STORE to buy seeds, " +
          "then come back and plant." },
      { event:"buy",
        messageAfterPrepare:"Seeds bought! Go to your prepared " +
          "soil and tap Plant Seed.",
        message:"Seeds bought! Walk to a soil plot and tap " +
          "Prepare Soil." },
      { event:"plant",
        message:"Planted! Tap Water Crop so it grows at full speed." },
      { event:"water",
        message:"Watered! Crops keep growing while you're away " +
          "\u2014 harvest when ready." },
      { event:"harvest",
        message:"Harvested! Sell your crops at the Market ." },
      { event:"sell",
        message:"Farm tutorial complete! Keep farming to level " +
          "up and unlock new crops." } ] },
  serverPath:"/farm",
  serverEndpoints:{ state:"/farm/state", action:"/farm/action",
    remote:"/farm/remote", dailyTasks:"/farm/daily-tasks" },
  migration:{
    flag:"unlockV28",
    worldIdPattern:"^land\\d+-(plot-\\d+)$",
    localIdPattern:"^plot-\\d+$",
    relockPattern:"^(?:land\\d+-)?plot-([1-5])$",
    relockCellIds:["plot-1","plot-2","plot-3","plot-4","plot-5"],
    paidProofIds:["plot-11","plot-12","plot-13","plot-14","plot-15"],
    starterCellIds:["plot-6","plot-7","plot-8","plot-9","plot-10",
      "plot-16","plot-17","plot-18","plot-19","plot-20"],
    groupDerivation:{ localIdPattern:"^plot-\\d+$", lineSize:10,
      linesPerGroup:2, firstHalfGroupOffset:1,
      secondHalfGroupOffset:0 } },
  objectPrefixes:{ cell:"land{parcel}-plot-", localCell:"plot-",
    board:"board-land-", placeable:"decor-",
    stationKeeperSuffix:"keeper" },
};

// --- Ground, central road, land tints -------------------------------------
// Map 84 x 124. Road runs the full length in the middle (x=0).
// Lands: rows z centres -32/0/32, left x -36..-4, right x 4..36.
const LAND_ROWS = [-32, 0, 32];
const lands = [];
for (let row = 0; row < 3; row++) {
  for (const side of [-1, 1]) {
    const slot = row * 2 + (side < 0 ? 0 : 1);
    lands.push({ slot, side, cx: side * 20, cz: LAND_ROWS[row],
      boardId: `board-land-${slot}` });
  }
}
const platforms = [
  { x: 0, y: -1, z: 0, w: 84, d: 124, h: 1, color: "#57b34c", texture: "grass" },
  // Land tint pads (top y=0.05), never overlapping road or each other.
  // Layer tops are >=0.05 apart (ground 0 / tint .05 / road .10 /
  // path .16): 0.01-0.02 gaps z-fought and blinked at distance.
  ...lands.map((l, i) => ({ x: l.cx, y: -0.95, z: l.cz, w: 32, d: 26, h: 1,
    color: i % 2 ? "#5cb854" : "#4fae4a", texture: "grass" })),
  // Central long road (top y=0.04) + store apron at the north end,
  // segmented so road platforms never overlap.
  { x: 0, y: -0.90, z: 0.5, w: 6, d: 95, h: 1, color: "#b08968", texture: "checker" },
  { x: 0, y: -0.90, z: -52, w: 36, d: 10, h: 1, color: "#a97c50", texture: "checker" },
  // Small road down the middle of each land: gate -> house door,
  // plot lines on both sides. |x| 4.6..29.3 (house front face).
  // Layered over the land tint pad (top y=0.16), walkable, no objects.
  ...lands.map((l) => ({ x: l.side * 16.95, y: -0.84, z: l.cz, w: 24.7, d: 2.6, h: 1,
    color: "#c9a876", texture: "checker" })),
];

// --- Objects --------------------------------------------------------------
const objects = [];
const NONE_ANIM = { kind: "none", axis: "y", distance: 0, speed: 0 };
const NONE_LOGIC = { onTouch: "none", amount: 0, message: "", target: "" };
const add = (o) => objects.push({
  rotY: 0, texture: "none", solid: false,
  animation: { ...NONE_ANIM }, logic: { ...NONE_LOGIC }, ...o,
});
const msg = (message) => ({ onTouch: "message", amount: 0, message, target: "" });

// Mini-store design (owner reference): single room, open front,
// striped scalloped awning, big sign, counter/keeper/shelves, Open sign.
// Exact DECOR STORE copy for every store; only paint + sign text differ.
// Solid AABB: character CANNOT enter; buy at the doorway counter.
const stationObj = (meta, x) => ({ id: meta.objectId, type: "station",
  role: meta.role, sign: meta.sign, paint: meta.paint,
  accent: meta.accent, goods: meta.goods,
  x, y: 2.6, z: -54.2, sx: 6.4, sy: 5.2, sz: 6.4,
  color: meta.paint, texture: "wood", solid: true,
  logic: msg(meta.sign) });
const keeperObj = (meta, x) => ({ id: meta.keeperId, type: "npc",
  stationId: meta.objectId, stationRole: meta.role,
  x, y: 0.9, z: -53.2, sx: 0.9, sy: 1.8, sz: 0.9,
  color: meta.paint, texture: "none", solid: true,
  logic: msg(meta.sign) });
add(stationObj(STATION_META.primary, -10));
add(keeperObj(STATION_META.primary, -10));
add(stationObj(STATION_META.sell, 10));
add(keeperObj(STATION_META.sell, 10));
// DECOR STORE: same mini-store design, pink/purple paint, between STORE and SELL STORE
// (edges -3.2..3.2, 3.6m clear of each neighbour). Decorations are
// bought here by walking to it -- there is no HUD decor button.
add(stationObj(STATION_META.decor, 0));
add(keeperObj(STATION_META.decor, 0));
const SHOP_POINT = { x: -10, y: 0, z: -49.7 };
const MARKET_POINT = { x: 10, y: 0, z: -49.7 };
const DECOR_POINT = { x: 0, y: 0, z: -49.7 };
const SPAWN = { x: 0, y: 0, z: 50 };

// 6 lands x 100 small plots (1.6 size, 2.2 pitch = 0.6 gap) in
// 10 lines. The small road runs down the middle (z = land centre);
// each line is one column at a fixed x with 5 plots north of the
// road + 5 south (z offsets 2.2/4.4/6.6/8.8/11.0, outer edge 11.8,
// clear of the fence at 12.4). Lines run |x| 6.9 (gate end) to 26.7
// (house end) in 2.2 steps. Unlock (owner 2026-12-16): 10 plots on
// ONE side at a time -- two adjacent lines, 5+5 on the same side of
// the road, never 5 north + 5 south. Groups pair lines (0,1),(2,3),
// (4,5),(6,7),(8,9); south side of a pair unlocks before its north
// side, gate pair first: group = pair*2 + (south ? 0 : 1), prices
// 0 / 1500 / 5000 / 12000 / 25000 / 40000 / 65000 / 100000 / 150000 /
// 220000. Owner exact rule (2026-12-16): by default ONLY the first
// 10 (group 0, south lines 0-1, one side) are unlocked; every other
// group is fully locked and unlocks 10 on one side only. Existing
// crops on formerly-open north plots are preserved client-side by
// save migration (plot with crop stays unlocked for that player).
// Plot localId (plot-1..100, numbered line by line, north 5 then
// south 5 within a line) is the save key and is UNCHANGED, so crops
// saved on a plot carry over at the same position.
const GROUP_PRICES = [0, 1500, 5000, 12000, 25000, 40000, 65000, 100000, 150000, 220000];
const plots = [];
for (const land of lands) {
  let n = 0;
  for (let line = 0; line < 10; line++) {
    for (const sideZ of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        n++;
        const x = land.side * (6.9 + line * 2.2);
        const z = land.cz + sideZ * (2.2 + row * 2.2);
        const id = `land${land.slot}-plot-${n}`;
        const group = Math.floor(line / 2) * 2 + (sideZ > 0 ? 0 : 1);
        plots.push({ id, localId: `plot-${n}`, land: land.slot,
          x: r2(x), y: 0, z: r2(z), locked: group !== 0,
          price: GROUP_PRICES[group],
          group, groupPrice: GROUP_PRICES[group] });
        // Locked plots are grass-green in the static mesh too, so
        // locked vs unlocked soil reads even before the farm overlay.
        add({ id, type: "cell", parcel: land.slot, localId: `plot-${n}`,
          x: r2(x), y: 0.15, z: r2(z), sx: 1.6, sy: 0.3, sz: 1.6,
          color: group ? "#57b34c" : "#7a4a21",
          texture: group ? "grass" : "none", solid: false });
      }
    }
  }
  // Owner board OUTSIDE the land, beside the gate on the road side
  // (fence line is |x|=4.6, road edge |x|=3), facing the road. The
  // app draws the owner name as a canvas texture on this board.
  add({ id: land.boardId, type: "sign", parcel: land.slot,
    x: land.side * 3.55, y: 1.1, z: land.cz + 4.2,
    sx: 3.8, sy: 2.2, sz: 0.35, rotY: land.side < 0 ? 90 : -90,
    color: "#166534", texture: "wood", solid: true });
  // Small house per player turned sideways at the far end of the
  // small road, centred on it (solid, visual only: cannot be
  // entered). Door is on the local +z face; rotY +/-90 points it
  // back down the small road toward the gate (left lands: +x,
  // right lands: -x). Footprint |x| 29.3..33.7, z centre +/-2.5:
  // clear of the last plot line (edge 27.5), fence (35.4) and tree.
  add({ id: `land${land.slot}-house`, type: "house", x: land.side * 31.5,
    y: 1.7, z: land.cz, sx: 5, sy: 3.4, sz: 4.4,
    rotY: land.side < 0 ? 90 : -90,
    color: ["#fef3c7", "#ffe4e6", "#dbeafe"][land.slot % 3],
    texture: "wood", solid: true });
  // Wooden fence enclosing the land, vine strands on it, gate opening
  // (4 wide) on the road side at the land centre.
  const fx0 = land.side * 4.6, fx1 = land.side * 35.4;
  const fz0 = land.cz - 12.4, fz1 = land.cz + 12.4;
  const fence = (id, x, z, sx, sz) => add({ id, type: "box", x, y: 0.55, z,
    sx, sy: 1.1, sz, color: "#8b5a2b", texture: "wood", solid: true });
  // Segments butt-jointed with 0.02 gaps: overlapping corners had
  // coplanar top faces that blinked (z-fighting).
  const fLen = Math.abs(fx1 - fx0) - 0.6;
  fence(`land${land.slot}-fence-n`, (fx0 + fx1) / 2, fz0, fLen, 0.28);
  fence(`land${land.slot}-fence-s`, (fx0 + fx1) / 2, fz1, fLen, 0.28);
  fence(`land${land.slot}-fence-outer`, fx1, land.cz, 0.28, fz1 - fz0 - 0.6);
  fence(`land${land.slot}-fence-gate-a`, fx0, (fz0 + 0.32 + land.cz - 2) / 2, 0.28,
    (land.cz - 2) - fz0 - 0.32);
  fence(`land${land.slot}-fence-gate-b`, fx0, (land.cz + 2 + fz1 - 0.32) / 2, 0.28,
    fz1 - (land.cz + 2) - 0.32);
  // Gate posts.
  for (const gz of [land.cz - 2, land.cz + 2])
    add({ id: `land${land.slot}-gatepost-${gz < land.cz ? "a" : "b"}`,
      type: "box", x: fx0, y: 0.8, z: gz, sx: 0.45, sy: 1.6, sz: 0.45,
      color: "#78350f", texture: "wood", solid: true });
  // Vines: green leaf clusters hugging the fence (elevated on purpose).
  let vine = 0;
  const vineAt = (x, z) => add({ id: `land${land.slot}-vine-${++vine}`,
    type: "sphere", x, y: vine % 2 ? 0.75 : 1.05, z,
    sx: 0.62, sy: 0.62, sz: 0.62,
    color: vine % 3 ? "#22c55e" : "#65a30d", texture: "grass", solid: true });
  for (let t = 0.08; t < 1; t += 0.11) {
    vineAt(fx0 + (fx1 - fx0) * t, fz0 - 0.5);
    vineAt(fx0 + (fx1 - fx0) * t, fz1 + 0.5);
  }
  for (let t = 0.1; t < 1; t += 0.14)
    vineAt(fx1 + land.side * 0.5, fz0 + (fz1 - fz0) * t);
  for (const gz of [land.cz - 6, land.cz - 3.4, land.cz + 3.4, land.cz + 6])
    vineAt(fx0 - land.side * 0.5, gz);
  // One light decoration tree inside the outer back corner.
  add({ id: `land${land.slot}-tree`, type: "tree", x: land.side * 32.5, y: 2.2,
    z: land.cz - 9.5, sx: 2.3, sy: 4.4, sz: 2.3,
    color: land.slot % 2 ? "#65a30d" : "#15803d", texture: "grass", solid: true });
}

// Hedge border + bounds.
add({ id: "hedge-n", type: "box", x: 0, y: 0.6, z: -61.5, sx: 84, sy: 1.2, sz: 1,
  color: "#2f7d32", texture: "grass", solid: true });
add({ id: "hedge-s", type: "box", x: 0, y: 0.6, z: 61.5, sx: 84, sy: 1.2, sz: 1,
  color: "#2f7d32", texture: "grass", solid: true });
add({ id: "hedge-w", type: "box", x: -41.5, y: 0.6, z: 0, sx: 1, sy: 1.2, sz: 122,
  color: "#2f7d32", texture: "grass", solid: true });
add({ id: "hedge-e", type: "box", x: 41.5, y: 0.6, z: 0, sx: 1, sy: 1.2, sz: 122,
  color: "#2f7d32", texture: "grass", solid: true });

// Light decoration: a few trees along the outer edges + flowers.
const TREES = [
  // [x, z, height] big + small trees ringing the map edges.
  [-38.5, -56, 7.2], [38.5, -56, 6.4], [-38.5, -44, 4.2], [38.5, -44, 7.6],
  [-38.5, -20, 6.8], [38.5, -20, 4.6], [-38.5, -6, 4.0], [38.5, -6, 7.0],
  [-38.5, 8, 7.4], [38.5, 8, 4.4], [-38.5, 22, 4.8], [38.5, 22, 6.6],
  [-38.5, 44, 6.2], [38.5, 44, 4.2], [-38.5, 56, 7.0], [38.5, 56, 6.8],
  [-30, 57, 5.2], [-18, 57.5, 4.0], [18, 57.5, 5.6], [30, 57, 4.4],
  [-24, -57.5, 4.6], [24, -57.5, 5.4], [-6, 57, 3.8], [6, 57, 4.6],
];
TREES.forEach(([x, z, h], i) => {
  add({ id: `tree-${i + 1}`, type: "tree", x, y: h / 2, z,
    sx: h * 0.52, sy: h, sz: h * 0.52,
    color: i % 3 === 2 ? "#65a30d" : "#15803d", texture: "grass", solid: true });
});
const FLOWER_COLORS = ["#ec4899", "#f43f5e", "#a855f7", "#facc15", "#ffffff", "#fb923c"];
const flowerPts = [];
const blocked = (x, z) =>
  Math.abs(x) > 39 || Math.abs(z) > 59 || Math.abs(x) < 4.5
  || (z < -46 && Math.abs(x) < 19)
  || flowerPts.some((q) => Math.hypot(x - q[0], z - q[1]) < 1.6)
  || plots.some((p) => Math.hypot(x - p.x, z - p.z) < 1.8)
  || lands.some((l) => Math.sign(x) === l.side && Math.abs(x) > 4
      && Math.abs(x) < 29.5 && Math.abs(z - l.cz) < 2)
  || objects.some((o) => { if (o.y - o.sy / 2 >= 2) return false;
      const rot = Math.abs(((o.rotY || 0) % 180 + 180) % 180) === 90;
      return Math.abs(x - o.x) < (rot ? o.sz : o.sx) / 2 + 0.9
        && Math.abs(z - o.z) < (rot ? o.sx : o.sz) / 2 + 0.9; });
let flowers = 0, guard = 0;
while (flowers < 36 && guard++ < 8000) {
  const x = r2(-39 + rand() * 78), z = r2(-59 + rand() * 118);
  if (blocked(x, z)) continue;
  flowers++; flowerPts.push([x, z]);
  add({ id: `flower-${flowers}`, type: "cone", x, y: 0.3, z,
    sx: 0.55, sy: 0.6, sz: 0.55,
    color: FLOWER_COLORS[flowers % FLOWER_COLORS.length], texture: "none",
    solid: false });
}

// --- Scene ------------------------------------------------------------------
const scene = {
  format: "3d",
  version: 4,
  name: "FarmVerse",
  spawn: SPAWN,
  platforms,
  checkpoints: [],
  voidY: -25,
  bounds: { minX: -40.6, maxX: 40.6, minZ: -60.6, maxZ: 60.6 },
  sky: { color: "#87ceeb", fog: 220 },
  objects,
  triggers: [
    { x: SPAWN.x, y: 1, z: SPAWN.z, r: 5, action: "message",
      message: "Your land board shows your name. Stores are at the far end of the road." },
  ],
  rules: {},
  interactions: {
    version: 1,
    focus: { mode: "nearest", maxVertical: 4.5 },
    interactables: [
      { id: "farm-plot", kind: "cell",
        source: "systems.growGrid.cells",
        ownParcelOnly: true, parcelField: "parcel",
        idField: "localId", radius: 2.8, priority: 0,
        states: [
          { when: "locked", action: "system.grow.unlock", icon: "coin",
            label: "Unlock {count} plots for {price}", badge: "{price}" },
          { when: "empty.authoritative", action: "system.grow.plant",
            icon: "sprout", label: "Plant seed" },
          { when: "empty", action: "system.grow.prepare", icon: "hoe",
            label: "Prepare soil" },
          { when: "prepared", action: "system.grow.plant",
            icon: "sprout", label: "Plant seed" },
          { when: "ready", action: "system.grow.harvest",
            icon: "basket", label: "Harvest" },
          { when: "active.unboosted.authoritative",
            action: "system.grow.boost", icon: "watering",
            label: "Water crop" },
          { when: "active.unboosted", action: "system.grow.boost",
            icon: "watering", label: "Water crop" },
          { when: "boosted", action: "system.grow.inspect",
            icon: "sprout", label: "Growing {pct}%", badge: "{pct}%" },
          { when: "growing", action: "system.grow.inspect",
            icon: "sprout", label: "Growing {pct}%", badge: "{pct}%" },
        ] },
      { id: "seed-store", kind: "station", stationRole: "primary",
        source: "systems.growGrid.stations.primary", radius: 3.2,
        priority: 0, action: "system.grow.openStation", icon: "store",
        label: STATION_META.primary.actionLabel },
      { id: "sell-store", kind: "station", stationRole: "sell",
        source: "systems.growGrid.stations.sell", radius: 3.2,
        priority: 0, action: "system.grow.openStation", icon: "basket",
        label: STATION_META.sell.actionLabel },
      { id: "decor-store", kind: "station", stationRole: "decor",
        source: "systems.growGrid.stations.decor", radius: 3.2,
        priority: 0, action: "system.grow.openStation",
        glyph: "\u273f", label: STATION_META.decor.actionLabel },
    ],
  },
  systems: {
    growGrid: {
      enabled: true,
      legacySaveKey: "farm", legacyStateKeys:{inputs:"seeds",outputsInv:"cropsInv",cells:"plots",placeables:"decorations",placeableInv:"decorInv",unlockedCells:"unlockedPlots",kindId:"cropId",startedAt:"plantedAt",activeState:"planted",boosted:"watered",boostedAt:"wateredAt",inputKind:"seed",outputKind:"crop",parcel:"land"},
      ownerName: "Mehedi",
      labels: GROW_LABELS,
      currencyName: "Farm Coins",
      startingCoins: 500,
      multiplayer: { enabled: true, maxPlayers: 6, parcels: 6,
        cellsPerParcel: 100 },
      parcels: lands.map((l) => ({ slot: l.slot, x: l.cx, z: l.cz,
        boardId: l.boardId })),
      cells: plots.map((pl) => ({ id: pl.id, localId: pl.localId,
        parcel: pl.land, x: pl.x, y: pl.y, z: pl.z,
        locked: pl.locked, price: pl.price, group: pl.group,
        groupPrice: pl.groupPrice })),
      stations: {
        primary: { ...STATION_META.primary, ...SHOP_POINT },
        sell: { ...STATION_META.sell, ...MARKET_POINT },
        decor: { ...STATION_META.decor, ...DECOR_POINT },
      },
      itemKinds: ITEM_KINDS,
    },
  },
  // OS-like runtime declaration: this package carries its formulas,
  // multiplayer size, streaming radii, input binding and save policy.
  // The app only executes generic primitives; growGrid labels/catalogs
  // above carry the game concept and display rules.
  runtime: {
    version: 1, enabled: true,
    capabilities: ["entities", "physics", "inventory", "economy",
      "terrain-streaming", "hud", "input-actions", "audio", "vfx",
      "multiplayer", "save"],
    variables: { concept: "growGrid" },
    formulas: {
      growthProgress: "clamp((vars._args.boosted ? vars._args.dryMs * 0.5 + vars._args.boostedElapsedMs : vars._args.elapsedMs * 0.5) / max(1, vars._args.totalMs), 0, 1)",
    },
    entities: [],
    terrain: { streaming: { cellSize: 32, loadRadius: 262,
      unloadRadius: 326 } },
    // No always-on context action: grow/carry interactions are
    // declared by the system/interactions data, so the engine context
    // button only appears for a real declared target.
    inputActions: [],
    hud: { elements: [] },
    multiplayer: { enabled: true, maxPlayers: 6, authority: "server",
      replicate: ["vars.concept"], tickRate: 20, interestRadius: 262 },
    save: { enabled: true, version: 1, autosave: true,
      include: ["variables", "player", "entities", "quests"] },
    events: { onStart: [{ op: "emit", event: "gameStart" }] },
  },
};

// --- Assertions -------------------------------------------------------------
const solidAt = (x, z) => objects.filter((o) => o.solid && o.y - o.sy / 2 < 1.8
  && Math.abs(x - o.x) < (o.rotY % 180 === 90 || o.rotY % 180 === -90 ? o.sz : o.sx) / 2 + 0.35
  && Math.abs(z - o.z) < (o.rotY % 180 === 90 || o.rotY % 180 === -90 ? o.sx : o.sz) / 2 + 0.35);
for (const [label, p] of [["spawn", SPAWN], ["shop", SHOP_POINT],
  ["market", MARKET_POINT], ["decor", DECOR_POINT], ...plots.map((p) => [p.id, p])]) {
  const hit = solidAt(p.x, p.z);
  if (hit.length) throw new Error(`${label} at ${p.x},${p.z} is inside solid ${hit[0].id}`);
}
if (plots.length !== 600) throw new Error(`expected 600 plots, got ${plots.length}`);
if (plots.filter((p) => !p.locked).length !== 60)
  throw new Error("default group 0 one-side 10 per land open (60), rest locked");
for (let slot = 0; slot < 6; slot++) {
  const lp = plots.filter((p) => p.land === slot);
  if (lp.length !== 100) throw new Error(`land ${slot} must have 100 plots`);
  if (new Set(lp.map((p) => p.localId)).size !== 100)
    throw new Error(`land ${slot} localIds not unique`);
  if (!objects.some((o) => o.id === `board-land-${slot}` && o.type === "sign"))
    throw new Error(`missing owner board land ${slot}`);
}
for (const p of plots) {
  const o = objects.find((o) => o.id === p.id);
  if (!o || o.type !== "cell" || o.x !== p.x || o.z !== p.z
      || o.parcel !== p.land || o.localId !== p.localId)
    throw new Error(`growGrid cell ${p.id} has no matching cell object`);
}
if (new Set(objects.map((o) => o.id)).size !== objects.length)
  throw new Error("duplicate object ids");
if (CROPS.length !== 28 || ITEM_KINDS.length !== 28)
  throw new Error("expected 28 itemKinds");
for (const k of ITEM_KINDS)
  if (!k.icon || !k.visual || !k.visual.profile
      || !(k.visual.height > 0) || !(k.visual.scale > 0)
      || !(k.visual.count >= 1) || k.inputPrice == null
      || "seedPrice" in k)
    throw new Error(`itemKind ${k.id} missing visual/icon/inputPrice`);
if (scene.systems.growGrid.cells.length !== 600
    || scene.systems.growGrid.parcels.length !== 6
    || Object.keys(scene.systems.growGrid.stations).length !== 3
    || scene.farming)
  throw new Error("growGrid schema counts wrong / legacy farming present");
if (objects.filter((o) => o.type === "house").length !== 6)
  throw new Error("one small house per land");
if (objects.some((o) => o.type === "barn")) throw new Error("no barns");
for (let slot = 0; slot < 6; slot++) {
  for (const part of ["fence-n", "fence-s", "fence-outer", "fence-gate-a",
      "fence-gate-b", "house"])
    if (!objects.some((o) => o.id === `land${slot}-${part}` && o.solid))
      throw new Error(`land ${slot} missing solid ${part}`);
  if (objects.filter((o) => o.id.startsWith(`land${slot}-vine-`)).length < 20)
    throw new Error(`land ${slot} fence needs vines`);
  for (let g = 0; g < 10; g++) {
    const gp = plots.filter((p) => p.land === slot && p.group === g);
    if (gp.length !== 10) throw new Error(`land ${slot} group ${g} must be 10 (one side)`);
    if (gp.some((p) => p.groupPrice !== GROUP_PRICES[g] || p.price !== GROUP_PRICES[g]))
      throw new Error(`land ${slot} group ${g} price wrong`);
    // One side only: every plot in a group is on the same side of
    // the small road (south for even groups, north for odd).
    const cz = lands[slot].cz;
    if (gp.some((p) => (g % 2 === 0) !== (p.z > cz)))
      throw new Error(`land ${slot} group ${g} must be one side of the road`);
    // Two adjacent lines, 5 plots each.
    const lineXs = [...new Set(gp.map((p) => Math.abs(p.x)))];
    if (lineXs.length !== 2 || lineXs.some((lx) =>
      gp.filter((p) => Math.abs(p.x) === lx).length !== 5))
      throw new Error(`land ${slot} group ${g} must be 5+5 on two lines`);
    const open = gp.filter((p) => !p.locked).length;
    if (open !== (g === 0 ? 10 : 0))
      throw new Error(`land ${slot} group ${g} starter-open count ${open}`);
  }
}
for (const land of lands) {
  const lp = plots.filter((p) => p.land === land.slot);
  if (lp.filter((p) => p.z < land.cz).length !== 50
      || lp.filter((p) => p.z > land.cz).length !== 50)
    throw new Error(`land ${land.slot} plots must split 50/50 both sides of path`);
  // 10 lines, each one x column with 5 plots each side of the road;
  // unlock groups pair adjacent lines on one side (see above).
  const lineXs = [...new Set(lp.map((p) => Math.abs(p.x)))].sort((a, b) => a - b);
  if (lineXs.length !== 10) throw new Error(`land ${land.slot} must have 10 lines`);
  lineXs.forEach((lx, line) => {
    const col = lp.filter((p) => Math.abs(p.x) === lx);
    const pair = Math.floor(line / 2) * 2;
    if (col.length !== 10
        || col.some((p) => p.group !== pair + (p.z > land.cz ? 0 : 1))
        || col.filter((p) => p.z < land.cz).length !== 5
        || col.filter((p) => p.z > land.cz).length !== 5)
      throw new Error(`land ${land.slot} line ${line} group must be one-side pair ${pair}/${pair + 1}`);
    if (Math.abs(lx - (6.9 + line * 2.2)) > 0.01)
      throw new Error(`land ${land.slot} line ${line} x=${lx} out of order/spacing`);
  });
  // House sideways at the far end of the small road, door facing it:
  // centred on the road axis, door direction back toward the gate.
  const house = objects.find((o) => o.id === `land${land.slot}-house`);
  const doorDirX = Math.sin(house.rotY * Math.PI / 180);
  if (house.z !== land.cz || Math.sign(house.x) !== land.side
      || Math.abs(house.x) - 2.2 <= 27.5 || Math.abs(house.x) + 2.2 >= 35.4
      || Math.sign(doorDirX) !== -land.side)
    throw new Error(`land ${land.slot} house must sit past last line, door facing small road`);
  if (lp.some((p) => Math.abs(p.z - land.cz) < 1.4))
    throw new Error(`land ${land.slot} plot sits on the middle path`);
  // Walk the whole small road gate -> house door: no solid blocks it.
  for (let d = 4.6; d <= 28.8; d += 0.7) {
    const hit = solidAt(land.side * d, land.cz);
    if (hit.length) throw new Error(`land ${land.slot} path blocked at x=${land.side * d} by ${hit[0].id}`);
  }
}
for (const meta of Object.values(STATION_META)) {
  const o = objects.find((x) => x.id === meta.objectId);
  if (!o || o.type !== "station" || o.role !== meta.role
      || o.sign !== meta.sign || o.paint !== meta.paint
      || o.accent !== meta.accent || o.goods !== meta.goods
      || !o.solid || o.sy < 5 || o.sx !== o.sz)
    throw new Error(`${meta.objectId} must be a tall, square, solid station`);
}
if (objects.some((o) => o.type === "plot" || o.type === "shop"
    || o.type === "market" || o.type === "barn"))
  throw new Error("legacy object types plot/shop/market/barn present");
for (const o of objects) {
  if (o.id.includes("-vine-")) continue; // vines grow ON the fence
  if (Math.abs(o.y - o.sy / 2) > 0.31)
    throw new Error(`${o.id} floats: base y=${o.y - o.sy / 2}`);
  if (o.animation && o.animation.kind !== "none")
    throw new Error(`${o.id} has floating animation`);
}
// AABB overlap (rotY-aware footprint): zero unintended overlaps.
const foot = (o) => {
  const r = Math.abs(((o.rotY || 0) % 180 + 180) % 180);
  return r === 90 ? [o.sz, o.sx] : [o.sx, o.sz];
};
const ALLOWED_OVERLAP = new Set(["shop|shopkeeper", "market|marketkeeper",
  "decorstore|decorstorekeeper"]);
const allowedPair = (a, b) => ALLOWED_OVERLAP.has([a, b].sort().join("|"))
  || (a.includes("-fence") && b.includes("-fence"))
  || (a.includes("-fence") && b.includes("-gatepost"))
  || (b.includes("-fence") && a.includes("-gatepost"));
const overlaps = [];
for (let i = 0; i < objects.length; i++) for (let j = i + 1; j < objects.length; j++) {
  const a = objects[i], b = objects[j], [aw, ad] = foot(a), [bw, bd] = foot(b);
  const ox = Math.min(a.x + aw / 2, b.x + bw / 2) - Math.max(a.x - aw / 2, b.x - bw / 2);
  const oy = Math.min(a.y + a.sy / 2, b.y + b.sy / 2) - Math.max(a.y - a.sy / 2, b.y - b.sy / 2);
  const oz = Math.min(a.z + ad / 2, b.z + bd / 2) - Math.max(a.z - ad / 2, b.z - bd / 2);
  if (ox > 0.02 && oy > 0.02 && oz > 0.02) {
    const key = [a.id, b.id].sort().join("|");
    if (!allowedPair(a.id, b.id)) overlaps.push(key);
  }
}
if (overlaps.length) throw new Error("unintended overlaps: " + overlaps.join(", "));
for (let i = 1; i < platforms.length; i++) for (let j = i + 1; j < platforms.length; j++) {
  const a = platforms[i], b = platforms[j];
  if (a.d === 2.6 || b.d === 2.6) continue; // middle path layers over land tint
  if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01
      && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.01)
    throw new Error(`platforms ${i}/${j} overlap`);
}

// Z-fight audit: overlapping platform footprints must have tops
// >=0.05 apart; plot tops must clear every platform top by >=0.05.
for (let i = 0; i < platforms.length; i++) for (let j = i + 1; j < platforms.length; j++) {
  const a = platforms[i], b = platforms[j];
  const ox = Math.min(a.x + a.w/2, b.x + b.w/2) - Math.max(a.x - a.w/2, b.x - b.w/2);
  const oz = Math.min(a.z + a.d/2, b.z + b.d/2) - Math.max(a.z - a.d/2, b.z - b.d/2);
  if (ox > 0.01 && oz > 0.01 && Math.abs((a.y + a.h) - (b.y + b.h)) < 0.05)
    throw new Error(`platforms ${i}/${j} coplanar tops z-fight`);
}
for (const p of plots) for (const pl of platforms) {
  if (Math.abs(p.x - pl.x) < pl.w/2 && Math.abs(p.z - pl.z) < pl.d/2
      && Math.abs(0.3 - (pl.y + pl.h)) < 0.05)
    throw new Error(`plot ${p.id} top coplanar with platform`);
}
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Gameverse", "games", "farmverse", "scene.json");
writeFileSync(out, JSON.stringify(scene, null, 1) + "\n");
console.log(JSON.stringify({
  game: "FarmVerse", version: "2.9.3", multiplayer: true,
  parcels: 6, cellsPerParcel: 100, cells: plots.length,
  itemKinds: ITEM_KINDS.length,
  objects: objects.length, platforms: platforms.length, flowers,
  spawn: SPAWN, shop: SHOP_POINT, market: MARKET_POINT,
  bounds: scene.bounds, unintendedOverlaps: overlaps.length,
  sceneJsonBytesCompact: Buffer.byteLength(JSON.stringify(scene)),
}, null, 2));
