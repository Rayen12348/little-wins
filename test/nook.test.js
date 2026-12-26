"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), path = require("node:path"), os = require("node:os"), crypto = require("node:crypto");
const { Nook, forget, address } = require("../nook.js");
const WORDS = "the fox under the stairs", fast = { cost: 2 ** 10, traces: async () => {} };
async function fresh(t, o = {}) { const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-nook-")); t.after(() => fs.rm(root, { recursive: true, force: true })); return { root, n: new Nook(root, { ...fast, ...o }), again: () => new Nook(root, { ...fast, ...o }) }; }
const all = async (dir) => { const l = []; for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true })) if (f.isFile()) l.push([f.name, await fs.readFile(path.join(f.parentPath, f.name))]); return l; };

test("nothing there until it is made, and only the right words open it", async (t) => {
  const { root, n, again } = await fresh(t); assert.equal(n.exists(), false); assert.equal(await n.guards("pg1342", ["pg1342"]), false); assert.deepEqual(await fs.readdir(root), []);
  await assert.rejects(n.make("pg1342", "short"), /at least/); await n.make("pg1342", WORDS); await n.write("meet at nine"); await n.lock(); assert.throws(() => n.list(), /shut/); await assert.rejects(n.write("x"), /shut/);
  const m = again(); assert.equal(await m.open("the fox under the stair"), false); assert.throws(() => m.list(), /shut/); assert.equal(await m.open(WORDS), true); assert.equal(m.read(m.list()[0].id), "meet at nine");
  await assert.rejects(again().make("pg84", "somebody else"), /already/); assert.equal(await again().open(WORDS), true);
});
test("one book guards it; if that one is gone any will do", async (t) => {
  const { n } = await fresh(t); await n.make("pg1342", WORDS); assert.equal(await n.guards("pg1342", ["pg84", "pg1342"]), true); assert.equal(await n.guards("pg84", ["pg84", "pg1342"]), false); assert.equal(await n.guards("pg84", ["pg84", "pg11"]), true);
});
test("another book and other words, and what is in it stays", async (t) => {
  const { n, again } = await fresh(t); await n.make("pg1342", WORDS); await n.write("still here"); await n.make("own:wins", "completely different"); await n.lock();
  const m = again(); assert.equal(await m.open(WORDS), false); assert.equal(await m.open("completely different"), true); assert.equal(m.list()[0].text, "still here"); assert.equal(await m.guards("own:wins", ["own:wins", "pg1342"]), true); assert.equal(await m.guards("pg1342", ["own:wins", "pg1342"]), false);
});
test("a file is gone from where it was, and neither its name nor its contents can be found", async (t) => {
  const { root, n, again } = await fresh(t), f = path.join(root, "love letter.png"), data = Buffer.concat([Buffer.from("PLAINTEXTMARK"), crypto.randomBytes(300000)]); await fs.writeFile(f, data); await n.make("pg1342", WORDS);
  const i = await n.put(f); assert.equal(i.kind, "picture"); assert.equal(i.left, false); await n.write("NOTEMARK words"); await n.lock(); await assert.rejects(fs.stat(f), /ENOENT/);
  for (const [name, b] of await all(root)) { assert.doesNotMatch(name, /love|letter|png|pg1342/); for (const w of ["PLAINTEXTMARK", "love letter", "NOTEMARK", "pg1342", WORDS]) assert.equal(b.includes(w), false, `${w} in ${name}`); }
  const m = again(); await m.open(WORDS); const v = await m.view(i.id); assert.equal(v.type, "image/png"); assert.ok(v.data.equals(data));
  const out = path.join(root, "out"); await fs.mkdir(out); await fs.writeFile(path.join(out, "love letter.png"), "other"); const to = await m.takeOut(i.id, out); assert.equal(path.basename(to), "love letter (2).png"); assert.ok((await fs.readFile(to)).equals(data)); assert.equal(m.list().length, 1); assert.equal((await fs.readdir(m.dir)).length, 2);
});
test("texts come back to the letter, and what is not quite text is left alone", async (t) => {
  const { root, n } = await fresh(t), a = path.join(root, "a.txt"), b = path.join(root, "b.txt"), e = path.join(root, "e.bin"), odd = Buffer.from([0x61, 0xff, 0xfe, 0x62]); await fs.writeFile(a, "\ufeffone\r\ntwo\n"); await fs.writeFile(b, odd); await fs.writeFile(e, ""); await n.make("pg1342", WORDS);
  const x = await n.put(a), y = await n.put(b), z = await n.put(e); assert.deepEqual([x.kind, y.kind, z.kind], ["note", "paper", "box"]); assert.equal((await fs.readdir(n.dir)).length, 4);
  assert.equal(await fs.readFile(await n.takeOut(x.id, root), "utf8"), "\ufeffone\r\ntwo\n"); assert.ok((await fs.readFile(await n.takeOut(y.id, root))).equals(odd)); assert.equal((await fs.readFile(await n.takeOut(z.id, root))).length, 0);
});
test("if it cannot be put away the original stays", async (t) => {
  const { root, n } = await fresh(t), f = path.join(root, "a.pdf"); await fs.writeFile(f, "x"); await n.make("pg1342", WORDS); await fs.mkdir(path.join(root, "d")); await fs.symlink(f, path.join(root, "l"));
  await assert.rejects(n.put(path.join(root, "d")), /folder/); await assert.rejects(n.put(path.join(root, "l")), /points/); await assert.rejects(n.put(path.join(root, "nope")), /not there/); await assert.rejects(n.put(n.lockFile), /already/);
  await fs.rm(n.listFile); await fs.mkdir(n.listFile); await assert.rejects(n.put(f)); assert.equal(await fs.readFile(f, "utf8"), "x"); assert.equal(n.list().length, 0); assert.deepEqual((await fs.readdir(n.dir)).sort(), ["leaves", "spine"]);
});
test("shutting it in the middle loses nothing", async (t) => {
  const { root, n, again } = await fresh(t); await n.make("pg1342", WORDS); const f = path.join(root, "big.mp4"), data = crypto.randomBytes(9e6); await fs.writeFile(f, data); const p = n.put(f); await new Promise((r) => setTimeout(r, 4)); const l = n.lock(); const i = await p; await l;
  const m = again(); assert.equal(await m.open(WORDS), true); assert.ok((await m.view(i.id)).data.equals(data));
});
test("a changed file is noticed", async (t) => {
  const { root, n } = await fresh(t), f = path.join(root, "a.png"); await fs.writeFile(f, "picture"); await n.make("pg1342", WORDS); const i = await n.put(f), at = path.join(n.dir, i.id), b = await fs.readFile(at); b[14] ^= 1; await fs.writeFile(at, b);
  await assert.rejects(n.view(i.id)); await assert.rejects(n.takeOut(i.id, root)); assert.equal(n.list().length, 1); assert.deepEqual((await fs.readdir(root)).filter((x) => x !== ".bindery"), []);
});
test("rewriting, renaming, destroying, and many at once", async (t) => {
  const { n, again } = await fresh(t); await n.make("pg1342", WORDS); const a = await n.write("one\nmore"); assert.equal(a.title, "one"); await n.rewrite(a.id, "two"); assert.equal((await n.rename(a.id, "../x")).name, "x.txt"); await Promise.all(Array.from({ length: 12 }, (_, i) => n.write("n" + i))); await n.remove(a.id); await n.lock();
  const m = again(); await m.open(WORDS); assert.equal(m.list().length, 12); for (const id of ["../spine", "spine", null, a.id]) assert.throws(() => m.read(id), /not in here/);
});
test("its small pictures and its name among the recent files go too, and nobody else's", async (t) => {
  const { root } = await fresh(t), env = { XDG_CACHE_HOME: path.join(root, "c"), XDG_DATA_HOME: path.join(root, "d") }, file = "/home/me/Bob & Al's caf\u00e9 [1].png", uri = "file:///home/me/Bob%20&%20Al's%20caf%C3%A9%20%5B1%5D.png"; assert.equal(address(file), uri);
  const md5 = crypto.createHash("md5").update(uri).digest("hex") + ".png", at = ["normal", "x-large", "fail/gnome"].map((d) => path.join(env.XDG_CACHE_HOME, "thumbnails", d)); for (const d of at) { await fs.mkdir(d, { recursive: true }); await fs.writeFile(path.join(d, md5), "x"); await fs.writeFile(path.join(d, "other.png"), "x"); }
  const mark = (h) => `  <bookmark href="${h}" added="2026-01-01">\n    <info><metadata/></info>\n  </bookmark>\n`, list = path.join(env.XDG_DATA_HOME, "recently-used.xbel"); await fs.mkdir(env.XDG_DATA_HOME); await fs.writeFile(list, `<xbel>\n${mark("file:///a.txt")}${mark("file:///home/me/Bob%20&amp;%20Al&apos;s%20caf%C3%A9%20%5B1%5D.png")}${mark("file:///z.txt")}</xbel>`);
  await forget(file, { env, home: root, platform: "linux" }); for (const d of at) assert.deepEqual(await fs.readdir(d), ["other.png"]); assert.equal(await fs.readFile(list, "utf8"), `<xbel>\n${mark("file:///a.txt")}${mark("file:///z.txt")}</xbel>`);
});
