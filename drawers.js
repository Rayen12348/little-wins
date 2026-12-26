// The three drawers of the desk: <root>/drawers/1, 2 and 3 are plain folders, and whatever is in them is in the drawer.
// drawers.json only remembers what each drawer is called and where in it a thing lies; without it nothing is lost.
"use strict";
const fs = require("node:fs"), fsp = require("node:fs/promises"), path = require("node:path");
const { writeSafe } = require("./store.js");

const NAMES = ["keepsakes", "papers", "odds & ends"], COUNT = 3, MOST = 400;
const KINDS = { picture: "png jpg jpeg webp gif bmp avif", note: "txt md", link: "url", music: "mp3 flac ogg oga opus m4a wav aac", paper: "pdf doc docx odt rtf epub xls xlsx ods csv ppt pptx odp html" };
const OF = new Map(Object.entries(KINDS).flatMap(([k, l]) => l.split(" ").map((e) => [e, k])));
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif", mp3: "audio/mpeg", flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav" };
const ext = (f) => path.extname(f).slice(1).toLowerCase(), stem = (f) => path.basename(f, path.extname(f));
const line = (t, n = 60) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const web = (t) => { const s = String(t ?? "").trim(); if (/\s/.test(s) || !/^https?:\/\//i.test(s)) return null; try { return new URL(s).href; } catch { return null; } };
const tame = (t) => line(String(t ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " "), 80).replace(/^[.\s]+|[.\s]+$/g, "");      // fit to be the name of a file
const number = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);

class Drawers {
  constructor(root, trash) { this.root = path.join(root, "drawers"); this.trash = trash; this.line = Promise.resolve(); }
  get file() { return path.join(this.root, "drawers.json"); }
  dir(n) { if (!Number.isInteger(n) || n < 1 || n > COUNT) throw new Error("there is no such drawer"); return path.join(this.root, String(n)); }
  // "2/some file.pdf": a drawer and the name of something in it, never a way out of it
  at(id) {
    const m = /^([1-9])\/([^/\\]+)$/.exec(String(id)); if (!m || m[2].startsWith(".")) throw new Error("there is nothing like that in the drawers");
    return { n: +m[1], name: m[2], file: path.join(this.dir(+m[1]), m[2]) };
  }
  there(id) { const a = this.at(id); if (!fs.existsSync(a.file)) throw new Error("it is not in the drawer any more"); return a; }
  turn(fn) { const p = this.line.then(fn); this.line = p.catch(() => {}); return p; }                             // one change at a time
  async book() { try { const b = JSON.parse(await fsp.readFile(this.file, "utf8")); return { names: Array.isArray(b.names) ? b.names : [], lies: b.lies && typeof b.lies === "object" ? b.lies : {} }; } catch { return { names: [], lies: {} }; } }
  async save(b) { await fsp.mkdir(this.root, { recursive: true }); await writeSafe(this.file, JSON.stringify(b, null, 1)); }

  async list() {
    const b = await this.book(), out = [];
    for (let n = 1; n <= COUNT; n++) {
      const files = (await fsp.readdir(this.dir(n), { withFileTypes: true }).catch(() => [])).filter((f) => !f.name.startsWith(".") && !/\.\d+\.tmp$/.test(f.name) && (f.isFile() || f.isDirectory()));
      const things = await Promise.all(files.slice(0, MOST).map((f) => this.describe(n, f.name, f.isDirectory(), b.lies[`${n}/${f.name}`]).catch(() => null)));
      out.push({ n, name: line(b.names[n - 1], 28) || NAMES[n - 1], things: things.filter(Boolean).sort((p, q) => p.z - q.z || p.time - q.time) });
    }
    return out;
  }
  async describe(n, name, folder, lies) {
    const file = path.join(this.dir(n), name), s = await fsp.stat(file), kind = folder ? "box" : OF.get(ext(name)) || "box";
    const t = { id: `${n}/${name}`, name, kind, folder, title: stem(name), ext: folder ? "" : ext(name), size: s.size, time: s.mtimeMs, x: number(lies?.x, -1, 1), y: number(lies?.y, -1, 1), r: number(lies?.r, -4, 4), z: number(lies?.z, 0, 1e9) ?? 0 };
    if (kind === "note") { const h = await fsp.open(file); try { const { buffer, bytesRead } = await h.read(Buffer.alloc(1600), 0, 1600, 0); t.text = buffer.toString("utf8", 0, bytesRead).replace(/\ufffd$/, ""); } finally { await h.close(); } }
    if (kind === "link") { t.url = web(/^URL=(.*)$/m.exec((await fsp.readFile(file, "utf8")).slice(0, 5000))?.[1]); if (!t.url) t.kind = "box"; }
    return t;
  }
  async one(id) { const { n, name, file } = this.there(id), b = await this.book(); return this.describe(n, name, fs.statSync(file).isDirectory(), b.lies[id]); }
  async room(n, name) {                                 // a name nothing there has yet
    const d = this.dir(n); await fsp.mkdir(d, { recursive: true }); const e = path.extname(name), s = stem(name) || "something";
    for (let i = 1; ; i++) { const f = i > 1 ? `${s} (${i})${e}` : s + e; if (!fs.existsSync(path.join(d, f))) return f; }
  }
  async lay(id, lies) { const b = await this.book(), top = Math.max(0, ...Object.values(b.lies).map((l) => l.z || 0)); b.lies[id] = { x: number(lies?.x, -1, 1), y: number(lies?.y, -1, 1), r: number(lies?.r, -4, 4), z: top + 1 }; await this.save(b); }

  // A copy goes in; what it was made from stays where it is.
  put(n, from, lies) { return this.turn(async () => {
    const s = await fsp.stat(String(from)).catch(() => null); if (!s) throw new Error("that file is not there"); if (!s.isFile()) throw new Error("a folder is too big for a drawer. put its files in instead");
    const f = await this.room(n, tame(path.basename(from)) || "something"); await fsp.copyFile(from, path.join(this.dir(n), f), fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
    await fsp.chmod(path.join(this.dir(n), f), 0o644).catch(() => {}); await this.lay(`${n}/${f}`, lies); return this.one(`${n}/${f}`);
  }); }
  putBytes(n, name, bytes, lies) { return this.turn(async () => { const f = await this.room(n, tame(name) || "picture.png"); await fsp.writeFile(path.join(this.dir(n), f), Buffer.from(bytes), { flag: "wx" }); await this.lay(`${n}/${f}`, lies); return this.one(`${n}/${f}`); }); }
  write(n, text, lies) { return this.turn(async () => {      // words become a slip of paper, an address a tag
    const t = String(text ?? "").slice(0, 200000), url = web(t); if (!t.trim()) throw new Error("there is nothing on it");
    const f = await this.room(n, url ? `${tame(new URL(url).hostname.replace(/^www\./, "") + " " + decodeURIComponent(new URL(url).pathname.replace(/%(?![0-9a-f]{2})/gi, "%25")).replace(/[/_-]+/g, " "))}.url` : `${tame(line(t, 40)) || "a slip"}.txt`);
    await fsp.writeFile(path.join(this.dir(n), f), url ? `[InternetShortcut]\r\nURL=${url}\r\n` : t, { flag: "wx" }); await this.lay(`${n}/${f}`, lies); return this.one(`${n}/${f}`);
  }); }
  async read(id) { const { file } = this.there(id); if (OF.get(ext(file)) !== "note") throw new Error("that is not a slip"); if ((await fsp.stat(file)).size > 2e6) throw new Error("that is too long for a slip. open it instead"); return fsp.readFile(file, "utf8"); }
  rewrite(id, text) { return this.turn(async () => { const { file } = this.there(id); if (OF.get(ext(file)) !== "note") throw new Error("that is not a slip"); await writeSafe(file, String(text ?? "")); return this.one(id); }); }
  place(id, lies) { return this.turn(async () => { this.there(id); await this.lay(id, lies); }); }
  move(id, n) { return this.turn(async () => { const a = this.there(id); if (a.n === n) return this.one(id); const f = await this.room(n, a.name); await fsp.rename(a.file, path.join(this.dir(n), f)); await this.carry(id, `${n}/${f}`, true); return this.one(`${n}/${f}`); }); }
  rename(id, title) { return this.turn(async () => { const a = this.there(id), t = tame(title), e = path.extname(a.name); if (!t || t + e === a.name) return this.one(id); const f = await this.room(a.n, t + e); await fsp.rename(a.file, path.join(this.dir(a.n), f)); await this.carry(id, `${a.n}/${f}`); return this.one(`${a.n}/${f}`); }); }
  async carry(from, to, anew) { const b = await this.book(); if (b.lies[from] && !anew) b.lies[to] = b.lies[from]; delete b.lies[from]; await this.save(b); }
  name(n, text) { return this.turn(async () => { this.dir(n); const b = await this.book(); b.names[n - 1] = line(text, 28); for (let i = 0; i < COUNT; i++) b.names[i] ??= ""; await this.save(b); return b.names[n - 1] || NAMES[n - 1]; }); }
  take(id) { return this.turn(async () => { const { file } = this.there(id); await this.trash(file); const b = await this.book(); delete b.lies[id]; await this.save(b); }); }
  path(id) { return this.there(id).file; }
  type(id) { return TYPES[ext(this.at(id).name)] || null; }      // only pictures and sound are ever shown inside the app
}
module.exports = { Drawers, web, tame, OF, TYPES, ext };
