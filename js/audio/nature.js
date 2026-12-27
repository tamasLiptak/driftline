// DRIFTLINE audio: nature along the pass. Waterfall and creek are loops at their real places, birds are single calls with
// pauses between them, each from its own spot. Level and lowpass by distance, pan by direction, as for other cars (others.js).
// Path: water -> lowpass -> level -> pan -> cockpit filter; bird -> level -> lowpass -> pan -> cockpit filter. js/audio/audio.js owns
// the bus and lets it fade when update() stops coming.
import { SAMPLES } from './samples.js';
import { otherPan } from './others.js';

/** Water: level at `near` m, silent beyond `range` m; bands of noise that stand in for the recording: [type, Hz, Q, level]. */
export const WATER = {
  waterfall: { sample: 'waterfall', level: 0.85, near: 14, range: 150, bands: [['lowpass', 500, 0.5, 0.75], ['bandpass', 1300, 0.6, 0.38], ['bandpass', 3800, 0.6, 0.16]] },
  cascade: { sample: 'cascade', level: 1, near: 40, range: 430, bands: [['lowpass', 380, 0.5, 0.9], ['bandpass', 1000, 0.6, 0.35], ['bandpass', 3000, 0.6, 0.1]] },
  creek: { sample: 'creek', level: 0.65, near: 10, range: 75, bands: [['bandpass', 650, 0.8, 0.8], ['bandpass', 1900, 0.9, 0.5]] },
};

/**
 * Birds. `repeat`: calls in one visit [least, most], `pause` s between them; `away` m and `up` m of the perch;
 * `weight` per time of day (others: 1); `notes` stand in for the recording: [start s, length s, Hz, Hz at the end].
 */
export const BIRDS = {
  warbler: { sample: 'birdWarbler', level: 0.75, repeat: [1, 3], pause: [3.5, 6], away: [18, 55], up: [3, 12], weight: { morning: 3, dusk: 2, afternoon: 2, noon: 2 },
    notes: [[0, 0.95, 2000, 2020], [0.97, 0.1, 2500, 3800], [1.08, 0.18, 3900, 1500]] },
  wren: { sample: 'birdWren', level: 0.6, repeat: [1, 2], pause: [2.5, 5], away: [14, 40], up: [1, 6], weight: { morning: 3 },
    notes: Array.from({ length: 14 }, (_, i) => [i * 0.11, 0.09, 6200 - (i % 4) * 300, 3900]) },
  tit: { sample: 'birdTit', level: 0.7, repeat: [2, 4], pause: [0.5, 1.6], away: [14, 45], up: [4, 14], weight: { morning: 2, noon: 2 },
    notes: [0, 1, 2].flatMap((i) => [[i * 0.5, 0.13, 4150, 4000], [i * 0.5 + 0.25, 0.13, 5400, 5000]]) },
  crow: { sample: 'birdCrow', level: 0.8, repeat: [2, 4], pause: [0.25, 1.1], away: [25, 80], up: [8, 25], weight: { dusk: 4, noon: 2, afternoon: 2 },
    notes: [[0, 0.32, 1250, 950]], harsh: true },
  kite: { sample: 'birdKite', level: 0.95, repeat: [1, 2], pause: [2, 5], weight: { noon: 2, afternoon: 2 },
    notes: [[0, 0.25, 3600, 2700], [0.27, 0.9, 2500, 2350]] },
};
const KINDS = Object.keys(BIRDS);
/** s between two visits on a dry day; less life outside (drizzle) makes them longer. */
const GAP = [3, 9];
const BIRD_NEAR = 16, BIRD_RANGE = 260;
const KITE_RANGE = 230;     // m: the kite calls only while it can be seen this near
const CALLS = 3;            // bird calls sounding at once
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NOWHERE = { near: 1, range: 1 };

/** Level 0..1 at a distance in m: full up to `near`, fading to nothing at `range`. */
export function natureLevel(d, { near, range } = NOWHERE) {
  if (!(d < range)) return 0;
  return (Math.max(d, near) / near) ** -1.1 * Math.min(1, (range - d) / (range * 0.3));
}

/**
 * Next bird, by weight of the time of day, not the last one again.
 * @param {string} time js/world/conditions.js; @param {string|null} last; @param {boolean} kite the kite is in the sky
 */
export function pickBird(time, last, kite, random = Math.random) {
  let sum = 0;
  const weight = (k) => (k === last || (k === 'kite' && !kite) ? 0 : BIRDS[k].weight[time] ?? 1);
  for (const k of KINDS) sum += weight(k);
  let x = random() * sum;
  for (const k of KINDS) if (weight(k) > 0 && (x -= weight(k)) < 0) return k;
  return last === 'crow' ? 'tit' : 'crow';
}

/**
 * @param {BaseAudioContext} ac
 * @param {{ noise: AudioBuffer, water: AudioNode, birds: AudioNode, samples: () => object, random?: () => number }} o
 */
export function createNature(ac, { noise, water, birds, samples, random = Math.random }) {
  const offline = typeof ac.startRendering === 'function';
  const span = ([a, b]) => a + (b - a) * random();
  const set = (param, v, tau) => param.setTargetAtTime(v, ac.currentTime, tau);
  const flows = [];           // water of the track: { kind, points, voice }
  const calls = new Set();    // bird calls that sound now
  const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
  let life = 0, time = 'noon', live = null;
  let visit = null;           // the bird that sits there now: { kind, x, y, z, left, at, take }
  let next = -1, last = null;

  const node = (v, to) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; };
  const band = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const panner = (to) => { const n = ac.createStereoPanner?.() ?? ac.createGain(); n.connect(to); return n; };

  /** Water loop, silent at first. The recording runs twice at slightly different speeds, so the loops never line up again. */
  function flow(kind, buffer) {
    const W = WATER[kind], pan = panner(water), level = node(0, pan), air = band('lowpass', 9000, -3, level), srcs = [];
    const run = (buf, to, offset, rate = 1, loop) => {
      const s = ac.createBufferSource();
      s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      if (loop) [s.loopStart, s.loopEnd] = loop;
      s.connect(to); s.start(ac.currentTime, offset);
      srcs.push(s);
    };
    if (buffer) {
      const { gain = 1, loop } = SAMPLES[W.sample], [a, b] = loop;
      const both = node(gain * Math.SQRT1_2, air);
      [1, 0.93].forEach((rate, i) => run(buffer, both, a + (b - a) * 0.45 * i, rate, loop));
    } else W.bands.forEach(([type, f, q, v], i) => run(noise, band(type, f, q, node(v, air)), 0.4 + i * 0.7));
    return { recorded: !!buffer, pan, level, air, srcs };
  }

  function dry(f, tau = 0.08) {
    const v = f.voice, t = ac.currentTime;
    if (!v) return;
    f.voice = null;
    v.level.gain.cancelScheduledValues(t);
    v.level.gain.setTargetAtTime(0, t, tau);
    for (const s of v.srcs) s.stop(t + tau * 10);
    if (!offline) v.srcs[0].onended = () => v.pan.disconnect();
  }

  /** One call of a bird from (x, y, z): the recording, or a few whistled notes. */
  function call(kind, at, take) {
    const B = BIRDS[kind], buffer = samples()[B.sample], t = ac.currentTime + 0.02;
    const pan = panner(birds), air = band('lowpass', 9000, -3, pan), level = node(0, air), srcs = [];
    // No two calls alike: a little higher or lower, a little louder or softer.
    const rate = 0.95 + 0.1 * random(), v = { kind, at, pan, air, level, srcs, loud: B.level * (0.75 + 0.35 * random()), fresh: true };
    let end = t;
    if (buffer) {
      const { cuts, gain = 1 } = SAMPLES[B.sample], [from, length] = cuts[take % cuts.length], s = ac.createBufferSource();
      s.buffer = buffer; s.playbackRate.value = rate;
      s.connect(node(gain, level));
      s.start(t, from, length);
      end = t + length / rate;
      srcs.push(s);
    } else {
      for (const [start, length, f0, f1] of B.notes) {
        const o = ac.createOscillator(), env = node(0, level), a = t + start, b = a + length;
        o.type = B.harsh ? 'sawtooth' : 'sine';
        o.frequency.setValueAtTime(f0 * rate, a);
        o.frequency.linearRampToValueAtTime(f1 * rate, b);
        env.gain.setValueAtTime(0, a);
        env.gain.linearRampToValueAtTime(B.harsh ? 0.2 : 0.32, a + length * 0.25);
        env.gain.linearRampToValueAtTime(0, b);
        o.connect(env); o.start(a); o.stop(b + 0.01);
        srcs.push(o);
        end = Math.max(end, b);
      }
    }
    v.end = end + 0.02;
    calls.add(v);
    counts[kind]++;
    return end;
  }

  function hush(v, tau) {
    calls.delete(v);
    if (tau) {
      const t = ac.currentTime;
      v.level.gain.cancelScheduledValues(t);
      v.level.gain.setTargetAtTime(0, t, tau);
      for (const s of v.srcs) s.stop(t + tau * 8);
      if (!offline) setTimeout(() => v.pan.disconnect(), tau * 8000 + 100);
    } else v.pan.disconnect();
  }

  const spot = { x: 0, y: 0, z: 0 };
  /** Level, tone and pan of a sound at p, seen from the ear. */
  function place(v, p, d, ear, loud, tau) {
    if (tau) set(v.level.gain, loud, tau); else v.level.gain.setValueAtTime(loud, ac.currentTime);
    const f = 900 + 11000 * Math.exp(-d / 70), side = otherPan(p.x - ear.x, p.z - ear.z, ear.rx, ear.rz);
    if (tau) { set(v.air.frequency, f, tau); if (v.pan.pan) set(v.pan.pan, side, tau); } else { v.air.frequency.value = f; if (v.pan.pan) v.pan.pan.value = side; }
  }

  /** The point of a stream nearest to the ear, into `spot`; returns its distance. */
  function nearest(points, ear) {
    let best = Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], d = (p.x - ear.x) ** 2 + (p.y - ear.y) ** 2 + (p.z - ear.z) ** 2;
      if (d < best) { best = d; spot.x = p.x; spot.y = p.y; spot.z = p.z; }
    }
    return Math.sqrt(best);
  }

  function updateBirds(ear, kite) {
    const t = ac.currentTime;
    for (const v of calls) {
      if (t >= v.end) { hush(v, 0); continue; }
      const d = Math.hypot(v.at.x - ear.x, v.at.y - ear.y, v.at.z - ear.z);
      place(v, v.at, d, ear, v.loud * natureLevel(d, { near: BIRD_NEAR, range: BIRD_RANGE }), v.fresh ? 0 : 0.06);
      v.fresh = false;
    }
    if (!(life > 0)) return;
    if (next < 0) next = t + 1 + 3 * random() / life;
    const near = !!kite && Math.hypot(kite.x - ear.x, kite.y - ear.y, kite.z - ear.z) < KITE_RANGE;
    if (!visit) {
      if (t < next) return;
      const kind = last = pickBird(time, last, near, random), B = BIRDS[kind];
      visit = { kind, at: kite, left: Math.round(span(B.repeat)), take: Math.floor(random() * 8), when: t };
      if (kind !== 'kite') {
        // Somewhere around the car, ahead of a fast one: it would be out of earshot before the call is over.
        const a = random() * 2 * Math.PI, r = span(B.away), lead = 1.6;
        visit.at = { x: ear.x + Math.cos(a) * r + ear.vx * lead, y: ear.y + span(B.up), z: ear.z + Math.sin(a) * r + ear.vz * lead };
      }
    }
    if (t < visit.when) return;
    const p = visit.at, gone = visit.kind === 'kite' ? !near : Math.hypot(p.x - ear.x, p.z - ear.z) > 170;
    if (!gone && calls.size < CALLS) {
      visit.when = call(visit.kind, p, visit.take++) + span(BIRDS[visit.kind].pause);
      visit.left--;
      // The new call gets its place before it is heard.
      for (const v of calls) if (v.fresh) { const d = Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z); place(v, p, d, ear, v.loud * natureLevel(d, { near: BIRD_NEAR, range: BIRD_RANGE }), 0); v.fresh = false; }
    }
    if (gone || visit.left <= 0) { visit = null; next = t + span(GAP) / life; }
  }

  function stop() {
    for (const f of flows) dry(f, 0.03);
    for (const v of calls) hush(v, 0.02);
    visit = null; next = -1;
  }

  return {
    /** Voices that run: water, bird calls; calls so far per bird. */
    get debug() { return { water: flows.filter((f) => f.voice).map((f) => f.kind), recorded: flows.some((f) => f.voice?.recorded), birds: [...calls].map((v) => v.kind), counts: { ...counts } }; },

    /** Another track or other conditions. live(ear) -> { birds, time } where the day passes while one drives. @param {{ water?: Array<{ kind, points }>, birds?: number, time?: string, live?: Function }|null} what */
    set(what) {
      stop();
      flows.length = 0;
      for (const { kind, points } of what?.water ?? []) if (WATER[kind] && points?.length) flows.push({ kind, points, voice: null });
      life = clamp(Number.isFinite(what?.birds) ? what.birds : 0, 0, 1);
      time = what?.time ?? 'noon'; live = what?.live ?? null;
    },

    /** Once per frame. @param {{ x, y, z, rx, rz, vx, vz }} ear; @param {{ x, y, z }|null} kite the soaring kite while it is in the sky */
    update(ear, kite = null) {
      if (live) { const now = live(ear); life = clamp(now.birds, 0, 1); time = now.time; }
      for (const f of flows) {
        const W = WATER[f.kind], d = nearest(f.points, ear), buffer = samples()[W.sample];
        // A voice starts inside the range and ends a little beyond it.
        if (d > W.range + (f.voice ? 10 : 0)) { dry(f); continue; }
        if (f.voice && !f.voice.recorded && buffer) dry(f, 0.25); // the recording just arrived: fade over
        const v = f.voice ??= flow(f.kind, buffer);
        place(v, spot, d, ear, W.level * natureLevel(d, W), 0.1);
      }
      updateBirds(ear, kite);
    },

    stop,
  };
}
