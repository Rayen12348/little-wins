// Little Wins, the desktop app: one window, a tray item, the files on disk and a gentle evening reminder.
"use strict";
const { app, BrowserWindow, Menu, Notification, Tray, clipboard, dialog, ipcMain, nativeImage, net, protocol, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { Readable } = require("node:stream");
const { Store, dayKey } = require("./store.js");
const { Planner } = require("./planner.js");
const { Albums } = require("./albums.js");
const { Books } = require("./books.js");
const { Drawers } = require("./drawers.js");
const { Nook } = require("./nook.js");
const { parse, HELP } = require("./args.js");

const PAGE = path.join(__dirname, "app");
const ICON = path.join(__dirname, "icon.png");
const MAC = process.platform === "darwin", WINDOWS = process.platform === "win32", BARE = !MAC && !WINDOWS;      // a bare window on Linux, a normal one with a title bar elsewhere
if (MAC) process.env.PATH = [process.env.PATH, "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(":");     // apps opened from the Finder do not see Homebrew
const args = parse(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd());
if (args.cmd === "help") { console.log(HELP); app.exit(0); }

if (process.env.LITTLE_WINS_PROFILE) app.setPath("userData", process.env.LITTLE_WINS_PROFILE);
if (!app.requestSingleInstanceLock(args)) app.exit(0);       // the running diary takes it from here
else if (args.cmd === "quit") app.exit(0);

protocol.registerSchemesAsPrivileged([{ scheme: "wins", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null, tray = null, quitting = false, pageReady = false;
const waiting = [];                                          // commands that arrived before the page was up
let store, planner, albums, books, drawers = null, nook = null;

// ---------------------------------------------------------------- settings
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
let settings = { remind: null, tray: true, remindedOn: null };
function loadSettings() { try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) }; } catch { /* first run */ } }
function saveSettings() {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 1));
}

// ---------------------------------------------------------------- the window
function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 840, minWidth: 320, minHeight: 320, show: false, title: "Little Wins", icon: ICON,
    frame: !BARE, transparent: BARE, backgroundColor: BARE ? "#00000000" : "#0d0906", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.loadURL("wins://app/index.html");
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("did-start-loading", () => { pageReady = false; nook?.lock(); });
  win.webContents.on("render-process-gone", () => { nook?.lock(); if (!quitting) win.reload(); });
  win.on("hide", () => { if (nook?.in) Promise.race([win.webContents.executeJavaScript("window.__shut?.()"), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}).finally(() => nook.lock()); });      // out of sight, shut: what is being written is kept first
  win.on("close", (e) => { if (!quitting && settings.tray && tray) { e.preventDefault(); win.hide(); } });
  win.on("closed", () => { win = null; pageReady = false; });
}
function front() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function command(c) {
  if (!win) createWindow();
  if (pageReady) win.webContents.send("command", c); else waiting.push(c);
}

// ---------------------------------------------------------------- commands: tray, command line, notification
const run = (cmd, argv) => new Promise((ok, bad) => execFile(cmd, argv, { encoding: "buffer", maxBuffer: 64 << 20 }, (e, out) => (e ? bad(e) : ok(out))));
const tell = (body) => { if (Notification.isSupported()) new Notification({ title: "Little Wins", body, icon: ICON }).show(); };

async function fromClipboard() {
  // On Wayland an unfocused window may not read the clipboard, so ask wl-paste first.
  if (process.env.WAYLAND_DISPLAY) try {
    const types = (await run("wl-paste", ["--list-types"])).toString().split("\n");
    if (types.includes("image/png")) return { image: await run("wl-paste", ["--type", "image/png"]) };
    if (types.some((t) => t.startsWith("text/"))) return { text: (await run("wl-paste", ["--no-newline"])).toString() };
  } catch { /* not installed, or empty: fall through */ }
  const im = clipboard.readImage();
  return im.isEmpty() ? { text: clipboard.readText() } : { image: im.toPNG() };
}
async function snap() {
  const wasShown = win?.isVisible();
  if (wasShown) { win.hide(); await new Promise((r) => setTimeout(r, 350)); }
  try {
    if (MAC) {
      const f = path.join(app.getPath("temp"), `little-wins-snap-${process.pid}.png`);
      await run("screencapture", ["-i", f]);
      if (!fs.existsSync(f)) { if (wasShown) front(); return null; }
      const png = fs.readFileSync(f); fs.unlinkSync(f); return png;
    }
    if (WINDOWS) { tell("Press Win+Shift+S to snap, then choose Keep the clipboard"); if (wasShown) front(); return null; }
    const area = (await run("slurp", [])).toString().trim();
    return await run("grim", ["-g", area, "-"]);
  } catch (e) {
    if (e.code === "ENOENT") tell("Taking a snapshot needs slurp and grim");
    if (wasShown) front();
    return null;                                              // Esc: nothing was selected
  }
}
async function handle({ cmd, text, files }) {
  switch (cmd) {
    case "hidden": return;
    case "quit": quitting = true; return app.quit();
    case "toggle": return win?.isVisible() ? win.hide() : front();
    case "add":
      try { await store.add({ text: String(text).trim() }); command({ cmd: "reload" }); tell("Kept: " + String(text).trim().slice(0, 120)); }
      catch (e) { tell("Could not keep that: " + e.message); }
      return;
    case "todo": case "note": case "tick":
      try {
        const t = String(text).trim();
        if (cmd === "todo") { await planner.addTodo(t); tell("On the list: " + t.slice(0, 120)); }
        else if (cmd === "note") { await planner.addNote({ title: "", body: t }); tell("Noted: " + t.slice(0, 120)); }
        else tell("Ticked: " + await planner.tickByName(t));
        command({ cmd: "refresh" });
      } catch (e) { tell("Could not do that: " + e.message); }
      return;
    case "clip": {
      const c = await fromClipboard();
      if (!c.image && !c.text?.trim()) return tell("There is no picture or text on the clipboard");
      front();
      return command(c.image ? { cmd: "pictures", list: [{ name: "", data: c.image }] } : { cmd: "text", text: c.text.trim() });
    }
    case "snap": {
      const png = await snap();
      if (!png) return;
      front();
      return command({ cmd: "pictures", list: [{ name: "", data: png }] });
    }
    case "files": {
      const list = [];
      for (const f of files) try {
        list.push({ name: path.basename(f), data: fs.readFileSync(f), time: fs.statSync(f).mtimeMs });
      } catch { tell("Could not open " + path.basename(f)); }
      front();
      return list.length ? command({ cmd: "pictures", list }) : undefined;
    }
    default: front(); if (cmd !== "open") command({ cmd });
  }
}

function makeTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32, quality: "best" }));
  } catch { tray = null; return; }
  tray.setToolTip("Little Wins");
  const item = (label, cmd) => ({ label, click: () => handle({ cmd }) });
  tray.setContextMenu(Menu.buildFromTemplate([
    item("Open the diary", "open"), item("Add anything\u2026", "quick"), item("Today", "today"), item("Write a win", "write"), item("Notes", "notes"), item("Keep the clipboard", "clip"),
    item("Snap part of the screen", "snap"), item("Show me an old one", "random"),
    { type: "separator" }, item("Quit", "quit"),
  ]));
  tray.on("click", () => handle({ cmd: "toggle" }));
}

// ---------------------------------------------------------------- the evening reminder: once a day, and only if the page is empty
let note = null;
async function remind(now = new Date()) {
  const m = /^(\d{2}):(\d{2})$/.exec(settings.remind || "");
  if (!m || settings.remindedOn === dayKey(now)) return;
  if (now.getHours() * 60 + now.getMinutes() < +m[1] * 60 + +m[2]) return;
  settings.remindedOn = dayKey(now); saveSettings();
  if (!Notification.isSupported()) return;
  const wrote = store.hasToday(now), left = await planner.open(now).catch(() => ({ habits: 0, todos: 0 }));
  const count = (n, w) => (n ? [`${n} ${w}${n === 1 ? "" : "s"}`] : []);
  const rest = [...count(left.habits, "habit"), ...count(left.todos, "to-do")].join(" and ");
  if (wrote && !rest) return;
  note = new Notification({ title: wrote ? "Before the day is over" : "What went well today?",
    body: [wrote ? "" : "Even a small one counts.", rest && `Still open: ${rest}.`].filter(Boolean).join(" "), icon: ICON });
  note.on("click", () => handle({ cmd: wrote ? "today" : "write" }));
  note.show();
}

// ---------------------------------------------------------------- what the page may ask for
function serve(name, fn) {
  ipcMain.handle(name, async (e, ...a) => {
    if (!e.senderFrame || !e.senderFrame.url.startsWith("wins://app/")) return { error: "not allowed" };
    try { return { value: await fn(...a) }; } catch (err) { return { error: err.message || String(err) }; }
  });
}
function serveAll() {
  serve("list", () => store.list());
  serve("add", ({ text, png, width, height, createdAt, star }) => store.add({ text, png: png ? Buffer.from(png) : null, width, height, createdAt, star }));
  serve("update", (id, patch) => store.update(id, patch));
  serve("remove", (id) => store.remove(id));
  serve("openFolder", async () => { fs.mkdirSync(store.root, { recursive: true }); const e = await shell.openPath(store.root); if (e) throw new Error(e); });
  serve("exportMarkdown", async () => {
    const r = await dialog.showOpenDialog(win, { title: "Where should the Markdown go?", buttonLabel: "Export here", properties: ["openDirectory", "createDirectory"] });
    if (r.canceled) return null;
    const out = await store.exportMarkdown(r.filePaths[0]);
    return { ...out, notes: await planner.exportMarkdown(out.folder) };
  });
  serve("saveBackup", async (name, data) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath("documents"), path.basename(String(name))), filters: [{ name: "Little Wins backup", extensions: ["json"] }] });
    if (r.canceled) return null;
    await fs.promises.writeFile(r.filePath, String(data));
    return r.filePath;
  });
  serve("listNotes", () => planner.listNotes());
  serve("addNote", (n) => planner.addNote({ title: n.title, body: n.body, pinned: n.pinned, id: n.id, createdAt: n.createdAt, updatedAt: n.updatedAt }));
  serve("updateNote", (id, patch) => planner.updateNote(id, patch));
  serve("removeNote", (id) => planner.removeNote(id));
  const OPS = ["plan", "addHabit", "editHabit", "removeHabit", "tick", "mood", "addTodo", "editTodo", "removeTodo", "putTodo", "putHabit"];
  serve("plan", (op = "plan", ...a) => { if (!OPS.includes(op)) throw new Error("not allowed"); return planner[op](...a); });
  serve("albums", () => albums.list());
  serve("findAlbums", (q) => albums.search(q));
  serve("addAlbum", (a) => albums.add(a || {}));
  serve("addAlbumFolder", async () => {
    const r = await dialog.showOpenDialog(win, { title: "Which folder is the album?", buttonLabel: "Add this album", defaultPath: app.getPath("music"), properties: ["openDirectory"] });
    return r.canceled ? null : albums.addFolder(r.filePaths[0]);
  });
  serve("removeAlbum", (id) => albums.remove(id));
  serve("fetchTrack", (id, i) => { albums.fetch(id, i); });
  serve("trackTrouble", async (id, i) => { const j = albums.fetch(id, i); await j?.ready; return j?.error || null; });
  serve("books", () => books.list());
  serve("findBooks", (q) => books.search(q));
  serve("addBook", (b) => books.add(b || {}));
  const BOOKS = { title: "Which book?", buttonLabel: "Put it on the shelf", properties: ["openFile"], filters: [{ name: "Books", extensions: ["epub", "pdf", "txt"] }] };
  serve("addBookFile", async () => { const r = await dialog.showOpenDialog(win, BOOKS); return r.canceled ? null : books.addFile(r.filePaths[0]); });
  serve("giveBookFile", async (id) => { const r = await dialog.showOpenDialog(win, { ...BOOKS, buttonLabel: "Read this" }); return r.canceled ? null : books.giveFile(id, r.filePaths[0]); });
  serve("updateBook", (id, p) => books.update(id, p));
  serve("removeBook", (id) => books.remove(id));
  serve("bringBookBack", (id) => books.bringBack(id));
  serve("openBook", async (id) => { const { outside, ...b } = await books.open(id); if (outside) { const e = await shell.openPath(outside); if (e) throw new Error(e); } return { ...b, outside: !!outside }; });
  serve("bookPart", (id, i) => books.part(id, i));
  serve("fromClipboard", () => fromClipboard());
  serve("drawers", () => drawers.list());
  serve("putFile", (n, from, lies) => drawers.put(n, from, lies));
  serve("putBytes", (n, name, bytes, lies) => drawers.putBytes(n, name, bytes, lies));
  serve("putChosen", async (n, spots) => {
    const r = await dialog.showOpenDialog(win, { title: "What goes in the drawer?", buttonLabel: "Put it in", properties: ["openFile", "multiSelections"] }), out = [];
    if (!r.canceled) for (const [i, f] of r.filePaths.entries()) out.push(await drawers.put(n, f, spots?.[i]));
    return out;
  });
  serve("writeSlip", (n, text, lies) => drawers.write(n, text, lies));
  serve("readSlip", (id) => drawers.read(id));
  serve("rewriteSlip", (id, text) => drawers.rewrite(id, text));
  serve("placeThing", (id, lies) => drawers.place(id, lies));
  serve("moveThing", (id, n) => drawers.move(id, n));
  serve("renameThing", (id, title) => drawers.rename(id, title));
  serve("nameDrawer", (n, text) => drawers.name(n, text));
  serve("throwAway", (id) => drawers.take(id));
  serve("openThing", async (id) => { const t = await drawers.one(id); if (t.url) return shell.openExternal(t.url); const e = await shell.openPath(drawers.path(id)); if (e) throw new Error(e); });
  serve("showThing", (id) => { shell.showItemInFolder(drawers.path(id)); });
  serve("openDrawer", async (n) => { const d = drawers.dir(n); fs.mkdirSync(d, { recursive: true }); const e = await shell.openPath(d); if (e) throw new Error(e); });
  const HIDDEN = ["exists", "guards", "make", "open", "lock", "list", "put", "putBytes", "write", "read", "rewrite", "rename", "remove"];
  serve("nook", async (op, ...a) => {
    if (op === "choose") {
      const r = await dialog.showOpenDialog(win, { title: "What do you want to hide?", buttonLabel: "Hide it", properties: ["openFile", "multiSelections", "dontAddToRecent"] });
      return r.canceled ? [] : r.filePaths;
    }
    if (op === "takeOut") {
      const r = await dialog.showOpenDialog(win, { title: "Where should it go?", buttonLabel: "Put it here", properties: ["openDirectory", "createDirectory", "dontAddToRecent"] });
      return r.canceled ? null : nook.takeOut(a[0], r.filePaths[0]);
    }
    if (!HIDDEN.includes(op)) throw new Error("not allowed"); return nook[op](...a);
  });
  serve("backupRest", () => planner.backup());
  serve("restoreRest", (b) => planner.merge(b));
  serve("getSettings", () => ({ remind: settings.remind, tray: settings.tray }));
  serve("setSettings", (s) => {
    if ("remind" in s) {
      settings.remind = /^([01]\d|2[0-3]):[0-5]\d$/.test(s.remind || "") ? s.remind : null;
      settings.remindedOn = null;
      const [h, m] = (settings.remind || "0:0").split(":").map(Number), n = new Date();
      if (n.getHours() * 60 + n.getMinutes() >= h * 60 + m) settings.remindedOn = dayKey(n);    // that time has passed today: start tomorrow
    }
    if ("tray" in s) settings.tray = !!s.tray;
    saveSettings();
  });
  serve("hide", () => win?.close());
  serve("fullscreen", () => win?.setFullScreen(!win.isFullScreen()));
  ipcMain.on("ready", (e) => {
    if (e.sender !== win?.webContents) return;
    pageReady = true;
    for (const c of waiting.splice(0)) win.webContents.send("command", c);
  });
}

// A file, or the piece of it that was asked for (that is how sound is wound forward).
function part(file, type, range) {
  const size = fs.statSync(file).size, m = /^bytes=(\d+)-(\d*)$/.exec(range || ""), from = m ? +m[1] : 0, to = Math.min(size - 1, m && m[2] ? +m[2] : size - 1), headers = { "content-type": type, "accept-ranges": "bytes", "x-content-type-options": "nosniff" };
  if (!size) return new Response("", { headers });
  if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(Readable.toWeb(fs.createReadStream(file, { start: from, end: to })), { status: m ? 206 : 200, headers: { ...headers, "content-length": String(to - from + 1), ...(m ? { "content-range": `bytes ${from}-${to}/${size}` } : {}) } });
}

// Something hidden, from memory: it is never written down to be shown.
function piece({ data, type }, range) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(range || ""), from = m ? +m[1] : 0, to = Math.min(data.length - 1, m && m[2] ? +m[2] : data.length - 1), headers = { "content-type": type, "accept-ranges": "bytes", "x-content-type-options": "nosniff", "cache-control": "no-store" };
  if (from > to) return new Response(null, { status: m ? 416 : 200, headers });
  return new Response(new Uint8Array(data.subarray(from, to + 1)), { status: m ? 206 : 200, headers: { ...headers, "content-length": String(to - from + 1), ...(m ? { "content-range": `bytes ${from}-${to}/${data.length}` } : {}) } });
}

// ---------------------------------------------------------------- start
// Closing the window only hides it, so an updated app would go on running as the old one.
// Opening it again after its files have changed starts it afresh (what is being typed is saved on the way out).
const begun = Date.now();
function changed(dir = __dirname) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((f) => !f.name.startsWith(".") && (f.isDirectory()
      ? ["app", "js", "css", "room"].includes(f.name) && changed(path.join(dir, f.name))
      : /\.(js|css|html)$/.test(f.name) && fs.statSync(path.join(dir, f.name)).mtimeMs > begun));
  } catch { return false; }
}
app.on("second-instance", (_e, _argv, _cwd, data) => {
  if ((!data?.cmd || data.cmd === "open") && changed()) { quitting = true; app.relaunch({ args: [__dirname] }); return app.quit(); }
  handle(data?.cmd ? data : { cmd: "open" });
});
let flushed = false;
app.on("before-quit", (e) => {                               // a note still being typed is saved first
  quitting = true;
  if (flushed || !pageReady || !win) return;
  e.preventDefault(); flushed = true;
  const slow = new Promise((r) => setTimeout(r, 1500));
  Promise.race([win.webContents.executeJavaScript("window.__flush?.()").then(() => planner.idle()), slow]).catch(() => {}).finally(() => app.quit());
});
app.on("window-all-closed", () => app.quit());

app.whenReady().then(async () => {
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }]) : null);       // without these a Mac has no copy, paste or quit keys
  app.on("activate", () => front());
  loadSettings();
  const root = process.env.LITTLE_WINS_DIR || path.join(app.getPath("documents"), "Little Wins"), trash = (f) => shell.trashItem(f);
  store = new Store(root, trash); planner = new Planner(root, trash);
  books = new Books(root, trash); drawers = new Drawers(root, trash); nook = new Nook(root);
  albums = new Albums(root, trash, path.join(app.getPath("temp"), `little-wins-${process.pid}`));
  app.on("will-quit", () => albums.close());
  // wins://app/<file> is the page itself; wins://app/picture/<id> is one of the pictures.
  protocol.handle("wins", (req) => {
    const u = new URL(req.url), p = decodeURIComponent(u.pathname);
    let file = null;
    const audio = /^\/audio\/([a-z0-9]+)\/(\d+)$/.exec(p);
    if (u.host === "app" && audio) return albums.respond(audio[1], +audio[2], req.headers.get("range"));
    if (u.host === "app" && p === "/thumb") return albums.picture(u.searchParams.get("u")).then((b) => (b ? new Response(b, { headers: { "content-type": "image/jpeg", "cache-control": "max-age=86400" } }) : new Response("", { status: 404 })), () => new Response("", { status: 502 }));
    const leaf = /^\/leaf\/([a-z0-9]+)\/(.+)$/.exec(p);
    if (u.host === "app" && leaf) return books.image(leaf[1], leaf[2]).then((b) => (b ? new Response(b.data, { headers: { "content-type": b.type } }) : new Response("", { status: 404 }))).catch(() => new Response("", { status: 404 }));
    if (u.host === "app" && p === "/jacket") return books.picture(u.searchParams.get("u")).then((b) => (b ? new Response(b, { headers: { "content-type": "image/jpeg", "cache-control": "max-age=86400" } }) : new Response("", { status: 404 }))).catch(() => new Response("", { status: 404 }));
    if (u.host === "app" && p.startsWith("/drawer/")) {
      try { const id = p.slice(8), type = drawers.type(id); if (type) return part(drawers.path(id), type, req.headers.get("range")); } catch { /* not there */ }
      return new Response("not found", { status: 404 });
    }
    if (u.host === "app" && p.startsWith("/nook/")) return nook.view(p.slice(6)).then((v) => (v ? piece(v, req.headers.get("range")) : new Response("", { status: 404 })), () => new Response("", { status: 404 }));
    if (p.startsWith("/bookcover/")) file = books.coverPath(p.slice(11));
    else if (p.startsWith("/picture/")) file = store.imagePath(p.slice(9));
    else if (p.startsWith("/cover/")) file = albums.coverPath(p.slice(7));
    else {
      const f = path.normalize(path.join(PAGE, p));
      if (f.startsWith(PAGE + path.sep)) file = f;
    }
    if (u.host !== "app" || !file || !fs.existsSync(file)) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(file).href);
  });
  serveAll();
  await store.list().catch(() => {});
  makeTray();
  createWindow();
  handle(args);
  setInterval(remind, 30000);
  remind();
});
