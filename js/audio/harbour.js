// DRIFTLINE audio: the harbour. js/world/port/sounds.js says what sounds where, this plays it: places are loops at the point nearest to
// the ear, shots are single sounds that arrive as late as sound does. Level and lowpass by distance, pan by direction, as in nature.js.
// Path: sources -> lowpass -> level -> pan -> `loops` or `calls` (cockpit filters of js/audio/audio.js; the calls also ring in the reverb).
import { SAMPLES } from './samples.js';
import { otherPan } from './others.js';
import { natureLevel } from './nature.js';

/**
 * Loops: level at `near` m, silent beyond `range` m. `sample` with its speeds `rates` (two of them never line up again), `dull` Hz lowpass.
 * `bands` of noise [type, Hz, Q, level] and `tones` [Hz, level] are the whole sound, or stand in until the recording is there.
 * `buzz`: Hz at which the sound is chopped.
 */
export const PLACES = {
  surf: { sample: 'harborSurf', rates: [1, 0.93], level: 1.1, near: 16, range: 190, bands: [['lowpass', 420, 0.5, 0.7], ['bandpass', 1500, 0.5, 0.3]] },
  lap: { sample: 'harborLap', rates: [1, 0.91], level: 0.55, near: 9, range: 60, bands: [['bandpass', 380, 0.9, 0.7]] },
  crane: { sample: 'harborCrane', rates: [1], level: 1, near: 26, range: 200, bands: [['bandpass', 240, 3, 0.8]], tones: [[196, 0.05], [392, 0.03]] },
  freight: { sample: 'harborFreight', rates: [1, 0.94], level: 1.15, near: 22, range: 300, bands: [['lowpass', 300, 0.6, 0.9], ['bandpass', 1100, 0.8, 0.3]] },
  railcar: { sample: 'harborFreight', rates: [1.22], level: 0.75, near: 14, range: 150, dull: 2600, bands: [['bandpass', 420, 0.7, 0.8]] },
  heli: { sample: 'harborHeli', rates: [1], level: 0.95, near: 90, range: 520, bands: [['lowpass', 220, 0.7, 1]], buzz: 13 },
  flare: { sample: 'fireRoar', rates: [1, 0.9], level: 0.7, near: 45, range: 260, bands: [['lowpass', 190, 0.6, 1.1]] },
  steam: { level: 0.3, near: 9, range: 75, bands: [['highpass', 3800, 0.5, 0.35], ['bandpass', 1700, 0.6, 0.2]] },
  generator: { level: 0.5, near: 24, range: 170, bands: [['lowpass', 170, 0.8, 0.5]], tones: [[49, 0.2], [98.6, 0.12], [147.4, 0.05]] },
  /** Diesel of the cranes that ride over the stacks. */
  stacker: { level: 0.55, near: 16, range: 130, bands: [['lowpass', 240, 0.9, 0.5], ['bandpass', 1500, 1.2, 0.05]], tones: [[37, 0.2], [74.4, 0.16], [111, 0.07]] },
  /** Music of the meet in the container yard, mostly its bass from afar: beatBuffer(). */
  beat: { level: 0.75, near: 15, range: 150, beat: true, dull: 1500 },
  /** Traffic on the motorway and the city behind it: far, wide, always there. */
  city: { level: 0.5, near: 130, range: 900, bands: [['lowpass', 330, 0.4, 0.5], ['bandpass', 850, 0.6, 0.16]] },
  vents: { level: 0.6, near: 9, range: 70, bands: [['bandpass', 300, 0.7, 0.5], ['bandpass', 900, 0.6, 0.14]], tones: [[100, 0.05], [300, 0.012]] },
  weld: { level: 0.4, near: 14, range: 120, bands: [['bandpass', 3300, 0.8, 0.8], ['bandpass', 900, 1, 0.3]], buzz: 100 },
  /** The dry dock hall: its fans and pumps, and a grinder that is put on and lifted off. */
  works: { level: 0.5, near: 24, range: 78, bands: [['lowpass', 210, 0.7, 0.6], ['bandpass', 620, 1, 0.12]], tones: [[50, 0.1], [100, 0.07], [148, 0.03]] },
  grind: { level: 0.34, near: 12, range: 95, bands: [['bandpass', 2700, 3.5, 0.7], ['bandpass', 5200, 2, 0.35]], tones: [[196, 0.03], [588, 0.02]] },
  roof: { sample: 'rainHeavy', rates: [0.72, 0.66], level: 0.9, near: 60, range: 90, dull: 1500, bands: [['lowpass', 900, 0.5, 0.7]] },
};

/** Single sounds. `parts` [cut, s from the start, speed]: one after the other; without them one cut by chance. `play` is synthesized. */
export const SHOTS = {
  clang: { sample: 'harborClang', cuts: [0, 1], level: 0.8, near: 26, range: 330, tones: [[310, 0.12], [517, 0.08], [1290, 0.04]], length: 0.9 },
  land: { sample: 'harborClang', parts: [[2, 0, 0.8], [0, 0.05, 0.86]], level: 1.25, near: 30, range: 380, tones: [[62, 0.4], [270, 0.12], [610, 0.06]], length: 1.2 },
  horn: { sample: 'harborHorn', parts: [[0, 0, 0.7], [1, 3.1, 0.7]], level: 1.1, near: 150, range: 1500, tones: [[87, 0.24], [131, 0.18], [174, 0.1]], length: 2.4 },
  foghorn: { sample: 'harborHorn', parts: [[0, 0, 0.5]], level: 1.1, near: 170, range: 1500, tones: [[62, 0.26], [93, 0.18]], length: 3.4 },
  trainhorn: { sample: 'harborTrainHorn', parts: [[0, 0, 0.94], [0, 1.15, 0.94], [1, 2.3, 0.94]], level: 0.9, near: 60, range: 900, tones: [[370, 0.12], [440, 0.12], [554, 0.09]], length: 1.6 },
  gull: { sample: 'harborGull', level: 0.6, near: 16, range: 220, tones: [[1150, 0.1]], length: 0.5 },
  /** A sea that breaks over the wall: a heavy blow, then water that falls and runs off. */
  breaker: { wave: true, level: 1.5, near: 26, range: 260, length: 5 },
  burst: { boom: true, level: 1.5, near: 240, range: 1500, length: 1.4 },
};
/** Single sounds at once; more would only be mud. */
export const VOICES = 8;
const SOUND_SPEED = 343, LATE = 4; // m/s; s a sound is late at most

/** Two bars at 124 beats a minute, made here: kick, rolling bass, clap, hats, two dark chords. */
export function beatBuffer(ac) {
  const step = 60 / 124 / 4, n = Math.round(step * 32 * ac.sampleRate), b = ac.createBuffer(1, n, ac.sampleRate), x = b.getChannelData(0), T = Math.PI * 2; let v = 7; const rnd = () => ((v = (v * 16807) % 2147483647) / 1073741823.5 - 1);
  const add = (at, long, f) => { const i0 = Math.round(at * step * ac.sampleRate); for (let i = 0; i < long * ac.sampleRate; i++) x[(i0 + i) % n] += f(i / ac.sampleRate); };
  for (let k = 0; k < 32; k += 4) { add(k, 0.3, (t) => 0.8 * Math.sin(T * (46 * t + 5.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11)); add(k + 2, 0.06, () => 0.05 * rnd()); }
  const BASS = [, , 41.2, 41.2, , 41.2, 49, , , , 41.2, 41.2, , 61.7, 55, , , , 36.7, 36.7, , 36.7, 41.2, , , , 36.7, 36.7, , 49, 46.2, ,];
  BASS.forEach((f, k) => { if (f) add(k, 0.13, (t) => 0.42 * Math.tanh(2.2 * Math.sin(T * f * t) + 0.7 * Math.sin(T * f * 2 * t)) * Math.min(1, t * 200) * Math.exp(-t * 9)); });
  for (const k of [4, 12, 20, 28]) add(k, 0.16, (t) => 0.2 * rnd() * Math.exp(-t * 24)); for (const [k, chord] of [[0, [164.8, 196, 246.9]], [7, [164.8, 196, 246.9]], [16, [146.8, 185, 220]], [23, [146.8, 185, 220]]]) add(k, 0.6, (t) => chord.reduce((a, f) => a + Math.sin(T * f * t) + 0.4 * Math.sin(T * f * 2.01 * t), 0) * 0.05 * Math.min(1, t * 90) * Math.exp(-t * 5));
  return b;
}

/**
 * @param {BaseAudioContext} ac
 * @param {{ noise: AudioBuffer, loops: AudioNode, calls: AudioNode, sample: (key: string) => AudioBuffer|undefined, random?: () => number }} o
 */
export function createHarbour(ac, { noise, loops, calls, sample, random = Math.random }) {
  const offline = typeof ac.startRendering === 'function';
  const set = (param, v, tau) => param.setTargetAtTime(v, ac.currentTime, tau);
  const node = (v, to) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; };
  const band = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const chain = (to) => { const pan = ac.createStereoPanner?.() ?? ac.createGain(); pan.connect(to); const level = node(0, pan); return { pan, level, air: band('lowpass', 9000, -3, level), srcs: [] }; };
  const flows = [], ringing = new Set(), counts = Object.fromEntries(Object.keys(SHOTS).map((k) => [k, 0]));
  let shots = null, beat = null;

  function run(v, buffer, to, offset, rate, loop) {
    const s = ac.createBufferSource();
    s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
    if (loop) [s.loopStart, s.loopEnd] = loop;
    s.connect(to); s.start(ac.currentTime, offset); v.srcs.push(s);
  }
  function hum(v, type, f, level, to, from = ac.currentTime) {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(node(level, to)); o.start(from); v.srcs.push(o); return o;
  }

  function flow(kind, buffer) {
    const P = PLACES[kind], v = chain(loops); v.recorded = !!buffer;
    const to = P.dull ? band('lowpass', P.dull, -3, v.air) : v.air;
    if (buffer) {
      const { gain = 1, loop } = SAMPLES[P.sample], [a, b] = loop ?? [0, buffer.duration], both = node(gain / Math.sqrt(P.rates.length), to);
      P.rates.forEach((rate, i) => run(v, buffer, both, a + (b - a) * ((0.45 * i + random()) % 1), rate, [a, b]));
      return v;
    }
    let out = to;
    if (P.beat) { beat ??= beatBuffer(ac); run(v, beat, to, 0, 1, [0, beat.duration]); return v; }
    if (P.buzz) { out = node(0.5, to); hum(v, 'sawtooth', P.buzz, 0.5, out.gain); }
    P.bands?.forEach(([type, f, q, level], i) => run(v, noise, band(type, f, q, node(level, out)), 0.4 + i * 0.7, 1));
    for (const [f, level] of P.tones ?? []) hum(v, 'sine', f, level, out);
    return v;
  }

  /** Fade a voice out and let it go. */
  function hush(v, tau) {
    const t = ac.currentTime;
    v.level.gain.cancelScheduledValues(t);
    v.level.gain.setTargetAtTime(0, t, tau);
    for (const s of v.srcs) try { s.stop(t + tau * 8); } catch { /* over already */ }
    if (!offline) setTimeout(() => v.pan.disconnect(), tau * 8000 + 100);
  }

  /** Level, tone and pan of a sound at p; tau 0: at once. */
  function put(v, p, d, ear, loud, tau) {
    const f = 700 + 11000 * Math.exp(-d / 85), side = otherPan(p.x - ear.x, p.z - ear.z, ear.rx, ear.rz);
    if (tau) { set(v.level.gain, loud, tau); set(v.air.frequency, f, tau); if (v.pan.pan) set(v.pan.pan, side, tau); }
    else { v.level.gain.setValueAtTime(loud, ac.currentTime); v.air.frequency.value = f; if (v.pan.pan) v.pan.pan.value = side; }
  }
  const away = (p, ear) => Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z);

  /** A firework far away: a dull thump, then crackling. */
  function boom(v, t) {
    const s = ac.createBufferSource(), low = band('lowpass', 260, 0.7, v.air), hit = node(0, low); s.buffer = noise; s.connect(hit); s.start(t, random() * 1.2); s.stop(t + 1.4); v.srcs.push(s);
    hit.gain.setValueAtTime(0, t); hit.gain.linearRampToValueAtTime(1.6, t + 0.008); hit.gain.setTargetAtTime(0, t + 0.03, 0.16);
    low.frequency.setValueAtTime(420, t); low.frequency.exponentialRampToValueAtTime(70, t + 0.6);
    if (random() < 0.5) return;
    const c = ac.createBufferSource(), e = node(0, v.air); c.buffer = noise; c.connect(band('highpass', 1600, 0.5, e)); c.start(t + 0.3, random() * 1.2); c.stop(t + 1.4); v.srcs.push(c);
    for (let k = 0; k < 12; k++) { const a = t + 0.35 + 0.08 * k + 0.05 * random(); e.gain.setValueAtTime(0.5 * random(), a); e.gain.setTargetAtTime(0, a + 0.002, 0.008); }
  }

  /** A sea over the wall: blow, roar of the water in the air, its fall on the ground `falls` s after the blow. */
  function wave(v, t, falls = 1.3) {
    for (const [type, f, q, start, peak, rise, fall] of [['lowpass', 150, 0.8, 0, 1.9, 0.03, 0.35], ['lowpass', 900, 0.4, 0.05, 0.6, 0.25, 0.7], ['bandpass', 2600, 0.5, falls, 0.5, 0.4, 0.9]]) {
      const s = ac.createBufferSource(), e = node(0, band(type, f, q, v.air)); s.buffer = noise; s.loop = true; s.connect(e); s.start(t + start, random() * 1.2); s.stop(t + 3.7 + falls); v.srcs.push(s);
      e.gain.setValueAtTime(0, t + start); e.gain.linearRampToValueAtTime(peak, t + start + rise); e.gain.setTargetAtTime(0, t + start + rise, fall);
    }
  }

  function fire(shot, ear) {
    const S = SHOTS[shot.kind]; if (!S) return;
    const d = away(shot, ear); if (d > S.range || ringing.size >= VOICES) return;
    const buffer = S.sample && sample(S.sample), t = ac.currentTime + 0.02 + Math.min(LATE, d / SOUND_SPEED), v = chain(calls);
    // No two alike: a little higher or lower.
    const tune = 0.97 + 0.06 * random();
    v.at = { x: shot.x, y: shot.y, z: shot.z }; v.S = S; v.loud = S.level * (shot.power ?? 1); v.kind = shot.kind; v.end = t;
    if (S.boom || S.wave) { (S.wave ? wave : boom)(v, t, shot.falls); v.end = t + S.length - 1.3 + (shot.falls ?? 1.3); }
    else if (buffer) {
      const { cuts, gain = 1 } = SAMPLES[S.sample], from = S.cuts ?? cuts.map((_, i) => i), out = node(gain, v.air);
      for (const [cut, start, rate] of S.parts ?? [[from[Math.floor(random() * from.length)], 0, 1]]) {
        const s = ac.createBufferSource(), [a, length] = cuts[cut], speed = rate * tune;
        s.buffer = buffer; s.playbackRate.value = speed; s.connect(out); s.start(t + start, a, length); v.srcs.push(s);
        v.end = Math.max(v.end, t + start + length / speed);
      }
    } else {
      const e = node(0, v.air); v.end = t + S.length;
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.02); e.gain.setTargetAtTime(0, t + S.length * 0.4, S.length * 0.12);
      for (const [f, level] of S.tones) hum(v, 'triangle', f * tune, level, e, t).stop(v.end);
    }
    put(v, v.at, d, ear, v.loud * natureLevel(d, S), 0);
    ringing.add(v); counts[shot.kind]++;
  }

  function stop() {
    for (const f of flows) if (f.voice) { hush(f.voice, 0.03); f.voice = null; }
    for (const v of ringing) hush(v, 0.02);
    ringing.clear();
  }

  return {
    /** Loops that run, whether all that could be are recordings, single sounds that ring, and how many there were of each. */
    get debug() { const on = flows.filter((f) => f.voice); return { loops: on.map((f) => f.kind), recorded: on.length > 0 && on.every((f) => f.voice.recorded || !PLACES[f.kind].sample), shots: [...ringing].map((v) => v.kind), counts: { ...counts } }; },

    /** Another track. @param {{ places: Array<{ kind, points, on }>, shots: Array<{ kind, x, y, z, power }> }|null} what live objects of js/world/port/sounds.js */
    set(what) {
      stop();
      flows.length = 0;
      for (const p of what?.places ?? []) if (PLACES[p.kind] && p.points?.length) flows.push({ kind: p.kind, place: p, voice: null });
      shots = what?.shots ?? null;
    },

    /** Once per frame. @param {{ x, y, z, rx, rz }} ear */
    update(ear) {
      for (const f of flows) {
        const P = PLACES[f.kind], { points, on } = f.place;
        let p = points[0], d = Infinity;
        for (let i = 0; i < points.length; i++) { const e = away(points[i], ear); if (e < d) { d = e; p = points[i]; } }
        const loud = P.level * on * natureLevel(d, P), buffer = P.sample ? sample(P.sample) : undefined;
        // A voice starts inside its range and ends a little beyond it, or some seconds after it fell silent.
        if (loud > 0) f.quiet = ac.currentTime;
        if (d > P.range + (f.voice ? 10 : 0) || (!(loud > 0) && ac.currentTime - (f.quiet ?? -9) > 4)) { if (f.voice) hush(f.voice, 0.08); f.voice = null; continue; }
        if (f.voice && !f.voice.recorded && buffer) { hush(f.voice, 0.25); f.voice = null; } // the recording just arrived: fade over
        put(f.voice ??= flow(f.kind, buffer), p, d, ear, loud, 0.1);
      }
      const t = ac.currentTime;
      for (const v of ringing) {
        if (t > v.end + 0.05) { ringing.delete(v); v.pan.disconnect(); continue; }
        const d = away(v.at, ear);
        put(v, v.at, d, ear, v.loud * natureLevel(d, v.S), 0.06);
      }
      if (shots) for (const s of shots) fire(s, ear);
    },

    stop,
  };
}
