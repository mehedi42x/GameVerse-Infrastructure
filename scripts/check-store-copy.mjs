import fs from 'node:fs'; import assert from 'node:assert';
const html=fs.readFileSync('apps/android/www/index.html','utf8');
const scene=JSON.parse(fs.readFileSync('games/farmverse/scene.json','utf8'));
const by=id=>scene.objects.find(o=>o.id===id);
for(const id of ['shop','market','decorstore']){
 const o=by(id); assert(o,id);
 assert.deepEqual([o.sx,o.sy,o.sz,o.y,o.z,o.rotY],[6.4,5.2,6.4,2.6,-54.2,0],id+' dims');
 const k=by(id==='shop'?'shopkeeper':id==='market'?'marketkeeper':'decorstorekeeper');
 assert.deepEqual([k.sx,k.sy,k.sz,k.y,k.z-o.z],[0.9,1.8,0.9,0.9,1],id+' keeper');
 assert.equal(o.solid,true,id+' solid collision AABB');
}
assert.equal(by('shop').logic.message,'STORE');
assert.equal(by('market').logic.message,'SELL STORE');
assert.equal(by('decorstore').logic.message,'DECOR STORE');
for(const needle of ['case "station": {','storeSignTexture(so._storeLabel, so._storeColor)','o._storeLabel=o.sign','2026-12-17 generic-runtime']) assert(html.includes(needle),needle);
assert.equal(by('shop').sign,'STORE');assert.equal(by('market').sign,'SELL STORE');assert.equal(by('decorstore').sign,'DECOR STORE');
// Two-room root cause evidence: growGrid shop/market points are FRONT
// interact points z=-49.7, building centres z=-54.2 (4.5m apart).
// Old fallback hasObjNear required centre distance <3m, missed the
// real solid building, and drawGrow drew a second non-solid room at
// the front point -- the wall the player walked through. Decor had
// no fallback spec, so it stayed single-room.
assert.equal(Math.abs(scene.systems.growGrid.stations.primary.z-by('shop').z),4.5);
assert.equal(Math.abs(scene.systems.growGrid.stations.sell.z-by('market').z),4.5);
assert(html.includes('if (objs[i].type === type && !objs[i]._collected) return true;'),
 'any scene store object suppresses fallback duplicate');
assert(!html.includes('Math.hypot(objs[i].x - pt.x, objs[i].z - pt.z) < 3'),
 'old duplicate-room fallback check gone');
// Exactly one building per store (shop type = STORE + DECOR STORE).
assert.equal(scene.objects.filter(o=>o.type==='station').length,3);
assert.equal(scene.objects.filter(o=>o.id==='decorstore').length,1);
// Single-room geometry: one back wall, two side walls, open front.
const room=html.slice(html.indexOf('function drawStoreRoom'),html.indexOf('function drawObject'));
assert.equal((room.match(/3\.25, 0\.3, warm/g)||[]).length,1,'one back wall');
assert(room.includes('oBox(sd*(sx/2 - 0.15), floorY + 1.625, 0, 0.3, 3.25, sz, cream)'),'side walls');
// Slight design difference only: goods palette per kind, same room.
for(const id of ['shop','market','decorstore']) assert(by(id).goods.length>=5,'goods '+id);
console.log('store single-room OK: duplicate fallback root cause fixed, paint+goods differ');
