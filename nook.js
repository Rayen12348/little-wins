// The place behind one of the books. What is put in it is sealed (AES-256-GCM) and then taken off the disk where it was.
// <root>/.bindery/ holds nothing but unreadable files with meaningless names: "spine" (the lock), "leaves" (the sealed list) and one for each thing.
// The words that open it are kept nowhere, so nobody can open it without them, and that includes this app.
"use strict";
const fs = require("node:fs"), fsp = require("node:fs/promises"), path = require("node:path"), os = require("node:os"), crypto = require("node:crypto");
const { OF, TYPES, ext, tame } = require("./drawers.js");

const LEAST = 6, MOST = 4 * 2 ** 30, SEEN = 700 * 2 ** 20, NOTE = 400000;      // shortest words; biggest file; biggest one shown in here; longest note
const VIDEO = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg", mov: "video/mp4", mkv: "video/x-matroska" };
const isId = (v) => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
const kindOf = (name) => (VIDEO[ext(name)] ? "video" : OF.get(ext(name)) === "link" ? "box" : OF.get(ext(name)) || "box");
const hex = (n) => crypto.randomBytes(n).toString("hex"), sum = () => crypto.createHash("sha256");
const print = (book, salt) => crypto.createHmac("sha256", salt).update(String(book)).digest("hex");      // which book it is, without saying so
const stem = (f) => path.basename(f, path.extname(f));

// ---------------------------------------------------------------- sealing: 12 bytes to begin with, what was sealed, 16 bytes that prove nothing was changed
function shut(key, name, data) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(name)); return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]); }
function unshut(key, name, b) { const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAAD(Buffer.from(name)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]); }
async function sealTo(key, name, source, to) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv), h = sum(); c.setAAD(Buffer.from(name)); const out = await fsp.open(to, "wx", 0o600);
  try { await out.writeFile(iv); for await (const b of source) { h.update(b); await out.writeFile(c.update(b)); } await out.writeFile(Buffer.concat([c.final(), c.getAuthTag()])); await out.sync(); }
  catch (e) { await out.close(); await fsp.rm(to, { force: true }); throw e; }
  await out.close(); return h.digest("hex");
}
// Not to be trusted before it has come to its end: only there is it known that nothing was changed.
async function* unsealed(key, name, file) {
  const f = await fsp.open(file);
  try {
    const { size } = await f.stat(), iv = Buffer.alloc(12), tag = Buffer.alloc(16); if (size < 28) throw new Error("it is damaged"); await f.read(iv, 0, 12, 0); await f.read(tag, 0, 16, size - 16);
    const d = crypto.createDecipheriv("aes-256-gcm", key, iv); d.setAAD(Buffer.from(name)); d.setAuthTag(tag);
    if (size > 28) for await (const b of f.createReadStream({ start: 12, end: size - 17, autoClose: false })) yield d.update(b);
    yield d.final();
  } finally { await f.close(); }
}
// Written beside the target, down to the disk itself, and only then renamed over it.
async function keep(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  try { const f = await fsp.open(tmp, "w", 0o600); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); } await fsp.rename(tmp, file); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
  await settle(path.dirname(file));
}
async function settle(dir) { try { const d = await fsp.open(dir); try { await d.sync(); } finally { await d.close(); } } catch { /* not everywhere */ } }

// ---------------------------------------------------------------- what a file leaves behind on a Linux desktop: small pictures of it, and its name among the recent ones
const address = (file) => "file://" + file.split("/").map((s) => encodeURIComponent(s).replace(/%(24|26|2B|2C|3A|3B|3D|40)/g, (m) => decodeURIComponent(m))).join("/");
async function forget(file, { env = process.env, home = os.homedir(), platform = process.platform } = {}) {
  if (platform !== "linux") return;
  const uri = address(file), small = crypto.createHash("md5").update(uri).digest("hex") + ".png", thumbs = path.join(env.XDG_CACHE_HOME || path.join(home, ".cache"), "thumbnails");
  const dirs = ["normal", "large", "x-large", "xx-large"], fails = await fsp.readdir(path.join(thumbs, "fail")).catch(() => []);
  for (const d of [...dirs, ...fails.map((f) => path.join("fail", f))]) await fsp.rm(path.join(thumbs, d, small), { force: true }).catch(() => {});
  try {
    const list = await fsp.realpath(path.join(env.XDG_DATA_HOME || path.join(home, ".local/share"), "recently-used.xbel")), was = await fsp.readFile(list, "utf8");
    const said = (t) => t.replace(/&(amp|apos|quot|lt|gt|#39);/g, (m, e) => ({ amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", "#39": "'" })[e]);
    const now = was.replace(/[ \t]*<bookmark\s[^>]*?href="([^"]*)"[^>]*>[\s\S]*?<\/bookmark>[ \t]*\n?/g, (m, h) => (said(h) === uri ? "" : m)); if (now !== was) await keep(list, now);
  } catch { /* there is no such list */ }
}

class Nook {
  constructor(root, { cost = 2 ** 17, traces = forget } = {}) { this.dir = path.join(root, ".bindery"); this.cost = cost; this.traces = traces; this.in = null; this.line = Promise.resolve(); }
  get lockFile() { return path.join(this.dir, "spine"); }
  get listFile() { return path.join(this.dir, "leaves"); }
  turn(fn) { const p = this.line.then(fn); this.line = p.catch(() => {}); return p; }                             // one change at a time
  exists() { return fs.existsSync(this.lockFile); }
  async #lock() { const l = JSON.parse(await fsp.readFile(this.lockFile, "utf8")); if (l.v !== 1 || !l.s || !l.n || !l.k || !l.b) throw new Error("the lock is damaged"); return l; }
  #key(words, salt, n) { return new Promise((ok, bad) => crypto.scrypt(String(words).normalize("NFKC"), Buffer.from(salt, "hex"), 32, { N: n, r: 8, p: 1, maxmem: 256 * n * 8 }, (e, k) => (e ? bad(e) : ok(k)))); }
  #need() { if (!this.in) throw new Error("it is shut"); return this.in; }

  // Is this the book? If the one it was has left the shelf any of them will do, or there would be no way in again.
  async guards(book, shown = []) { if (!this.exists()) return false; const l = await this.#lock(), is = (b) => print(b, l.s) === l.b; return is(book) || !shown.some(is); }
  // A new one; or, while it is open, another book or other words for the one there is.
  make(book, words) { return this.turn(async () => {
    if (String(words ?? "").normalize("NFKC").length < LEAST) throw new Error(`at least ${LEAST} letters. a few words are better than one`);
    if (typeof book !== "string" || !/^[a-z0-9:]{3,60}$/.test(book)) throw new Error("that is not a book");
    if (this.exists() && !this.in) throw new Error("there is one already"); const anew = !this.in, me = this.in || { key: crypto.randomBytes(32), items: [], seen: null };
    await fsp.mkdir(this.dir, { recursive: true, mode: 0o700 }); const s = hex(16), over = await this.#key(words, s, this.cost); if (anew) await this.#save(me);
    await keep(this.lockFile, JSON.stringify({ v: 1, s, n: this.cost, b: print(book, s), k: shut(over, "spine", me.key).toString("base64") })); this.in = me;
  }); }
  open(words) { return this.turn(async () => {
    const l = await this.#lock(), over = await this.#key(words, l.s, l.n); let key; try { key = unshut(over, "spine", Buffer.from(l.k, "base64")); } catch { return false; }
    const items = JSON.parse(unshut(key, "leaves", await fsp.readFile(this.listFile)).toString("utf8")); this.in = { key, items, seen: null }; return true;
  }); }
  // What is still being put away is put away first: it took hold of the key before this.
  lock() { const was = this.in; this.in = null; if (!was) return this.line.then(() => {}); return this.turn(() => { was.key.fill(0); was.seen?.data.fill(0); was.items = []; was.seen = null; }); }
  #save(me) { return keep(this.listFile, shut(me.key, "leaves", Buffer.from(JSON.stringify(me.items)))); }
  async #change(me, items) { const was = me.items; me.items = items; try { await this.#save(me); } catch (e) { me.items = was; throw e; } }
  #shown(i) { return { id: i.id, name: i.name, title: stem(i.name), kind: i.kind, ext: ext(i.name), size: i.size, time: i.time, ...(i.text != null ? { text: i.text.slice(0, 500) } : {}) }; }
  #one(me, id) { const i = isId(id) && me.items.find((x) => x.id === id); if (!i) throw new Error("it is not in here any more"); return i; }
  #file(i) { return path.join(this.dir, i.id); }
  list() { return this.#need().items.map((i) => this.#shown(i)); }

  // A file goes in: sealed, read back and compared, written in the list, and only then taken away from where it was. Not to the Trash, where it could be found.
  put(from) { return this.turn(async () => {
    const me = this.#need(), file = path.resolve(String(from)), s = await fsp.lstat(file).catch(() => null);
    if (!s) throw new Error("that file is not there"); if (s.isSymbolicLink()) throw new Error("that only points to a file. put the file itself in"); if (!s.isFile()) throw new Error("a folder cannot go in. put its files in instead");
    if (s.size > MOST) throw new Error("that file is too big to hide"); if (path.dirname(file) === this.dir) throw new Error("that is in here already");
    const item = { id: hex(16), name: path.basename(file), kind: kindOf(file), size: s.size, time: s.mtimeMs };
    await this.#store(me, item, fs.createReadStream(file), async () => { const n = await fsp.lstat(file); if (n.size !== s.size || n.mtimeMs !== s.mtimeMs) throw new Error("something is still writing to that file"); });
    let left = false; try { await fsp.unlink(file); await settle(path.dirname(file)); } catch { left = true; }
    await this.traces(file); return { ...this.#shown(item), left, twin: s.nlink > 1 };
  }); }
  putBytes(name, bytes) { return this.turn(async () => { const me = this.#need(), b = Buffer.from(bytes), n = tame(name) || "picture.png", item = { id: hex(16), name: n, kind: kindOf(n), size: b.length, time: Date.now() }; await this.#store(me, item, [b]); return this.#shown(item); }); }
  async #store(me, item, source, last) {
    const to = this.#file(item);
    try {
      const was = await sealTo(me.key, item.id, source, to), h = sum(); for await (const b of unsealed(me.key, item.id, to)) h.update(b); if (h.digest("hex") !== was) throw new Error("it did not come back the same, so it was left where it is");
      if (item.kind === "note") {                       // a small text can be written on in here, if nothing is lost by it
        const b = await this.#bytes(me, item), t = b.toString("utf8"); if (b.length < NOTE && Buffer.from(t).equals(b)) item.text = t; else item.kind = "paper"; }
      await last?.(); await this.#change(me, [...me.items, item]);
    } catch (e) { await fsp.rm(to, { force: true }); throw e; }
    if (item.text != null) await fsp.rm(to, { force: true });      // it is in the list, whole
  }
  write(text) { return this.turn(async () => {
    const me = this.#need(), t = String(text ?? "").slice(0, NOTE); if (!t.trim()) throw new Error("there is nothing on it");
    const item = { id: hex(16), name: `${tame(t.trim().split("\n")[0].slice(0, 40)) || "a note"}.txt`, kind: "note", size: Buffer.byteLength(t), time: Date.now(), text: t }; await this.#change(me, [...me.items, item]); return this.#shown(item);
  }); }
  read(id) { const i = this.#one(this.#need(), id); if (i.text == null) throw new Error("that is not a note"); return i.text; }
  #swap(me, i, p) { const n = { ...i, ...p }; return this.#change(me, me.items.map((x) => (x === i ? n : x))).then(() => this.#shown(n)); }
  rewrite(id, text) { return this.turn(async () => { const me = this.#need(), i = this.#one(me, id), t = String(text ?? "").slice(0, NOTE); if (i.text == null) throw new Error("that is not a note"); return this.#swap(me, i, { text: t, size: Buffer.byteLength(t), time: Date.now() }); }); }
  rename(id, title) { return this.turn(async () => { const me = this.#need(), i = this.#one(me, id), t = tame(title); return t ? this.#swap(me, i, { name: t + path.extname(i.name) }) : this.#shown(i); }); }
  async #bytes(me, i) { const l = []; for await (const b of unsealed(me.key, i.id, this.#file(i))) l.push(b); return Buffer.concat(l); }
  // To be looked at in here: it is only ever whole in memory. The last one is held, since sound and film are asked for in pieces.
  view(id) { return this.turn(async () => {
    const me = this.#need(), i = this.#one(me, id), type = i.text == null && (VIDEO[ext(i.name)] || TYPES[ext(i.name)]); if (!type || i.size > SEEN) return null;
    if (me.seen?.id !== id) me.seen = { id, data: await this.#bytes(me, i) }; return { data: me.seen.data, type };
  }); }
  // Back into the world: a file again, in a folder of your choosing, and no longer in here.
  takeOut(id, folder) { return this.turn(async () => {
    const me = this.#need(), i = this.#one(me, id), e = path.extname(i.name), s = stem(i.name), part = path.join(folder, `.${hex(6)}.part`); let to;
    for (let n = 1; ; n++) { to = path.join(folder, n > 1 ? `${s} (${n})${e}` : s + e); if (!fs.existsSync(to)) break; }
    try { const out = await fsp.open(part, "wx"); try { if (i.text != null) await out.writeFile(i.text); else for await (const b of unsealed(me.key, id, this.#file(i))) await out.writeFile(b); await out.sync(); } finally { await out.close(); }
      await fsp.utimes(part, new Date(), new Date(i.time)).catch(() => {}); await fsp.rename(part, to); await settle(folder); } catch (x) { await fsp.rm(part, { force: true }); throw x; }
    await this.#drop(me, i); return to;
  }); }
  remove(id) { return this.turn(async () => { const me = this.#need(); await this.#drop(me, this.#one(me, id)); }); }
  async #drop(me, i) { await this.#change(me, me.items.filter((x) => x !== i)); if (me.seen?.id === i.id) me.seen = null; await fsp.rm(this.#file(i), { force: true }); }
}
module.exports = { Nook, forget, address };
