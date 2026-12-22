// The other parts of the notebook, behind index tabs on its edge: today, notes, habits. The wins are the book itself (pages.js).
// A section lies over the open spread as two pages of its own; the wins stay underneath, exactly where they were.
import { $, prefs, ui, phone } from "./util.js";
import { book, geometry } from "./book.js";
import { today, streak } from "./days.js";
import { toast, copyPage, turnLeaf, stopLeaf, canTurn, confetti } from "./flair.js";
import { pages } from "./pages.js";
import { initToday, drawToday, showDay } from "./today.js";
import { initNotes, drawNotes, flushNotes, newNote, openNote, reloadNotes } from "./notes.js";
import { initHabits, drawHabits } from "./habits.js";

const NAMES = ["wins", "today", "notes", "habits"];
const flat = $("flat"), layer = $("sect"), tabs = $("tabs"), sides = [$("sectL"), $("sectR")];
let now = "wins", api = null, seen = today();

export const section = () => now;
export const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const button = (cls, text, fn, title) => { const b = make("button", cls, text); b.type = "button"; b.onclick = fn; if (title) { b.title = title; b.setAttribute("aria-label", title); } return b; };

// ---------------------------------------------------------------- the planner's data, shared by today and habits
export const plan = { habits: [], moods: {}, todos: [] };
export const live = () => plan.habits.filter((h) => !h.archived);
export async function act(op, ...a) {
  const was = allDone();
  try {
    Object.assign(plan, await api.desktop.plan(op, ...a));
    if (op === "tick" && a[2]) fresh.add(a[0] + a[1]);
    if (op === "mood" && a[1]) fresh.add("mood" + a[0]);
    if (op === "editTodo" && a[1].doneOn) fresh.add(a[0]);
    if (op === "tick" && a[2] && a[1] === today()) cheer(a[0], !was && allDone());
    draw(); fresh.clear(); badge();
    return true;
  } catch (e) { api.say(e.message || String(e), 6000); draw(); return false; }
}

// What was just marked is drawn with the pen; everything else is simply there.
export const fresh = new Set();
const allDone = () => live().length > 0 && live().every((h) => h.days[today()]);
const ROUND = { day: [7, 14, 30, 50, 100, 200, 365, 500, 1000], week: [4, 12, 26, 52, 104] };
function cheer(id, all) {
  const h = plan.habits.find((x) => x.id === id), s = streak(h);
  if (all) {
    fresh.add("all");
    const b = book.state === "open" ? geometry().book : { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 };
    confetti(b.x + b.w / 2, b.y + b.h * 0.45);
  }
  if (ROUND[s.unit].includes(s.n)) toast(`${h.name}: ${s.n} ${s.unit}s in a row!`, null, 5000);
  else if (all && live().length > 1) toast("every habit, done for today", null, 4000);
}
// Taking something off, with a way back.
export async function takeTodo(t) {
  const at = plan.todos.findIndex((x) => x.id === t.id), was = plan.todos[at];
  if (was && await act("removeTodo", t.id)) toast("off the list", () => act("putTodo", was, at));
}
export async function takeHabit(h) {
  const at = plan.habits.findIndex((x) => x.id === h.id), was = plan.habits[at];
  if (was && await act("removeHabit", h.id)) toast(`${h.name} is gone, and its ticks`, () => act("putHabit", was, at), 10000);
}
export async function putAway(h) { if (await act("editHabit", h.id, { archived: true })) toast(`${h.name} is put away`, () => act("editHabit", h.id, { archived: false })); }
function badge() {                                    // how much is still to do, on the today tab
  const n = plan.todos.filter((t) => !t.doneOn).length, b = tabs.querySelector('[data-tab="today"]');
  if (b) { if (n) b.dataset.n = n > 99 ? "99" : n; else delete b.dataset.n; b.title = `today (2)${n ? `: ${n} to do` : ""}`; }
  api.planned?.();
}

const DRAW = { today: drawToday, notes: drawNotes, habits: drawHabits };
function draw() {
  if (now === "wins" || book.state !== "open") return;
  // Redrawing must not lose the place: the field being typed in gets its focus back by its name.
  const had = layer.contains(document.activeElement) ? document.activeElement : null, name = had?.dataset?.keep, at = had?.selectionStart;
  const tops = [...layer.querySelectorAll("[data-scroll]")].map((e) => [e.dataset.scroll, e.scrollTop]);
  DRAW[now](...sides);
  for (const [k, y] of tops) { const e = layer.querySelector(`[data-scroll="${k}"]`); if (e) e.scrollTop = y; }
  if (name && !layer.contains(document.activeElement)) {
    const e = layer.querySelector(`[data-keep="${CSS.escape(name)}"]`);
    e?.focus({ preventScroll: true });
    if (at != null && e?.setSelectionRange) e.setSelectionRange(at, at);
  }
}
export const redraw = draw;

export function placeSections() {
  const O = book.meta.open, pc = (v) => (v * 100).toFixed(3) + "%";
  for (const [el, b] of [[sides[0], O.leftPage], [sides[1], O.rightPage]]) Object.assign(el.style, { left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h) });
  placeTabs();
}
export function placeTabs() {
  if (!book.meta) return;
  const g = geometry(), b = g.book;
  tabs.classList.toggle("strip", phone());
  tabs.style.setProperty("--u", g.W / 100 + "px");
  Object.assign(tabs.style, phone() ? { left: "", top: "" } : { left: b.x + b.w - g.W * 0.002 + "px", top: b.y + g.H * 0.07 + "px" });
}

export function setSection(name, { quiet = false, turn = false } = {}) {
  if (!NAMES.includes(name)) return;
  if (name === now) { if (phone() && !quiet && name !== "wins") api.panTo(book.pan > 0.5 ? 0 : 1); return; }
  flushNotes();
  if (layer.contains(document.activeElement)) document.activeElement.blur();
  stopLeaf();
  const flip = turn && canTurn() && !api.turning(), dir = NAMES.indexOf(name) > NAMES.indexOf(now) ? 1 : -1;
  const copies = () => (now === "wins" ? pages.slots().map((s, i) => copyPage(s.firstElementChild || s, i)) : sides.map((s, i) => copyPage(s, i)));
  const before = flip && copies();
  now = name;
  layer.classList.toggle("turned", flip);
  flat.classList.toggle("insect", name !== "wins");
  layer.hidden = name === "wins";
  layer.dataset.section = name;
  for (const b of tabs.children) b.setAttribute("aria-current", b.dataset.tab === name);
  if (!quiet) prefs.set("section", name);
  if (name === "wins") { if (flip) turnLeaf(before, copies(), dir); return; }
  api.closeLook();
  for (const s of sides) s.replaceChildren();
  if (name === "notes") reloadNotes();               // a note may have been changed in another editor
  draw();
  if (flip) turnLeaf(before, copies(), dir);
  if (phone()) api.panTo(name === "habits" || name === "notes" || name === "today" ? 0 : 1);
}
export function gotoSection(name) { if (document.body.classList.contains("room")) return api.visit(name); setSection(name, { turn: true }); }
export async function refresh() {
  try { Object.assign(plan, await api.desktop.plan()); } catch (e) { api.say(e.message, 0); }
  await reloadNotes();
  draw(); badge();
}
export { showDay, openNote, newNote, flushNotes };
export { allNotes } from "./notes.js";

export async function initSections(a) {
  api = a;
  initToday(a); initNotes(a); initHabits(a);
  NAMES.forEach((n, i) => {
    const b = button("tab", n, () => setSection(n, { turn: true }), `${n} (${i + 1})`);
    b.dataset.tab = n; b.setAttribute("aria-current", n === "wins");
    tabs.append(b);
  });
  tabs.append(button("tab home", "shelf", () => api.home(), "back on the shelf (esc)"));
  tabs.append(button("tab more", "+", () => api.quick(), "add or do anything (ctrl+K)"));
  // A section is not a page to be turned: what happens on it stays on it.
  for (const t of ["pointerdown", "pointermove", "pointerup", "wheel", "contextmenu"]) layer.addEventListener(t, (e) => e.stopPropagation());
  addEventListener("resize", placeTabs);
  addEventListener("blur", flushNotes);
  const rollover = () => { if (seen !== today()) { seen = today(); showDay(null); draw(); } };      // left open past midnight
  addEventListener("focus", rollover); setInterval(rollover, 30000);
  addEventListener("keydown", (e) => {               // Esc first leaves the field, then the book shuts
    if (e.key === "Escape" && !ui.modal && now !== "wins" && layer.contains(document.activeElement) && document.activeElement.matches("input, textarea")) {
      e.preventDefault(); e.stopImmediatePropagation(); document.activeElement.blur();
    }
  }, true);
  window.__flush = flushNotes;
  await refresh();
}
