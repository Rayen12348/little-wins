// Shared pieces for the room: materials from photographs, boxes with worn edges, and drawn labels.
// One unit is ten centimetres.
import * as THREE from "../../vendor/three/three.module.js";
export { THREE };

const loader = new THREE.TextureLoader();
export const loading = [];                             // everything that must be there before the light comes up
const files = new Map();
export function photo(name, kind, size, { rotate = 0 } = {}) {       // size: how many units one copy of the picture covers
  const key = `${name}_${kind}`;
  if (!files.has(key)) files.set(key, new Promise((ok, bad) => loader.load(`room/tex/${key}.webp`, ok, undefined, () => bad(new Error("missing " + key)))));
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = kind === "Diffuse" ? 6 : 2;
  t.repeat.set(1 / size, 1 / size); t.rotation = rotate;
  if (kind === "Diffuse") t.colorSpace = THREE.SRGBColorSpace;
  loading.push(files.get(key).then((f) => { t.image = f.image; t.needsUpdate = true; }));
  return t;
}
export function material(name, size, { color = 0xffffff, rough = 1, bump = 1, rotate = 0, plain = false, ...more } = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0,
    ...(plain ? {} : { map: photo(name, "Diffuse", size, { rotate }) }),
    normalMap: photo(name, "nor_gl", size, { rotate }), normalScale: new THREE.Vector2(bump, bump), roughnessMap: photo(name, "Rough", size, { rotate }), ...more });
}
export const metal = (color, roughness = 0.3) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
export const BRASS = 0xc9973f, STEEL = 0xb9b6ae;

// A box with softened edges. Its picture is laid on in real units, so grain is the same size on everything.
export function box(w, h, d, r = 0.03, seg = 2) {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return g;
}
export function mesh(geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
export function canvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  t.redraw = (fn = draw) => { const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); fn(g, w, h); t.needsUpdate = true; };
  if (draw) t.redraw();
  return t;
}
// Text that shrinks to fit, never spills.
export function fit(g, text, x, y, width, px, font, weight = "") {
  do g.font = `${weight} ${px}px ${font}`.trim(); while (g.measureText(text).width > width && (px -= 2) > 10);
  let t = text;
  while (g.measureText(t).width > width && t.length > 2) t = t.slice(0, -2) + "\u2026";
  g.fillText(t, x, y);
  return px;
}
export const SERIF = '"IM Fell English SC", serif';
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// Smooth noise in one dimension, -1 to 1.
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
export const noise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
