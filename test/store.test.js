"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const { Store } = require("../store.js"), { parse } = require("../args.js");

async function fresh(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const trashed = [];
  const make = () => new Store(path.join(root, "wins"), async (f) => { trashed.push(f); await fs.rm(f); });
  return { root, trashed, make };
}
const png = Buffer.from("not really a png");

test("wins survive a restart, in date order", async (t) => {
  const { make } = await fresh(t), s = make();
  assert.deepEqual(await s.list(), []);
  await s.add({ text: "new", createdAt: "2026-05-02T10:00:00Z" });
  await s.add({ text: "old", png, width: 10, height: 5, createdAt: "2025-01-02T10:00:00Z", star: true });
  const back = await make().list();
  assert.deepEqual(back.map((w) => w.text), ["old", "new"]);
  assert.equal(back[0].star, true); assert.equal(back[0].width, 10); assert.equal(back[0].kind, "screenshot");
});
test("notes, stars and days can be changed; nothing else can", async (t) => {
  const { make } = await fresh(t), s = make(), w = await s.add({ text: "a" });
  await s.update(w.id, { text: "b", star: true, id: "x", image: "../../etc/passwd" });
  await s.update(w.id, { createdAt: "2024-02-29T12:00:00Z" });
  const [r] = await make().list();
  assert.equal(r.text, "b"); assert.equal(r.star, true); assert.equal(r.id, w.id); assert.equal(r.image, null);
  assert.equal(r.createdAt, "2024-02-29T12:00:00.000Z");
  await assert.rejects(s.update(w.id, { createdAt: "nonsense" }));
  await assert.rejects(s.update("nope", { text: "x" }));
});
test("removing sends both files to the trash", async (t) => {
  const { make, trashed } = await fresh(t), s = make(), w = await s.add({ png, text: "" });
  await s.remove(w.id);
  assert.equal(trashed.length, 2); assert.deepEqual(await make().list(), []);
});
test("a win that cannot be trashed is kept", async (t) => {
  const { make } = await fresh(t), s = make(), w = await s.add({ text: "a" });
  s.trash = async () => { throw new Error("no trash"); };
  await assert.rejects(s.remove(w.id));
  assert.equal(s.all().length, 1);
});
test("broken files and paths out of the folder are ignored", async (t) => {
  const { make, root } = await fresh(t), dir = path.join(root, "wins", "2026-01");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "a.json"), "{");
  await fs.writeFile(path.join(dir, "b.json"), JSON.stringify({ id: "b", createdAt: "2026-01-01", image: "../../secret.png" }));
  assert.deepEqual(await make().list(), []);
});
test("empty wins are refused", async (t) => {
  const { make } = await fresh(t);
  await assert.rejects(make().add({ text: "  " }));
});
test("hasToday looks at the local day", async (t) => {
  const { make } = await fresh(t), s = make(), now = new Date(2026, 5, 10, 21);
  await s.add({ text: "a", createdAt: new Date(2026, 5, 9, 23, 59) });
  assert.equal(s.hasToday(now), false);
  await s.add({ text: "b", createdAt: new Date(2026, 5, 10, 0, 1) });
  assert.equal(s.hasToday(now), true);
});
test("markdown export: a note a month with its pictures", async (t) => {
  const { make, root } = await fresh(t), s = make();
  await s.add({ text: "ran 5k", createdAt: new Date(2026, 2, 3, 9), star: true });
  await s.add({ text: "", png, createdAt: new Date(2026, 3, 1, 9) });
  const r = await s.exportMarkdown(root), md = await fs.readFile(path.join(r.folder, "2026-03.md"), "utf8");
  assert.equal(r.months, 2); assert.match(md, /# March 2026\n\n## .*3.*\n\n⭐ ran 5k/);
  assert.equal((await fs.readdir(path.join(r.folder, "pictures"))).length, 1);
});
test("command line", () => {
  assert.deepEqual(parse([], "/x"), { cmd: "open", files: [] });
  assert.equal(parse(["--write"], "/x").cmd, "write");
  assert.deepEqual(parse(["--add", "hi there"], "/x"), { cmd: "add", files: [], text: "hi there" });
  assert.deepEqual(parse(["a.PNG", "notes.txt"], "/x"), { cmd: "files", files: [path.resolve("/x", "a.PNG")] });
});
