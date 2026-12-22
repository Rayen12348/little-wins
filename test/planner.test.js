"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const { Planner, noteToText, textToNote } = require("../planner.js"), { dayKey } = require("../store.js"), { parse } = require("../args.js");
const now = dayKey(new Date());

async function fresh(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-plan-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, make: () => new Planner(root, (f) => fs.rm(f)) };
}
test("notes survive a restart, odd titles and all", async (t) => {
  const { make } = await fresh(t), p = make(), body = "---\nnot a header\n---\n\n- [ ] milk\n";
  const n = await p.addNote({ title: 'a "quoted": title', body, pinned: true });
  await p.updateNote(n.id, { body: body + "more" });
  const [r] = await make().listNotes();
  assert.equal(r.title, 'a "quoted": title'); assert.equal(r.body, body + "more"); assert.equal(r.pinned, true);
  await p.removeNote(n.id); assert.deepEqual(await make().listNotes(), []);
});
test("a note edited by hand still reads", () => {
  const n = textToNote("---\r\nid: abcd1234\r\ntitle: plain: words\r\n---\r\nhi"); assert.equal(n.title, "plain: words"); assert.equal(n.body, "hi");
  assert.equal(textToNote("just text"), null);
  assert.equal(textToNote("---\nid: ../../x\n---\n"), null);
  assert.equal(textToNote(noteToText({ id: "abcd", title: "", createdAt: now, updatedAt: now, body: "" })).body, "");
});
test("many changes at once all land", async (t) => {
  const { make } = await fresh(t), p = make();
  await Promise.all(Array.from({ length: 12 }, (_, i) => p.addTodo("todo " + i)));
  assert.equal((await make().plan()).todos.length, 12);
});
test("habits: tick, untick, no future, room for 14", async (t) => {
  const { make } = await fresh(t), p = make(), id = (await p.addHabit("Read", 7)).habits[0].id;
  assert.equal((await p.tick(id, now, true)).habits[0].days[now], 1);
  assert.equal((await p.tick(id, now, false)).habits[0].days[now], undefined);
  await assert.rejects(p.tick(id, "2999-01-01", true)); await assert.rejects(p.tick(id, "2026-02-31", true)); await assert.rejects(p.tick(id, "__proto__", true));
  for (let i = 0; i < 13; i++) await p.addHabit("h" + i, 3);
  await assert.rejects(p.addHabit("one more"));
  await p.editHabit(id, { archived: true }); await p.addHabit("fits now"); await assert.rejects(p.editHabit(id, { archived: false }));
});
test("tick by name, and what is still open", async (t) => {
  const { make } = await fresh(t), p = make();
  await p.addHabit("Read a book", 7); await p.addHabit("Gym", 3); await p.addTodo("x");
  assert.deepEqual(await p.open(), { habits: 1, todos: 1 });
  assert.equal(await p.tickByName("read"), "Read a book"); assert.equal((await p.open()).habits, 0);
  await assert.rejects(p.tickByName("nope")); await assert.rejects(p.tickByName(""));
});
test("a broken planner file is never written over", async (t) => {
  const { make, root } = await fresh(t), f = path.join(root, "planner.json");
  await fs.writeFile(f, "{ half");
  await assert.rejects(make().addTodo("x")); assert.equal(await fs.readFile(f, "utf8"), "{ half");
});
test("a backup restores into an empty diary, and twice changes nothing", async (t) => {
  const a = (await fresh(t)).make(), b = (await fresh(t)).make();
  const id = (await a.addHabit("Read")).habits[0].id;
  await a.tick(id, now, true); await a.mood(now, 4); await a.addTodo("x"); await a.addNote({ title: "n", body: "b" });
  const data = JSON.parse(JSON.stringify(await a.backup()));
  await b.merge(data); await b.merge(data);
  assert.deepEqual(await b.backup(), data);
  await b.merge({ notes: "junk", plan: { habits: 5, moods: { x: 9 } } }); assert.deepEqual(await b.backup(), data);
});
test("markdown export", async (t) => {
  const { make, root } = await fresh(t), p = make(), out = path.join(root, "out"); await fs.mkdir(out);
  await p.addNote({ title: "a/b", body: "1" }); await p.addNote({ title: "a/b", body: "2" });
  const id = (await p.addHabit("Read")).habits[0].id; await p.tick(id, "2026-03-05", true); await p.tick(id, "2026-03-01", true);
  await p.exportMarkdown(out);
  assert.deepEqual((await fs.readdir(path.join(out, "notes"))).sort(), ["a b 2.md", "a b.md"]);
  assert.match(await fs.readFile(path.join(out, "Habits.md"), "utf8"), /## March 2026\n\n- \*\*Read\*\* \(2\): 1, 5/);
});
test("streaks", async () => {
  const { streak, best, monday, shift } = await import("../app/js/days.js");
  const on = (...k) => Object.fromEntries(k.map((x) => [x, 1])), wed = "2026-12-23";
  assert.equal(monday(wed), "2026-12-21"); assert.equal(monday("2026-12-27"), "2026-12-21"); assert.equal(shift("2026-03-01", -1), "2026-02-28");
  assert.equal(streak({ goal: 7, days: on("2026-12-21", "2026-12-22") }, wed).n, 2);
  assert.equal(streak({ goal: 7, days: on("2026-12-21", "2026-12-22", wed) }, wed).n, 3);
  assert.equal(streak({ goal: 7, days: on("2026-12-21") }, wed).n, 0);
  assert.deepEqual(streak({ goal: 2, days: on("2026-12-14", "2026-12-20", "2026-12-08", "2026-12-09", wed) }, wed), { n: 2, unit: "week" });
  assert.equal(best({ days: on("2026-10-24", "2026-10-25", "2026-10-26", "2026-12-01") }), 3);
});
test("new commands", () => {
  assert.deepEqual(parse(["--todo", "buy milk"], "/"), { cmd: "todo", files: [], text: "buy milk" });
  assert.equal(parse(["--note", "x"], "/").text, "x"); assert.equal(parse(["--habits"], "/").cmd, "habits");
});
test("what was removed can be put back where it was", async (t) => {
  const p = (await fresh(t)).make();
  for (const x of ["a", "b", "c"]) await p.addTodo(x);
  const before = await p.plan(), b = before.todos[1];
  await p.removeTodo(b.id); await p.putTodo(b, 1); await p.putTodo(b, 0); assert.deepEqual(await p.plan(), before);
  await p.addHabit("Read"); const h = (await p.addHabit("Run")).habits[0]; await p.tick(h.id, now, true);
  const full = await p.plan(); await p.removeHabit(h.id); await p.putHabit(full.habits[0], 0); assert.deepEqual(await p.plan(), full);
  const n = await p.addNote({ title: "t", body: "x" }), all = await p.listNotes();
  await p.removeNote(n.id); await p.addNote(n); assert.deepEqual(await p.listNotes(), all);
});
test("what the ticks say", async () => {
  const { weekly, bestWeekday, moodWith, shift, date } = await import("../app/js/days.js");
  const wed = "2026-12-23", days = {}, moods = {};
  for (let i = 0; i < 60; i++) { const k = shift(wed, -i), d = date(k).getDay(); if (d === 2 || i % 3 === 0) days[k] = 1; moods[k] = days[k] ? 4 : 3; }
  const h = { name: "Gym", goal: 7, days, createdAt: "2026-10-25T12:00:00.000Z" };
  assert.equal(bestWeekday([h], wed).day, 2);
  assert.equal(bestWeekday([{ ...h, days: { [wed]: 1 }, createdAt: wed + "T12:00:00.000Z" }], wed), null);
  const m = moodWith([h], moods); assert.equal(m.on, 4); assert.equal(m.off, 3); assert.equal(moodWith([h], { [wed]: 5 }), null);
  const w = weekly([{ goal: 2, createdAt: "2026-12-15T12:00:00.000Z", days: { "2026-12-15": 1, "2026-12-16": 1, "2026-12-17": 1 } }], 3, wed);
  assert.deepEqual(w.map((x) => [x.week, x.share]), [["2026-12-07", null], ["2026-12-14", 1], ["2026-12-21", 0]]);
});
