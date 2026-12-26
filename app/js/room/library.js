// Every book on the shelf that is not one of the four: real ones, each bound, gilded and titled by itself.
// All of them are drawn in two goes (leather with raised bands, plain cloth): one shape, many copies, and one big picture with every spine on it.
import { THREE, canvas, fit, photo, damp, SERIF } from "./kit.js";
import { LOW, FRONT, faceOf } from "./shelf.js";

const COLS = 16, ROWS = 4, CW = 128, CH = 1024, MOST = COLS * ROWS - 1, BANDS = [0.1, 0.2, 0.72, 0.86];       // bands: from the top
const HIDES = ["#5c1f18", "#1f2c49", "#233f2c", "#4b2d1b", "#26211d", "#6b1a26", "#1e3f43", "#6a4420", "#3e4a34", "#432741", "#7a3a1c", "#2d3340"], LABELS = ["#6e1c17", "#17130f", "#1c3325", "#1d2744"];
const CLOTHS = ["#7d2a22", "#2b4560", "#3b5a43", "#a07a35", "#3a3a3f", "#8a4b2a", "#5b3b56", "#b09a6b", "#2f5a5c"];
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const dice = (n) => () => ((n = Math.imul(n ^ (n >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
const surname = (a) => (a === "Sun Tzu" ? a : null) || String(a || "").split(",")[0].trim().split(" ").at(-1) || "";
const light = (c) => { const k = new THREE.Color(c); return 0.3 * k.r + 0.59 * k.g + 0.11 * k.b; };

export function lookOf(b) {                             // the same book always looks the same
  const r = dice(hash(b.id)), k = r(), banded = k < 0.68 && !b.tone, color = b.tone || (banded ? HIDES : CLOTHS)[Math.floor(r() * (banded ? HIDES : CLOTHS).length)];
  const pages = b.pages || [0, 130, 220, 340, 480, 760][b.thick || 0] || 280;
  return { banded, color, label: banded && r() < 0.55 ? LABELS[Math.floor(r() * LABELS.length)] : null, w: Math.max(0.27, Math.min(0.62, 0.21 + pages * 0.00052)) * (0.96 + r() * 0.08), h: 2.18 + r() * 0.52, back: r() * 0.16, turn: (r() - 0.5) * 0.03, seed: hash(b.id + "x"), ink: light(color) > 0.22 ? "#2a1a0c" : banded || r() < 0.5 ? "gold" : "#ecdcb4" };
}

// ---------------------------------------------------------------- the shape: unit wide, high and deep; what each point belongs to is kept beside it
function shape(banded) {
  const pos = [], nor = [], uv = [], part = [], idx = [];
  const add = (g, kind, at) => { const n = pos.length / 3, p = g.attributes.position, m = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(m.getX(i), m.getY(i), m.getZ(i)); const [u, v] = at(p.getX(i), p.getY(i), p.getZ(i)); part.push(kind, u, v); uv.push((Math.abs(m.getX(i)) > 0.7 ? p.getZ(i) * 1.8 : p.getX(i) * 0.36), p.getY(i) * 2.4); } for (const i of g.index.array) idx.push(i + n); };
  const ys = [0]; if (banded) for (const b of [...BANDS].reverse()) for (const o of [-0.013, -0.006, 0.006, 0.013]) ys.push(1 - b + o); ys.push(1);
  const N = 12, g = new THREE.BufferGeometry(), P = [], I = [];
  ys.forEach((y, j) => { const up = banded && j && j < ys.length - 1 && [1, 2].includes((j - 1) % 4) ? 0.016 : 0; for (let i = 0; i <= N; i++) { const a = (i / N - 0.5) * Math.PI, x = Math.sin(a) * 0.5; P.push(x * (1 + up * 0.8), y, Math.cos(a) * (0.075 + up) - 0.004); } });
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  add(g, 1, (x, y) => [Math.asin(Math.max(-1, Math.min(1, x * 2))) / Math.PI + 0.5, y]);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.1, 1, 0.985).translate(s * 0.452, 0.5, -0.5), 0, () => [0.5, 0.5]);
  add(new THREE.BoxGeometry(0.82, 0.955, 0.95).translate(0, 0.5, -0.487), 2, (x) => [x, 0]);
  for (const y of [0.004, 0.996]) add(new THREE.CircleGeometry(0.5, 14, 0, Math.PI).rotateX(y > 0.5 ? -Math.PI / 2 : Math.PI / 2).scale(1, 1, y > 0.5 ? -0.14 : 0.14).translate(0, y, 0), 0, () => [0.5, 0.5]);
  const out = new THREE.BufferGeometry();
  for (const [n, a, k] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2], ["part", part, 3]]) out.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  out.setIndex(idx); return out;
}

// ---------------------------------------------------------------- the binder's bench
let hide = null; const wantHide = new Promise((ok) => { const i = new Image(); i.onload = () => { hide = i; ok(); }; i.onerror = ok; i.src = "room/tex/leather_white_Diffuse.webp"; });
function worn(g, W, H, look, r) {
  g.fillStyle = look.color; g.fillRect(0, 0, W, H);
  if (hide) { g.save(); g.globalCompositeOperation = "multiply"; g.globalAlpha = look.banded ? 0.75 : 0.35; const s = 420 + r() * 200; for (let y = -r() * 200; y < H; y += s) for (let x = -r() * 200; x < W; x += s) g.drawImage(hide, x, y, s, s); g.restore(); }
  if (!look.banded) { g.globalAlpha = 0.045; for (let y = 0; y < H; y += 3) { g.fillStyle = y % 2 ? "#000" : "#fff"; g.fillRect(0, y, W, 1); } g.globalAlpha = 1; }
  for (let i = 0; i < W * H / 2600; i++) { const a = r() * 0.1; g.fillStyle = r() < 0.6 ? `rgba(20,8,2,${a})` : `rgba(235,200,150,${a * 0.8})`; g.beginPath(); g.ellipse(r() * W, r() * H, 2 + r() * 14, 1 + r() * 5, r() * 3, 0, 7); g.fill(); }
}
const rosette = (g, x, y, s) => { g.save(); g.translate(x, y); for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -s * 0.55, s * 0.15, s * 0.42, 0, 0, 7); g.fill(); } g.beginPath(); g.arc(0, 0, s * 0.16, 0, 7); g.fill(); g.restore(); };
const twoLines = (t) => { const w = t.split(" "); let best = null; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(" "), b = w.slice(i).join(" "), m = Math.max(a.length, b.length); if (!best || m < best.m) best = { m, l: [a, b] }; } return best?.l || [t]; };
function spine(g, gold, b, look) {                      // g: colours, gold: where it is gilt; both in the same coordinates
  const H = 1024, W = (look.w / look.h) * H * 1.18, r = dice(look.seed), ink = (fn) => { g.fillStyle = g.strokeStyle = look.ink === "gold" ? "#d8a548" : look.ink; fn(g); if (look.ink === "gold") { gold.fillStyle = gold.strokeStyle = "#fff"; fn(gold); } };
  worn(g, W, H, look, r);
  const rule = (y, w = 3) => ink((c) => c.fillRect(0, y - w / 2, W, w));
  if (look.banded) {
    if (look.label) { g.fillStyle = look.label; g.fillRect(0, H * 0.222, W, H * 0.478); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, H * 0.218, W, 4); g.fillRect(0, H * 0.7, W, 4); }
    for (const y of BANDS) { const c = g.createLinearGradient(0, H * y - 26, 0, H * y + 26); for (const [s, a] of [[0, "rgba(0,0,0,0)"], [0.24, "rgba(0,0,0,.5)"], [0.36, "rgba(255,220,170,.2)"], [0.55, "rgba(255,220,170,.06)"], [0.72, "rgba(0,0,0,.55)"], [1, "rgba(0,0,0,0)"]]) c.addColorStop(s, a); g.fillStyle = c; g.fillRect(0, H * y - 26, W, 52); rule(H * y - 24); rule(H * y + 24); }
    rule(H * 0.022, 4); rule(H * 0.034, 2); rule(H * 0.966, 2); rule(H * 0.978, 4);
    ink((c) => { rosette(c, W / 2, H * 0.15, Math.min(34, W * 0.27)); rosette(c, W / 2, H * 0.915, Math.min(36, W * 0.29)); });
  } else { for (const y of [0.05, 0.063, 0.79, 0.937, 0.95]) rule(H * y, y === 0.05 || y === 0.95 ? 5 : 2); }
  const [y0, y1] = look.banded ? [0.236, 0.69] : [0.085, 0.775], two = W > 118 && b.title.length > 17 ? twoLines(b.title) : [b.title], px = Math.min(two.length > 1 ? W * 0.36 : W * 0.6, 92);
  ink((c) => { c.save(); c.translate(W / 2, (H * (y0 + y1)) / 2); c.rotate(Math.PI / 2); c.textAlign = "center"; c.textBaseline = "middle"; two.forEach((t, i) => fit(c, t, 0, (i - (two.length - 1) / 2) * px * 1.04 + px * 0.04, H * (y1 - y0) - 14, px, SERIF)); c.restore();
    const s = surname(b.author); if (s) { const y = H * (look.banded ? 0.79 : 0.865); c.textAlign = "center"; c.textBaseline = "middle"; c.font = `40px ${SERIF}`; if (c.measureText(s).width * 0.55 < W * 0.8) fit(c, s, W / 2, y, W * 0.8, 40, SERIF); else { c.save(); c.translate(W / 2, y); c.rotate(Math.PI / 2); fit(c, s, 0, 2, H * 0.105, 40, SERIF); c.restore(); } } });
  // rubbed at the joints, the head and the foot; darker where it turns away
  const e = g.createLinearGradient(0, 0, W, 0); for (const [s, a] of [[0, "rgba(0,0,0,.55)"], [0.1, "rgba(240,200,150,.15)"], [0.24, "rgba(0,0,0,0)"], [0.76, "rgba(0,0,0,0)"], [0.9, "rgba(240,200,150,.15)"], [1, "rgba(0,0,0,.55)"]]) e.addColorStop(s, a); g.fillStyle = e; g.fillRect(0, 0, W, H);
  for (const y of [0, H]) for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(214,170,116,${0.05 + r() * 0.2})`; g.beginPath(); g.ellipse(r() * W, y, 3 + r() * 16, 1 + r() * 9, 0, 0, 7); g.fill(); }
  gold.globalCompositeOperation = "destination-out"; for (let i = 0; i < 90; i++) { gold.fillStyle = `rgba(0,0,0,${r() * 0.8})`; gold.beginPath(); gold.ellipse(r() * W, r() * H, 1 + r() * 7, 1 + r() * 3, r() * 3, 0, 7); gold.fill(); } gold.globalCompositeOperation = "source-over";
  return W;
}
// A hundred years of hands and candlelight: rubbed pale at the edges and corners, bright where the flame is, dark in the far corner.
function aged(g, W, H, r) {
  const spot = (x, y, s, a) => { g.fillStyle = `rgba(208,166,116,${a})`; g.beginPath(); g.ellipse(x, y, s * (0.5 + r()), s * (0.3 + r() * 0.5), r() * 3, 0, 7); g.fill(); };
  for (let i = 0; i < 150; i++) { const t = r(), k = Math.floor(r() * 4), d = r() * r() * 7; spot(k < 2 ? t * W : k === 2 ? d : W - d, k > 1 ? t * H : k === 0 ? d : H - d, 1.5 + r() * 4, 0.05 + r() * 0.2); }
  for (const [x, y] of [[W, 0], [W, H], [0, 0], [0, H]]) for (let i = 0; i < 60; i++) { const d = r() * r() * 42, a = r() * 6.3; spot(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.5 + r() * 5, 0.08 + r() * 0.22); }
  const q = g.createRadialGradient(W * 0.32, H * 0.24, 30, W * 0.42, H * 0.4, H * 0.86); q.addColorStop(0, "rgba(255,214,150,.6)"); q.addColorStop(0.5, "rgba(255,190,120,.1)"); q.addColorStop(1, "rgba(0,0,0,.72)"); g.save(); g.globalCompositeOperation = "soft-light"; g.fillStyle = q; g.fillRect(0, 0, W, H); g.restore();
}
// The front of a book, for the hand and for the page alike.
const pictures = new Map();
const picture = (b) => { if (!b.cover) return Promise.resolve(null); if (!pictures.has(b.id)) pictures.set(b.id, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = `bookcover/${b.id}`; })); return pictures.get(b.id); };
export async function jacket(b) {
  await wantHide; const c = document.createElement("canvas"), W = (c.width = 700), H = (c.height = 1000), g = c.getContext("2d"), look = lookOf(b), r = dice(look.seed + 5), im = b.kind === "added" ? await picture(b) : null;
  if (im) { const k = Math.max(W / im.width, H / im.height); g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k); }
  else {
    worn(g, W, H, look, r); const leaf = g.createLinearGradient(0, 0, W, H); for (const [k, c] of [[0, "#efc76c"], [0.2, "#d7a144"], [0.36, "#f2d080"], [0.55, "#c58c33"], [0.75, "#e3b455"], [1, "#b57b2b"]]) leaf.addColorStop(k, c);
    g.shadowColor = look.ink === "gold" ? "rgba(10,3,0,.7)" : "transparent"; g.shadowOffsetX = g.shadowOffsetY = -1.4; g.fillStyle = g.strokeStyle = look.ink === "gold" ? leaf : look.ink; g.lineWidth = 5; g.strokeRect(46, 46, W - 92, H - 92); g.lineWidth = 2; g.strokeRect(60, 60, W - 120, H - 120);
    for (const [x, y] of [[92, 92], [W - 92, 92], [92, H - 92], [W - 92, H - 92]]) rosette(g, x, y, 30);
    g.textAlign = "center"; g.textBaseline = "middle"; const l = b.title.length > 15 ? twoLines(b.title) : [b.title]; l.forEach((t, i) => fit(g, t, W / 2, H * 0.34 + (i - (l.length - 1) / 2) * 92, W - 190, 88, SERIF));
    g.fillRect(W * 0.36, H * 0.49, W * 0.28, 2); rosette(g, W / 2, H * 0.6, 58); fit(g, b.author || "", W / 2, H * 0.83, W - 200, 48, SERIF); g.shadowColor = "transparent"; g.shadowOffsetX = g.shadowOffsetY = 0;
  }
  const s = g.createLinearGradient(0, 0, W, 0); for (const [k, a] of [[0, "rgba(0,0,0,.45)"], [0.025, "rgba(255,230,190,.12)"], [0.05, "rgba(0,0,0,.3)"], [0.075, "rgba(0,0,0,0)"], [0.97, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.3)"]]) s.addColorStop(k, a); g.fillStyle = s; g.fillRect(0, 0, W, H); aged(g, W, H, r);
  return c;
}
async function toneOf(b) {                              // a book with a cover of its own takes its cloth from it
  const im = b.kind === "added" && !b.tone ? await picture(b) : null; if (!im) return;
  const c = document.createElement("canvas"); c.width = c.height = 12; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; let best = null; const hsl = {};
  for (let i = 0; i < d.length; i += 4) { const k = new THREE.Color().setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace).getHSL(hsl, THREE.SRGBColorSpace), v = k.s * (1 - Math.abs(k.l - 0.4) * 1.6); if (!best || v > best.v) best = { v, h: k.h, s: Math.min(0.6, k.s), l: Math.max(0.16, Math.min(0.42, k.l)) }; }
  b.tone = "#" + new THREE.Color().setHSL(best.h, best.s, best.l, THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
}

export function makeLibrary({ scene, runs }) {
  const colour = canvas(COLS * CW, ROWS * CH), gilt = canvas(COLS * CW / 2, ROWS * CH / 2), glow = { value: 1 }; gilt.colorSpace = THREE.NoColorSpace; gilt.anisotropy = 4;
  const g = colour.image.getContext("2d"), m = gilt.image.getContext("2d");
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.66, normalMap: photo("brown_leather", "nor_gl", 1.3), normalScale: new THREE.Vector2(0.55, 0.55) });
  mat.onBeforeCompile = (s) => {
    s.uniforms.spines = { value: colour }; s.uniforms.gilt = { value: gilt }; s.uniforms.glow = glow;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 part; attribute vec4 cell; attribute vec3 tint; varying vec3 vPart; varying vec2 vCell; varying vec3 vTint;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPart = part; vTint = tint; vCell = cell.xy + vec2(clamp(part.y, .01, .99), clamp(part.z, .002, .998)) * cell.zw;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D spines, gilt; uniform float glow; varying vec3 vPart; varying vec2 vCell; varying vec3 vTint; float gold;")
      .replace("#include <map_fragment>", `vec3 bound = texture2D(spines, vCell).rgb; gold = texture2D(gilt, vCell).r;
        if (vPart.x < .5) { diffuseColor.rgb = vTint * .8; gold = 0.; } else if (vPart.x < 1.5) diffuseColor.rgb = bound; else { gold = 0.; float l = fract(sin(floor(vPart.y * 90.) * 12.98) * 43758.5); diffuseColor.rgb = vec3(.62, .51, .33) * (.72 + .28 * l); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, .36, gold);").replace("#include <metalnessmap_fragment>", "float metalnessFactor = gold * .72;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gold * vec3(.5, .29, .08) * .16 * glow;");
  };
  const make = (geo, n) => { const q = geo.clone(); q.setAttribute("cell", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); q.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); const o = new THREE.InstancedMesh(q, mat, n); o.receiveShadow = true; o.frustumCulled = false; o.count = 0; return o; };
  const geos = [shape(false), shape(true)], sets = geos.map((x) => make(x, MOST)); for (const s of sets) scene.add(s);
  // Plain blocks cast their shadows, and are what a finger finds.
  const solid = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1.05).translate(0, 0.5, -0.47), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), MOST); solid.castShadow = true; solid.count = 0; solid.frustumCulled = false; scene.add(solid);

  let slots = [], over = null, away = null, tug = null; const cells = new Map(), free = Array.from({ length: MOST }, (_, i) => i), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), tint = new THREE.Color();
  function draw(b, look) {
    let c = cells.get(b.id); const sig = b.title + b.author + look.color + look.w;
    if (c?.sig === sig) return c.i; if (!c) { if (!free.length) return -1; cells.set(b.id, (c = { i: free.shift() })); } c.sig = sig;
    const x = (c.i % COLS) * CW, y = Math.floor(c.i / COLS) * CH, W = (look.w / look.h) * 1024 * 1.18;
    for (const [t, k] of [[g, 1], [m, 0.5]]) { t.save(); t.beginPath(); t.setTransform(1, 0, 0, 1, 0, 0); t.rect(x * k, y * k, CW * k, CH * k); t.clip(); t.clearRect(x * k, y * k, CW * k, CH * k); t.setTransform((CW / W) * k, 0, 0, k, x * k, y * k); }
    m.fillStyle = "#000"; m.fillRect(0, 0, W, 1024); spine(g, m, b, look); g.restore(); m.restore(); colour.needsUpdate = gilt.needsUpdate = true; return c.i;
  }
  const cellOf = (i, a, n) => a.setXYZW(n, (i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS, 1 / COLS, 1 / ROWS);
  function place(s, hidden) {
    P.set(s.x, s.y, s.z + Math.max(s.out, s.pull * 0.85)); Q.setFromEuler(E.set(s.pull * 0.3, s.look.turn, s.lean)); S.set(s.look.w, s.look.h, s.d); if (hidden) S.setScalar(0.0001);
    M.compose(P, Q, S); s.set.setMatrixAt(s.n, M); s.set.instanceMatrix.needsUpdate = true; solid.setMatrixAt(s.i, M); solid.instanceMatrix.needsUpdate = true;
  }
  let turn = 0;
  const me = {
    solid, glow, jacket, get shown() { return slots.map((s) => s.b.id); }, at: (i) => slots[i]?.b || null, moved: false,
    async fill(list) {
      const id = ++turn; await wantHide; await Promise.all(list.slice(0, MOST).map(toneOf)); if (id !== turn) return;
      const old = new Map(slots.map((s) => [s.b.id, s])); slots = []; let k = 0; const n = [0, 0];
      const queue = list.slice(); const keep = new Set();
      for (const { from, to, y, lean } of runs) {
        let x = from; const room = lean ? to - 0.42 : to;
        while (queue.length && slots.length < MOST) {
          let j = queue.findIndex((b) => x + lookOf(b).w <= room); if (j < 0 || j > 14) break;      // a thinner one from a little further on may fill the gap
          const b = queue.splice(j, 1)[0], look = lookOf(b); slots.push({ b, look, x: x + look.w / 2, y, lean: 0 }); x += look.w + 0.014;
        }
        if (lean && queue.length && slots.length < MOST) { const b = queue.shift(), look = lookOf(b), a = 0.2; slots.push({ b, look, x: x + (look.w / 2) * Math.cos(a) + look.h * Math.sin(a) * 0.97, y: y + (Math.sin(a) * look.w) / 2, lean: a }); }
      }
      for (const s of slots) keep.add(s.b.id); for (const [bid, c] of cells) if (!keep.has(bid)) { cells.delete(bid); free.push(c.i); }
      for (const s of slots) {
        s.i = k++; s.d = s.look.h * 0.7; s.z = FRONT - 0.2 - 0.08 * s.d - s.look.back; s.out = old.get(s.b.id)?.out || 0; s.pull = old.get(s.b.id)?.pull || 0; const t = s.look.banded ? 1 : 0; s.set = sets[t]; s.n = n[t]++;
        s.cell = draw(s.b, s.look); cellOf(s.cell, s.set.geometry.attributes.cell, s.n); tint.set(s.look.color); s.set.geometry.attributes.tint.setXYZ(s.n, tint.r, tint.g, tint.b); place(s, away?.id === s.b.id);
      }
      sets.forEach((o, i) => { o.count = n[i]; o.geometry.attributes.cell.needsUpdate = o.geometry.attributes.tint.needsUpdate = true; }); solid.count = k; solid.boundingSphere = null; if (k) solid.computeBoundingSphere(); me.moved = true;
    },
    hover(id) { over = id; },
    pull(id, k) { tug = id ? { id, k } : null; },      // tipped out by its head, as far as the hand has drawn it
    update(dt) { for (const s of slots) { const to = over === s.b.id ? 0.32 : 0, k = tug?.id === s.b.id ? tug.k : 0; if (Math.abs(s.out - to) > 0.001 || Math.abs(s.pull - k) > 0.001) { s.out = damp(s.out, to, 10, dt); s.pull = damp(s.pull, k, 13, dt); if (away?.id !== s.b.id) place(s); } } },
    // One comes off the shelf: a copy of it with a front cover, for the hand to carry.
    async lift(b) {
      const s = slots.find((x) => x.b.id === b.id), look = lookOf(b), d = look.h * 0.7, root = new THREE.Group(), one = make(geos[look.banded ? 1 : 0], 1), face = await jacket(b), map = new THREE.CanvasTexture(face); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      const i = draw(b, look); cellOf(Math.max(0, i), one.geometry.attributes.cell, 0); tint.set(look.color); one.geometry.attributes.tint.setXYZ(0, tint.r, tint.g, tint.b); one.count = 1; one.setMatrixAt(0, M.makeScale(look.w, look.h, d)); one.castShadow = true; root.add(one);
      const front = faceOf(map, d, look.h, new THREE.MeshStandardMaterial({ map, roughness: 0.6 })); front.position.set(look.w / 2 + 0.003, look.h / 2, -d / 2); root.add(front);
      const P0 = one.geometry.attributes.position, round = []; for (let j = 0; j < P0.count; j++) if (P0.getZ(j) > 0) round.push([j, P0.getZ(j)]);      // the rounded back, which sinks out of sight as the cover turns to face you
      const home = s ? P.set(s.x, s.y, s.z + s.out).clone() : new THREE.Vector3(-2.7, LOW, FRONT); root.position.copy(home); if (s) root.rotation.z = s.lean; scene.add(root); away = b; if (s) place(s, true);
      return { root, home, h: look.h, d, t: look.w, face, flat: true, shine: (k) => { front.show(k); for (const [j, z] of round) P0.setZ(j, z * (1 - 0.97 * k)); P0.needsUpdate = true; }, tilt: s?.lean || 0, book: b, free() { scene.remove(root); one.geometry.dispose(); one.dispose(); map.dispose(); front.free(); away = null; const q = slots.find((x) => x.b.id === b.id); if (q) { q.out = q.pull = 0; place(q); } } };
    },
  };
  return me;
}
