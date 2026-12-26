// The three drawers under the desk. They slide out, and what is in their folders lies in them:
// a picture as a print, words as a slip, a web address as a luggage tag, sound as a cassette, documents as papers, anything else in a small box.
import { THREE, box, mesh, material, metal, canvas, fit, damp, BRASS, SERIF } from "./kit.js";

export const DRAWERS = [-7.2, 0, 7.2], OUT = 4.3;
const FACE = 3.87, DEEP = 4.5, WIDE = 6.1, FLOOR = -2.13, MID = -1.98, RX = 2.75, RZ = 1.62;       // what can be reached of the inside: from its middle, this far each way
const TINTS = [["#4a2420", "#7c4a38", "#a98455"], ["#22382f", "#4d6650", "#a3905c"], ["#252d44", "#4b5672", "#a08a63"]];
const seedOf = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const dice = (n) => () => ((n = (Math.imul(n ^ (n >>> 15), 2246822507) + 0x9e3779b9) >>> 0)) / 4294967296;

// Marbled paper, as in the best old drawers: colour floated on water and combed.
function marbled(tints, seed) {
  return canvas(1024, 768, (g, W, H) => {
    const r = dice(seed); g.fillStyle = tints[0]; g.fillRect(0, 0, W, H); const p = [r() * 9, r() * 9, r() * 9];
    const bend = (x, y) => [x + 34 * Math.sin(y / 61 + p[0]) + 13 * Math.sin(y / 19 + x / 47), y + 26 * Math.sin(x / 73 + p[1]) + 16 * Math.sin(x / 23 + p[2])];
    for (let i = 0; i < 190; i++) { const cx = r() * W, cy = r() * H, s = 8 + r() * r() * 90; g.fillStyle = g.strokeStyle = tints[1 + (r() < 0.3)]; g.globalAlpha = 0.12 + r() * 0.3; g.lineWidth = 1 + r() * 2.5; g.beginPath(); for (let a = 0; a <= 26; a++) { const t = (a / 26) * Math.PI * 2, [x, y] = bend(cx + Math.cos(t) * s, cy + Math.sin(t) * s * 0.7); a ? g.lineTo(x, y) : g.moveTo(x, y); } r() < 0.35 ? g.fill() : g.stroke(); }
    g.globalAlpha = 1; const e = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62); e.addColorStop(0, "rgba(20,10,4,.12)"); e.addColorStop(1, "rgba(14,6,2,.62)"); g.fillStyle = e; g.fillRect(0, 0, W, H);
  });
}

// ---------------------------------------------------------------- how each sort of thing looks
const hand = () => getComputedStyle(document.documentElement).getPropertyValue("--hand") || "cursive";
function sheet(g, w, h, r, color = "#e9d9b0") {
  g.fillStyle = color; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.7 ? "120,80,34" : "255,246,214"},${r() * 0.09})`; g.fillRect(r() * w, r() * h, 1 + r() * 9, 1 + r()); }
  const e = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.66); e.addColorStop(0, "rgba(110,66,20,0)"); e.addColorStop(1, "rgba(110,66,20,.34)"); g.fillStyle = e; g.fillRect(0, 0, w, h);
}
function wrap(g, text, x, y, width, step, most) {
  let n = 0; for (const para of String(text).split("\n")) { let l = ""; const put = (t) => { g.fillText(n === most - 1 ? t + "\u2026" : t, x, y + n * step); n++; };
    for (let w of para.split(/\s+/)) { while (g.measureText(w).width > width && w.length > 4) w = w.slice(0, -2); if (l && g.measureText(l + " " + w).width > width) { if (n >= most - 1) return put(l); put(l); l = w; } else l = l ? l + " " + w : w; }
    if (n >= most) return; if (n === most - 1) { g.fillText(l, x, y + n * step); n++; return; } put(l); }
}
const LOOKS = {
  picture: { w: 1.8, h: 1.35, t: 0.012, px: [640, 480] },
  note: { w: 1.62, h: 1.4, t: 0.01, px: [486, 420], draw(g, w, h, t, r) { sheet(g, w, h, r, ["#ead9ae", "#efe2c0", "#e3cfa0"][Math.floor(r() * 3)]); g.strokeStyle = "rgba(70,84,120,.2)"; g.lineWidth = 1.5; for (let y = 74; y < h - 10; y += 46) { g.beginPath(); g.moveTo(22, y); g.lineTo(w - 22, y); g.stroke(); } g.fillStyle = "#2a2036"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.font = `36px ${hand()}`; wrap(g, (t.text || "").trim() || t.title, 28, 66, w - 58, 46, 8); } },
  link: { w: 1.85, h: 0.86, t: 0.012, px: [600, 280], cut: true, draw(g, w, h, t, r) {
    g.beginPath(); g.moveTo(74, 12); g.lineTo(w - 12, 12); g.lineTo(w - 12, h - 12); g.lineTo(74, h - 12); g.lineTo(20, h - 76); g.lineTo(20, 76); g.closePath(); g.save(); g.clip(); sheet(g, w, h, r, "#d9b87c"); g.restore(); g.strokeStyle = "rgba(90,46,14,.5)"; g.lineWidth = 3; g.stroke();
    g.fillStyle = "#8f2a20"; g.beginPath(); g.arc(66, h / 2, 21, 0, 7); g.fill(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(66, h / 2, 11, 0, 7); g.fill(); g.globalCompositeOperation = "source-over";
    const u = t.url ? new URL(t.url) : null; g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = "#3a1c0c"; fit(g, u ? u.hostname.replace(/^www\./, "") : t.title, 112, h * 0.4, w - 150, 62, SERIF); g.fillStyle = "rgba(58,28,12,.72)"; let rest = ""; try { rest = u ? decodeURIComponent(u.pathname + u.search).replace(/^\/$/, "") : ""; } catch { rest = u.pathname; } g.font = `30px ${hand()}`; let s = rest; while (g.measureText(s).width > w - 160 && s.length > 3) s = s.slice(0, -2); g.fillText(s === rest ? s : s + "\u2026", 112, h * 0.68); } },
  music: { w: 1.6, h: 1.02, t: 0.17, px: [640, 408], side: 0x1b1613, draw(g, w, h, t) {
    g.fillStyle = "#231c18"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(255,220,170,.16)"; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = "#e6d3a4"; g.beginPath(); g.roundRect(46, 34, w - 92, 250, 12); g.fill(); g.fillStyle = "#8f3a22"; g.fillRect(46, 132, w - 92, 26); g.fillStyle = "#b9822f"; g.fillRect(46, 158, w - 92, 16);
    g.fillStyle = "#2a1a12"; g.textAlign = "center"; g.textBaseline = "middle"; fit(g, t.title, w / 2, 86, w - 140, 50, hand()); g.fillStyle = "#17110e"; g.beginPath(); g.roundRect(w / 2 - 150, 178, 300, 86, 40); g.fill();
    for (const x of [-92, 92]) { g.fillStyle = "#d9c9a6"; g.beginPath(); g.arc(w / 2 + x, 221, 31, 0, 7); g.fill(); g.fillStyle = "#17110e"; for (let i = 0; i < 6; i++) { g.save(); g.translate(w / 2 + x, 221); g.rotate((i * Math.PI) / 3); g.fillRect(-4, 12, 8, 15); g.restore(); } g.beginPath(); g.arc(w / 2 + x, 221, 11, 0, 7); g.fill(); } g.fillStyle = "#17110e"; g.beginPath(); g.moveTo(130, h - 10); g.lineTo(160, h - 84); g.lineTo(w - 160, h - 84); g.lineTo(w - 130, h - 10); g.fill(); } },
  paper: { w: 1.5, h: 1.96, t: 0.035, px: [510, 666], side: 0xcdb98c, draw(g, w, h, t, r) {
    sheet(g, w, h, r, "#eadcb8"); g.fillStyle = "#2c1a0c"; g.textAlign = "center"; g.textBaseline = "middle"; const words = t.title.replace(/[_-]+/g, " "); g.font = `46px ${SERIF}`; g.textBaseline = "alphabetic"; wrap(g, words, w / 2, 104, w - 90, 50, 3); g.fillStyle = "rgba(60,34,14,.4)"; g.fillRect(w * 0.36, 268, w * 0.28, 3);
    for (let y = 306; y < h - 116; y += 21) { g.fillStyle = `rgba(60,34,14,${0.2 + r() * 0.16})`; g.fillRect(56, y, (w - 112) * (r() < 0.2 ? 0.4 + r() * 0.4 : 1), 5); } g.save(); g.translate(w - 116, h - 74); g.rotate(-0.16); g.strokeStyle = g.fillStyle = "rgba(142,36,26,.86)"; g.lineWidth = 5; g.strokeRect(-70, -31, 140, 62); g.textBaseline = "middle"; g.textAlign = "center"; fit(g, t.ext.toUpperCase(), 0, 3, 118, 46, SERIF); g.restore(); } },
  box: { w: 1.42, h: 1.06, t: 0.42, px: [568, 424], side: 0x6d4a28, draw(g, w, h, t, r) {
    g.fillStyle = "#7a5430"; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "40,20,6" : "230,190,130"},${r() * 0.1})`; g.fillRect(r() * w, r() * h, 2 + r() * 20, 1); } g.strokeStyle = "rgba(30,14,4,.5)"; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.save(); g.translate(w / 2, h / 2); g.rotate(-0.02); g.fillStyle = "#ead9ae"; g.fillRect(-w * 0.38, -h * 0.27, w * 0.76, h * 0.54); g.strokeStyle = "#8f2a20"; g.lineWidth = 3; g.strokeRect(-w * 0.38 + 9, -h * 0.27 + 9, w * 0.76 - 18, h * 0.54 - 18); g.fillStyle = "#2c1a0c"; g.textAlign = "center"; g.textBaseline = "middle"; fit(g, t.title, 0, -16, w * 0.68, 50, SERIF); g.fillStyle = "#8f2a20"; fit(g, t.folder ? "a folder" : t.ext || "a file", 0, 42, w * 0.6, 32, SERIF); g.restore(); } },
};
export const urlOf = (id) => "drawer/" + id.split("/").map(encodeURIComponent).join("/");

export function makeThing(t, ready) {
  const L = LOOKS[t.look || t.kind], r = dice(seedOf(t.id)), root = new THREE.Group(), me = { t, root, w: L.w, h: L.h, thick: L.t, r: 0, x: 0, z: 0, y: 0, lift: 0, over: 0, held: false, bin: [] };
  const map = canvas(...L.px, L.draw && ((g, w, h) => L.draw(g, w, h, t, r))), top = new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...(L.cut ? { alphaTest: 0.5, side: THREE.DoubleSide } : {}) }); map.anisotropy = 8; me.bin.push(map, top);
  const thin = L.t < 0.05;
  if (!thin) { const side = new THREE.MeshStandardMaterial({ color: L.side, roughness: 0.8 }), g = box(L.w, L.h, L.t, 0.03, 2).rotateX(-Math.PI / 2); root.add(mesh(g, side, 0, L.t / 2, 0)); me.bin.push(g, side); }
  else if (t.kind === "paper") for (const a of [0.035, -0.02]) { const g = new THREE.PlaneGeometry(L.w, L.h).rotateX(-Math.PI / 2), m = new THREE.MeshStandardMaterial({ color: 0xd2bf93, roughness: 0.95 }), p = mesh(g, m, a * 0.6, 0.008 + (a > 0 ? 0 : 0.009), a); p.rotation.y = a; root.add(p); me.bin.push(g, m); }
  const lay = (w, h) => {                               // paper that has been about never lies quite flat
    const g = new THREE.PlaneGeometry(w, h, thin ? 8 : 1, thin ? 6 : 1).rotateX(-Math.PI / 2); if (thin) { const p = g.attributes.position, a = r() < 0.5 ? 1 : -1, k = 0.016 + r() * 0.03; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) / w) * 2, v = (p.getZ(i) / h) * 2; p.setY(i, k * Math.max(0, u * v * a) ** 2 + 0.012 * u * u); } g.computeVertexNormals(); } return g;
  };
  const face = mesh(lay(L.w, L.h), top, 0, L.t + 0.002, 0); root.add(face); me.bin.push(face.geometry);
  if (t.kind === "picture") {
    const im = new Image(); map.redraw((g, w, h) => { sheet(g, w, h, r); });
    ready.push(new Promise((ok) => { im.onload = () => {
      const k = im.width / im.height, a = Math.max(0.55, Math.min(1.9, k)), long = 1.85, w = a >= 1 ? long : long * a, h = a >= 1 ? long / a : long, W = Math.round((w / long) * 640), H = Math.round((h / long) * 640), b = 24;
      map.image.width = W; map.image.height = H; map.dispose(); const g = map.image.getContext("2d"); sheet(g, W, H, r, "#f0e4c6"); const s = Math.max((W - b * 2) / im.width, (H - b * 2) / im.height), sw = (W - b * 2) / s, sh = (H - b * 2) / s; g.imageSmoothingQuality = "high"; g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, b, b, W - b * 2, H - b * 2); g.strokeStyle = "rgba(40,20,6,.35)"; g.lineWidth = 2; g.strokeRect(b, b, W - b * 2, H - b * 2); map.needsUpdate = true;
      me.w = w; me.h = h; face.geometry.dispose(); face.geometry = lay(w, h); me.bin.push(face.geometry); ok();
    }; im.onerror = () => { map.redraw((g, w, h) => { sheet(g, w, h, r); g.fillStyle = "#5a3416"; g.textAlign = "center"; g.textBaseline = "middle"; fit(g, t.title, w / 2, h / 2, w - 60, 50, SERIF); }); ok(); }; im.src = t.src || `${urlOf(t.id)}?${Math.round(t.time)}`; }));
  }
  root.traverse((o) => { o.userData.thing = "item:" + t.id; }); me.free = () => { root.removeFromParent(); for (const b of me.bin) b.dispose(); };
  return me;
}

const breath = () => new Promise((r) => (document.hidden ? setTimeout(r, 10) : requestAnimationFrame(() => setTimeout(r))));
export function makeDrawers({ scene, warm }) {
  const wood = material("dark_wood", 6, { color: 0x8d8d7a }), dull = material("dark_wood", 6, { color: 0x80806f }), raw = material("wood_table_worn", 5, { color: 0x6f5f48, rough: 0.9 }), brass = metal(BRASS, 0.3), all = [], cards = [];
  for (const m of [wood, dull]) { m.emissive.set(0xff9a5c); m.emissiveMap = m.map; m.emissiveIntensity = 0; }      // the little light that finds its way under the edge of the desk
  // the desk's front, with an opening for each
  for (const [w, h, x, y] of [[22.2, 0.3, 0, -0.55], [22.2, 1.8, 0, -3.1], [0.7, 1.6, -10.75, -1.45], [0.76, 1.6, -3.6, -1.45], [0.76, 1.6, 3.6, -1.45], [0.7, 1.6, 10.75, -1.45]]) scene.add(mesh(box(w, h, 0.3, 0.03), dull, x, y, 3.7));
  DRAWERS.forEach((x, i) => {
    const root = new THREE.Group(), body = new THREE.Group(), inside = new THREE.Group(), front = new THREE.Group(); root.position.set(x, 0, FACE); scene.add(root); root.add(front, body);
    front.add(mesh(box(6.7, 1.7, 0.16, 0.06, 3), wood, 0, -1.45, 0));
    for (const [w, h, a, b] of [[6.1, 0.05, 0, -0.76], [6.1, 0.05, 0, -2.14], [0.05, 1.42, -3.05, -1.45], [0.05, 1.42, 3.05, -1.45]]) front.add(mesh(box(w, h, 0.05, 0.02), wood, a, b, 0.09));     // a raised bead round the edge
    const card = canvas(640, 160), plate = mesh(new THREE.PlaneGeometry(2.02, 0.46), (cards[i] = new THREE.MeshStandardMaterial({ map: card, roughness: 0.9, emissive: 0xff9a50, emissiveMap: card, emissiveIntensity: 0 })), 0, -1.13, 0.103, { cast: false }); front.add(plate);
    for (const [w, h, a, b] of [[2.2, 0.06, 0, -0.88], [2.2, 0.06, 0, -1.38], [0.06, 0.5, -1.07, -1.13], [0.06, 0.5, 1.07, -1.13]]) front.add(mesh(box(w, h, 0.05, 0.02), brass, a, b, 0.105));
    front.add(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 28).rotateX(Math.PI / 2), brass, 0, -1.78, 0.1), mesh(new THREE.SphereGeometry(0.15, 24, 16), brass, 0, -1.78, 0.25));
    const lining = new THREE.MeshStandardMaterial({ map: marbled(TINTS[i], 7 + i * 31), roughness: 0.95 }), H = 1.28, y = FLOOR - 0.04 + H / 2;
    body.add(mesh(box(WIDE + 0.24, 0.08, DEEP, 0.01), raw, 0, FLOOR - 0.05, -DEEP / 2 - 0.05), mesh(new THREE.PlaneGeometry(WIDE, DEEP - 0.12).rotateX(-Math.PI / 2), lining, 0, FLOOR, -DEEP / 2 - 0.05, { cast: false }));
    for (const s of [-1, 1]) body.add(mesh(box(0.12, H, DEEP, 0.03), raw, s * (WIDE / 2 + 0.06), y, -DEEP / 2 - 0.05)); body.add(mesh(box(WIDE + 0.24, H, 0.12, 0.03), raw, 0, y, -DEEP), mesh(box(WIDE, H, 0.06, 0.02), raw, 0, y, -0.1));
    inside.position.set(0, FLOOR + 0.004, MID); body.visible = false;
    const d = { n: i + 1, root, front, body, inside, at: 0, v: 0, want: 0, over: 0, items: [], name: "", key: "", things: [], label(text) { if (text === d.name) return; d.name = text; card.redraw((g, w, h) => { const r = dice(5 + i); sheet(g, w, h, r); g.fillStyle = "#3a1c0c"; g.textAlign = "center"; g.textBaseline = "middle"; fit(g, text, w / 2, h / 2 + 4, w - 60, 92, SERIF); }); } };
    front.traverse((o) => { o.userData.thing = "drawer:" + d.n; }); body.traverse((o) => { o.userData.thing = "inside"; }); all.push(d);
  });

  const extent = (o, r) => [Math.abs(o.w * Math.cos(r)) + Math.abs(o.h * Math.sin(r)), Math.abs(o.w * Math.sin(r)) + Math.abs(o.h * Math.cos(r))];
  const keepIn = (o) => { const [w, h] = extent(o, o.r); o.x = Math.max(-Math.max(0, RX + 0.25 - w / 2), Math.min(Math.max(0, RX + 0.25 - w / 2), o.x)); o.z = Math.max(-Math.max(0, RZ + 0.2 - h / 2), Math.min(Math.max(0, RZ + 0.2 - h / 2), o.z)); };
  // What was put in later lies on what was there before.
  function settle(d) {
    d.items.forEach((o, i) => { keepIn(o); let y = 0; const [w, h] = extent(o, o.r); for (let j = 0; j < i; j++) { const q = d.items[j], [a, b] = extent(q, q.r); if (Math.abs(q.x - o.x) < (w + a) * 0.46 && Math.abs(q.z - o.z) < (h + b) * 0.46) y = Math.max(y, q.y + q.thick + (q.thick < 0.05 ? 0.014 : 0.006)); } o.y = Math.min(y, 1.05); });
  }
  const away = (x, z, d) => Math.min(9, ...d.map((p) => Math.hypot(p[0] - x, (p[1] - z) * 1.2)));
  // Made one at a time, a frame between each, so filling a drawer never holds up its sliding out.
  async function build(d, quietly) {
    const key = d.things.map((t) => t.id + t.time + (t.text || "")).join("|"), mark = (t) => t.id + t.time + (t.text || ""); if (key === d.key) return; d.key = key;
    const old = new Map(d.items.map((o) => [mark(o.t), o])), made = [], fresh = d.things.filter((t) => !old.has(mark(t))); d.items = d.things.map((t) => { const o = old.get(mark(t)); old.delete(mark(t)); if (o) o.t = t; return o; }).filter(Boolean); for (const o of old.values()) o.free(); place(d);
    for (const t of fresh) {
      if (made.length) { await breath(); if (quietly) await new Promise((r) => setTimeout(r, 40)); if (d.key !== key) return; }
      const ready = [], o = makeThing(t, ready); made.push(o); await Promise.all(ready); if (d.key !== key) return o.free(); warm(o.root);
      o.lift = d.want ? 1.1 : 0; const i = d.things.findIndex((x) => x.id === t.id), at = d.items.findIndex((q) => d.things.findIndex((x) => x.id === q.t.id) > i); d.items.splice(at < 0 ? d.items.length : at, 0, o); place(d); put(o); d.inside.add(o.root);
    }
  }
  function place(d) {
    const taken = []; for (const o of d.items) { const t = o.t, r = dice(seedOf(t.name)); if (t.x == null || t.y == null) { let best = null; for (let i = 0; i < 60; i++) { const x = (r() * 2 - 1) * 2.2, z = (r() * 2 - 1) * 1.05, s = away(x, z, taken); if (!best || s > best.s) best = { s, x, z }; } o.x = best.x; o.z = best.z; } else { o.x = t.x * RX; o.z = t.y * RZ; } o.r = t.r ?? (r() - 0.5) * 0.5; taken.push([o.x, o.z]); }
    settle(d);
  }
  const put = (o) => { o.root.position.set(o.x, o.y + o.lift, o.z); o.root.rotation.set(o.held ? 0.05 : 0, o.r, o.held ? -0.03 : 0); };
  let open = 0;
  const me = {
    all, fronts: all.map((d) => d.front), get open() { return all[open - 1] || null; },
    fill(list) { for (const l of list) { const d = all[l.n - 1]; d.label(l.name); d.things = l.things.slice(-70); d.count = l.things.length; if (d.want) build(d).then(() => place(d)); else if (d.key) d.key += " "; } },
    // While nobody is looking: what is in the drawers is laid out, so that the first one opened is ready.
    async ready() { warm(scene); for (const d of all) if (!d.want && d.things.length <= 24) await build(d, true); },
    // Only an open drawer has anything in it as far as the graphics are concerned.
    set(n) { open = n; for (const d of all) { d.want = d.n === n ? OUT : 0; if (d.n === n) { d.body.visible = true; d.body.add(d.inside); place(d); build(d); } } },
    find: (id) => all.flatMap((d) => d.items).find((o) => o.t.id === id),
    hover(name) { for (const d of all) { d.over = name === "drawer:" + d.n && !d.want ? 1 : 0; for (const o of d.items) o.over = name === "item:" + o.t.id ? 1 : 0; } },
    // a free place for something new, or the place under the hand
    spot(n, p) {
      const d = all[n - 1]; if (p) { const l = d.inside.worldToLocal(p.clone()); if (Math.abs(l.x) < RX + 0.4 && Math.abs(l.z) < RZ + 0.5) return { x: l.x / RX, y: l.z / RZ, r: (Math.random() - 0.5) * 0.4 }; }
      const taken = (d.items.length ? d.items.map((o) => [o.x, o.z]) : d.things.map((t) => [(t.x || 0) * RX, (t.y || 0) * RZ])).concat(me.promised); let best = null; for (let i = 0; i < 40; i++) { const x = (Math.random() * 2 - 1) * 2.2, z = (Math.random() * 2 - 1) * 1.05, s = away(x, z, taken); if (!best || s > best.s) best = { s, x, z }; }
      me.promised.push([best.x, best.z]); setTimeout(() => { me.promised.shift(); }, 1500); return { x: best.x / RX, y: best.z / RZ, r: (Math.random() - 0.5) * 0.5 };
    }, promised: [],
    height: () => FLOOR + 0.35,
    pick(o) { const d = me.open; o.held = true; d.items.splice(d.items.indexOf(o), 1); d.items.push(o); settle(d); },
    drag(o, p, off) { const l = me.open.inside.worldToLocal(p.clone()); o.x = l.x - off.x; o.z = l.z - off.z; settle(me.open); },
    local: (p) => me.open.inside.worldToLocal(p.clone()),
    drop(o) { o.held = false; settle(me.open); return { x: o.x / RX, y: o.z / RZ, r: o.r }; },
    get moving() { return all.some((d) => Math.abs(d.v) > 0.02); },
    glow(v, w) { for (const c of cards) c.emissiveIntensity = v; wood.emissiveIntensity = w; dull.emissiveIntensity = w * 0.55; },
    update(dt) {
      for (const d of all) {
        const to = d.want || d.over * 0.16; if (Math.abs(d.at - to) > 0.0005 || Math.abs(d.v) > 0.0005) { const w = d.want || d.at > 0.3 ? 5.6 : 11, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), c = d.at - to, v = (d.v + w * c) * dt; d.v = (d.v - w * v) * e; d.at = to + (c + v) * e; d.root.position.z = FACE + d.at; }
        if (d.body.visible && !d.want && d.at < 0.02) { d.body.visible = false; d.inside.removeFromParent(); }
        if (d.body.visible) for (const o of d.items) { const l = o.held ? 0.42 : o.over * 0.07; o.lift = damp(o.lift, l, o.held ? 14 : 9, dt); put(o); }
      }
    },
  };
  for (const d of all) d.inside.traverse((o) => { o.userData.thing = "inside"; });
  return me;
}
