// DRIFTLINE engine voice. Each engine is a loop of rendered exhaust pulses in its real firing
// pattern, played faster or slower with rpm, then shaped by fixed exhaust resonances. Two loops
// (hard pulses under load, soft and uneven ones on the overrun) are crossfaded with the throttle.
//
// What keeps it from sounding like a machine:
// - the loops are long (about 1.7 s) and every combustion in them differs a little in strength,
//   timing, length and grit; on the overrun some cylinders only half burn (burble);
// - on top of that, live noise varies the strength of every pulse and the engine speed by a few
//   cents, so the loop never repeats the same way twice;
// - exhaust turbulence: noise that is opened by every pulse, so it rasps in time with the firing,
//   louder with load and rpm; plus intake roar under load;
// - pops and crackle when the throttle closes at high rpm (deep bangs for the V8, sharp short
//   cracks in trains for the four).
// The four-cylinder car also gets a recorded engine loop on top at high rpm (see `layerMix`).
import { SAMPLES } from './samples.js';

/**
 * Engine characters. `firing`: pulses over one 720 degree cycle as [position 0..1, level, delay s].
 * The V8 is a cross-plane one: its two banks fire unevenly, which makes the rumble.
 */
const PROFILES = {
  four: {
    name: 'four', cylinders: 4,
    idle: 950, renderRpm: 4200, seconds: 1.7, scatter: 0.08, pulse: 0.030, loadEdge: 0.14,
    firing: [[0, 1, 0], [0.25, 0.93, 0], [0.5, 1.02, 0], [0.75, 0.9, 0]],
    // Cycle-to-cycle variation: correlation of a cylinder's strength from one cycle to the next,
    // random walk size under load and on the overrun, share of half burns on the overrun, grit.
    walk: 0.55, rough: [0.06, 0.24], misfire: 0.14, grit: [0.16, 0.26],
    body: [[170, 4, 1.1], [640, 6, 1.4], [1750, 6, 1.6]],
    cutoff: [1100, 4800, 1900], intake: [900, 2600, 0.12], drive: 1.6, level: 0.45,
    // Exhaust turbulence band [low rpm Hz, high rpm Hz, level]; live jitter [load, overrun].
    turb: [1300, 3400, 0.5], am: [0.05, 0.26], cents: [3, 10],
    pop: { rate: 17, level: 0.36, train: 0.55, len: 0.06, thump: 170, thumpLevel: 0.35, crack: 1500, q: 2.2, clicks: 4, tone: 5200 }
  },
  v8: {
    name: 'v8', cylinders: 8,
    idle: 750, renderRpm: 3200, seconds: 1.7, scatter: 0.11, pulse: 0.038, loadEdge: 0.18,
    // Left bank at 0, 270, 450, 540 degrees, right bank at 90, 180, 360, 630.
    firing: [[0, 1, 0], [0.125, 0.62, 0.0021], [0.25, 0.66, 0.0021], [0.375, 1.04, 0],
      [0.5, 0.6, 0.0021], [0.625, 0.97, 0], [0.75, 1.02, 0], [0.875, 0.64, 0.0021]],
    walk: 0.6, rough: [0.07, 0.3], misfire: 0.12, grit: [0.12, 0.2],
    body: [[78, 6, 1.2], [185, 5, 1.1], [720, 4, 1.2]],
    cutoff: [750, 3000, 1300], intake: [420, 1300, 0.09], drive: 2.4, level: 0.39,
    turb: [700, 1900, 0.42], am: [0.06, 0.3], cents: [4, 12],
    pop: { rate: 10, level: 0.45, train: 0.3, len: 0.16, thump: 72, thumpLevel: 1, crack: 1100, q: 1.3, clicks: 2, tone: 3200 }
  }
};
const PROFILE_OF = { kaido86: PROFILES.four, brawlerV8: PROFILES.v8 };

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const lerp = (a, b, t) => a + (b - a) * t;

/** Engine profile for a car; unknown cars are judged by their power. */
export function engineProfile(spec) {
  return PROFILE_OF[spec?.id] ?? (spec?.powerKw > 220 ? PROFILES.v8 : PROFILES.four);
}

/** Small seeded generator, so every engine of a kind sounds the same on every start. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shift to zero mean and scale to peak 1, in place. */
function normalize(out) {
  let mean = 0, peak = 0;
  for (const v of out) mean += v / out.length;
  for (const v of out) peak = Math.max(peak, Math.abs(v - mean));
  const k = peak > 0 ? 1 / peak : 0;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) * k;
  return out;
}

/** Samples in one 720 degree cycle at the render speed of a profile. */
export const cycleLength = (profile, sampleRate) => Math.round(sampleRate * 120 / profile.renderRpm);

/**
 * Render the seamless pulse loop of an engine at `profile.renderRpm`.
 * @param {object} profile
 * @param {number} sampleRate
 * @param {boolean} load true: sharp pulses under load, false: soft, uneven overrun pulses
 * @param {number} [seed]
 * @returns {Float32Array} zero mean, peak 1, a whole number of cycles
 */
export function renderEngineLoop(profile, sampleRate, load, seed = load ? 11 : 23) {
  const random = seeded(seed);
  const signed = () => random() * 2 - 1;
  const cycleLen = cycleLength(profile, sampleRate);
  const cycles = Math.max(4, Math.round(profile.seconds * sampleRate / cycleLen));
  const out = new Float32Array(cycleLen * cycles);
  const baseDecay = cycleLen * profile.pulse * (load ? 1 : 1.5);
  const edge = load ? profile.loadEdge : 0.7;
  const scatter = profile.scatter * (load ? 1 : 1.8);
  const rough = profile.rough[load ? 0 : 1];
  const grit = profile.grit[load ? 0 : 1];
  const walks = profile.firing.map(() => 0);
  let common = 0; // strength shared by all cylinders, drifts slowly (mixture, air)
  for (let c = 0; c < cycles; c++) {
    common = common * 0.8 + signed() * rough * 0.35;
    profile.firing.forEach(([pos, level, delay], k) => {
      walks[k] = walks[k] * profile.walk + signed() * rough;
      let gain = level * (1 + signed() * scatter + walks[k] + common);
      // Closed throttle: thin mixture, some cylinders only half burn.
      if (!load && random() < profile.misfire) gain *= 0.12 + random() * 0.4;
      gain = Math.max(0.04, gain);
      const decay = baseDecay * (0.85 + random() * 0.3);
      const rise = decay * edge;
      const len = Math.ceil(decay * 7);
      const jitter = signed() * (load ? 0.004 : 0.009) * cycleLen;
      const start = Math.round((c + pos) * cycleLen + delay * sampleRate + jitter) + out.length;
      let rasp = 0;
      for (let i = 0; i < len; i++) {
        // Blow-down: fast rise, decay, then a slight suction swing; plus turbulent grit.
        const t = i / decay;
        const env = (1 - Math.exp(-i / rise)) * Math.exp(-t);
        rasp = rasp * 0.55 + signed() * 0.45;
        out[(start + i) % out.length] += (env * Math.cos(t * 1.9) + rasp * env * grit) * gain;
      }
    });
  }
  return normalize(out);
}

/**
 * Render one exhaust pop: an optional low bang with falling pitch plus one or more short cracks
 * of resonant noise in quick succession (a crackle train for the four).
 * @returns {Float32Array} zero mean, peak 1, faded in and out
 */
export function renderPop(profile, sampleRate, seed) {
  const random = seeded(seed);
  const pp = profile.pop;
  const len = Math.round(pp.len * (0.8 + random() * 0.4) * sampleRate);
  const out = new Float32Array(len);
  if (pp.thump) {
    const f0 = pp.thump * (0.85 + random() * 0.3), tau = len * 0.2, attack = sampleRate * 0.0012;
    let phase = 0;
    for (let i = 0; i < len; i++) {
      phase += 2 * Math.PI * f0 * (1 + 1.4 * Math.exp(-i / (sampleRate * 0.006))) / sampleRate;
      out[i] += Math.sin(phase) * (1 - Math.exp(-i / attack)) * Math.exp(-i / tau) * pp.thumpLevel;
    }
  }
  const clicks = 1 + Math.floor(random() * pp.clicks);
  let at = 0;
  for (let b = 0; b < clicks && at < len; b++) {
    const f = pp.crack * (0.7 + random() * 0.6);
    const w = 2 * Math.PI * f / sampleRate, r = Math.exp(-Math.PI * f / pp.q / sampleRate);
    const a1 = 2 * r * Math.cos(w), a2 = -r * r;
    const tau = sampleRate * (0.002 + random() * 0.006), level = b === 0 ? 1 : 0.35 + random() * 0.5;
    let y1 = 0, y2 = 0;
    for (let i = at; i < len; i++) {
      const x = (random() * 2 - 1) * Math.exp(-(i - at) / tau) * level;
      const y = x + a1 * y1 + a2 * y2;
      y2 = y1; y1 = y;
      out[i] += y * (1 - r);
    }
    at += Math.round(sampleRate * (0.005 + random() * 0.012));
  }
  normalize(out);
  const edge = Math.min(len >> 3, Math.round(sampleRate * 0.004));
  for (let i = 0; i < edge; i++) { out[len - 1 - i] *= i / edge; out[i] *= Math.min(1, i / 8); }
  return out;
}

/**
 * Make a seamless loop of a recording: skip its first `skip` seconds (often a fade-in), then let
 * the end flow into the start over `fade` seconds. The end point is moved by up to 30 ms so both
 * sides are in phase, and the crossfade keeps the power constant for their correlation.
 * @param {Float32Array} data
 * @param {number} sampleRate
 * @returns {Float32Array} loop; out[last] flows into out[0] like neighbouring samples do
 */
export function seamlessLoop(data, sampleRate, { skip = 0.01, fade = 0.05 } = {}) {
  const n = data.length, S = Math.round(skip * sampleRate), F = Math.round(fade * sampleRate);
  if (n < S + 4 * F) return Float32Array.from(data);
  const W = Math.min(F, 1024), maxShift = Math.min(Math.round(sampleRate * 0.03), n - S - 4 * F);
  const corr = (e, m) => {
    let s = 0, a = 0, b = 0;
    for (let j = 0; j < m; j++) { const x = data[e + j], y = data[S + j]; s += x * y; a += x * x; b += y * y; }
    return s / Math.sqrt(a * b + 1e-12);
  };
  let best = -2, trim = 0;
  for (let k = 0; k <= maxShift; k++) {
    const c = corr(n - k - F, W);
    if (c > best) { best = c; trim = k; }
  }
  const end = n - trim, r = Math.max(0, corr(end - F, F));
  const L = end - S - F, out = new Float32Array(L);
  for (let i = 0; i < L - F; i++) out[i] = data[S + F + i];
  for (let j = 0; j < F; j++) {
    const b = (j + 0.5) / F, a = 1 - b;
    out[L - F + j] = (data[end - F + j] * a + data[S + j] * b) / Math.sqrt(a * a + b * b + 2 * r * a * b);
  }
  return out;
}

/** rpm where the recorded four-cylinder loop starts to come in, and where it is fully in. */
export const SAMPLE_FADE = [3500, 4800];
/** Engine speed of the recording. */
export const SAMPLE_RPM = SAMPLES.engineFour.rpm;
/** Level of the recording against the synthesized engine (by RMS, measured offline). */
const SAMPLE_LEVEL = 0.54;

/** How much of the recording is in at an rpm: 0 below 3500, 1 above 4800, smooth between. */
export function sampleBlend(rpm) {
  const t = clamp01((rpm - SAMPLE_FADE[0]) / (SAMPLE_FADE[1] - SAMPLE_FADE[0]));
  return t * t * (3 - 2 * t);
}

/** Playback speed of the recording for an engine speed. */
export const samplePlaybackRate = (rpm) => rpm / SAMPLE_RPM;

/**
 * Levels of the recording and of the synthesized engine under it. Under load at high rpm the
 * recording dominates and the synth stays for body; on the overrun the recording is ducked and
 * the synth's burble comes through.
 * @param {number} rpm
 * @param {number} load 0..1
 * @returns {{ sample: number, synth: number }}
 */
export function layerMix(rpm, load) {
  const b = sampleBlend(rpm), l = clamp01(load);
  return { sample: b * (0.3 + 0.7 * l), synth: 1 - 0.6 * b * (0.35 + 0.65 * l) };
}

/** Gain that brings looped white noise (uniform, RMS 0.577) through a 2-pole lowpass at fc to RMS 1. */
const noiseGain = (fc, sampleRate) => Math.sqrt(sampleRate / 2 / (fc * 1.11)) / 0.577;

const loopCache = new Map();   // rendered loops and pops by profile, rate and kind
const sampleCache = new WeakMap(); // recording -> seamless loop buffer
function cached(key, make) {
  if (!loopCache.has(key)) loopCache.set(key, make());
  return loopCache.get(key);
}

/**
 * Start one engine voice.
 * @param {BaseAudioContext} ac
 * @param {AudioNode} dest
 * @param {AudioBuffer} noise shared white noise loop
 * @param {object} spec CarSpec
 * @param {{ engineFour?: AudioBuffer }} [samples] from loadSamples(); may also come later via setSamples()
 */
export function createEngineVoice(ac, dest, noise, spec, samples = {}) {
  const p = engineProfile(spec);
  const redline = spec?.redline || 7000;
  const sr = ac.sampleRate;
  const sources = [], nodes = [];

  const gain = (v) => { const g = ac.createGain(); g.gain.value = v; nodes.push(g); return g; };
  const filter = (type, freq, q, db = 0) => {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.gain.value = db;
    nodes.push(f);
    return f;
  };
  const shaper = (fn, n = 1025) => {
    const s = ac.createWaveShaper();
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = fn(i / ((n - 1) / 2) - 1);
    s.curve = curve;
    nodes.push(s);
    return s;
  };
  const toBuffer = (data) => {
    const b = ac.createBuffer(1, data.length, sr);
    b.copyToChannel(data, 0);
    return b;
  };
  const loop = (buffer, to, offset = 0) => {
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(to);
    s.start(0, offset % buffer.duration);
    sources.push(s);
    return s;
  };
  const pulseLoop = (load, to) => loop(toBuffer(cached(`${p.name}/${sr}/${load}`, () => renderEngineLoop(p, sr, load))), to);

  // Pulses -> live strength jitter -> drive -> exhaust resonances -> lowpass -> level -> mix.
  const loadGain = gain(0), coastGain = gain(0.6), intakeGain = gain(0);
  const jitter = gain(1);    // 1 + live per-combustion strength variation
  const drive = shaper((x) => Math.tanh(x * p.drive) / Math.tanh(p.drive));
  const tone = filter('lowpass', p.cutoff[0], 0.6);
  const out = gain(0);       // loudness
  const synthMix = gain(1);  // ducked under the recording
  const fade = gain(0);      // start and stop
  const loadSrc = pulseLoop(true, loadGain);
  const coastSrc = pulseLoop(false, coastGain);
  loadGain.connect(jitter);
  coastGain.connect(jitter);
  jitter.connect(drive);
  let node = drive;
  for (const [freq, db, q] of p.body) node = node.connect(filter('peaking', freq, q, db));
  node.connect(tone).connect(out).connect(synthMix).connect(fade).connect(dest);

  // Exhaust turbulence: noise opened by every (positive) pressure pulse.
  const rectify = shaper((x) => Math.max(0, x));
  const turbDepth = gain(0);
  const turbGain = gain(0);
  const turbBand = filter('bandpass', p.turb[0], 0.8);
  jitter.connect(rectify).connect(turbDepth).connect(turbGain.gain);
  loop(noise, turbBand, 0.7);
  turbBand.connect(turbGain).connect(tone);

  // Intake roar under load.
  const intake = filter('bandpass', p.intake[0], 0.9);
  loop(noise, intake, 1.9);
  intake.connect(intakeGain).connect(out);

  // Live variation: fast noise on the pulse strength, slow noise on the engine speed.
  const flutter = gain(1);
  loop(noise, flutter, 2.3);
  const amLow = filter('lowpass', 40, 0.7), amDepth = gain(0);
  flutter.connect(amLow).connect(amDepth).connect(jitter.gain);
  const wowLow = filter('lowpass', 9, 0.7), wowDepth = gain(0);
  flutter.connect(wowLow).connect(wowDepth);
  wowDepth.connect(loadSrc.detune);
  wowDepth.connect(coastSrc.detune);

  // Pops and crackle on the overrun.
  const popBuffers = Array.from({ length: 6 }, (_, k) => toBuffer(cached(`${p.name}/${sr}/pop${k}`, () => renderPop(p, sr, 101 + k * 7))));
  const popBus = gain(1);
  const popLevel = gain(p.pop.level);
  popBus.connect(filter('lowpass', p.pop.tone, 0.7)).connect(popLevel).connect(fade);

  // Recorded layer (four-cylinder only), built when the recording is there.
  const wantsSample = p === PROFILES.four;
  let sampleSrc = null, sampleGain = null, sampleTone = null;

  let load = 0, gear = null, shiftCut = 0, overrun = 0, overrunLen = 1, limiterPhase = 0, limiterCut = false;
  let rate = p.idle / p.renderRpm, rpmNow = p.idle, stopped = false;
  fade.gain.setTargetAtTime(1, ac.currentTime, 0.08);

  function pop(strength, when = 0) {
    if (stopped) return;
    const t = ac.currentTime + when;
    const s = ac.createBufferSource();
    const g = ac.createGain();
    g.gain.value = strength;
    s.buffer = popBuffers[Math.floor(Math.random() * popBuffers.length)];
    s.playbackRate.value = 0.85 + Math.random() * 0.35;
    s.connect(g).connect(popBus);
    s.start(t);
    s.onended = () => { s.disconnect(); g.disconnect(); };
  }

  /** A pop, sometimes followed by a quick train of weaker ones. */
  function popBurst(strength) {
    pop(strength, Math.random() * 0.01);
    if (Math.random() < p.pop.train) {
      let when = 0;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        when += 0.012 + Math.random() * 0.035;
        pop(strength * (0.3 + Math.random() * 0.45), when);
      }
    }
  }

  const voice = {
    /** Hand over the recordings once loaded; the engine keeps running. */
    setSamples(s) {
      const rec = s?.engineFour;
      if (stopped || sampleSrc || !wantsSample || !rec?.getChannelData || rec.length < 4096) return;
      if (!sampleCache.has(rec)) {
        const data = seamlessLoop(rec.getChannelData(0), rec.sampleRate);
        const b = ac.createBuffer(1, data.length, rec.sampleRate);
        b.copyToChannel(data, 0);
        sampleCache.set(rec, b);
      }
      const buf = sampleCache.get(rec);
      sampleTone = filter('lowpass', 4000, 0.6);
      sampleGain = gain(0);
      sampleSrc = loop(buf, sampleTone);
      sampleSrc.playbackRate.value = samplePlaybackRate(rpmNow);
      wowDepth.connect(sampleSrc.detune);
      sampleTone.connect(sampleGain).connect(fade);
    },

    /** Follow the car. Call once per frame. */
    update(car, dt) {
      if (stopped) return;
      const t = ac.currentTime;
      const rpm01 = clamp01(car.rpm);
      const rpm = Math.max(p.idle, rpm01 * redline);
      const rev = clamp01((rpm - p.idle) / (redline - p.idle));
      rpmNow = rpm;

      // Gear changes cut the power for a moment, which the ear reads as the shift.
      if (gear !== null && car.gear !== gear && car.gear > 0) {
        shiftCut = 0.11;
        if (car.gear > gear && rev > 0.45) { overrun = Math.max(overrun, 0.12); overrunLen = Math.max(overrun, 0.12); }
      }
      gear = car.gear;
      shiftCut = Math.max(0, shiftCut - dt);

      let target = clamp01(car.throttle);
      // Lifting off at high revs leaves fuel to burn in the exhaust.
      if (target < 0.15 && load > 0.55 && rev > 0.35) {
        const len = 0.5 + 1.1 * rev;
        if (overrun < 0.2) { overrunLen = len; if (Math.random() < 0.8) popBurst(0.55 + 0.35 * rev); }
        overrun = Math.max(overrun, len);
      } else if (target > 0.3 && shiftCut === 0) overrun = 0;
      if (shiftCut > 0) target *= 0.15;
      if (rpm01 > 0.985 && target > 0.5) {
        limiterPhase = (limiterPhase + dt * 14) % 1;
        const cut = limiterPhase > 0.5;
        if (cut && !limiterCut && Math.random() < 0.3) pop(0.25 + Math.random() * 0.2);
        limiterCut = cut;
        if (cut) target *= 0.3;
      } else limiterCut = false;
      load += (target - load) * (1 - Math.exp(-dt / (target > load ? 0.05 : 0.035)));

      if (overrun > 0) {
        const left = Math.min(1, overrun / overrunLen);
        overrun = Math.max(0, overrun - dt);
        if (rev > 0.2 && Math.random() < p.pop.rate * dt * left ** 0.7 * (0.25 + rev)) {
          popBurst((0.35 + Math.random() * 0.65) * (0.45 + 0.55 * rev) * (0.4 + 0.6 * left));
        }
      }
      const coast = 1 - load;

      // Slight unevenness at idle.
      const wobble = 1 + Math.sin(t * 7.3) * Math.sin(t * 2.9) * 0.025 * (1 - rev);
      rate = rpm / p.renderRpm * wobble;
      loadSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      coastSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      // Some hard pulses stay in at idle, otherwise it is only a hum that small speakers drop.
      loadGain.gain.setTargetAtTime(0.15 + 0.85 * load + 0.4 * coast * (1 - rev) ** 2, t, 0.02);
      coastGain.gain.setTargetAtTime(0.75 * coast + 0.1, t, 0.02);
      const [low, byLoad, byRev] = p.cutoff;
      tone.frequency.setTargetAtTime(low + byLoad * load * (0.35 + 0.65 * rev) + byRev * rev * (0.6 + 0.4 * load), t, 0.03);
      intake.frequency.setTargetAtTime(lerp(p.intake[0], p.intake[1], rev), t, 0.05);
      intakeGain.gain.setTargetAtTime(p.intake[2] * load * (0.25 + rev), t, 0.04);
      out.gain.setTargetAtTime(p.level * (0.5 + 0.32 * load + 0.18 * rev), t, 0.03);

      // Turbulence follows load and rpm; the overrun keeps a little.
      turbBand.frequency.setTargetAtTime(lerp(p.turb[0], p.turb[1], rev), t, 0.05);
      turbDepth.gain.setTargetAtTime(p.turb[2] * (0.25 + 0.75 * load) * (0.3 + 0.7 * rev), t, 0.03);
      // Live jitter: rougher on the overrun and at idle, steadier when pulling hard.
      const firing = rpm / 60 * p.cylinders / 2;
      const amFc = Math.min(150, Math.max(12, firing * 0.5));
      amLow.frequency.setTargetAtTime(amFc, t, 0.05);
      amDepth.gain.setTargetAtTime(lerp(p.am[0], p.am[1], coast) * (1 + 0.6 * (1 - rev)) * noiseGain(amFc, sr), t, 0.05);
      wowDepth.gain.setTargetAtTime(lerp(p.cents[0], p.cents[1], coast) * (1 + 0.7 * (1 - rev)) * noiseGain(9, sr), t, 0.05);

      if (sampleSrc) {
        const mix = layerMix(rpm, load);
        sampleSrc.playbackRate.setTargetAtTime(samplePlaybackRate(rpm) * wobble, t, 0.018);
        sampleGain.gain.setTargetAtTime(mix.sample * SAMPLE_LEVEL, t, 0.03);
        sampleTone.frequency.setTargetAtTime(2200 + 9000 * load, t, 0.04);
        synthMix.gain.setTargetAtTime(mix.synth, t, 0.03);
      }
    },

    /** Fade out, stop every source and free all nodes. */
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ac.currentTime;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setTargetAtTime(0, t, 0.05);
      sources[0].onended = () => {
        for (const s of sources) s.disconnect();
        for (const n of nodes) n.disconnect();
      };
      for (const s of sources) s.stop(t + 0.4);
    }
  };
  voice.setSamples(samples);
  return voice;
}
