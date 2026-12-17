// DRIFTLINE audio: Web Audio, synthesized plus two recordings (js/audio/samples.js). See CONTRACT.md "Audio".
// Signal path: engine + tires + wind + boost -> loops bus, one-shots -> sfx bus,
// both -> volume -> limiter -> soft ceiling -> speakers. Both buses also feed one convolution
// reverb (impulse generated in code, chosen by setEnvironment) that returns into volume.
import { createEngineVoice } from './engine.js';
import { loadSamples } from './samples.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

const LOOP_TIMEOUT = 0.35; // s without update() until engine, tires and wind fade out by themselves
const MIN_GAP = { wall: 0.07, land: 0.08, shift: 0.05, click: 0.03 };
const ROAD = { asphalt: 'dry', curb: 'dry', wet: 'wet', gravel: 'gravel', grass: 'grass' };
const GRAIN_AHEAD = 0.1;   // s of squeal grains scheduled ahead of the audio clock
const GRAIN_RATE = [0.7, 1.3]; // playback rate range of the squeal recording (before per-grain jitter)

/** Small seeded generator 0..1, so impulse responses come out the same every time. */
export function seededRandom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Habituation of the tire squeal: in a long steady drift the ear stops caring, so the squeal
 * settles about 6 dB lower and darker within ~3 s. Any change in slip or slip angle (initiation,
 * transition, direction change, near the limit) brings it back within a few tenths of a second.
 * @returns {{ step(slip: number, angle: number, dt: number): object, level: number, bright: number, amount: number }}
 */
export function createHabituation({ floor = 0.5, darken = 0.45, settle = 0.6, recover = 0.1, follow = 0.35 } = {}) {
  let slow = 0, slowAngle = 0;
  return {
    amount: 0,  // 0 fresh .. 1 fully settled
    level: 1,   // gain factor, 1 .. floor
    bright: 1,  // lowpass factor, 1 .. 1 - darken
    step(slip, angle, dt) {
      const s = clamp01(slip), a = Number.isFinite(angle) ? clamp(angle, -3.2, 3.2) : 0;
      const d = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      // Small wobble is still "steady"; only real changes count.
      const change = Math.max(clamp01((Math.abs(s - slow) - 0.05) * 6), clamp01((Math.abs(a - slowAngle) - 0.06) * 3));
      const k = 1 - Math.exp(-d / follow);
      slow += (s - slow) * k;
      slowAngle += (a - slowAngle) * k;
      let h = this.amount;
      if (s < 0.05) h *= Math.exp(-d / 0.6); // not sliding: forget
      else {
        h += (1 - h) * (1 - Math.exp(-d / settle)) * (1 - change);
        h -= h * (1 - Math.exp(-d / recover)) * change;
      }
      this.amount = clamp01(h);
      this.level = 1 - (1 - floor) * this.amount;
      this.bright = 1 - darken * this.amount;
      return this;
    },
  };
}

/**
 * Plan of overlapping grains cut from a recording that is not seamless: each grain is a random
 * window of 0.25-0.6 s; the next one starts while it fades out (equal-power crossfade 80-120 ms).
 * @param {{ duration: number, edge?: number, minLen?: number, maxLen?: number, maxRate?: number }} o
 *   duration of the buffer in s; maxRate: highest playback rate, so a grain never runs off the end
 * @returns {{ next(): { offset, length, fadeIn, fadeOut, jitter, gain }, restart(): void }}
 */
export function createGrainPlan({ duration, edge = 0.02, minLen = 0.25, maxLen = 0.6, maxRate = 1.4 }, random = Math.random) {
  let fadeIn = 0.03;
  return {
    /** After a gap: the next grain fades in quickly instead of crossfading. */
    restart() { fadeIn = 0.03; },
    next() {
      const length = minLen + random() * (maxLen - minLen);
      const fadeOut = 0.08 + random() * 0.04;
      const room = Math.max(0, duration - 2 * edge - length * maxRate);
      const grain = {
        offset: edge + random() * room, length, fadeIn, fadeOut,
        jitter: 0.97 + random() * 0.06, // playback rate factor
        gain: 0.9 + random() * 0.2,
      };
      fadeIn = fadeOut;
      return grain;
    },
  };
}

/**
 * Acoustic surroundings. rt: s to fall 60 dB; damp: how fast the highs die (forest soaks them up,
 * rock throws them back); early/slap: discrete reflections [delay s, level]; wet: reverb return.
 */
export const ENVIRONMENTS = {
  open:   { length: 1.0, rt: 0.75, predelay: 0.014, damp: 0.55, wet: 0.07, early: [[0.031, 0.18]] },
  forest: { length: 1.4, rt: 1.1,  predelay: 0.009, damp: 0.85, wet: 0.11, early: [[0.017, 0.22], [0.029, 0.2], [0.046, 0.16], [0.071, 0.12]] },
  rock:   { length: 1.6, rt: 1.45, predelay: 0.006, damp: 0.35, wet: 0.15, early: [[0.011, 0.7], [0.019, 0.5], [0.032, 0.55], [0.047, 0.4], [0.066, 0.35], [0.093, 0.25]] },
  stands: { length: 1.3, rt: 0.95, predelay: 0.011, damp: 0.5,  wet: 0.12, early: [[0.024, 0.25]], slap: [0.112, 0.75] },
};

/**
 * Stereo impulse response for an environment: decaying noise whose highs fade faster than its
 * lows, plus discrete reflections. Normalized to unit energy, so `wet` is the reverb-to-dry ratio.
 * @returns {[Float32Array, Float32Array]}
 */
export function makeImpulse(kind, sampleRate, random = seededRandom(7)) {
  const e = ENVIRONMENTS[kind] ?? ENVIRONMENTS.open;
  const n = Math.round(e.length * sampleRate);
  const pre = Math.round(e.predelay * sampleRate);
  const fadeFrom = Math.round(n * 0.9);
  const channels = [0, 1].map((ch) => {
    const out = new Float32Array(n);
    let y = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sampleRate;
      const a = clamp(0.9 * Math.exp(-t * e.damp * 6), 0.03, 0.9); // one-pole lowpass closing over time
      y += a * (random() * 2 - 1 - y);
      const env = Math.exp(-6.91 * t / e.rt) * Math.min(1, t / 0.004);
      out[i] = y * env / Math.sqrt(a / (2 - a)); // the lowpass loses level; keep the envelope honest
    }
    const reflect = (delay, level, len) => {
      const at = Math.round((delay + ch * 0.0013) * sampleRate), m = Math.round(len * sampleRate);
      let z = 0;
      for (let i = 0; i < m && at + i < n; i++) {
        z += 0.5 * (random() * 2 - 1 - z);
        out[at + i] += z * level * 1.7 * Math.exp(-i / (m / 4));
      }
    };
    for (const [delay, level] of e.early ?? []) reflect(delay, level, 0.004);
    if (e.slap) {
      reflect(e.slap[0], e.slap[1], 0.008);
      reflect(e.slap[0] * 2, e.slap[1] * 0.4, 0.012);
    }
    for (let i = fadeFrom; i < n; i++) out[i] *= (n - i) / (n - fadeFrom);
    return out;
  });
  let energy = 0;
  for (const c of channels) for (const v of c) energy += v * v;
  const scale = 1 / Math.sqrt(energy / 2 || 1);
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= scale;
  return channels;
}

const CURVE = 33;
const FADE_IN = Float32Array.from({ length: CURVE }, (_, i) => Math.sin(Math.PI / 2 * i / (CURVE - 1)));
const FADE_OUT = Float32Array.from({ length: CURVE }, (_, i) => Math.cos(Math.PI / 2 * i / (CURVE - 1)));

/**
 * @param {{ context?: BaseAudioContext, samples?: object|Promise<object> }} [opts]
 *   `context` is for offline rendering in tests; `samples` replaces loadSamples() (tests, or {} for synth only)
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
  let samples = {};      // recordings once loaded
  let loading = null;    // Promise of loadSamples()
  let envKind = 'open', envTimer = 0;
  const habit = createHabituation();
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
    g = { master, noise, loops, sfx: gain(1.5, master), layers: [], grains: null, envKind: null, impulses: new Map() };

    // Reverb send: both buses -> highpass (keeps engine rumble dry) -> convolver -> return.
    g.verb = ac.createConvolver();
    g.verb.normalize = false; // impulses are already unit energy
    g.verbOut = gain(0, master);
    g.verb.connect(g.verbOut);
    const verbIn = filter('highpass', 180, 0.7, g.verb);
    g.loops.connect(gain(0.6, verbIn));
    g.sfx.connect(gain(1, verbIn));
    applyEnvironment();

    /**
     * Looped noise through a chain of filters with its own level. A narrow filter lets little of
     * the noise through, so that is evened out here: equal levels are about equally strong.
     */
    const layer = (filters, offset, out = loops) => {
      const level = gain(0, out);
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

    // Dry tires, all through one bus: a wide rubber scrub, the recorded squeal in grains (added
    // once loaded, see setupGrains), and a synthesized squeal of two narrow noise bands and a weak,
    // trembling tone that only stands in fully while the recording is missing.
    g.tires = gain(1, loops);
    g.scrub = layer([filter('bandpass', 420, 0.7)], 0.1, g.tires);
    g.squeal = layer([filter('bandpass', 900, 9)], 0.5, g.tires);
    g.squealHigh = layer([filter('bandpass', 1950, 8)], 0.9, g.tires);
    g.toneLevel = gain(0, g.tires);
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
    if (wantedSpec && !engine && running()) engine = createEngineVoice(ac, g.loops, g.noise, wantedSpec, samples);
  }

  // --- recordings and surroundings -------------------------------------------------------------
  /** Fetch the recordings once; until (or unless) they arrive everything stays synthesized. */
  function loadOnce() {
    if (loading) return;
    loading = Promise.resolve(opts.samples ?? loadSamples(ac))
      .then((s) => {
        samples = s && typeof s === 'object' ? s : {};
        setupGrains();
        engine?.setSamples?.(samples);
        return samples;
      })
      .catch(() => samples);
  }

  /** Squeal recording: grains -> highpass -> lowpass (brightness) -> level -> tire bus. */
  function setupGrains() {
    const buffer = samples.tireSqueal;
    if (!g || g.grains || !buffer || !(buffer.duration > 0.8)) return;
    const level = gain(0, g.tires);
    const tone = filter('lowpass', 6000, 0.5, level);
    const input = filter('highpass', 220, 0.6, tone);
    g.layers.push(level);
    g.grains = {
      buffer, level, tone, input, at: 0, active: new Set(),
      plan: createGrainPlan({ duration: buffer.duration, maxRate: GRAIN_RATE[1] * 1.04 + 0.04 }),
    };
  }

  function grain(G, gr, at, rate) {
    const s = ac.createBufferSource();
    s.buffer = G.buffer;
    s.playbackRate.value = rate * gr.jitter;
    const env = ac.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(FADE_IN.map((v) => v * gr.gain), at, gr.fadeIn);
    env.gain.setValueCurveAtTime(FADE_OUT.map((v) => v * gr.gain), at + gr.length - gr.fadeOut, gr.fadeOut);
    s.connect(env).connect(G.input);
    s.start(at, gr.offset);
    s.stop(at + gr.length + 0.01);
    const voice = { src: s, jitter: gr.jitter };
    G.active.add(voice);
    s.onended = () => { G.active.delete(voice); env.disconnect(); };
  }

  /** Keep the squeal grains coming while the squeal is audible; follow pitch and brightness. */
  function driveGrains(level, dry, speed01, meanLoad) {
    const G = g.grains, t = ac.currentTime;
    const rate = clamp(0.9 + 0.2 * dry + 0.12 * speed01 - 0.08 * (meanLoad - 1) + 0.025 * wander, GRAIN_RATE[0], GRAIN_RATE[1]);
    set(G.level.gain, level * 0.85);
    set(G.tone.frequency, (2600 + 4200 * dry + 1800 * speed01) * habit.bright, 0.08);
    for (const v of G.active) v.src.playbackRate.setTargetAtTime(rate * v.jitter, t, 0.06);
    if (level < 0.003) return; // silent: let the running grains end, start again when needed
    if (G.at < t + 0.005) { G.at = t + 0.01; G.plan.restart(); }
    while (G.at < t + GRAIN_AHEAD) {
      const gr = G.plan.next();
      grain(G, gr, G.at, rate);
      G.at += gr.length - gr.fadeOut;
    }
  }

  function impulse(kind) {
    let buffer = g.impulses.get(kind);
    if (!buffer) {
      const [l, r] = makeImpulse(kind, ac.sampleRate);
      buffer = ac.createBuffer(2, l.length, ac.sampleRate);
      buffer.copyToChannel(l, 0);
      buffer.copyToChannel(r, 1);
      g.impulses.set(kind, buffer);
    }
    return buffer;
  }

  /** Swap the reverb impulse; a running reverb is ducked for the swap so it does not click. */
  function applyEnvironment() {
    if (!g || g.envKind === envKind) return;
    g.envKind = envKind;
    const swap = () => {
      g.verb.buffer = impulse(g.envKind);
      set(g.verbOut.gain, ENVIRONMENTS[g.envKind].wet, 0.12);
    };
    clearTimeout(envTimer);
    if (!g.verb.buffer || ac === opts.context) swap();
    else {
      set(g.verbOut.gain, 0, 0.02);
      envTimer = setTimeout(swap, 120);
    }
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

  function updateTires(car, speed01, dt) {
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
    habit.step(dry, car.slipAngle, dt);
    const squeal = dry ** 1.5 * (0.55 + 0.45 * Math.min(1, speed01 * 4)) * habit.level;
    // With the recording the synthesized squeal only adds a little edge; the tones go.
    const synth = g.grains ? 0.25 : 1;
    set(g.scrub.level, dry * 0.2 * (0.8 + 0.2 * habit.level));
    set(g.squeal.level, squeal * 0.4 * synth);
    set(g.squealHigh.level, squeal * 0.14 * synth * habit.bright);
    set(g.toneLevel.gain, g.grains ? 0 : squeal * 0.1);
    if (g.grains) driveGrains(squeal, dry, speed01, meanLoad);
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
      loadOnce();
      audio.resume();
    },

    /**
     * Acoustic surroundings for the reverb: 'open' | 'forest' | 'rock' | 'stands' (unknown -> 'open').
     * Remembered if called before unlock().
     */
    setEnvironment(kind) {
      envKind = Object.hasOwn(ENVIRONMENTS, kind) ? kind : 'open';
      applyEnvironment();
    },

    /** Resolves with the recordings that loaded ({} before unlock() or when none did). */
    loaded() {
      return loading ?? Promise.resolve({});
    },

    /** Debug and offline tests only: the node graph (null before unlock()) and the squeal habituation. */
    get debug() {
      return { graph: g, habit, env: g?.envKind ?? envKind };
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
      updateTires(car, speed01, step);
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
