// The small things that make it feel alive: a page turning between the tabs, paper bits when everything is done,
// and the line at the bottom that says what happened and can take it back.
import { $, phone } from "./util.js";
import { book } from "./book.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---------------------------------------------------------------- a line with an undo
let undoing = null, timer = 0;
export function toast(text, undo = null, ms = undo ? 7000 : 3500) {
  const t = $("toast");
  clearTimeout(timer);
  undoing = undo;
  t.replaceChildren(make("span", "", text));
  if (undo) { const b = make("button", "", "undo"); b.type = "button"; b.title = "ctrl+Z"; b.onclick = takeBack; t.append(b); }
  t.hidden = false;
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
  timer = setTimeout(hush, ms);
}
function hush() { $("toast").hidden = true; undoing = null; }
export function takeBack() {
  const fn = undoing;
  if (!fn) return false;
  hush(); fn();
  return true;
}

// ---------------------------------------------------------------- the page that turns between two tabs
// A still copy of what is on a page, so the real one can already be used while the copy turns away.
export function copyPage(from, side) {
  const p = make("div", `page s ${side ? "right" : "left"}`), a = from.querySelectorAll("input, textarea, [data-scroll]");
  p.append(...[...from.childNodes].map((n) => n.cloneNode(true)));
  const b = p.querySelectorAll("input, textarea, [data-scroll]");
  p.later = () => a.forEach((e, i) => { if ("value" in e && b[i]) b[i].value = e.value; if (b[i]) b[i].scrollTop = e.scrollTop; });
  for (const e of p.querySelectorAll("[data-keep], [data-id], [id]")) { e.removeAttribute("data-keep"); e.removeAttribute("data-id"); e.removeAttribute("id"); }
  return p;
}
let ending = null;
export const canTurn = () => !calm() && !phone() && !document.hidden && book.state === "open";
export function turnLeaf(before, after, dir) {       // before, after: [left, right] copies. dir 1: toward the later tabs
  ending?.();
  const root = $("sturn"), O = book.meta.open, boxes = [O.leftPage, O.rightPage], pc = (v) => (v * 100).toFixed(3) + "%";
  const face = (page, side, cls) => {                 // a piece of the drawn paper with the copy on it
    const f = make("div", `paper ${side ? "right" : "left"} ${cls}`), b = boxes[side];
    f.style.backgroundSize = `${pc(1 / b.w)} ${pc(1 / b.h)}`;
    f.style.backgroundPosition = `${pc(b.x / (1 - b.w))} ${pc(b.y / (1 - b.h))}`;
    f.append(page);
    return f;
  };
  const put = (el, side) => { const b = boxes[side]; Object.assign(el.style, { left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h) }); return el; };
  const lifted = dir > 0 ? 1 : 0, under = 1 - lifted;
  const still = put(face(before[under], under, "still"), under), leaf = put(make("div", "sleaf"), lifted);
  const front = face(before[lifted], lifted, "side"), back = face(after[under], under, "side back");
  leaf.style.transformOrigin = lifted ? "0 50%" : "100% 50%";
  leaf.append(front, back);
  root.replaceChildren(still, leaf);
  root.hidden = false;
  for (const p of [...before, ...after]) p.later?.();
  const time = { duration: 560, easing: "cubic-bezier(.42,.02,.3,1)", fill: "forwards" }, to = lifted ? -180 : 180;
  const run = leaf.animate([{ transform: "translateZ(1px) rotateY(0deg)" }, { transform: `translateZ(1px) rotateY(${to}deg)` }], time);
  for (const f of [front, back]) f.animate([{ filter: "brightness(1)" }, { filter: "brightness(.72)", offset: 0.5 }, { filter: "brightness(1)" }], time);
  const end = () => { if (ending !== end) return; ending = null; run.cancel(); root.hidden = true; root.replaceChildren(); };
  ending = end;
  run.finished.then(end, () => {});
  setTimeout(end, 900);                               // a window hidden halfway through never finishes it
}
export const stopLeaf = () => ending?.();

// ---------------------------------------------------------------- paper bits, once, when the last habit of the day is ticked
const BITS = ["#e6d9b8", "#d9bd85", "#9cc4b7", "#d99e8e", "#9c2f28", "#f7f0dd"];
export function confetti(x, y) {
  if (calm()) return;
  const fx = $("fx");
  for (let i = 0; i < 46; i++) {
    const b = make("i", "bit"), a = -Math.PI / 2 + (Math.random() - 0.5) * 2.5, v = 130 + Math.random() * 260, w = 6 + Math.random() * 8;
    Object.assign(b.style, { left: x + "px", top: y + "px", width: w + "px", height: w * (0.45 + Math.random() * 0.6) + "px", background: BITS[i % BITS.length] });
    fx.append(b);
    const dx = Math.cos(a) * v, dy = Math.sin(a) * v, spin = (Math.random() - 0.5) * 900, tilt = Math.random() * 720;
    b.animate([
      { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1, easing: "cubic-bezier(.12,.7,.35,1)" },
      { transform: `translate(${dx}px, ${dy}px) rotate(${spin / 2}deg) rotateX(${tilt / 2}deg)`, opacity: 1, offset: 0.36, easing: "cubic-bezier(.45,.05,.8,.6)" },
      { transform: `translate(${dx * 1.35}px, ${dy + 330 + Math.random() * 160}px) rotate(${spin}deg) rotateX(${tilt}deg)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 700 }).onfinish = () => b.remove();
  }
}
