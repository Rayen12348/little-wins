// The record collection: <root>/albums/<id>/album.json and cover.jpg. Two kinds of album:
//   "ytmusic"  found on YouTube Music (the catalogue Metrolist plays from). Only its track list and cover are kept;
//              a track is fetched by yt-dlp when it is played, into a temporary folder that is emptied on quit.
//   "folder"   a folder of music on this computer, played where it is.
"use strict";
const fs = require("node:fs"), fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn, execFile } = require("node:child_process");
const { writeSafe } = require("./store.js");

const API = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
const ONLY_ALBUMS = "EgWKAQIYAWoKEAkQChAFEAMQBA==";
const COVER_HOSTS = /^https:\/\/(yt3\.googleusercontent\.com|yt3\.ggpht\.com|lh3\.googleusercontent\.com|i\.ytimg\.com)\//;
const AUDIO = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|webm)$/i;
const TYPE = { mp3: "audio/mpeg", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", webm: "audio/webm" };
const isId = (v) => typeof v === "string" && /^[a-z0-9]{6,40}$/.test(v);
const line = (t, n = 200) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args, opt = {}) => new Promise((ok, bad) => execFile(cmd, args, { maxBuffer: 64 << 20, timeout: 60000, ...opt }, (e, out, err) => (e ? bad(Object.assign(e, { said: String(err) })) : ok(out))));

function* walk(o) {
  if (!o || typeof o !== "object") return;
  if (o.musicResponsiveListItemRenderer) yield o.musicResponsiveListItemRenderer;
  for (const v of Object.values(o)) yield* walk(v);
}
function readSearch(data) {
  const out = [];
  for (const r of walk(data)) {
    const col = (i) => (r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x) => x.text);
    const playlist = r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchPlaylistEndpoint?.playlistId;
    const thumbs = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [], title = col(0).join("");
    if (!title || !/^OLAK5uy_[\w-]{20,60}$/.test(playlist || "")) continue;
    const parts = col(1).join("").split(" \u2022 "), year = parts.find((p) => /^\d{4}$/.test(p)) || "";
    out.push({ playlist, title: line(title), artist: line(parts.filter((p) => p !== year && !/^(Album|EP|Single)$/.test(p)).join(", ")), kind: parts[0] || "Album", year, thumb: thumbs.at(-1)?.url || null });
  }
  return out;
}
// How to get a helper program on this system.
const how = (name) => ({ darwin: ` (brew install ${name})`, win32: ` (winget install ${{ ffmpeg: "Gyan.FFmpeg", "yt-dlp": "yt-dlp.yt-dlp" }[name]})` })[process.platform] ?? " (install it with your package manager)";
// What went wrong, in words that help.
function explain(e) {
  const s = `${e.said || ""} ${e.message || ""}`;
  if (e.code === "ENOENT") return "playing from YouTube Music needs yt-dlp" + how("yt-dlp");
  if (/not a bot|Sign in to confirm/i.test(s)) return "YouTube is asking for a rest before it plays more. Try again in a while";
  if (/getaddrinfo|ENOTFOUND|resolve|network|fetch failed|timed out/i.test(s)) return "there is no connection to YouTube Music right now";
  if (/unavailable|not available|private/i.test(s)) return "that track is not available here";
  return "that track would not load";
}

class Albums {
  constructor(root, trash, tmp, { ytdlp = fs.existsSync("/usr/bin/yt-dlp") ? "/usr/bin/yt-dlp" : "yt-dlp", before = [], get = fetch } = {}) {
    this.dir = path.join(root, "albums"); this.trash = trash; this.tmp = tmp; this.ytdlp = ytdlp; this.before = before;            // what goes in front of its own arguments: only the tests need that
    this.get = get;
    this.all = new Map();
    this.jobs = new Map(); this.line = []; this.now = null;             // tracks being fetched, one at a time
  }
  // ---------------------------------------------------------------- the collection
  async list() {
    let names = [];
    try { names = await fsp.readdir(this.dir); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.all.clear();
    for (const id of names) if (isId(id)) try {
      const a = JSON.parse(await fsp.readFile(path.join(this.dir, id, "album.json"), "utf8"));
      if (Array.isArray(a.tracks) && a.tracks.length) this.all.set(id, { ...a, id });
    } catch { /* not an album */ }
    return [...this.all.values()].sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1)).map((a) => this.#shown(a));
  }
  #shown(a) { return { id: a.id, source: a.source, title: a.title, artist: a.artist, year: a.year, addedAt: a.addedAt, playlist: a.playlist, cover: !!a.cover, tracks: a.tracks.map((t) => ({ title: t.title, seconds: t.seconds })) }; }
  async #keep(a, cover) {
    a.id = Date.now().toString(36) + crypto.randomBytes(4).toString("hex"); a.addedAt = new Date().toISOString(); a.cover = !!cover;
    const dir = path.join(this.dir, a.id);
    await fsp.mkdir(dir, { recursive: true });
    if (cover) await fsp.writeFile(path.join(dir, "cover.jpg"), cover);
    await writeSafe(path.join(dir, "album.json"), JSON.stringify(a, null, 1));
    this.all.set(a.id, a);
    return this.#shown(a);
  }
  async remove(id) { if (!this.all.has(id)) return; await this.trash(path.join(this.dir, id)); this.all.delete(id); }
  coverPath(id) { return isId(id) && this.all.get(id)?.cover ? path.join(this.dir, id, "cover.jpg") : null; }

  async search(q) {
    const query = line(q, 100);
    if (!query) return [];
    try {
      const r = await this.get(API, { method: "POST", headers: { "content-type": "application/json", origin: "https://music.youtube.com" }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20250310.01.00", hl: "en" } }, query, params: ONLY_ALBUMS }) });
      if (!r.ok) throw new Error("YouTube Music answered " + r.status);
      return readSearch(await r.json()).slice(0, 18);
    } catch (e) { throw new Error(/answered/.test(e.message) ? e.message : "there is no connection to YouTube Music right now"); }
  }
  async picture(url) {
    if (!COVER_HOSTS.test(url || "")) return null;
    const r = await this.get(url, { signal: AbortSignal.timeout(15000) });
    return r.ok && /^image\//.test(r.headers.get("content-type") || "") ? Buffer.from(await r.arrayBuffer()) : null;
  }
  async add({ playlist, title, artist, year, thumb }) {
    if (!/^OLAK5uy_[\w-]{20,60}$/.test(playlist || "")) throw new Error("that is not an album");
    for (const a of this.all.values()) if (a.playlist === playlist) throw new Error("that one is already in your crate");
    let d;
    try { d = JSON.parse(await run(this.ytdlp, [...this.before, "--ignore-config", "--no-warnings", "-J", "--flat-playlist", "--", `https://music.youtube.com/playlist?list=${playlist}`])); }
    catch (e) { throw new Error(explain(e)); }
    const tracks = (d.entries || []).filter((e) => /^[\w-]{11}$/.test(e?.id || "")).map((e) => ({ title: line(e.title) || "untitled", seconds: Math.round(e.duration) || 210, video: e.id }));
    if (!tracks.length) throw new Error("there is nothing to play on that album");
    return this.#keep({ source: "ytmusic", title: line(title) || line(d.title).replace(/^Album - /, ""), artist: line(artist), year: line(year, 4), playlist, tracks }, await this.picture(thumb).catch(() => null));
  }
  async addFolder(dir) {
    const names = (await fsp.readdir(dir, { withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name), found = [];
    for (const name of names.filter((n) => AUDIO.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).slice(0, 120)) {
      const file = path.join(dir, name);
      let tags = {}, seconds = 0;
      try {
        const p = JSON.parse(await run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]));
        for (const t of [p.streams?.find((s) => s.codec_type === "audio")?.tags, p.format?.tags]) for (const [k, v] of Object.entries(t || {})) tags[k.toLowerCase()] = v;
        seconds = Math.round(+p.format?.duration || 0);
      } catch (e) { if (e.code === "ENOENT") throw new Error("reading music files needs ffmpeg" + how("ffmpeg")); continue; }
      if (seconds) found.push({ file, seconds, title: line(tags.title) || line(name.replace(AUDIO, "").replace(/^\d+[\s._-]+/, "")), n: (parseInt(tags.disc, 10) || 1) * 1000 + (parseInt(tags.track, 10) || 0), tags });
    }
    if (!found.length) throw new Error("there is no music in that folder");
    if (found.every((t) => t.n % 1000)) found.sort((a, b) => a.n - b.n);
    const t = found[0].tags, pic = names.find((n) => /^(cover|folder|front|album)\.(jpe?g|png|webp)$/i.test(n)) || names.find((n) => /\.(jpe?g|png|webp)$/i.test(n));
    let cover = null;
    try { cover = await run("ffmpeg", ["-v", "error", "-i", pic ? path.join(dir, pic) : found[0].file, "-an", "-frames:v", "1", "-vf", "scale='min(800,iw)':-2", "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "-"], { encoding: "buffer" }); } catch { /* no picture in it */ }
    return this.#keep({ source: "folder", title: line(t.album) || path.basename(dir), artist: line(t.album_artist || t.artist), year: (String(t.date || t.year || "").match(/\d{4}/) || [""])[0], folder: dir,
      tracks: found.map(({ title, seconds, file }) => ({ title, seconds, file })) }, cover?.length ? cover : null);
  }

  // ---------------------------------------------------------------- fetching a track
  // wanted: the needle is waiting for it, so it goes before anything being fetched ahead of time.
  fetch(id, i, wanted = false) {
    const t = this.all.get(id)?.tracks[i];
    if (!t) return null;
    if (t.file) return { file: t.file, ext: path.extname(t.file).slice(1).toLowerCase(), done: true, get size() { return fs.statSync(t.file).size; }, ready: Promise.resolve() };
    const key = t.video;
    let j = this.jobs.get(key);
    if (!j || j.error) {
      j = { key, file: path.join(this.tmp, key), ext: "webm", size: 0, done: false, error: null };
      j.ready = new Promise((r) => { j.go = r; });
      this.jobs.set(key, j); this.line.push(j);
    }
    if (wanted && !j.done && this.now !== j) {
      this.line = [j, ...this.line.filter((x) => x !== j)];
      if (this.now) { const n = this.now; n.stopped = true; n.child?.kill(); }          // it goes back in the line, after this one
    }
    this.#next();
    return j;
  }
  #next() {
    if (this.now || !this.line.length) return;
    const j = (this.now = this.line.shift());
    fs.mkdirSync(this.tmp, { recursive: true });
    fs.rmSync(j.file, { force: true });
    let err = "";
    j.stopped = false;
    const c = (j.child = spawn(this.ytdlp, [...this.before, "--ignore-config", "--no-warnings", "--no-playlist", "--no-part", "--no-mtime", "--fixup", "never", "--no-simulate", "--print", "before_dl:%(filesize)s %(ext)s",
      "-f", "bestaudio[ext=webm]/bestaudio", "-o", j.file, "--", `https://music.youtube.com/watch?v=${j.key}`], { stdio: ["ignore", "pipe", "pipe"] }));
    c.stdout.on("data", (b) => { const m = /^(\d+|NA) (\w+)/m.exec(String(b)); if (m) { j.ext = m[2]; if (+m[1]) { j.size = +m[1]; j.go(); } } });
    c.stderr.on("data", (b) => { err += b; });
    let over = false;
    const end = (e, code) => {
      if (over) return; over = true;
      this.now = null; j.child = null;
      if (j.stopped) this.line.push(j);
      else if (e || code) { j.error = explain(e || { said: err }); j.go(); }
      else { try { j.size = fs.statSync(j.file).size; j.done = true; this.#tidy(); } catch { j.error = "that track would not load"; } j.go(); }
      this.#next();
    };
    c.on("error", (e) => end(e)); c.on("close", (code) => end(null, code));
  }
  #tidy() {                                            // the last dozen tracks are enough
    const done = [...this.jobs.values()].filter((j) => j.done);
    for (const j of done.slice(0, Math.max(0, done.length - 12))) { this.jobs.delete(j.key); fs.rm(j.file, { force: true }, () => {}); }
  }
  close() { this.line = []; if (this.now) { this.now.stopped = true; this.now.child?.kill(); } fs.rmSync(this.tmp, { recursive: true, force: true }); }

  // A track as the page's <audio> asks for it, piece by piece, while it may still be arriving.
  async respond(id, i, range) {
    const j = this.fetch(id, i, true);
    if (!j) return new Response("not found", { status: 404 });
    await j.ready;
    if (j.error) return new Response(j.error, { status: 502, statusText: "not loaded" });
    const total = j.size, m = /^bytes=(\d+)-(\d*)$/.exec(range || ""), from = m ? +m[1] : 0, to = Math.min(total - 1, m && m[2] ? +m[2] : total - 1);
    if (from >= total) return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
    let at = from, fh = null, gone = false;
    const body = new ReadableStream({
      async pull(ctl) {
        const buf = Buffer.alloc(Math.min(131072, to - at + 1));
        while (!gone) {
          try { fh ??= await fsp.open(j.file); } catch { /* not there yet */ }
          const n = fh ? (await fh.read(buf, 0, buf.length, at)).bytesRead : 0;
          if (n) { at += n; ctl.enqueue(new Uint8Array(buf.subarray(0, n))); break; }
          if (j.done || j.error) { gone = true; ctl.error(new Error(j.error || "cut short")); break; }
          await pause(120);
        }
        if (at > to || gone) { await fh?.close(); fh = null; if (!gone) { gone = true; ctl.close(); } }
      },
      async cancel() { gone = true; await fh?.close().catch(() => {}); },
    });
    return new Response(body, { status: m ? 206 : 200, headers: { "content-type": TYPE[j.ext] || "application/octet-stream", "accept-ranges": "bytes", "content-length": String(to - from + 1), ...(m ? { "content-range": `bytes ${from}-${to}/${total}` } : {}) } });
  }
}
module.exports = { Albums, readSearch, explain };
