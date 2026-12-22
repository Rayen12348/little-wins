"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), path = require("node:path"), os = require("node:os");
const { Drawers, web, tame } = require("../drawers.js");
async function fresh(t) { const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-drawers-")); t.after(() => fs.rm(root, { recursive: true, force: true })); const gone = []; return { root, gone, d: new Drawers(root, async (f) => { gone.push(path.basename(f)); await fs.rm(f, { recursive: true }); }) }; }

test("three drawers, empty and named, before anything is on disk", async (t) => {
  const { d } = await fresh(t), l = await d.list(); assert.deepEqual(l.map((x) => [x.n, x.things.length]), [[1, 0], [2, 0], [3, 0]]); assert.ok(l.every((x) => x.name));
  assert.equal(await d.name(2, "  the   bills "), "the bills"); assert.equal((await d.list())[1].name, "the bills"); assert.equal(await d.name(2, ""), "papers");
});
test("a file goes in as a copy, never over another, and lies where it was put", async (t) => {
  const { root, d } = await fresh(t), f = path.join(root, "cat.png"); await fs.writeFile(f, "one");
  const a = await d.put(1, f, { x: 0.5, y: -0.25, r: 0.1 }), b = await d.put(1, f, { x: 9, y: NaN });
  assert.equal(a.id, "1/cat.png"); assert.equal(a.kind, "picture"); assert.deepEqual([a.x, a.y, a.r], [0.5, -0.25, 0.1]); assert.equal(b.id, "1/cat (2).png"); assert.equal(b.x, 1); assert.equal(b.y, null); assert.ok(b.z > a.z);
  assert.equal(await fs.readFile(f, "utf8"), "one"); await assert.rejects(d.put(1, root), /folder/); await assert.rejects(d.put(4, f), /no such drawer/);
});
test("words become a slip, an address becomes a tag", async (t) => {
  const { root, d } = await fresh(t), s = await d.write(3, "milk\nand: honey?"), l = await d.write(3, " https://www.example.com/a_page?q=1 ");
  assert.equal(s.kind, "note"); assert.equal(s.text, "milk\nand: honey?"); assert.equal(s.name, "milk and honey.txt"); assert.equal(l.kind, "link"); assert.equal(l.url, "https://www.example.com/a_page?q=1"); assert.match(l.name, /^example\.com a page\.url$/);
  await d.rewrite(s.id, "tea"); assert.equal(await d.read(s.id), "tea"); await assert.rejects(d.write(3, "  "), /nothing/); await assert.rejects(d.read(l.id), /not a slip/);
  await fs.writeFile(path.join(root, "drawers/3/bad.url"), "URL=javascript:alert(1)"); assert.equal((await d.one("3/bad.url")).url, null); assert.equal((await d.one("3/bad.url")).kind, "box");
  assert.equal(web("file:///etc/passwd"), null); assert.equal(web("https://a b"), null);
});
test("files put in the folder by hand are in the drawer too", async (t) => {
  const { root, d } = await fresh(t); await fs.mkdir(path.join(root, "drawers/2/stuff"), { recursive: true }); for (const f of ["a.pdf", "b.mp3", "c.zip", ".hidden"]) await fs.writeFile(path.join(root, "drawers/2", f), "x");
  assert.deepEqual((await d.list())[1].things.map((x) => [x.name, x.kind]).sort(), [["a.pdf", "paper"], ["b.mp3", "music"], ["c.zip", "box"], ["stuff", "box"]]);
});
test("moving, renaming and throwing away", async (t) => {
  const { gone, d } = await fresh(t), s = await d.write(1, "ring", { x: 0.2, y: 0.2 }), r = await d.rename(s.id, "grandma's/ring"); assert.equal(r.id, "1/grandma's ring.txt"); assert.equal(r.x, 0.2);
  await d.write(2, "grandma's ring"); const m = await d.move(r.id, 2); assert.equal(m.id, "2/grandma's ring (2).txt"); assert.equal(m.x, null); assert.equal((await d.list())[0].things.length, 0);
  await d.take(m.id); assert.deepEqual(gone, ["grandma's ring (2).txt"]); await assert.rejects(d.take(m.id), /not in the drawer/);
});
test("no way out of the drawers", async (t) => {
  const { d } = await fresh(t); for (const id of ["1/../../x", "../1", "9/x", "1/.ssh", "1/a/b", "1/a\\b", "", null]) assert.throws(() => d.path(id)); assert.equal(tame("../..\\x"), "x"); assert.equal(d.type("1/x.html"), null);
});
test("many at once do not trip over each other", async (t) => {
  const { d } = await fresh(t); await Promise.all(Array.from({ length: 20 }, () => d.write(1, "same", { x: 0, y: 0 }))); const l = (await d.list())[0].things; assert.equal(l.length, 20); assert.equal(new Set(l.map((x) => x.z)).size, 20);
});
