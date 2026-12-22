// Notes: the list on the left page, the open note on the right. Everything typed is saved by itself, as Markdown files.
import { make, button, redraw, section, setSection } from "./sections.js";
import { MONTHS } from "./days.js";
import { phone } from "./util.js";
import { toast } from "./flair.js";

let api = null, notes = [], open = null, filter = "";
let timer = 0, dirty = false, saving = Promise.resolve();
export const initNotes = (a) => { api = a; };
export const allNotes = () => notes;
const blank = () => ({ id: null, title: "", body: "", pinned: false });
const firstLine = (n) => n.body.split("\n").map((l) => l.replace(/^[\s#>*-]+(\[.\] )?/, "").trim()).find(Boolean) || "";
export const nameOf = (n) => n.title || firstLine(n) || "a new note";
// On the page a box is a box; in the file it is a Markdown task.
const toPage = (t) => t.replace(/^(\s*)[-*] \[ \] ?/gm, "$1\u2610 ").replace(/^(\s*)[-*] \[[xX]\] ?/gm, "$1\u2611 ");
const toFile = (t) => t.replace(/^(\s*)\u2610 ?/gm, "$1- [ ] ").replace(/^(\s*)\u2611 ?/gm, "$1- [x] ");

export async function reloadNotes() {
  await flushNotes();
  try { notes = await api.desktop.listNotes(); } catch (e) { return api.say("could not read your notes: " + e.message, 6000); }
  if (open?.id) {                                     // the open note stays the same object: what is being typed goes into it
    const i = notes.findIndex((n) => n.id === open.id);
    if (i < 0) { if (!dirty) open = null; } else { if (!dirty) Object.assign(open, notes[i]); notes[i] = open; }
  }
  if (dirty) return;
  if (section() === "notes") redraw();
}
function changed() { dirty = true; clearTimeout(timer); timer = setTimeout(flushNotes, 400); }
// One save after another, each with the newest words, so a slow one never lands on top of a later one.
export function flushNotes() {
  clearTimeout(timer);
  if (!dirty) return saving;
  dirty = false;
  const n = open;
  return (saving = saving.then(async () => {
    if (!n || n.gone || (!n.id && !n.title.trim() && !n.body.trim())) return;
    try {
      const { title, body } = n, r = n.id ? await api.desktop.updateNote(n.id, { title, body }) : await api.desktop.addNote({ title, body, pinned: n.pinned });
      if (!n.id) { n.id = r.id; n.createdAt = r.createdAt; notes.push(n); }
      n.updatedAt = r.updatedAt;
      if (section() === "notes") drawList();
    } catch (e) { if (n === open) dirty = true; api.say("could not save that note: " + e.message, 8000); }
  }));
}
export async function newNote(from = {}) {
  setSection("notes", { turn: true });
  await flushNotes();
  open = { ...blank(), ...from }; redraw();
  if (phone()) api.panTo(1);
  const f = document.querySelector(`[data-keep="note-${from.title ? "body" : "title"}"]`);
  f?.focus({ preventScroll: true });
  if (from.title) f?.setSelectionRange(f.value.length, f.value.length);
}
export async function openNote(id) {
  setSection("notes", { turn: true });
  await flushNotes();
  open = notes.find((n) => n.id === id) || null; redraw();
  if (phone()) api.panTo(1);
}

let listEl = null;
export function drawNotes(L, R) {
  const head = make("div", "sHead"), f = make("input", "sField filter");
  f.type = "text"; f.placeholder = "find"; f.value = filter; f.dataset.keep = "note-filter"; f.setAttribute("aria-label", "Find a note");
  f.oninput = () => { filter = f.value; drawList(); };
  head.append(make("div", "month", "notes"), f, button("link", "+ new", () => newNote(), "a new note (N)"));
  listEl = make("div", "noteList"); listEl.dataset.scroll = "notes";
  L.replaceChildren(head, listEl);
  drawList();
  drawNote(R);
}
function drawList() {
  if (!listEl) return;
  const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const got = notes.filter((n) => terms.every((t) => `${n.title}\n${n.body}`.toLowerCase().includes(t)))
    .sort((a, b) => !!b.pinned - !!a.pinned || (a.updatedAt < b.updatedAt ? 1 : -1));
  listEl.replaceChildren(...got.map((n) => {
    const d = new Date(n.updatedAt), r = button("noteRow", null, () => openNote(n.id));
    r.setAttribute("aria-current", n === open);
    const left = (n.body.match(/^\s*[-*] \[ \]/gm) || []).length, all = left + (n.body.match(/^\s*[-*] \[[xX]\]/gm) || []).length;
    const sub = n.title ? firstLine(n) : "";
    r.append(make("span", "nName", (n.pinned ? "\u2022 " : "") + nameOf(n)), make("span", "nDate", `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`),
      make("span", "nSub", all ? `${all - left} of ${all} done` : sub));
    return r;
  }));
  if (!got.length) listEl.append(make("div", "sFaint", notes.length ? "nothing like that" : "lists, ideas, things to remember. press N to start one."));
}

function drawNote(R) {
  if (!open) {
    if (notes.length) return R.replaceChildren(make("div", "sFaint pick", "pick a note, or start a new one"));
    const s = make("div", "starters pick");           // the first one: something to begin with
    s.append(make("div", "sFaint", "start with:"), button("link", "a shopping list", () => newNote({ title: "shopping", body: "- [ ] " })),
      button("link", "ideas", () => newNote({ title: "ideas", body: "- " })), button("link", "an empty page", () => newNote()));
    return R.replaceChildren(s);
  }
  const n = open, title = make("input", "sField nTitle"), body = make("textarea", "nBody"), foot = make("div", "nFoot"), count = make("span", "sFaint");
  title.type = "text"; title.maxLength = 120; title.placeholder = "title"; title.value = n.title; title.dataset.keep = "note-title"; title.setAttribute("aria-label", "Title");
  body.value = toPage(n.body); body.placeholder = "write\u2026"; body.spellcheck = false; body.maxLength = 180000; body.dataset.keep = "note-body"; body.dataset.scroll = "body"; body.setAttribute("aria-label", "Note");
  const tally = () => { const w = body.value.trim().split(/\s+/).filter(Boolean).length; count.textContent = w ? `${w} ${w === 1 ? "word" : "words"}` : ""; };
  title.oninput = () => { n.title = title.value; changed(); };
  title.onkeydown = (e) => { if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); body.focus(); } };
  body.oninput = () => { n.body = toFile(body.value); tally(); changed(); };
  body.onkeydown = (e) => {
    if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); boxLine(body); }
    else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) carryOn(e, body);
  };
  body.onclick = () => {                              // a click on a box ticks it
    const at = body.selectionStart;
    if (at !== body.selectionEnd) return;
    const from = body.value.lastIndexOf("\n", at - 1) + 1, m = /^(\s*)([\u2610\u2611])/.exec(body.value.slice(from, from + 200));
    if (m && at <= from + m[0].length) put(body, from + m[1].length, from + m[0].length, m[2] === "\u2610" ? "\u2611" : "\u2610");
  };
  const pin = button("lopt", n.pinned ? "pinned" : "pin", async () => {
    n.pinned = !n.pinned;
    if (n.id) try { await api.desktop.updateNote(n.id, { pinned: n.pinned }); } catch (e) { n.pinned = !n.pinned; api.say("could not pin that: " + e.message); }
    redraw();
  }, "keep it at the top");
  pin.classList.toggle("on", n.pinned);
  foot.append(button("lopt", "\u2610 box", () => { body.focus(); boxLine(body); }, "make this line a box to tick (ctrl+enter)"), pin,
    button("lopt", "keep as a win", async () => { const t = [n.title, body.value.trim()].filter(Boolean).join("\n"); if (t) { await flushNotes(); api.keepText(t.slice(0, 2000)); } }, "copy this into the wins"));
  const bin = button("lopt", "throw away", () => toss(n), "to the trash (it can be undone)");
  foot.append(bin, count);
  R.replaceChildren(title, body, foot);
  tally();
}
async function toss(n) {
  await flushNotes();
  try { if (n.id) await api.desktop.removeNote(n.id); } catch (e) { return api.say("could not throw that away: " + e.message, 6000); }
  n.gone = true; dirty = false;
  notes = notes.filter((x) => x !== n);
  if (open === n) open = null;
  redraw();
  if (n.id) toast("in the trash", async () => {
    try { await api.desktop.addNote({ id: n.id, title: n.title, body: n.body, pinned: n.pinned, createdAt: n.createdAt, updatedAt: n.updatedAt }); } catch (e) { return api.say("could not bring it back: " + e.message, 6000); }
    await reloadNotes(); openNote(n.id);
  });
  if (phone()) api.panTo(0);
}
// insertText keeps ctrl+z working, unlike setting the value.
function put(el, a, b, text) { el.setSelectionRange(a, b); document.execCommand("insertText", false, text); }
function boxLine(el) {
  const at = el.selectionStart, from = el.value.lastIndexOf("\n", at - 1) + 1, m = /^(\s*)(?:([\u2610\u2611]) ?|[-*] )?/.exec(el.value.slice(from).split("\n")[0]);
  const next = !m[2] ? "\u2610 " : m[2] === "\u2610" ? "\u2611 " : "", end = from + m[0].length, a = from + m[1].length;
  if (!next) { el.setSelectionRange(a, end); document.execCommand("delete"); } else put(el, a, end, next);
  const to = Math.max(a + next.length, at + (a + next.length - end)); el.setSelectionRange(to, to);
}
function carryOn(e, el) {
  const at = el.selectionStart;
  if (at !== el.selectionEnd) return;
  const from = el.value.lastIndexOf("\n", at - 1) + 1, m = /^(\s*)([\u2610\u2611] |[-*] )(.*)$/.exec(el.value.slice(from, at));
  if (!m) return;
  e.preventDefault();
  if (!m[3].trim() && !el.value.slice(at).split("\n")[0].trim()) { el.setSelectionRange(from, at); document.execCommand("delete"); return; }     // an empty item ends the list
  put(el, at, at, "\n" + m[1] + (m[2][0] === "\u2611" ? "\u2610 " : m[2]));
}
