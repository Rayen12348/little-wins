// The room as a place to be in: what can be pointed at and picked up, where the camera goes, and the slips of paper that help.
import { THREE, canvas, damp, ease, fit } from "./kit.js";
import { buildScene } from "./scene.js";
import { makeRecords, clock, trackAt } from "./records.js";
import { REST, swingAt, EDGE } from "./deck.js";
import { LEATHER } from "./shelf.js";
import { $, prefs } from "../util.js";

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (text, fn, title, cls = "") => { const b = el("button", cls, text); b.type = "button"; b.onclick = fn; if (title) b.title = title; return b; };

export async function createRoom({ desktop, say, colors, titles, openBook, openNote, openPicture, addAlbums, readBook, addBook, openThing, busy }) {
  const view = $("room"), s = await buildScene(view, { colors, titles }), { gl, cam, rig, candle, deck, books, library, drawers, nook } = s;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let mode = "room", held = null, lastMove = 0, running = true, quality = Math.max(0.6, Math.min(0.92, prefs.get("sharp", 0.88))), slow = 16.7, dirty = true;
  const records = makeRecords({ scene: s.scene, deck, desktop, say, changed: () => { dirty = true; } });
  deck.volume = prefs.get("volume", 0.75); records.sound.volume(deck.volume);
  if (!prefs.get("candle", true)) candle.toggle(false);

  // ---------------------------------------------------------------- the clock tells the time
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.0475, 48), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvas(384, 384) })); dial.position.set(0, 0.091, 0.0545); s.clock.add(dial);
  let minute = -1;
  function tellTime() {
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); if (m === minute) return; minute = m;
    dial.material.map.redraw((g, w) => {
      const c = w / 2; g.fillStyle = "#efe2c2"; g.fillRect(0, 0, w, w); const sh = g.createRadialGradient(c, c, 60, c, c, c); sh.addColorStop(0, "rgba(120,80,30,0)"); sh.addColorStop(1, "rgba(90,56,20,.42)"); g.fillStyle = sh; g.fillRect(0, 0, w, w);
      g.fillStyle = g.strokeStyle = "#1d150c"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = '40px "IM Fell English SC", serif';
      ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((t, i) => { g.save(); g.translate(c, c); g.rotate((i / 12) * Math.PI * 2); g.fillText(t, 0, -136); g.restore(); });
      g.lineWidth = 2; for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.sin(a) * 166, c - Math.cos(a) * 166); g.lineTo(c + Math.sin(a) * (i % 5 ? 172 : 178), c - Math.cos(a) * (i % 5 ? 172 : 178)); g.stroke(); }
      const hand = (a, l, wd) => { g.save(); g.translate(c, c); g.rotate(a); g.beginPath(); g.moveTo(-wd, 22); g.lineTo(-wd * 0.7, -l * 0.6); g.lineTo(-wd * 1.5, -l * 0.7); g.lineTo(0, -l); g.lineTo(wd * 1.5, -l * 0.7); g.lineTo(wd * 0.7, -l * 0.6); g.lineTo(wd, 22); g.fill(); g.restore(); };
      hand((m / 720) * Math.PI * 2, 92, 6); hand(((m % 60) / 60) * Math.PI * 2, 140, 4); g.beginPath(); g.arc(c, c, 10, 0, 7); g.fill();
    });
  }

  // ---------------------------------------------------------------- what can be pointed at
  const hits = [], ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(), at = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const inDrawer = () => { plane.set(UP, -drawers.height()); return ray.ray.intersectPlane(plane, at); };
  const thing = (obj, name, label) => { obj.traverse((o) => { o.userData.thing = name; }); hits.push(obj); things[name] = { obj, label }; };
  const things = {};
  for (const [k, b] of Object.entries(books)) thing(b.root, "book:" + k, () => (k === "wins" ? titles.wins : k));
  thing(deck.root, "deck", () => (mode === "deck" ? "" : records.album ? `${records.album.title}` : "the record player"));
  thing(deck.disc, "disc", () => (mode === "deck" ? (deck.wantSwing > swingAt(EDGE) ? `turn it over: side ${records.sides[(records.side + 1) % records.sides.length]?.letter}` : "") : records.album?.title));
  const grab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 0.55)); grab.position.set(1.35, 0.02, 0.05); grab.visible = false; deck.root.children.find((o) => o.position.x === 1.65 && o.isGroup).children.find((o) => o.isGroup).add(grab);
  thing(grab, "arm", () => (records.album ? "take hold of the arm and set the needle down" : "there is no record on yet"));
  const knobBox = (k, r) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.4)); m.position.y = 0.15; m.visible = false; k.add(m); return m; };
  thing(deck.volumeKnob, "volume", () => `volume ${Math.round(deck.volume * 100)}: drag or scroll`); knobBox(deck.volumeKnob, 0.36).userData.thing = "volume";
  thing(deck.powerKnob, "power", () => (deck.on ? "stop" : "start")); knobBox(deck.powerKnob, 0.3).userData.thing = "power";
  thing(records.crate, "crate", () => (mode === "crate" ? "" : records.list.length ? `your records (${records.list.length})` : "your records: none yet"));
  const flameBox = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 3.4)); flameBox.position.copy(candle.root.position).add(new THREE.Vector3(0, -0.6, 0)); flameBox.visible = false; s.scene.add(flameBox);
  thing(flameBox, "candle", () => (candle.lit ? "blow it out" : "light it"));
  thing(s.note, "note", () => "today");
  thing(library.solid, "shelf", (n) => { const b = library.at(+n.slice(6)); return b ? [b.title, b.author].filter(Boolean).join(", ") : ""; });
  thing(s.card, "addbook", () => "put another book on the shelf");
  if (s.art) thing(s.art.parent.isGroup ? s.art.parent : s.art, "frame", () => "one of your wins");

  for (const d of drawers.all) thing(d.front, "drawer:" + d.n, () => (mode === "drawer" && drawers.open === d ? "push it shut" : `${d.name}${d.count ? ` (${d.count})` : ": empty"}`));
  const called = (n) => (n.startsWith("kept:") ? nook.find(n.slice(5))?.title || "" : n === "nook" ? "" : n.startsWith("item:") ? drawers.find(n.slice(5))?.t.title || "" : n === "inside" ? "" : (n.startsWith("shelf:") ? things.shelf : things[n]).label(n));
  const aim = (e) => { ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, cam); };
  function under(e) {
    aim(e);
    let best = null;
    for (const h of ray.intersectObjects(drawers.open ? [...hits, drawers.open.body] : mode === "nook" ? [...hits, nook.body] : hits, true)) {
      let o = h.object, n = o.userData.thing; while (!n && o.parent) { o = o.parent; n = o.userData.thing; }
      if (!n) continue;
      if (n === "shelf") n = "shelf:" + h.instanceId;
      if (n === "disc" && !deck.disc.visible) continue;
      if (n === "arm") return { name: n, h };                        // the arm is thin: near enough is good enough
      best ??= { name: n, h };
      if (h.distance > best.h.distance + 0.9) break;
    }
    return best;
  }

  // ---------------------------------------------------------------- slips of paper
  const ui = $("roomUi"), label = $("rLabel"), back = $("rBack"), panel = $("rPanel"), help = $("rHelp");
  back.onclick = () => go("room");
  let over = null;
  function hover(e) {
    const u = e && !busy() && mode !== "book" ? under(e) : null, name = u?.name || null;
    if (name !== over) { over = name; library.hover(name?.startsWith("shelf:") ? library.at(+name.slice(6))?.id : null); drawers.hover(name); nook.hover(name); document.body.style.cursor = name && called(name) ? (name === "arm" || name.startsWith("item:") ? "grab" : "pointer") : ""; }
    const text = name ? called(name) : "";
    label.hidden = !text; if (!text) return;
    if (label.textContent !== text) label.textContent = text;
    label.style.left = Math.min(innerWidth - label.offsetWidth - 8, e.clientX + 16) + "px"; label.style.top = Math.max(6, e.clientY - 36) + "px";
  }
  const TIPS = { room: "every book opens \u00b7 scroll up to the shelf, down to the drawers \u00b7 choose a record \u00b7 click the candle", shelf: "move the mouse to look along the shelf \u00b7 click a book to read it", crate: "scroll or \u2190 \u2192 to leaf through \u00b7 enter plays it", deck: "drag the arm onto the record, or pick a track", drawers: "click a drawer to pull it out", drawer: "drop files or pictures in, or paste them \u00b7 drag things about \u00b7 click one to look at it" };
  function slips() {
    const shown = mode !== "book";
    ui.hidden = !shown; back.hidden = mode === "room"; panel.hidden = !["deck", "crate", "drawer", "nook"].includes(mode);
    help.textContent = shown && picking ? "take hold of the book that is to guard it, and draw it down towards you \u00b7 esc: never mind" : shown && mode !== "nook" && (prefs.get("seen." + mode, 0) < 4) ? TIPS[mode] : "";
    panel.className = mode;
    if (mode === "deck") deckSlip(); else if (mode === "crate") crateSlip(); else if (mode === "drawer") drawerSlip(); else if (mode === "nook") nookSlip();
  }
  function deckSlip() {
    const a = records.album;
    if (!a) { panel.replaceChildren(el("div", "pTitle", "no record on"), btn(records.list.length ? "choose one from the crate" : "find an album", () => (records.list.length ? go("crate") : addAlbums()), "", "big")); return; }
    const lifted = records.state === "off", tools = el("div", "pTools"), list = el("div", "pTracks");
    tools.append(btn(lifted ? "needle down" : "lift the needle", () => records.cue(lifted), "space"), btn("turn it over", () => records.flip(), "B"), btn("another record", () => go("crate")), btn("put it away", () => records.putAway()));
    const y = panel.querySelector(".pTracks")?.scrollTop || 0;
    records.sides.forEach((sd, n) => {
      list.append(el("div", "pSide" + (n === records.side ? " on" : ""), `side ${sd.letter}`));
      sd.tracks.forEach((t, i) => { const now = n === records.side && i === records.track, b = btn("", () => records.playTrack(sd.first + i), "", "pTrack" + (now ? " now" : "")); b.append(el("span", "", t.title), el("i", "", now ? "" : clock(t.seconds))); if (now) b.id = "pNow"; list.append(b); });
    });
    panel.replaceChildren(el("div", "pTitle", a.title), el("div", "pBy", [a.artist, a.year].filter(Boolean).join(", ")), list, tools);
    list.scrollTop = y;
  }
  let sure = 0;
  function crateSlip() {
    const a = records.current, tools = el("div", "pTools");
    if (!a) { panel.replaceChildren(el("div", "pTitle", "the crate is empty"), el("div", "pBy", "find an album on YouTube Music, or add a folder of your own"), btn("add an album", addAlbums, "", "big")); return; }
    const on = records.album?.id === a.id, bin = btn("take it out", async () => {
      if (Date.now() - sure > 3500) { sure = Date.now(); bin.textContent = "to the trash?"; setTimeout(() => { if (bin.isConnected) bin.textContent = "take it out"; }, 3400); return; }
      sure = 0; try { await desktop.removeAlbum(a.id); await load(); } catch (e) { say("could not take that out: " + e.message); }
    }, a.source === "folder" ? "your music files stay where they are" : "");
    tools.append(btn("\u2190", () => records.browse(-1)), btn("\u2192", () => records.browse(1)), btn("add an album", addAlbums), bin);
    const total = a.tracks.reduce((n, t) => n + t.seconds, 0);
    panel.replaceChildren(el("div", "pTitle", a.title), el("div", "pBy", [a.artist, a.year, `${a.tracks.length} tracks, ${Math.round(total / 60)} min`].filter(Boolean).join(", ")),
      btn(on ? "it is on the player" : "play this one", () => play(a), "enter", "big"), tools);
  }
  // The slip beside an open drawer: what it is called, what is in it, and ways to put something in.
  function drawerSlip() {
    const d = drawers.open; if (!d) return; const was = panel.querySelector(".dName"); if (was && document.activeElement === was && was.dataset.n === String(d.n)) { was.nextSibling.replaceWith(inIt(d)); return; }
    const name = el("input", "pTitle dName"), tools = el("div", "pTools"); name.value = d.name; name.maxLength = 28; name.spellcheck = false; name.dataset.n = d.n; name.title = "what this drawer is called"; name.setAttribute("aria-label", "What this drawer is called");
    name.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { if (e.key === "Escape") name.value = d.name; name.blur(); } };
    name.onblur = async () => { if (name.value.trim() === d.name) return; try { d.label(await desktop.nameDrawer(d.n, name.value)); name.value = d.name; } catch (e) { say(e.message); } };
    tools.append(btn("write a slip", () => openThing({ kind: "note", id: null, title: "", text: "", drawer: d.n })), btn("put a file in\u2026", choose), btn("paste", paste, "ctrl + V"), btn("its folder", () => desktop.openDrawer(d.n).catch((e) => say(e.message)), "the drawer is a folder on this computer"));
    const go2 = el("div", "pTools dNext"); for (const o of drawers.all) if (o !== d) go2.append(btn(`${o.n < d.n ? "\u2190 " : ""}${o.name}${o.n > d.n ? " \u2192" : ""}`, () => go("drawer:" + o.n)));
    const y = panel.querySelector(".pTracks")?.scrollTop || 0; panel.replaceChildren(name, inIt(d), tools, go2); panel.querySelector(".pTracks").scrollTop = y;
  }
  function inIt(d) {
    const list = el("div", "pTracks dList"), what = { picture: "picture", note: "slip", link: "link", music: "sound" };
    if (!d.things.length) list.append(el("div", "pBy", "nothing in it yet. drop a picture or a file here, or write something down"));
    for (const t of [...d.things].reverse()) { const b = btn("", () => openThing(t), "", "pTrack"); b.append(el("span", "", t.title), el("i", "", what[t.kind] || (t.folder ? "folder" : t.ext))); b.onmouseenter = () => drawers.hover("item:" + t.id); b.onmouseleave = () => drawers.hover(null); list.append(b); }
    if (d.count > d.things.length) list.append(el("div", "pBy", `and ${d.count - d.things.length} more in its folder`)); return list;
  }
  async function stow() { drawers.fill(await desktop.drawers()); dirty = true; if (running && last && mode !== "drawer") drawers.ready().catch(() => {}); }
  // Everything that can go in: files, a picture on the clipboard, words, an address.
  async function putIn(n, data, p) {
    const files = [...(data?.files || [])], text = files.length ? "" : (data?.getData("text/uri-list") || "").split(/[\r\n]+/).find((l) => /^https?:/i.test(l)) || data?.getData("text/plain") || "";
    if (!files.length && !text.trim()) return say("that cannot go in a drawer");
    let got = 0; for (const f of files) try { await desktop.putIn(n, f, drawers.spot(n, got ? null : p)); got++; } catch (e) { say(e.message, 7000); }
    if (text.trim()) try { await desktop.writeSlip(n, text, drawers.spot(n, p)); got++; } catch (e) { say(e.message); }
    if (got) { await stow(); if (mode !== "drawer" || drawers.open?.n !== n) go("drawer:" + n); }
  }
  async function choose() { const d = drawers.open; if (!d) return; try { if ((await desktop.putChosen(d.n, Array.from({ length: 12 }, () => drawers.spot(d.n)))).length) await stow(); } catch (e) { say(e.message, 7000); } }
  async function paste() {
    const d = drawers.open; if (!d) return;
    try { const c = await desktop.fromClipboard(); if (c.image) await desktop.putIn(d.n, new File([c.image], "picture.png"), drawers.spot(d.n)); else if (c.text?.trim()) await desktop.writeSlip(d.n, c.text, drawers.spot(d.n)); else return say("there is nothing to paste"); await stow(); } catch (e) { say(e.message); }
  }

  // ---------------------------------------------------------------- the place behind a book
  // Take hold of a book and draw it towards you. All of them give a little; one of them opens something.
  let tug = null, picking = false, stage = "", chosen = null, hidden = [], working = 0; const OWN = "own:";
  const bookAt = (n) => (n?.startsWith("shelf:") ? library.at(+n.slice(6))?.id : n?.startsWith("book:") ? OWN + n.slice(5) : null), standing = () => [...library.shown, ...Object.keys(books).map((k) => OWN + k)];
  function draw(id, k) { tug = id ? { id, k } : null; library.pull(id && !id.startsWith(OWN) ? id : null, k); }
  async function drawn(id) {
    try {
      if (picking) { picking = false; chosen = id; stage ||= "new"; return reveal(id); }
      if (stage || !(await desktop.nook("guards", id, standing())) || stage || !["room", "shelf"].includes(mode)) return; stage = "shut"; reveal(id);
    } catch (e) { say(e.message); }
  }
  function reveal(id) { records.sound.thud(0.7); go("nook"); nook.set(true); draw(id, 1); }
  // Shut again: the key is forgotten, and what was shown is taken out of the room.
  function shutNook() { if (!stage && !picking) return; stage = notice = ""; picking = false; hidden = []; chosen = null; draw(null); nook.set(false); panel.replaceChildren(); desktop.nook("lock").catch(() => {}); }
  const asked = (hint, fn) => { const f = el("input", "nWord"); f.type = "password"; f.placeholder = hint; f.autocomplete = "off"; f.spellcheck = false; f.setAttribute("aria-label", hint); f.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); fn(); } if (e.key === "Escape") { e.preventDefault(); go("room"); } }; return f; };
  function nookSlip() {
    if (stage === "open") {
      const list = el("div", "pTracks dList"), tools = el("div", "pTools"), sort = { note: "note", picture: "picture", music: "sound", video: "film" };
      if (!hidden.length) list.append(el("div", "pBy", "nothing in it yet"));
      for (const t of [...hidden].reverse()) { const b = btn("", () => openThing(t), "", "pTrack"); b.append(el("span", "", t.title), el("i", "", sort[t.kind] || t.ext)); b.onmouseenter = () => nook.hover("kept:" + t.id); b.onmouseleave = () => nook.hover(null); list.append(b); }
      tools.append(btn("write a note", writeHidden, "N"), btn("hide a file\u2026", chooseHidden), btn("paste", pasteHidden, "ctrl + V"), btn("another book or words", () => { stage = "again"; picking = true; hold2(); }));
      panel.replaceChildren(el("div", "pTitle", working ? "putting it away\u2026" : "nobody knows"), list, el("div", "pBy nSay" + (notice ? " bad" : ""), notice || "drop files here. a file you hide is sealed in here and removed from where it was, not copied"), tools); return;
    }
    if (panel.dataset.stage === stage && panel.querySelector(".nWord")) return; panel.dataset.stage = stage;
    const line = el("div", "pBy nSay"), fail = (t) => { line.textContent = t; line.classList.add("bad"); nook.no(); };
    if (stage === "shut") {
      const f = asked("the words", async () => { if (f.disabled || !f.value) return; f.disabled = true; let ok = false; try { ok = await desktop.nook("open", f.value); } catch (e) { fail(e.message); f.disabled = false; return; } if (mode !== "nook" || stage !== "shut") return desktop.nook("lock"); f.value = ""; if (!ok) { f.disabled = false; f.focus(); return fail("no."); } unlocked(); });
      panel.replaceChildren(el("div", "pTitle", "say the words"), f, line); f.focus(); return;
    }
    const a = asked("the words that open it", () => b.focus()), b = asked("once more", done), go2 = btn(stage === "new" ? "make it" : "from now on", done, "", "big");
    async function done() {
      if (a.disabled) return; if (a.value !== b.value) return fail("those two are not the same"); a.disabled = b.disabled = go2.disabled = true;
      try { await desktop.nook("make", chosen, a.value); } catch (e) { a.disabled = b.disabled = go2.disabled = false; return fail(e.message); } a.value = b.value = ""; me.nooked = true; if (mode !== "nook") return desktop.nook("lock"); unlocked();
    }
    line.textContent = "only these words open it, and they are kept nowhere. if you forget them, what is in here is lost for good";
    panel.replaceChildren(el("div", "pTitle", stage === "new" ? "a place nobody knows" : "another book, other words"), a, b, line, go2); a.focus();
  }
  function hold2() { draw(null); nook.set(false); nook.empty(); mode = "shelf"; rig.view = "shelf"; slips(); }      // to choose another book it stays unlocked, but out of sight
  async function unlocked() { stage = "open"; delete panel.dataset.stage; records.sound.thud(0.4); await look(); }
  async function look() { if (stage !== "open") return; const l = (await desktop.nook("list")).map((t) => ({ ...t, nook: true, src: "nook/" + t.id })); if (stage !== "open") return; hidden = l; dirty = true; await nook.lay(l); }
  const writeHidden = () => { if (stage === "open") openThing({ kind: "note", id: null, title: "", nook: true }); };
  let notice = ""; const tell = (t) => { notice = t; dirty = true; };      // said on the slip itself, and it stays there: a word under the book is not seen from here
  async function putAway(jobs) {                        // one after the other; what cannot go in stays exactly where it is
    let got = 0; const left = [], bad = []; working++; tell("");
    for (const j of jobs) try { const r = await j(); got++; if (r?.left) left.push(r.name); if (r?.twin) bad.push("that file had a second name on this disk (a hard link), and it is still there under that one"); } catch (e) { bad.push(e.message); }
    working--; dirty = true; if (got) await look().catch(() => {});
    if (left.length) tell(`it is hidden, but the original could not be removed: ${left.join(", ")}`); else if (bad.length) tell(bad[0]);
  }
  async function hide(data) {
    if (stage !== "open") return; const files = [...(data?.files || [])], text = files.length ? "" : data?.getData("text/plain") || "";
    if (files.length) await putAway(files.map((f) => () => desktop.stash(f))); else if (text.trim()) await putAway([() => desktop.nook("write", text)]);
  }
  async function chooseHidden() { try { const l = await desktop.nook("choose"); if (l.length) await putAway(l.map((f) => () => desktop.nook("put", f))); } catch (e) { tell(e.message); } }
  async function pasteHidden() { try { const c = await desktop.fromClipboard(); if (c.image) await putAway([() => desktop.nook("putBytes", "picture.png", c.image)]); else if (c.text?.trim()) await putAway([() => desktop.nook("write", c.text)]); else tell("there is nothing to paste"); } catch (e) { tell(e.message); } }
  setInterval(() => { if (stage && !busy() && !working && performance.now() - Math.max(lastMove, typed) > 300000) go("room"); }, 15000); let typed = 0; addEventListener("keydown", () => { typed = performance.now(); }, true);      // left alone, it shuts by itself

  async function play(a) {
    go("deck");
    await records.putOn(a);
    if (records.album?.id === a.id && prefs.get("autoneedle", true) && records.state === "off") records.playTrack(0);
  }

  // ---------------------------------------------------------------- going places
  function go(v) {
    if (mode === "book" || busy()) return;
    const n = v.startsWith("drawer:") ? +v.slice(7) : 0; if (n) v = "drawer"; if (v !== "nook" && !(picking && v === "shelf")) shutNook();
    mode = v; rig.view = n ? "drawer" + n : v; if ((drawers.open?.n || 0) !== n) { drawers.set(n); } records.look(v === "crate"); lastMove = performance.now(); dirty = true;
    if (v !== "nook") prefs.set("seen." + v, prefs.get("seen." + v, 0) + 1); label.hidden = true; slips();
  }
  // A book comes off the shelf: out by its spine, round to show its cover, up to the eye. The page takes over from there.
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), mid = new THREE.Vector3(), e0 = new THREE.Euler();
  const soften = (t) => t * t * t * (t * (t * 6 - 15) + 10);      // starts and stops without a trace
  let moving = null;
  const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
  function carry(b, k) {                                // b.spot: how large the shut book is on the page (px high, w wide), and how far from the middle
    const out = ease(Math.min(1, k / 0.36)), up = soften(Math.max(0, (k - 0.2) / 0.8)), { px, w, dx, dy } = b.spot;
    q1.copy(cam.quaternion).multiply(face);
    const one = b.h / px, far = one * innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), deep = 1 + ((w * one) / b.d - 1) * up;
    p1.set(dx * one, -dy * one, -far - b.t / 2 - 0.006).applyQuaternion(cam.quaternion).add(cam.position);
    p0.copy(b.home).add(mid.set(0, b.h / 2, -b.d / 2 + out * (b.d + 0.35)));
    b.root.quaternion.setFromEuler(e0.set(0, 0, (b.tilt || 0) * (1 - out))).slerp(q1, up); mid.copy(p0).lerp(p1, up); mid.y += Math.sin(up * Math.PI) * 0.3;
    b.root.scale.z = deep; b.shine(up); b.root.position.copy(mid).sub(p0.set(0, b.h / 2, (-b.d / 2) * deep).applyQuaternion(b.root.quaternion));
  }
  const slide = (b, from, to, ms) => new Promise((done) => { let t = 0, over = false; const end = () => { if (over) return; over = true; moving = null; carry(b, to); done(); }; moving = (dt) => { t += dt * 1000; if (t >= ms) end(); else carry(b, from + (to - from) * (t / ms)); }; setTimeout(end, ms + 700); });

  // ---------------------------------------------------------------- hands
  let grip = null;
  const onDeck = (e) => { aim(e); plane.set(new THREE.Vector3(0, 1, 0), -(deck.armY - 0.15)); if (!ray.ray.intersectPlane(plane, at)) return null; return deck.root.worldToLocal(at); };
  view.addEventListener("pointerdown", (e) => {
    if (e.button || busy() || mode === "book") return;
    lastMove = performance.now();
    const u = under(e); grip = { name: u?.name || null, x: e.clientX, y: e.clientY, u, vol: deck.volume, moved: false };
    try { view.setPointerCapture(e.pointerId); } catch { /* fine */ }
    if (grip.name?.startsWith("item:")) { const o = (grip.item = drawers.find(grip.name.slice(5))), p = o && inDrawer(); if (p) { const l = drawers.local(p); grip.off = { x: l.x - o.x, z: l.z - o.z }; } }
    if (grip.name === "arm") {
      records.sound.wake();
      if (!records.album) return;
      const p = onDeck(e); grip.off = p ? deck.swing - deck.swingTo(p) : 0; deck.held = true; records.hold(); document.body.style.cursor = "grabbing"; label.hidden = true;
    }
  });
  let px = 0, aimed = null;
  view.addEventListener("pointermove", (e) => {
    lastMove = performance.now();
    rig.tx = (e.clientX / innerWidth) * 2 - 1; rig.ty = (e.clientY / innerHeight) * 2 - 1;
    if (!grip) {                                       // a hand going past the flame stirs the air
      const f = at.copy(candle.root.position).setY(candle.root.position.y + 0.6).project(cam), d = Math.hypot((f.x + 1) / 2 * innerWidth - e.clientX, (1 - f.y) / 2 * innerHeight - e.clientY);
      if (d < 110) candle.draught(((e.clientX - px) / 60) * (1 - d / 110)); px = e.clientX;
      aimed = e; return;
    }
    if (Math.hypot(e.clientX - grip.x, e.clientY - grip.y) > 5) grip.moved = true;
    const tome = grip.moved && !stage.replace("again", "") && (mode === "room" || mode === "shelf") && (grip.tome ??= bookAt(grip.name));
    if (tome) { const k = Math.max(0, Math.min(1, (e.clientY - grip.y) / 130)); label.hidden = true; draw(tome, k); if (k === 1 && !grip.drawn) { grip.drawn = true; drawn(tome); } return; }
    if (grip.item && grip.moved && drawers.open) { if (!grip.item.held) { drawers.pick(grip.item); document.body.style.cursor = "grabbing"; label.hidden = true; } aim(e); const p = inDrawer(); if (p && grip.off) drawers.drag(grip.item, p, grip.off); }
    else if (grip.name === "arm" && deck.held) { const p = onDeck(e); if (p) deck.wantSwing = Math.max(swingAt(0.56), Math.min(REST + 0.05, deck.swingTo(p) + grip.off)); }
    else if (grip.name === "volume") setVolume(grip.vol + (grip.y - e.clientY + e.clientX - grip.x) / 220);
    else if (mode === "crate" && Math.abs(e.clientX - grip.x) > 46) { records.browse(e.clientX > grip.x ? -1 : 1); grip.x = e.clientX; slips(); }
  });
  view.addEventListener("pointerleave", () => { aimed = null; hover(null); rig.tx = rig.ty = 0; label.hidden = true; });
  function letGo(e) {
    const g = grip; grip = null; if (!g) return; if (g.tome && mode !== "nook") draw(null);
    if (g.name === "arm" && deck.held) { deck.held = false; document.body.style.cursor = ""; if (!g.moved) { if (mode !== "deck") go("deck"); records.drop(); } else records.drop(); return; }
    if (g.item?.held) { document.body.style.cursor = "grab"; const o = g.item, l = drawers.drop(o); Object.assign(o.t, l); const d = drawers.open; if (d) d.things = d.items.map((i) => i.t); desktop.placeThing(o.t.id, l).catch((e) => say(e.message)); return; }
    if (!g.moved && e.type === "pointerup") click(g);
  }
  view.addEventListener("pointerup", letGo); view.addEventListener("pointercancel", letGo);
  function click({ name, u }) {
    if (!name) { if (mode !== "room") go("room"); return; }
    if (name === "inside" || name === "nook") return;
    if (name.startsWith("kept:")) { const t = hidden.find((x) => x.id === name.slice(5)); return t && openThing(t); }
    if (tug && bookAt(name) === tug.id) return go("room");      // pushed back in
    if (picking) return;
    if (name.startsWith("item:")) { const o = drawers.find(name.slice(5)); return o && openThing(o.t); }
    if (name.startsWith("drawer:")) { const n = +name.slice(7); return go(mode === "drawer" && drawers.open?.n === n ? "room" : "drawer:" + n); }
    if (name.startsWith("shelf:")) { const b = library.at(+name.slice(6)); return b && readBook(b.id); }
    if (name === "addbook") return addBook();
    if (name.startsWith("book:")) return openBook(name.slice(5));
    if (name === "candle") return light();
    if (name === "note") return openNote();
    if (name === "frame") return openPicture();
    if (name === "power") { deck.on = !deck.on; records.sound.wake(); return; }
    if (name === "crate") {
      const a = records.sleeveOf(u.h.object);
      if (mode === "crate") { if (a && a.id === records.current?.id) play(a); else if (a && a.id !== records.album?.id) { records.show(a.id); slips(); } else if (!a) go("room"); return; }
      if (a && a.id === records.album?.id) return go("deck");
      return records.list.length ? go("crate") : (go("crate"), addAlbums());
    }
    if (mode !== "deck") return go("deck");
    if (name === "disc" && deck.wantSwing > swingAt(EDGE)) records.flip();
  }
  function setVolume(v) { deck.volume = Math.max(0, Math.min(1, v)); records.sound.volume(deck.volume); prefs.set("volume", +deck.volume.toFixed(2)); }
  let wheel = 0, climbed = 0;
  view.addEventListener("wheel", (e) => {
    e.preventDefault(); lastMove = performance.now();
    if (mode === "book") return;
    if (over === "volume") return setVolume(deck.volume - Math.sign(e.deltaY) * 0.04);
    if (mode === "room" || mode === "shelf" || mode === "drawers") {       // up to the shelf, down to the drawers
      if (performance.now() - climbed < 450) { wheel = 0; return; } wheel += e.deltaY; if (Math.abs(wheel) > 60) { const floors = ["shelf", "room", "drawers"], to = floors[floors.indexOf(mode) + Math.sign(wheel)]; wheel = 0; if (to) { climbed = performance.now(); go(to); } } return; }
    if (mode === "crate") { wheel += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY); if (Math.abs(wheel) > 50) { records.browse(Math.sign(wheel)); wheel = 0; slips(); } }
  }, { passive: false });
  view.addEventListener("contextmenu", (e) => e.preventDefault());
  function light(on) { candle.toggle(on); prefs.set("candle", candle.lit); label.hidden = true; }

  // ---------------------------------------------------------------- every frame
  let last = performance.now(), tick = 0, w = 0, h = 0, time = 0, soft = 1, skipped = false;
  const TOP = 0.92, MOST = 1.5e6;                                  // candlelight is soft: more pixels than this are not seen, only paid for
  function size() {
    const q = quality * soft; if (w === innerWidth && h === innerHeight && size.q === q) return;
    const turned = w !== innerWidth || h !== innerHeight; w = innerWidth; h = innerHeight; size.q = q;
    gl.setPixelRatio(Math.min(devicePixelRatio || 1, Math.sqrt(MOST / (w * h))) * q); gl.setSize(w, h, false); if (turned) { cam.aspect = w / h; cam.updateProjectionMatrix(); s.frameUp(99); }
  }
  // Smooth comes before sharp: when frames keep arriving late the picture is made a little softer, and a while later sharper again if there is room.
  // (Only lateness tells. A graphics chip slows itself down when it has little to do, so its own timings mislead.)
  let beat = 16.7, seen = 0, late = 0, calmly = 0, tried = null, truce = performance.now() + 5000;
  function judge(real, t) {
    if (moving || soft < 1 || real > 120 || document.hidden) { seen = late = 0; return; }
    seen++; if (real < beat) beat = Math.max(4, beat * 0.9 + real * 0.1); if (real > beat * 1.5) late++; slow = slow * 0.96 + real * 0.04;
    if (seen < 90) return;
    const set = (q) => { quality = +q.toFixed(3); prefs.set("sharp", quality); }, was = tried; tried = null;
    if (was && late > was.late * 0.7) { set(was.quality); truce = t + 45000; }        // it did not help: something else is keeping the machine busy
    else if (late > 12 && t > truce && quality > 0.6) { tried = { late, quality }; calmly = 0; set(Math.max(0.6, quality * 0.88)); }
    else if (late < 3 && ++calmly > 20 && quality < TOP) { calmly = 0; set(Math.min(TOP, quality * 1.06)); }
    seen = late = 0;
  }
  let lamp = candle.lit ? 1 : 0, shade = 0, veiled = "", told = ""; const veil = $("veil");
  function advance(dt) {
    time += dt;
    candle.update(time, dt, calm); deck.update(time, dt); records.update(time, dt); tellTime();
    for (const b of Object.values(books)) if (b !== held && !moving) { const o = over === "book:" + b.key && mode !== "book" ? 0.34 : 0; const k = tug?.id === OWN + b.key ? tug.k : 0; b.pull = damp(b.pull || 0, k, 13, dt); b.root.rotation.x = b.pull * 0.3; b.root.position.z = damp(b.root.position.z, b.home.z + Math.max(o, k * 0.85), 9, dt); }     // the one you point at leans out a little
    if (moving) moving(dt); else if (mode === "book" && held?.root.visible) carry(held, 1); library.update(dt); drawers.update(dt); nook.update(dt); { const near = mode === "drawers" || mode === "drawer"; drawers.glow(near ? 0.02 : 0.02 + 0.22 * candle.level, near ? 0 : 0.02 + 0.3 * candle.level); } library.glow.value = candle.level; if (aimed) { const e = aimed; aimed = null; hover(e); }
    const near = mode === "book" ? 9 : mode === "deck" ? 4.2 : mode === "crate" ? 5 : mode === "nook" ? 15 : mode === "drawer" ? 34 : mode === "drawers" ? 42 : 3;
    s.fill.position.copy(cam.position).lerp(rig.at, mode === "book" ? 0.15 : 0.35); s.fill.position.y += 1.6; s.fill.position.x -= 1.5; if (mode === "nook") s.fill.position.set(rig.at.x + 0.4, 6.2, 1.6); else if (mode === "drawer") s.fill.position.set(rig.at.x + 0.2, 2.7, 7.4); else if (mode === "drawers") s.fill.position.set(-1, 1.4, 11);
    s.fill.intensity = damp(s.fill.intensity, near * (0.12 + 0.88 * candle.level), mode === "book" ? 8 : 4, dt);
    s.shine(0.05 + 0.55 * candle.level); s.sky.intensity = 0.14 + 0.42 * candle.level; s.moon.intensity = 0.16 + 0.5 * (1 - Math.min(1, candle.level * 1.4));
    // The pages are lit by the same flame. Only a veil over them flickers: restyling the pages at every flicker would make them stutter.
    lamp = damp(lamp, candle.lit ? 1 : 0, 5, dt);
    shade = mode === "book" && document.body.classList.contains("reading") ? damp(shade, Math.max(0, Math.min(0.62, 0.06 + (1 - lamp) * 0.4 + (lamp - candle.level) * 0.5)), 5, dt) : 0;      // it comes over them slowly, so the book does not blink as it opens
    if (mode === "book") { const v = shade.toFixed(3); if (v !== veiled) veil.style.opacity = veiled = v; }
    const now = $("pNow"); const t = now && mode === "deck" && records.sides[records.side]?.tracks[records.track]; if (t) { const text = records.waiting ? "coming\u2026" : `${clock(Math.max(0, records.pos - records.sides[records.side].starts[records.track]))} / ${clock(t.seconds)}`; if (text !== told || now.lastChild.textContent !== text) now.lastChild.textContent = told = text; }
    if (dirty) { dirty = false; slips(); }
  }
  function frame(t) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!document.hasFocus() && !moving && t - lastMove > 1600 && ++tick % (t - lastMove > 30000 ? 3 : 2)) { skipped = true; return; }      // looking elsewhere: less often is enough
    const real = t - last, dt = Math.min(0.05, Math.max(0.001, real / 1000)); last = t;
    const to = mode === "book" && !moving && !held?.root.visible && document.body.classList.contains("reading") ? 0.3 : 1; if (soft !== to) soft = to < soft ? Math.max(to, soft - 0.14) : to;      // behind an open book the room goes out of focus
    if (!skipped) judge(real, t); skipped = false; size(); s.frameUp(dt); advance(dt); gl.render(s.scene, cam);
  }
  setInterval(() => { if (document.hidden && records.album) { const t = performance.now(); advance(Math.min(1.5, (t - last) / 1000)); last = t; } }, 500);
  async function load() { records.fill(await desktop.albums()); dirty = true; }
  await load().catch((e) => say("could not read your records: " + e.message));
  async function shelve() { await library.fill(await desktop.books()); candle.moved(); }
  await shelve().catch((e) => say("could not read your books: " + e.message));
  await stow().catch((e) => say("could not look into the drawers: " + e.message)); addEventListener("focus", () => { if (running && mode === "drawer") stow().catch(() => {}); });
  tellTime(); size(); s.frameUp(99); advance(0.02); for (let i = 0; i < 60; i++) candle.update(i / 30, 1 / 30, calm);
  await gl.compileAsync(s.scene, cam); requestAnimationFrame(frame); requestAnimationFrame(() => { view.classList.add("lit"); document.body.classList.add("settled"); });
  setTimeout(() => drawers.ready().catch(() => {}), 1800);
  slips();

  const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => (document.hidden ? setTimeout(r, 16) : requestAnimationFrame(r))); };
  async function hold(b, spot, ms) {
    shutNook(); held = b; b.spot = spot; mode = "book"; if (drawers.open) drawers.set(0); over = null; library.hover(null); document.body.style.cursor = ""; slips(); label.hidden = true;
    candle.draught(0.7); rig.view = "room"; await slide(b, 0, 1, calm ? 60 : ms);
  }
  const me = {
    get mode() { return mode; }, get candle() { return candle; }, records, deck, go, play, light, load, shelve, library, drawers, stow, putIn, paste, hide, look, shutNook, nooked: await desktop.nook("exists").catch(() => true),
    makeNook() { go("shelf"); picking = true; slips(); },
    get drawer() { return mode === "drawer" ? drawers.open?.n || 0 : 0; },
    // what is dropped on a drawer goes into it, open or not
    drawerAt(e) { if (mode === "drawer") return drawers.open?.n || 0; const n = under(e)?.name; return n?.startsWith("drawer:") ? +n.slice(7) : 0; }, where(e) { aim(e); return mode === "drawer" ? inDrawer() : null; }, scene: s, setVolume,
    stats: () => ({ quality, ms: slow, ...gl.info.render }),
    recolor(k, c) { books[k].recolor(c); }, retitle(k, t) { titles[k] = t; books[k].title(t); },
    note(lines) {
      s.noteTex.redraw((g, W, H) => {
        g.fillStyle = "#efe3c6"; g.fillRect(0, 0, W, H); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(120,86,40,${Math.random() * 0.07})`; g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 4, 1); }
        g.strokeStyle = "rgba(60,80,120,.17)"; for (let y = 110; y < H; y += 62) { g.beginPath(); g.moveTo(28, y); g.lineTo(W - 28, y); g.stroke(); }
        const font = getComputedStyle(document.documentElement).getPropertyValue("--hand") || "cursive"; g.textBaseline = "alphabetic"; g.textAlign = "left";
        lines.slice(0, 6).forEach((t, i) => { g.fillStyle = i ? "#1f2747" : "#8f2a20"; fit(g, t, 44, 100 + i * 62, W - 90, i ? 42 : 56, font); });
      });
    },
    picture(url) {
      if (!s.art || !url) return;
      new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; s.art.material = s.art.material.clone(); s.art.material.map = t; s.art.material.normalMap = null; s.art.material.needsUpdate = true; });
    },
    // A book off the shelf: up to the eye, straight, exactly the size of the cover that opens in its place.
    async take(k, spot) {
      const b = books[k]; b.root.position.copy(b.home); await hold(b, spot, 950); await b.ready; me.dim(true); await new Promise((r) => setTimeout(r, 100));
    },
    async takeShelf(data, spot) { shutNook(); mode = "book"; const b = await library.lift(data); await hold(b, spot, 1000); return b.face; },
    dim(on) { document.body.classList.toggle("reading", on); const b = held; if (on) setTimeout(() => { if (held === b && b && document.body.classList.contains("reading")) b.root.visible = false; }, 90); },
    // The page is about to let go of it: there it is again, in the same place, before the page is taken away.
    async raise(spot) { const b = held; if (!b) return; if (spot) b.spot = spot; b.root.visible = true; carry(b, 1); await frames(3); document.body.classList.remove("reading"); await frames(2); },
    async putBack(spot, ms = 850) {
      const b = held; if (!b) return; if (document.body.classList.contains("reading")) await me.raise(spot);
      await slide(b, 1, 0, calm ? 60 : ms); b.shine(0); b.root.scale.z = 1; if (b.free) b.free(); else { b.root.position.copy(b.home); b.root.quaternion.identity(); }
      held = null; mode = "room"; candle.draught(-0.4); slips();
    },
    already(k) { held = books[k]; held.root.visible = false; mode = "book"; document.body.classList.add("reading"); slips(); },
    sleep() { shutNook(); running = false; if (held?.free) { held.free(); held = null; } veil.style.opacity = 0; records.stop(); ui.hidden = true; },
    wake() { if (held) { held.shine(0); held.root.scale.z = 1; held.root.visible = true; held.root.position.copy(held.home); held.root.quaternion.identity(); held = null; } mode = "room"; rig.view = "room"; running = true; last = performance.now(); requestAnimationFrame(frame); slips(); },
    keys(e, key) {                                      // true: it was meant for the room
      if (mode === "book") return false;
      if (e.key === "Escape") { if (mode === "room" && !picking) return false; go("room"); return true; }
      if (key === " ") { if (!records.album) return false; records.cue(records.state === "off"); return true; }
      if (key === "m") { go(mode === "deck" ? "room" : "deck"); return true; }
      if (key === "d") { go(mode === "drawers" || mode === "drawer" ? "room" : "drawers"); return true; }
      if (mode === "drawer" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { const n = drawers.open.n + (e.key === "ArrowLeft" ? -1 : 1); if (n > 0 && n < 4) go("drawer:" + n); return true; }
      if (mode === "drawer" && key === "n") { openThing({ kind: "note", id: null, title: "", text: "", drawer: drawers.open.n }); return true; }
      if (mode === "nook" && key === "n") { writeHidden(); return true; }
      if (key === "s") { go(mode === "shelf" ? "room" : "shelf"); return true; }
      if (key === "a") { go("crate"); return true; }
      if (key === "b" && records.album) { records.flip(); return true; }
      if (mode === "crate" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { records.browse(e.key === "ArrowLeft" ? -1 : 1); return true; }
      if (mode === "crate" && e.key === "Enter" && records.current) { play(records.current); return true; }
      if (mode !== "crate" && records.album && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { records.skip(e.key === "ArrowLeft" ? -1 : 1); return true; }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { setVolume(deck.volume + (e.key === "ArrowUp" ? 0.05 : -0.05)); return true; }
      return false;
    },
  };
  return me;
}
