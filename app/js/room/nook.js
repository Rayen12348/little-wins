// The place behind one of the books: a shallow tray in the board under the lower shelf. Shut, it is a piece of the moulding like any other.
import { THREE, box, mesh, material, canvas, damp } from "./kit.js";
import { LOW, FRONT } from "./shelf.js";
import { makeThing } from "./drawers.js";

const X = 0.5, WIDE = 5.4, HIGH = 0.5, TOP = LOW - 0.25, DEEP = 1.95, OUT = 2.05, SHOWN = 12, SIZE = 0.62;
export const NOOK = { at: [X - 1.15, TOP - 0.3, FRONT + 1.15], from: [0, 7.4, 5.6], w: 8.6, h: 4.6 };

export function makeNook({ scene, warm }) {
  const wood = material("dark_wood", 5.5, { color: 0x8c8c7c, rough: 0.85, bump: 0.7 }), raw = material("wood_table_worn", 5, { color: 0x6f5f48, rough: 0.9 }), y = TOP - HIGH / 2, W = 14.4;
  for (const [a, b] of [[-W / 2, X - WIDE / 2], [X + WIDE / 2, W / 2]]) scene.add(mesh(box(b - a - 0.012, HIGH, 0.14, 0.03), wood, (a + b) / 2, y, FRONT - 0.09));
  const root = new THREE.Group(), body = new THREE.Group(), inside = new THREE.Group(), lid = new THREE.Group(); root.position.set(X, 0, FRONT - 0.09); scene.add(root);
  root.add(mesh(box(WIDE - 0.012, HIGH, 0.14, 0.03), wood, 0, y, 0), body);
  const velvet = new THREE.MeshStandardMaterial({ roughness: 1, map: canvas(512, 256, (g, w, h) => {
    g.fillStyle = "#4a1520"; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "20,2,6" : "170,70,86"},${Math.random() * 0.16})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1 + Math.random() * 3); }
    const e = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.6); e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(10,0,2,.6)"); g.fillStyle = e; g.fillRect(0, 0, w, h); }) });
  const floor = TOP - HIGH + 0.08, w = WIDE - 0.3;
  body.add(mesh(box(w, 0.06, DEEP, 0.01), raw, 0, floor - 0.04, -DEEP / 2), mesh(new THREE.PlaneGeometry(w - 0.1, DEEP - 0.1).rotateX(-Math.PI / 2), velvet, 0, floor, -DEEP / 2, { cast: false }), mesh(box(w, HIGH - 0.08, 0.08, 0.02), raw, 0, y, -DEEP + 0.04));
  for (const s of [-1, 1]) body.add(mesh(box(0.08, HIGH - 0.08, DEEP, 0.02), raw, s * (w / 2), y, -DEEP / 2));
  lid.add(mesh(box(w + 0.02, 0.05, DEEP - 0.08, 0.015), raw, 0, TOP - 0.05, -DEEP / 2)); body.add(lid); inside.position.set(0, floor + 0.004, -DEEP / 2 - 0.02); body.add(inside); body.visible = false;

  let items = [], run = 0, open = false, bare = false, at = 0, slid = 0, jolt = 0;
  const empty = () => { run++; for (const o of items) o.free(); items = []; };
  const me = {
    body, get shown() { return body.visible; }, get at() { return at; },
    set(on) { open = on; if (on) body.visible = true; else bare = false; },
    // The lid slides back under the shelf, and there it all lies in rows.
    async lay(list) {
      const id = ++run, old = items; bare = true; items = []; for (const o of old) o.free(); const l = list.slice(-SHOWN), rows = l.length > 5 ? 2 : 1, n = Math.ceil(l.length / rows) || 1;
      for (const [i, t] of l.entries()) {
        const ready = [], o = makeThing({ ...t, look: t.kind === "video" ? "music" : t.kind }, ready); await Promise.all(ready); if (id !== run) return o.free();
        const row = Math.floor(i / n), k = Math.min(SIZE, (w - 0.3) / n / o.w, (DEEP - 0.2) / rows / o.h); o.root.traverse((q) => { q.userData.thing = "kept:" + t.id; });
        o.root.scale.setScalar(k * (rows > 1 ? 0.96 : 1)); o.root.position.set((i % n - (Math.min(n, l.length - row * n) - 1) / 2) * ((w - 0.2) / n), 0, rows > 1 ? (row - 0.5) * (DEEP / 2 - 0.04) : 0); o.root.rotation.y = Math.sin(i * 12.9 + 1) * 0.1; o.t = t; o.lift = 0; warm(o.root); items.push(o); inside.add(o.root);
      }
    },
    find: (id) => items.find((o) => o.t.id === id)?.t,
    hover(name) { for (const o of items) o.over = name === "kept:" + o.t.id ? 1 : 0; },
    no() { jolt = 1; },
    update(dt) {
      if (!body.visible) return; slid = damp(slid, bare ? 1 : 0, bare ? 4.5 : 11, dt); at = damp(at, open || slid > 0.35 ? 1 : 0, open ? 4 : 6, dt); jolt = damp(jolt, 0, 5, dt);
      root.position.z = FRONT - 0.09 + at * OUT + Math.sin(jolt * 26) * jolt * 0.05; lid.position.z = -slid * (DEEP - 0.12);
      for (const o of items) { o.lift = damp(o.lift, o.over ? 0.07 : 0, 9, dt); o.root.position.y = o.lift; }
      if (!open && at < 0.004) { at = slid = 0; root.position.z = FRONT - 0.09; lid.position.z = 0; body.visible = false; empty(); }
    },
    empty,
  };
  body.traverse((o) => { o.userData.thing = "nook"; });
  return me;
}
