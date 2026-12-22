// The library: <root>/books/<id>/ holds book.json, cover.jpg and, once it is there to be read, book.epub, book.txt or book.pdf.
// Two sorts of book stand on the shelf: classics (app/room/classics.json), which are free to read and are fetched from
// Project Gutenberg the first time they are opened, and the ones you add: found on Open Library, or from a file.
"use strict";
const fs = require("node:fs"), fsp = require("node:fs/promises"), path = require("node:path"), crypto = require("node:crypto"), zlib = require("node:zlib");
const { writeSafe } = require("./store.js");

const CLASSICS = require("./app/room/classics.json").map((c) => ({ ...c, id: "pg" + c.gutenberg, kind: "classic" }));
const isId = (v) => typeof v === "string" && /^[a-z0-9]{3,40}$/.test(v);
const line = (t, n = 200) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const IMAGES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };
const COVERS = /^https:\/\/(covers\.openlibrary\.org\/b\/id\/\d+-[SML]\.jpg|www\.gutenberg\.org\/cache\/epub\/\d+\/pg\d+\.cover\.medium\.jpg)$/;
const pgCover = (n) => `https://www.gutenberg.org/cache/epub/${n}/pg${n}.cover.medium.jpg`;
const STATES = ["want", "reading", "finished"];
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (t) => String(t ?? "").replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => { try { return e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m; } catch { return m; } });
const attr = (tag, name) => plain((new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag) || []).slice(2).find((v) => v != null) ?? "");

// ---------------------------------------------------------------- a zip, read a piece at a time
class Zip {
  constructor(buf) {
    this.buf = buf; this.at = new Map();
    let e = buf.length - 22;
    while (e >= 0 && e > buf.length - 65600 && buf.readUInt32LE(e) !== 0x06054b50) e--;
    if (e < 0 || buf.readUInt32LE(e) !== 0x06054b50) throw new Error("that file is not an EPUB");
    let p = buf.readUInt32LE(e + 16);
    for (let n = buf.readUInt16LE(e + 10); n--;) {
      if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("that EPUB is damaged");
      const nl = buf.readUInt16LE(p + 28);
      this.at.set(buf.toString("utf8", p + 46, p + 46 + nl), { how: buf.readUInt16LE(p + 10), size: buf.readUInt32LE(p + 20), off: buf.readUInt32LE(p + 42) });
      p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    }
  }
  read(name) {
    const f = this.at.get(name); if (!f) return null;
    const s = f.off + 30 + this.buf.readUInt16LE(f.off + 26) + this.buf.readUInt16LE(f.off + 28), raw = this.buf.subarray(s, s + f.size);
    if (f.how === 0) return raw;
    if (f.how !== 8) throw new Error("that EPUB is packed in a way I cannot read");
    return zlib.inflateRawSync(raw, { maxOutputLength: 64 << 20 });
  }
  text(name) { return this.read(name)?.toString("utf8") ?? null; }
}
const join = (from, href) => { let h = href.split("#")[0]; try { h = decodeURIComponent(h); } catch { /* as it is */ } return path.posix.normalize(path.posix.join(path.posix.dirname(from), h)).replace(/^(\.\.\/)+/, ""); };

// What is in an EPUB: its title, its parts in reading order, its contents page and its cover.
function readEpub(zip) {
  if (zip.at.has("META-INF/encryption.xml") && /EncryptedData[\s\S]*?(\.x?html|\.htm)/i.test(zip.text("META-INF/encryption.xml"))) throw new Error("that book is locked to the shop it came from, so it cannot be opened here");
  const opfAt = attr(/<rootfile\s[^>]*>/i.exec(zip.text("META-INF/container.xml") || "")?.[0] || "", "full-path"), opf = zip.text(opfAt);
  if (!opf) throw new Error("that file is not an EPUB");
  const items = new Map();
  for (const [t] of opf.matchAll(/<(?:\w+:)?item\s[^>]*>/gi)) items.set(attr(t, "id"), { name: join(opfAt, attr(t, "href")), type: attr(t, "media-type"), props: attr(t, "properties") });
  const parts = [...opf.matchAll(/<(?:\w+:)?itemref\s[^>]*>/gi)].map(([t]) => items.get(attr(t, "idref"))).filter((i) => i && /html/.test(i.type) && zip.at.has(i.name)).map((i) => i.name);
  if (!parts.length) throw new Error("there is nothing to read in that EPUB");
  const get = (n) => line(plain((new RegExp(`<dc:${n}[^>]*>([\\s\\S]*?)</dc:${n}>`, "i").exec(opf) || [])[1]));
  const list = [...items.values()], metaCover = [...opf.matchAll(/<(?:\w+:)?meta\s[^>]*>/gi)].map(([t]) => t).find((t) => attr(t, "name") === "cover");
  const cover = list.find((i) => /cover-image/.test(i.props)) || (metaCover && items.get(attr(metaCover, "content"))) || list.find((i) => /^image\/(jpe?g|png)$/.test(i.type) && /cover/i.test(i.name));
  const toc = [], nav = list.find((i) => /\bnav\b/.test(i.props)), ncx = list.find((i) => /ncx/.test(i.type));
  const put = (from, title, href) => { const part = parts.indexOf(join(from, href)); if (part >= 0 && line(title)) toc.push({ title: line(plain(title), 120), part, mark: href.split("#")[1] || "" }); };
  if (ncx) for (const [, t, s] of (/<navMap[\s\S]*<\/navMap>/i.exec(zip.text(ncx.name) || "")?.[0] || "").matchAll(/<navLabel>\s*<text>([\s\S]*?)<\/text>[\s\S]*?(<content\s[^>]*>)/gi)) put(ncx.name, t, attr(s, "src"));
  if (!toc.length && nav) for (const [, a, t] of (/<nav[^>]*toc[\s\S]*?<\/nav>/i.exec(zip.text(nav.name) || "")?.[0] || "").matchAll(/(<a\s[^>]*>)([\s\S]*?)<\/a>/gi)) put(nav.name, t, attr(a, "href"));
  return { title: get("title"), author: line([...opf.matchAll(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/gi)].map((m) => plain(m[1])).slice(0, 2).join(", ")), year: (/\d{4}/.exec(get("date")) || [""])[0], parts, toc, cover: cover && IMAGES[cover.name.split(".").pop().toLowerCase()] ? cover.name : null };
}
// Plain text has no chapters: it is cut at an empty line every so often.
function cutText(t) { const out = []; let s = 0; while (s < t.length) { let e = s + 40000; if (e < t.length) { const n = t.indexOf("\n\n", e); e = n < 0 ? t.length : n; } out.push(t.slice(s, e)); s = e; } return out.length ? out : [""]; }

// ---------------------------------------------------------------- finding
const key = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, (c) => (/[;:(]/.test(c) ? "|" : "")).split("|")[0].replace(/^(the|a|an) /, "").trim();
const last = (a) => key(String(a || "").split(",")[0]).split(" ").at(-1);
function readOpds(xml) {
  return [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({ gutenberg: +(/<id>[^<]*\/ebooks\/(\d+)\.opds<\/id>/.exec(e) || [])[1] || 0, title: line(plain((/<title>([\s\S]*?)<\/title>/.exec(e) || [])[1])), author: line(plain((/<content[^>]*>([\s\S]*?)<\/content>/.exec(e) || [])[1])) })).filter((b) => b.gutenberg && b.title);
}
function mergeFound(ol, pg) {
  const free = new Map(); for (const b of [...CLASSICS, ...pg]) { const k = key(b.title) + "/" + last(b.author); if (!free.has(k)) free.set(k, b.gutenberg); }
  const seen = new Set(), out = [];
  for (const d of ol?.docs || []) {
    const title = line(d.title), author = line((d.author_name || []).slice(0, 2).join(", ")), k = key(title) + "/" + last(author);
    if (!title || !/^\/works\/OL\d+W$/.test(d.key || "") || seen.has(k)) continue; seen.add(k);
    out.push({ ol: d.key, title, author, year: String(d.first_publish_year || ""), pages: d.number_of_pages_median || null, coverId: Number.isInteger(d.cover_i) && d.cover_i > 0 ? d.cover_i : null, gutenberg: free.get(k) || null });
  }
  const more = []; for (const b of pg) { const k = key(b.title) + "/" + last(b.author); if (seen.has(k) || more.length > 7) continue; seen.add(k); more.push({ ...b, year: "" }); }
  return [...out.slice(0, 14), ...more].map((b) => ({ ...b, thumb: b.coverId ? `https://covers.openlibrary.org/b/id/${b.coverId}-M.jpg` : b.gutenberg ? pgCover(b.gutenberg) : null }));
}

class Books {
  constructor(root, trash, { get = fetch } = {}) { this.dir = path.join(root, "books"); this.trash = trash; this.get = get; this.all = new Map(); this.zips = new Map(); this.coming = new Map(); this.saving = Promise.resolve(); }
  async list() {
    let names = [];
    try { names = await fsp.readdir(this.dir); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.all.clear(); for (const c of CLASSICS) this.all.set(c.id, { ...c });
    for (const id of names) if (isId(id)) try { const b = JSON.parse(await fsp.readFile(path.join(this.dir, id, "book.json"), "utf8")); if (b.title) this.all.set(id, { ...this.all.get(id), ...b, id }); } catch { /* not a book */ }
    const rank = new Map(CLASSICS.map((c, i) => [c.id, i]));
    return [...this.all.values()].filter((b) => !b.gone).sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1) || (a.addedAt < b.addedAt ? -1 : 1)).map((b) => this.#shown(b));
  }
  #shown(b) { const { file, ...rest } = b; return { ...rest, cover: !!b.cover, format: file ? file.split(".").pop() : b.gutenberg ? "epub" : null, here: !!file }; }
  #save(b) { return (this.saving = this.saving.catch(() => {}).then(async () => { await fsp.mkdir(path.join(this.dir, b.id), { recursive: true }); const { id, ...rest } = b; await writeSafe(path.join(this.dir, b.id, "book.json"), JSON.stringify(rest, null, 1)); })); }
  #need(id) { const b = isId(id) && this.all.get(id); if (!b) throw new Error("that book is not on the shelf"); return b; }
  coverPath(id) { return isId(id) && this.all.get(id)?.cover ? path.join(this.dir, id, "cover.jpg") : null; }

  async search(q) {
    const query = line(q, 100); if (!query) return [];
    const ask = async (url, how) => { const r = await this.get(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("answered " + r.status); return r[how](); };
    const [ol, pg] = await Promise.allSettled([ask(`https://openlibrary.org/search.json?limit=24&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median&q=${encodeURIComponent(query)}`, "json"), ask(`https://www.gutenberg.org/ebooks/search.opds/?query=${encodeURIComponent(query)}`, "text")]);
    if (ol.status === "rejected" && pg.status === "rejected") throw new Error("there is no connection to the libraries right now");
    return mergeFound(ol.value, pg.status === "fulfilled" ? readOpds(pg.value) : []);
  }
  async picture(url) {
    if (!COVERS.test(url || "")) return null;
    const r = await this.get(url, { signal: AbortSignal.timeout(20000) });
    return r.ok && /^image\/(jpeg|png)/.test(r.headers.get("content-type") || "") ? Buffer.from(await r.arrayBuffer()) : null;
  }
  async #new(b, cover, file, ext) {
    b.id = Date.now().toString(36) + crypto.randomBytes(4).toString("hex"); b.kind = "added"; b.addedAt = new Date().toISOString(); b.state ??= "want"; b.cover = !!cover;
    const dir = path.join(this.dir, b.id); await fsp.mkdir(dir, { recursive: true });
    if (cover) await fsp.writeFile(path.join(dir, "cover.jpg"), cover);
    if (file) { b.file = "book." + ext; await fsp.writeFile(path.join(dir, b.file), file); }
    await this.#save(b); this.all.set(b.id, b); return this.#shown(b);
  }
  async add({ ol, title, author, year, pages, coverId, gutenberg } = {}) {
    if (!line(title)) throw new Error("that book has no title");
    const pg = Number.isInteger(gutenberg) && gutenberg > 0 ? gutenberg : null;
    for (const b of this.all.values()) if ((ol && b.ol === ol) || (pg && b.gutenberg === pg)) {
      if (b.gone) { b.gone = false; await this.#save(b); return this.#shown(b); }
      throw Object.assign(new Error("that one is already on your shelf"), { id: b.id });
    }
    const cover = await this.picture(Number.isInteger(coverId) ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : pg ? pgCover(pg) : "").catch(() => null);
    return this.#new({ title: line(title), author: line(author), year: line(year, 20), pages: Number.isInteger(pages) && pages > 0 ? pages : null, ol: /^\/works\/OL\d+W$/.test(ol || "") ? ol : null, gutenberg: pg }, cover);
  }
  async addFile(from) {
    const ext = path.extname(from).slice(1).toLowerCase(), name = line(path.basename(from, path.extname(from)).replace(/[_]+/g, " "));
    if (!["epub", "txt", "pdf"].includes(ext)) throw new Error("a book has to be an EPUB, PDF or text file");
    if ((await fsp.stat(from)).size > 400 << 20) throw new Error("that file is too big");
    const data = await fsp.readFile(from);
    if (ext === "epub") { const z = new Zip(data), e = readEpub(z); return this.#new({ title: e.title || name, author: e.author, year: e.year, pages: null }, e.cover ? z.read(e.cover) : null, data, ext); }
    if (ext === "pdf" && data.toString("latin1", 0, 5) !== "%PDF-") throw new Error("that file is not a PDF");
    return this.#new({ title: name, author: "", year: "", pages: null }, null, data, ext);
  }
  // Give a book that is already here the file it was missing.
  async giveFile(id, from) {
    const b = this.#need(id), ext = path.extname(from).slice(1).toLowerCase();
    if (!["epub", "txt", "pdf"].includes(ext)) throw new Error("a book has to be an EPUB, PDF or text file");
    const data = await fsp.readFile(from); if (ext === "epub") readEpub(new Zip(data));
    await fsp.mkdir(path.join(this.dir, id), { recursive: true }); await fsp.writeFile(path.join(this.dir, id, "book." + ext), data);
    b.file = "book." + ext; this.zips.delete(id); await this.#save(b); return this.#shown(b);
  }
  async update(id, p = {}) {
    const b = this.#need(id);
    if (STATES.includes(p.state) && p.state !== b.state) { b.state = p.state; if (p.state === "finished") b.finishedAt = new Date().toISOString(); else delete b.finishedAt; }
    if ("rating" in p) b.rating = Math.max(0, Math.min(5, Math.round(+p.rating) || 0));
    if ("thoughts" in p) b.thoughts = String(p.thoughts ?? "").slice(0, 20000);
    if ("page" in p) b.page = Math.max(0, Math.min(99999, Math.round(+p.page) || 0));
    if ("pages" in p) b.pages = Math.max(0, Math.min(99999, Math.round(+p.pages) || 0)) || null;
    if (p.place && Number.isInteger(p.place.part)) { b.place = { part: Math.max(0, p.place.part), at: Math.max(0, Math.min(1, +p.place.at || 0)), done: Math.max(0, Math.min(1, +p.place.done || 0)) }; b.openedAt = new Date().toISOString(); }
    await this.#save(b); return this.#shown(b);
  }
  async remove(id) {
    const b = this.#need(id);
    if (b.kind === "classic") { b.gone = true; await this.#save(b); return; }              // it can be found and put back
    await this.trash(path.join(this.dir, id)); this.all.delete(id); this.zips.delete(id);
  }
  async bringBack(id) { const b = this.#need(id); b.gone = false; await this.#save(b); return this.#shown(b); }

  // ---------------------------------------------------------------- reading
  async #fetch(b) {
    if (this.coming.has(b.id)) return this.coming.get(b.id);
    const job = (async () => {
      let data;
      try { const r = await this.get(`https://www.gutenberg.org/ebooks/${b.gutenberg}.epub.noimages`, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error("answered " + r.status); data = Buffer.from(await r.arrayBuffer()); }
      catch (e) { throw new Error(/answered/.test(e.message) ? `Project Gutenberg ${e.message}. Try again in a while` : "this book is fetched the first time it is opened, and there is no connection right now"); }
      readEpub(new Zip(data));                         // only keep what can be read
      const dir = path.join(this.dir, b.id); await fsp.mkdir(dir, { recursive: true });
      if (!b.cover) { const c = await this.picture(pgCover(b.gutenberg)).catch(() => null); if (c) { await fsp.writeFile(path.join(dir, "cover.jpg"), c); b.cover = true; } }
      await writeSafe(path.join(dir, "book.epub"), data); b.file = "book.epub"; await this.#save(b);
    })().finally(() => this.coming.delete(b.id));
    this.coming.set(b.id, job); return job;
  }
  async #zip(id) {
    if (this.zips.has(id)) return this.zips.get(id);
    const b = this.#need(id), file = path.join(this.dir, id, b.file);
    const o = b.file.endsWith(".txt") ? { text: cutText((await fsp.readFile(file, "utf8")).replace(/\r\n?/g, "\n")) } : { zip: new Zip(await fsp.readFile(file)) };
    if (o.zip) o.epub = readEpub(o.zip);
    this.zips.clear(); this.zips.set(id, o); return o;  // one book open at a time
  }
  async open(id) {
    const b = this.#need(id);
    if (b.file && !fs.existsSync(path.join(this.dir, id, b.file))) delete b.file;
    if (!b.file) { if (!b.gutenberg) throw new Error("there is no text for this one yet"); await this.#fetch(b); }
    if (b.file.endsWith(".pdf")) return { ...this.#shown(b), outside: path.join(this.dir, id, b.file) };
    const o = await this.#zip(id);
    return { ...this.#shown(b), sizes: o.text ? o.text.map((t) => t.length) : o.epub.parts.map((n) => o.zip.at.get(n).size), names: o.text ? null : o.epub.parts, toc: o.text ? [] : o.epub.toc };
  }
  async part(id, i) { const o = await this.#zip(id); return o.text ? { text: o.text[i] ?? "" } : { html: o.zip.text(o.epub.parts[i]) ?? "", name: o.epub.parts[i] }; }
  async image(id, name) { const type = IMAGES[String(name).split(".").pop().toLowerCase()]; if (!type || !this.all.get(id)?.file) return null; const o = await this.#zip(id), data = o.zip?.read(name); return data ? { data, type } : null; }
}
module.exports = { Books, Zip, readEpub, readOpds, mergeFound, cutText, CLASSICS };
