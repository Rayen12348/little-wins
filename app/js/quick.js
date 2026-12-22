// One box for everything (ctrl+K, or the + on the book's edge): type something and choose what it is,
// or leave it empty and see all there is to do here, with its key.
import { $, ui } from "./util.js";
import { today } from "./days.js";

const box = $("quick"), field = $("qField"), list = $("qList");
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let api = null, rows = [], at = 0;

export function initQuick(a) {
  api = a;
  field.addEventListener("input", fill);
  box.addEventListener("pointerdown", (e) => { if (e.target === box) away(); });
  addEventListener("keydown", (e) => {                // before anything else hears it
    if (box.hidden) return;
    const move = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
    if (e.key === "Escape" || (e.ctrlKey && e.key.toLowerCase() === "k")) { e.preventDefault(); e.stopImmediatePropagation(); away(); }
    else if (move) { e.preventDefault(); mark((at + move + rows.length) % rows.length); list.children[at]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(rows[at]); }
  }, true);
}
export function openQuick() {
  if (ui.modal || !box.hidden) return;
  api.closeLook();
  ui.modal++;
  box.hidden = false; field.value = "";
  fill(); field.focus();
}
function away() { if (box.hidden) return; box.hidden = true; ui.modal--; field.blur(); }
function go(r) { if (!r) return; away(); r.run(); }

const starts = (name, terms) => { const ws = name.toLowerCase().split(/\s+/); return terms.every((t) => ws.some((w) => w.startsWith(t))); };
function fill() {
  const text = field.value.trim(), terms = text.toLowerCase().split(/\s+/).filter(Boolean), has = (s) => terms.every((t) => s.toLowerCase().includes(t));
  if (!text) rows = api.commands();
  else {
    rows = text.length < 2 ? [] : [
      ...api.habits().filter((h) => !h.days[today()] && starts(h.name, terms)).map((h) => ({ kind: "tick", text: h.name, run: () => api.tick(h) })),
      ...api.commands().filter((c) => starts(c.text, terms))];
    rows.push({ kind: "to do", text, run: () => api.todo(text) }, { kind: "a win", text, run: () => api.win(text) }, { kind: "a note", text, run: () => api.note(text) });
    if (text.length <= 40) rows.push({ kind: "new habit", text, run: () => api.habit(text) });
    if (text.length > 1) rows.push(...api.books().filter((b) => has(`${b.title} ${b.author}`)).slice(0, 4).map((b) => ({ kind: "read", text: b.author ? `${b.title}, ${b.author}` : b.title, run: () => api.readBook(b.id) })));
    if (text.length > 1) rows.push(
      ...api.notes().filter((n) => has(`${n.title}\n${n.body}`)).slice(0, 3).map((n) => ({ kind: "open note", text: api.nameOf(n), run: () => api.openNote(n.id) })),
      ...api.wins().filter((w) => w.text && has(w.text)).slice(-3).reverse().map((w) => ({ kind: "turn to", text: w.text, run: () => api.goTo(w) })));
  }
  list.replaceChildren(...rows.map((r, i) => {
    const e = make("div", "qRow"); e.setAttribute("role", "option");
    e.append(make("span", "qKind", r.kind || ""), make("span", "qText", r.text), make("span", "qKey", r.key || ""));
    e.onclick = () => go(r); e.onmousemove = () => { if (at !== i) mark(i); };
    return e;
  }));
  list.classList.toggle("plain", !text);
  list.scrollTop = 0; mark(0);
}
function mark(i) { at = i; [...list.children].forEach((r, n) => { r.classList.toggle("on", n === at); r.setAttribute("aria-selected", n === at); }); }
