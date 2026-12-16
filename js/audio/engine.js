// DRIFTLINE engine voice. Each engine is a loop of rendered exhaust pulses in its real firing
// pattern, played faster or slower with rpm, then shaped by fixed exhaust resonances. Two loops
// (hard pulses under load, soft ones on the overrun) are crossfaded with the throttle.

/**
 * Engine characters. `firing`: pulses over one 720 degree cycle as [position 0..1, level, delay s].
 * The V8 is a cross-plane one: its two banks fire unevenly, which makes the rumble.
 */
const PROFILES = {
  four: {
    idle: 950, renderRpm: 4200, cycles: 24, scatter: 0.10, pulse: 0.030, loadEdge: 0.14,
    firing: [[0, 1, 0], [0.25, 0.93, 0], [0.5, 1.02, 0], [0.75, 0.9, 0]],
    body: [[170, 4, 1.1], [640, 6, 1.4], [1750, 6, 1.6]],
    cutoff: [1100, 4800, 1900], intake: [900, 2600, 0.12], drive: 1.6, level: 0.42,
    popFreq: 900, popRate: 16, popLevel: 0.5
  },
  v8: {
    idle: 750, renderRpm: 3200, cycles: 20, scatter: 0.14, pulse: 0.038, loadEdge: 0.18,
    // Left bank at 0, 270, 450, 540 degrees, right bank at 90, 180, 360, 630.
    firing: [[0, 1, 0], [0.125, 0.62, 0.0021], [0.25, 0.66, 0.0021], [0.375, 1.04, 0],
      [0.5, 0.6, 0.0021], [0.625, 0.97, 0], [0.75, 1.02, 0], [0.875, 0.64, 0.0021]],
    body: [[78, 6, 1.2], [185, 5, 1.1], [720, 4, 1.2]],
    cutoff: [750, 3000, 1300], intake: [420, 1300, 0.09], drive: 2.4, level: 0.36,
    popFreq: 420, popRate: 11, popLevel: 0.75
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

/**
 * Render the seamless pulse loop of an engine at `profile.renderRpm`.
 * @param {object} profile
 * @param {number} sampleRate
 * @param {boolean} load true: sharp pulses under load, false: soft overrun pulses
 * @returns {Float32Array} zero mean, peak 1
 */
export function renderEngineLoop(profile, sampleRate, load) {
  const random = seeded(load ? 11 : 23);
  const cycleLen = Math.round(sampleRate * 120 / profile.renderRpm);
  const out = new Float32Array(cycleLen * profile.cycles);
  const decay = cycleLen * profile.pulse * (load ? 1 : 1.5);
  const rise = decay * (load ? profile.loadEdge : 0.7);
  const len = Math.ceil(decay * 7);
  const scatter = profile.scatter * (load ? 1 : 2);
  for (let c = 0; c < profile.cycles; c++) {
    for (const [pos, level, delay] of profile.firing) {
      const gain = level * (1 + (random() * 2 - 1) * scatter);
      const jitter = (random() * 2 - 1) * 0.004 * cycleLen;
      const start = Math.round((c + pos) * cycleLen + delay * sampleRate + jitter) + out.length;
      for (let i = 0; i < len; i++) {
        // Blow-down: fast rise, decay, then a slight suction swing.
        const t = i / decay;
        const v = (1 - Math.exp(-i / rise)) * Math.exp(-t) * Math.cos(t * 1.9);
        out[(start + i) % out.length] += v * gain;
      }
    }
  }
  let mean = 0, peak = 0;
  for (const v of out) mean += v / out.length;
  for (const v of out) peak = Math.max(peak, Math.abs(v - mean));
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) / peak;
  return out;
}

/**
 * Start one engine voice.
 * @param {BaseAudioContext} ac
 * @param {AudioNode} dest
 * @param {AudioBuffer} noise shared white noise loop
 * @param {object} spec CarSpec
 */
export function createEngineVoice(ac, dest, noise, spec) {
  const p = engineProfile(spec);
  const redline = spec?.redline || 7000;
  const sources = [];

  const gain = (v) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const filter = (type, freq, q, db = 0) => {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.gain.value = db;
    return f;
  };
  const loop = (buffer, to) => {
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(to);
    s.start();
    sources.push(s);
    return s;
  };
  const pulseLoop = (load, to) => {
    const data = renderEngineLoop(p, ac.sampleRate, load);
    const buffer = ac.createBuffer(1, data.length, ac.sampleRate);
    buffer.copyToChannel(data, 0);
    return loop(buffer, to);
  };

  // Pulses -> drive -> exhaust resonances -> lowpass -> level.
  const loadGain = gain(0), coastGain = gain(0.6), intakeGain = gain(0);
  const drive = ac.createWaveShaper();
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * p.drive) / Math.tanh(p.drive);
  drive.curve = curve;
  const tone = filter('lowpass', p.cutoff[0], 0.6);
  const out = gain(0);       // loudness
  const fade = gain(0);      // start and stop
  const loadSrc = pulseLoop(true, loadGain);
  const coastSrc = pulseLoop(false, coastGain);
  loadGain.connect(drive);
  coastGain.connect(drive);
  let node = drive;
  for (const [freq, db, q] of p.body) node = node.connect(filter('peaking', freq, q, db));
  node.connect(tone).connect(out).connect(fade).connect(dest);

  const intake = filter('bandpass', p.intake[0], 0.9);
  loop(noise, intake);
  intake.connect(intakeGain).connect(out);

  const popFilter = filter('bandpass', p.popFreq, 0.8);
  const popGain = gain(p.popLevel);
  popFilter.connect(popGain).connect(fade);

  let load = 0, gear = null, shiftCut = 0, overrun = 0, limiterPhase = 0, stopped = false;
  fade.gain.setTargetAtTime(1, ac.currentTime, 0.08);

  function pop(strength) {
    const t = ac.currentTime + Math.random() * 0.012;
    const s = ac.createBufferSource();
    const g = gain(0);
    s.buffer = noise;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(strength, t + 0.0015);
    g.gain.setTargetAtTime(0, t + 0.0015, 0.007 + Math.random() * 0.012);
    s.connect(g).connect(popFilter);
    s.start(t, Math.random() * (noise.duration - 0.2));
    s.stop(t + 0.14);
    s.onended = () => g.disconnect();
  }

  return {
    /** Follow the car. Call once per frame. */
    update(car, dt) {
      if (stopped) return;
      const t = ac.currentTime;
      const rpm01 = clamp01(car.rpm);
      const rpm = Math.max(p.idle, rpm01 * redline);
      const rev = clamp01((rpm - p.idle) / (redline - p.idle));

      // Gear changes cut the power for a moment, which the ear reads as the shift.
      if (gear !== null && car.gear !== gear && car.gear > 0) {
        shiftCut = 0.11;
        if (car.gear > gear && rev > 0.45) overrun = Math.max(overrun, 0.12);
      }
      gear = car.gear;
      shiftCut = Math.max(0, shiftCut - dt);

      let target = clamp01(car.throttle);
      // Lifting off at high revs leaves fuel to burn in the exhaust.
      if (target < 0.15 && load > 0.6 && rev > 0.4) overrun = 0.9;
      else if (target > 0.3 && shiftCut === 0) overrun = 0;
      if (shiftCut > 0) target *= 0.15;
      if (rpm01 > 0.985 && target > 0.5) {
        limiterPhase = (limiterPhase + dt * 14) % 1;
        if (limiterPhase > 0.5) target *= 0.3;
      }
      load += (target - load) * (1 - Math.exp(-dt / (target > load ? 0.05 : 0.035)));

      if (overrun > 0) {
        overrun = Math.max(0, overrun - dt);
        if (rev > 0.25 && Math.random() < p.popRate * dt * (0.3 + rev)) pop((0.35 + Math.random() * 0.65) * (0.4 + rev * 0.6));
      }

      // Slight unevenness at idle.
      const wobble = 1 + Math.sin(t * 7.3) * Math.sin(t * 2.9) * 0.025 * (1 - rev);
      const rate = rpm / p.renderRpm * wobble;
      loadSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      coastSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      // Some hard pulses stay in at idle, otherwise it is only a hum that small speakers drop.
      loadGain.gain.setTargetAtTime(0.15 + 0.85 * load + 0.4 * (1 - load) * (1 - rev) ** 2, t, 0.02);
      coastGain.gain.setTargetAtTime(0.75 * (1 - load) + 0.1, t, 0.02);
      const [low, byLoad, byRev] = p.cutoff;
      tone.frequency.setTargetAtTime(low + byLoad * load * (0.35 + 0.65 * rev) + byRev * rev, t, 0.03);
      intake.frequency.setTargetAtTime(lerp(p.intake[0], p.intake[1], rev), t, 0.05);
      intakeGain.gain.setTargetAtTime(p.intake[2] * load * (0.25 + rev), t, 0.04);
      out.gain.setTargetAtTime(p.level * (0.55 + 0.27 * load + 0.18 * rev), t, 0.03);
    },
    /** Fade out and free all nodes. */
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ac.currentTime;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setTargetAtTime(0, t, 0.05);
      sources[0].onended = () => fade.disconnect();
      for (const s of sources) s.stop(t + 0.4);
    }
  };
}
