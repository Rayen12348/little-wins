// The crate of records, putting one on, and what the needle finds where it lands.
import { THREE, box, mesh, material, canvas, fit, damp, ease, SERIF } from "./kit.js";
import { OUTER, INNER, EDGE, REST, radiusAt, swingAt } from "./deck.js";
import { makeSound } from "./sound.js";

const LEAD = 2.2, SLEEVE = 3.1, AROUND = 14;
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------- an album laid out on its sides
// Two sides, or four, or six: about 25 minutes fit on one. The cut is made between tracks, wherever it comes out most even.
export function cutSides(tracks) {
  const total = tracks.reduce((s, t) => s + t.seconds, 0), n = Math.min(tracks.length, Math.max(2, 2 * Math.ceil(total / 3120))), out = [];
  let i = 0, left = total;
  for (let s = 0; s < n; s++) {
    const goal = left / (n - s), side = { letter: "ABCDEFGHIJKL"[s] || String(s + 1), first: i, tracks: [], starts: [], seconds: 0 };
    while (i < tracks.length - (n - s - 1) && (s === n - 1 || !side.tracks.length || side.seconds + tracks[i].seconds / 2 <= goal)) { side.starts.push(side.seconds); side.tracks.push(tracks[i]); side.seconds += tracks[i++].seconds; }
    side.inner = OUTER - (OUTER - INNER) * Math.max(0.4, Math.min(1, side.seconds / 1380));
    left -= side.seconds; out.push(side);
  }
  return out;
}
export const radiusOf = (side, t) => (t < 0 ? OUTER + (EDGE - 0.02 - OUTER) * Math.min(1, -t / LEAD) : OUTER - (OUTER - side.inner) * Math.min(1, t / side.seconds));
export const timeOf = (side, r) => (r > OUTER ? -LEAD * Math.min(1, (r - OUTER) / (EDGE - 0.02 - OUTER)) : ((OUTER - r) / (OUTER - side.inner)) * side.seconds);
export const trackAt = (side, t) => { let i = 0; while (i + 1 < side.starts.length && side.starts[i + 1] <= t) i++; return i; };

export function makeRecords({ scene, deck, desktop, say, changed }) {
  const sound = makeSound(), crate = new THREE.Group(); crate.position.set(-4.75, 0, -0.35); crate.rotation.y = 0.06; scene.add(crate);
  { // slatted, a little rough
    const wood = material("wood_table_worn", 3.4, { color: 0xd8cdb4, bump: 1.2 }), W = 3.6, D = 2.7;
    for (const z of [-D / 2, D / 2]) for (let k = 0; k < 3; k++) crate.add(mesh(box(W, 0.5, 0.09, 0.02), wood, 0, 0.34 + k * 0.58, z));
    for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) { for (let k = 0; k < 3; k++) { const m = mesh(box(D - 0.09, 0.5, 0.09, 0.02), wood, x, 0.34 + k * 0.58, 0); m.rotation.y = Math.PI / 2; crate.add(m); } for (const z of [-D / 2 + 0.12, D / 2 - 0.12]) crate.add(mesh(box(0.14, 1.75, 0.14, 0.02), wood, x * 0.955, 0.92, z)); }
    crate.add(mesh(box(W - 0.1, 0.08, D - 0.1, 0.01), wood, 0, 0.09, 0));
    const tag = mesh(new THREE.PlaneGeometry(1.5, 0.36), new THREE.MeshStandardMaterial({ map: canvas(480, 116, (g, w, h) => { g.fillStyle = "#33210f"; g.textAlign = "center"; g.textBaseline = "middle"; g.globalAlpha = 0.85; fit(g, "Long players", w / 2, h / 2, w - 20, 78, SERIF); }), transparent: true, roughness: 0.9 }), 0, 0.92, D / 2 + 0.048, { cast: false }); crate.add(tag);
  }
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xbfae8c, roughness: 0.9 }), geo = box(SLEEVE, SLEEVE, 0.045, 0.012, 1), front = new THREE.PlaneGeometry(SLEEVE - 0.02, SLEEVE - 0.02);
  const TINTS = ["#1c3f6e", "#7c241b", "#235043", "#5a3a72", "#8a5a1c", "#22434d", "#6b2f3f", "#39393d"], tintOf = (id) => TINTS[[...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
  let list = [], sleeves = [], at = 0, open = false, going = null;             // going: a record on its way to or from the platter
  const loader = new THREE.TextureLoader();
  function dress(s, near) {
    if (near === s.near) return; s.near = near;
    if (!near) { s.face.material.map?.dispose(); s.face.material.map = null; s.face.material.needsUpdate = true; return; }
    const plain = () => { s.face.material.map = canvas(512, 512, (g, w) => {
      g.fillStyle = tintOf(s.album.id); g.fillRect(0, 0, w, w); g.strokeStyle = "rgba(244,230,196,.6)"; g.lineWidth = 3; g.strokeRect(26, 26, w - 52, w - 52);
      g.beginPath(); for (let r = 40; r < 128; r += 11) { g.moveTo(w / 2 + r, 300); g.arc(w / 2, 300, r, 0, 7); } g.stroke();
      g.fillStyle = "#f4e6c4"; g.textAlign = "center"; fit(g, s.album.title, w / 2, 100, 420, 60, SERIF); fit(g, s.album.artist || "", w / 2, 150, 400, 36, SERIF); }); s.face.material.needsUpdate = true; };
    if (!s.album.cover) return plain();
    loader.load(`cover/${s.album.id}`, (t) => { if (!s.near) return t.dispose(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const im = t.image, k = im.width / im.height; if (k > 1) { t.repeat.x = 1 / k; t.offset.x = (1 - 1 / k) / 2; } else { t.repeat.y = k; t.offset.y = (1 - k) / 2; } s.face.material.map = t; s.face.material.needsUpdate = true; }, undefined, plain);
  }
  function fill(albums) {
    const old = new Map(sleeves.map((s) => [s.album.id, s]));
    list = albums;
    const next = list.map((album) => {
      let s = old.get(album.id); old.delete(album.id);
      if (!s) {
        const g = new THREE.Group(), face = mesh(front, new THREE.MeshStandardMaterial({ roughness: 0.55 }), 0, SLEEVE / 2, 0.0235, { cast: false });
        g.add(mesh(geo, edgeMat, 0, SLEEVE / 2, 0), face); g.userData.sleeve = true; crate.add(g);
        s = { album, g, face, y: 4, z: 0, lean: 0, near: false }; s.y = 3.4;                 // a new one drops in from above
      }
      s.album = album; return s;
    });
    for (const s of old.values()) { crate.remove(s.g); dress(s, false); if (me.album?.id === s.album.id) { me.stop(); deck.disc.visible = false; me.album = null; } }
    sleeves = next; at = Math.max(0, Math.min(at, sleeves.length - 1));
  }

  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), STAND = new THREE.Vector3(4.5, 0.02, -2.72);
  function placeSleeves(dt) {
    const n = sleeves.length, gap = Math.min(0.085, 2.3 / Math.max(1, n));
    sleeves.forEach((s, i) => {
      dress(s, Math.abs(i - at) <= AROUND || s.album === me.album);
      const out = s.album.id === me.album?.id, cur = open && i === at && !out, k = 7;
      const y = 0.14 + (cur ? 2.2 : 0), z = 1.12 - i * gap - (open && i > at ? 0.22 : 0) + (open && i < at ? 0.02 : 0), lean = cur ? -0.02 : open && i < at ? 0.045 : -0.1;
      s.y = damp(s.y, y, k, dt); s.z = damp(s.z, z, k, dt); s.lean = damp(s.lean, lean, k, dt); s.away = damp(s.away || 0, out ? 1 : 0, 3.2, dt);
      s.g.position.set(0, s.y, s.z); s.g.rotation.set(s.lean, 0, 0);
      if (s.away > 0.001) {                             // out on the desk, leaning on the wall behind the player
        crate.worldToLocal(v.copy(STAND)); const a = ease(Math.min(1, s.away));
        s.g.position.lerp(v, a); s.g.position.y += Math.sin(a * Math.PI) * 3.3; s.g.quaternion.setFromEuler(e3.set(s.lean, 0, 0)).slerp(q.setFromEuler(e3.set(-0.2, -0.16, 0)), a);
      }
    });
  }

  // ---------------------------------------------------------------- playing
  let state = "off", pos = 0, tail = 0, track = -1, ends = 0;          // state: off (lifted) | lead | play | tail; pos: seconds into the side
  const side = () => me.sides[me.side];
  const idOf = (i) => `${me.album.id}/${side().first + i}`;
  function start(i, from) {
    track = i; state = "play"; pos = side().starts[i] + from;
    sound.play(idOf(i), `audio/${idOf(i)}`, from);
    const next = side().first + i + 1; if (next < me.album.tracks.length) desktop.fetchTrack(me.album.id, next).catch(() => {});
    tellSystem(); changed();
  }
  function touch() {                                   // the needle has reached the record
    if (!me.album || !deck.disc.visible) return;
    const s = side(), r = deck.radius;
    if (r > EDGE + 0.01) return;
    sound.thud(1); pos = timeOf(s, r);
    if (pos >= s.seconds - 0.2) { runOut(); return; }
    if (pos < 0) { state = "lead"; desktop.fetchTrack(me.album.id, s.first).catch(() => {}); changed(); } else { const i = trackAt(s, pos); start(i, Math.min(pos - s.starts[i], s.tracks[i].seconds - 1)); }
  }
  function runOut() {
    state = "tail"; tail = 0; track = -1; sound.lift(); changed();
    clearTimeout(ends); ends = setTimeout(() => { if (state === "tail") { me.park(); const n = me.sides[(me.side + 1) % me.sides.length]; say(`side ${side().letter} is over. turn the record over for side ${n.letter}`); } }, 4200);
  }
  sound.on.ended = (key) => { if (state !== "play" || key !== idOf(track)) return; track + 1 < side().tracks.length ? start(track + 1, 0) : runOut(); };
  sound.on.trouble = async (key) => {
    if (state !== "play" || key !== idOf(track)) return;
    const [id, i] = key.split("/"), why = await desktop.trackTrouble(id, +i).catch(() => null);
    if (state === "play" && key === idOf(track)) { me.park(); sound.clear(); say(why || "that track would not play", 8000); }
  };
  let art = { id: null, list: [] };
  function tellSystem() {
    if (!("mediaSession" in navigator)) return;
    const t = side().tracks[track], a = me.album;
    const tell = (artwork) => { navigator.mediaSession.metadata = new MediaMetadata({ title: t?.title || a.title, artist: a.artist, album: a.title, artwork }); };
    tell(art.id === a.id ? art.list : []);
    if (a.cover && art.id !== a.id) { art = { id: a.id, list: [] }; fetch(`cover/${a.id}`).then((r) => r.blob()).then((b) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); })).then((src) => { art = { id: a.id, list: [{ src }] }; if (me.album === a) tell(art.list); }).catch(() => {}); }
  }
  for (const [k, fn] of [["play", () => me.cue(true)], ["pause", () => me.cue(false)], ["nexttrack", () => me.skip(1)], ["previoustrack", () => me.skip(-1)]]) try { navigator.mediaSession.setActionHandler(k, fn); } catch { /* not here */ }

  function engrave() {
    const s = me.sides, i = me.side, cut = (x) => x.starts.slice(1).map((t) => radiusOf(x, t));
    const other = i % 2 ? i - 1 : Math.min(i + 1, s.length - 1), up = i % 2 ? 1 : 0;
    for (const [face, n] of [[up, i], [1 - up, other]]) deck.press(face, { album: me.album, tracks: s[n].tracks, letter: s[n].letter, cuts: cut(s[n]), tint: tintOf(me.album.id) });
    deck.disc.rotation.x = up ? Math.PI : 0;
  }
  const me = {
    sound, crate, album: null, sides: [], side: 0,
    get list() { return list; }, get at() { return at; }, get open() { return open; }, get current() { return sleeves[at]?.album || null; },
    get state() { return state; }, get track() { return track; }, get pos() { return pos; }, get waiting() { return state === "play" && sound.waiting; }, get busy() { return !!going; },
    get playing() { return state === "play" && !!deck.on; },
    fill, look(on) { open = on; }, browse(d) { if (sleeves.length) at = Math.max(0, Math.min(sleeves.length - 1, at + d)); changed(); },
    show(id) { const i = list.findIndex((a) => a.id === id); if (i >= 0) at = i; changed(); },
    sleeveOf: (o) => { while (o && !o.userData.sleeve) o = o.parent; return o ? sleeves.find((s) => s.g === o)?.album : null; },

    lift() { if (state !== "off") { state = "off"; track = -1; clearTimeout(ends); sound.lift(); } deck.wantUp = 1; changed(); },
    stop() { me.lift(); deck.wantSwing = REST; deck.on = false; sound.clear(); },
    park() { me.lift(); deck.wantSwing = REST; parking = true; },
    // Pick the arm up at the needle, or put it down where it is.
    cue(down) { if (!me.album || going) return; if (down) { if (deck.wantSwing > swingAt(EDGE)) return me.playTrack(0); deck.on = true; parking = false; dropping = true; } else { dropping = false; me.lift(); } },
    drop() { if (deck.wantSwing >= swingAt(EDGE + 0.02) || !me.album) { deck.wantSwing = REST; parking = true; } else { deck.on = true; dropping = true; } },
    hold() { me.lift(); dropping = parking = false; if (me.album) deck.on = true; },
    playTrack(i) {                                     // i: in the album; the record is turned over if it has to be
      if (!me.album || going) return;
      const s = me.sides.findIndex((x) => i >= x.first && i < x.first + x.tracks.length);
      const go = () => { sound.wake(); deck.on = true; const r = i === side().first ? EDGE - 0.03 : radiusOf(side(), side().starts[i - side().first] + 0.4); deck.wantSwing = swingAt(r); parking = false; dropping = true; };
      desktop.fetchTrack(me.album.id, i).catch(() => {});
      me.lift(); if (s !== me.side) me.flip(s).then(go); else go();
    },
    skip(d) { if (!me.album) return; const now = state === "play" ? side().first + track : side().first - (d > 0 ? 1 : 0), to = now + d; if (to >= 0 && to < me.album.tracks.length) me.playTrack(to); },
    async flip(to = (me.side + 1) % me.sides.length) {
      if (!me.album || going || to === me.side) return;
      me.park(); await until(() => Math.abs(deck.swing - REST) < 0.03);
      const from = deck.disc.rotation.x, turn = to % 2 !== me.side % 2 && Math.floor(to / 2) === Math.floor(me.side / 2);
      await move(1100, (k) => { deck.disc.position.y = deck.discY + Math.sin(k * Math.PI) * 1.75; deck.disc.rotation.x = from + ease(k) * Math.PI * (turn ? 1 : 2); if (k > 0.5 && me.side !== to) { me.side = to; if (!turn) { engrave(); } } });
      engrave(); changed();
    },
    async putOn(album) {
      if (going) return;
      sound.wake();
      if (me.album?.id === album.id) return;
      me.park(); await until(() => Math.abs(deck.swing - REST) < 0.03);
      if (me.album) { await fly(0); }
      deck.disc.visible = false; sound.clear();
      me.album = album; me.sides = cutSides(album.tracks); me.side = 0; engrave(); changed();
      desktop.fetchTrack(album.id, 0).catch(() => {});     // it has the time it takes to get the arm there
      await pause(620); await fly(1); changed();
    },
    async putAway() { if (!me.album || going) return; me.park(); await until(() => Math.abs(deck.swing - REST) < 0.03); await fly(0); deck.disc.visible = false; me.album = null; sound.clear(); changed(); },
    update(time, dt) {
      if (going) going(dt);
      placeSleeves(dt);
      if (parking && Math.abs(deck.swing - REST) < 0.02 && !deck.held) { deck.wantUp = 0.35; deck.on = false; parking = false; }     // down into its rest, and the motor stops
      if (dropping && Math.abs(deck.swing - deck.wantSwing) < 0.004 && deck.up > 0.98 && !deck.held) { deck.wantUp = 0; dropping = false; landed = false; }
      if (deck.wantUp === 0 && deck.down && !landed) { landed = true; touch(); }
      if (deck.wantUp > 0) landed = true;
      const sp = deck.speed; sound.rate(sp);
      if (state === "lead") { pos += dt * sp; if (pos >= 0) start(0, 0); }
      else if (state === "play") pos = side().starts[track] + Math.min(sound.time, side().tracks[track].seconds);
      else if (state === "tail") tail += dt * sp;
      if (state !== "off" && !deck.held && deck.wantUp === 0) deck.wantSwing = swingAt(state === "tail" ? Math.max(0.6, side().inner - 0.02 - tail * 0.08) : radiusOf(side(), pos));
      sound.groove(state === "off" ? 0 : (state === "play" && !sound.waiting ? 0.34 : 0.8) * Math.min(1, sp * 1.2));
    },
  };
  let parking = false, dropping = false, landed = true;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = (ok) => new Promise((r) => { const t0 = performance.now(), t = setInterval(() => { if (ok() || performance.now() - t0 > 3500) { clearInterval(t); r(); } }, 40); });
  // Runs in the room's own clock, but never gets stuck if the window is hidden halfway.
  const move = (ms, fn) => new Promise((done) => { let t = 0, over = false; const end = () => { if (over) return; over = true; going = null; fn(1); done(); }; going = (dt) => { t += dt * 1000; if (t >= ms) end(); else fn(t / ms); }; setTimeout(end, ms + 1500); });
  // Between the sleeve behind the player and the platter: up out of the sleeve on edge, over, and flat onto the spindle.
  function fly(to) {
    const d = deck.disc, spin = deck.turn, back = new THREE.Vector3(0.3, 1.75, -3.0), high = new THREE.Vector3(0.4, 5.0, -2.5), p = new THREE.Vector3(), flat = me.side % 2 ? Math.PI : 0;
    d.visible = true;
    const c = new THREE.CatmullRomCurve3([back, high, new THREE.Vector3(0.1, 3.4, -0.4), new THREE.Vector3(0, deck.discY + 0.5, 0), new THREE.Vector3(0, deck.discY, 0)]);
    return move(1500, (k) => { const u = ease(to ? k : 1 - k); c.getPoint(u, p); d.position.copy(p).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -spin.rotation.y); const tip = 1 - ease(Math.max(0, Math.min(1, (u - 0.28) / 0.5))); d.rotation.set(flat + tip * 1.45 * Math.cos(spin.rotation.y), 0, 0); if (k >= 1 && to) { d.position.set(0, deck.discY, 0); d.rotation.set(flat, 0, 0); } });
  }
  deck.disc.visible = false;
  return me;
}
