"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), path = require("node:path"), os = require("node:os");
const { execFileSync } = require("node:child_process");
const { Albums, readSearch, explain } = require("../albums.js");

async function fresh(t, opt) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lw-albums-"));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return { root, a: new Albums(root, (f) => fs.rm(f, { recursive: true }), path.join(root, "tmp"), opt) };
}
// a stand-in for yt-dlp: lists two tracks; "downloads" one slowly, in pieces
async function fake(root) {
  const f = path.join(root, "yt.cjs");
  await fs.writeFile(f, `#!/usr/bin/env node
const a = process.argv.slice(2), fs = require("node:fs"), url = a.at(-1);
if (a.includes("-J")) { console.log(JSON.stringify({ title: "Album - X", entries: [{ id: "aaaaaaaaaaa", title: "One", duration: 100 }, { id: "bbbbbbbbbbb", title: "Two", duration: 50.4 }, { id: "bad id" }] })); process.exit(0); }
if (url.includes("bbbbbbbbbbb")) { console.error("ERROR: Sign in to confirm you're not a bot"); process.exit(1); }
const out = a[a.indexOf("-o") + 1]; console.log("400000 webm"); let n = 0;
const go = () => { fs.appendFileSync(out, Buffer.alloc(100000, n)); if (++n < 4) setTimeout(go, 60); }; go();`, { mode: 0o755 });
  return f;
}
const LIST = "OLAK5uy_kQdrECE-ozwNQzDlLQT2vsgVQp8DfHElE";

test("search results: only real albums, with what is needed to add one", () => {
  const row = (title, sub, playlistId) => ({ musicResponsiveListItemRenderer: { flexColumns: [title, sub].map((x) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: x.map((text) => ({ text })) } } })),
    overlay: { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: { watchPlaylistEndpoint: { playlistId } } } } } }, thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: "s" }, { url: "big" }] } } } } });
  const r = readSearch({ a: [row(["Kind Of Blue"], ["Album", " \u2022 ", "Miles Davis", " \u2022 ", "1959"], LIST), row(["A playlist"], ["x"], "PL123")] });
  assert.deepEqual(r, [{ playlist: LIST, title: "Kind Of Blue", artist: "Miles Davis", kind: "Album", year: "1959", thumb: "big" }]);
});
test("adding, listing again, no doubles, removing", async (t) => {
  const { root, a } = await fresh(t); a.ytdlp = process.execPath; a.before = [await fake(root)];
  const x = await a.add({ playlist: LIST, title: "X", artist: "Y", year: "1959", thumb: "https://evil.example/x.jpg" });
  assert.deepEqual(x.tracks, [{ title: "One", seconds: 100 }, { title: "Two", seconds: 50 }]); assert.equal(x.cover, false);
  await assert.rejects(a.add({ playlist: LIST }), /already/); await assert.rejects(a.add({ playlist: "--exec=x" }), /not an album/);
  assert.deepEqual(await new Albums(root, null, "").list(), [x]);
  assert.equal(a.coverPath("../../etc"), null);
  await a.remove(x.id); assert.deepEqual(await a.list(), []);
});
test("a track plays while it is still arriving, and can be asked for from the middle", async (t) => {
  const { root, a } = await fresh(t); a.ytdlp = process.execPath; a.before = [await fake(root)];
  const x = await a.add({ playlist: LIST, title: "X" });
  const r = await a.respond(x.id, 0, "bytes=150000-");
  assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), "bytes 150000-399999/400000"); assert.equal(a.jobs.get("aaaaaaaaaaa").done, false);
  const b = Buffer.from(await r.arrayBuffer()); assert.equal(b.length, 250000); assert.equal(b[0], 1); assert.equal(b.at(-1), 3);
  assert.equal((await a.respond(x.id, 0, "bytes=400000-")).status, 416); assert.equal((await a.respond(x.id, 9)).status, 404);
  const no = await a.respond(x.id, 1); assert.equal(no.status, 502); assert.match(await no.text(), /asking for a rest/);
  a.close(); await assert.rejects(fs.stat(a.tmp));
});
test("the track the needle is on goes before one fetched ahead", async (t) => {
  const { root, a } = await fresh(t); a.ytdlp = process.execPath; a.before = [await fake(root)];
  const x = await a.add({ playlist: LIST, title: "X" });
  a.all.get(x.id).tracks.push({ title: "Three", seconds: 9, video: "ccccccccccc" });
  a.fetch(x.id, 0); const r = await a.respond(x.id, 2); assert.equal((await r.arrayBuffer()).byteLength, 400000);
  assert.equal(a.jobs.get("aaaaaaaaaaa").done, false); await a.jobs.get("aaaaaaaaaaa").ready; a.close();
});
test("a folder of music, with its tags and its order", async (t) => {
  const { root, a } = await fresh(t), dir = path.join(root, "My Album"); await fs.mkdir(dir);
  for (const [n, title, k] of [["b.ogg", "First", 1], ["a.ogg", "Second", 2]]) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=duration=2", "-metadata", `title=${title}`, "-metadata", `track=${k}`, "-metadata", "artist=Me", "-metadata", "date=1971-02-03", path.join(dir, n)]);
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=900x900", "-frames:v", "1", path.join(dir, "cover.png")]);
  const x = await a.addFolder(dir);
  assert.deepEqual([x.title, x.artist, x.year, x.cover, x.tracks.map((q) => q.title)], ["My Album", "Me", "1971", true, ["First", "Second"]]);
  assert.equal((await a.respond(x.id, 0, "bytes=0-3")).headers.get("content-type"), "audio/ogg");
  await fs.mkdir(path.join(root, "none")); await assert.rejects(a.addFolder(path.join(root, "none")), /no music/);
});
test("trouble is explained", () => { assert.match(explain({ code: "ENOENT" }), /yt-dlp/); assert.match(explain({ said: "Video unavailable" }), /not available/); });
