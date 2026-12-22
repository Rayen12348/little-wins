// Where wins live: plain files, one JSON per win and a PNG beside it if there is a picture.
//   <root>/YYYY-MM/YYYY-MM-DD-HHMMSS-<id>.json (+ .png)
// Same layout the web version used, so the files stay readable without this app.
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const pad = (n) => String(n).padStart(2, "0");
const byDate = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MAX_TEXT = 2000;

const cleanText = (t) => String(t ?? "").slice(0, MAX_TEXT);
function cleanDate(v) {
  const d = new Date(v);
  if (isNaN(d)) throw new Error("that is not a date");
  return d.toISOString();
}

// Written beside the target and renamed over it, so a crash never leaves half a file.
async function writeSafe(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  try { await fs.writeFile(tmp, data); await fs.rename(tmp, file); }
  catch (e) { await fs.rm(tmp, { force: true }); throw e; }
}

class Store {
  constructor(root, trash) {
    this.root = root;
    this.trash = trash;              // (file) => Promise: moves a file to the desktop's Trash
    this.wins = new Map();           // id -> { win, dir, name }
  }

  async list() {
    this.wins.clear();
    let months = [];
    try { months = await fs.readdir(this.root, { withFileTypes: true }); }
    catch (e) { if (e.code !== "ENOENT") throw e; }
    for (const m of months) {
      if (!m.isDirectory() || !/^\d{4}-\d{2}$/.test(m.name)) continue;
      const dir = path.join(this.root, m.name);
      for (const f of await fs.readdir(dir)) {
        if (!f.endsWith(".json")) continue;
        try {
          const w = JSON.parse(await fs.readFile(path.join(dir, f), "utf8"));
          if (typeof w?.id !== "string" || isNaN(new Date(w.createdAt))) continue;
          if (w.image && path.basename(w.image) !== w.image) continue;      // never follow a path out of the folder
          w.text = cleanText(w.text);
          this.wins.set(w.id, { win: w, dir, name: f.slice(0, -5) });
        } catch { /* a file that is not ours */ }
      }
    }
    return this.all();
  }
  all() { return [...this.wins.values()].map((x) => x.win).sort(byDate); }
  at(id) {
    const x = this.wins.get(id);
    if (!x) throw new Error("that win is not here any more");
    return x;
  }

  async add({ text, png, width, height, createdAt, star }) {
    const id = Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
    const w = { id, createdAt: createdAt ? cleanDate(createdAt) : new Date().toISOString(),
                kind: png ? "screenshot" : "note", text: cleanText(text), image: null };
    if (!png && !w.text.trim()) throw new Error("there is nothing to keep");
    if (star) w.star = true;
    const d = new Date(w.createdAt);
    const dir = path.join(this.root, `${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    const name = `${dayKey(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${id.slice(-8)}`;
    await fs.mkdir(dir, { recursive: true });
    if (png) {
      w.image = `${name}.png`; w.width = Math.round(+width) || 4; w.height = Math.round(+height) || 3;
      await writeSafe(path.join(dir, w.image), png);
    }
    await writeSafe(path.join(dir, `${name}.json`), JSON.stringify(w, null, 1));
    this.wins.set(id, { win: w, dir, name });
    return w;
  }

  async update(id, patch) {
    const x = this.at(id), w = { ...x.win };
    if ("text" in patch) w.text = cleanText(patch.text);
    if ("createdAt" in patch) w.createdAt = cleanDate(patch.createdAt);
    if ("star" in patch) { if (patch.star) w.star = true; else delete w.star; }
    await writeSafe(path.join(x.dir, `${x.name}.json`), JSON.stringify(w, null, 1));
    x.win = w;
    return w;
  }

  async remove(id) {                 // to the Trash, never deleted for good
    const x = this.at(id);
    await this.trash(path.join(x.dir, `${x.name}.json`));
    this.wins.delete(id);
    if (x.win.image) await this.trash(path.join(x.dir, x.win.image)).catch(() => {});
  }

  imagePath(id) {
    const x = this.wins.get(id);
    return x?.win.image ? path.join(x.dir, x.win.image) : null;
  }
  hasToday(now = new Date()) {
    const k = dayKey(now);
    return this.all().some((w) => dayKey(new Date(w.createdAt)) === k);
  }

  // One Markdown note a month, pictures beside them. Only ever writes into its own subfolder.
  async exportMarkdown(parent) {
    const out = path.join(parent, "Little Wins"), pics = path.join(out, "pictures");
    await fs.mkdir(pics, { recursive: true });
    const months = new Map();
    for (const w of this.all()) {
      const k = dayKey(new Date(w.createdAt)).slice(0, 7);
      if (!months.has(k)) months.set(k, []);
      months.get(k).push(w);
    }
    for (const [k, wins] of months) {
      const title = new Date(`${k}-15T12:00`).toLocaleDateString("en", { month: "long", year: "numeric" });
      const lines = [`# ${title}`];
      let day = "";
      for (const w of wins) {
        const d = new Date(w.createdAt), dk = dayKey(d);
        if (dk !== day) { day = dk; lines.push("", `## ${d.toLocaleDateString("en", { weekday: "long", day: "numeric" })}`); }
        const mark = w.star ? "⭐ " : "";
        if (w.image) {
          await fs.copyFile(this.imagePath(w.id), path.join(pics, w.image));
          lines.push("", `![](pictures/${encodeURIComponent(w.image)})`);
          if (w.text || mark) lines.push("", mark + w.text);
        } else lines.push("", mark + w.text);
      }
      await writeSafe(path.join(out, `${k}.md`), lines.join("\n") + "\n");
    }
    return { folder: out, months: months.size };
  }
}

module.exports = { Store, dayKey, writeSafe };
