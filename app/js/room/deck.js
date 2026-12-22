// The record player: a wooden turntable whose arm can be picked up and set down anywhere on the record.
import { THREE, box, mesh, material, metal, canvas, fit, damp, noise, BRASS, STEEL, SERIF } from "./kit.js";

// ---------------------------------------------------------------- where the needle is
// Seen from above. The arm swings round a post behind the record; how far it has swung says how far in the needle is.
export const PLATTER = { x: -0.45, z: 0 }, POST = { x: 1.65, z: -1.15 };
export const OUTER = 1.44, INNER = 0.66, EDGE = 1.5, LABEL = 0.5;
const D = Math.hypot(PLATTER.x - POST.x, PLATTER.z - POST.z), LEN = D + 0.15, AIM = Math.atan2(PLATTER.z - POST.z, PLATTER.x - POST.x);
export const swingAt = (r) => Math.acos(THREE.MathUtils.clamp((D * D + LEN * LEN - r * r) / (2 * D * LEN), -1, 1));
export const radiusAt = (swing) => Math.sqrt(Math.max(0, D * D + LEN * LEN - 2 * D * LEN * Math.cos(swing)));
export const REST = swingAt(1.93);

const TOP = 0.92;                                     // of the plinth; the record lies a little above it
const DISC = TOP + 0.27, ARM = DISC + 0.2;

export function makeDeck(noteMat) {
  const root = new THREE.Group(), brass = metal(BRASS, 0.28), steel = metal(STEEL, 0.24), dark = new THREE.MeshStandardMaterial({ color: 0x14120f, roughness: 0.5 });
  const wood = material("rosewood_veneer1", 4.2, { color: 0xb9a78f, rough: 0.55, bump: 0.35 });
  root.add(mesh(box(4.6, 0.72, 3.7, 0.09, 4), wood, 0, 0.5, 0));
  root.add(mesh(box(4.66, 0.09, 3.76, 0.04, 3), brass, 0, 0.17, 0));
  for (const x of [-1.9, 1.9]) for (const z of [-1.5, 1.5]) root.add(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.16, 24), dark, x, 0.08, z));
  root.add(mesh(box(4.36, 0.07, 3.46, 0.03, 3), new THREE.MeshStandardMaterial({ color: 0x23201b, roughness: 0.42, metalness: 0.25 }), 0, TOP - 0.03, 0));
  root.add(mesh(box(4.44, 0.03, 3.54, 0.012), brass, 0, TOP - 0.055, 0));

  // ---- platter, record, label
  const turn = new THREE.Group(); turn.position.set(PLATTER.x, 0, PLATTER.z); root.add(turn);
  const prof = [[0, 0], [1.52, 0], [1.585, 0.03], [1.585, 0.15], [1.55, 0.18], [0, 0.18]].map(([x, y]) => new THREE.Vector2(x, y));
  const platter = mesh(new THREE.LatheGeometry(prof, 96), metal(0xc4bfb4, 0.33), 0, TOP + 0.03, 0); turn.add(platter);
  const dots = canvas(2048, 32, (g) => { g.fillStyle = "#8d887d"; g.fillRect(0, 0, 2048, 32); g.fillStyle = "#17140f"; for (let i = 0; i < 128; i++) g.fillRect(i * 16 + 2, 7, 8, 18); });
  turn.add(mesh(new THREE.CylinderGeometry(1.588, 1.588, 0.09, 96, 1, true), new THREE.MeshStandardMaterial({ map: dots, metalness: 0.75, roughness: 0.35 }), 0, TOP + 0.12, 0, { cast: false }));
  turn.add(mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.03, 96), new THREE.MeshStandardMaterial({ color: 0x1b1816, roughness: 0.97 }), 0, TOP + 0.222, 0));
  turn.add(mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.3, 20), steel, 0, TOP + 0.3, 0));

  const disc = new THREE.Group(); disc.position.y = DISC; turn.add(disc);
  const vinyl = new THREE.MeshPhysicalMaterial({ color: 0x0c0b0b, roughness: 0.32, metalness: 0.0, anisotropy: 0.92, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  disc.add(mesh(new THREE.CylinderGeometry(EDGE, EDGE, 0.028, 128), new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.4 }), 0, -0.018, 0));
  const face = (up) => {                              // grooves run round, so the light runs across them in two bright fans
    const g = new THREE.RingGeometry(LABEL - 0.02, EDGE - 0.012, 160, 6), p = g.attributes.position, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = (i % 161) / 160; u.setXY(i, a, (Math.hypot(x, y) - LABEL) / (EDGE - LABEL)); }
    const tan = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), l = Math.hypot(x, y); tan.set([-y / l, x / l, 0, 1], i * 4); }
    g.setAttribute("tangent", new THREE.BufferAttribute(tan, 4));
    const map = canvas(512, 1024), rough = canvas(512, 1024); rough.colorSpace = THREE.NoColorSpace; map.wrapS = rough.wrapS = THREE.RepeatWrapping;
    const m = vinyl.clone(); m.map = map; m.color.set(0xffffff); m.roughnessMap = rough; m.roughness = 1;
    const o = mesh(g, m, 0, up ? 0.0005 : -0.0365, 0, { cast: false }); o.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    const label = canvas(512, 512), l = mesh(new THREE.CircleGeometry(LABEL, 64), new THREE.MeshStandardMaterial({ map: label, roughness: 0.62 }), 0, up ? 0.003 : -0.039, 0, { cast: false });
    l.rotation.x = o.rotation.x; disc.add(o, l);
    return { map, rough, label };
  };
  const sides = [face(true), face(false)];
  // The bands are the tracks: wide for a long one, with the bare gap between two of them.
  function press(i, { album, tracks, letter, cuts, tint }) {
    const s = sides[i], y = (r) => (1 - (r - LABEL) / (EDGE - LABEL)) * 1024;
    s.map.redraw((g, w, h) => {
      g.fillStyle = "#0b0a0a"; g.fillRect(0, 0, w, h);
      for (let k = y(OUTER); k < y(INNER - 0.03); k++) { const v = 10 + Math.random() * 9 + 5 * noise(k * 0.11); g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.94})`; g.fillRect(0, k, w, 1); }
      for (const r of cuts) { g.fillStyle = "#040404"; g.fillRect(0, y(r) - 2, w, 4); }
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(190,180,165,${0.03 + Math.random() * 0.06})`; g.fillRect(Math.random() * w, y(OUTER) + Math.random() * 700, 20 + Math.random() * 60, 1); }      // hairlines and dust: they show it turning
    });
    s.rough.redraw((g, w, h) => {
      g.fillStyle = "rgb(0,60,0)"; g.fillRect(0, 0, w, h);
      for (let k = y(OUTER); k < y(INNER - 0.03); k++) { g.fillStyle = `rgb(0,${84 + Math.random() * 22 + 16 * noise(k * 0.07)},0)`; g.fillRect(0, k, w, 1); }
      for (const r of cuts) { g.fillStyle = "rgb(0,40,0)"; g.fillRect(0, y(r) - 2, w, 4); }
      for (let k = 0; k < 9; k++) { const x = Math.random() * w, grd = g.createLinearGradient(x, 0, x + 70, 0); grd.addColorStop(0, "rgba(0,150,0,0)"); grd.addColorStop(0.5, "rgba(0,150,0,.16)"); grd.addColorStop(1, "rgba(0,150,0,0)"); g.fillStyle = grd; g.fillRect(x, 0, 70, h); }
    });
    s.label.redraw((g, w) => {
      const c = w / 2; g.fillStyle = tint; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
      const gr = g.createRadialGradient(c, c, 20, c, c, c); gr.addColorStop(0, "rgba(255,240,210,.14)"); gr.addColorStop(1, "rgba(0,0,0,.28)"); g.fillStyle = gr; g.fillRect(0, 0, w, w);
      g.strokeStyle = "rgba(244,226,184,.75)"; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 16, 0, 7); g.stroke();
      g.fillStyle = "#f4e6c4"; g.textAlign = "center"; g.textBaseline = "middle";
      fit(g, album.title, c, 118, 330, 50, SERIF); fit(g, album.artist || "", c, 172, 350, 36, SERIF);
      g.font = `62px ${SERIF}`; g.fillText(letter, 82, c); g.font = `24px ${SERIF}`; g.fillText("33 1/3", w - 78, c);
      tracks.slice(0, 6).forEach((t, k) => fit(g, `${k + 1}. ${t.title}`, c, 322 + k * 27, 360 - Math.abs(k - 1) * 26, 25, SERIF));
      g.fillStyle = "#120f0c"; g.beginPath(); g.arc(c, c, 17, 0, 7); g.fill();
    });
  }

  // ---- the arm
  const post = new THREE.Group(); post.position.set(POST.x, 0, POST.z); root.add(post);
  post.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.09, 48), steel, 0, TOP + 0.04, 0), mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.3, 32), brass, 0, TOP + 0.2, 0));
  const yaw = new THREE.Group(), pitch = new THREE.Group(); yaw.position.y = ARM; post.add(yaw); yaw.add(pitch);
  yaw.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 32), steel, 0, 0.0, 0));
  const yoke = mesh(new THREE.TorusGeometry(0.19, 0.035, 12, 32), brass, 0, 0.03, 0); yaw.add(yoke);
  const curve = new THREE.CatmullRomCurve3([[-0.62, 0, 0], [0, 0, 0], [0.55, 0.01, 0], [1.05, 0.02, 0.1], [1.6, 0.015, 0.13], [LEN - 0.42, 0, 0.055], [LEN - 0.3, 0, 0.03]].map((p) => new THREE.Vector3(...p)));
  pitch.add(mesh(new THREE.TubeGeometry(curve, 60, 0.037, 14), steel));
  const weight = mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.3, 40), metal(0x8f8a80, 0.35), -0.5, 0, 0); weight.rotation.z = Math.PI / 2; pitch.add(weight);
  const ring = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 40), brass, -0.36, 0, 0); ring.rotation.z = Math.PI / 2; pitch.add(ring);
  const head = new THREE.Group(); head.position.set(LEN - 0.02, 0, 0); head.rotation.y = 0.36; pitch.add(head);
  head.add(mesh(box(0.42, 0.045, 0.2, 0.018), dark, -0.12, 0.0, 0), mesh(box(0.24, 0.1, 0.15, 0.015), new THREE.MeshStandardMaterial({ color: 0x7a1f18, roughness: 0.35 }), -0.05, -0.075, 0));
  const lift = mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0.09), new THREE.Vector3(0.05, 0, 0.2), new THREE.Vector3(0.1, 0.07, 0.3)), 12, 0.014, 8), steel, -0.05, 0.01, 0); head.add(lift);
  const tip = mesh(new THREE.ConeGeometry(0.017, 0.075, 10), metal(0xe8e2d2, 0.2), 0.02, -0.16, 0); tip.rotation.x = Math.PI; head.add(tip);
  const ra = AIM - REST, rx = POST.x + Math.cos(ra) * LEN * 0.6, rz = POST.z + Math.sin(ra) * LEN * 0.6;               // where it rests
  root.add(mesh(new THREE.CylinderGeometry(0.045, 0.06, ARM - TOP - 0.02, 16), brass, rx, (ARM + TOP) / 2 - 0.02, rz));
  const fork = mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 20, Math.PI), brass, rx, ARM + 0.035, rz); fork.rotation.set(0, Math.PI / 2 - ra, 0); fork.rotation.z = Math.PI; root.add(fork);

  // ---- knobs and the little lamp
  const knob = (x, z, r) => {
    const k = new THREE.Group(); k.position.set(x, TOP, z);
    const b = mesh(new THREE.CylinderGeometry(r, r * 1.06, 0.2, 40), brass, 0, 0.11, 0); k.add(b, mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.03, 40), dark, 0, 0.015, 0), mesh(box(0.03, 0.012, r * 0.8, 0.004), dark, 0, 0.213, -r * 0.5));
    const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.016, 0.15, 0.016), brass, 36), m4 = new THREE.Matrix4();
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; teeth.setMatrixAt(i, m4.makeRotationY(-a).setPosition(Math.cos(a) * r * 1.03, 0.1, Math.sin(a) * r * 1.03)); }
    k.add(teeth);
    root.add(k); return k;
  };
  const power = knob(-1.86, 1.4, 0.17), volume = knob(1.8, 1.4, 0.23);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x4a1206, emissive: 0xff5a12, emissiveIntensity: 0, roughness: 0.2 });
  root.add(mesh(new THREE.SphereGeometry(0.055, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), lampMat, -1.86, TOP + 0.01, -1.45), mesh(new THREE.TorusGeometry(0.06, 0.014, 8, 24).rotateX(Math.PI / 2), brass, -1.86, TOP + 0.015, -1.45));
  root.add(mesh(new THREE.PlaneGeometry(0.9, 0.2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvas(360, 80, (g) => { g.fillStyle = "#c99b4a"; g.font = `54px ${SERIF}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Vesper", 180, 40); }), transparent: true, metalness: 0.7, roughness: 0.4 }), 1.05, TOP + 0.009, 1.58, { cast: false }));

  // ---------------------------------------------------------------- how it moves
  const me = {
    root, disc, turn, press, volumeKnob: volume, powerKnob: power,
    on: false, speed: 0, spin: 0,                      // speed: 1 is thirty-three and a third
    swing: REST, wantSwing: REST, up: 1, wantUp: 1,    // up: 1 lifted, 0 on the record
    held: false, volume: 0.8,
    get radius() { return radiusAt(me.swing); },
    get down() { return me.up < 0.02; },
    busy: false,
    update(time, dt) {
      me.speed = me.on ? Math.min(1, me.speed + dt / 1.5) : Math.max(0, me.speed - dt / 2.6);
      me.spin -= me.speed * dt * (33.333 / 60) * Math.PI * 2; turn.rotation.y = me.spin;
      me.swing = damp(me.swing, me.wantSwing, me.held ? 26 : me.down ? 40 : 4.2, dt);
      me.up = me.wantUp > me.up ? Math.min(me.wantUp, me.up + dt / 0.35) : Math.max(me.wantUp, me.up - dt / 0.95);
      yaw.rotation.y = -(AIM - me.swing);
      const lifted = me.up * me.up * (3 - 2 * me.up), ride = me.down && me.speed > 0.05 ? 0.0016 * Math.sin(me.spin * 1.0) : 0;     // a record is never quite flat
      pitch.rotation.z = 0.002 + lifted * 0.075 + ride;
      power.rotation.y = damp(power.rotation.y, me.on ? -1.1 : 0, 10, dt); volume.rotation.y = 2.3 - me.volume * 4.6;
      lampMat.emissiveIntensity = damp(lampMat.emissiveIntensity, me.on ? 2.6 : 0, 6, dt);
    },
    // From a point on the desk (in the player's own space) to how far the arm has to swing to be there.
    swingTo(p) { const a = Math.atan2(p.z - POST.z, p.x - POST.x); let s = AIM - a; if (s > Math.PI) s -= 2 * Math.PI; if (s < -Math.PI) s += 2 * Math.PI; return THREE.MathUtils.clamp(s, swingAt(0.56), REST + 0.05); },
    tip(v = new THREE.Vector3()) { return tip.getWorldPosition(v); },
    headAt(v = new THREE.Vector3()) { return head.getWorldPosition(v); },
    armY: ARM, discY: DISC,
  };
  yaw.rotation.y = -(AIM - REST);
  return me;
}
