// The bookcase and what stands in it: the case itself, and the four notebooks (the other books are in library.js).
import { OLD } from "../book.js";
import { THREE, box, mesh, material, metal, canvas, fit, BRASS, SERIF } from "./kit.js";

export const LEATHER = { black: 0x211f1d, navy: 0x1b2b54, red: 0x73211a, green: 0x1d4632, tan: 0x91602f };
export const LOW = 3.5, HIGH = 6.72, FRONT = -2.35, BACK = -4.4;

export function makeCase() {
  const g = new THREE.Group(), wood = material("dark_wood", 5.5, { color: 0x8c8c7c, rough: 0.85, bump: 0.7 }), up = material("dark_wood", 5.5, { color: 0x858574, rough: 0.85, bump: 0.7, rotate: Math.PI / 2 });
  const W = 14.4, D = FRONT - BACK, z = (FRONT + BACK) / 2;
  for (const y of [LOW, HIGH, 10.2]) {
    g.add(mesh(box(W, 0.24, D, 0.035), wood, 0, y - 0.12, z));
    g.add(mesh(box(W + 0.06, 0.1, 0.12, 0.045, 3), wood, 0, y - 0.05, FRONT + 0.03));      // a rounded lip
  }
  for (const s of [-1, 1]) {
    g.add(mesh(box(0.28, 7.2, D + 0.1, 0.04), up, s * (W / 2 + 0.1), 6.75, z));
    g.add(mesh(box(0.2, 0.75, D - 0.5, 0.05), wood, s * (W / 2 - 1.6), LOW - 0.6, z - 0.15));                 // brackets
  }
  g.add(mesh(box(W, 6.7, 0.1, 0.01), material("dark_wood", 7, { color: 0x54534a, rotate: Math.PI / 2 }), 0, 6.85, BACK + 0.06));
  g.add(mesh(box(W + 0.9, 0.3, D + 0.45, 0.1, 4), wood, 0, 10.34, z + 0.05));
  return g;
}

// The front of a book. In the room it takes the room's light; on its way to the eye the picture itself comes through (show, 0 to 1),
// until it is, dot for dot, what the page is about to draw in the same place.
export function faceOf(map, d, h, lit) {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(d, h), own = new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const a = mesh(geo, lit, 0, 0, 0, { cast: false }), b = new THREE.Mesh(geo, own); b.visible = false; b.renderOrder = 5; b.position.z = 0.002; g.add(a, b); g.rotation.y = Math.PI / 2;
  g.show = (k) => { const v = Math.max(0, Math.min(1, (k - 0.12) / 0.7)); own.opacity = v * v * (3 - 2 * v); b.visible = v > 0; };
  g.free = () => { geo.dispose(); own.dispose(); lit.dispose(); };
  return g;
}

// A bound notebook: boards, a rounded back with raised bands, gilt titles and a block of slightly uneven pages.
const gilt = (map) => new THREE.MeshStandardMaterial({ color: 0xe9b95a, metalness: 1, roughness: 0.32, map, transparent: true, alphaTest: 0.04, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0x3a2408, emissiveMap: map });
let pages = null;
// Its front is the very picture the open book is drawn with (art/old), so nothing changes hands when the page takes over from the room.
const CUT = { x: 0.31678 * 1800, y: 0.047 * 1200, w: 0.36529 * 1800, h: 0.84098 * 1200 }, fronts = new Map();
const frontOf = (c) => { if (!fronts.has(c)) fronts.set(c, new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("missing cover")); i.src = `art/old/${c}-cover.webp`; })); return fronts.get(c); };
function gildName(g, text) {                            // as .stamp.gilt in room.css, where book.js puts it
  const [[x0, y0], [x1], , [, y1]] = OLD.stamp, k = ((x1 - x0) * 1800) / 500, x = ((x0 + x1) / 2) * 1800 - CUT.x, y = ((y0 + y1) / 2) * 1200 - CUT.y;
  g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `${OLD.px * k}px ${SERIF}`; const w = g.measureText(text).width; if (w > 500 * k) g.font = `${Math.floor((OLD.px * 500 * k) / w)}px ${SERIF}`;
  const m = g.measureText(text), base = y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  for (const [c, o] of [["rgba(13,4,0,.75)", -1.5], ["rgba(255,217,160,.25)", 1.4], ["#dfae54", 0]]) { g.fillStyle = c; g.fillText(text, x, base + o * k); }
}
export function makeNotebook({ name, color, h = 2.8, t = 0.74, d = (h * CUT.w) / CUT.h }) {
  pages ??= canvas(256, 256, (g) => {
    g.fillStyle = "#d8c7a0"; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 1) { g.fillStyle = `rgba(${70 + Math.random() * 40},${48 + Math.random() * 30},22,${Math.random() * 0.34})`; g.fillRect(i, 0, 1, 256); }
  });
  const root = new THREE.Group(), leather = material("brown_leather", 2.4, { plain: true, color: LEATHER[color] ?? LEATHER.black, bump: 1.1, rough: 0.8 });
  const paper = new THREE.MeshStandardMaterial({ map: pages, roughness: 0.95 });
  const block = mesh(new THREE.BoxGeometry(t - 0.12, h - 0.14, d - 0.12), paper, 0, h / 2, -d / 2 + 0.02); root.add(block);
  for (const s of [-1, 1]) { const b = mesh(box(d, h, 0.07, 0.03, 3), leather, s * (t / 2 - 0.035), h / 2, -d / 2); b.rotation.y = Math.PI / 2; root.add(b); }
  const arc = (r) => { const c = new THREE.CylinderGeometry(r, r, 1, 28, 1, true, -Math.PI / 2, Math.PI); return c; };
  const round = new THREE.Group(); round.position.z = -0.02; root.add(round);      // the back, which sinks out of sight as the cover turns to face you
  const spine = mesh(arc(t / 2), leather, 0, h / 2, 0); spine.scale.set(1, h, 0.5); round.add(spine);
  leather.side = THREE.DoubleSide;
  const uv = spine.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * t * 1.5, uv.getY(i) * h);
  for (const y of [0.11, 0.24, 0.76, 0.89]) { const b = mesh(new THREE.TorusGeometry(t / 2, 0.03, 8, 24, Math.PI), leather, 0, h * y, 0); b.rotation.x = Math.PI / 2; b.scale.set(1, 0.52, 1); round.add(b); }
  for (const y of [0.012, h - 0.012]) { const c = mesh(new THREE.CircleGeometry(t / 2, 20, 0, Math.PI), leather, 0, y, -0.01); c.rotation.x = Math.PI / 2; c.scale.set(1, 0.5, 1); round.add(c); }

  const back = canvas(256, 1024), front = canvas(Math.round(CUT.w), Math.round(CUT.h));
  const gs = mesh(arc(t / 2 + 0.006), gilt(back), 0, h / 2, 0, { cast: false }); gs.scale.set(1, h, 0.5); round.add(gs);
  const face = faceOf(front, d, h, new THREE.MeshStandardMaterial({ map: front, roughness: 0.62 })); face.position.set(t / 2 + 0.004, h / 2, -d / 2); root.add(face);
  let said = name, dyed = color;
  const paint = () => { const text = said, c = dyed in LEATHER ? dyed : "black"; return frontOf(c).then((im) => { if (text === said && c === (dyed in LEATHER ? dyed : "black")) front.redraw((g, w, H) => { g.drawImage(im, CUT.x, CUT.y, CUT.w, CUT.h, 0, 0, w, H); gildName(g, text); }); }, () => {}); };
  const me = { root, h, t, d, name, leather, ready: null, flat: true,
    shine(k) { face.show(k); round.scale.z = 1 - 0.97 * k; },
    title(text) {
      back.redraw((g, w, H) => {
        g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 3;
        for (const y of [0.05, 0.095, 0.125, 0.225, 0.255, 0.745, 0.775, 0.875, 0.905, 0.95]) { g.beginPath(); g.moveTo(0, H * y); g.lineTo(w, H * y); g.stroke(); }
        for (const y of [0.175, 0.825]) { g.save(); g.translate(w / 2, H * y); for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -17, 5, 13, 0, 0, 7); g.fill(); } g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.restore(); }
        g.save(); g.translate(w / 2, H / 2); g.rotate(Math.PI / 2); g.textAlign = "center"; g.textBaseline = "middle"; fit(g, text, 0, 2, H * 0.43, 112, SERIF); g.restore();
      });
      said = text; me.ready = paint();
    },
    recolor(c) { leather.color.set(LEATHER[c] ?? LEATHER.black); dyed = c; me.ready = paint(); } };
  me.title(name);
  return me;
}
export const bookends = () => { const m = metal(BRASS, 0.35), g = new THREE.Group(); g.add(mesh(box(0.06, 1.5, 1.3, 0.02), m, 0, 0.75, 0), mesh(box(0.9, 0.05, 1.3, 0.02), m, 0.45, 0.03, 0)); return g; };
