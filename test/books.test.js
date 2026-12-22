"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), path = require("node:path"), os = require("node:os"), zlib = require("node:zlib");
const { Books, Zip, readOpds, mergeFound, cutText, CLASSICS } = require("../books.js");

function pack(files) {                                 // a small zip, one entry stored and the rest deflated
  const body = [], dir = []; let at = 0;
  Object.entries(files).forEach(([name, data], i) => {
    const raw = Buffer.from(data), z = i ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(i ? 8 : 0, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(i ? 8 : 0, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    body.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  });
  const d = Buffer.concat(dir), e = Buffer.alloc(22), k = Object.keys(files).length; e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, d, e]);
}
const EPUB = pack({ mimetype: "application/epub+zip", "META-INF/container.xml": `<container><rootfiles><rootfile full-path="O/c.opf" media-type="x"/></rootfiles></container>`,
  "O/c.opf": `<package><metadata><dc:title>Tom &amp; Jo&#8217;s</dc:title><dc:creator id="a">A. Writer</dc:creator><dc:date>1999-01-02</dc:date><meta name="cover" content="cv"/></metadata><manifest><item id="cv" href="i/c%20v.jpg" media-type="image/jpeg"/><item id="n" href="t.ncx" media-type="application/x-dtbncx+xml"/><item href="one.html" id="p1" media-type="application/xhtml+xml"/><item id="p2" href="two.html" media-type="application/xhtml+xml"/></manifest><spine toc="n"><itemref idref="p1"/><itemref idref="p2"/><itemref idref="gone"/></spine></package>`,
  "O/t.ncx": `<ncx><navMap><navPoint><navLabel><text>First</text></navLabel><content src="one.html"/></navPoint><navPoint><navLabel><text>Second</text></navLabel><content src="two.html#x"/></navPoint></navMap><pageList><pageTarget><navLabel><text>7</text></navLabel><content src="two.html#x"/></pageTarget></pageList></ncx>`,
  "O/one.html": "<html><body><p>one</p></body></html>", "O/two.html": "<html><body><p id='x'>two</p></body></html>", "O/i/c v.jpg": "JPEG" });
async function fresh(t, get) { const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-books-")); t.after(() => fs.rm(root, { recursive: true, force: true })); const b = new Books(root, (f) => fs.rm(f, { recursive: true }), { get }); await b.list(); return { root, b }; }
const answer = (body, type = "application/epub+zip") => ({ ok: true, status: 200, headers: new Headers({ "content-type": type }), arrayBuffer: async () => body, json: async () => JSON.parse(body), text: async () => String(body) });

test("the shelf starts with classics, each once, all free to read", async (t) => {
  const { b } = await fresh(t); const l = await b.list();
  assert.equal(l.length, CLASSICS.length); assert.equal(new Set(l.map((x) => x.id)).size, l.length); assert.ok(l.every((x) => x.format === "epub" && !x.here));
});
test("an EPUB from this computer: title, parts, contents, cover, place kept", async (t) => {
  const { root, b } = await fresh(t), f = path.join(root, "x.epub"); await fs.writeFile(f, EPUB);
  const x = await b.addFile(f); assert.equal(x.title, "Tom & Jo\u2019s"); assert.equal(x.author, "A. Writer"); assert.equal(x.year, "1999"); assert.equal(x.cover, true); assert.equal(x.here, true);
  const o = await b.open(x.id); assert.equal(o.sizes.length, 2); assert.deepEqual(o.toc, [{ title: "First", part: 0, mark: "" }, { title: "Second", part: 1, mark: "x" }]);
  assert.match((await b.part(x.id, 1)).html, /two/); assert.equal((await b.image(x.id, "O/i/c v.jpg")).data.toString(), "JPEG"); assert.equal(await b.image(x.id, "O/one.html"), null);
  await b.update(x.id, { place: { part: 1, at: 0.5, done: 0.7 }, state: "reading", rating: 9, thoughts: "good" });
  const l = await new Books(root).list(); assert.equal(l[0].id, x.id, "added books come first"); assert.deepEqual(l[0].place, { part: 1, at: 0.5, done: 0.7 }); assert.equal(l[0].rating, 5); assert.equal(l[0].state, "reading");
  await b.remove(x.id); assert.equal((await b.list()).length, CLASSICS.length);
});
test("a classic is fetched once, then read from here", async (t) => {
  let n = 0; const { root, b } = await fresh(t, async (u) => { n++; return /epub\.noimages/.test(u) ? answer(EPUB) : answer(Buffer.from("J"), "image/jpeg"); });
  await Promise.all([b.open("pg84"), b.open("pg84")]); assert.equal(n, 2, "the text and its cover"); await b.open("pg84"); assert.equal(n, 2);
  const b2 = new Books(root, null, { get: async () => { throw new Error("offline"); } }); await b2.list(); assert.equal((await b2.open("pg84")).here, true);
  await assert.rejects(b2.open("pg11"), /no connection/);
});
test("a classic taken down can be put back; a found book is added once", async (t) => {
  const { b } = await fresh(t, async () => answer(Buffer.from("J"), "image/jpeg"));
  await b.remove("pg84"); assert.ok(!(await b.list()).some((x) => x.id === "pg84")); await b.add({ title: "Frankenstein", gutenberg: 84 }); assert.ok((await b.list()).some((x) => x.id === "pg84"));
  await assert.rejects(b.add({ title: "Frankenstein", gutenberg: 84 }), /already/);
  const d = await b.add({ ol: "/works/OL893414W", title: "Dune", author: "Frank Herbert", year: "1965", pages: 604, coverId: 1 }); assert.equal(d.format, null); assert.equal(d.cover, true);
  await assert.rejects(b.add({ ol: "/works/OL893414W", title: "Dune" }), /already/); await assert.rejects(b.open(d.id), /no text/);
});
test("found books: doubles folded, free ones marked", () => {
  const r = mergeFound({ docs: [{ key: "/works/OL1W", title: "Frankenstein; or, The Modern Prometheus", author_name: ["Mary Shelley"], first_publish_year: 1818, cover_i: 5 }, { key: "/works/OL2W", title: "Frankenstein", author_name: ["Mary Shelley"] }, { key: "bad", title: "x" }] },
    readOpds(`<feed><entry><id>https://www.gutenberg.org/ebooks/sort</id><title>Sort</title></entry><entry><id>https://www.gutenberg.org/ebooks/84.opds</id><title>Frankenstein; or, The modern Prometheus</title><content type="text">Mary Wollstonecraft Shelley</content></entry><entry><id>https://www.gutenberg.org/ebooks/99.opds</id><title>Other &amp; more</title><content>Z Y</content></entry></feed>`));
  assert.deepEqual(r.map((x) => [x.title, x.gutenberg]), [["Frankenstein; or, The Modern Prometheus", 84], ["Other & more", 99]]);
});
test("odd files and addresses are refused", async (t) => {
  const { root, b } = await fresh(t); assert.throws(() => new Zip(Buffer.from("nope")), /not an EPUB/);
  const f = path.join(root, "a.epub"); await fs.writeFile(f, "nope"); await assert.rejects(b.addFile(f), /not an EPUB/); await assert.rejects(b.addFile(path.join(root, "a.exe")), /EPUB, PDF or text/);
  assert.equal(await b.picture("https://evil.example/b/id/1-L.jpg"), null); assert.equal(b.coverPath("../x"), null); await assert.rejects(b.update("../x", {}), /not on the shelf/);
  assert.equal(cutText("a".repeat(50000) + "\n\n" + "b".repeat(100)).length, 2);
});
