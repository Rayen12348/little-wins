// The book as an object: rendered frames while it lifts off the desk, then a flat CSS book whose cover swings.
// One pose function, t 0 (shut on the desk) to 1 (open, filling the stage).
// In the room it is bound in old leather (book.old): the book from the shelf brings itself up to the eye, so there is no lifting to draw, only the cover swinging.
import { $, clamp, lerp, easeInOutCubic, sineInOut, tween, prefs, phone } from "./util.js";

const REST = 250;                       // px: the shut book's image box, until the window says how big it is
const FRAMES = 20;

export const book = {
  meta: null, color: null, frames: [], alpha: null,
  rest: { x: 0, y: 0 },                  // top-left of the shut book's box
  size: REST,                            // its box right now
  pan: 1,                                // on a phone, which page is in view: 0 the left one, 1 the right one
  t: 0, state: "shut",                   // shut | moving | open
  title: null, cover: "cover",           // in the room there are four of them: what this one is called, and where its colour is kept
  old: false, art: null,                 // the old binding, and which picture of a book is laid out now
  hoverStart: 0,                         // 1 when the motion began from the hovered pose
};

const el = { book: $("book"), lift: $("lift"), flat: $("flat"), leaf: $("leaf"), dim: $("dim"),
             tailShut: $("tailShut"), tailOpen: $("tailOpen"), desk: $("desk"),
             stamp: $("stamp"), stampFlat: $("stampFlat"), dark: [...document.querySelectorAll("#leaf .lDark")] };
// Styles are only touched when they change: writing the same value again still makes the browser look at every page.
const was = new WeakMap();
function put(e, k, v) { let m = was.get(e); if (!m) was.set(e, (m = {})); if (m[k] === v) return; m[k] = v; if (k.startsWith("--")) e.style.setProperty(k, v); else e.style[k] = v; }

// The notebook's name on the cover. The renders are blank there; the name is drawn into the quad each frame
// reports, so it tilts with the book. A CSS matrix3d that carries a w x h box onto four points (TL, TR, BR, BL).
const SW = 500, SH = 90;
function quad(p) {
  const s = [[0, 0], [SW, 0], [SW, SH], [0, SH]], M = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = s[i], [X, Y] = p[i];
    M.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c++) {                                 // Gaussian elimination
    let r = c;
    for (let i = c + 1; i < 8; i++) if (Math.abs(M[i][c]) > Math.abs(M[r][c])) r = i;
    [M[c], M[r]] = [M[r], M[c]];
    for (let i = 0; i < 8; i++) if (i !== c) { const k = M[i][c] / M[c][c]; for (let j = c; j < 9; j++) M[i][j] -= k * M[c][j]; }
  }
  const h = M.map((row, i) => row[8] / row[i]);
  return `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,1)`;
}
export function stamp() {
  const name = book.title || prefs.get("name", "") || "little wins";
  const px = book.old ? OLD.px : 62;
  for (const e of [el.stamp, el.stampFlat]) {
    e.textContent = name;
    e.style.fontSize = px + "px";
    const w = e.scrollWidth;
    if (w > SW) e.style.fontSize = Math.floor((px * SW) / w) + "px";
  }
}
// Where the name is stamped on the old cover, in the picture's own measure. shelf.js gilds the same name in the same place.
export const OLD = { px: 84, stamp: [[0.38848, 0.2865], [0.63264, 0.2865], [0.63264, 0.3524], [0.38848, 0.3524]] };
let shown = -1;

// decode() can hang while the window is hidden (it is during install), so never wait on it alone.
async function image(src) {
  const im = new Image();
  im.draggable = false;
  await new Promise((ok, bad) => { im.onload = ok; im.onerror = () => bad(new Error("missing " + src)); im.src = src; });
  await Promise.race([im.decode().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  return im;
}

export const dressed = (color) => book.art === (book.old ? "old/" : "out/") + color;
let asked = 0;
export async function loadArt(color) {
  const old = book.old, art = (old ? "old/" : "out/") + color, base = `art/${art}`, turn = ++asked;
  const jobs = [fetch(`art/out/${color}.json`).then((r) => r.json()), image(`${base}-open.webp`), image(`${base}-cover.webp`)];
  jobs.push(image(`${base}-open-plain.webp`));
  if (!old) for (let i = 0; i < FRAMES; i++) jobs.push(image(`${base}-lift-${String(i).padStart(2, "0")}.webp`));
  const [meta, , , , ...frames] = await Promise.all(jobs);      // everything decoded before anything is swapped
  if (turn !== asked) return;                                   // another one was asked for meanwhile
  if (old) meta.cover.stamp = OLD.stamp;
  book.meta = meta; book.color = color; book.frames = frames; book.art = art;
  el.lift.replaceChildren(...frames, el.stamp);
  el.desk.classList.toggle("old", old);
  el.stamp.className = el.stampFlat.className = "stamp " + (old ? "gilt" : color);
  stamp();
  shown = -1;
  const abs = (f) => `url("${new URL(f, document.baseURI).href}")`;
  el.desk.style.setProperty("--open", abs(`${base}-open.webp`));
  el.desk.style.setProperty("--cover", abs(`${base}-cover.webp`));
  el.desk.style.setProperty("--plain", abs(`${base}-open-plain.webp`));
  const O = meta.open, C = meta.cover, pc = (v) => (v * 100).toFixed(3) + "%";
  el.desk.style.setProperty("--gx", pc(O.leftPage.x + O.leftPage.w));
  el.desk.style.setProperty("--gx-r", pc(1 - (O.leftPage.x + O.leftPage.w)));
  el.desk.style.setProperty("--bb", pc(O.book.y + O.book.h));
  el.desk.style.setProperty("--bb-r", pc(1 - (O.book.y + O.book.h)));
  el.desk.style.setProperty("--pb", pc(O.leftPage.y + O.leftPage.h));          // where the pages end, just inside the cover
  el.desk.style.setProperty("--pb-r", pc(1 - (O.leftPage.y + O.leftPage.h)));
  el.desk.style.setProperty("--cb", pc(C.closed.y + C.closed.h));
  el.desk.style.setProperty("--cb-r", pc(1 - (C.closed.y + C.closed.h)));
  const bx = (e, b) => Object.assign(e.style, { left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h) });
  bx(el.dark[0], C.closed); bx(el.dark[1], { ...O.book, w: O.book.w / 2 });
  book.alpha = null;
  if (old) return draw();
  const c = document.createElement("canvas");
  c.width = c.height = 125;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(frames[0], 0, 0, 125, 125);
  book.alpha = g.getImageData(0, 0, 125, 125).data;
  draw();
}

// Everything that depends on the stage size.
export function geometry() {
  const w = innerWidth, h = innerHeight, O = book.meta.open, C = book.meta.cover;
  const mid = (b) => b.x + b.w / 2;
  let H = Math.min(h * 1.05, (w * 0.94) / 0.74 / 1.5), W = 1.5 * H, oL = (w - W) / 2;
  if (phone()) {                                               // one page fills the width; the book slides under the window
    W = Math.min((w * 0.93) / O.rightPage.w, (1.5 * h) / 0.84); H = W / 1.5;
    oL = w / 2 - lerp(mid(O.leftPage), mid(O.rightPage), book.pan) * W;
  }
  const oT = (h - H) / 2;
  const gx = O.leftPage.x + O.leftPage.w;
  const dx = (gx - 0.007 - C.closed.x) * W;                    // shut-cover image, its spine on the gutter (over the ribbon)
  const slide0 = w / 2 - (oL + dx + mid(C.closed) * W);        // ...then slid so the shut book is centred
  const px = (b) => ({ x: oL + b.x * W, y: oT + b.y * H, w: b.w * W, h: b.h * H });
  return { W, H, oL, oT, dx, slide0, book: px(O.book), left: px(O.leftPage), right: px(O.rightPage) };
}

// How large the shut book lies there, and how far from the middle of the window: where the one from the shelf has to arrive.
export function shutAt() { const g = geometry(), c = book.meta.cover.closed; return { px: c.h * g.H, w: c.w * g.W, dx: 0, dy: g.oT + (c.y + c.h / 2) * g.H - innerHeight / 2 }; }

export function pose(t) {
  const g = geometry(), L = book.meta.lift, C = book.meta.cover;
  if (book.old) return { g, p: 1, f: sineInOut(clamp(t)), i: -1, k: 0, arc: 0, size: 0, left: 0, top: 0, flat: 1 };
  const p = t >= 1 ? 1 : easeInOutCubic(clamp(t / 0.52));
  const f = t >= 1 ? 1 : sineInOut(clamp((t - 0.42) / 0.58));
  const i = Math.round(Math.min(1, p / 0.9) * (FRAMES - 1));
  const k = book.hoverStart * (1 - clamp(p / 0.3));             // leave the hovered pose smoothly
  const s0 = L[0].unit * book.size * (1 + 0.035 * k);
  const s1 = L[FRAMES - 1].unit * g.W;                          // same camera and field of view as the flat cover
  const c0 = { x: book.rest.x + L[0].cx * book.size, y: book.rest.y + L[0].cy * book.size - 4 * k };
  const c1 = { x: g.oL + g.dx + C.cx * g.W + g.slide0, y: g.oT + C.cy * g.H };
  const arc = Math.sin(Math.PI * p) * 0.04 * g.H;
  const S = s0 * Math.pow(s1 / s0, p);
  const size = S / L[i].unit;
  const cx = lerp(c0.x, c1.x, p) - g.slide0 * f, cy = lerp(c0.y, c1.y, p) - arc;
  return { g, p, f, i, k, arc, size, left: cx - L[i].cx * size, top: cy - L[i].cy * size,
           flat: p >= 1 ? 1 : clamp((p - 0.9) / 0.1) };       // exactly 1 at the end, or a second book lingers
}

const px = (v) => v.toFixed(2) + "px";
export function draw() {
  if (!book.meta) return;
  const q = pose(book.t), g = q.g;
  if (q.i !== shown && q.i >= 0) {
    if (shown >= 0) book.frames[shown].style.visibility = "hidden";
    book.frames[q.i].style.visibility = "visible";
    shown = q.i;
  }
  put(el.book, "display", q.flat >= 1 ? "none" : "");           // the flat book lies exactly over frame 19 by then
  if (q.i >= 0) {
    put(el.book, "left", q.left + "px"); put(el.book, "top", q.top + "px"); put(el.book, "width", q.size + "px"); put(el.book, "height", q.size + "px");
    put(el.lift, "rotate", q.k ? `${-q.k}deg` : "");
    const L = book.meta.lift[q.i].stamp; if (L) put(el.stamp, "transform", quad(L.map(([x, y]) => [x * q.size, y * q.size])));
  }
  const C = book.meta.cover.stamp;
  if (C) put(el.stampFlat, "transform", quad(C.map(([x, y]) => [x * g.W, y * g.H])));
  const f = el.flat;
  put(f, "left", g.oL + "px"); put(f, "top", g.oT + "px"); put(f, "width", g.W + "px"); put(f, "height", g.H + "px");
  put(f, "transform", `translate(${px(g.slide0 * (1 - q.f))}, ${px(-q.arc)})`);
  put(f, "opacity", String(q.flat)); put(f, "visibility", q.flat > 0 ? "visible" : "hidden");
  put(f, "--dx", g.dx + "px");
  put(f, "--u", g.W / 100 + "px");                              // everything on the pages is sized in these
  put(el.leaf, "transform", `rotateY(${(-180 * q.f).toFixed(3)}deg)`);
  for (const d of el.dark) put(d, "opacity", (Math.sin(Math.PI * q.f) * 0.3).toFixed(3));
  put(el.tailShut, "opacity", String(1 - clamp(q.f / 0.22)));
  put(el.tailOpen, "opacity", String(clamp((q.f - 0.5) / 0.4)));
  put(el.dim, "opacity", String(0.5 * q.p));
  document.body.classList.toggle("is-open", book.state === "open");
  document.body.classList.toggle("is-shut", book.state === "shut");
}

// The old book's cover swings by itself, handed to the browser in one piece: nothing the page is busy with can make it stutter.
async function swing(to, ms) {
  const g = geometry(), a = to ? 0 : 1, steps = Array.from({ length: 13 }, (_, i) => sineInOut(i / 12)).map((f) => (to ? f : 1 - f)), time = { duration: ms, fill: "both", easing: "linear" };
  const frames = (fn) => steps.map(fn), turns = [
    el.leaf.animate([{ transform: `rotateY(${-180 * a}deg)` }, { transform: `rotateY(${-180 * to}deg)` }], { ...time, easing: "cubic-bezier(.45,.04,.3,1)" }),
    el.flat.animate([{ transform: `translate(${px(g.slide0 * (1 - a))}, 0px)` }, { transform: `translate(${px(g.slide0 * (1 - to))}, 0px)` }], { ...time, easing: "cubic-bezier(.45,.04,.3,1)" }),
    ...el.dark.map((d) => d.animate(frames((f) => ({ opacity: Math.sin(Math.PI * f) * 0.42 })), time)),
    el.tailShut.animate(frames((f) => ({ opacity: 1 - clamp(f / 0.22) })), time), el.tailOpen.animate(frames((f) => ({ opacity: clamp((f - 0.5) / 0.4) })), time)];
  await Promise.race([Promise.all(turns.map((t) => t.finished)).catch(() => {}), new Promise((r) => setTimeout(r, ms + 500))]);      // a window hidden halfway never finishes it
  book.t = to; draw(); for (const t of turns) t.cancel();
}

async function run(to, ms) {
  const from = book.t;
  book.state = "moving";
  el.book.classList.add("busy");
  if (book.old) return swing(to, matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms);
  await tween(ms, (k) => { book.t = lerp(from, to, k); draw(); });
  book.t = to;
}

export async function open({ hovered = false, ms = 1000 } = {}) {
  if (book.state !== "shut") return false;
  book.hoverStart = hovered ? 1 : 0;
  await run(1, ms);
  book.state = "open"; book.hoverStart = 0;
  draw();
  return true;
}

export async function close({ ms = 850 } = {}) {
  if (book.state !== "open") return false;
  book.hoverStart = 0;                                          // always land on the resting rect
  await run(0, ms);
  book.state = "shut";
  el.book.classList.remove("busy");
  draw();
  return true;
}

// Is this page point on the shut book itself (not its shadow)?
export function onBook(x, y) {
  if (!book.alpha) return false;
  const r = { left: parseFloat(el.book.style.left), top: parseFloat(el.book.style.top), size: parseFloat(el.book.style.width) };
  const u = Math.floor(((x - r.left) / r.size) * 125), v = Math.floor(((y - r.top) / r.size) * 125);
  return u >= 0 && v >= 0 && u < 125 && v < 125 && book.alpha[(v * 125 + u) * 4 + 3] > 150;
}

export function flash(cls) {
  el.book.classList.remove("shake", "bump", "squash");
  void el.book.offsetWidth;
  el.book.classList.add(cls);
  setTimeout(() => el.book.classList.remove(cls), 600);
}
