// Little Wins. One page, one window: shut book, open diary and everything between are states of it.
import { $, clamp, lerp, easeInOutCubic, tween, prefs, wait, ui, phone } from "./util.js";
import { book, loadArt, draw, geometry, open, close, onBook, flash, stamp, dressed, shutAt } from "./book.js";
import { diskStorage } from "./storage.js";
import { pages, setWins, placePages, show, latest, spreadCount, slotFor } from "./pages.js";
import { whenIdle, settled, flip, flipTo, turning, onStep, debug as turnDebug } from "./turn.js";
import { initZoom, openZoom } from "./zoom.js";
import { land } from "./add.js";
import { initThing, openThing, flushThing } from "./thing.js";
import { initLook, closeLook, openLook, applyLook } from "./look.js";
import { hello, greeting } from "./hello.js";
import { initSections, setSection, section, placeSections, showDay, openNote, newNote, flushNotes, allNotes, refresh, redraw, plan, live, act, takeTodo } from "./sections.js";
import { nameOf } from "./notes.js";
import { toast, takeBack } from "./flair.js";
import { initQuick, openQuick } from "./quick.js";
import { today as dayNow, DAYS, MONTHS } from "./days.js";
import { initAlbums, openAlbums, openFinder } from "./albums.js";
import { initReader, openReader, close as closeReader, reading, sizeUp, flushReader, readerDebug } from "./reader.js";
import { initCards, openFind, openYear } from "./cards.js";

const bookEl = $("book"), hint = $("hint");
const desktop = window.desktop;                       // what the main process lets this page do (preload.js)

const app = { store: diskStorage(desktop), wins: [] };

// ---------------------------------------------------------------- the line under the shut book
let hintTimer = 0;
function say(text, ms = 4000) {
  clearTimeout(hintTimer);
  hint.replaceChildren();
  hint.textContent = text;
  delete hint.dataset.day;
  if (ms) hintTimer = setTimeout(() => { if (hint.textContent === text) hint.textContent = ""; }, ms);
}
function offer(label, action) {
  clearTimeout(hintTimer);
  delete hint.dataset.day;
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = action;
  hint.replaceChildren(b);
}

// ---------------------------------------------------------------- where the shut book rests
const cardHeight = () => $("hello").scrollHeight || innerHeight * 0.5;
function restSize() {
  if (phone() && greeting()) return Math.round(clamp(Math.min(innerWidth * 0.86, (innerHeight - cardHeight() - 20) / 0.9), 130, 360));   // above the hello card, in the room it leaves
  const room = greeting() ? innerWidth / 2 - 50 : innerWidth * 0.9;
  return Math.round(clamp(Math.min(room, innerHeight * 0.9), 180, 600));
}
function restingPlace() {
  const S = book.size;
  if (greeting() && phone())                          // the diary and the card under it, centred together
    return { x: (innerWidth - S) / 2, y: Math.max(0, (innerHeight - 0.9 * S - cardHeight()) / 2) - 0.08 * S };
  if (greeting()) return { x: Math.max(10, innerWidth / 2 - S - 30), y: (innerHeight - S) / 2 - 10 };   // the hello card is beside it
  return { x: (innerWidth - S) / 2, y: (innerHeight - S) / 2 - 10 };
}
function settle() {
  if (book.state === "shut") { book.size = restSize(); book.rest = restingPlace(); }
  document.documentElement.style.setProperty("--hello-top", Math.round(book.rest.y + book.size * 0.98) + "px");
  place();
}
function place() {
  draw();
  hint.style.left = book.rest.x + "px";
  hint.style.top = book.rest.y + book.size * 0.985 + "px";
  hint.style.width = book.size + "px";
}
addEventListener("resize", () => { if (book.state !== "moving") settle(); });

// ---------------------------------------------------------------- hover
function point(x, y) {
  const on = book.state === "shut" && onBook(x, y);
  bookEl.classList.toggle("hover", on);
  bookEl.style.cursor = on ? "pointer" : "default";
}
addEventListener("mousemove", (e) => point(e.clientX, e.clientY));
document.addEventListener("mouseleave", () => bookEl.classList.remove("hover"));

// ---------------------------------------------------------------- the room: four books on a shelf, each with its own cover
let room = null, asleep = null, taking = false, shelfBook = "wins", framed = null;
if (!prefs.get("roomSeen", false)) { prefs.set("roomSeen", true); prefs.set("desk", "room"); }      // a desk picked before there was a room does not hide it; one picked since is kept
const wantRoom = () => prefs.get("desk", "room") === "room";
const COVER = { wins: ["cover", "black"], today: ["cover.today", "tan"], notes: ["cover.notes", "green"], habits: ["cover.habits", "red"] };
const colorOf = (k) => prefs.get(...COVER[k]), titleOf = (k) => (k === "wins" ? prefs.get("name", "") || "little wins" : k);
async function dress(k) {
  book.cover = COVER[k][0]; book.title = k === "wins" ? null : k; document.body.dataset.book = k;
  if (!dressed(colorOf(k))) await loadArt(colorOf(k)).catch(() => {}); else stamp();
}
// Have this book in hand, still shut: whatever else is open goes back first.
async function atBook(k) {
  if (!room) return;
  while (taking || book.state === "moving") await wait(50);
  if (book.state === "open" && shelfBook !== k) await closeDiary();
  if (book.state !== "shut") return;
  taking = true; shelfBook = k; room.go("room");
  try { const ready = dress(k).then(settle); if (!dressed(colorOf(k))) await Promise.race([ready, wait(400)]); await Promise.all([ready, room.take(k, shutAt())]); } finally { taking = false; }
}
async function enterRoom() {
  if (room) return;
  document.body.classList.add("room"); book.old = true; applyLook();
  try {
    if (!dressed(book.color)) await loadArt(book.color).catch(() => {});
    if (asleep) { room = asleep; room.wake(); }
    else {
      const { createRoom } = await import("./room/room.js");
      room = asleep = await createRoom({ desktop, say, busy: () => !!ui.modal || taking || book.state !== "shut",
        colors: Object.fromEntries(Object.keys(COVER).map((k) => [k, colorOf(k)])), titles: Object.fromEntries(Object.keys(COVER).map((k) => [k, titleOf(k)])),
        openBook: (k) => visit(k)(), openNote: () => visit("today")(), openPicture: () => (framed ? goTo(framed, { zoom: true }) : visit("wins")()), addAlbums: openAlbums, readBook, openThing, addBook: () => openFinder("books") });
    }
    if (book.state === "open") { shelfBook = section(); document.body.dataset.book = shelfBook; room.already(shelfBook); }
    decorate();
  } catch (e) {                                       // no 3D on this machine: the plain desk still works
    console.error(e); room = null; document.body.classList.remove("room"); book.old = false; applyLook(); await loadArt(book.color).catch(() => {}); say("the room needs 3D graphics, so here is the plain desk");
  }
}
function leaveRoom() {
  if (!room) return;
  room.sleep(); room = null; document.body.classList.remove("room", "reading"); delete document.body.dataset.book;
  book.old = false; applyLook(); book.cover = "cover"; book.title = null; if (!dressed(colorOf("wins"))) loadArt(colorOf("wins")).then(settle); else { stamp(); settle(); }
}
// The note on the desk says what the day holds, and one of the wins is in the frame.
function decorate() {
  if (!room) return;
  const d = new Date(), k = dayNow(), todo = plan.todos.filter((t) => !t.doneOn), left = live().filter((h) => h.goal === 7 && !h.days[k]);
  const lines = [`${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, ...todo.slice(0, 3).map((t) => "\u2013 " + t.text), ...(todo.length > 3 ? [`and ${todo.length - 3} more to do`] : [])];
  if (left.length) lines.push(left.length > 2 ? `${left.length} habits left` : left.map((h) => h.name).join(", "));
  if (lines.length === 1) lines.push("nothing left to do.", "what went well?");
  if (lines.join() !== decorate.last || decorate.on !== room) { decorate.last = lines.join(); room.note(lines); }
  const pics = app.wins.filter((w) => w.image), w = pics.filter((x) => x.star).at(-1) || pics.at(-1) || null;
  if (w && (w !== framed || decorate.on !== room)) app.store.url(w).then((u) => room?.picture(u));
  framed = w; decorate.on = room;
}

// ---------------------------------------------------------------- open and close
// ---------------------------------------------------------------- a phone shows one page at a time
// The open book is wider than the window there, and slides under it from one page to the other.
let panRun = 0, panAim = null;                        // panAim: where a slide in progress is heading
function panTo(v, ms = 420) {
  const from = book.pan, id = ++panRun;
  panAim = v;
  if (!phone() || from === v) { book.pan = v; return Promise.resolve(); }
  return tween(ms, (k) => { if (id === panRun) { book.pan = lerp(from, v, easeInOutCubic(k)); draw(); } });
}
const pageOf = (w) => (Math.max(0, app.wins.indexOf(w)) % 4 < 2 ? 0 : 1);
// The page with the next free place on a spread (or its last win, if it is full).
const pageFor = (spread) => (clamp(app.wins.length - spread * 4, 0, 4) < 2 ? 0 : 1);
// A swipe or an edge tap: to the other page of this spread, or a real turn to the next one.
// Turning back from the very first page shuts the cover.
onStep((dir) => {
  if (book.state !== "open" || ui.modal) return;
  closeLook();
  const at = (panAim ?? book.pan) >= 0.5 ? 1 : 0;      // quick swipes count from where the last one is heading
  if (dir > 0) {
    if (!at) panTo(1);
    else if (pages.spread + 1 < spreadCount()) { flip(1); panTo(0, 620); }
  } else if (at) panTo(0);
  else if (pages.spread > 0) { flip(-1); panTo(1, 620); }
  else closeDiary();
});

async function openDiary() {
  if (book.state !== "shut" || ui.modal || taking) return;
  await atBook("wins");
  book.pan = panAim = pageFor(pages.spread);
  const hovered = bookEl.classList.contains("hover");
  bookEl.classList.remove("hover");
  await open({ hovered });
  if (!room && !ui.modal && book.state === "open") setSection(prefs.get("section", "wins"));      // back where you left off
}
async function closeDiary() {
  if (book.state !== "open" || ui.modal) return;
  closeLook();
  await settled();                                    // a page in the air lands first
  setSection("wins", { quiet: true });
  if (!(await close())) return;
  settle();
  if (room) { taking = true; try { await room.putBack(shutAt(), 800); } finally { taking = false; } }
  greet();
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && !ui.modal) closeDiary(); });
bookEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && book.state === "shut") { e.preventDefault(); openDiary(); } });
// A click on the desk closes the book, but only a plain click that both starts and ends clear of it:
// a page dragged past the edge, or a corner clicked a hair outside, does not count.
const clearOfBook = (x, y) => {
  const b = geometry().book, pad = phone() ? 2 : b.w * 0.05;
  return x < b.x - pad || x > b.x + b.w + pad || y < b.y - pad || y > b.y + b.h + pad;
};
let deskDown = null;
addEventListener("pointerdown", (e) => {
  deskDown = book.state === "open" && e.button === 0 && clearOfBook(e.clientX, e.clientY) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
}, true);
$("desk").addEventListener("click", (e) => {
  if (e.target.closest?.("#tabs")) return;            // a tab is part of the book
  const d = deskDown; deskDown = null;
  if (book.state !== "open" || ui.modal || !d || turning()) return;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 700) return;
  if (clearOfBook(e.clientX, e.clientY)) closeDiary();
});

// The ribbon's tail: a click turns to the latest page.
$("tailHit").addEventListener("click", (e) => {
  e.stopPropagation();
  if (book.state !== "open" || ui.modal) return;
  if (room && shelfBook !== "wins") return;
  setSection("wins");
  whenIdle(() => { flipTo(latest()); panTo(pageFor(latest()), 620); });
});

// ---------------------------------------------------------------- the shut book: a click opens it
let down = null;
bookEl.addEventListener("pointerdown", (e) => {
  if (book.state === "shut" && e.button === 0 && onBook(e.clientX, e.clientY)) down = { x: e.clientX, y: e.clientY };
});
addEventListener("pointerup", (e) => {
  const d = down; down = null;
  if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) openDiary();
});

// ---------------------------------------------------------------- adding a win: drop, paste, write
let chain = Promise.resolve();
export const byDate = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
const spreadOf = (w) => Math.floor(Math.max(0, app.wins.indexOf(w)) / 4);
// When a picture is from. A date in the file's name wins ("Screenshot 2026-11-23 at 4.58.30 PM.png", or any
// name with 2026-11-23 in it), then the file's own date; one made just now is simply dated now.
function taken(file) {
  const m = /(\d{4})-(\d{2})-(\d{2})(?:\D{1,6}(\d{1,2})\.(\d{2})(?:\.(\d{2}))?\s*([ap]m)?)?/i.exec(file.name || "");
  if (m) {
    let h = m[4] ? +m[4] : 12;
    if (m[7]) h = (h % 12) + (/p/i.test(m[7]) ? 12 : 0);
    const d = new Date(+m[1], +m[2] - 1, +m[3], h, +(m[5] || 0), +(m[6] || 0));
    if (!isNaN(d) && d.getMonth() === +m[2] - 1 && d.getTime() < Date.now() - 60000) return d.toISOString();
    if (!isNaN(d) && d.getMonth() === +m[2] - 1 && d.getTime() <= Date.now()) return undefined;
  }
  return file.lastModified > 0 && file.lastModified < Date.now() - 60000 ? new Date(file.lastModified).toISOString() : undefined;
}
async function keep(entry, how = "show") {
  try {
    const w = await app.store.add(entry);
    app.wins.push(w);
    decorate();
    app.wins.sort(byDate);                            // an older picture goes in on its own day, not at the end
    if (how === "quiet") return;                      // part of a big batch: it is simply there when the book gets to it
    await (chain = chain.then(() => showAdd(w, how === "quick")).catch((e) => console.error(e)));
  } catch (err) {
    flash("shake");
    say("could not keep that: " + (err.message || err));
  }
}
// Several pictures at once all go in, in order. The last few are taped in one after another; a long run before them is not played out.
async function addPictures(files) {
  const now = new Date().toISOString();
  const list = [...files].map((f) => ({ f, at: taken(f) })).sort((a, b) => ((a.at || now) < (b.at || now) ? -1 : (a.at || now) > (b.at || now) ? 1 : 0));
  const shown = 4, from = list.length - shown, before = app.wins.length;
  for (let i = 0; i < list.length; i++) {
    if (from > 0 && i < from) say(`taping in ${i + 1} of ${list.length}\u2026`, 0);
    else if (from > 0 && i === from) say("");
    await keep({ kind: "screenshot", text: "", blob: list[i].f, createdAt: list[i].at }, i < from ? "quiet" : i < list.length - 1 ? "quick" : "show");
  }
  const got = app.wins.length - before;
  if (got < list.length) say(`${list.length - got} of those ${list.length} pictures could not be kept`, 8000);
}
function addWin(data) {
  const files = [...(data.files || [])].filter((f) => f.type.startsWith("image/"));
  const text = files.length ? "" : (data.getData("text/plain") || "").trim();
  if (!files.length && !text) { flash("shake"); return; }
  return files.length ? addPictures(files) : keep({ kind: "note", text: text.slice(0, 2000) });
}
$("flat").addEventListener("lwa-press", (e) => {      // the pencilled frame on the next free place
  const t = e.detail.target;
  if (!(t instanceof Element) || ui.modal) return;
  if (t.closest(".pen")) writeWin();
  else if (t.closest(".slot.next .plus")) pickPictures();
  const tool = t.closest(".tool")?.dataset.tool;
  if (tool) tools[tool]();
});
function pickPictures() {
  const input = $("pics");
  input.value = "";
  input.onchange = () => { const files = [...(input.files || [])].filter((f) => f.type.startsWith("image/")); if (files.length) addPictures(files); };
  input.click();
}
// The add animation, over everything else. One at a time; a second win waits its turn.
async function showAdd(w, quick) {
  while (book.state === "moving" || ui.modal || taking) await wait(60);
  await atBook("wins");
  ui.modal++;
  try {
    const wasShut = book.state === "shut";
    closeLook();
    setSection("wins");
    await settled();
    pages.pending = w.id;
    if (wasShut) {                                    // it opens at the page the win goes on
      setWins(app.wins, app.store);
      show(spreadOf(w));
      book.pan = panAim = pageOf(w);
      bookEl.classList.remove("hover");
      await open({ ms: 800 });
    } else {                                          // already open: one real turn to that page, if it is elsewhere
      setWins(app.wins, app.store, { jump: false });
      await Promise.all([flipTo(spreadOf(w)), panTo(pageOf(w), 620)]);
    }
    await land(w, quick ? 140 : 750);
    pages.pending = null;                             // and it stays open: add a note, look around, close it yourself
  } finally { pages.pending = null; ui.modal--; }
}

// "What went well?": a slip of paper in the page (there are no extra windows).
const wEl = $("write"), wField = $("wField"), wPic = $("wPic");
let wBlob = null;
function writeWin() {
  if (ui.modal || book.state === "moving" || !wEl.hidden) return;
  ui.modal++;
  wBlob = null; wPic.hidden = true; wPic.removeAttribute("src"); wField.value = "";
  wEl.hidden = false;
  wField.focus();
}
function endWrite(save) {
  if (wEl.hidden) return;
  wEl.hidden = true; ui.modal--;
  const text = wField.value.trim(), blob = wBlob;
  wBlob = null;
  if (save && (blob || text)) keep(blob ? { kind: "screenshot", text, blob } : { kind: "note", text });
}
wField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); endWrite(true); }
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endWrite(false); }
});
wField.addEventListener("paste", (e) => {
  const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
  if (!file) return;
  e.preventDefault();
  wBlob = file; wPic.src = URL.createObjectURL(file); wPic.hidden = false;
});
wEl.addEventListener("pointerdown", (e) => { if (e.target === wEl) endWrite(true); });

addEventListener("dragover", (e) => { e.preventDefault(); point(e.clientX, e.clientY); });
addEventListener("drop", (e) => {
  e.preventDefault();
  if (ui.modal || (book.state === "shut" && !room && !onBook(e.clientX, e.clientY))) return;
  if (room?.mode === "nook") { room.hide(e.dataTransfer); return; }      // never by mistake among the wins
  const n = room?.mode !== "book" && room?.drawerAt(e); if (n) { room.putIn(n, e.dataTransfer, room.where(e)).catch((x) => say(x.message)); return; }
  addWin(e.dataTransfer);
});
addEventListener("paste", (e) => {
  if (e.target.closest?.("input, textarea, [contenteditable]") || ui.modal) return;
  if (room?.mode === "nook") { room.hide(e.clipboardData); return; }
  if (room?.drawer) { room.putIn(room.drawer, e.clipboardData).catch((x) => say(x.message)); return; }
  addWin(e.clipboardData);
});

// ---------------------------------------------------------------- storage
async function loadWins() {
  try { app.wins = await app.store.list(); }
  catch (err) { app.wins = []; say("could not read your wins: " + (err.message || err), 0); }
  whenIdle(() => setWins(app.wins, app.store));
  decorate();
}
// ---------------------------------------------------------------- back up and restore
const dataUrl = (blob) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
function fromDataUrl(u) {
  const [head, body] = String(u).split(",", 2), bin = atob(body), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: /^data:([^;]+)/.exec(head)?.[1] || "image/png" });
}
async function backup(note) {
  await flushNotes();
  note("gathering your wins\u2026");
  try {
    const out = { app: "little-wins-artifact", version: 1, exported: new Date().toISOString(), wins: [] };
    for (const w of app.wins) {
      const b = await app.store.blob(w);
      out.wins.push({ createdAt: w.createdAt, kind: w.kind, text: w.text, star: !!w.star, image: b ? await dataUrl(b) : null });
    }
    out.rest = await desktop.backupRest();
    const file = await desktop.saveBackup(`little-wins-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(out));
    note(file ? `backed up ${out.wins.length} wins, ${out.rest.notes.length} notes and your habits` : "not saved");
  } catch (e) { note("could not back up: " + (e.message || e)); }
}
function restore(note) {
  const input = $("pick");
  input.value = "";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.app !== "little-wins-artifact" || !Array.isArray(data.wins)) throw new Error("that is not a Little Wins backup");
      let n = 0;
      for (const w of data.wins) {
        if (app.wins.some((x) => x.createdAt === w.createdAt && x.kind === w.kind && x.text === (w.text || ""))) continue;
        await app.store.add({ kind: w.kind === "screenshot" ? "screenshot" : "note", text: String(w.text || "").slice(0, 2000),
                              blob: w.image ? fromDataUrl(w.image) : null, createdAt: w.createdAt, star: w.star });
        n++;
      }
      const more = data.rest ? await desktop.restoreRest(data.rest) : { notes: 0 };
      await loadWins(); await refresh();
      note(n || more.notes ? `restored ${n} wins and ${more.notes} notes` : data.rest ? "that is all here now" : "those wins are already here");
    } catch (e) { note("could not restore: " + (e.message || e)); }
  };
  input.click();
}

initZoom({
  find: (id) => app.wins.find((w) => w.id === id),
  save: (w, text) => app.store.update(w, { text }),
  async redate(w, createdAt) {                        // the win moves to its new day, and the book turns to it
    try { await app.store.update(w, { createdAt }); } catch (e) { return say("could not change that day: " + (e.message || e)); }
    app.wins.sort(byDate);
    whenIdle(() => { setWins(app.wins, app.store, { jump: false }); flipTo(spreadOf(w)); panTo(pageOf(w), 620); });
  },
  say,
  star: (w) => app.store.update(w, { star: !w.star }),
  async remove(w) {
    const blob = await app.store.blob(w).catch(() => undefined);     // undefined: the picture could not be read, so there is no way back
    try { await app.store.remove(w); } catch (e) { return say("could not remove that: " + (e.message || e)); }
    app.wins = app.wins.filter((x) => x !== w); decorate();
    whenIdle(() => setWins(app.wins, app.store, { jump: false }));
    toast("in the trash", blob === undefined ? null : async () => {
      try {
        const back = await app.store.add({ kind: w.kind, text: w.text, blob, createdAt: w.createdAt, star: w.star });
        app.wins.push(back); app.wins.sort(byDate);
        whenIdle(() => { setWins(app.wins, app.store, { jump: false }); goTo(back); });
      } catch (e) { say("could not bring it back: " + (e.message || e)); }
    });
  },
});
initLook({
  backup, restore, pickPictures,
  count: () => app.wins.length,
  kept: () => "they go to the Trash.",
  async clearAll() {
    const all = [...app.wins];
    let left = 0;
    for (const w of all) { try { await app.store.remove(w); app.wins = app.wins.filter((x) => x !== w); } catch { left++; } }
    prefs.set("example", prefs.get("example", null) || "cleared");     // an emptied diary stays empty
    prefs.set("draft", null);
    whenIdle(() => setWins(app.wins, app.store));
    return left ? `could not remove ${left} of them` : "the diary is empty";
  },
  where: () => "your wins are files in Documents / Little Wins",
  renamed() { stamp(); room?.retitle("wins", titleOf("wins")); whenIdle(() => setWins(app.wins, app.store, { jump: false })); },
  recovered() { place(); room?.recolor(shelfBook, colorOf(shelfBook)); },
  desk(d) { if (d === "room") enterRoom(); else leaveRoom(); },
  settings: () => desktop.getSettings(),
  setSettings: (s) => desktop.setSettings(s),
  folder: () => desktop.openFolder(),
  async exportMarkdown() {
    await flushNotes();
    const r = await desktop.exportMarkdown();
    return r ? `wrote ${r.months} ${r.months === 1 ? "month" : "months"} and ${r.notes} ${r.notes === 1 ? "note" : "notes"} to ${r.folder}` : "not exported";
  },
});

// ---------------------------------------------------------------- finding your way back
// Open the book at a win, or turn to it, and give it a small nudge so the eye lands on it.
async function goTo(w, { zoom = false } = {}) {
  if (!w || ui.modal) return;
  while (book.state === "moving" || taking) await wait(60);
  await atBook("wins");
  closeLook();
  setSection("wins");
  if (book.state === "shut") {
    show(spreadOf(w));
    book.pan = panAim = pageOf(w);
    bookEl.classList.remove("hover");
    await open();
  } else await Promise.all([flipTo(spreadOf(w)), panTo(pageOf(w), 620)]);
  if (zoom) return openZoom(w.id);
  const el = slotFor(w.id);
  if (!el) return;
  el.classList.add("found");
  setTimeout(() => el.classList.remove("found"), 1500);
}
// An old one, for a day that needs it: something from before this week if there is any, starred ones twice as often.
let lastShown = null;
function lookBack() {
  const old = app.wins.filter((w) => Date.now() - new Date(w.createdAt) > 7 * 864e5);
  let pool = (old.length ? old : app.wins).filter((w) => w.id !== lastShown);
  if (!pool.length) pool = app.wins;
  if (!pool.length) return say("there is nothing to look back on yet");
  pool = pool.flatMap((w) => (w.star ? [w, w] : [w]));
  const w = pool[Math.floor(Math.random() * pool.length)];
  lastShown = w.id;
  goTo(w, { zoom: true });
}
// Under the shut book: the same day in an earlier year, or failing that a month ago.
function onThisDay() {
  const now = new Date(), on = (d) => app.wins.find((w) => new Date(w.createdAt).toDateString() === d.toDateString());
  for (let y = 1; y <= 20; y++) {
    const d = new Date(now.getFullYear() - y, now.getMonth(), now.getDate());
    const w = d.getDate() === now.getDate() && on(d);
    if (w) return offer(y === 1 ? "a year ago today\u2026" : `${y} years ago today\u2026`, () => { hint.replaceChildren(); goTo(w, { zoom: true }); });
  }
  const d = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate()), w = d.getDate() === now.getDate() && on(d);
  if (w) offer("a month ago today\u2026", () => { hint.replaceChildren(); goTo(w, { zoom: true }); });
}
const tools = { find: openFind, year: openYear, back: lookBack };
initCards({ openNote: (id) => inBook(() => openNote(id), "notes"), notes: allNotes, wins: () => app.wins, store: () => app.store, goTo, closeLook });

// Something on a page other than the wins: open the book first if it is shut.
let begun; const ready = new Promise((r) => { begun = r; });      // everything is read from disk
async function inBook(fn, name = book.state === "open" ? shelfBook : "wins") {
  if (reading()) await closeReader();
  if (ui.modal) return;
  await ready;
  while (book.state === "moving" || taking) await wait(60);
  closeLook();
  await atBook(name);
  if (book.state === "shut") { bookEl.classList.remove("hover"); await open(); }
  await fn();
}

addEventListener("keydown", (e) => {
  const typing = e.target.closest?.("input, textarea, [contenteditable]"), key = e.key.toLowerCase();
  if (e.key === "F11") { e.preventDefault(); return desktop.fullscreen(); }
  if ((e.ctrlKey && key === "k") || (key === "?" && !typing)) { e.preventDefault(); if (!greeting()) openQuick(); return; }
  if (e.ctrlKey && key === "z" && !typing && !ui.modal && takeBack()) return e.preventDefault();
  if (e.ctrlKey && key === "w") { e.preventDefault(); return desktop.hide(); }
  if (ui.modal || typing || greeting() || e.altKey || e.metaKey) return;
  if (!e.ctrlKey && /^[1-4]$/.test(key)) { e.preventDefault(); const k = ["wins", "today", "notes", "habits"][key - 1]; return inBook(() => setSection(k, { turn: !room }), k); }
  if (room && !e.ctrlKey && !(e.target.closest?.("button") && (key === " " || key === "enter")) && room.keys(e, key)) return e.preventDefault();
  const go = e.ctrlKey ? { f: openFind }[key] : { n: section() === "notes" ? () => newNote() : writeWin, "/": openFind, f: openFind, y: openYear, r: lookBack }[key];
  if (go) { e.preventDefault(); go(); }
});

// ---------------------------------------------------------------- the box for anything
const visit = (name) => () => inBook(() => { showDay(null); setSection(name, { turn: !room }); }, name);
initQuick({
  closeLook, nameOf, habits: live, wins: () => app.wins, notes: allNotes, goTo,
  openNote: (id) => inBook(() => openNote(id), "notes"),
  books: () => library, readBook,
  commands: () => [
    { text: "write a win", key: "N", run: writeWin }, { text: "add pictures", run: pickPictures },
    { text: "today", key: "2", run: visit("today") }, { text: "notes", key: "3", run: visit("notes") }, { text: "habits", key: "4", run: visit("habits") },
    { text: "start a new note", run: () => inBook(() => newNote(), "notes") },
    { text: "find something", key: "F", run: openFind }, { text: "see the whole year", key: "Y", run: openYear }, { text: "look back at an old win", key: "R", run: lookBack },
    { text: "cover, pages, desk and other settings", run: () => inBook(openLook) },
    { text: "add a book to the shelf", run: () => openFinder("books") },
    ...(room ? [{ text: "play a record", key: "A", run: () => aside("crate") }, { text: "add an album", run: openAlbums }, { text: "go to the record player", key: "M", run: () => aside("deck") },
      { text: "look along the shelf", key: "S", run: () => aside("shelf") }, ...room.drawers.all.map((d) => ({ text: `open the drawer: ${d.name}`, key: d.n === 1 ? "D" : "", run: () => aside("drawer:" + d.n) })), { text: room.candle.lit ? "blow out the candle" : "light the candle", run: () => room.light() }, ...(room.nooked ? [] : [{ text: "make a hiding place behind a book", run: async () => { await aside("shelf"); room?.makeNook(); } }])] : []),
    book.state === "open" ? { text: "close the book", key: "esc", run: closeDiary } : { text: "open the book", run: openDiary },
  ],
  async tick(h) { const was = $("toast").firstChild; if (await act("tick", h.id, dayNow(), true) && $("toast").firstChild === was)     // a round number of days is said instead
    toast(`ticked: ${h.name}`, () => act("tick", h.id, dayNow(), false)); },
  async todo(text) { if (await act("addTodo", text)) { const t = plan.todos.at(-1); toast("on today's list", () => takeTodo(t)); } },
  win: (text) => keep({ kind: "note", text: text.slice(0, 2000) }),
  async note(text) {
    try { const n = await desktop.addNote({ title: "", body: text }); await refresh(); toast("kept as a note", async () => { await desktop.removeNote(n.id).catch((e) => say(e.message)); refresh(); }); }
    catch (e) { say("could not keep that: " + e.message); }
  },
  async habit(text) { if (await act("addHabit", text, 7)) toast("a new habit, every day", () => { const h = plan.habits.find((x) => x.name === text.replace(/\s+/g, " ")); if (h) act("removeHabit", h.id); }); },
});
// The other books on the shelf. Without the room they open just as well, only not out of anybody's hands.
let library = [];
const readLibrary = async () => { library = await desktop.books().catch((e) => { say("could not read your books: " + e.message); return library; }); };
async function readBook(id) {
  if (ui.modal || taking || reading()) return;
  if (book.state === "open") await closeDiary(); await readLibrary();
  const b = library.find((x) => x.id === id); if (!b || taking) return; taking = true;
  try { const face = room ? await room.takeShelf(b, sizeUp()) : await (await import("./room/library.js")).jacket(b); await openReader(b, face); } catch (e) { console.error(e); say("that book would not open: " + e.message); if (room) await room.putBack(); } finally { taking = false; }
}
initReader({ desktop, say, up: () => room?.dim(true), async down() { taking = true; await room?.raise(sizeUp()); }, win: (text) => keep({ kind: "note", text }, "quiet"),
  async closed(b) { taking = true; try { if (room) await room.putBack(sizeUp()); await readLibrary(); if (b?.gone) await room?.shelve(); } finally { taking = false; greet(); } } });
async function shelved() { await readLibrary(); if (room) { room.go("room"); await room.shelve(); } }
readLibrary();
async function aside(v) { if (book.state === "open") await closeDiary(); room?.go(v); }
initThing({ desktop, say, toast, changed: async () => { await room?.stow(); }, hidden: async () => { await room?.look(); }, drawers: () => room?.drawers.all || [], spot: (n) => room?.drawers.spot(n) });
initAlbums({ desktop, books: () => library, shelved, list: () => room?.records.list || [], async added(a) { if (room) { await room.load(); room.records.show(a.id); await aside("crate"); } } });
$("rMenu").onclick = openQuick;
// Under the shut book: what the day still holds. An anniversary offer goes before it.
function greet() {
  decorate();
  if (greeting() || (hint.firstChild && !hint.dataset.day)) return;
  const h = new Date().getHours(), k = dayNow(), n = plan.todos.filter((t) => !t.doneOn).length, left = live().filter((x) => x.goal === 7 && !x.days[k]).length;
  const rest = [n && `${n} to do`, left && `${left} ${left === 1 ? "habit" : "habits"} left`].filter(Boolean).join(", ");
  const wrote = app.wins.some((w) => w.id !== prefs.get("example", null) && new Date(w.createdAt).toDateString() === new Date().toDateString());
  offer(`good ${h < 5 ? "night" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}. ${rest || (wrote ? "that is everything for today" : "what went well today?")}`,
    rest || wrote ? visit("today") : writeWin);
  hint.dataset.day = k;
}

// ---------------------------------------------------------------- from the tray, the command line or the reminder
const TYPES = { jpg: "jpeg", jpeg: "jpeg", webp: "webp", gif: "gif", bmp: "bmp", avif: "avif" };
async function command(c) {
  if (reading()) {                                    // a record can be stopped without putting the book down
    if (c.cmd === "music" && room?.records.album) return room.records.cue(room.records.state === "off");
    if (!["reload", "refresh"].includes(c.cmd)) { while (taking) await wait(60); await closeReader(); }
  }
  while (ui.modal || book.state === "moving") await wait(100);      // whatever is open is finished first
  if (c.cmd === "write") writeWin();
  else if (c.cmd === "find") openFind();
  else if (c.cmd === "quick") openQuick();
  else if (c.cmd === "random") lookBack();
  else if (["today", "notes", "habits"].includes(c.cmd)) visit(c.cmd)();
  else if (c.cmd === "music") aside("deck").then(() => { if (room?.records.album) room.records.cue(room.records.state === "off"); });
  else if (c.cmd === "refresh") refresh();
  else if (c.cmd === "reload") loadWins().then(redraw);
  else if (c.cmd === "text") keep({ kind: "note", text: c.text.slice(0, 2000) });
  else if (c.cmd === "pictures") addPictures(c.list.map((p) => new File([p.data], p.name,
    { type: "image/" + (TYPES[p.name.split(".").pop().toLowerCase()] || "png"), lastModified: p.time || Date.now() })));
}

// ---------------------------------------------------------------- start
book.old = wantRoom() && !!prefs.get("welcomed", false);
await loadArt(prefs.get("cover", "black")).catch(() => loadArt("black"));   // a cover whose art is not here yet
placePages();
placeSections();
document.fonts?.ready.then(() => { if (book.state === "shut") settle(); });   // the card's height changes with its font
await hello({ open: () => (wantRoom() ? enterRoom() : openDiary()), done() { settle(); whenIdle(() => setWins(app.wins, app.store, { jump: false })); } });
settle();
// test hook: hold the motion at any point, and look at state
window.__lwa = { app, book, pages, writeWin, ui, turn: turnDebug, pose(v) { book.state = v >= 1 ? "open" : v > 0 ? "moving" : "shut"; bookEl.classList.toggle("busy", v > 0); book.t = v; draw(); } };
await loadWins();
await initSections({ desktop, say, turning, quick: openQuick, planned: greet, visit: (k) => visit(k)(), home: closeDiary, panTo, goTo, writeWin, closeLook, wins: () => app.wins, keepText: (text) => keep({ kind: "note", text: text.slice(0, 2000) }) });
{ const notes = window.__flush; window.__flush = () => Promise.all([notes?.(), flushReader(), flushThing()]); }
window.__shut = async () => { await flushThing(); room?.shutNook(); if (room?.mode === "nook") room.go("room"); };       // out of sight: what is hidden is shut away
document.addEventListener("visibilitychange", () => { if (document.hidden) window.__shut(); });
if (wantRoom() && !greeting()) await enterRoom();
begun();
window.__lwa.ready = true; Object.defineProperty(window.__lwa, "room", { get: () => room }); window.__lwa.reader = readerDebug; window.__lwa.readBook = readBook;
// An empty diary gets one example win taped in, once, so it is clear what goes here. It can be removed like any other.
if (!app.wins.length && !prefs.get("example", null)) {
  try {
    const blob = await (await fetch("art/example.png")).blob();
    const w = await app.store.add({ kind: "screenshot", text: "this made my week", blob });
    prefs.set("example", w.id);
    await loadWins();
  } catch { /* the diary just starts empty */ }
}
greet();
onThisDay();
// A half-typed note comes back where it was.
const draft = prefs.get("draft", null), at = draft ? app.wins.findIndex((w) => w.id === draft.id) : -1;
if (at >= 0 && book.state === "shut") { await openDiary(); setSection("wins"); whenIdle(() => { show(Math.floor(at / 4)); openZoom(draft.id, draft.text); }); }
desktop.onCommand(command);
desktop.ready();
