// DRIFTLINE audio: the other cars of an online room. The nearest few get an engine voice (js/audio/engine.js) and tire
// squeal, placed around the listener: level and lowpass by distance, pan by direction, Doppler on the engine speed.
// Their exhausts pop too: each voice has its own js/car/backfire.js, reading the car as it arrives over the network.
// Path per car: engine + tires -> lowpass -> level -> pan -> view lowpass (cockpit) -> bus. js/audio/audio.js owns the bus.
// Spec: docs/superpowers/specs/2026-12-19-online-contact-design.md.
import { createEngineVoice } from './engine.js';
import { createBackfire } from '../car/backfire.js';

/** Cars heard at once. */
export const OTHER_VOICES = 3;
/** m: silent beyond; a voice starts inside HEAR_RANGE and ends beyond HEAR_RANGE + 10. */
export const HEAR_RANGE = 90;
const NEAR = 7;             // m with full level
const LEVEL = 0.75;         // against the own engine at NEAR m
const SOUND_SPEED = 343;
const GRAIN_AHEAD = 0.1;
/** Pops quieter than this at the listener are left out. */
const POP_MIN = 0.03;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

/** Level 0..1 at a distance in m. */
export function otherLevel(d) {
  if (!(d < HEAR_RANGE)) return 0;
  const x = Math.max(d, NEAR) / NEAR;
  return x ** -1.1 * Math.min(1, (HEAR_RANGE - d) / 25);
}

/** Pan -1..1 (right positive) of a car at (dx, dz) from the listener whose right side points to (rx, rz). */
export function otherPan(dx, dz, rx, rz) {
  const d = Math.hypot(dx, dz);
  return d < 0.01 ? 0 : clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 * Math.min(1, d / 4);
}

/** Factor on the heard pitch; `closing` in m/s, positive when the cars come closer. */
export const doppler = (closing) => SOUND_SPEED / (SOUND_SPEED - clamp(closing, -80, 80));

/** Squeal strength 0..1 from the wheels, as for the own car. */
export function otherSqueal(car) {
  let sum = 0; // only dry tarmac squeals: not damp, wet or a puddle
  for (const w of car.wheels) if (w.grounded && (w.surface === 'asphalt' || w.surface === 'curb')) sum += clamp01((clamp01(w.slip) - 0.12) / 0.88) / 4;
  return Math.min(1, sum * 2) ** 1.5 * Math.min(1, car.speed / 6);
}

/**
 * @param {BaseAudioContext} ac
 * @param {{ noise: AudioBuffer, out: AudioNode, samples: () => object, squeal: () => object[] }} o `squeal`: own squealSources()
 */
export function createOthers(ac, { noise, out, samples, squeal }) {
  const voices = new Map();   // car id -> voice
  const heard = { rpm: 0, throttle: 0, gear: 1, boosting: 0 };
  const near = [];
  const set = (param, v, tau = 0.05) => param.setTargetAtTime(v, ac.currentTime, tau);

  function start(o) {
    const pan = ac.createStereoPanner?.() ?? ac.createGain();
    pan.connect(out);
    const level = ac.createGain();
    level.gain.value = 0;
    level.connect(pan);
    const air = ac.createBiquadFilter();
    air.type = 'lowpass'; air.frequency.value = 8000; air.Q.value = -3;
    air.connect(level);
    const tires = ac.createGain();
    tires.gain.value = 0;
    tires.connect(air);
    const engine = createEngineVoice(ac, air, noise, o.spec, samples());
    if (o.parts) engine.setParts?.(o.parts);
    // Another seed per car, so two of the same kind do not pop in step.
    const backfire = createBackfire(o.spec, 1 + Math.floor(Math.random() * 1e6));
    const v = { spec: o.spec, parts: o.parts, pan, level, air, tires, engine, backfire, sources: null, at: 0, fadeIn: 0.03 };
    voices.set(o.id, v);
    return v;
  }

  function stop(id, v) {
    voices.delete(id);
    set(v.level.gain, 0, 0.03);
    v.engine.stop();
    const free = () => { v.level.disconnect(); v.air.disconnect(); v.tires.disconnect(); v.pan.disconnect(); };
    if (typeof ac.startRendering === 'function') return; // offline: the graph goes with the context
    setTimeout(free, 600);
  }

  /** Overlapping grains of the squeal recordings, as js/audio/audio.js does for the own tires. */
  function grains(v, strength, pitch) {
    v.sources ??= squeal();
    if (!v.sources.length || strength < 0.01) return;
    const t = ac.currentTime;
    if (v.at < t + 0.005) { v.at = t + 0.01; v.fadeIn = 0.03; }
    while (v.at < t + GRAIN_AHEAD) {
      const src = v.sources[Math.floor(Math.random() * v.sources.length)], gr = src.plan.next();
      const s = ac.createBufferSource(), env = ac.createGain(), end = v.at + gr.length, top = gr.gain * src.gain;
      s.buffer = src.buffer;
      s.playbackRate.value = clamp((0.88 + 0.2 * strength) * pitch, 0.7, 1.25) * src.ratio * gr.jitter;
      env.gain.setValueAtTime(0, v.at);
      env.gain.linearRampToValueAtTime(top, v.at + v.fadeIn);
      env.gain.setValueAtTime(top, end - gr.fadeOut);
      env.gain.linearRampToValueAtTime(0, end);
      s.connect(env); env.connect(v.tires);
      s.start(v.at, gr.offset);
      s.stop(end + 0.01);
      s.onended = () => env.disconnect();
      v.fadeIn = gr.fadeOut;
      v.at = end - gr.fadeOut;
    }
  }

  return {
    /** Cars with a running voice. */
    get count() { return voices.size; },

    /**
     * Once per frame.
     * @param {Array<{ id, car, spec, parts? }>} cars
     * @param {{ x, y, z, rx, rz, vx, vz }} ear listener position, its right side and its velocity
     */
    update(cars, ear, dt) {
      near.length = 0;
      for (const o of cars) {
        const p = o.car.pos, d = Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z);
        // A voice that runs keeps a little advantage, so two cars at the same distance do not swap all the time.
        if (d < HEAR_RANGE + (voices.has(o.id) ? 10 : 0)) near.push({ o, d, rank: voices.has(o.id) ? d - 6 : d });
      }
      near.sort((a, b) => a.rank - b.rank);
      near.length = Math.min(near.length, OTHER_VOICES);
      for (const [id, v] of voices) {
        const n = near.find((e) => e.o.id === id);
        if (!n || n.o.spec !== v.spec || n.o.parts !== v.parts) stop(id, v);
      }
      for (const { o, d } of near) {
        const v = voices.get(o.id) ?? start(o), { car } = o;
        const dx = car.pos.x - ear.x, dz = car.pos.z - ear.z, l = Math.max(d, 1);
        const shift = doppler(((ear.vx - car.vel.x) * dx + (ear.vz - car.vel.z) * dz) / l);
        heard.rpm = car.rpm * shift; heard.throttle = car.throttle; heard.gear = car.gear; heard.boosting = car.boosting;
        v.engine.update(heard, dt);
        for (const e of v.backfire.update(car, dt)) if (e.intensity * otherLevel(d) > POP_MIN) v.engine.pop(e.intensity, 0, e.first);
        set(v.level.gain, LEVEL * otherLevel(d), 0.06);
        set(v.air.frequency, 1100 + 11000 * Math.exp(-d / 28), 0.08);
        if (v.pan.pan) set(v.pan.pan, otherPan(dx, dz, ear.rx, ear.rz), 0.06);
        const squealing = otherSqueal(car);
        set(v.tires.gain, squealing * 0.8, 0.06);
        grains(v, squealing, shift);
      }
    },

    stop() { for (const [id, v] of voices) stop(id, v); },
  };
}
