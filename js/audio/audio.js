// DRIFTLINE audio: everything synthesized with Web Audio. See CONTRACT.md "Audio".
// Signal path: engine + tires + wind + boost -> loops bus, one-shots -> sfx bus,
// both -> volume -> limiter -> soft ceiling -> speakers.
import { createEngineVoice } from './engine.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

const LOOP_TIMEOUT = 0.35; // s without update() until engine, tires and wind fade out by themselves
const MIN_GAP = { wall: 0.07, land: 0.08, shift: 0.05, click: 0.03 };
const ROAD = { asphalt: 'dry', curb: 'dry', wet: 'wet', gravel: 'gravel', grass: 'grass' };

/**
 * @param {{ context?: BaseAudioContext }} [opts] `context` is for offline rendering in tests
 */
export function createAudio(opts = {}) {
  let ac = null;
  let g = null;          // shared graph, built on unlock()
  let volume = 0.8;
  let paused = false;
  let pauseTimer = 0;
  let wantedSpec = null; // engine requested before unlock()
  let engine = null;
  let boostOn = false;
  let wander = 0;        // slow random drift of the screech pitch, -1..1
  const lastPlayed = {};
  const running = () => ac !== null && !paused && (ac === opts.context || ac.state === 'running');

  // --- graph -----------------------------------------------------------------------------
  const gain = (v, to) => {
    const n = ac.createGain();
    n.gain.value = v;
    if (to) n.connect(to);
    return n;
  };
  const filter = (type, freq, q, to) => {
    const n = ac.createBiquadFilter();
    n.type = type;
    n.frequency.value = freq;
    n.Q.value = q;
    if (to) n.connect(to);
    return n;
  };

  function build() {
    if (opts.context) ac = opts.context;
    else {
      const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AC) return false;
      ac = new AC({ latencyHint: 'interactive' });
    }

    const ceiling = ac.createWaveShaper(); // linear up to 0.7, then bends softly towards 0.98
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, a = Math.abs(x);
      curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
    }
    ceiling.curve = curve;
    ceiling.connect(ac.destination);
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    limiter.connect(gain(0.65, ceiling)); // takes back the limiter's built-in make-up gain
    const master = gain(volume, filter('highpass', 28, 0.7, limiter));

    const noise = ac.createBuffer(1, Math.round(ac.sampleRate * 3), ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const loops = gain(0, master);
    g = { master, noise, loops, sfx: gain(1.5, master), layers: [] };

    /**
     * Looped noise through a chain of filters with its own level. A narrow filter lets little of
     * the noise through, so that is evened out here: equal levels are about equally strong.
     */
    const layer = (filters, offset) => {
      const level = gain(0, loops);
      const width = Math.min(...filters.map((f) => (f.type === 'lowpass' ? f.frequency.value * 1.2
        : f.type === 'bandpass' ? f.frequency.value / f.Q.value * 1.57 : Infinity)));
      let to = gain(Math.sqrt(ac.sampleRate / 2 / width), level);
      for (const f of [...filters].reverse()) { f.connect(to); to = f; }
      const src = ac.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.connect(to);
      src.start(0, offset);
      g.layers.push(level);
      return { level: level.gain, filters };
    };

    // Dry tires: a wide rubber scrub plus a narrow squeal made of two noise bands and a weak,
    // trembling tone. Mostly noise, because a pure tone gets painful in a long drift.
    g.scrub = layer([filter('bandpass', 420, 0.7)], 0.1);
    g.squeal = layer([filter('bandpass', 900, 9)], 0.5);
    g.squealHigh = layer([filter('bandpass', 1950, 8)], 0.9);
    g.toneLevel = gain(0, loops);
    g.layers.push(g.toneLevel);
    const toneCut = filter('lowpass', 2400, 0.5, g.toneLevel);
    g.tones = [1, 1.035].map((ratio) => {
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 900 * ratio;
      o.connect(toneCut);
      const shake = ac.createBufferSource(); // filtered noise on the pitch: rubber grabbing and letting go
      shake.buffer = noise;
      shake.loop = true;
      shake.connect(filter('lowpass', 38, 0.7, gain(900, o.detune)));
      shake.start(0, ratio);
      o.start();
      return { param: o.frequency, ratio };
    });
    g.hiss = layer([filter('highpass', 1500, 0.5), filter('bandpass', 4300, 0.5)], 1.3);
    g.gravel = layer([filter('lowpass', 260, 0.9)], 1.7);
    g.stones = layer([filter('bandpass', 1500, 1.1)], 2.0);
    g.grass = layer([filter('lowpass', 150, 0.8)], 2.2);
    g.wind = layer([filter('bandpass', 420, 0.55)], 2.4);
    g.road = layer([filter('lowpass', 190, 0.6)], 2.6);
    g.boost = layer([filter('bandpass', 700, 1.1)], 2.8);
    g.boostLow = layer([filter('lowpass', 120, 1.6)], 0.3);
    return true;
  }

  const set = (param, value, tau = 0.05) => param.setTargetAtTime(value, ac.currentTime, tau);

  /** Silence everything that loops; the next update() brings it back. */
  function muteLoops() {
    const t = ac.currentTime;
    g.loops.gain.cancelScheduledValues(t);
    g.loops.gain.setTargetAtTime(0, t, 0.015);
    for (const level of g.layers) set(level.gain, 0, 0.02);
    boostOn = false;
  }

  function ensureEngine() {
    if (wantedSpec && !engine && running()) engine = createEngineVoice(ac, g.loops, g.noise, wantedSpec);
  }

  // --- one-shots ---------------------------------------------------------------------------
  function envelope(level, attack, duration, t) {
    const n = gain(0, g.sfx);
    n.gain.setValueAtTime(0, t);
    n.gain.linearRampToValueAtTime(level, t + attack);
    n.gain.setTargetAtTime(0, t + attack, Math.max(0.004, (duration - attack) / 5));
    return n;
  }
  function play(src, n, t, duration, offset) {
    if (offset === undefined) src.start(t); else src.start(t, offset);
    src.stop(t + duration + 0.08);
    src.onended = () => n.disconnect();
  }
  function tone(freq, duration, { type = 'sine', level = 0.2, when = 0, attack = 0.004, to = freq } = {}) {
    const t = ac.currentTime + when;
    const n = envelope(level, attack, duration, t);
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    o.connect(n);
    play(o, n, t, duration);
  }
  function burst(duration, { type = 'lowpass', freq = 800, q = 0.7, level = 0.3, when = 0, attack = 0.002, to = freq } = {}) {
    const t = ac.currentTime + when;
    const n = envelope(level, attack, duration, t);
    const f = filter(type, freq, q, n);
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + duration);
    const s = ac.createBufferSource();
    s.buffer = g.noise;
    s.loop = true;
    s.connect(f);
    play(s, n, t, duration, Math.random() * 2);
  }

  const SFX = {
    wall(i) {
      burst(0.16 + 0.2 * i, { freq: 500 + 1500 * i, to: 130, level: 0.25 + 0.5 * i });
      tone(105, 0.14 + 0.12 * i, { level: 0.2 + 0.45 * i, to: 42 });
      for (const [k, f] of [317, 523, 871, 1290].entries()) { // sheet metal
        tone(f * (0.97 + Math.random() * 0.06), 0.34 - k * 0.05, { type: 'triangle', level: 0.07 * i, when: 0.006 * k });
      }
    },
    shift(i) {
      burst(0.035, { type: 'bandpass', freq: 1500, q: 1.2, level: 0.16 * i });
      tone(150, 0.06, { level: 0.14 * i, to: 80, when: 0.02 });
      burst(0.03, { type: 'bandpass', freq: 800, q: 1.2, level: 0.14 * i, when: 0.045 });
    },
    land(i) {
      tone(82, 0.2, { level: 0.2 + 0.4 * i, to: 36 });
      burst(0.14 + 0.1 * i, { freq: 420, to: 110, level: 0.12 + 0.35 * i });
    },
    bank(i) { // boost stored: pressure filling up, then a clear confirming fifth
      burst(0.34, { type: 'bandpass', freq: 500, to: 3200, q: 1.4, attack: 0.2, level: 0.14 * i });
      tone(392, 0.2, { type: 'triangle', level: 0.16 * i, when: 0.1 });
      tone(587.3, 0.42, { type: 'triangle', level: 0.2 * i, when: 0.19 });
      tone(1174.7, 0.36, { level: 0.06 * i, when: 0.19 });
    },
    lost(i) { // pressure escaping
      burst(0.42, { type: 'bandpass', freq: 2400, to: 260, q: 1.1, level: 0.22 * i });
      tone(233, 0.34, { type: 'triangle', level: 0.17 * i, to: 110 });
    },
    lap(i) {
      for (const [k, f] of [523.3, 784, 1046.5].entries()) {
        tone(f, k === 2 ? 0.7 : 0.2, { type: 'triangle', level: 0.2 * i, when: k * 0.1 });
        tone(f * 2, k === 2 ? 0.5 : 0.15, { level: 0.05 * i, when: k * 0.1 });
      }
    },
    checkpoint(i) {
      tone(880, 0.12, { type: 'triangle', level: 0.15 * i });
      tone(1318.5, 0.26, { type: 'triangle', level: 0.15 * i, when: 0.07 });
    },
    click(i) {
      tone(1250, 0.045, { type: 'triangle', level: 0.14 * i, attack: 0.0015, to: 820 });
    }
  };

  // --- tires ---------------------------------------------------------------------------------
  const mix = { dry: 0, wet: 0, gravel: 0, grass: 0, wetRoll: 0, gravelRoll: 0, grassRoll: 0 };

  function updateTires(car, speed01) {
    for (const k of Object.keys(mix)) mix[k] = 0;
    const share = (car.spec?.mass || 1300) * 9.81 / 4;
    let loadSum = 0;
    for (const w of car.wheels ?? []) {
      if (!w.grounded) continue;
      const load = clamp(Number.isFinite(w.load) ? w.load / share : 1, 0, 2);
      const slide = clamp01((clamp01(w.slip) - 0.12) / 0.88);
      const kind = ROAD[w.surface] ?? 'dry';
      const loud = slide * Math.sqrt(load) / 4;
      mix[kind] += loud;
      if (kind !== 'dry') mix[`${kind}Roll`] += 0.25;
      if (kind === 'dry') loadSum += load * loud;
    }
    // Two sliding rear wheels already are a full drift.
    const loud = (v) => Math.min(1, v * 2);
    const dry = loud(mix.dry);
    wander = clamp(wander * 0.96 + (Math.random() - 0.5) * 0.22, -1, 1);
    // More slip pushes the pitch up, more load pulls it down.
    const meanLoad = mix.dry > 0.001 ? loadSum / mix.dry : 1;
    const pitch = 760 + 300 * dry + 130 * speed01 - 110 * (meanLoad - 1) + 45 * wander;
    const squeal = dry ** 1.5 * (0.55 + 0.45 * Math.min(1, speed01 * 4));
    set(g.scrub.level, dry * 0.2);
    set(g.squeal.level, squeal * 0.4);
    set(g.squealHigh.level, squeal * 0.14);
    set(g.toneLevel.gain, squeal * 0.1);
    set(g.squeal.filters[0].frequency, pitch, 0.06);
    set(g.squealHigh.filters[0].frequency, pitch * 2.13, 0.06);
    for (const { param, ratio } of g.tones) set(param, pitch * ratio, 0.06);

    set(g.hiss.level, loud(mix.wet) * 0.24 + mix.wetRoll * speed01 * 0.09);
    set(g.hiss.filters[1].frequency, 3300 + 1700 * loud(mix.wet), 0.08);
    set(g.gravel.level, mix.gravelRoll * Math.min(1, speed01 * 3) * 0.34 + loud(mix.gravel) * 0.3);
    set(g.stones.level, (mix.gravelRoll * Math.min(1, speed01 * 3) * 0.05 + loud(mix.gravel) * 0.1) * (0.75 + 0.25 * wander));
    set(g.grass.level, mix.grassRoll * Math.min(1, speed01 * 3) * 0.36 + loud(mix.grass) * 0.2);
  }

  // --- public API ------------------------------------------------------------------------------
  const audio = {
    /** Create or wake up the audio context. Call from a user gesture. */
    unlock() {
      if (!ac && !build()) return;
      audio.resume();
    },

    /** Engine on; replaces a running one. Remembered if called before unlock(). */
    startEngine(spec) {
      audio.stopEngine();
      wantedSpec = spec;
      ensureEngine();
    },

    /** Engine off, together with tires, wind and boost. */
    stopEngine() {
      wantedSpec = null;
      engine?.stop();
      engine = null;
      if (ac) muteLoops();
    },

    /**
     * Follow the car. Call once per frame while driving. Without calls the loops fade out, so a
     * stalled game never leaves a tone standing.
     */
    update(car, dt) {
      if (!wantedSpec || !running()) return;
      ensureEngine();
      const t = ac.currentTime;
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      g.loops.gain.cancelScheduledValues(t);
      g.loops.gain.setTargetAtTime(1, t, 0.03);
      g.loops.gain.setTargetAtTime(0, t + LOOP_TIMEOUT, 0.06);

      engine.update(car, step);
      const speed01 = clamp01((Number.isFinite(car.speed) ? car.speed : 0) / 70);
      updateTires(car, speed01);
      set(g.wind.level, speed01 * speed01 * 0.22, 0.1);
      set(g.wind.filters[0].frequency, 320 + 900 * speed01, 0.1);
      set(g.road.level, (car.groundedCount ?? 4) > 0 ? Math.sqrt(speed01) * 0.1 : 0, 0.06);

      const boost = clamp01(car.boosting);
      set(g.boost.level, boost * 0.17, boost > 0 ? 0.05 : 0.09);
      set(g.boost.filters[0].frequency, 650 + 1500 * boost + 500 * speed01, 0.18);
      set(g.boostLow.level, boost * 0.3, 0.07);
      if (boost > 0.1 && !boostOn) burst(0.5, { type: 'bandpass', freq: 350, to: 2600, q: 0.9, attack: 0.05, level: 0.34 });
      boostOn = boost > 0.1;
    },

    /** One-shot effect. */
    sfx(name, intensity = 1) {
      if (!running() || !Object.hasOwn(SFX, name)) return;
      const t = ac.currentTime;
      if (t - (lastPlayed[name] ?? -1) < (MIN_GAP[name] ?? 0.02)) return;
      lastPlayed[name] = t;
      SFX[name](clamp01(intensity));
    },

    /** Master volume 0..1. */
    setVolume(v) {
      volume = clamp01(v);
      if (g) set(g.master.gain, volume, 0.03);
    },

    /** Fade out and stop the audio clock, for pause and hidden tabs. */
    suspend() {
      if (paused) return;
      paused = true;
      if (!ac) return;
      muteLoops();
      set(g.master.gain, 0, 0.015);
      pauseTimer = setTimeout(() => ac.suspend().catch(() => {}), 90);
    },

    /** Undo suspend(). Loops stay silent until the next update(). */
    resume() {
      paused = false;
      clearTimeout(pauseTimer);
      if (!ac) return;
      set(g.master.gain, volume, 0.03);
      if (ac !== opts.context) ac.resume().catch(() => {});
    }
  };
  return audio;
}
