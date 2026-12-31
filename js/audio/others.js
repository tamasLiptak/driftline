// DRIFTLINE audio: the other cars of an online room. The nearest few get an engine voice (js/audio/engine.js) and tire
// squeal, placed around the listener: level and lowpass by distance, pan by direction, Doppler on the engine speed.
// Pops and nitro moments come with the car (js/net/bodies.js), so they agree with the flames in the picture.
// Path per car: engine + turbo + nitro + tires -> lowpass -> level -> pan -> view lowpass (cockpit) -> bus. js/audio/audio.js owns the bus.
// Spec: docs/superpowers/specs/2026-12-19-online-contact-design.md.
import { createEngineVoice } from './engine.js';

/** Cars heard at once. */
export const OTHER_VOICES = 3;
/** m: silent beyond; a voice starts inside HEAR_RANGE and ends beyond HEAR_RANGE + 10. */
export const HEAR_RANGE = 130;
const NEAR = 9;             // m with full level
const FALL = 0.95;          // level by distance: 1 would be sound in the open; streets and rocks throw some of it back
const LEVEL = 0.95;         // against the own engine at NEAR m
/** All of them together: three cars side by side must not drown the own one. */
const MOST = 1.1;
/** Turbo, and pops of a lift, a little above what the own car has them at: they are what tells the other car from the own one. */
const TURBO = 1.5, POPS = 1.3;
/** Nitro: the one-shots (the level of the effects bus of the own car), and the burn: hiss [Hz, Q, level], roar [Hz, level]. */
const NITRO = { shots: 1.5, hiss: [2300, 0.5, 0.42], roar: [260, 1.1] };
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
  return x ** -FALL * Math.min(1, (HEAR_RANGE - d) / 35);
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
 * @param {{ noise: AudioBuffer, out: AudioNode, samples: () => object, squeal: () => object[],
 *   nitro?: (moment: string, bus: AudioNode) => void }} o `squeal`: own squealSources(); `nitro` plays a moment of js/fx/nitro.js into a bus
 */
export function createOthers(ac, { noise, out, samples, squeal, nitro = null }) {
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
    const turbo = ac.createGain();
    turbo.gain.value = TURBO;
    turbo.connect(air);
    const engine = createEngineVoice(ac, air, noise, o.spec, samples(), { turbo });
    if (o.parts) engine.setParts?.(o.parts);
    engine.setPopLevel?.(POPS);
    const shots = ac.createGain(); // nitro one-shots
    shots.gain.value = NITRO.shots;
    shots.connect(air);
    const v = { spec: o.spec, parts: o.parts, pan, level, air, tires, turbo, shots, burn: null, engine, sources: null, at: 0, fadeIn: 0.03 };
    voices.set(o.id, v);
    return v;
  }

  /** The burning nitro: gas rushing out over a low roar. Made with the first burn of a voice. */
  function burning(v, amount) {
    if (!v.burn) {
      if (!(amount > 0.01)) return;
      const level = ac.createGain(), hiss = ac.createBiquadFilter(), roar = ac.createBiquadFilter(), src = ac.createBufferSource(), a = ac.createGain(), b = ac.createGain();
      level.gain.value = 0;
      hiss.type = 'bandpass'; [hiss.frequency.value, hiss.Q.value, a.gain.value] = NITRO.hiss;
      roar.type = 'lowpass'; [roar.frequency.value, b.gain.value] = NITRO.roar;
      src.buffer = noise; src.loop = true;
      src.connect(hiss); hiss.connect(a); a.connect(level);
      src.connect(roar); roar.connect(b); b.connect(level);
      level.connect(v.air);
      src.start(0, Math.random() * noise.duration);
      v.burn = { level, src };
    }
    set(v.burn.level.gain, amount, amount > 0.5 ? 0.06 : 0.09);
  }

  function stop(id, v) {
    voices.delete(id);
    set(v.level.gain, 0, 0.03);
    v.engine.stop();
    v.burn?.src.stop(ac.currentTime + 0.3);
    const free = () => { for (const n of [v.level, v.air, v.tires, v.turbo, v.shots, v.pan]) n.disconnect(); v.burn?.level.disconnect(); };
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
     * @param {Array<{ id, car, spec, parts?, engine?, pops?, moment? }>} cars entries of js/net/bodies.js; engine: what the engine is told, else the car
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
      let sum = 0;
      for (const { d } of near) sum += otherLevel(d) ** 2;
      const room = LEVEL * Math.min(1, MOST / LEVEL / Math.sqrt(sum || 1));
      for (const { o, d } of near) {
        const v = voices.get(o.id) ?? start(o), { car } = o;
        const dx = car.pos.x - ear.x, dz = car.pos.z - ear.z, l = Math.max(d, 1);
        const shift = doppler(((ear.vx - car.vel.x) * dx + (ear.vz - car.vel.z) * dz) / l);
        const e = o.engine ?? car, loud = otherLevel(d);
        heard.rpm = e.rpm * shift; heard.throttle = e.throttle; heard.gear = e.gear; heard.boosting = e.boosting;
        v.engine.update(heard, dt);
        if (o.pops) for (const p of o.pops) if (p.intensity * loud > POP_MIN) v.engine.pop(p.intensity, 0, p.first, p.cause === 'lift');
        burning(v, clamp01(e.boosting));
        if (o.moment && o.moment !== 'empty') nitro?.(o.moment, v.shots);
        set(v.level.gain, room * loud, 0.06);
        set(v.air.frequency, 1800 + 14000 * Math.exp(-d / 45), 0.08);
        if (v.pan.pan) set(v.pan.pan, otherPan(dx, dz, ear.rx, ear.rz), 0.06);
        const squealing = otherSqueal(car);
        set(v.tires.gain, squealing * 0.8, 0.06);
        grains(v, squealing, shift);
      }
    },

    stop() { for (const [id, v] of voices) stop(id, v); },
  };
}
