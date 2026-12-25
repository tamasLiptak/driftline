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
// - exhaust pops (deep bangs for the V8, sharp short cracks for the four), fired from outside through
//   voice.pop() by the events of js/car/backfire.js, so every pop has its flame: recorded takes, never the same twice
//   in a row, with a thump under the big ones and an echo from the surroundings; the engine steps back for a moment.
//   Shifts and the limiter by themselves only give a quiet crackle tick;
// - nitro (car.boosting): more intake roar, a saturated copy mixed in, about 2.5 dB louder;
// - prepared parts, off by default: turbo (whistle, whine, and a flutter or a blow-off valve on a lift and at a shift) and a cold-air intake.
// Every engine has recordings at four engine speeds and plays them over the whole range (see `engineLayers` and
// `engineMix`); the four has one more for the closed throttle.
// Three outputs, so the view can balance them: exhaust (`dest`), intake (honk at the firing rate, roar, turbo) and the
// valve gear. The throttle is heard three ways: level, brightness (`bite`) and intake.
import { SAMPLES } from './samples.js';

/**
 * Engine characters. `coast`: level with a closed throttle at speed against full load. `bite`: dB of extra highs under load.
 * `answer`: s until a pressed throttle is heard. `honk`: intake resonances [Hz, Q] twice and their level; `gulp`: air drawn in when
 * the throttle snaps open. `valves`: valve gear [Hz, level]. `shift`: `cut` s without power on an upshift, `blip` throttle of a downshift,
 * `kick` when the power comes back. `limiter`: cuts per second, level while cut. `turbo`: see TURBO. `firing`: pulses over one 720 degree cycle as [position 0..1, level, delay s].
 * The V8 is a cross-plane one: its two banks fire unevenly, which makes the rumble.
 * `pop`: the drawn stand-in, and for the recordings `speed` they play at, `air` lowpass in Hz, `low` thump [Hz, level], and if given `gain`,
 * `duck` (POP.duck), `crackle`, the level of a dry crack on top of a bang, and `bangs`/`trains`, recordings of its own (else the shared ones).
 * Optional: `grind` [level, dry level], a saturated copy that comes with load and revs and makes the exhaust hoarse; `turbo.stock`, share of
 * the turbo sound the car has without the part.
 */
const PROFILES = {
  four: {
    name: 'four',
    // Light and raspy: a loud honking intake, quick throttle, short shifts, a fast hard limiter, a small eager turbo that chirps "tschi-ti-ti".
    coast: 0.66, bite: 6, answer: 0.03, honk: [[430, 2.2], [1050, 2.6], 0.42], gulp: 0.2, valves: [4300, 0.05],
    shift: { cut: 0.12, blip: 0.75, kick: 0.25 }, limiter: { hz: 17, floor: 0.35 },
    turbo: { up: 0.4, pitch: [3000, 10500], whistle: 0.055, hold: 0.5, tones: [1], whine: 0.012, rush: 0.035, air: [2400, 5000],
      flutter: { rate: [31, 7, 25, 27], beats: [5, 3], tune: 1.75, body: 0.6, takes: [['turboBeatSmall', 1.05, 0.75]] } },
    cylinders: 4,
    idle: 950, renderRpm: 4200, seconds: 1.7, scatter: 0.08, pulse: 0.030, loadEdge: 0.14,
    firing: [[0, 1, 0], [0.25, 0.93, 0], [0.5, 1.02, 0], [0.75, 0.9, 0]],
    // Cycle-to-cycle variation: correlation of a cylinder's strength from one cycle to the next,
    // random walk size under load and on the overrun, share of half burns on the overrun, grit.
    walk: 0.55, rough: [0.06, 0.24], misfire: 0.14, grit: [0.16, 0.26],
    body: [[170, 4, 1.1], [640, 6, 1.4], [1750, 6, 1.6]],
    cutoff: [1100, 4800, 1900], intake: [900, 2600, 0.12], drive: 1.6, level: 0.33,
    // Exhaust turbulence band [low rpm Hz, high rpm Hz, level]; live jitter [load, overrun].
    turb: [1300, 3400, 0.5], am: [0.05, 0.26], cents: [3, 10],
    pop: { rate: 17, level: 0.36, train: 0.55, len: 0.06, thump: 170, thumpLevel: 0.35, crack: 1500, q: 2.2, clicks: 4, tone: 5200,
      speed: 1.2, air: 9500, low: [96, 0.3] }
  },
  // Straight six: a pulse every 120 degrees and little spread between cylinders, so it sings instead of rumbling.
  six: {
    name: 'six',
    // Smooth: it sings under load, shifts quickly, a big single turbo that takes its time and lets go with a long "stu-tu-tu".
    coast: 0.68, bite: 5, answer: 0.045, honk: [[310, 2], [820, 2.2], 0.34], gulp: 0.1, valves: [3500, 0.04],
    shift: { cut: 0.1, blip: 0.6, kick: 0.2 }, limiter: { hz: 13, floor: 0.45 },
    turbo: { up: 1.05, pitch: [1300, 7400], whistle: 0.05, hold: 0.6, tones: [1], whine: 0.018, rush: 0.07, air: [1000, 2900],
      flutter: { rate: [22.5, 8, 14, 20], beats: [8, 5.4], tune: 0.95, body: 1.05, takes: [['turboBeat', 0.75, 0.5, 3000], ['turboBeatBig', 0.85, 0.42]] } },
    cylinders: 6,
    idle: 850, renderRpm: 3900, seconds: 1.7, scatter: 0.03, pulse: 0.032, loadEdge: 0.15,
    firing: [[0, 1, 0], [1 / 6, 0.96, 0], [2 / 6, 1.01, 0], [3 / 6, 0.97, 0], [4 / 6, 1.02, 0], [5 / 6, 0.95, 0]],
    walk: 0.55, rough: [0.035, 0.22], misfire: 0.12, grit: [0.08, 0.18],
    body: [[125, 5, 1.1], [430, 5, 1.35], [1250, 6, 1.5]],
    cutoff: [950, 4300, 1700], intake: [700, 2100, 0.11], drive: 1.7, level: 0.43,
    turb: [1050, 2800, 0.46], am: [0.045, 0.24], cents: [3, 9],
    pop: { rate: 14, level: 0.4, train: 0.45, len: 0.09, thump: 118, thumpLevel: 0.65, crack: 1320, q: 1.8, clicks: 3, tone: 4300,
      speed: 0.96, air: 7600, low: [76, 0.6] }
  },
  // Tuned twin-turbo straight six: two groups of three cylinders, each with its own turbo, reach the open exhaust unevenly. That gives a
  // growl at half the firing rate under the six's note; hoarse and metallic under load, hard shifts, fat bangs.
  twin: {
    name: 'twin',
    coast: 0.9, bite: 10, answer: 0.028, honk: [[260, 1.8], [760, 2.4], 0.36], gulp: 0.16, valves: [3300, 0.035],
    shift: { cut: 0.085, blip: 1, kick: 0.8 }, limiter: { hz: 15, floor: 0.18 }, grind: [0.72, 0.6],
    // Two turbos a little apart in pitch, and a valve that lets the pressure out with a clean "phew".
    turbo: { up: 0.5, pitch: [2100, 8600], whistle: 0.08, hold: 0.55, tones: [1, 1.013], whine: 0.07, rush: 0.16, air: [1500, 3600], stock: 0.45,
      valve: { take: 'turboPhew', speed: 0.86, level: 2.4, dull: [11000, 2200], length: 0.55, short: 0.27, howl: [2900, 850, 2.6, 1.3] } },
    cylinders: 6,
    idle: 850, renderRpm: 3700, seconds: 1.7, scatter: 0.07, pulse: 0.034, loadEdge: 0.09,
    firing: [[0, 1.04, 0], [1 / 6, 0.7, 0.0011], [2 / 6, 1, 0], [3 / 6, 0.74, 0.0011], [4 / 6, 1.02, 0], [5 / 6, 0.68, 0.0011]],
    walk: 0.55, rough: [0.09, 0.42], misfire: 0.34, grit: [0.34, 0.42],
    body: [[98, 6, 1.1], [360, 5, 1.2], [920, 6, 1.3], [2300, 5, 1.4]],
    cutoff: [1000, 5200, 2100], intake: [600, 1900, 0.13], drive: 3.3, level: 0.44,
    turb: [900, 3000, 0.9], am: [0.09, 0.42], cents: [3, 11],
    pop: { rate: 13, level: 0.52, train: 0.6, len: 0.13, thump: 88, thumpLevel: 0.95, crack: 1450, q: 1.5, clicks: 4, tone: 5600,
      speed: 0.82, air: 9000, low: [62, 1], gain: 1.7, duck: 0.2, crackle: 0.55, bangs: 'twinBang', trains: 'twinCrackle' }
  },
  v8: {
    name: 'v8',
    // Deep and uneven: exhaust before intake, heavy shifts with a kick, a slow stuttering limiter, a low howling turbo with a
    // big valve, "pschhh".
    coast: 0.72, bite: 5, answer: 0.055, honk: [[190, 1.6], [520, 2], 0.3], gulp: 0.14, valves: [2300, 0.045],
    shift: { cut: 0.15, blip: 0.65, kick: 0.4 }, limiter: { hz: 9, floor: 0.3 },
    turbo: { up: 0.75, pitch: [700, 3600], whistle: 0.04, hold: 0.6, tones: [1], whine: 0.08, rush: 0.22, air: [500, 1500],
      valve: { take: 'turboDump', speed: 0.7, level: 1.5, dull: [7500, 900], length: 1.5, short: 0.6, howl: [950, 300, 1.1, 1.3] } },
    cylinders: 8,
    idle: 750, renderRpm: 3200, seconds: 1.7, scatter: 0.11, pulse: 0.038, loadEdge: 0.18,
    // Left bank at 0, 270, 450, 540 degrees, right bank at 90, 180, 360, 630.
    firing: [[0, 1, 0], [0.125, 0.62, 0.0021], [0.25, 0.66, 0.0021], [0.375, 1.04, 0],
      [0.5, 0.6, 0.0021], [0.625, 0.97, 0], [0.75, 1.02, 0], [0.875, 0.64, 0.0021]],
    walk: 0.6, rough: [0.07, 0.3], misfire: 0.12, grit: [0.12, 0.2],
    body: [[78, 6, 1.2], [185, 5, 1.1], [720, 4, 1.2]],
    cutoff: [750, 3000, 1300], intake: [420, 1300, 0.09], drive: 2.4, level: 0.39,
    turb: [700, 1900, 0.42], am: [0.06, 0.3], cents: [4, 12],
    pop: { rate: 10, level: 0.45, train: 0.3, len: 0.16, thump: 72, thumpLevel: 1, crack: 1100, q: 1.3, clicks: 2, tone: 3200,
      speed: 0.68, air: 5600, low: [58, 1] }
  }
};
const PROFILE_OF = { kaido86: PROFILES.four, brawlerV8: PROFILES.v8, raijinGt: PROFILES.six, valkor: PROFILES.twin };

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Peak of the quiet shift and limiter tick at the voice output, and the least time between two ticks. */
const TICK_PEAK = 0.045;
/** Level of the running engine: at full load it stays just under the limiter of js/audio/audio.js, which would flatten the throttle. */
const LOUD = 0.82;
/** All lift-off pops a touch louder (+2 dB); the shift and limiter tick keeps its own peak. */
const POP_GAIN = 1.26;
const TICK_GAP = 0.15;
/**
 * Pops of a lift are shots: `level` on top of POP.level, `drive` bends them hard (dense and loud without a higher peak), `crack` the dry crack
 * on top of a bang, `tail` the crackle behind it, `duck` how far the engine steps back (from `from` on, over `back` s), `air` more highs.
 */
const LIFT = { level: 1.5, drive: 2.6, crack: 0.6, tail: 0.55, duck: 0.14, from: 0.12, back: 0.085, air: 1.35 };

/** Recorded pops: level; the engine steps back to `duck` for a full pop and comes back over `back` s; louder ones get a thump and an echo. */
const POP = { level: 1.7, duck: 0.4, back: 0.06, thump: 0.45, echo: 0.3 };
/**
 * What a closing throttle does with the boost. Without a valve the pressure runs back through the compressor wheel, which chops it into
 * beats: the flutter. `from` boost it needs; below it only a hiss. `gap` s between two of them. A blow-off valve lets it out in one breath,
 * at any boost above `least`.
 */
const FLUTTER = { from: 0.35, gap: 0.2, level: 1.15, least: 0.12 };
/** Nitro layer: drive of the saturated copy, its level, the dry level while boosting, extra intake roar. */
const SAT_DRIVE = 2.5;
const BOOST = { sat: 0.35, dry: 0.75, intake: 0.6 };
/**
 * Turbo: spool-down lag in s. Per engine (`turbo` in PROFILES): `up` spool-up lag s.
 * Whistle: `pitch` Hz at no and full spool, level, `tones` pitch factors (two turbos are a little apart), `hold` the share that is left once the
 * wheel is up to speed. Whine: a steady, rougher tone at `TURBO.whine` of that pitch, and `rush`, the level of the air, around `air` Hz.
 * Then `flutter`: `rate` beats per second at the start, more with boost, at the end, at the end of a shift; `beats` count, more with boost;
 * `tune` pitch factor, `body` level of the chopped air, `takes` recorded beats that go with it, [name, speed, level, lowpass Hz]. Or `valve`: recorded `take` with `speed` and
 * `level`, `dull` lowpass Hz start and end, `length` s on a lift and `short` at a shift, `howl` [Hz from, to, Q, level] of the air in the pipe.
 * `stock`: share of all this that the car has without the part.
 */
const TURBO = { spoolDown: 0.35, whine: 0.5 };
/** Cold-air intake against stock: induction level, pitch factor, filter Q (lower = brighter, wider). */
const COLD_AIR = { level: 1.9, freq: 1.35, q: 0.6 };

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

/** Valve gear: two light ticks per cylinder and cycle, none like the other; zero mean, peak 1, whole cycles. */
export function renderValveLoop(profile, sampleRate, seed = 37) {
  const random = seeded(seed), cycleLen = cycleLength(profile, sampleRate);
  const cycles = Math.max(4, Math.round(1.2 * sampleRate / cycleLen)), ticks = profile.cylinders * 2;
  const out = new Float32Array(cycleLen * cycles), own = Array.from({ length: ticks }, () => 0.5 + 0.5 * random());
  for (let k = 0; k < ticks * cycles; k++) {
    const start = Math.round((k + 0.2 * random()) * cycleLen / ticks), level = own[k % ticks] * (0.7 + 0.6 * random()), tau = sampleRate * 0.0007;
    for (let i = 0; i < tau * 6; i++) out[(start + i) % out.length] += (random() * 2 - 1) * Math.exp(-i / tau) * level;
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

/** Picks 0..n-1 at random, never the same twice in a row. */
export function createTakes(n, random = Math.random) {
  let last = -1;
  return () => {
    let k = Math.floor(random() * (last < 0 ? n : n - 1));
    if (last >= 0 && k >= last) k++;
    return (last = Math.min(n - 1, Math.max(0, k)));
  };
}

/**
 * The beats of one turbo flutter, "stu-tu-tu": they slow down, fade and sink, no two alike.
 * @param {number} boost 0..1
 * @param {{ shift?: boolean, random?: () => number, style?: object }} [o] shift: the short one of a gear change; style: `turbo.flutter` of a profile
 * @returns {Array<{ at: number, length: number, level: number, freq: number }>} s, s to the next beat, 0..1, Hz
 */
export function flutterPlan(boost, { shift = false, random = Math.random, style = PROFILES.six.turbo.flutter } = {}) {
  if (!(boost >= FLUTTER.from)) return [];
  const x = clamp01((boost - FLUTTER.from) / (1 - FLUTTER.from)), beats = [];
  const n = Math.round(shift ? 3 + 2 * x * (0.7 + 0.3 * random()) : style.beats[0] + style.beats[1] * x + random() * 0.9);
  const [start, more, end, shiftEnd] = style.rate, fast = start + more * x + random() * 1.5, tune = 0.92 + 0.16 * random();
  for (let i = 0, at = 0; i < n; i++) {
    const k = i / (n - 1);
    const length = 1 / lerp(fast, shift ? shiftEnd : end, k ** 0.8) * (1 + (random() - 0.5) * 0.08);
    // The first beat is the "s-tu", the loudest; every beat a little different.
    beats.push({ at, length, level: (0.55 + 0.45 * x) * (1 - 0.8 * k ** 0.9) * (0.88 + 0.24 * random()), freq: lerp(980, 520, k) * tune * (0.94 + 0.12 * random()) });
    at += length;
  }
  return beats;
}

/** A low thump of `f0` Hz, falling, 0.2 s: the body of a big pop. */
function renderThump(f0, sampleRate) {
  const out = new Float32Array(Math.round(0.2 * sampleRate));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    phase += 2 * Math.PI * f0 * (1 + 1.6 * Math.exp(-t / 0.012)) / sampleRate;
    out[i] = Math.sin(phase) * (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / 0.042) * Math.min(1, (0.2 - t) / 0.02);
  }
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

/**
 * Where one recording hands over to the next, [from rpm, to rpm] between neighbours of idle, low, mid, high.
 * Each one is then pitched by less than about 1.8 times up or down.
 */
export const LAYER_FADES = {
  four: [[1650, 2150], [2350, 3050], [4650, 5250]],
  six: [[950, 1350], [1950, 2650], [4300, 5300]],
  twin: [[950, 1350], [2080, 2580], [4300, 5300]],
  v8: [[950, 1300], [1850, 2350], [3250, 3900]]
};

/**
 * Gains of the four recordings of an engine at an engine speed: at most two play at once, at equal power.
 * @param {'four'|'six'|'v8'} name
 * @param {number} rpm
 * @returns {number[]} idle, low, mid, high
 */
export function engineLayers(name, rpm) {
  const up = LAYER_FADES[name].map(([a, b]) => smoothstep(a, b, rpm));
  return [0, 1, 2, 3].map((i) => Math.sqrt((i ? up[i - 1] : 1) * (i < 3 ? 1 - up[i] : 1)));
}

/** Share of the recordings: under load, with a closed throttle at idle, and with a closed throttle at speed. */
const SHARE = { four: [0.93, 0.85, 0.8], six: [0.9, 0.8, 0.35], twin: [0.87, 0.77, 0.3], v8: [0.92, 0.95, 0.6] };

/**
 * Levels of the recordings and of the synthesized engine under them, at equal power. The recordings lead at idle and
 * under load; on the overrun at speed they step back and the synth's burble comes through.
 * @param {'four'|'six'|'v8'} name
 * @param {number} rpm
 * @param {number} load 0..1
 * @returns {{ sample: number, synth: number }}
 */
export function engineMix(name, rpm, load) {
  const [pull, idle, coast] = SHARE[name];
  const sample = lerp(lerp(idle, coast, smoothstep(1000, 3000, rpm)), pull, clamp01(load));
  return { sample, synth: Math.sqrt(1 - sample * sample) };
}

/** Recordings by engine and their level against the synth (by RMS); `coast`: closed throttle, takes over between the two rpm of `from`. */
const RECORDED = {
  four: { keys: ['fourIdle', 'fourLow', 'fourMid', 'fourHigh'], levels: [0.52, 0.52, 0.72, 0.9], coast: { key: 'fourCoast', level: 0.75, from: [1900, 2900] } },
  six: { keys: ['sixIdle', 'sixLow', 'sixMid', 'sixHigh'], levels: [0.48, 0.52, 0.8, 0.78] },
  twin: { keys: ['sixIdle', 'sixLow', 'twinMid', 'twinHigh'], levels: [0.66, 0.62, 0.94, 1] },
  v8: { keys: ['v8Idle', 'v8Low', 'v8Mid', 'v8High'], levels: [0.52, 0.6, 0.53, 0.62] }
};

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
 * @param {AudioNode} dest the exhaust, and everything without an output of its own
 * @param {AudioBuffer} noise shared white noise loop
 * @param {object} spec CarSpec
 * @param {{ [key: string]: AudioBuffer }} [samples] <four|six|v8><Idle|Low|Mid|High>, fourCoast, nitroEnd (hiss of the turbo), exhaustBang/exhaustCrack/
 *   exhaustCrackle, the takes named in `turbo` of the profile, for the twin turbo twin<Mid|High|Bang|Crackle> and the six's Idle and Low; from loadSamples(); may also come later via setSamples(). Any may be missing.
 * spec.parts (optional): { turbo?: boolean, intake?: 'stock' | 'cold-air' }, see setParts().
 * @param {{ intake?: AudioNode, valves?: AudioNode, turbo?: AudioNode, spoolUp?: number, whine?: number }} [opts] intake: output of the intake
 *   (default dest); turbo: output of the turbo (default: intake); valves: output of the valve gear (left out: not built). For the garage preview: spoolUp, a factor on the spool-up lag,
 *   shorter so a rev in neutral already brings the turbo up; whine,
 *   a factor on the whistle and whine level (default 1), so the part is heard in a showroom.
 * @returns {{ update(car, dt, at?), pop(intensity, when?, first?), setEcho(taps), setParts(parts), setSamples(samples), stop() }}
 */
export function createEngineVoice(ac, dest, noise, spec, samples = {}, opts = {}) {
  const p = engineProfile(spec);
  const redline = spec?.redline || 7000;
  const sr = ac.sampleRate;
  const sources = [], nodes = [];

  const gain = (v) => { const g = ac.createGain(); g.gain.value = v; nodes.push(g); return g; };
  /** Moving filters work out their curve once per block (3 ms), not per sample: that halves the load of a voice. */
  const slow = (f) => {
    for (const param of [f.frequency, f.Q, f.gain, f.detune]) if (param?.automationRate) param.automationRate = 'k-rate';
    return f;
  };
  const filter = (type, freq, q, db = 0) => {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.gain.value = db;
    nodes.push(f);
    return slow(f);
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
  const loop = (buffer, to, offset = 0, when = 0, ends = null) => {
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    if (ends) [s.loopStart, s.loopEnd] = ends;
    s.connect(to);
    s.start(when, offset % buffer.duration);
    sources.push(s);
    return s;
  };
  /** Seamless copy of a recording, made once. */
  const seamless = (rec) => {
    if (!sampleCache.has(rec)) {
      const data = seamlessLoop(rec.getChannelData(0), rec.sampleRate);
      const b = ac.createBuffer(1, data.length, rec.sampleRate);
      b.copyToChannel(data, 0);
      sampleCache.set(rec, b);
    }
    return sampleCache.get(rec);
  };
  const pulseLoop = (load, to) => loop(toBuffer(cached(`${p.name}/${sr}/${load}`, () => renderEngineLoop(p, sr, load))), to);

  // Pulses -> live strength jitter -> drive -> exhaust resonances -> lowpass -> level -> mix.
  const loadGain = gain(0), coastGain = gain(0.6), intakeGain = gain(0);
  const jitter = gain(1);    // 1 + live per-combustion strength variation
  const drive = shaper((x) => Math.tanh(x * p.drive) / Math.tanh(p.drive));
  const tone = filter('lowpass', p.cutoff[0], 0.6);
  const out = gain(0);       // loudness
  const synthMix = gain(1);  // ducked under the recording
  const bite = filter('highshelf', 1700, 0.7); // brighter under load, duller on the overrun; synth and recordings
  const power = gain(LOUD);  // the throttle as loudness, the gap of a shift, the limiter
  const duck = gain(1);      // steps back for a loud pop
  const fade = gain(0);      // start and stop
  const air = gain(0);       // intake, with the same start and stop
  air.connect(opts?.intake ?? dest);
  const boostOut = gain(0);  // turbo, the same
  boostOut.connect(opts?.turbo ?? opts?.intake ?? dest);
  const loadSrc = pulseLoop(true, loadGain);
  const coastSrc = pulseLoop(false, coastGain);
  loadGain.connect(jitter);
  coastGain.connect(jitter);
  jitter.connect(drive);
  let node = drive;
  for (const [freq, db, q] of p.body) node = node.connect(filter('peaking', freq, q, db));
  node.connect(tone).connect(out).connect(synthMix).connect(bite).connect(power).connect(duck).connect(fade); // fade -> nitro layer -> dest, see below

  // Exhaust turbulence: noise opened by every (positive) pressure pulse.
  const rectify = shaper((x) => Math.max(0, x));
  const turbDepth = gain(0);
  const turbGain = gain(0);
  const turbBand = filter('bandpass', p.turb[0], 0.8);
  jitter.connect(rectify).connect(turbDepth).connect(turbGain.gain);
  loop(noise, turbBand, 0.7);
  turbBand.connect(turbGain).connect(tone);

  // Intake: roar of the air, and the honk of the pulses in the intake pipes. Both come with the load.
  const intake = filter('bandpass', p.intake[0], 0.9);
  loop(noise, intake, 1.9);
  intake.connect(intakeGain).connect(air);
  const honkGain = gain(0), honk = p.honk.slice(0, 2).map(([freq, q]) => filter('bandpass', freq, q));
  for (const f of honk) { drive.connect(f); f.connect(honkGain); }
  honkGain.connect(air);

  // Valve gear, only for the own car.
  let valveSrc = null, valveGain = null;
  if (opts?.valves) {
    valveGain = gain(0);
    const band = filter('bandpass', p.valves[0], 0.8);
    valveSrc = loop(toBuffer(cached(`${p.name}/${sr}/valves`, () => renderValveLoop(p, sr))), band);
    band.connect(valveGain).connect(opts.valves);
  }

  // Live variation: fast noise on the pulse strength, slow noise on the engine speed.
  const live = gain(1);
  loop(noise, live, 2.3);
  const amLow = filter('lowpass', 40, 0.7), amDepth = gain(0);
  live.connect(amLow).connect(amDepth).connect(jitter.gain);
  const wowLow = filter('lowpass', 9, 0.7), wowDepth = gain(0);
  live.connect(wowLow).connect(wowDepth);
  wowDepth.connect(loadSrc.detune);
  wowDepth.connect(coastSrc.detune);

  // Exhaust pops: fired from outside (voice.pop, driven by js/car/backfire.js) and as a quiet tick at
  // shifts and at the limiter.
  const popBuffers = Array.from({ length: 6 }, (_, k) => toBuffer(cached(`${p.name}/${sr}/pop${k}`, () => renderPop(p, sr, 101 + k * 7))));
  const popBus = gain(1);
  const popLevel = gain(p.pop.level * POP_GAIN);
  popBus.connect(filter('lowpass', p.pop.tone, 0.7)).connect(popLevel).connect(fade);
  const shotBus = filter('lowpass', p.pop.air, 0.5); // the recorded ones
  shotBus.connect(gain(POP.level * (p.pop.gain ?? 1))).connect(fade);
  const liftBus = shaper((x) => Math.tanh(x * LIFT.drive) / Math.tanh(LIFT.drive)); // those of a lift
  const popSpace = gain(1);  // setPopLevel()
  liftBus.connect(filter('lowpass', p.pop.air * LIFT.air, 0.5)).connect(gain(POP.level * Math.min(1.3, p.pop.gain ?? 1) * LIFT.level)).connect(popSpace).connect(fade);
  const thump = toBuffer(cached(`${p.name}/${sr}/thump`, () => renderThump(p.pop.low[0], sr)));
  const takes = {};         // recordings with several takes: key -> { buffer, cuts, next }
  let echo = [];            // [delay s, level, lowpass Hz], see setEcho()

  // Nitro layer: everything above goes through `fade`; while boosting a saturated copy is mixed in and the
  // dry part steps back, which makes the engine about 2.5 dB louder and harder without raising its peaks much.
  const boostDry = gain(1);
  const satGain = gain(0);
  fade.connect(boostDry).connect(dest);
  fade.connect(shaper((x) => Math.tanh(x * SAT_DRIVE) / Math.tanh(SAT_DRIVE))).connect(satGain).connect(dest);

  // Recorded layers, built when all recordings of this engine are there.
  const recorded = RECORDED[p.name];
  let recLayers = null, coastLayer = null, sampleGain = null, sampleTone = null;
  let hissBuffer = null; // samples.nitroEnd, pitched down for the turbo

  let load = 0, gear = null, shiftCut = 0, blip = 0, kick = 0, limiterPhase = 0, limiterCut = false;
  let rate = p.idle / p.renderRpm, rpmNow = p.idle, stopped = false, boostAmt = 0;
  // Parts (prepared for car customization, off by default).
  let parts = { turbo: false, intake: 'stock' };
  let blown = p.turbo.stock ?? 0;   // how much of the turbo sound is there: 1 with the part
  let turbo = null, spool = 0, intakeLevel = 1, intakeFreq = 1, lastThrottle = 0, closed = 1;
  let venting = null, lastVent = -1; // running flutter or valve { out, end, shift }, time of the last one
  const spoolUp = p.turbo.up * (opts?.spoolUp > 0 ? opts.spoolUp : 1);
  const toneLevel = opts?.whine > 0 ? opts.whine : 1;
  // Time of the update() being run: the audio clock, or a later time when update() is scheduled ahead.
  let clock = null;
  const now = () => clock ?? ac.currentTime;
  for (const g of [fade, air, boostOut]) g.gain.setTargetAtTime(1, ac.currentTime, 0.08);

  function firePop(strength, when = 0, rate = 0.85 + Math.random() * 0.35) {
    if (stopped) return;
    const s = ac.createBufferSource();
    const g = ac.createGain();
    g.gain.value = strength;
    s.buffer = popBuffers[Math.floor(Math.random() * popBuffers.length)];
    s.playbackRate.value = rate;
    s.connect(g).connect(popBus);
    s.start(ac.currentTime + (when > 0 && when < 0.5 ? when : 0));
    s.onended = () => { s.disconnect(); g.disconnect(); };
  }

  /** One take of a recording: `rate`, `level`, `at` s on the audio clock, lowpass `dull` Hz if given. @returns {object} the cut played */
  function playTake(buffer, [start, length], to, at, rate, level, dull = 0) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    g.gain.value = level;
    let f = null;
    if (dull) {
      f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = dull; f.Q.value = 0.5;
      s.connect(f).connect(g);
    } else s.connect(g);
    g.connect(to);
    s.start(at, start, length);
    s.onended = () => { s.disconnect(); f?.disconnect(); g.disconnect(); };
  }

  /** The engine makes room for a loud pop. */
  function stepBack(at, strength, to = p.pop.duck ?? POP.duck, back = POP.back) {
    duck.gain.setTargetAtTime(1 - (1 - to) * strength, at, 0.002);
    duck.gain.setTargetAtTime(1, at + 0.03, back);
  }

  /** A pop from the recordings: hard bangs for strong ones, dry cracks for the rest. */
  function recordedPop(strength, at, first, lift) {
    const shotTo = lift ? liftBus : shotBus, crack = Math.max(p.pop.crackle ?? 0, lift ? LIFT.crack : 0);
    const big = clamp01((strength - POP.thump) / (1 - POP.thump));
    const take = first || big > 0.25 ? takes[p.pop.bangs] ?? takes.exhaustBang : takes.exhaustCrack, cut = take.cuts[take.next()];
    // Strong ones deeper; some spread in pitch and level on top.
    const rate = p.pop.speed * (first ? 0.9 : 1) * (1.08 - 0.12 * strength) * (0.93 + 0.14 * Math.random());
    const level = strength * (first ? 1.25 : 0.9 + 0.2 * Math.random());
    playTake(take.buffer, cut, shotTo, at, rate, level);
    if (big > 0 || first) playTake(thump, [0, thump.duration], shotBus, at, 0.94 + 0.12 * Math.random(), p.pop.low[1] * (0.35 + 0.65 * big) * strength);
    // The dry crack on top that makes a shot of a bang.
    if (crack && big > 0) playTake(takes.exhaustCrack.buffer, takes.exhaustCrack.cuts[takes.exhaustCrack.next()], shotTo, at, rate * 1.25, crack * big * strength);
    // Crackle of the leftover fuel close behind a hard one.
    const tail = takes[p.pop.trains] ?? takes.exhaustCrackle;
    if (tail && (first || (big > 0.5 && Math.random() < 0.5))) {
      playTake(tail.buffer, tail.cuts[tail.next()], shotTo, at + 0.03 + 0.03 * Math.random(), rate * 1.1, (lift ? LIFT.tail : 0.3) * strength);
    }
    if (strength > POP.echo) for (const [delay, share, dull] of echo) playTake(take.buffer, cut, shotBus, at + delay * (0.94 + 0.12 * Math.random()), rate * 0.97, level * share, dull);
  }

  /** Quiet crackle at a shift or a limiter cut: audible up close, never a bang (no flame belongs to it). */
  let lastTick = -1;
  const tick = () => {
    if (ac.currentTime - lastTick < TICK_GAP) return;
    lastTick = ac.currentTime;
    firePop(TICK_PEAK / (p.pop.level * POP_GAIN) * (0.75 + 0.25 * Math.random()));
  };

  /** One-shot through `fade`: a buffer (or looped noise) through a filter with an envelope. */
  function shot({ buffer = noise, rate = 1, offset = 0, type = 'lowpass', freq = 2000, to = freq, q = 0.7, level = 0.3, attack = 0.005, length = 0.3, out: bus = fade, done }) {
    if (stopped) return null;
    const t = now();
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.loop = buffer === noise;
    s.playbackRate.value = rate;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + attack);
    env.gain.setTargetAtTime(0, t + attack, Math.max(0.005, (length - attack) / 4));
    s.connect(f).connect(env).connect(bus);
    s.start(t, offset);
    s.stop(t + length + 0.15);
    s.onended = () => { s.disconnect(); f.disconnect(); env.disconnect(); done?.(); };
    return env;
  }

  /** Air let off: the nitro-end hiss pitched down and darker; synthesized if the recording is missing. */
  function hiss(strength) {
    if (hissBuffer) shot({ out: boostOut, buffer: hissBuffer, rate: 0.72, freq: 2600, to: 1500, q: 0.5, level: 0.8 * strength, attack: 0.004, length: hissBuffer.duration / 0.72 });
    else shot({ out: boostOut, offset: Math.random() * 2, type: 'bandpass', freq: 2400, to: 800, q: 1.1, level: 1.4 * strength, attack: 0.008, length: 0.4 });
  }

  /** Lifting (or shifting) under boost: the pressure goes back through the wheel or out through the valve. */
  function letGo(boost, shift) {
    const t = now();
    if (stopped || t - lastVent < FLUTTER.gap) return;
    lastVent = t;
    endVent(t);
    if (p.turbo.valve) blowOff(boost, shift);
    else flutter(boost, shift);
  }

  /** The blow-off valve: one breath of air that sinks and dies away. A recording, and the air howling in the pipe behind it. */
  function blowOff(boost, shift) {
    const v = p.turbo.valve, take = takes[v.take], t = now();
    if (boost < FLUTTER.least) return;
    const level = v.level * boost ** 1.2 * (shift ? 0.75 : 1), length = (shift ? v.short : v.length) * (0.75 + 0.25 * boost) * (0.94 + 0.12 * Math.random());
    const tune = 0.95 + 0.1 * Math.random(), all = ac.createGain(), [from, to, q, howl] = v.howl;
    all.connect(boostOut);
    if (take) shot({ out: all, buffer: take.buffer, rate: v.speed * tune, freq: v.dull[0], to: v.dull[1], q: 0.5, level, attack: 0.003, length });
    // Without the recording the noise does it alone.
    shot({ out: all, offset: Math.random() * 2, type: 'bandpass', freq: from * tune, to: to * tune, q, level: level * howl * (take ? 1 : 1.8), attack: 0.006, length: length * 1.05,
      done: () => all.disconnect() });
    venting = { out: all, end: t + length, shift };
  }

  /**
   * No valve: beats of chopped air. One noise through a low and a high band whose level is cut into
   * beats, each sinking in pitch ("tu"), and on every beat a recorded one.
   */
  function flutter(boost, shift) {
    const t = now(), style = p.turbo.flutter;
    const beats = flutterPlan(boost, { shift, style });
    if (!beats.length) {
      if (!shift) hiss(0.3 * boost / FLUTTER.from);
      return;
    }
    if (!shift) hiss(0.16 * boost); // the "s" in front
    const length = beats.at(-1).at + beats.at(-1).length;
    const s = ac.createBufferSource(), low = ac.createBiquadFilter(), high = ac.createBiquadFilter();
    const lowLevel = ac.createGain(), highLevel = ac.createGain(), chop = ac.createGain(), all = ac.createGain();
    s.buffer = noise;
    s.loop = true;
    low.type = high.type = 'bandpass';
    low.Q.value = 1.5;
    high.Q.value = 0.8;
    high.frequency.value = 3300 * Math.sqrt(style.tune);
    lowLevel.gain.value = 2.6 * style.body;
    highLevel.gain.value = 0.3;
    chop.gain.value = 0;
    all.gain.value = FLUTTER.level;
    s.connect(low).connect(lowLevel).connect(chop);
    s.connect(high).connect(highLevel).connect(chop);
    chop.connect(all).connect(boostOut);
    const own = style.takes.filter(([name]) => takes[name]);
    for (const b of beats) {
      const at = t + b.at;
      chop.gain.setTargetAtTime(b.level, at, 0.0022);
      chop.gain.setTargetAtTime(b.level * 0.07, at + 0.011, b.length * 0.17);
      const freq = b.freq * style.tune;
      low.frequency.setValueAtTime(freq * 1.35, at);
      low.frequency.setTargetAtTime(freq * 0.7, at + 0.004, b.length * 0.3);
      for (const [name, speed, level, dull] of own) {
        const rec = takes[name];
        playTake(rec.buffer, rec.cuts[rec.next()], all, at, speed * b.freq / 750, b.level * level, dull);
      }
    }
    chop.gain.setTargetAtTime(0, t + length, 0.02);
    s.start(t, Math.random() * 2);
    s.stop(t + length + 0.15);
    s.onended = () => { for (const n of [s, low, high, lowLevel, highLevel, chop, all]) n.disconnect(); };
    venting = { out: all, end: t + length, shift };
  }

  /** The throttle opens again: the wheel bites, the valve shuts, it is over within a few hundredths. */
  function endVent(t) {
    if (venting && venting.end > t) venting.out.gain.setTargetAtTime(0, t, 0.018);
    venting = null;
  }

  /** Turbo nodes exist only while the part is fitted, so a stock engine is untouched. */
  function fitTurbo(on) {
    if (on && !turbo) {
      const t = ac.currentTime, nodes = [], sources = [];
      const add = (n) => { nodes.push(n); return n; };
      const silent = () => { const n = add(ac.createGain()); n.gain.value = 0; n.connect(boostOut); return n; };
      const whistle = silent(), whine = silent(), rushLevel = silent();
      const tones = p.turbo.tones.map((factor) => {
        const osc = ac.createOscillator();
        osc.frequency.value = p.turbo.pitch[0] * factor;
        osc.connect(whistle);
        sources.push(osc);
        return { osc, factor };
      });
      const saw = ac.createOscillator(), sawTone = slow(add(ac.createBiquadFilter()));
      saw.type = 'sawtooth';
      saw.frequency.value = p.turbo.pitch[0] * TURBO.whine;
      sawTone.type = 'lowpass';
      sawTone.frequency.value = p.turbo.pitch[0];
      saw.connect(sawTone).connect(whine);
      // The air the wheel moves: a wide rush under the tones.
      const rush = ac.createBufferSource(), rushBand = slow(add(ac.createBiquadFilter()));
      rush.buffer = noise;
      rush.loop = true;
      rushBand.type = 'bandpass';
      rushBand.Q.value = 1.1;
      rushBand.frequency.value = p.turbo.air[0];
      rush.connect(rushBand).connect(rushLevel);
      sources.push(saw, rush);
      for (const src of sources) src === rush ? src.start(t, 1.1) : src.start(t);
      turbo = { whistle, whine, rushLevel, tones, saw, sawTone, rushBand, sources, nodes };
    } else if (!on && turbo) {
      const old = turbo, t = ac.currentTime;
      endVent(t);
      turbo = null;
      for (const g of [old.whistle, old.whine, old.rushLevel]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.03);
      }
      for (const src of old.sources) src.stop(t + 0.2);
      old.sources[0].onended = () => { for (const n of [...old.sources, ...old.nodes]) n.disconnect(); };
      spool = 0;
    }
  }

  const voice = {
    /** Hand over the recordings once loaded; the engine keeps running. */
    setSamples(s) {
      if (s?.nitroEnd?.getChannelData) hissBuffer = s.nitroEnd;
      for (const key of ['exhaustBang', 'exhaustCrack', 'exhaustCrackle', p.turbo.valve?.take, ...(p.turbo.flutter?.takes ?? []).map(([name]) => name), p.pop.bangs, p.pop.trains]) {
        if (s?.[key]?.getChannelData && !takes[key]) takes[key] = { buffer: s[key], cuts: SAMPLES[key].cuts, next: createTakes(SAMPLES[key].cuts?.length ?? 1) };
      }
      const keys = recorded.coast ? [...recorded.keys, recorded.coast.key] : recorded.keys;
      const recs = keys.map((key) => s?.[key]);
      if (stopped || recLayers || !recs.every((rec) => rec?.getChannelData && rec.length >= 4096)) return;
      sampleTone = filter('lowpass', 4000, 0.6);
      sampleGain = gain(0);
      const gains = engineLayers(p.name, rpmNow);
      // All layers start at one exact time: they then stay on the same firing phase and blend without beating.
      const when = ac.currentTime + 0.02;
      const all = recs.map((rec, i) => {
        const { rpm, loop: ends } = SAMPLES[keys[i]], level = recorded.levels[i] ?? recorded.coast.level;
        const layer = { rpm, level, gain: gain((gains[i] ?? 0) * level) };
        layer.src = loop(ends ? rec : seamless(rec), layer.gain, ends?.[0], when, ends);
        layer.src.playbackRate.value = rpmNow / rpm;
        wowDepth.connect(layer.src.detune);
        layer.gain.connect(sampleTone);
        return layer;
      });
      recLayers = all.slice(0, 4);
      coastLayer = all[4] ?? null;
      sampleTone.connect(sampleGain).connect(bite);
    },

    /** Level of the pops of a lift for the surroundings: between tunnel walls the engine is louder, and they have to stand above it. */
    setPopLevel(k) { popSpace.gain.setTargetAtTime(k, ac.currentTime, 0.05); },

    /** One exhaust pop, intensity 0..1 (an event of js/car/backfire.js), `when` s from now (keeps train timing); lift: a shot of letting go of the throttle. */
    pop(intensity, when = 0, first = false, lift = false) {
      const s = clamp01(intensity);
      if (!(s > 0) || stopped) return;
      const at = ac.currentTime + (when > 0 && when < 0.5 ? when : 0);
      if (lift) { if (s > LIFT.from) stepBack(at, Math.min(1, s * 1.4), LIFT.duck, LIFT.back); }
      else if (s > POP.thump) stepBack(at, (s - POP.thump) / (1 - POP.thump));
      if (takes.exhaustBang && takes.exhaustCrack) { recordedPop(s, at, first, lift); return; }
      if (!first) { firePop(s, when); return; }
      // The first bang of a lift: two pops a few ms apart, pitched lower, read as one fat, deep shot.
      firePop(s, when, 0.72 + 0.12 * Math.random());
      firePop(s * 0.7, when + 0.004 + 0.004 * Math.random(), 0.8 + 0.15 * Math.random());
    },

    /** What throws the sound of a loud pop back: [delay s, level, lowpass Hz] each, none by default. */
    setEcho(taps) { echo = taps ?? []; },

    /**
     * Fit parts: { turbo?: boolean, intake?: 'stock' | 'cold-air' }. Missing keys stay as they are. Turbo off and a stock intake leave the sound exactly as without parts.
     */
    setParts(next = {}) {
      if (stopped || !next) return;
      if ('turbo' in next) parts.turbo = !!next.turbo;
      if ('intake' in next) parts.intake = next.intake === 'cold-air' ? 'cold-air' : 'stock';
      blown = parts.turbo ? 1 : p.turbo.stock ?? 0;
      fitTurbo(blown > 0);
      const cold = parts.intake === 'cold-air';
      intakeLevel = cold ? COLD_AIR.level : 1;
      intakeFreq = cold ? COLD_AIR.freq : 1;
      const q = cold ? COLD_AIR.q : 0.9;
      if (intake.Q.value !== q) intake.Q.value = q;
    },

    /**
     * Follow the car. Call once per frame. `at` (optional, s on the audio clock) schedules this step ahead
     * instead of now; steps must then come in time order (the garage preview plays a scripted rev this way).
     */
    update(car, dt, at) {
      if (stopped) return;
      const t = Number.isFinite(at) && at > ac.currentTime ? at : ac.currentTime;
      clock = t;
      const rpm01 = clamp01(car.rpm);
      const rpm = Math.max(p.idle, rpm01 * redline);
      const rev = clamp01((rpm - p.idle) / (redline - p.idle));
      rpmNow = rpm;

      // Gear changes cut the power for a moment, which the ear reads as the shift.
      const shifted = gear !== null && gear > 0 && car.gear > gear;
      if (gear !== null && car.gear !== gear && car.gear > 0) {
        if (car.gear > gear) shiftCut = p.shift.cut;
        else { shiftCut = 0.05; blip = 0.2; } // a downshift: the clutch opens, a dab of throttle brings the revs up
        if (car.gear > gear && rev > 0.45 && Math.random() < 0.5) tick();
      }
      gear = car.gear;
      const cutBefore = shiftCut > 0;
      shiftCut = Math.max(0, shiftCut - dt);
      blip = Math.max(0, blip - dt);

      const throttle = clamp01(car.throttle);
      let target = throttle;
      if (shiftCut > 0) target *= 0.05;
      else if (blip > 0) target = Math.max(target, p.shift.blip);
      kick = cutBefore && shiftCut === 0 && throttle > 0.5 ? p.shift.kick * throttle : kick * Math.exp(-dt / 0.07);
      if (rpm01 > 0.985 && target > 0.5) {
        limiterPhase = (limiterPhase + dt * p.limiter.hz) % 1;
        const cut = limiterPhase > 0.5;
        if (cut && !limiterCut && Math.random() < 0.3) tick();
        limiterCut = cut;
        if (cut) target *= 0.3;
      } else limiterCut = false;
      load += (target - load) * (1 - Math.exp(-dt / (target > load ? p.answer : 0.03)));
      const coast = 1 - load;
      boostAmt += (clamp01(car.boosting) - boostAmt) * (1 - Math.exp(-dt / 0.08));
      if (boostAmt < 1e-4 && !(car.boosting > 0)) boostAmt = 0;

      // Slight unevenness at idle.
      const wobble = 1 + Math.sin(t * 7.3) * Math.sin(t * 2.9) * 0.025 * (1 - rev);
      rate = rpm / p.renderRpm * wobble;
      loadSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      coastSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
      // Some hard pulses stay in at idle, otherwise it is only a hum that small speakers drop.
      loadGain.gain.setTargetAtTime(0.15 + 0.85 * load + 0.4 * coast * (1 - rev) ** 2, t, 0.02);
      coastGain.gain.setTargetAtTime(0.75 * coast + 0.1, t, 0.02);
      const [low, byLoad, byRev] = p.cutoff;
      tone.frequency.setTargetAtTime(low + byLoad * load * (0.35 + 0.65 * rev) + byRev * rev * (0.6 + 0.4 * load) + 700 * boostAmt, t, 0.03);
      intake.frequency.setTargetAtTime(lerp(p.intake[0], p.intake[1], rev) * intakeFreq, t, 0.05);
      // The throttle as loudness and as brightness.
      const closedLevel = lerp(1, p.coast, smoothstep(0.02, 0.3, rev));
      power.gain.setTargetAtTime(LOUD * lerp(closedLevel, 1, load) * (1 + kick) * (limiterCut ? p.limiter.floor : shiftCut > 0 ? 0.7 : 1), t, limiterCut || shiftCut > 0 ? 0.008 : 0.018);
      bite.gain.setTargetAtTime(lerp(-6 * smoothstep(0.02, 0.3, rev), p.bite * (0.35 + 0.65 * rev) + 4 * kick, load), t, 0.025);
      honkGain.gain.setTargetAtTime(p.honk[2] * load ** 1.5 * (0.35 + 0.65 * rev) * intakeLevel, t, 0.025);
      honk[1].frequency.setTargetAtTime(p.honk[1][0] * (0.85 + 0.3 * rev) * lerp(1, intakeFreq, 0.5), t, 0.05);
      if (valveSrc) {
        valveSrc.playbackRate.setTargetAtTime(rate, t, 0.018);
        valveGain.gain.setTargetAtTime(p.valves[1] * (0.45 + 0.55 * rev), t, 0.05);
      }
      intakeGain.gain.setTargetAtTime(p.intake[2] * load * (0.25 + rev) * intakeLevel + p.intake[2] * BOOST.intake * boostAmt, t, 0.04);
      out.gain.setTargetAtTime(p.level * (0.5 + 0.32 * load + 0.18 * rev), t, 0.03);
      const grind = p.grind ? load * (0.35 + 0.65 * rev) * (1 - boostAmt) : 0; // the nitro brings its own
      boostDry.gain.setTargetAtTime(1 - (1 - BOOST.dry) * boostAmt - (p.grind ? (1 - p.grind[1]) * grind : 0), t, 0.03);
      satGain.gain.setTargetAtTime(BOOST.sat * boostAmt + (p.grind ? p.grind[0] * grind : 0), t, 0.03);

      // Turbulence follows load and rpm; the overrun keeps a little.
      turbBand.frequency.setTargetAtTime(lerp(p.turb[0], p.turb[1], rev), t, 0.05);
      turbDepth.gain.setTargetAtTime(p.turb[2] * (0.25 + 0.75 * load) * (0.3 + 0.7 * rev), t, 0.03);
      // Live jitter: rougher on the overrun and at idle, steadier when pulling hard.
      const firing = rpm / 60 * p.cylinders / 2;
      const amFc = Math.min(150, Math.max(12, firing * 0.5));
      amLow.frequency.setTargetAtTime(amFc, t, 0.05);
      amDepth.gain.setTargetAtTime(lerp(p.am[0], p.am[1], coast) * (1 + 0.6 * (1 - rev)) * noiseGain(amFc, sr), t, 0.05);
      wowDepth.gain.setTargetAtTime(lerp(p.cents[0], p.cents[1], coast) * (1 + 0.7 * (1 - rev)) * noiseGain(9, sr), t, 0.05);

      if (recLayers) {
        const mix = engineMix(p.name, rpm, load);
        const gains = engineLayers(p.name, rpm);
        // The closed-throttle recording takes over from the others at equal power.
        const over = coastLayer ? coast * smoothstep(...recorded.coast.from, rpm) : 0;
        if (coastLayer) {
          coastLayer.src.playbackRate.setTargetAtTime(rpm / coastLayer.rpm * wobble, t, 0.018);
          coastLayer.gain.gain.setTargetAtTime(Math.sqrt(over) * coastLayer.level, t, 0.03);
        }
        recLayers.forEach((layer, i) => {
          layer.src.playbackRate.setTargetAtTime(rpm / layer.rpm * wobble, t, 0.018);
          layer.gain.gain.setTargetAtTime(gains[i] * Math.sqrt(1 - over) * layer.level, t, 0.03);
        });
        sampleGain.gain.setTargetAtTime(mix.sample, t, 0.03);
        sampleTone.frequency.setTargetAtTime(2200 + 9000 * load, t, 0.04);
        synthMix.gain.setTargetAtTime(mix.synth, t, 0.03);
      }

      // Turbo: the spool lags behind load and rpm, the pitch follows it. The whistle is loudest while the wheel speeds up, the whine and the rush
      // stay as long as there is boost.
      if (turbo) {
        const q = p.turbo, want = load * smoothstep(0.25, 0.85, rev), felt = 0.4 + 0.6 * blown;
        const lifted = throttle < 0.2 && lastThrottle >= 0.2;
        if (lifted && spool > 0.1) { letGo(spool * felt, false); spool *= 0.5; }
        else if (shifted && throttle > 0.5 && spool >= FLUTTER.from) { letGo(spool * felt, true); spool *= 0.8; }
        else if (throttle > 0.4 && venting && !venting.shift) endVent(t);
        const rising = clamp01((want - spool) * 3);
        spool += (want - spool) * (1 - Math.exp(-dt / (want > spool ? spoolUp : TURBO.spoolDown)));
        const f = lerp(q.pitch[0], q.pitch[1], spool), pull = blown * toneLevel * (0.25 + 0.75 * load);
        for (const { osc, factor } of turbo.tones) osc.frequency.setTargetAtTime(f * factor, t, 0.03);
        turbo.saw.frequency.setTargetAtTime(f * TURBO.whine, t, 0.03);
        turbo.sawTone.frequency.setTargetAtTime(f * TURBO.whine * 2.2, t, 0.03);
        turbo.whistle.gain.setTargetAtTime(q.whistle * pull * spool ** 1.2 * (q.hold + (1 - q.hold) * rising), t, 0.05);
        turbo.whine.gain.setTargetAtTime(q.whine * pull * spool ** 2, t, 0.05);
        turbo.rushBand.frequency.setTargetAtTime(lerp(q.air[0], q.air[1], spool), t, 0.05);
        turbo.rushLevel.gain.setTargetAtTime(q.rush * pull * spool ** 2, t, 0.05);
      }
      // A short gulp of air when the throttle snaps open; a cold-air intake lets much more of it out.
      closed = throttle < 0.25 ? 0 : closed + dt;
      if (throttle > 0.6 && lastThrottle <= 0.6 && closed < 0.15) {
        shot({ offset: t * 7.3 % 2, freq: 750, to: 180, q: 1.2, level: (parts.intake === 'cold-air' ? 0.35 : p.gulp) * (0.5 + 0.5 * rev), attack: 0.012, length: 0.16, out: air });
      }
      lastThrottle = throttle;
      clock = null;
    },

    /** Fade out, stop every source and free all nodes. */
    stop() {
      if (stopped) return;
      fitTurbo(false);
      stopped = true;
      const t = ac.currentTime;
      for (const g of [fade, air, boostOut]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.05);
      }
      sources[0].onended = () => {
        for (const s of sources) s.disconnect();
        for (const n of nodes) n.disconnect();
      };
      for (const s of sources) s.stop(t + 0.4);
    }
  };
  voice.setSamples(samples);
  if (spec?.parts) voice.setParts(spec.parts);
  else if (blown > 0) fitTurbo(true);
  return voice;
}
