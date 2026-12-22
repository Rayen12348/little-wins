// Everything in the diary that is not a win:
//   <root>/notes/YYYY-MM-DD-<id>.md    one Markdown file a note, with a small header
//   <root>/planner.json                habits and their ticks, moods, to-dos
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { dayKey, writeSafe } = require("./store.js");

const MAX_HABITS = 14, MAX_BODY = 200000;
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
const line = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const isId = (v) => typeof v === "string" && /^[a-z0-9-]{4,40}$/i.test(v);
const iso = (v) => { const d = new Date(v); return isNaN(d) ? new Date().toISOString() : d.toISOString(); };
function isDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return !!m && dayKey(new Date(+m[1], +m[2] - 1, +m[3], 12)) === v;
}
const day = (v) => { if (!isDay(v)) throw new Error("that is not a day"); return v; };
const goal = (v) => Math.max(1, Math.min(7, Math.round(+v) || 7));

// ---------------------------------------------------------------- notes as Markdown
function noteToText(n) {
  return `---\nid: ${n.id}\ntitle: ${JSON.stringify(n.title)}\ncreated: ${n.createdAt}\nupdated: ${n.updatedAt}\npinned: ${!!n.pinned}\n---\n${n.body}`;
}
function textToNote(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) return null;
  const head = {};
  for (const l of m[1].split(/\r?\n/)) { const i = l.indexOf(":"); if (i > 0) head[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  if (!isId(head.id)) return null;
  let title = head.title || "";
  if (title.startsWith('"')) try { title = JSON.parse(title); } catch { /* edited by hand: take it as it is */ }
  return { id: head.id, title: line(title, 120), createdAt: iso(head.created), updatedAt: iso(head.updated || head.created),
           pinned: head.pinned === "true", body: text.slice(m[0].length).slice(0, MAX_BODY) };
}

function cleanHabit(h) {
  const days = {};
  for (const k of Object.keys(h?.days || {})) if (isDay(k) && h.days[k]) days[k] = 1;
  return { id: isId(h?.id) ? h.id : newId(), name: line(h?.name, 40) || "habit", goal: goal(h?.goal), createdAt: iso(h?.createdAt), archived: !!h?.archived, days };
}
function cleanTodo(t) {
  return { id: isId(t?.id) ? t.id : newId(), text: line(t?.text, 300), createdAt: iso(t?.createdAt), doneOn: isDay(t?.doneOn) ? t.doneOn : null };
}
function cleanPlan(p) {
  const moods = {};
  for (const [k, v] of Object.entries(p?.moods || {})) if (isDay(k) && v >= 1 && v <= 5) moods[k] = Math.round(v);
  return { version: 1, habits: (Array.isArray(p?.habits) ? p.habits : []).map(cleanHabit), moods,
           todos: (Array.isArray(p?.todos) ? p.todos : []).map(cleanTodo).filter((t) => t.text) };
}

class Planner {
  constructor(root, trash) {
    this.root = root; this.trash = trash;
    this.dir = path.join(root, "notes"); this.file = path.join(root, "planner.json");
    this.notes = new Map();                       // id -> { note, name }
    this.data = null;
    this.queue = Promise.resolve();
  }
  // One change at a time, so the page and the command line never write over each other.
  run(fn) { const p = this.queue.then(fn); this.queue = p.catch(() => {}); return p; }
  idle() { return this.queue; }

  // ---------------------------------------------------------------- notes
  listNotes() { return this.run(async () => {
    this.notes.clear();
    let names = [];
    try { names = await fs.readdir(this.dir); } catch (e) { if (e.code !== "ENOENT") throw e; }
    for (const name of names) {
      if (!name.endsWith(".md")) continue;
      try { const n = textToNote(await fs.readFile(path.join(this.dir, name), "utf8")); if (n) this.notes.set(n.id, { note: n, name }); } catch { /* not readable */ }
    }
    return this.allNotes();
  }); }
  allNotes() { return [...this.notes.values()].map((x) => x.note); }
  async #write(n, name) {
    await fs.mkdir(this.dir, { recursive: true });
    await writeSafe(path.join(this.dir, name), noteToText(n));
    this.notes.set(n.id, { note: n, name });
    return n;
  }
  addNote({ title, body, pinned, createdAt, updatedAt, id } = {}) { return this.run(() => {
    const now = new Date().toISOString();
    const n = { id: isId(id) && !this.notes.has(id) ? id : newId(), title: line(title, 120), createdAt: createdAt ? iso(createdAt) : now,
                updatedAt: updatedAt ? iso(updatedAt) : now, pinned: !!pinned, body: String(body ?? "").slice(0, MAX_BODY) };
    if (!n.title && !n.body.trim()) throw new Error("there is nothing to keep");
    return this.#write(n, `${dayKey(new Date(n.createdAt))}-${n.id}.md`);
  }); }
  updateNote(id, patch) { return this.run(() => {
    const x = this.notes.get(id);
    if (!x) throw new Error("that note is not here any more");
    const n = { ...x.note };
    if ("title" in patch) n.title = line(patch.title, 120);
    if ("body" in patch) n.body = String(patch.body ?? "").slice(0, MAX_BODY);
    if ("title" in patch || "body" in patch) n.updatedAt = new Date().toISOString();
    if ("pinned" in patch) n.pinned = !!patch.pinned;
    return this.#write(n, x.name);
  }); }
  removeNote(id) { return this.run(async () => {
    const x = this.notes.get(id);
    if (!x) return;
    await this.trash(path.join(this.dir, x.name));
    this.notes.delete(id);
  }); }

  // ---------------------------------------------------------------- habits, moods, to-dos
  async #load() {
    if (this.data) return this.data;
    let raw = null;
    try { raw = await fs.readFile(this.file, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    if (raw === null) return (this.data = cleanPlan(null));
    try { return (this.data = cleanPlan(JSON.parse(raw))); }
    catch { throw new Error("planner.json cannot be read, so nothing in it was changed"); }     // never write over it
  }
  plan() { return this.run(async () => structuredClone(await this.#load())); }
  #change(fn) { return this.run(async () => {
    const next = structuredClone(await this.#load());
    fn(next);
    await fs.mkdir(this.root, { recursive: true });
    await writeSafe(this.file, JSON.stringify(next, null, 1));
    this.data = next;
    return structuredClone(next);
  }); }
  #habit(p, id) { const h = p.habits.find((x) => x.id === id); if (!h) throw new Error("that habit is not here any more"); return h; }
  #room(p) { if (p.habits.filter((h) => !h.archived).length >= MAX_HABITS) throw new Error(`the page holds ${MAX_HABITS} habits: put one away first`); }

  addHabit(name, times) { return this.#change((p) => {
    if (!line(name, 40)) throw new Error("a habit needs a name");
    this.#room(p);
    p.habits.push(cleanHabit({ name, goal: times }));
  }); }
  editHabit(id, patch) { return this.#change((p) => {
    const h = this.#habit(p, id);
    if ("name" in patch) h.name = line(patch.name, 40) || h.name;
    if ("goal" in patch) h.goal = goal(patch.goal);
    if ("archived" in patch) { if (!patch.archived && h.archived) this.#room(p); h.archived = !!patch.archived; }
    if (patch.move) {
      const live = p.habits.filter((x) => !x.archived), to = live[live.indexOf(h) + Math.sign(patch.move)];
      if (to) { const a = p.habits.indexOf(h), b = p.habits.indexOf(to); [p.habits[a], p.habits[b]] = [to, h]; }
    }
  }); }
  removeHabit(id) { return this.#change((p) => { p.habits.splice(p.habits.indexOf(this.#habit(p, id)), 1); }); }
  tick(id, on, value) { return this.#change((p) => {
    const h = this.#habit(p, id);
    if (day(on) > dayKey(new Date())) throw new Error("that day is not here yet");
    if (value) h.days[on] = 1; else delete h.days[on];
  }); }
  mood(on, value) { return this.#change((p) => {
    day(on);
    if (value >= 1 && value <= 5) p.moods[on] = Math.round(value); else delete p.moods[on];
  }); }
  addTodo(text) { return this.#change((p) => {
    const t = cleanTodo({ text });
    if (!t.text) throw new Error("there is nothing to do in that");
    p.todos.push(t);
  }); }
  editTodo(id, patch) { return this.#change((p) => {
    const t = p.todos.find((x) => x.id === id);
    if (!t) throw new Error("that is not on the list any more");
    if ("text" in patch) t.text = line(patch.text, 300) || t.text;
    if ("doneOn" in patch) t.doneOn = patch.doneOn ? day(patch.doneOn) : null;
  }); }
  removeTodo(id) { return this.#change((p) => { p.todos = p.todos.filter((x) => x.id !== id); }); }

  // Undo: puts back exactly what was removed, where it was.
  putTodo(t, at) { return this.#change((p) => {
    const x = cleanTodo(t);
    if (x.text && !p.todos.some((y) => y.id === x.id)) p.todos.splice(at >= 0 ? at : p.todos.length, 0, x);
  }); }
  putHabit(h, at) { return this.#change((p) => {
    const x = cleanHabit(h);
    if (p.habits.some((y) => y.id === x.id)) return;
    if (!x.archived) this.#room(p);
    p.habits.splice(at >= 0 ? at : p.habits.length, 0, x);
  }); }

  async tickByName(name) {
    const p = await this.plan(), want = line(name, 40).toLowerCase(), live = p.habits.filter((h) => !h.archived);
    const h = live.find((x) => x.name.toLowerCase() === want) || (want && live.find((x) => x.name.toLowerCase().startsWith(want)));
    if (!h) throw new Error(`there is no habit called "${line(name, 40)}"`);
    await this.tick(h.id, dayKey(new Date()), true);
    return h.name;
  }
  async open(now = new Date()) {                  // what is still open today, for the reminder
    const p = await this.plan(), k = dayKey(now);
    return { habits: p.habits.filter((h) => !h.archived && h.goal === 7 && !h.days[k]).length, todos: p.todos.filter((t) => !t.doneOn).length };
  }

  // ---------------------------------------------------------------- backup, restore, Markdown
  async backup() { return { notes: await this.listNotes(), plan: await this.plan() }; }
  // Adds what is missing. What is already here is kept as it is, and ticks are added together.
  async merge(b) {
    await this.listNotes();
    let notes = 0;
    for (const n of Array.isArray(b?.notes) ? b.notes : []) {
      if (!n || this.notes.has(n.id) || (!n.title && !String(n.body ?? "").trim())) continue;
      await this.addNote(n); notes++;
    }
    if (b?.plan) await this.#change((p) => {
      const from = cleanPlan(b.plan);
      for (const h of from.habits) {
        const mine = p.habits.find((x) => x.id === h.id);
        if (mine) Object.assign(mine.days, h.days);
        else { if (p.habits.filter((x) => !x.archived).length >= MAX_HABITS) h.archived = true; p.habits.push(h); }
      }
      p.moods = { ...from.moods, ...p.moods };
      for (const t of from.todos) if (!p.todos.some((x) => x.id === t.id)) p.todos.push(t);
    });
    return { notes };
  }
  async exportMarkdown(out) {                      // into the folder the wins were exported to
    const notes = await this.listNotes(), p = await this.plan(), dir = path.join(out, "notes"), used = new Set();
    if (notes.length) await fs.mkdir(dir, { recursive: true });
    for (const n of notes) {
      const base = line((n.title || n.body.trim().split("\n")[0]).replace(/[\\/:*?"<>|#^[\]]/g, " "), 60).replace(/^\.+/, "") || "note";
      let name = base;
      for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
      used.add(name.toLowerCase());
      await writeSafe(path.join(dir, `${name}.md`), n.body.endsWith("\n") ? n.body : n.body + "\n");
    }
    const months = new Map(), put = (k, label, d) => {
      const m = k.slice(0, 7);
      if (!months.has(m)) months.set(m, new Map());
      const row = months.get(m); if (!row.has(label)) row.set(label, []);
      row.get(label).push(d);
    };
    for (const h of p.habits) for (const k of Object.keys(h.days).sort()) put(k, h.name, +k.slice(8));
    for (const k of Object.keys(p.moods).sort()) put(k, "mood (1 to 5)", `${+k.slice(8)}: ${p.moods[k]}`);
    if (months.size) {
      const lines = ["# Habits"];
      for (const m of [...months.keys()].sort()) {
        lines.push("", `## ${new Date(`${m}-15T12:00`).toLocaleDateString("en", { month: "long", year: "numeric" })}`, "");
        for (const [label, ds] of months.get(m)) lines.push(`- **${label}** (${ds.length}): ${ds.join(", ")}`);
      }
      await writeSafe(path.join(out, "Habits.md"), lines.join("\n") + "\n");
    }
    return notes.length;
  }
}
module.exports = { Planner, noteToText, textToNote };
