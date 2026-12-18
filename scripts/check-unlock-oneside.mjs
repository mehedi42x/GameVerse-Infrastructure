import fs from "fs";
const html=fs.readFileSync("../Gameverse/apps/android/www/index.html","utf8");
function extract(name){const i=html.indexOf("function "+name+"(");let d=0,j=html.indexOf("{",i);for(let k=j;k<html.length;k++){if(html[k]==="{")d++;if(html[k]==="}"){d--;if(!d)return html.slice(i,k+1);}}throw name;}
const src=["gvNum","gvLegacyVal","gvLabel","growCount","growPoint","growNormConfig","growEmptyCell","growLevel","growEffectiveLevel","growSyncLevel","growNormState","growCellGroups","growNextCellGroup","growBuyCell","growCellUnlocked"].map(n=>{try{return extract(n)}catch(e){return ""}}).join("\n");
eval(src+";globalThis.__={growNormConfig,growNormState,growCellGroups,growNextCellGroup,growBuyCell,growCellUnlocked};");
const {growNormConfig,growNormState,growCellGroups,growNextCellGroup,growBuyCell}=globalThis.__;
const live=JSON.parse(fs.readFileSync("../Gameverse/games/farmverse/scene.json","utf8"));
live.systems.growGrid.cells.forEach(p=>{delete p.group;delete p.groupPrice;}); // simulate live v2.9.1 stripped package
const cfg=growNormConfig(live.systems.growGrid,[]);
console.log("derived groups parcel0:",growCellGroups(cfg,null,0).map(g=>g.group+":"+g.count+"/"+g.unlockedCount+"@"+g.price).join(" "));
// old save both sides, unlockV28 already true (owner state)
let raw={starterGranted:true,coins:5404,unlockV28:true,unlockedCells:["plot-1","plot-2","plot-3","plot-4","plot-5","plot-6","plot-7","plot-8","plot-9","plot-10"],cells:{}};
let st=growNormState(raw,cfg);
console.log("after migration unlocked:",st.unlockedCells.join(","));
// own-parcel ids local
cfg.cells.forEach(p=>{if(p.parcel===0)p.id=p.localId;});
console.log("groups after:",growCellGroups(cfg,st,0).slice(0,3).map(g=>g.group+":"+g.unlockedCount+"/"+g.count+" locked"+g.lockedCount).join(" "));
let next=growNextCellGroup(cfg,st,0); console.log("next group",next.group,next.lockedCount,next.price);
let buy=growBuyCell(st,cfg,"plot-1"); console.log("buy cell-1",buy,"unlocked now",st.unlockedCells.filter(id=>/^plot-(1|2|3|4|5|11|12|13|14|15)$/.test(id)).join(","));
// growing north preserved
let raw2={starterGranted:true,coins:0,unlockV28:true,unlockedCells:["plot-1","plot-2","plot-6"],cells:{"plot-1":{state:"growing",kindId:"mango",startedAt:1}}};
console.log("growing preserved:",growNormState(raw2,cfg).unlockedCells.join(","));
// paid north preserved
let raw3={starterGranted:true,coins:0,unlockV28:true,unlockedCells:[1,2,3,4,5,11,12,13,14,15].map(n=>"plot-"+n),cells:{}};
console.log("paid north kept:",growNormState(raw3,cfg).unlockedCells.length);

console.log("check-start-id-fix OK");
