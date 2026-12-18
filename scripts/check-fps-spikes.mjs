// FPS spike regression check: periodic main-thread/GPU stall sources
// that caused 40-50 -> 12-13 FPS drops on Samsung M12 must stay fixed.
import fs from "node:fs"; import assert from "node:assert";
const html = fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
assert(/GV_BUILD = "2026-12-1[67] [a-z0-9-]+"/.test(html), "build stamp");
assert(!html.includes("new Float32Array(1 << 19), n:0"), "grow chunk 2MB alloc pooled");
assert(html.includes("_growJobData"), "grow job buffer pooled");
assert(html.includes("job.idx + 4") && html.includes(">= 4) break"), "chunk slice 4 cells/4ms");
assert(!/var qa = \[data/.test(html), "girl clip pose alloc-free");
assert(html.includes("rigQueueItem(rig)"), "rig queue pooled");
assert(!html.includes("var bones = new Float32Array(71 * 16)"), "bones pooled");
assert(html.includes("bufferSubData(gl.ARRAY_BUFFER,0,cp)"), "cpu skin bufferSubData");
assert(!html.includes("bufferData(gl.ARRAY_BUFFER,cp,"), "cpu skin no realloc");
assert(html.includes("texSubImage2D"), "bone texture subimage");
assert(html.includes("flushLocalSaves") && html.includes("setTimeout(flushLocalSaves, 150)"), "save persist coalesced");
assert(html.includes("_nowMs - _growSigAt >= 500"), "grow sig 500ms");
assert(!html.includes("gvHashStr(h, ps.state)"), "grow sig numeric codes");
assert(html.includes("setTimeout(function(){ setInterval(pollGiftDrops, 3000); }, 1700)"), "gift poll staggered");
console.log("fps spikes: all periodic stall fixes present");
