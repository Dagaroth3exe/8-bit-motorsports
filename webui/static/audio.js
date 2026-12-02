// Synthesized F1 engine sounds (Web Audio). Not recordings: each engine's firing
// frequency (rpm / 60 x cylinders / 2) drives detuned saw/square oscillators,
// shaped by distortion and a filter that opens with revs. Turbos add a whistle,
// hybrids a high electric whine.

const EngineAudio = {
  ctx: null,
  master: null,
  current: null,
  volume: 0.35,

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
  },

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; },

  stop() {
    if (!this.current) return;
    const cur = this.current;
    this.current = null;
    clearInterval(cur.timer);
    if (cur.audio) {                                   // real recording
      const a = cur.audio, g = cur.out, t = this.ctx.currentTime;
      g.gain.setTargetAtTime(0, t, 0.06);
      setTimeout(() => { a.pause(); a.src = ""; }, 250);
      return;
    }
    const { nodes, out } = cur, t = this.ctx.currentTime;   // synth
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, 0.08);
    setTimeout(() => nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 400);
  },

  // Play a real recording. onLevel(0..1) follows its loudness (for rev lights/pistons).
  playClip(url, onLevel, onEnd) {
    this.init();
    if (this.ctx.state === "suspended") this.ctx.resume();
    this.stop();
    const audio = new Audio(url);
    audio.preload = "auto";
    const src = this.ctx.createMediaElementSource(audio);
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 1024;
    const out = this.ctx.createGain(); out.gain.value = 1;
    src.connect(analyser); analyser.connect(out).connect(this.master);
    const buf = new Float32Array(analyser.fftSize);
    let smooth = 0, peak = 0.05;
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      peak = Math.max(peak * 0.995, rms);            // adapt to each recording's level
      smooth += (rms / peak - smooth) * 0.35;
      onLevel && onLevel(Math.max(0, Math.min(1, smooth)), audio.currentTime, audio.duration || 0);
    }, 50);
    const cur = { audio, out, timer };
    audio.addEventListener("ended", () => { if (this.current === cur) this.stop(); onEnd && onEnd(); });
    audio.addEventListener("error", () => { if (this.current === cur) this.stop(); onEnd && onEnd(true); });
    this.current = cur;
    audio.play().catch(() => { if (this.current === cur) this.stop(); onEnd && onEnd(true); });
    return cur;
  },

  // Build the voice for one engine. Returns {setRpm(rpm, when, glide), out, pan, nodes}.
  voice(engine) {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0;
    const pan = ctx.createStereoPanner();
    out.connect(pan).connect(this.master);

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    const drive = engine.cyl >= 10 ? 2.2 : engine.cyl === 8 ? 3.2 : 4.5;   // V6/V8 grittier
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(drive * x); }
    shaper.curve = curve;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 4;
    const body = ctx.createGain(); body.gain.value = 0.5;
    shaper.connect(lp).connect(body).connect(out);

    const oscs = [];
    const mk = (type, mult, gain, detune = 0) => {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = detune;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g).connect(shaper); o.start();
      oscs.push({ o, mult });
      return o;
    };
    mk("sawtooth", 1, 0.45, -6);
    mk("sawtooth", 1, 0.45, +7);
    mk("square", 0.5, engine.cyl <= 8 ? 0.35 : 0.15);        // crank order: lumpier for fewer cylinders
    mk("sawtooth", 2, 0.12);

    // intake/exhaust noise
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = nb; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
    const ng = ctx.createGain(); ng.gain.value = engine.turbo ? 0.25 : 0.12;
    noise.connect(bp).connect(ng).connect(out); noise.start();

    const extras = [];
    if (engine.turbo) {                                     // turbo whistle
      const t = ctx.createOscillator(); t.type = "sine";
      const tg = ctx.createGain(); tg.gain.value = 0.05;
      t.connect(tg).connect(out); t.start(); extras.push({ o: t, mult: 0.42 });
    }
    if (engine.layout.includes("hybrid")) {                 // MGU-K whine
      const h = ctx.createOscillator(); h.type = "triangle";
      const hg = ctx.createGain(); hg.gain.value = 0.035;
      h.connect(hg).connect(out); h.start(); extras.push({ o: h, mult: 0.9 });
    }

    const setRpm = (rpm, when = ctx.currentTime, glide = 0.05) => {
      const f = rpm / 60 * engine.cyl / 2;
      for (const { o, mult } of oscs) o.frequency.setTargetAtTime(f * mult, when, glide);
      for (const { o, mult } of extras) o.frequency.setTargetAtTime(Math.min(8000, rpm * mult), when, glide);
      lp.frequency.setTargetAtTime(600 + rpm * 0.45, when, glide);
      bp.frequency.setTargetAtTime(400 + rpm * 0.25, when, glide);
    };
    setRpm(engine.idle);
    const nodes = [...oscs.map(x => x.o), ...extras.map(x => x.o), noise];
    return { setRpm, out, pan, nodes };
  },

  // program: idle | rev | lap | flyby. onRpm(rpm) is called ~20x/s for the tachometer.
  play(engine, program, onRpm, onEnd) {
    this.init();
    if (this.ctx.state === "suspended") this.ctx.resume();
    this.stop();
    const v = this.voice(engine), ctx = this.ctx, t0 = ctx.currentTime;
    const { idle, redline } = engine;
    const pts = [];                                      // [time offset, rpm, glide]
    let level = 0.9, dur;

    if (program === "idle") {
      for (let i = 0; i < 16; i++) pts.push([i * 0.25, idle + (i % 2 ? 250 : -150), 0.1]);
      dur = 4;
    } else if (program === "rev") {
      let t = 0.3;
      for (let k = 0; k < 3; k++) {
        pts.push([t, redline * (0.75 + 0.1 * k), 0.12]); t += 0.55;
        pts.push([t, idle, 0.25]); t += 0.9;
      }
      dur = t + 0.6;
    } else if (program === "lap") {                       // launch, 7 upshifts, braking, downshifts
      let t = 0.2, rpm = redline * 0.6;
      pts.push([0, rpm, 0.05]);
      for (let g = 1; g <= 7; g++) {
        t += 0.45 + g * 0.18; pts.push([t, redline, 0.35 + g * 0.05]);
        t += 0.02; pts.push([t, redline * 0.74, 0.01]);   // upshift: instant drop
      }
      t += 0.4;
      for (let g = 0; g < 5; g++) {                        // downshift blips
        pts.push([t, redline * 0.92, 0.02]); t += 0.12;
        pts.push([t, redline * 0.6, 0.06]); t += 0.22;
      }
      pts.push([t, idle * 1.4, 0.3]);
      dur = t + 1.2;
    } else {                                               // flyby: doppler + pan
      const flyRpm = redline * 0.95;
      pts.push([0, flyRpm * 1.12, 0.05]); pts.push([1.5, flyRpm * 1.06, 0.6]);
      pts.push([1.75, flyRpm * 0.86, 0.12]); pts.push([3.2, flyRpm * 0.8, 0.5]);
      v.pan.pan.setValueAtTime(-1, t0); v.pan.pan.linearRampToValueAtTime(1, t0 + 3.2);
      v.out.gain.setValueAtTime(0.02, t0);
      v.out.gain.exponentialRampToValueAtTime(1, t0 + 1.6);
      v.out.gain.exponentialRampToValueAtTime(0.02, t0 + 3.3);
      level = null; dur = 3.4;
    }

    if (level !== null) {
      v.out.gain.setValueAtTime(0, t0);
      v.out.gain.linearRampToValueAtTime(level, t0 + 0.08);
      v.out.gain.setValueAtTime(level, t0 + dur - 0.3);
      v.out.gain.linearRampToValueAtTime(0, t0 + dur);
    }
    for (const [dt, rpm, glide] of pts) v.setRpm(rpm, t0 + dt, glide);

    // approximate rpm for the UI by replaying the same schedule
    const start = performance.now();
    const rpmAt = (s) => {
      let cur = engine.idle;
      for (const [dt, rpm] of pts) if (dt <= s) cur = rpm;
      return cur;
    };
    let shown = engine.idle;
    const timer = setInterval(() => {
      const s = (performance.now() - start) / 1000;
      shown += (rpmAt(s) - shown) * 0.35;
      onRpm && onRpm(shown);
      if (s > dur) { clearInterval(timer); if (this.current && this.current.timer === timer) this.stop(); onEnd && onEnd(); }
    }, 50);
    this.current = { nodes: v.nodes, out: v.out, timer };
  },

  // Short 8-bit bleeps for UI / start lights.
  beep(freq = 880, dur = 0.08, type = "square", vol = 0.15) {
    this.init();
    if (this.ctx.state === "suspended") this.ctx.resume();
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  },
};
