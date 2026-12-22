// What the record player sounds like: the music through a warm old amplifier, the crackle of the groove, the needle touching down.
// The pitch follows the platter, so it winds up and runs down like the real thing.
export function makeSound() {
  const audio = new Audio(); audio.preload = "auto"; audio.preservesPitch = false;
  let ctx = null, music, master, crackle, thud, level = 0.8, groove = 0, rate = 1, want = false, key = null, seek = 0;
  const on = { ended() {}, trouble() {}, waiting() {} };
  function wake() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    ctx = new AudioContext({ latencyHint: "playback" });
    const node = (type, f, gain, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = gain; b.Q.value = q; return b; };
    master = ctx.createGain(); master.gain.value = level * level; master.connect(ctx.destination);
    music = ctx.createGain(); music.gain.value = 0;
    const tube = ctx.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * 1.15) / Math.tanh(1.15); } tube.curve = c; tube.oversample = "2x";
    ctx.createMediaElementSource(audio).connect(node("highpass", 32, 0)).connect(node("lowshelf", 140, 2)).connect(node("highshelf", 7200, -3)).connect(node("lowpass", 15500, 0)).connect(tube).connect(music).connect(master);
    // eight seconds of dust: a soft hiss, a rumble, small ticks and now and then a pop
    const n = ctx.sampleRate * 8, buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let r = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; r = r * 0.996 + w * 0.004; d[i] = w * 0.0035 + r * 0.05; } }
    for (let k = 0; k < 210; k++) {
      const at = Math.floor(Math.random() * (n - 400)), big = Math.random() < 0.05, a = big ? 0.22 : 0.02 + Math.random() ** 3 * 0.1, len = big ? 90 : 8 + Math.random() * 22, pan = Math.random();
      for (let i = 0; i < len * 4; i++) { const v = a * Math.exp(-i / len) * (Math.random() * 2 - 1); buf.getChannelData(0)[at + i] += v * (0.4 + pan * 0.6); buf.getChannelData(1)[at + i] += v * (1 - pan * 0.6); }
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; crackle = ctx.createGain(); crackle.gain.value = 0; src.connect(crackle).connect(master); src.start();
    thud = (v = 1) => {
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(88, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.14); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.34 * v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.connect(g).connect(master); o.start(t); o.stop(t + 0.3);
      const b = ctx.createBufferSource(), h = ctx.createGain(); b.buffer = buf; h.gain.setValueAtTime(5 * v, t); h.gain.exponentialRampToValueAtTime(0.001, t + 0.13); b.connect(h).connect(master); b.start(t, Math.random() * 6, 0.14);
    };
  }
  const near = (p, v, s = 0.05) => p.setTargetAtTime(v, ctx.currentTime, s);
  const run = () => { if (want && rate > 0.1) { if (audio.paused) audio.play().catch(() => {}); } else if (!audio.paused) audio.pause(); };
  audio.addEventListener("loadedmetadata", () => { if (seek) { audio.currentTime = Math.min(seek, Math.max(0, audio.duration - 0.3)); seek = 0; } });
  audio.addEventListener("ended", () => on.ended(key));
  audio.addEventListener("error", () => { if (audio.src && want) on.trouble(key); });
  return {
    on, audio, wake,
    get waiting() { return want && (audio.readyState < 3 || audio.seeking); },
    get time() { return seek || audio.currentTime; },
    get key() { return key; },
    play(k, url, at = 0) {
      wake(); want = true;
      if (k !== key) { key = k; seek = at; audio.src = url; }
      else if (audio.readyState >= 1) { audio.currentTime = at; seek = 0; } else seek = at;
      near(music.gain, 1, 0.03); run();
    },
    lift() { want = false; if (!ctx) return; near(music.gain, 0, 0.015); setTimeout(run, 90); },
    clear() { want = false; key = null; seek = 0; audio.removeAttribute("src"); audio.load(); },
    thud(v) { wake(); thud(v); },
    groove(v) { if (v === groove || !ctx) return; groove = v; near(crackle.gain, v, 0.04); },
    rate(v) { v = Math.round(v * 200) / 200; if (v === rate) return; rate = v; if (v > 0.1) audio.playbackRate = v; run(); },
    volume(v) { level = v; if (ctx) near(master.gain, v * v, 0.03); },
    get context() { return ctx; },
  };
}
