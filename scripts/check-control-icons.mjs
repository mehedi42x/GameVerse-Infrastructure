import fs from "node:fs";
const html=fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html",import.meta.url),"utf8");
const assert=(c,m)=>{if(!c)throw new Error(m)};
for(const n of ["joystick","run","sit","jump","lie"]){
  const p=new URL(`../../Gameverse/apps/android/www/assets/controls/${n}.webp`,import.meta.url);
  assert(fs.existsSync(p)&&fs.statSync(p).size>5000,n+" asset");
  assert(html.includes(`assets/controls/${n}.webp`),n+" wired");
}
for(const id of ["joyBase","growInteractBtn","btnSprint","btnLie","btnJump","btnSit"])
  assert(html.includes(`id="${id}"`),id);
assert(!html.includes('viewBox="0 0 64 64"'),"old pictogram svg removed");
assert(html.includes("grid-template-columns:64px 64px")&&html.includes("width:96px;height:96px"),"sizes preserved");
assert(html.includes('GV_BUILD = "2026-12-17 generic-runtime"'),"stamp");
console.log("start-id-fix: reference artwork wired, sizes preserved");

assert(!html.includes("action-fist"),"fist removed");assert(html.includes("mix-blend-mode:screen"),"glass transparent");
