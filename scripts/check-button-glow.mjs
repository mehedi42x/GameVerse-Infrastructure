import fs from "node:fs";
const html = fs.readFileSync(new URL("../../Gameverse/apps/android/www/index.html", import.meta.url), "utf8");
const assert = (c, m) => { if (!c) throw new Error(m); };

/* CSS: game buttons glow only, never scale on press; joystick untouched. */
assert(html.includes("#gameScreen button:active,#gameScreen button.gvPressed{transform:none;"),
  "press = no scale, glow only");
assert(html.includes("0 0 24px rgba(56,189,248,.95)"), "glow shadow present");
assert(html.includes("#gameScreen button{transition:box-shadow .06s"),
  "no transform transition on game buttons");
assert(html.includes("#micBtn.joining{animation:none;"), "mic pulse is glow, not scale");
assert(html.includes("#joyBase{") && html.includes("transform:scale(.82)") &&
       html.includes("#joyBase.on{opacity:1;transform:scale(1)}"),
  "joystick animation unchanged");
assert(html.includes('GV_BUILD = "2026-12-17 generic-runtime"'), "build stamp");

/* Behaviour: run the real delegated handlers with a stub DOM. */
const start = html.indexOf('document.addEventListener("pointerdown", function(e){\n  if (e.button');
const end = html.indexOf("/* keyboard activation is a fresh press */");
assert(start > 0 && end > start, "instant-press block found");
const block = html.slice(start, html.indexOf("}, true);", end) + "}, true);".length);
const handlers = {};
const documentStub = { addEventListener: (ev, fn) => { (handlers[ev] ||= []).push(fn); } };
let gvBtnEditing = false;
new Function("document", "gvBtnEditing", block)(documentStub, gvBtnEditing);
const fire = (ev, e) => handlers[ev].forEach((fn) => fn(e));
function fakeBtn(id) {
  const classes = new Set();
  return { id, disabled: false, calls: 0,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c),
                 contains: (c) => classes.has(c) },
    closest: (sel) => (sel.includes("gvPressed") && !classes.has("gvPressed")) ? null : btn,
    onclick: function () { this.calls++; } };
}
let btn = fakeBtn("chatBtn");
let prevented = 0;
const ev = () => ({ button: 0, target: btn, preventDefault: () => prevented++,
                    stopPropagation: () => {} });
fire("pointerdown", ev());
assert(btn.calls === 1, "action fires on pointerdown, not release");
assert(btn.classList.contains("gvPressed"), "glow class on touch");
fire("pointerup", ev());
assert(!btn.classList.contains("gvPressed"), "glow off on release");
fire("click", ev());
assert(btn.calls === 1, "release click suppressed, no double fire");

btn = fakeBtn("btnJump"); /* own pointerdown handler already */
fire("pointerdown", ev());
assert(btn.calls === 0, "jump not double-handled by delegation");
assert(btn.classList.contains("gvPressed"), "jump still glows");

console.log("button-glow: glow-only press, instant pointerdown, no double fire, joystick untouched");
