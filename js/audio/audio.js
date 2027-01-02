// DRIFTLINE audio: Web Audio, synthesized plus recordings (js/audio/samples.js). See CONTRACT.md "Audio".
// Signal path: engine -> cockpit filters, tires -> cockpit filters, wind -> cockpit filter, nitro burn,
// gear whine and curb knocks -> loops bus; one-shots -> sfx bus (mechanical ones through their own cockpit
// gain); both -> volume -> limiter -> soft ceiling -> speakers. Both buses also feed one convolution
// reverb (impulse generated in code, chosen by setEnvironment) that returns into volume.
// Other cars of an online room (js/audio/others.js) play through their own bus into volume and the reverb.
// The garage preview (preview()) has its own engine voice on its own dry bus straight into volume.
import { createEngineVoice, createTakes, engineProfile } from './engine.js';
import { loadSamples, SAMPLES } from './samples.js';
import { createOthers } from './others.js';
import { createNature } from './nature.js';
import { createHarbour } from './harbour.js';
import { createMusic } from './music.js';
import { createRadio, STATION, RADIO_SONGS } from './radio.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

const LOOP_TIMEOUT = 0.35; // s without update() until engine, tires and wind fade out by themselves
const MIN_GAP = { relay: 0.1, wall: 0.07, contact: 0.12, land: 0.08, shift: 0.05, click: 0.03 };
const ROAD = { asphalt: 'dry', curb: 'dry', wet: 'wet', damp: 'damp', puddle: 'puddle', gravel: 'gravel', grass: 'grass' };
/** Tires letting go: a chirp when the dry slide passes `on` coming from below `off`, at most one per `gap` s, above `speed` m/s of slide or drive. */
const CHIRP = { on: 0.3, off: 0.1, gap: 0.45, level: 0.5 };
/** Damp tarmac still squeals a little; how much of the dry squeal is left. */
const DAMP_SQUEAL = 0.3;
/** Per engine: where the cabin booms (Hz), and the gear change (pitch and level of its thud and clunk). */
const CABIN = { four: { boom: 150, shift: [1.2, 0.85] }, six: { boom: 125, shift: [1, 1] }, twin: { boom: 105, shift: [0.9, 1.25] }, v8: { boom: 95, shift: [0.78, 1.3] } };
const GRAIN_AHEAD = 0.1;   // s of squeal grains scheduled ahead of the audio clock
const GRAIN_RATE = [0.7, 1.3]; // playback rate range of the squeal recording (before per-grain jitter)

/** Least time between two plays of a nitro moment (feathering the throttle must not machine-gun). */
const NITRO_GAP = { start: 0.3, resume: 0.15, end: 0.15, empty: 0.4 };
const MENU_TAIL = 1500, RADIO_TAIL = 100; // ms until the menu music and the radio have faded out
const RADIO_LEVEL = 3.8;    // the radio passes the limiter by: the engine does not make it pump, and it does not push the engine down
const INTRO_LEVEL = 1.6;    // the sound of the intro, past the limiter as well: the rev does not push it down
const INTRO_IDLE = 0.3;     // the engine under it until it revs
/** The Music setting for the radio: 0.7 stays 0.7, more adds less (there the songs are at full level), a low setting stays audible. */
const radioVolume = (v) => Math.sqrt(0.7 * v);
/** Everything but the radio steps back while it plays: at most by this share (0.6 = -8 dB), reached at the default Music setting. */
const RADIO_DUCK = 0.6;
/** Wind at an open side window: m/s where it is at its loudest, level of the rush at each ear and of the rumble in the cabin. */
const GUST = { full: 62, rush: 0.16, rumble: 0.34 };
const VIEW_FADE = 0.15;    // s, crossfade between outside and cockpit sound
/**
 * Curb stripe length in m: one red or one white block of the curb texture (js/world/road.js maps the
 * texture with v = track point index / 3, points 1 m apart, half red and half white, so 1.5 m per block).
 * Each block edge is one knock.
 */
export const CURB_STRIPE = 1.5;
const CURB_SPEED = 5;      // m/s, no curb rumble below
const CURB_AHEAD = 0.03;   // s, knocks are scheduled this far ahead of the audio clock
const WHINE_TEETH = 23;    // gear mesh: whine frequency = shaft revolutions per second x teeth
const HANDBRAKE = { pull: 0.5, release: 0.2, gap: 0.35 };
/** Handbrake habituation: each pull within `window` s of the last one is `step` quieter, down to `floor`;
 * it recovers over `window` s. Outside the car the lever is mostly drowned out (`outside`). */
const HANDBRAKE_HABIT = { window: 2.5, step: 0.72, floor: 0.32, outside: 0.45 };
const BOTTOM = { compression: 0.9, rate: 2, gap: 0.25 }; // bottoming: above 90 %, rising > 2/s, <= 4/s per wheel
const BUMP = { rate: 1.5, gap: 0.15 };                   // small bumps (cockpit only): rising > 1.5/s, per wheel
/** Weather: rain bed level at full rain, thunder closer than `near` s cracks, puddle splash above `splash` m/s. */
const WEATHER = { rain: 0.32, recorded: 2.25, near: 1.2, splash: 6, splashGap: 0.25 };
/** Level of a burst of fireworks close by: heard over the engine, not louder than it. */
const FIREWORK = 0.6;
const SPLASHES = ['splash1', 'splash2', 'splash3'];

/** Levels of the light and the heavy rain recording for a rain strength 0..1, at equal power. */
export function rainMix(rain) {
  const x = clamp01((rain - 0.25) / 0.7) * Math.PI / 2;
  return { light: Math.cos(x), heavy: Math.sin(x) };
}

/**
 * Gear whine pitch in Hz: rear wheel speed x gear ratio x final drive (the gearbox shaft speed) times the
 * teeth of the gear mesh. 0 in neutral or without a gearbox in the spec. Reverse whines too.
 */
export function whinePitch(car) {
  const spec = car?.spec, gear = car?.gear;
  if (!spec?.gears || !gear) return 0;
  const ratio = gear < 0 ? spec.reverseRatio : spec.gears[gear - 1];
  const w = car.wheels;
  const omega = w?.length >= 4 ? (Math.abs(w[2].omega) + Math.abs(w[3].omega)) / 2 : 0;
  const hz = omega * ratio * (spec.finalDrive ?? 1) / (2 * Math.PI) * WHINE_TEETH;
  return Number.isFinite(hz) && hz > 0 ? hz : 0;
}

/**
 * Squeal recordings that are there, each with its own grain plan and the playback-rate factor that puts
 * its squeal on the same pitch as the first recording (SAMPLES[key].pitch), plus its level match.
 * @returns {Array<{ key, buffer, ratio, gain, plan }>}
 */
export function squealSources(samples = {}, random = Math.random) {
  const base = SAMPLES.tireSqueal.pitch;
  return ['tireSqueal', 'tireSqueal2', 'tireSqueal3'].filter((k) => samples?.[k]?.duration > 0.8).map((key) => {
    const buffer = samples[key], ratio = base / SAMPLES[key].pitch;
    const maxRate = GRAIN_RATE[1] * ratio * 1.04 + 0.04;
    const maxLen = clamp((buffer.duration - 0.2) / maxRate, 0.25, 0.6); // leaves room for varied offsets
    return { key, buffer, ratio, gain: SAMPLES[key].gain ?? 1, plan: createGrainPlan({ duration: buffer.duration, maxRate, maxLen }, random) };
  });
}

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
  tunnel: { length: 2.4, rt: 2.3,  predelay: 0.012, damp: 0.3,  wet: 0.5,  early: [[0.014, 0.9], [0.031, 0.8], [0.05, 0.65], [0.074, 0.55], [0.104, 0.42], [0.142, 0.3]] },
  hall:   { length: 1.6, rt: 1.55, predelay: 0.008, damp: 0.3,  wet: 0.2,  early: [[0.013, 0.6], [0.027, 0.55], [0.044, 0.45], [0.069, 0.4]] },
};

/**
 * What throws a loud exhaust pop back as an echo of its own, [delay s, level, lowpass Hz] each: a rock wall close and bright,
 * the forest late and dull, open land hardly. The reverb above alone smears a bang instead of answering it.
 */
export const ECHOES = {
  open:   [[0.24, 0.07, 700]],
  forest: [[0.115, 0.13, 1100], [0.19, 0.09, 750]],
  rock:   [[0.068, 0.3, 3000], [0.145, 0.16, 1900], [0.26, 0.08, 1100]],
  stands: [[0.112, 0.26, 2200], [0.224, 0.1, 1300]],
  tunnel: [[0.042, 0.5, 3600], [0.088, 0.38, 2800], [0.15, 0.27, 2100], [0.25, 0.17, 1500], [0.4, 0.09, 1000]],
  hall:   [[0.055, 0.3, 2600], [0.11, 0.2, 1900], [0.19, 0.11, 1300]],
};
/**
 * Deep in a tunnel the walls throw the exhaust back on the car: how much louder engine, turbo and the pops of a lift get, how much their rasp
 * (peak at 1900 Hz; more in the cockpit, whose walls take it away) and body (190 Hz) rise in dB, how much of the engine goes into the reverb on top, what is left of the reverb of the road outside.
 */
export const TUNNEL = Object.freeze({ engine: 1.35, turbo: 1.6, rasp: 6.5, raspCockpit: 12, body: 3.5, pops: 1.6, send: 0.6, outside: 0.15 });
/** Share of the echo that gets into the cockpit. */
const ECHO_INSIDE = 0.4;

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

/**
 * Garage preview: one rev blip of `length` s, its level against the race engine (about -4.5 dB, it is a menu),
 * scheduled in steps of `step` s; `release` is the fade at its end, `cut` the fade of stopPreview() (gone
 * in 50 ms); `spoolUp` (factor on the turbo's spool-up lag) and `whine` (+6 dB whistle and whine) make the turbo heard in
 * a short rev; `top` is the highest rpm (share of the redline), reached at `peak` s and held until `lift` s.
 * `turbo`: the same with the turbo fitted, a longer pull so it can be told by its spool-up, and time for the flutter or the valve.
 */
export const PREVIEW = Object.freeze({
  length: 1.2, level: 0.5, step: 1 / 60, fadeAt: 1.1, release: 0.04, cut: 0.006,
  spoolUp: 0.3, whine: 2, top: 0.72, press: 0.08, peak: 0.38, lift: 0.55,
  turbo: Object.freeze({ length: 2.1, fadeAt: 1.95, top: 0.8, peak: 0.75, lift: 0.95 }),
});

/**
 * The scripted rev of the preview at `t` s: blip from idle to about 70 % and back.
 * @param {number} t
 * @param {number} idle01 idle as a share of the redline
 * @param {boolean} [turbo] the turbo part is fitted
 * @returns {{ rpm: number, throttle: number }} rpm as 0..1 of the redline, like CarState.rpm
 */
export function previewRev(t, idle01, turbo = false) {
  const { top, press, peak, lift } = turbo ? { ...PREVIEW, ...PREVIEW.turbo } : PREVIEW;
  if (t < press) return { rpm: idle01, throttle: 0 };
  if (t < lift) {
    const x = clamp01((t - press) / (peak - press));
    return { rpm: idle01 + (top - idle01) * (1 - (1 - x) ** 2), throttle: 1 };
  }
  const x = clamp01((t - lift) / 0.5);
  return { rpm: idle01 + (top - idle01) * (1 - x) ** 2, throttle: 0 };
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
  let wander = 0;        // slow random drift of the screech pitch, -1..1
  let samples = {};      // recordings once loaded
  let nextChirp = null;  // picks the next take of the tire chirp
  let loading = null;    // Promise of loadSamples()
  let envKind = 'open', envTimer = 0;
  let view = 'outside';  // 'outside' | 'cockpit'
  let windowOpen = 0, windowHeard = 0, windowRuns = 0; // setWindow(): side windows 0..1, as far as the filters follow them, motor -1..1
  let lift = null;       // the window motor while it runs: { level, out, srcs }
  let parts = {};        // engine parts, see setParts()
  let preview = null;    // garage preview: { voice, bus, end }
  const previewVoices = new Set(); // preview voices not stopped yet (one at most)
  let others = null;     // voices of the other cars in a room, built on first use
  let nature = null;     // waterfall, creek and birds, built on first use
  let surroundings = null; // setNature(), remembered before unlock()
  let harbour = null;      // the sounds of the port, built on first use
  const placeSamples = {}; // recordings of one place only (samples.js `place`), fetched when it is loaded
  const placeLoading = {};  // by place: its recordings are on the way or here
  const fires = { last: -1, ends: [], crackle: 0 }; // bursts of fireworks that still sound
  let inHall = false;      // under a roof: other reverb, less rain
  let hasTunnels = false, tunnel = 0, inTunnel = false; // setEnvironment(), setTunnel()
  let music = null;      // js/audio/music.js, built on unlock()
  const tune = { song: null, volume: 0.7, hushed: false }; // remembered before unlock()
  let radio = null;      // js/audio/radio.js, built on unlock()
  let introSrc = null;   // the sound of the intro while it plays: { src, level }
  let radioOn = false, handover = 0; // the player's switch, remembered before unlock(); timer between menu music and radio
  const weather = { rain: 0, wet: false }; // setWeather(), remembered before unlock()
  let rainVoice = null;  // { out, srcs, recorded, light, heavy } while rain plays
  const splashes = [];   // the last few splash recordings played
  const habit = createHabituation();
  const lastPlayed = {};
  const rand = seededRandom(17); // variation of the newer sounds, kept off Math.random
  // Driving state for the newer sounds.
  const drive = {
    burn: 0, curbPhase: 0.999, lastGear: null, whineCut: 0,
    hbUp: false, hbPlayed: false, lastPull: -1, lastRelease: -1,
    comp: null, lastBottom: [-1, -1, -1, -1], lastBump: [-1, -1, -1, -1],
    puddle: false, lastSplash: -1, gripped: true, lastChirp: -9,
  };
  const counts = { window: 0, thunder: 0, firework: 0, splash: 0, wipe: 0, handbrake: 0, release: 0, knock: 0, bottom: [0, 0, 0, 0], land: 0, chirp: 0, grains: { tireSqueal: 0, tireSqueal2: 0, tireSqueal3: 0 }, nitro: { start: 0, resume: 0, end: 0, empty: 0 } };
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
    // Last guard for radio and engine together: nothing below -2 dB (0.79) is touched; engine and turbo without the radio stay at about 0.65.
    const guard = ac.createDynamicsCompressor();
    guard.threshold.value = -2;
    guard.knee.value = 0;
    guard.ratio.value = 20;
    guard.attack.value = 0.001;
    guard.release.value = 0.12;
    guard.connect(gain(0.877, ac.destination)); // takes back the built-in make-up gain
    const under = gain(1, guard);
    ceiling.connect(under);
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

    const room = gain(1, master); // engine and tyres step back for a moment under the burst of a firework
    const loops = gain(0, room);
    g = { master, under, noise, loops, room, sfx: gain(1.5, master), radio: gain(volume, gain(RADIO_LEVEL, guard)), intro: gain(volume, gain(INTRO_LEVEL, guard)), layers: [], grains: null, envKind: null, impulses: new Map() };

    // Reverb send: both buses -> highpass (keeps engine rumble dry) -> convolver -> return.
    g.verb = ac.createConvolver();
    g.verb.normalize = false; // impulses are already unit energy
    g.verbView = gain(1, master); // halved in the cockpit
    g.tunnelView = gain(1, master);
    g.verbDuck = gain(1, g.verbView); // the road outside falls silent in a tunnel
    g.verbOut = gain(0, g.verbDuck);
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
    // Cockpit filter set (setView): every stage is transparent outside and crossfades in.
    const open = Math.min(20000, ac.sampleRate * 0.45);
    g.view = {};
    // Rasp, body and level that a tunnel adds (setTunnel); nothing outside.
    g.engineLoud = gain(1, loops);
    g.engineRasp = filter('peaking', 1900, 0.7, g.engineLoud);
    g.engineBody = filter('peaking', 190, 0.8, g.engineRasp);
    g.turboLoud = gain(1, loops);
    g.view.engine = gain(1, g.engineBody);
    g.view.boom = filter('peaking', 110, 1.1, g.view.engine);
    g.view.engineLp2 = filter('lowpass', open, -3, g.view.boom);
    g.view.engineLp = filter('lowpass', open, -3, g.view.engineLp2);
    g.engineIn = g.view.engineLp;                  // the exhaust of the engine voice plays into this
    // Intake, turbo and valve gear sit in front of the driver: they stay clear in the cockpit, where the exhaust is dull.
    // The turbo keeps the most highs, or its whistle would be gone.
    g.view.intake = gain(1, loops);
    g.view.intakeLp = filter('lowpass', open, -3, g.view.intake);
    g.view.turbo = gain(1, g.turboLoud);
    g.view.turboLp = filter('lowpass', open, -3, g.view.turbo);
    g.view.valves = gain(1, loops);
    g.view.tires = gain(1, loops);
    g.view.tiresLp = filter('lowpass', open, -3, g.view.tires);
    g.view.windLp = filter('lowpass', open, -3, loops);
    g.mechLoop = gain(1, loops);                    // gear whine, curb knocks
    g.mechShot = gain(1, g.sfx);                    // shifter, handbrake
    g.view.whine = gain(1, g.mechLoop);             // the whine gets even more in the cockpit
    g.nitroBus = gain(1, g.sfx);                    // nitro one-shots, cut by stopEngine()
    g.open = open;
    g.others = gain(0, master);                     // other cars of an online room, see updateOthers()
    g.view.othersUp = gain(1, g.others);
    g.view.others = filter('lowpass', open, -3, g.view.othersUp);
    g.others.connect(gain(0.5, verbIn));
    // Nature along the road (updateNature): water and birds have their own cockpit filter, the birds also ring in the valley.
    g.nature = gain(0, master);
    g.view.water = gain(1, g.nature);
    g.view.waterLp = filter('lowpass', open, -3, g.view.water);
    g.view.birds = gain(1, g.nature);
    g.view.birdsLp = filter('lowpass', open, -3, g.view.birds);
    g.natureEcho = gain(0, verbIn);
    g.view.birdsLp.connect(g.natureEcho);
    // Rain bed (setWeather): its own bus, independent of driving; the cockpit roof takes the highs off.
    g.rain = gain(1, master);
    g.view.rainLp = filter('lowpass', open, -3, g.rain);
    g.view.rain = gain(1, g.view.rainLp);

    g.tires = gain(1, g.view.tiresLp);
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
    g.wash = layer([filter('lowpass', 620, 0.6)], 0.8, g.tires); // water thrown against the wheel arches
    g.gravel = layer([filter('lowpass', 260, 0.9)], 1.7);
    g.stones = layer([filter('bandpass', 1500, 1.1)], 2.0);
    g.grass = layer([filter('lowpass', 150, 0.8)], 2.2);
    g.wind = layer([filter('bandpass', 420, 0.55)], 2.4, g.view.windLp);
    g.road = layer([filter('lowpass', 190, 0.6)], 2.6);
    // Open side windows: air that rushes past both ears, each side its own, and a rumble in the cabin. Only in the cockpit.
    const atEar = (side) => { const p = ac.createStereoPanner?.() ?? ac.createGain(); if (p.pan) p.pan.value = side; p.connect(loops); return p; };
    g.gusts = [-0.75, 0.75].map((side, k) => layer([filter('bandpass', 620, 0.5)], 0.4 + 1.3 * k, atEar(side)));
    g.rumble = layer([filter('lowpass', 85, 0.9)], 1.9);

    // Nitro burn: a hiss band whose tone rises over the burn, a little high air, and a low flame roar
    // (the recording once loaded, until then lowpassed noise).
    g.nitroHiss = layer([filter('highpass', 900, -3), filter('bandpass', 1500, 0.8)], 2.8);
    g.nitroAir = layer([filter('bandpass', 6500, 0.7)], 1.1);
    g.nitroRoar = gain(0, loops);
    g.layers.push(g.nitroRoar);
    g.roarSynth = layer([filter('lowpass', 120, 1.6)], 0.3, g.nitroRoar);

    // Gear whine: a triangle at the mesh frequency, softened by a band around it.
    g.whineLevel = gain(0, g.view.whine);
    g.layers.push(g.whineLevel);
    g.whineTone = filter('bandpass', 1000, 2.5, g.whineLevel);
    g.whineOsc = ac.createOscillator();
    g.whineOsc.type = 'triangle';
    g.whineOsc.frequency.value = 1000;
    g.whineOsc.connect(g.whineTone);
    g.whineOsc.start();

    applyView(true);
    buildTunnel();
    return true;
  }

  // --- cockpit view --------------------------------------------------------------------------
  /** How much of the outside gets in, 0..1: the first hand's width of an open window lets in the most. */
  const letIn = () => (view === 'cockpit' ? 1 - (1 - windowOpen) ** 1.7 : 0);

  /** Target of every cockpit stage for a view, with the side windows open. Gains go over evenly, cutoffs by their ratio. */
  function viewTargets(kind) {
    const c = kind === 'cockpit', w = letIn(), shut = closedTargets(kind);
    if (!c || w === 0) return shut;
    const wide = new Map([
      [g.view.engineLp.frequency, 6500], [g.view.engineLp2.frequency, 9000], [g.view.boom.gain, 3.5], [g.view.engine.gain, 1.25],
      [g.view.intakeLp.frequency, 3200], [g.view.turboLp.frequency, 9000], [g.view.turbo.gain, 1.3],
      [g.view.tires.gain, 1], [g.view.tiresLp.frequency, 8000], [g.view.windLp.frequency, 1600], [g.view.others.frequency, 9000], [g.view.othersUp.gain, 1.35],
      [g.view.waterLp.frequency, 8000], [g.view.water.gain, 1.1], [g.view.birdsLp.frequency, 10000], [g.view.birds.gain, 1.15],
      [g.view.rainLp.frequency, 6000], [g.view.rain.gain, 1.15], [g.verbView.gain, 0.85], [g.tunnelView.gain, 1.3],
    ]);
    return shut.map(([param, v, log]) => {
      const to = wide.get(param);
      return to === undefined ? [param, v, log] : [param, log ? v * (Math.min(to, g.open) / v) ** w : v + (to - v) * w, log];
    });
  }

  /** The same with the windows closed. */
  function closedTargets(kind) {
    const c = kind === 'cockpit';
    return [
      [g.view.engineLp.frequency, c ? 1700 : g.open, true],
      [g.view.engineLp2.frequency, c ? 2400 : g.open, true],
      [g.view.boom.gain, c ? 5 : 0],          // dB, cabin boom
      [g.view.engine.gain, c ? 0.85 : 1],
      [g.view.intake.gain, c ? 1.6 : 0.7],
      [g.view.intakeLp.frequency, c ? 2000 : g.open, true],
      [g.view.turbo.gain, c ? 1.2 : 1],
      [g.view.turboLp.frequency, c ? 5200 : g.open, true],
      [g.view.valves.gain, c ? 0.3 : 0.25],
      [g.view.tires.gain, c ? 0.5 : 1],       // -6 dB
      [g.view.tiresLp.frequency, c ? 2600 : g.open, true],
      [g.view.windLp.frequency, c ? 800 : g.open, true],
      [g.view.others.frequency, c ? 2000 : g.open, true], // from outside through the glass
      [g.view.othersUp.gain, 1],
      [g.view.waterLp.frequency, c ? 1200 : g.open, true],
      [g.view.water.gain, c ? 0.7 : 1],
      [g.view.birdsLp.frequency, c ? 2800 : g.open, true], // higher than the water, or nothing would be left of them
      [g.view.birds.gain, c ? 0.75 : 1],
      [g.view.rainLp.frequency, c ? 1100 : g.open, true], // drumming on the roof
      [g.view.rain.gain, c ? 1.4 : 1],
      [g.verbView.gain, c ? 0.5 : 1],
      [g.tunnelView.gain, c ? 0.85 : 1],      // a tunnel gets through the glass
      [g.mechLoop.gain, c ? 1.5 : 1],         // +3.5 dB
      [g.mechShot.gain, c ? 1.5 : 1],
      [g.view.whine.gain, c ? 2 : 1],
    ];
  }

  /** Move every stage to the current view: at once (while building) or over VIEW_FADE without a click. */
  function applyView(instant) {
    const t = ac.currentTime;
    for (const [param, value, log] of viewTargets(view)) {
      if (instant) { param.value = value; continue; }
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
      else { const now = param.value; param.cancelScheduledValues(t); param.setValueAtTime(now, t); }
      if (log) param.exponentialRampToValueAtTime(value, t + VIEW_FADE);
      else param.linearRampToValueAtTime(value, t + VIEW_FADE);
    }
  }

  const set = (param, value, tau = 0.05) => param.setTargetAtTime(value, ac.currentTime, tau);

  /** Bus level that falls to nothing by itself when the calls stop coming. */
  function keepUp(param, v, t) {
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, 0.05);
    param.setTargetAtTime(0, t + LOOP_TIMEOUT, 0.06);
  }

  /** Silence everything that loops; the next update() brings it back. */
  function muteLoops() {
    const t = ac.currentTime;
    g.loops.gain.cancelScheduledValues(t);
    g.loops.gain.setTargetAtTime(0, t, 0.015);
    for (const level of g.layers) set(level.gain, 0, 0.02);
    g.others.gain.cancelScheduledValues(t);
    g.others.gain.setTargetAtTime(0, t, 0.015);
    for (const p of [g.nature.gain, g.natureEcho.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, 0.015); }
  }

  // --- weather -------------------------------------------------------------------------------
  /**
   * Rain bed. With recordings: light and heavy rain, mixed by strength, each twice at slightly different
   * speeds so that the loops never line up again. Without them: a fine hiss, the patter of drops on the road
   * and a low wash, three noise bands from different points of the shared noise.
   * Built when rain starts, rebuilt when the recordings arrive, stopped and dropped when it ends.
   */
  function buildRain(recorded) {
    const t = ac.currentTime, out = gain(0, g.view.rain);
    if (recorded) {
      const shelf = filter('lowshelf', 320, 0, out); // takes back the rumble of the recording place
      shelf.gain.value = -9;
      const loops = (key) => {
        const bus = gain(0, shelf), level = (SAMPLES[key].gain ?? 1) * Math.SQRT1_2;
        return { bus, srcs: [1, 0.93].map((rate, i) => {
          const src = ac.createBufferSource();
          src.buffer = samples[key];
          src.loop = true;
          src.playbackRate.value = rate;
          src.connect(gain(level, bus));
          src.start(t, i * samples[key].duration * 0.45);
          return src;
        }) };
      };
      const light = loops('rainLight'), heavy = loops('rainHeavy');
      return { out, recorded, light: light.bus.gain, heavy: heavy.bus.gain, srcs: [...light.srcs, ...heavy.srcs] };
    }
    const band = (type, freq, q, level, offset) => {
      const src = ac.createBufferSource();
      src.buffer = g.noise;
      src.loop = true;
      src.connect(filter(type, freq, q, gain(level, out)));
      src.start(t, offset);
      return src;
    };
    return { out, recorded, srcs: [band('bandpass', 5200, 0.6, 0.9, 0.3), band('bandpass', 1500, 0.9, 1.1, 1.4), band('lowpass', 420, 0.5, 1.6, 2.2)] };
  }

  function dropRain(tau) {
    if (!rainVoice) return;
    const { out, srcs } = rainVoice, t = ac.currentTime;
    rainVoice = null;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, tau);
    for (const s of srcs) { s.stop(t + tau * 10); s.onended = () => s.disconnect(); }
    if (ac !== opts.context) setTimeout(() => out.disconnect(), tau * 10000 + 400);
  }

  function applyWeather() {
    if (!g) return;
    if (!(weather.rain > 0)) { dropRain(0.08); return; }
    const recorded = !!(samples.rainLight && samples.rainHeavy);
    if (rainVoice && rainVoice.recorded !== recorded) dropRain(0.25); // the recordings just arrived: fade over
    rainVoice ??= buildRain(recorded);
    set(rainVoice.out.gain, WEATHER.rain * weather.rain * (recorded ? WEATHER.recorded : 1), 0.25);
    if (!recorded) return;
    const mix = rainMix(weather.rain);
    set(rainVoice.light, mix.light, 0.05);
    set(rainVoice.heavy, mix.heavy, 0.05);
  }

  /**
   * Thunder `delay` s after the flash (sound is slower than light). A near strike first cracks, high and
   * short; every strike rolls: the recording, slower and duller the farther away it is, over a low rumble that
   * swells and fades over seconds, with a second roll behind it. Without the recording the rumble plays alone.
   */
  function playThunder(power, delay) {
    const near = clamp01(1 - delay / WEATHER.near);
    const long = 2.4 + 1.6 * power;
    if (near > 0) burst(0.28, { type: 'highpass', freq: 2600, q: 0.6, level: 0.45 * power * near, when: delay, to: 1400 });
    const under = samples.thunder ? 0.35 : 1; // level of the synthesized rumble
    if (samples.thunder) {
      const far = clamp01(delay / 5);
      sample(samples.thunder, { rate: 1.05 - 0.25 * far + 0.12 * (rand() - 0.5), type: 'lowpass', freq: 3200 - 2400 * far, level: power * (0.62 - 0.2 * far), when: delay });
    }
    burst(long, { freq: 220, q: 0.8, level: 2.2 * under * power * (0.65 + 0.35 * near), when: delay, attack: 0.03 + 0.25 * (1 - near), to: 55, offset: spot() });
    burst(long * 0.8, { freq: 140, q: 0.9, level: 1.6 * under * power, when: delay + 0.35 + 0.5 * rand(), attack: 0.3, to: 45, offset: spot() });
  }

  /**
   * A burst of fireworks from a recording: never the last one again, a little higher or lower each time, duller from far away and quieter
   * when others still sound. Without the recording a soft dull thud. The engine steps back only a little.
   */
  function playFirework(p, when, crackle) {
    const t = ac.currentTime + when, buffer = samples.firework ?? placeSamples.firework, { cuts, crackle: first } = SAMPLES.firework;
    fires.ends = fires.ends.filter((end) => end > t);
    const level = p / Math.sqrt(1 + 0.8 * fires.ends.length), dull = 7500 - 4500 * clamp01(when / 0.8);
    g.room.gain.setTargetAtTime(1 - 0.2 * p, t, 0.02);
    g.room.gain.setTargetAtTime(1, t + 0.25, 0.3);
    if (!buffer) { burst(1.1, { freq: 420, q: 0.6, level: 0.9 * level, when, attack: 0.006, to: 60, offset: spot() }); fires.ends.push(t + 1); return; }
    const long = crackle && fires.crackle < t, from = long ? first : 0, count = long ? cuts.length - first : first;
    let k = from + Math.floor(rand() * count);
    if (k === fires.last) k = from + (k - from + 1) % count;
    const [offset, duration] = cuts[k], rate = 0.93 + 0.13 * rand();
    sample(buffer, { rate, offset, duration, level: FIREWORK * level, when, type: 'lowpass', freq: dull, q: 0.5 });
    fires.last = k; fires.ends.push(t + 1.6); if (long) fires.crackle = t + duration / rate;
  }

  /**
   * Tires driving through standing water: a heavy slosh and a spray that hisses away. With recordings one of
   * them (never the last one again) plays slowed down over a quieter slosh.
   */
  function playSplash(power) {
    const keys = SPLASHES.filter((k) => samples[k] && k !== splashes.at(-1));
    const key = keys[Math.floor(rand() * keys.length)];
    if (key) {
      splashes.push(key);
      if (splashes.length > 8) splashes.shift();
      sample(samples[key], { rate: 0.68 + 0.16 * rand(), type: 'lowpass', freq: 2500 + 6000 * power, level: 0.6 * power * (SAMPLES[key].gain ?? 1) });
    }
    burst(0.35, { type: 'bandpass', freq: 1300, q: 0.9, level: (key ? 0.25 : 0.55) * power, to: 450, offset: spot() });
    if (key) return;
    burst(0.55, { type: 'highpass', freq: 3200, q: 0.5, level: 0.22 * power, when: 0.03, attack: 0.03, to: 2200, offset: spot() });
  }

  /**
   * One wiper sweep of `sweep` s: rubber on wet glass up and back, a soft knock where the arms turn, the motor
   * under it. Quiet and never quite the same, because it repeats for as long as it rains.
   */
  function playWipe(sweep) {
    const half = sweep / 2, bus = g.mechShot;
    for (const back of [0, 1]) {
      const f = (back ? 820 : 980) * (0.92 + 0.16 * rand());
      burst(half * 0.92, { type: 'bandpass', freq: f, to: f * 1.35, q: 1.1, level: 0.065 * (0.8 + 0.4 * rand()), when: back * half, attack: half * 0.35, bus, offset: spot() });
      tone(88 + 5 * rand(), 0.06, { level: 0.03, to: 60, when: (back + 0.96) * half, attack: 0.006, bus });
    }
    burst(sweep, { type: 'lowpass', freq: 190, q: 1, level: 0.06, attack: sweep * 0.2, bus, offset: spot() });
  }

  /** Filters, echo and rasp for how far the side windows are open. */
  function applyWindow() {
    windowHeard = windowOpen;
    if (!g || view !== 'cockpit') return;
    applyView(false); tuneRasp(); applyEcho();
  }

  /** Wind at the open windows: grows with the square of the speed and swells a little, so that it is never a steady hiss. */
  function updateGusts(speed, step) {
    const w = letIn(), v = clamp01(speed / GUST.full), t = ac.currentTime;
    gustTime += step;
    for (const k of [0, 1]) {
      const swell = 1 + 0.16 * Math.sin(gustTime * (1.7 + 0.6 * k) + 2 * k) + 0.12 * Math.sin(gustTime * (4.3 - 0.9 * k));
      g.gusts[k].level.setTargetAtTime(w * v * v * GUST.rush * swell, t, 0.08);
      g.gusts[k].filters[0].frequency.setTargetAtTime(420 + 520 * v, t, 0.15);
    }
    g.rumble.level.setTargetAtTime(w * v * v * GUST.rumble * (1 + 0.3 * Math.sin(gustTime * 7.1) * Math.sin(gustTime * 1.3)), t, 0.05);
  }
  let gustTime = 0;

  /** Motor of the side windows: a small whirr behind the door card, a little slower and lower going up (dir -1). */
  function startLift(dir) {
    const t = ac.currentTime, up = dir < 0, out = gain(0, g.mechShot), body = filter('bandpass', 620, 0.8, out), srcs = [];
    for (const [f, v] of [[up ? 96 : 108, 0.5], [up ? 193 : 217, 0.3]]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.6, t); o.frequency.setTargetAtTime(f, t, 0.05);
      o.connect(gain(v, body)); o.start(); srcs.push(o);
    }
    const n = ac.createBufferSource(); // the glass in its rubber guide
    n.buffer = g.noise; n.loop = true; n.connect(filter('bandpass', up ? 1500 : 1250, 1.4, gain(0.5, out))); n.start(0, 2.9 * rand()); srcs.push(n);
    lift = { dir, out, srcs };
    counts.window++;
  }
  /** end: it has reached the sill or the frame, a soft knock; else the switch was let go. */
  function stopLift(end) {
    if (!lift) return;
    const { out, srcs, dir } = lift, t = ac.currentTime;
    lift = null;
    out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.02);
    for (const s of srcs) s.stop(t + 0.15);
    srcs[0].onended = () => out.disconnect();
    if (end) { tone(dir > 0 ? 92 : 128, 0.09, { level: 0.1, to: 55, attack: 0.003, bus: g.mechShot }); burst(0.06, { type: 'lowpass', freq: dir > 0 ? 420 : 700, q: 0.8, level: 0.08, bus: g.mechShot }); }
  }

  /** Cut nitro one-shots that are still ringing (stopEngine): a fresh bus takes over. */
  function cutNitro() {
    const old = g.nitroBus, t = ac.currentTime;
    old.gain.cancelScheduledValues(t);
    old.gain.setTargetAtTime(0, t, 0.012);
    g.nitroBus = gain(1, g.sfx);
    if (ac !== opts.context) setTimeout(() => old.disconnect(), 300);
    drive.burn = 0;
  }

  const cabin = () => CABIN[engineProfile(wantedSpec).name];

  function ensureEngine() {
    if (wantedSpec && !engine && running()) {
      engine = createEngineVoice(ac, g.engineIn, g.noise, wantedSpec, samples, { intake: g.view.intakeLp, turbo: g.view.turboLp, valves: g.view.valves });
      g.view.boom.frequency.value = cabin().boom;
      engine.setParts?.(parts);
      applyEcho();
      tunePops();
    }
  }

  const tunePops = () => engine?.setPopLevel?.(1 + (TUNNEL.pops - 1) * tunnel);
  // An open window lets the rasp through by itself.
  const tuneRasp = () => set(g.engineRasp.gain, (view === 'cockpit' ? TUNNEL.raspCockpit + (TUNNEL.rasp + 2 - TUNNEL.raspCockpit) * letIn() : TUNNEL.rasp) * tunnel, 0.07);

  /** Echo of the own exhaust pops for the surroundings and the view. */
  function applyEcho() {
    const inside = view === 'cockpit' ? ECHO_INSIDE + (0.8 - ECHO_INSIDE) * letIn() : 1;
    engine?.setEcho?.(ECHOES[inTunnel ? 'tunnel' : surround()].map(([delay, level, dull]) => [delay, level * inside, dull]));
  }

  // --- garage preview ----------------------------------------------------------------------------
  /** Stop a preview voice and free its bus once it is silent. */
  function dropPreview(p) {
    if (!previewVoices.has(p)) return;
    previewVoices.delete(p);
    p.voice.stop();
    if (ac !== opts.context) setTimeout(() => p.bus.disconnect(), 500);
  }

  /** Silence the running preview within 50 ms (stopPreview, startEngine, stopEngine, suspend). */
  function stopPreview() {
    for (const p of previewVoices) if (p !== preview) dropPreview(p); // ended on their own
    const p = preview;
    if (!p) return;
    preview = null;
    clearTimeout(p.timer);
    const param = p.bus.gain, t = ac.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
    else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
    param.setTargetAtTime(0, t, PREVIEW.cut);
    dropPreview(p);
  }

  /** One scripted rev blip through its own engine voice; replaces a running preview. */
  function startPreview(spec, want) {
    stopPreview();
    const t0 = ac.currentTime, turbo = !!want?.turbo, { length, fadeAt } = turbo ? PREVIEW.turbo : PREVIEW;
    const bus = gain(0, g.master);
    bus.gain.setValueAtTime(PREVIEW.level, t0);
    bus.gain.setTargetAtTime(0, t0 + fadeAt, PREVIEW.release);
    const voice = createEngineVoice(ac, bus, g.noise, spec, samples, { spoolUp: PREVIEW.spoolUp, whine: PREVIEW.whine });
    voice.setParts({ turbo, intake: want?.intake === 'cold-air' ? 'cold-air' : 'stock' });
    // Engine state the voice reads; gear stays put (neutral), so no shift cut.
    const idle01 = engineProfile(spec).idle / (spec?.redline || 7000);
    const car = { rpm: idle01, throttle: 0, gear: 0, boosting: 0 };
    for (let k = 0, t = 0; t <= length + 1e-9; k++, t = k * PREVIEW.step) {
      Object.assign(car, previewRev(t, idle01, turbo));
      voice.update(car, PREVIEW.step, t0 + t);
    }
    const p = { voice, bus, end: t0 + length, timer: 0 };
    preview = p;
    previewVoices.add(p);
    if (ac !== opts.context) {
      p.timer = setTimeout(() => { if (preview === p) preview = null; dropPreview(p); }, (length + 0.4) * 1000);
    }
  }

  // --- recordings and surroundings -------------------------------------------------------------
  /** Fetch the recordings once; until (or unless) they arrive everything stays synthesized. */
  function loadOnce() {
    if (loading) return;
    const apply = (s) => {
      samples = s && typeof s === 'object' ? s : {};
      setupGrains();
      setupRoar();
      applyWeather();
      engine?.setSamples?.(samples);
      return samples;
    };
    const given = opts.samples;
    // Samples handed over as a plain object (tests, or {} for synth only) are in place at once.
    if (given && typeof given.then !== 'function') loading = Promise.resolve(apply(given));
    else loading = Promise.resolve(given ?? loadSamples(ac, undefined, (s) => !s.place)).then(apply).catch(() => samples);
  }

  /** Recordings of the port or the expressway, once, as soon as it is loaded; the reverb of the port's hall is computed here too and not on the way in. */
  function loadPlace() {
    const place = hasTunnels ? 'expressway' : surroundings?.places ? 'harbour' : null, here = (s) => s.place === place || s.also === place;
    if (!ac || !place || placeLoading[place]) return;
    placeLoading[place] = opts.samples ? Promise.resolve() : loadSamples(ac, undefined, here).then((s) => {
      Object.assign(placeSamples, s);
      if (Object.keys(SAMPLES).some((k) => here(SAMPLES[k]) && !placeSamples[k])) placeLoading[place] = null; // some failed: the next time the place is loaded they get another try
    });
    if (place === 'harbour') impulse('hall');
  }

  /** In or out of the hall over the road. */
  function shelter(inside) {
    if (!g) return;
    if ((g.sheltered ?? 0) !== inside) { g.sheltered = inside; set(g.rain.gain, 1 - 0.75 * inside, 0.08); }
    const hall = inside > (inHall ? 0.3 : 0.6);
    if (hall !== inHall) { inHall = hall; applyEnvironment(); applyEcho(); }
  }

  /** Reverb of the tunnels beside that of the road, so that one can fade into the other. Built with the track: its impulse takes a moment. */
  function buildTunnel() {
    if (hasTunnels) loadPlace(); // else setNature() does it, when it knows the new track
    if (!g || g.tunnel || !hasTunnels) return;
    const verb = ac.createConvolver(), out = gain(ENVIRONMENTS.tunnel.wet, g.tunnelView);
    verb.normalize = false;
    verb.buffer = impulse('tunnel');
    verb.connect(out);
    const send = gain(0, filter('highpass', 130, 0.7, verb));
    g.loops.connect(gain(0.6, send));
    g.engineLoud.connect(gain(TUNNEL.send, send));
    g.sfx.connect(send);
    g.others.connect(gain(0.6, send));
    g.tunnel = { send };
  }

  /** Squeal recordings: grains -> highpass -> lowpass (brightness) -> level -> tire bus. */
  function setupGrains() {
    if (!g || g.grains) return;
    const sources = squealSources(samples);
    if (!sources.length) return;
    const level = gain(0, g.tires);
    const tone = filter('lowpass', 6000, 0.5, level);
    const input = filter('highpass', 220, 0.6, tone);
    g.layers.push(level);
    g.grains = { sources, level, tone, input, at: 0, fadeIn: 0.03, active: new Set() };
  }

  /** Flame roar recording under the nitro hiss, replacing the synthesized roar. */
  function setupRoar() {
    const buffer = samples.fireRoar;
    if (!g || g.roarRec || !(buffer?.duration > 0.5)) return;
    g.roarRec = gain(0.55, g.nitroRoar);
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(filter('lowpass', 420, -3, g.roarRec));
    s.start(0, rand() * buffer.duration);
  }

  function grain(G, src, gr, at, rate) {
    const s = ac.createBufferSource();
    s.buffer = src.buffer;
    s.playbackRate.value = rate * src.ratio * gr.jitter;
    const env = ac.createGain();
    const level = gr.gain * src.gain;
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(FADE_IN.map((v) => v * level), at, gr.fadeIn);
    env.gain.setValueCurveAtTime(FADE_OUT.map((v) => v * level), at + gr.length - gr.fadeOut, gr.fadeOut);
    s.connect(env).connect(G.input);
    s.start(at, gr.offset);
    s.stop(at + gr.length + 0.01);
    const voice = { src: s, jitter: gr.jitter * src.ratio };
    G.active.add(voice);
    counts.grains[src.key]++;
    s.onended = () => { G.active.delete(voice); env.disconnect(); };
  }

  /** Keep the squeal grains coming while the squeal is audible; follow pitch and brightness. */
  function driveGrains(level, dry, speed01, meanLoad, frontShare) {
    const G = g.grains, t = ac.currentTime;
    const rate = clamp(0.9 + 0.2 * dry + 0.12 * speed01 - 0.08 * (meanLoad - 1) + 0.025 * wander + 0.12 * frontShare, GRAIN_RATE[0], GRAIN_RATE[1]);
    set(G.level.gain, level * 0.85);
    set(G.tone.frequency, (2600 + 4200 * dry + 1800 * speed01) * habit.bright, 0.08);
    for (const v of G.active) v.src.playbackRate.setTargetAtTime(rate * v.jitter, t, 0.06);
    if (level < 0.003) return; // silent: let the running grains end, start again when needed
    if (G.at < t + 0.005) { G.at = t + 0.01; G.fadeIn = 0.03; }
    while (G.at < t + GRAIN_AHEAD) {
      // Each grain comes from a randomly chosen recording; the crossfade matches the previous grain.
      const src = G.sources[Math.floor(Math.random() * G.sources.length)];
      const gr = src.plan.next();
      gr.fadeIn = G.fadeIn;
      G.fadeIn = gr.fadeOut;
      grain(G, src, gr, G.at, rate);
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
  const surround = () => (inHall ? 'hall' : envKind);
  function applyEnvironment() {
    if (!g || g.envKind === surround()) return;
    g.envKind = surround();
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
  function envelope(level, attack, duration, t, bus = g.sfx) {
    const n = gain(0, bus);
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
  function tone(freq, duration, { type = 'sine', level = 0.2, when = 0, attack = 0.004, to = freq, bus } = {}) {
    const t = ac.currentTime + when;
    const n = envelope(level, attack, duration, t, bus);
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    o.connect(n);
    play(o, n, t, duration);
  }
  function burst(duration, { type = 'lowpass', freq = 800, q = 0.7, level = 0.3, when = 0, attack = 0.002, to = freq, bus, offset } = {}) {
    const t = ac.currentTime + when;
    const n = envelope(level, attack, duration, t, bus);
    const f = filter(type, freq, q, n);
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + duration);
    const s = ac.createBufferSource();
    s.buffer = g.noise;
    s.loop = true;
    s.connect(f);
    play(s, n, t, duration, offset ?? Math.random() * 2);
  }

  /**
   * Play (a part of) a recording once: 3 ms fade in, 6 ms fade out, optional filter.
   * @param {AudioBuffer} buffer
   * @param {{ rate?, offset?, duration?, level?, when?, type?, freq?, q?, bus? }} o duration in buffer seconds
   */
  function sample(buffer, { rate = 1, offset = 0, duration, level = 0.3, when = 0, type, freq = 1000, q = 0, bus = g.sfx } = {}) {
    const t = ac.currentTime + when;
    const len = Math.max(0.02, (duration ?? buffer.duration - offset) / rate);
    const n = gain(0, bus);
    n.gain.setValueAtTime(0, t);
    n.gain.linearRampToValueAtTime(level, t + 0.003);
    n.gain.setValueAtTime(level, t + len - 0.006);
    n.gain.linearRampToValueAtTime(0, t + len);
    const f = type ? filter(type, freq, q, n) : null;
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    s.connect(f ?? n);
    s.start(t, offset);
    s.stop(t + len + 0.02);
    s.onended = () => { s.disconnect(); f?.disconnect(); n.disconnect(); };
  }

  /** Noise offset for the newer sounds (seeded, so tests stay reproducible). */
  const spot = () => rand() * 2;

  // --- nitro ---------------------------------------------------------------------------------
  /** `bus`: the own car, or another one of a room (js/audio/others.js). */
  const NITRO = {
    /**
     * Ignition: gas rushes out, catches fire with a swelling "whoomph", and the blast hits at its peak, 50-60 ms after
     * the key. Pitch, balance and timing differ a little every time. Without these recordings: valve "pssht" and thump.
     */
    start(bus = g.nitroBus) {
      const { nitroGas, nitroFlame, nitroBang } = samples;
      if (nitroGas && nitroFlame && nitroBang) {
        const gas = rand(), flameRate = 1.1 + 0.3 * rand(), hit = SAMPLES.nitroFlame.peak / flameRate;
        sample(nitroGas, { rate: 0.92 + 0.16 * rand(), type: 'highpass', freq: 900, level: 0.34 + 0.12 * gas, bus });
        if (samples.nitroIgnite) sample(samples.nitroIgnite, { rate: 0.94 + 0.12 * rand(), type: 'highpass', freq: 900, level: 0.4 - 0.16 * gas, bus });
        sample(nitroFlame, { rate: flameRate, level: 0.4 + 0.08 * rand(), bus });
        sample(nitroBang, { rate: 0.86 + 0.2 * rand(), level: 0.5 + 0.08 * rand(), when: hit, bus });
        tone(66, 0.24, { level: 0.22, to: 36, attack: 0.004, when: hit, bus });
        return;
      }
      if (samples.nitroIgnite) sample(samples.nitroIgnite, { rate: 0.96 + 0.08 * rand(), type: 'highpass', freq: 900, level: 0.5, bus });
      else {
        burst(0.7, { type: 'highpass', freq: 2600, to: 4200, q: 0, level: 0.3, attack: 0.004, bus, offset: spot() });
        burst(0.45, { type: 'bandpass', freq: 7000, to: 5000, q: 0.8, level: 0.25, attack: 0.003, bus, offset: spot() });
      }
      tone(72, 0.2, { level: 0.32, to: 38, attack: 0.003, bus });
      burst(0.12, { freq: 260, to: 90, level: 0.18, attack: 0.002, bus, offset: spot() });
    },
    /** A burn picked up again within REIGNITE_GAP: only a soft hiss onset. */
    resume(bus = g.nitroBus) {
      burst(0.3, { type: 'bandpass', freq: 2600, to: 3400, q: 0.8, level: 0.06, attack: 0.07, bus, offset: spot() });
    },
    /** Burn over: a short release "pfff". */
    end(bus = g.nitroBus) {
      if (samples.nitroEnd) sample(samples.nitroEnd, { rate: 0.98 + 0.04 * rand(), type: 'lowpass', freq: 7000, level: 0.26, bus });
      else burst(0.45, { type: 'bandpass', freq: 3600, to: 900, q: 0.9, level: 0.16, attack: 0.006, bus, offset: spot() });
    },
    /** Bar ran dry while the key is held: the hiss sputters out in four quick cuts. */
    empty() {
      for (let k = 0; k < 4; k++) {
        burst(0.055, { type: 'bandpass', freq: 2800 - 350 * k, q: 0.9, level: 0.13 * (1 - 0.2 * k), attack: 0.004, when: k * 0.085 + rand() * 0.012, bus: g.nitroBus, offset: spot() });
      }
      tone(95, 0.09, { level: 0.07, to: 55, when: 0.34, bus: g.nitroBus });
    },
  };

  // --- mechanical and impact one-shots -------------------------------------------------------------
  /**
   * Handbrake pulled. Used constantly in a drift, so no two pulls sound alike: a random take of the recording
   * (a short lever clack, a partial ratchet or the full ratchet, random start, pitch and tone), quieter the more
   * often it is pulled in a row (`habit`), and mostly an in-car sound.
   */
  function handbrakePull(habit = 1) {
    const rec = samples.handbrake, [at, len] = SAMPLES.handbrake.pull;
    const level = 0.3 * habit * (view === 'cockpit' ? 1 : HANDBRAKE_HABIT.outside) * (0.8 + 0.4 * rand());
    if (rec) {
      const take = rand();
      // clack: only the final clunk; partial: the last part of the ratchet; full: the whole pull.
      const from = take < 0.4 ? len * (0.62 + 0.08 * rand()) : take < 0.8 ? len * (0.25 + 0.2 * rand()) : len * 0.05 * rand();
      sample(rec, { offset: at + from, duration: len - from, rate: 0.9 + 0.2 * rand(), level,
        type: 'lowpass', freq: 3500 + 5500 * rand(), q: 0.3, bus: g.mechShot });
      // Now and then a low body knock under it, the lever arm hitting its stop.
      if (rand() < 0.35) tone(95 + 40 * rand(), 0.05, { level: level * 0.35, to: 60, when: 0.01, bus: g.mechShot });
    } else {
      for (let k = 0; k < 5; k++) burst(0.012, { type: 'bandpass', freq: 2900, q: 3, level: 0.09, when: k * 0.024, bus: g.mechShot, offset: spot() });
      tone(140, 0.07, { level: 0.12, to: 85, when: 0.13, bus: g.mechShot });
    }
  }
  /** Handbrake let go: a softer click, often left out when pulled in quick succession. */
  function handbrakeRelease(habit = 1) {
    if (rand() > 0.35 + 0.65 * habit) return;
    const rec = samples.handbrake, [at, len] = SAMPLES.handbrake.release;
    const level = 0.18 * habit * (view === 'cockpit' ? 1 : HANDBRAKE_HABIT.outside) * (0.8 + 0.4 * rand());
    if (rec) sample(rec, { offset: at, duration: len, rate: 0.92 + 0.16 * rand(), level, type: 'lowpass', freq: 3000 + 4000 * rand(), bus: g.mechShot });
    else {
      burst(0.03, { type: 'bandpass', freq: 1800, q: 2, level: 0.09, bus: g.mechShot, offset: spot() });
      tone(220, 0.04, { level: 0.05, to: 160, bus: g.mechShot });
    }
  }
  /** Curb knock at an absolute time: a low thump of the tire hitting the next block, plus a short slap. */
  function knock(at, level) {
    const when = Math.max(0, at - ac.currentTime);
    tone(70 + 20 * rand(), 0.05, { level, to: 42, when, attack: 0.002, bus: g.mechLoop });
    burst(0.03, { freq: 900, to: 300, level: level * 0.5, when, attack: 0.001, bus: g.mechLoop, offset: spot() });
    counts.knock++;
  }
  /** Suspension bottoming (strength 0..1): thud recording or synthesized slap, over a low thump. */
  function bottomOut(strength) {
    if (samples.thud) sample(samples.thud, { rate: 1.1 + 0.1 * rand(), level: 0.12 + 0.2 * strength });
    else burst(0.1, { type: 'bandpass', freq: 900, to: 400, q: 1, level: 0.08 + 0.15 * strength, offset: spot() });
    tone(68, 0.12, { level: 0.1 + 0.18 * strength, to: 42, attack: 0.002 });
  }
  /** A small bump, heard only inside the car. */
  function bump(strength) {
    tone(85 + 25 * rand(), 0.05, { level: 0.03 * strength, to: 55, attack: 0.002, bus: g.mechShot });
  }

  const SFX = {
    wall(i) {
      burst(0.16 + 0.2 * i, { freq: 500 + 1500 * i, to: 130, level: 0.25 + 0.5 * i });
      tone(105, 0.14 + 0.12 * i, { level: 0.2 + 0.45 * i, to: 42 });
      for (const [k, f] of [317, 523, 871, 1290].entries()) { // sheet metal
        tone(f * (0.97 + Math.random() * 0.06), 0.34 - k * 0.05, { type: 'triangle', level: 0.07 * i, when: 0.006 * k });
      }
    },
    contact(i) { // two cars touching: a hollow panel knock, plastic crackle on harder hits
      burst(0.09 + 0.1 * i, { freq: 700 + 900 * i, to: 180, level: 0.16 + 0.4 * i, offset: spot() });
      tone(120 + 25 * rand(), 0.1 + 0.1 * i, { level: 0.14 + 0.36 * i, to: 55 });
      if (samples.thud) sample(samples.thud, { rate: 1.15 + 0.2 * rand(), level: 0.1 + 0.3 * i });
      if (i > 0.35) for (let k = 0; k < 3; k++) burst(0.03, { type: 'bandpass', freq: 2200 + 1800 * rand(), q: 2, level: 0.12 * i, when: 0.02 + 0.05 * rand(), offset: spot() });
    },
    relay(i) { // turn signal: the relay behind the dash closes (1) with a tick and opens with a lower tock; hardly there from outside
      const k = view === 'cockpit' ? 1 : 0.4, up = i > 0.5;
      burst(0.009, { type: 'bandpass', freq: (up ? 3100 : 2300) * (0.98 + 0.04 * rand()), q: 2.4, level: 0.2 * k, attack: 0.001, bus: g.mechShot, offset: spot() });
      tone(up ? 640 : 470, 0.016, { type: 'triangle', level: 0.05 * k, attack: 0.001, bus: g.mechShot });
    },
    shift(i) {
      // Light and quick in the four, a heavy clunk with a thud of the driveline in the V8.
      const [pitch, heavy] = cabin().shift;
      i *= heavy;
      burst(0.035, { type: 'bandpass', freq: 1500 * pitch, q: 1.2, level: 0.16 * i });
      tone(150 * pitch, 0.06 / pitch, { level: 0.16 * i * heavy, to: 80 * pitch, when: 0.02 });
      burst(0.03, { type: 'bandpass', freq: 800 * pitch, q: 1.2, level: 0.14 * i, when: 0.045 });
      // Gear lever clunk, layered under it: quiet outside, clear in the cockpit (mechanical bus).
      if (samples.shifter) sample(samples.shifter, { rate: (0.95 + 0.1 * rand()) * pitch, level: 0.3 * i, when: 0.015, bus: g.mechShot });
      else {
        tone(95, 0.08, { level: 0.12 * i, to: 60, when: 0.015, bus: g.mechShot });
        burst(0.05, { freq: 520, to: 200, level: 0.08 * i, when: 0.02, bus: g.mechShot, offset: spot() });
      }
    },
    land(i) {
      tone(82, 0.2, { level: 0.2 + 0.4 * i, to: 36 });
      burst(0.14 + 0.1 * i, { freq: 420, to: 110, level: 0.12 + 0.35 * i });
      // Metal thud of the chassis plus a deep thump (40-80 Hz), both scaled by the impact.
      if (samples.thud) sample(samples.thud, { rate: 0.9 + 0.06 * rand(), level: 0.08 + 0.3 * i });
      else burst(0.12, { type: 'bandpass', freq: 1000, to: 500, q: 1, level: 0.06 + 0.22 * i, offset: spot() });
      tone(62, 0.26, { level: 0.1 + 0.35 * i, to: 40, attack: 0.003 });
      counts.land++;
    },
    bank(i) { // clean drift, points stored: pressure filling up, then a clear confirming fifth
      burst(0.34, { type: 'bandpass', freq: 500, to: 3200, q: 1.4, attack: 0.2, level: 0.14 * i });
      tone(392, 0.2, { type: 'triangle', level: 0.16 * i, when: 0.1 });
      tone(587.3, 0.42, { type: 'triangle', level: 0.2 * i, when: 0.19 });
      tone(1174.7, 0.36, { level: 0.06 * i, when: 0.19 });
    },
    close(i) { // a close pass: the air between two bodies, then a short high note
      burst(0.3, { type: 'bandpass', freq: 1500, to: 320, q: 0.8, attack: 0.07, level: 0.34 * i, offset: spot() });
      tone(784, 0.16, { type: 'triangle', level: 0.09 * i, when: 0.05 });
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
    count(i) { tone(587.3, 0.16, { type: 'triangle', level: 0.24 * i }); }, // 3, 2, 1
    go(i) {
      tone(1174.7, 0.5, { type: 'triangle', level: 0.26 * i });
      tone(587.3, 0.5, { type: 'triangle', level: 0.12 * i });
    },
    click(i) {
      tone(1250, 0.045, { type: 'triangle', level: 0.14 * i, attack: 0.0015, to: 820 });
    }
  };

  // --- tires ---------------------------------------------------------------------------------
  const mix = { dry: 0, damp: 0, wet: 0, puddle: 0, gravel: 0, grass: 0, dampRoll: 0, wetRoll: 0, puddleRoll: 0, gravelRoll: 0, grassRoll: 0 };

  /** The moment dry tires let go: a short recorded chirp in front of the squeal, no two in a row alike. */
  function chirp(dry, speed01) {
    const t = ac.currentTime;
    if (dry < CHIRP.off) drive.gripped = true;
    if (!(dry > CHIRP.on) || !drive.gripped) return;
    drive.gripped = false;
    if (t - drive.lastChirp < CHIRP.gap || !samples.tireChirp) return;
    drive.lastChirp = t;
    counts.chirp++;
    const [offset, duration] = SAMPLES.tireChirp.cuts[(nextChirp ??= createTakes(SAMPLES.tireChirp.cuts.length))()];
    sample(samples.tireChirp, { rate: 0.8 + 0.12 * rand() + 0.12 * speed01, offset, duration, level: CHIRP.level * (0.45 + 0.55 * dry), bus: g.tires });
  }

  const ROLL = { damp: 'dampRoll', wet: 'wetRoll', puddle: 'puddleRoll', gravel: 'gravelRoll', grass: 'grassRoll' }; // no key built per wheel and frame

  function updateTires(car, speed01, dt) {
    for (const k in mix) mix[k] = 0;
    let front = 0, all = 0;
    const share = (car.spec?.mass || 1300) * 9.81 / 4;
    let loadSum = 0;
    const wheels = car.wheels ?? [];
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      if (!w.grounded) continue;
      const load = clamp(Number.isFinite(w.load) ? w.load / share : 1, 0, 2);
      const slide = clamp01((clamp01(w.slip) - 0.12) / 0.88);
      const kind = ROAD[w.surface] ?? 'dry';
      const loud = slide * Math.sqrt(load) / 4;
      mix[kind] += loud;
      if (kind !== 'dry') mix[ROLL[kind] ?? `${kind}Roll`] += 0.25;
      if (kind === 'dry') loadSum += load * loud;
      all += loud;
      if (i < 2) front += loud;
    }
    // Two sliding rear wheels already are a full drift.
    const loud = (v) => Math.min(1, v * 2);
    const dry = loud(mix.dry + DAMP_SQUEAL * mix.damp);
    // Front tires pushed wide scrub and moan higher, spinning or sliding rear tires howl.
    const frontShare = all > 0.001 ? clamp01(front / all * 1.4 - 0.4) : 0;
    wander = clamp(wander * 0.96 + (Math.random() - 0.5) * 0.22, -1, 1);
    // More slip pushes the pitch up, more load pulls it down.
    const meanLoad = mix.dry > 0.001 ? loadSum / mix.dry : 1;
    const pitch = 760 + 300 * dry + 130 * speed01 - 110 * (meanLoad - 1) + 45 * wander + 180 * frontShare;
    habit.step(dry, car.slipAngle, dt);
    const squeal = dry ** 1.5 * (0.55 + 0.45 * Math.min(1, speed01 * 4)) * habit.level;
    // With the recording the synthesized squeal only adds a little edge; the tones go.
    const synth = g.grains ? 0.25 : 1;
    set(g.scrub.level, dry * (0.2 + 0.12 * frontShare) * (0.8 + 0.2 * habit.level));
    set(g.squeal.level, squeal * 0.4 * synth);
    set(g.squealHigh.level, squeal * 0.14 * synth * habit.bright);
    set(g.toneLevel.gain, g.grains ? 0 : squeal * 0.1);
    if (g.grains) driveGrains(squeal * (1 - 0.35 * frontShare), dry, speed01, meanLoad, frontShare);
    chirp(dry, speed01);
    set(g.squeal.filters[0].frequency, pitch, 0.06);
    set(g.squealHigh.filters[0].frequency, pitch * 2.13, 0.06);
    for (const { param, ratio } of g.tones) set(param, pitch * ratio, 0.06);

    // A wheel entering standing water at speed splashes once (wheels entering together share one splash).
    let puddle = false;
    for (const w of car.wheels ?? []) if (w.grounded && w.surface === 'puddle') puddle = true;
    const speed = Number.isFinite(car.speed) ? car.speed : 0;
    if (puddle && !drive.puddle && speed > WEATHER.splash && ac.currentTime - drive.lastSplash > WEATHER.splashGap) {
      drive.lastSplash = ac.currentTime;
      counts.splash++;
      playSplash(clamp01(speed / 30));
    }
    drive.puddle = puddle;

    // Damp: a thin film sizzles. Wet: a wide hiss. Standing water: spray and a deep wash against the car.
    const water = loud(mix.wet + mix.puddle);
    set(g.hiss.level, loud(mix.damp) * 0.12 + water * 0.27 + (mix.dampRoll * 0.05 + mix.wetRoll * 0.13 + mix.puddleRoll * 0.18) * speed01);
    set(g.hiss.filters[1].frequency, 5200 - 2300 * Math.min(1, mix.wetRoll + mix.puddleRoll) + 1500 * Math.max(water, loud(mix.damp)), 0.08);
    set(g.wash.level, water * 0.1 + (mix.wetRoll * 0.1 + mix.puddleRoll * 0.42) * Math.min(1, speed01 * 1.6), 0.04);
    set(g.gravel.level, mix.gravelRoll * Math.min(1, speed01 * 3) * 0.34 + loud(mix.gravel) * 0.3);
    set(g.stones.level, (mix.gravelRoll * Math.min(1, speed01 * 3) * 0.05 + loud(mix.gravel) * 0.1) * (0.75 + 0.25 * wander));
    set(g.grass.level, mix.grassRoll * Math.min(1, speed01 * 3) * 0.36 + loud(mix.grass) * 0.2);
  }

  // --- nitro burn and mechanical noises ----------------------------------------------------------
  /** Burn loop: hiss with a tone that rises over the burn, high air, flame roar. */
  function updateNitro(car, speed01, step) {
    const boost = clamp01(car.boosting);
    drive.burn = boost > 0.1 ? drive.burn + step : Math.max(0, drive.burn - step * 3);
    const rise = Math.min(1, drive.burn / 2.5);
    const tau = boost > 0 ? 0.04 : 0.08;
    set(g.nitroHiss.level, boost * 0.15, tau);
    set(g.nitroHiss.filters[1].frequency, 1500 + 2600 * rise + 500 * speed01, 0.15);
    set(g.nitroAir.level, boost * 0.04 * (0.4 + 0.6 * rise), tau);
    set(g.nitroRoar.gain, boost * 0.3, 0.07);
    set(g.roarSynth.level, g.roarRec ? 0 : 1, 0.05);
  }

  /** Curb rumble, gear whine, handbrake, bottoming and (in the cockpit) small bumps. */
  function updateMechanics(car, step) {
    const t = ac.currentTime;
    const wheels = car.wheels ?? [];
    const v = Math.abs(Number.isFinite(car.forwardSpeed) ? car.forwardSpeed : Number.isFinite(car.speed) ? car.speed : 0);

    // Curb rumble: one knock per curb block passed, louder with speed and with more wheels on the curb.
    let onCurb = 0;
    for (const w of wheels) if (w.grounded && w.surface === 'curb') onCurb++;
    if (onCurb && v > CURB_SPEED) {
      const d = v * step / CURB_STRIPE, level = 0.16 * Math.min(1, onCurb / 2) * (0.55 + 0.45 * Math.min(1, v / 30));
      let pos = drive.curbPhase, rem = d, used = 0;
      while (pos + rem >= 1) {
        used += 1 - pos; rem -= 1 - pos; pos = 0;
        knock(t + CURB_AHEAD + used / d * step, level * (0.85 + 0.3 * rand()));
      }
      drive.curbPhase = pos + rem;
    } else drive.curbPhase = 0.999; // the first block comes at once

    // Gear whine: quiet, louder on the overrun and in low gears; off in neutral and while shifting.
    if (drive.lastGear !== null && car.gear !== drive.lastGear) drive.whineCut = 0.16;
    drive.lastGear = car.gear;
    drive.whineCut = Math.max(0, drive.whineCut - step);
    const pitch = whinePitch(car);
    const on = pitch > 40 && drive.whineCut === 0 && !(car.internal?.shiftTimer > 0);
    const gearBoost = car.gear < 0 ? 1.5 : 1.35 - 0.15 * Math.min(4, car.gear - 1);
    const fade = Math.min(1, pitch / 300) * (pitch > 9000 ? Math.max(0, 1 - (pitch - 9000) / 4000) : 1);
    const whine = on ? 0.022 * (0.4 + 0.6 * (1 - clamp01(car.throttle))) * gearBoost * fade : 0;
    if (pitch > 0) {
      const f = Math.min(pitch, ac.sampleRate * 0.45);
      set(g.whineOsc.frequency, f, 0.02);
      set(g.whineTone.frequency, f, 0.02);
    }
    set(g.whineLevel.gain, whine, on ? 0.05 : 0.01);

    // Handbrake: a pull above 0.5, a softer release below 0.2, at most one pull per 0.35 s.
    const hb = clamp01(car.handbrake);
    if (hb > HANDBRAKE.pull && !drive.hbUp) {
      drive.hbUp = true;
      drive.hbPlayed = t - drive.lastPull >= HANDBRAKE.gap;
      if (drive.hbPlayed) {
        const since = t - drive.lastPull;
        drive.hbHabit = since < HANDBRAKE_HABIT.window
          ? Math.max(HANDBRAKE_HABIT.floor, Math.min(1, (drive.hbHabit ?? 1) + since / HANDBRAKE_HABIT.window) * HANDBRAKE_HABIT.step)
          : 1;
        drive.lastPull = t; counts.handbrake++; handbrakePull(drive.hbHabit);
      }
    } else if (hb < HANDBRAKE.release && drive.hbUp) {
      drive.hbUp = false;
      if (drive.hbPlayed && t - drive.lastRelease >= 0.2) { drive.lastRelease = t; counts.release++; handbrakeRelease(drive.hbHabit ?? 1); }
    }

    // Bottoming and small bumps from how fast each wheel compresses.
    if (!drive.comp) drive.comp = wheels.map((w) => clamp01(w.compression));
    for (let i = 0; i < Math.min(4, wheels.length); i++) {
      const w = wheels[i], c = clamp01(w.compression);
      const rate = step > 0 ? (c - (drive.comp[i] ?? c)) / step : 0;
      drive.comp[i] = c;
      if (!w.grounded || rate <= 0) continue;
      if (c > BOTTOM.compression && rate > BOTTOM.rate) {
        if (t - drive.lastBottom[i] >= BOTTOM.gap) { drive.lastBottom[i] = t; counts.bottom[i]++; bottomOut(Math.min(1, rate / 8)); }
      } else if (view === 'cockpit' && rate > BUMP.rate && t - drive.lastBump[i] >= BUMP.gap) {
        drive.lastBump[i] = t;
        bump(Math.min(1, rate / 5));
      }
    }
  }

  // --- public API ------------------------------------------------------------------------------
  const audio = {
    /** Create or wake up the audio context. Call from a user gesture. */
    unlock() {
      if (!ac && !build()) return;
      loadOnce();
      loadPlace();
      if (!music) {
        music = createMusic(ac, g.master, opts.music);
        music.hush(tune.hushed);
        music.setVolume(tune.volume);
        if (tune.song) music.play(tune.song);
        radio = createRadio(ac, g.radio, { open: opts.radio, onSong: opts.onSong, onLevel: (v) => set(g.under.gain, 1 - RADIO_DUCK * Math.min(1, v / 0.7), 0.25) });
        radio.setVolume(radioVolume(tune.volume));
        radio.hush(tune.hushed);
        radio.setInside(view === 'cockpit');
        radio.setCar(wantedSpec?.id ?? null);
        radio.power(radioOn);
      }
      applyWeather();
      audio.resume();
    },

    /**
     * Acoustic surroundings for the reverb: 'open' | 'forest' | 'rock' | 'stands' (unknown -> 'open').
     * Remembered if called before unlock().
     */
    setEnvironment(kind, tunnels = false) {
      envKind = Object.hasOwn(ENVIRONMENTS, kind) ? kind : 'open';
      this.setTunnel(0);
      hasTunnels = tunnels;
      buildTunnel();
      applyEnvironment();
      applyEcho();
    },

    /**
     * Once per frame on a track with tunnels: exhaust and turbo get louder and harder between the walls, the reverb closes in.
     * @param {number} inside 0 outside .. 1 deep in the tunnel
     */
    setTunnel(inside) {
      if (!g || Math.abs(inside - tunnel) < 0.01 && !(inside !== tunnel && (inside === 0 || inside === 1))) return;
      tunnel = inside;
      const mix = (to) => 1 + (to - 1) * inside, tau = 0.07;
      tuneRasp();
      set(g.engineLoud.gain, mix(TUNNEL.engine), tau);
      set(g.turboLoud.gain, mix(TUNNEL.turbo), tau);
      set(g.engineBody.gain, TUNNEL.body * inside, tau);
      set(g.verbDuck.gain, mix(TUNNEL.outside), tau);
      set(g.rain.gain, 1 - 0.92 * inside, tau);
      if (g.tunnel) set(g.tunnel.send.gain, inside, tau);
      tunePops();
      const deep = inside > (inTunnel ? 0.35 : 0.6);
      if (deep !== inTunnel) { inTunnel = deep; applyEcho(); }
    },

    /** Resolves with the recordings that loaded ({} before unlock() or when none did). */
    loaded() {
      return loading ?? Promise.resolve({});
    },

    /**
     * Debug and offline tests only: the node graph (null before unlock()), the squeal habituation, and
     * counters of the newer sounds (handbrake pulls and releases, curb knocks, bottoming per wheel, landings,
     * squeal grains per recording, nitro moments played).
     */
    get debug() {
      const previewing = !!preview && ac.currentTime < preview.end;
      return { weather: { ...weather, voices: rainVoice?.srcs.length ?? 0, recorded: !!rainVoice?.recorded, splashes: [...splashes] }, graph: g, habit, env: g?.envKind ?? envKind, view, parts: { ...parts }, counts, nature: nature?.debug ?? null, harbour: harbour?.debug ?? null, music: music?.playing ?? null, radio: radio?.debug ?? null, previewing, previewVoices: previewVoices.size, others: others?.count ?? 0 };
    },

    /**
     * Engine on; replaces a running one and stops a garage preview. Remembered if called before unlock().
     * `parts` (optional, js/car/build.js audioParts(build)): fitted like setParts(); without them the parts
     * stay as they were.
     */
    startEngine(spec, parts) {
      audio.stopEngine();
      if (parts) audio.setParts(parts);
      Object.assign(drive, { burn: 0, curbPhase: 0.999, lastGear: null, whineCut: 0, hbUp: false, hbPlayed: false, comp: null });
      wantedSpec = spec;
      radio?.setCar(spec.id);
      ensureEngine();
    },

    /**
     * Garage preview: one rev blip idle -> about 70 % -> idle in about 1.2 s (2.1 s with a turbo), through its own engine voice
     * at a menu level, with the given parts ({ turbo, intake }, as audioParts(build)). Replaces a running
     * preview; never touches the race engine. Does nothing before unlock() or while suspended.
     */
    preview(spec, parts) {
      if (!g || !running() || !spec) return;
      startPreview(spec, parts);
    },

    /** Stop the garage preview: silent within 50 ms. */
    stopPreview() {
      if (g) stopPreview();
    },

    /** Engine off (and a garage preview), together with tires, wind, the nitro burn and any nitro one-shot still ringing. */
    stopEngine() {
      if (g) stopPreview();
      wantedSpec = null;
      others?.stop();
      nature?.stop();
      harbour?.stop();
      shelter(0); this.setTunnel(0);
      engine?.stop();
      engine = null;
      if (ac) { muteLoops(); cutNitro(); }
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
      updateGusts(Number.isFinite(car.speed) ? car.speed : 0, step);
      set(g.road.level, (car.groundedCount ?? 4) > 0 ? Math.sqrt(speed01) * 0.1 : 0, 0.06);

      updateNitro(car, speed01, step);
      updateMechanics(car, step);
    },

    /**
     * The other cars of an online room, once per frame while driving (js/audio/others.js). Without calls they fade out.
     * @param {Array<{ id, car, spec, parts? }>} cars
     * @param {{ x, y, z, rx, rz, vx, vz }} ear listener: position, right side, velocity
     * @param {boolean} [alone] also without an engine of one's own (main menu)
     */
    updateOthers(cars, ear, dt, alone = false) {
      if (!running() || (!wantedSpec && !alone)) return;
      others ??= createOthers(ac, { noise: g.noise, out: g.view.others, samples: () => samples, squeal: () => squealSources(samples), nitro: (moment, bus) => NITRO[moment](bus) });
      const t = ac.currentTime;
      g.others.gain.cancelScheduledValues(t);
      g.others.gain.setTargetAtTime(1, t, 0.05);
      g.others.gain.setTargetAtTime(0, t + LOOP_TIMEOUT, 0.06);
      others.update(cars, ear, clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1));
    },

    /**
     * What sounds along the loaded track: { water: [{ kind: 'waterfall'|'creek', points: [{ x, y, z }] }], birds 0..1, time }, or null for
     * nothing. In the port { places, shots } instead (js/world/port/sounds.js, js/audio/harbour.js). Remembered if called before unlock().
     */
    setNature(what) {
      surroundings = what ?? null;
      nature?.set(surroundings);
      harbour?.set(surroundings);
      shelter(0); this.setTunnel(0);
      loadPlace();
    },

    /**
     * Waterfall, creek and birds, once per frame while driving (js/audio/nature.js). Without calls they fade out.
     * @param {{ x, y, z, rx, rz, vx, vz }} ear as in updateOthers; @param {{ x, y, z }|null} kite the soaring kite while it is in the sky
     * @param {number} inside 1 under the roof of the hall, 0 outside
     */
    updateNature(ear, kite = null, inside = 0) {
      if (!running() || !wantedSpec || !surroundings) return;
      if (!nature) {
        nature = createNature(ac, { noise: g.noise, water: g.view.waterLp, birds: g.view.birdsLp, samples: () => { if (placeSamples.cascade) samples.cascade ??= placeSamples.cascade; return samples; }, random: seededRandom(Math.floor(Math.random() * 1e6) + 1) });
        nature.set(surroundings);
      }
      const t = ac.currentTime;
      keepUp(g.nature.gain, 1, t);
      keepUp(g.natureEcho.gain, 0.35, t);
      nature.update(ear, kite);
      if (!surroundings.places) return;
      if (!harbour) {
        loadPlace();
        harbour = createHarbour(ac, { noise: g.noise, loops: g.view.waterLp, calls: g.view.birdsLp, sample: (key) => samples[key] ?? placeSamples[key], random: seededRandom(Math.floor(Math.random() * 1e6) + 1) });
        harbour.set(surroundings);
      }
      harbour.update(ear);
      if (!hasTunnels) shelter(inside); // the tunnels have their own (setTunnel)
    },

    /** Leave the room: the other cars fall silent. */
    stopOthers() { others?.stop(); },

    /** One exhaust pop (an event of js/car/backfire.js), intensity 0..1, `when` s from now. Needs a running engine. */
    pop(intensity, when = 0, first = false, lift = false) {
      if (!running() || !engine) return;
      engine.pop(intensity, when, first, lift);
    },

    /**
     * A nitro moment from js/fx/nitro.js: 'start' (ignition), 'resume' (picked up again quickly), 'end',
     * 'empty' (ran dry while held). The burn loop itself follows car.boosting in update().
     */
    nitro(moment) {
      if (!running() || !Object.hasOwn(NITRO_GAP, moment)) return;
      const t = ac.currentTime, key = `nitro:${moment}`;
      if (t - (lastPlayed[key] ?? -1) < NITRO_GAP[moment]) return;
      lastPlayed[key] = t;
      counts.nitro[moment]++;
      NITRO[moment]();
    },

    /** 'outside' | 'cockpit' (hood and chase views are outside). Crossfades in 150 ms; remembered before unlock(). */
    setView(kind) {
      const next = kind === 'cockpit' ? 'cockpit' : 'outside';
      if (next === view) return;
      view = next;
      if (g) { applyView(false); tuneRasp(); }
      radio?.setInside(view === 'cockpit');
      applyEcho();
    },

    /**
     * Front side windows, once per frame while driving: open 0..1, moving 1 (down), -1 (up) or 0. In the cockpit the outside gets
     * clearer and louder with it and the wind comes in; the radio stays in the car. Remembered before unlock().
     */
    setWindow(open, moving = 0) {
      const next = clamp01(open), dir = Math.sign(moving) || 0;
      if (next === windowOpen && dir === windowRuns && !lift) return;
      const ended = dir === 0 && (next === 0 || next === 1) && windowRuns !== 0 && next !== windowOpen;
      windowOpen = next; windowRuns = dir;
      // The filters follow in small steps, each faded over VIEW_FADE.
      if (Math.abs(windowOpen - windowHeard) > 0.03 || (dir === 0 && windowOpen !== windowHeard)) applyWindow();
      if (!running()) return;
      if (lift && lift.dir !== dir) stopLift(ended);
      if (dir && !lift) startLift(dir);
      if (lift) keepUp(lift.out.gain, view === 'cockpit' ? 0.05 : 0.015, ac.currentTime);
    },

    /**
     * Engine parts, prepared for car customization (off by default): { turbo?: boolean,
     * intake?: 'stock' | 'cold-air' }. Missing keys stay. Kept for later engines too.
     */
    setParts(next) {
      if (!next || typeof next !== 'object') return;
      for (const k of ['turbo', 'intake']) if (k in next) parts[k] = next[k];
      engine?.setParts?.(parts);
    },

    /** One-shot effect. */
    sfx(name, intensity = 1) {
      if (!running() || !Object.hasOwn(SFX, name)) return;
      const t = ac.currentTime;
      if (t - (lastPlayed[name] ?? -1) < (MIN_GAP[name] ?? 0.02)) return;
      lastPlayed[name] = t;
      SFX[name](clamp01(intensity));
    },

    /**
     * Weather of the loaded world: rain 0..1 (0 stops the rain bed fully), wet road. Plays without the engine,
     * through pause it follows the master. Remembered if called before unlock(). Tires already hiss on wet
     * surfaces by themselves; `wet` is kept for the debug view.
     */
    setWeather({ rain = 0, wet = false } = {}) {
      weather.rain = clamp01(rain);
      weather.wet = !!wet;
      applyWeather();
    },

    /** Thunder after `delay` s (0..6), power 0..1.2. Near strikes (delay < 1.2 s) crack first. */
    thunder(power = 1, delay = 0) {
      if (!running()) return;
      counts.thunder++;
      playThunder(clamp(Number.isFinite(power) ? power : 1, 0, 1.2), clamp(Number.isFinite(delay) ? delay : 0, 0, 6));
    },

    /** A burst of fireworks that is heard after `delay` s, power 0..1. crackle: a shell whose stars crackle as they fall. */
    firework(power = 1, delay = 0, crackle = false) {
      if (!running()) return;
      counts.firework++;
      playFirework(clamp01(power), clamp(Number.isFinite(delay) ? delay : 0, 0, 4), crackle);
    },

    /** One sweep of the windscreen wipers, `sweep` s up and back; heard only in the cockpit view. */
    wipe(sweep = 1.2) {
      if (!running() || view !== 'cockpit') return;
      counts.wipe++;
      playWipe(clamp(Number.isFinite(sweep) ? sweep : 1.2, 0.4, 3));
    },

    /** Splash of a car through a puddle, power 0..1 (update() plays it by itself when a wheel enters one). */
    splash(power = 1) {
      if (!running()) return;
      counts.splash++;
      playSplash(clamp01(power));
    },

    /** Song of js/audio/music.js from its intro; goes on if it already plays. Remembered if called before unlock(). */
    playMusic(song) {
      tune.song = song;
      clearTimeout(handover);
      radio?.setActive(false);
      if (radio?.audible) handover = setTimeout(() => music.play(song), RADIO_TAIL);
      else music?.play(song);
    },

    /**
     * Fade the music out: out of the menus, from now on the radio may play. The two are never heard together.
     * @param {boolean} [quiet] no radio yet: it waits for the next stopMusic() (the intro of a run)
     */
    stopMusic(quiet = false) {
      tune.song = null;
      clearTimeout(handover);
      const wait = music?.playing ? MENU_TAIL : 0;
      music?.stop();
      if (quiet) { radio?.setActive(false); return; }
      if (wait) handover = setTimeout(() => radio.setActive(true), wait);
      else radio?.setActive(true);
    },

    /** The sound of the intro from its start (js/fx/intro.js); nothing when it is not loaded yet. The pause holds it.
     * @param {number} [rev] s until the engine revs: it idles softly before */
    playIntro(rev = 0) {
      this.stopIntro();
      if (!ac || !samples.intro) return;
      const src = ac.createBufferSource(), level = gain(1, g.intro);
      src.buffer = samples.intro; src.connect(level); src.start();
      src.onended = () => { level.disconnect(); if (introSrc?.src === src) introSrc = null; };
      introSrc = { src, level };
      const { gain: engine } = g.room, t = ac.currentTime;
      engine.cancelScheduledValues(t); engine.setValueAtTime(INTRO_IDLE, t); engine.setValueAtTime(INTRO_IDLE, t + Math.max(0, rev - 0.25)); engine.linearRampToValueAtTime(1, t + rev + 0.05);
    },
    /** Fade it out: something else begins. */
    stopIntro() {
      if (!introSrc) return;
      set(introSrc.level.gain, 0, 0.06); introSrc.src.stop(ac.currentTime + 0.4);
      introSrc = null;
      g.room.gain.cancelScheduledValues(ac.currentTime); set(g.room.gain, 1, 0.06);
    },

    /** Car radio on or off. Remembered if called before unlock(); it plays only between stopMusic() and playMusic(). */
    setRadio(on) {
      radioOn = !!on;
      radio?.power(radioOn);
    },

    /** The next song of the radio, from its start. */
    nextSong() { radio?.next(); },

    /** { on, station, title, playing }; time of the song in s, speakers (car id) and inside (cockpit) for debugging. */
    get radio() {
      return { on: radioOn, station: STATION, title: radio?.title ?? RADIO_SONGS[0].title, playing: !!radio?.playing, time: radio?.debug.time ?? 0, speakers: radio?.debug.car ?? null, inside: !!radio?.debug.inside };
    },

    /** Music volume 0..1 under the master volume; 0 is off. */
    setMusicVolume(v) {
      tune.volume = clamp01(v);
      music?.setVolume(tune.volume);
      radio?.setVolume(radioVolume(tune.volume));
    },

    /** Music silent while the tab is hidden. */
    hushMusic(on) {
      tune.hushed = !!on;
      music?.hush(tune.hushed);
      radio?.hush(tune.hushed);
    },

    /** Master volume 0..1. */
    setVolume(v) {
      volume = clamp01(v);
      if (g) for (const bus of [g.master, g.radio, g.intro]) set(bus.gain, volume, 0.03);
    },

    /** Fade out and stop the audio clock, for pause and hidden tabs. */
    suspend() {
      if (paused) return;
      paused = true;
      if (!ac) return;
      stopPreview();
      muteLoops();
      radio?.hold(true);
      for (const bus of [g.master, g.radio, g.intro]) set(bus.gain, 0, 0.015);
      pauseTimer = setTimeout(() => ac.suspend().catch(() => {}), 90);
    },

    /** Undo suspend(). Loops stay silent until the next update(). */
    resume() {
      paused = false;
      clearTimeout(pauseTimer);
      if (!ac) return;
      for (const bus of [g.master, g.radio, g.intro]) set(bus.gain, volume, 0.03);
      if (ac !== opts.context) ac.resume().catch(() => {});
      radio?.hold(false);
    }
  };
  return audio;
}
