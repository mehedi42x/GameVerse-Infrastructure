import fs from "node:fs";
const s = fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const need = [
  "growState.placeableInv[def.id]", 'kind:"placeable"', "✿ Place",
  "growPlaceableFrontPoint", "growPlaceablePlacement", "Math.sin(yaw) * 2.4",
  "_srvPlaceables.owned", "spot.valid", "closePopups(); closeBagGrid();",
];
for (const n of need) if (!s.includes(n)) throw new Error("missing: " + n);
// deduct only after valid front placement
const start = s.slice(s.indexOf("function growPlaceableStartPlace"), s.indexOf("function growPlaceableDestroy"));
if (start.includes("placeableInv[kind]--")) throw new Error("deducts before place");
const place = s.slice(s.indexOf("function growPlaceablePlaceHere"), s.indexOf("function growPlaceableRemove"));
if (place.indexOf("!spot.valid") > place.indexOf("placeableInv[kind]--"))
  throw new Error("deducts before validation");
for (const gone of ["blueprintDot","growPlaceableGhost","growPlaceBar"])
  if (s.includes(gone)) throw new Error("selection system remains: "+gone);
console.log("check-placeable-inventory: OK");
