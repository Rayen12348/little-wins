// The candle: the only real light in the room. The flame is a small simulation: it flickers like fire does (slow swaying,
// quick shivers, now and then a gust), leans away from a draught, dies to an ember when blown out and leaves a thread of smoke.
import { THREE, noise, damp } from "./kit.js";

const WARM = new THREE.Color(1, 0.57, 0.23);          // about 1900 K, a little of it already forgiven by the eye
export function makeCandle(at, { shadow = 1024 } = {}) {
  const root = new THREE.Group(); root.position.copy(at);
  const light = new THREE.PointLight(WARM, 0, 0, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(shadow, shadow); light.shadow.camera.near = 0.35; light.shadow.camera.far = 26;
  light.shadow.bias = -0.0015; light.shadow.normalBias = 0.03; light.shadow.radius = 5;
  light.shadow.autoUpdate = false;
  const bounce = new THREE.PointLight(new THREE.Color(1, 0.55, 0.25), 0, 0, 1.2);     // what the walls and the desk give back
  bounce.position.set(0, 2.5, 3);
  root.add(light, bounce);

  const uni = { time: { value: 0 }, lean: { value: 0 }, life: { value: 1 }, height: { value: 1 } };
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.7), new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 p; void main() { p = vec2(uv.x * 2. - 1., uv.y); p.x *= 1.1 / 2.; p.y *= 1.7;
      vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); vec3 side = normalize(cross(up, vec3(0., 0., 1.)));
      gl_Position = projectionMatrix * vec4(c.xyz + side * position.x + up * (position.y + .62), 1.); }`,
    fragmentShader: `varying vec2 p; uniform float time, lean, life, height;
      float h(vec2 v) { return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float H = .92 * height * mix(.12, 1., life), y = (p.y - .22) / H;
        float up = clamp(y, 0., 1.4);
        float x = p.x - lean * up * up * .5 - (n(vec2(time * 1.7, up * 2.2 - time * 2.6)) - .5) * .085 * up * up - (n(vec2(up * 5. - time * 7., 3.)) - .5) * .03 * up;
        float w = .128 * pow(max(0., sin(3.14159 * pow(clamp(y * .93 + .07, 0., 1.), .58))), .9) * (1. - .28 * up);     // a teardrop
        float d = w > .001 && y > -.07 ? abs(x) / w : 9.;
        float body = smoothstep(1.12, .35, d);
        float core = smoothstep(.95, .0, d) * smoothstep(.02, .3, y) * smoothstep(1.02, .55, y);
        float dark = exp(-pow(x / .035, 2.) - pow((y - .1) / .13, 2.));                    // round the wick it is almost clear
        vec3 c = mix(vec3(1., .33, .05), vec3(1., .66, .24), smoothstep(.9, .2, d)) * body * 1.1 + vec3(1., .86, .56) * core * 1.35;
        c *= 1. - .62 * dark;
        c += vec3(.08, .2, .95) * smoothstep(1.35, .5, d) * smoothstep(.27, -.02, y) * .55;       // blue where it has air
        gl_FragColor = vec4(c * life, 1.);
        #include <colorspace_fragment>
      }` }));
  flame.renderOrder = 5; flame.frustumCulled = false;
  root.add(flame);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [s, a] of [[0, 0.5], [0.08, 0.27], [0.2, 0.12], [0.42, 0.04], [0.7, 0.012], [1, 0]]) r.addColorStop(s, `rgba(255,150,62,${a})`);
    g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  halo.scale.setScalar(7); halo.position.y = 0.55; halo.renderOrder = 4;
  root.add(halo);

  // smoke: a few soft puffs, only after it goes out
  const puffs = Array.from({ length: 14 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo.material.map, color: 0x8fa0b8, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; root.add(s); return { s, t: 9 };
  });
  let lit = true, life = 0, gust = 0, gustAt = 6, lean = 0, draught = 0, out = 0, puffed = 0, shadowDue = 0;
  const me = {
    root, light, level: 0, wax: { value: at.clone() }, waxGlow: { value: 1 },
    get lit() { return lit; },
    toggle(on = !lit) { if (on === lit) return; lit = on; if (!on) { out = 0; puffed = 0; } },
    draught(v) { draught = THREE.MathUtils.clamp(draught + v, -1.4, 1.4); },
    update(time, dt, still) {
      life = damp(life, lit ? 1 : 0, lit ? 3.5 : 14, dt);
      if (time > gustAt) { gust = 0.5 + Math.random() * 0.5; gustAt = time + 7 + Math.random() * 16; if (still) gust = 0; draught += (Math.random() - 0.5) * gust; }
      gust = damp(gust, 0, 1.8, dt); draught = damp(draught, 0, 2.2, dt);
      const stir = Math.min(1, Math.abs(draught) + gust), shiver = still ? 0 : 1;
      lean = damp(lean, draught * 0.9 + shiver * (noise(time * 0.7) * 0.16 + noise(time * 2.9 + 40) * 0.07), 9, dt);
      const f = 1 + shiver * (0.075 * noise(time * 1.1 + 9) + 0.05 * noise(time * 5.3) + 0.035 * noise(time * 11.7 + 3) + stir * 0.22 * noise(time * 14)) - 0.3 * stir;
      me.level = Math.max(0, f * life);
      light.intensity = 128 * me.level; bounce.intensity = 1.5 * me.level;
      light.position.set(lean * 0.24, 0.62 + 0.1 * (f - 1) + 0.05 * noise(time * 3.1) * shiver, 0.02 * noise(time * 2.3 + 5) * shiver);
      uni.time.value = time; uni.lean.value = lean; uni.life.value = life < 0.01 ? 0 : life; uni.height.value = 0.88 + 0.35 * (f - 0.9);
      flame.visible = life > 0.01;
      halo.material.opacity = me.level * 0.8; me.waxGlow.value = me.level;
      if (!lit && (out += dt) < 3.2 && out > puffed * 0.2) { const p = puffs[puffed++ % puffs.length]; p.t = 0; p.x = Math.random() * 9; p.s.visible = true; }
      for (const p of puffs) if (p.s.visible) {
        p.t += dt; const k = p.t / 3.4;
        p.s.position.set(Math.sin(p.t * 2 + p.x) * 0.1 * k * 2 + noise(p.t + p.x) * 0.25 * k, 0.25 + p.t * 1.15, 0);
        p.s.scale.setScalar(0.25 + k * 1.3); p.s.material.opacity = Math.max(0, 0.34 * Math.min(1, k * 6) * (1 - k));
        if (k >= 1) p.s.visible = false;
      }
      if ((shadowDue -= dt) <= 0) { light.shadow.needsUpdate = true; shadowDue = 0.03; }
    },
    moved() { light.shadow.needsUpdate = true; },
  };
  return me;
}
// Wax lets light in: near the flame the candle itself glows.
export function waxy(mat, candle) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.flameAt = candle.wax; s.uniforms.flameGlow = candle.waxGlow;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoom;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoom = (modelMatrix * vec4(position, 1.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoom; uniform vec3 flameAt; uniform float flameGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat deep = distance(vRoom, flameAt); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .42, .12) * flameGlow * (1.5 * exp(-deep * 2.6) + .16 * exp(-deep * .8));");
  };
  return mat;
}
