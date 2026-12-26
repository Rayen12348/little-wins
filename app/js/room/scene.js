// The room: a desk, a bookcase, a crate of records, a record player and one candle. This file builds it and looks after the camera.
import { THREE, loading, box, mesh, material, metal, canvas, fit, damp, ease, BRASS } from "./kit.js";
import { GLTFLoader } from "../../vendor/three/GLTFLoader.js";
import { makeCandle, waxy } from "./candle.js";
import { makeCase, makeNotebook, LOW, HIGH, FRONT } from "./shelf.js";
import { makeLibrary } from "./library.js";
import { makeDeck } from "./deck.js";
import { makeDrawers, DRAWERS } from "./drawers.js";
import { makeNook, NOOK } from "./nook.js";

const model = (n) => new Promise((ok, bad) => new GLTFLoader().load(`room/models/${n}/${n}.gltf`, ok, undefined, bad));
// Where to stand: what to look at, from which way, and how much must fit in the window.
export const VIEWS = {
  room: { at: [0, 2.62, -1.4], from: [0, 2.5, 13.5], w: 14.8, h: 12.3 },
  shelf: { at: [0, 6.35, -2.6], from: [0, 0.2, 12], w: 9.4, h: 6.3, pan: 2.6 },
  deck: { at: [3.9, 0.95, 0.45], from: [-0.4, 6.4, 6.6], w: 6.4, h: 4.6 },
  crate: { at: [-4.55, 3.0, 0.1], from: [1.0, 2.7, 11], w: 7.4, h: 6.8 },
  nook: NOOK,
  drawers: { at: [0, -0.35, 3.6], from: [0, 4.4, 12], w: 21.6, h: 5.4 },
  ...Object.fromEntries(DRAWERS.map((x, i) => ["drawer" + (i + 1), { at: [x - 0.75, -1.75, 6.15], from: [0, 9.6, 3.5], w: 8.9, h: 5.3 }])),
};

export async function buildScene(canvasEl, { colors, titles }) {
  const gl = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: "high-performance" });
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050403);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.5, 60);

  const [holders, clock, bust, frame, specs, vase, plant] = await Promise.all(["brass_candleholders", "mantel_clock_01", "marble_bust_01", "standing_picture_frame_01", "round_spectacles", "brass_vase_01", "potted_plant_04"].map(model));
  await document.fonts.load('40px "IM Fell English SC"').catch(() => {});
  const place = (g, x, y, z, turn = 0, s = 10) => { const o = g.scene || g; o.scale.setScalar(s); o.position.set(x, y, z); o.rotation.y = turn; o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); scene.add(o); return o; };

  // ---- walls and desk
  const paper = canvas(512, 768, (g, w, h) => {        // a faded damask, printed over the photographed wall
    g.fillStyle = "#33443a"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(150,156,108,.30)"; g.strokeStyle = "rgba(150,156,108,.30)"; g.lineWidth = 5;
    const motif = (cx, cy) => { g.save(); g.translate(cx, cy);
      for (const s of [-1, 1]) { g.save(); g.scale(s, 1);
        for (const [x, y, a, r] of [[26, -96, 0.5, 46], [54, -48, 0.95, 52], [64, 12, 1.5, 48], [44, 66, 2.2, 44], [18, 104, 2.8, 34]]) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, r); g.bezierCurveTo(-r * 0.62, r * 0.2, -r * 0.3, -r * 0.8, 0, -r); g.bezierCurveTo(r * 0.3, -r * 0.8, r * 0.62, r * 0.2, 0, r); g.fill(); g.restore(); }
        g.beginPath(); g.moveTo(0, 168); g.bezierCurveTo(120, 120, 128, -60, 0, -176); g.stroke(); g.restore(); }
      g.beginPath(); g.ellipse(0, -16, 17, 48, 0, 0, 7); g.fill(); g.restore(); };
    motif(w / 2, h / 4 + 8); for (const x of [0, w]) motif(x, (h * 3) / 4 + 8);
  });
  paper.wrapS = paper.wrapT = THREE.RepeatWrapping; paper.repeat.set(1 / 2.6, 1 / 3.9);
  const wallMat = material("decrepit_wallpaper", 9, { bump: 0.8 }); wallMat.map = paper; wallMat.color.set(0xb9b39c);
  const wall = mesh(box(46, 26, 0.2, 0.01), wallMat, 0, 6, -4.6, { cast: false }); wall.renderOrder = 3; scene.add(wall);
  const deskMat = material("wood_table_worn", 7.5, { color: 0xb8b09a, rough: 0.72, bump: 0.8 });
  scene.add(mesh(box(23, 0.42, 9.2, 0.09, 4), deskMat, 0, -0.21, -0.3));
  const warm = (o) => { o.traverse((m) => { for (const k of [].concat(m.material || [])) for (const t of [k.map, k.normalMap, k.roughnessMap]) if (t?.image && !(t.image instanceof HTMLImageElement && !t.image.complete)) gl.initTexture(t); }); if (o !== scene) gl.compile(o, cam, scene); };
  const drawers = makeDrawers({ scene, warm }), nook = makeNook({ scene, warm });
  { const c = makeCase(); c.traverse((o) => { o.renderOrder = 2; }); scene.add(c); }      // what is behind is drawn last, so what is hidden costs nothing

  // ---- the notebooks, and the volumes round them
  const four = ["wins", "today", "notes", "habits"], size = { wins: [2.86, 0.8], today: [2.66, 0.7], notes: [2.78, 0.74], habits: [2.7, 0.72] };
  const shelfBooks = {}; let x = -2.55;
  for (const n of four) {
    const [h, t] = size[n], b = makeNotebook({ name: titles[n], color: colors[n], h, t }); x += t / 2;
    b.root.position.set(x, LOW, FRONT - 0.12); b.home = b.root.position.clone(); b.key = n; x += t / 2 + 0.05;
    shelfBooks[n] = b; scene.add(b.root);
  }
  const library = makeLibrary({ scene, runs: [{ from: -6.95, to: -2.6, y: LOW }, { from: x + 0.02, to: 2.4, y: LOW, lean: true }, { from: -6.3, to: -0.4, y: HIGH, lean: true }, { from: 3.6, to: 7.0, y: HIGH }] });
  place(clock, 5.55, LOW, -3.05, -0.14, 9.6); place(bust, 2.1, HIGH, -3.3, -0.35, 4.6); place(vase, -7.7, 0, -3.3, 0, 4.4);
  place(plant, 7.6, 0, -2.6, 0.6, 9);

  // a card stands on the shelf, for whoever has another book to put there
  const card = mesh(box(0.92, 0.66, 0.025, 0.01), new THREE.MeshStandardMaterial({ color: 0xd9c79c, roughness: 0.9 }), 3.0, HIGH + 0.33, FRONT - 0.32); card.rotation.set(-0.16, -0.2, 0); scene.add(card);
  card.add(mesh(new THREE.PlaneGeometry(0.88, 0.62), new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvas(352, 248, (g, w, h) => { g.fillStyle = "#efe0ba"; g.fillRect(0, 0, w, h); g.strokeStyle = "#8f2a20"; g.lineWidth = 3; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = "#3a2412"; g.textAlign = "center"; g.textBaseline = "middle"; fit(g, "add a", w / 2, 92, 290, 74, '"IM Fell English SC", serif'); fit(g, "book", w / 2, 166, 290, 86, '"IM Fell English SC", serif'); }) }), 0, 0, 0.014, { cast: false }));

  // ---- candle
  const group = new THREE.Group(); let flameAt = new THREE.Vector3(), stick = null;
  holders.scene.traverse((o) => { if (o.name === "brass_candleholder_01") stick = o; });
  holders.scene.updateMatrixWorld(true);
  const fb = new THREE.Box3(); const parts = []; stick.traverse((o) => { if (o.isMesh) parts.push(o); });
  for (const p of parts) if (/flame/.test(p.material.name)) { p.geometry.computeBoundingBox(); fb.copy(p.geometry.boundingBox); p.visible = false; }
  stick.position.set(0, 0, 0); group.add(stick); place(group, -0.95, 0, 0.75, 0.4, 9.2);
  group.updateMatrixWorld(true); fb.applyMatrix4(stick.matrixWorld);
  flameAt.set((fb.min.x + fb.max.x) / 2, fb.min.y - 0.12, (fb.min.z + fb.max.z) / 2);
  const candle = makeCandle(flameAt); scene.add(candle.root);
  for (const p of parts) if (p.visible) { p.material = waxy(p.material.clone(), candle); p.castShadow = true; }

  // ---- the blotter, the note, the spectacles, the picture
  const hide = material("brown_leather", 3, { plain: true, color: 0x24442f, rough: 0.75, bump: 0.8 });
  scene.add(mesh(box(5.2, 0.05, 3.0, 0.02), hide, -0.2, 0.026, 2.42));
  const line = mesh(new THREE.PlaneGeometry(4.9, 2.7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvas(980, 540, (g, w, h) => { g.strokeStyle = "#d9a94e"; g.lineWidth = 4; g.strokeRect(12, 12, w - 24, h - 24); g.lineWidth = 2; g.strokeRect(22, 22, w - 44, h - 44); }), transparent: true, metalness: 0.9, roughness: 0.4 }), -0.2, 0.054, 2.42, { cast: false }); scene.add(line);
  const noteTex = canvas(640, 440), note = mesh(new THREE.PlaneGeometry(2.3, 1.58, 12, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.92, side: THREE.DoubleSide }), 0.75, 0.075, 2.12);
  { const p = note.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i) / 1.15, b = p.getZ(i) / 0.79; p.setY(i, 0.055 * Math.max(0, a * b) ** 2 + 0.03 * a * a * a * a); } note.geometry.computeVertexNormals(); }
  note.rotation.y = 0.14; scene.add(note);
  place(specs, -1.75, 0.26, 2.7, 2.5, 8.6);
  const fr = place(frame, 3.72, LOW, -2.8, -Math.PI / 2 - 0.2, 10);
  let art = null; fr.traverse((o) => { if (o.isMesh && /artwork/.test(o.material.name)) art = o; if (o.isMesh && /glass/.test(o.material.name)) o.visible = false; });

  const deck = makeDeck(); deck.root.position.set(4.15, 0, 0.35); deck.root.rotation.y = -0.1; scene.add(deck.root);

  let env = null;
  // ---- a little moonlight, and what shines back
  const moon = new THREE.DirectionalLight(0x6f8fd0, 0.16); moon.position.set(-9, 9, 8); scene.add(moon);
  const sky = new THREE.HemisphereLight(0x6a5a50, 0x3a2412, 0.4); scene.add(sky);
  {
    const s = new THREE.Scene(), b = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x1c0f07, side: THREE.BackSide })); s.add(b);
    const glow = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    glow(0xff8a33, 26, 0.9, 1.6, -3, 0.6, 1.5); glow(0xff9a4a, 2.2, 7, 2.5, -2, -4, 2); glow(0x5d7fc4, 0.8, 3, 5, -9, 3, 5); glow(0x7a4a22, 0.9, 12, 5, 0, 2, -9);
    const pm = new THREE.PMREMGenerator(gl); env = pm.fromScene(s, 0.03).texture; pm.dispose();
  }
  // Only what shines looks for something to reflect. On paper and rough wood it would cost as much and not be seen.
  const shiny = new Set(), dull = new Set([wallMat, deskMat]);
  scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && !dull.has(m) && (m.isMeshPhysicalMaterial || m.metalness > 0.2 || m.roughness < 0.56)) shiny.add(m); });
  for (const m of shiny) m.envMap = env;
  const shine = (v) => { for (const m of shiny) m.envMapIntensity = v; };
  // What a hand holds up is lit from the front too: the flame, given back by whoever is looking.
  const fill = new THREE.PointLight(0xffa35c, 0, 0, 1.4); scene.add(fill);
  await Promise.all(loading);

  // ---------------------------------------------------------------- the camera
  const rig = { view: "room", at: new THREE.Vector3(...VIEWS.room.at), from: new THREE.Vector3(...VIEWS.room.from), w: VIEWS.room.w, h: VIEWS.room.h, px: 0, py: 0, tx: 0, ty: 0 };
  // It moves like something with weight: it gathers speed, and settles without a jolt.
  const speed = {};
  function glide(o, k, to, time, dt) { const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = o[k] - to, id = o.isVector3 ? (o === rig.at ? "a" : "f") + k : k, v = ((speed[id] || 0) + w * d) * dt; speed[id] = ((speed[id] || 0) - w * v) * e; o[k] = to + (d + v) * e; }
  function frameUp(dt) {
    const v = VIEWS[rig.view];
    if (dt > 5) { rig.at.set(...v.at); rig.from.set(...v.from); rig.w = v.w; rig.h = v.h; for (const k in speed) speed[k] = 0; dt = 0.001; }
    ["x", "y", "z"].forEach((k, i) => { glide(rig.at, k, v.at[i] + (i || !v.pan ? 0 : rig.px * v.pan), 0.42, dt); glide(rig.from, k, v.from[i], 0.42, dt); });
    glide(rig, "w", v.w, 0.42, dt); glide(rig, "h", v.h, 0.42, dt); glide(rig, "px", rig.tx, 0.36, dt); glide(rig, "py", rig.ty, 0.36, dt);
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), far = Math.max(rig.h / 2 / tan, rig.w / 2 / tan / cam.aspect), dir = rig.from.clone().normalize();
    cam.position.copy(rig.at).addScaledVector(dir, far);
    cam.position.x += rig.px * far * 0.035; cam.position.y = Math.max(0.6, cam.position.y - rig.py * far * 0.022);
    cam.lookAt(rig.at);
  }
  return { gl, scene, cam, rig, frameUp, candle, deck, books: shelfBooks, library, drawers, nook, card, fill, shine, note, noteTex, art, moon, sky, stick: group, clock: clock.scene, THREE, ease };
}
