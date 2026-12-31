// All driving effects that read the CarState: tire smoke, spray, dust, skid marks, sparks.
// Other cars of an online room smoke into the same pool; skid marks are for the own car only.
// Exhaust flames sit on the car model (js/car/carView.js), because only it knows the pipe positions.
import { createSmoke, SMOKE, SPRAY, DUST, MAX_LAMPS } from './smoke.js';
import { createSkidmarks, inkOf, kindOf } from './skidmarks.js';
import { createSparks } from './sparks.js';
import { clamp01, smooth, seeded, noise2 } from '../world/noise.js';

const G = 9.81;
/** m from the camera: other cars smoke fully up to OTHERS_NEAR and not at all from OTHERS_FAR on. */
const OTHERS_NEAR = 35, OTHERS_FAR = 110;
/** Puffs of another car against the own one: fewer, a little bigger. */
const OTHERS_RATE = 0.6, OTHERS_SIZE = 1.15;
/** Their tire smoke is a touch thinner than the own one. */
const OTHERS_ALPHA = 0.85;
/** Tire smoke on a damp road against a dry one: water cools the rubber, so fewer and thinner puffs. */
const DAMP_RATE = 0.6, DAMP_ALPHA = 0.45;
/** Lamps in the smoke: both head lamps of a car as one beam (candela, half angle, m), the tail lamps, m to a lamp that still counts. */
const HEAD = { power: 110, cone: 0.42, range: 60, r: 1, g: 0.93, b: 0.8 }, TAIL = { power: 0.45, brake: 8, range: 7, r: 1, g: 0.06, b: 0.03 };
const STREET = { r: 1, g: 0.76, b: 0.48, range: 34 }, LAMP_NEAR = 70;

/**
 * The lamps that light the smoke: head and tail lamps of the own car, head lamps of the two nearest others, then the
 * nearest lit street lamps, at most MAX_LAMPS. Fills and returns `out`, whose objects are reused from frame to frame;
 * power 0: not in use.
 * @param {object[]} out
 * @param {object} car CarState
 * @param {object[] | null} others { car, carId } each
 * @param {{ headlights: boolean, lampOf: Record<string, number[]>, beam?: object, streetLights?: object[] }} lights
 *   lampOf: head lamp centre per car [x, height, z] (js/car/carView.js LAMPS); beam: the own beam { position, direction, color, power }
 */
export function smokeLamps(out, car, others, { headlights, lampOf, beam = null, streetLights = [] }) {
  let n = 0;
  const next = (x, y, z, { r, g, b, range }, power) => {
    const l = out[n] ??= {};
    l.x = x; l.y = y; l.z = z; l.r = r; l.g = g; l.b = b; l.power = power; l.range = range;
    l.dx = l.dy = l.dz = l.cone = 0;
    n++;
    return l;
  };
  const ends = (c, id, front) => {
    const [, ly, lz] = lampOf[id] ?? lampOf.kaido86, p = c.pos, f = c.forward, h = ly - (c.spec.restHeight ?? 0.5), k = front ? lz : -lz * 0.97;
    return next(p.x + f.x * k + c.up.x * h, p.y + f.y * k + c.up.y * h, p.z + f.z * k + c.up.z * h, front ? HEAD : TAIL, 0);
  };
  const shine = (c, id) => {
    const l = ends(c, id, true);
    l.power = HEAD.power; l.cone = HEAD.cone;
    l.dx = c.forward.x; l.dy = c.forward.y; l.dz = c.forward.z;
    return l;
  };
  if (headlights) {
    const l = shine(car, car.spec.id);
    if (beam?.power > 0) {
      const { position: at, direction: d, color } = beam;
      l.x = at.x; l.y = at.y; l.z = at.z; l.dx = d.x; l.dy = d.y; l.dz = d.z; l.r = color.r; l.g = color.g; l.b = color.b;
    }
  }
  const brake = clamp01(car.brake ?? 0);
  if (headlights || brake > 0) ends(car, car.spec.id, false).power = (headlights ? TAIL.power : 0) + TAIL.brake * brake;
  if (headlights && others) {
    let first = null;
    for (let k = 0; k < 2; k++) {
      let best = null, least = LAMP_NEAR;
      for (const o of others) {
        const d = o === first || !o.car ? Infinity : Math.hypot(o.car.pos.x - car.pos.x, o.car.pos.z - car.pos.z);
        if (d < least) { least = d; best = o; }
      }
      if (!best) break;
      shine(best.car, best.carId);
      first = best;
    }
  }
  const from = n;
  for (const s of streetLights) {
    const p = s.position, d = Math.hypot(p.x - car.pos.x, p.z - car.pos.z);
    if (!(s.intensity > 0) || d > LAMP_NEAR) continue;
    // Keep the nearest ones: a full list gives up its farthest street lamp.
    let at = n;
    if (n >= MAX_LAMPS) {
      at = -1;
      let most = d;
      for (let i = from; i < n; i++) { const far = Math.hypot(out[i].x - car.pos.x, out[i].z - car.pos.z); if (far > most) { most = far; at = i; } }
      if (at < 0) continue;
    }
    const keep = n;
    n = at;
    next(p.x, p.y, p.z, STREET, s.intensity);
    n = Math.max(keep, n);
  }
  for (; n < out.length; n++) out[n].power = 0;
  return out;
}

/**
 * Effects for the own car, and smoke for others. Create the world first, so smoke picks up its light.
 * @param {THREE.Scene} scene
 */
export function createFx(scene) {
  const smoke = createSmoke(scene), skid = createSkidmarks(scene), sparks = createSparks(scene);
  const rnd = seeded(5);
  const makeTrail = () => Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, spin: 0, seen: false, debt: 0, heat: 0 }));
  const wheels = makeTrail();
  /** Other car -> its wheel trail; `seen` marks the cars of the running update. */
  const others = new Map();
  let updates = 0;
  let vx = 0, vz = 0, groundY = -Infinity, time = 0;
  const lamps = [];

  /** Emit `n` puffs spread evenly between the last and the current wheel position. */
  function puffs(type, n, w, car, wheel, size, alpha, r, g, b, kick, lift) {
    const floor = wheel.pos.y - wheel.r, f = car.forward;
    const drag = type === SMOKE ? 0.16 : type === SPRAY ? 0.62 : 0.45;    // share of the car speed kept in its wake
    for (let k = 0; k < n; k++) {
      const t = (k + rnd()) / n;
      const x = w.x + (wheel.pos.x - w.x) * t, z = w.z + (wheel.pos.z - w.z) * t, y = w.y + (wheel.pos.y - w.y) * t - wheel.r;
      const a = rnd() * 6.283, s = 0.3 + rnd() * 0.9, back = kick * (0.5 + rnd()), shade = type === SMOKE ? 0.94 + 0.06 * rnd() : 0.84 + 0.16 * rnd();
      // The tire throws smoke off its trailing side; the rest is carried a little by the car.
      smoke.emit(type, x - f.x * 0.12, y + 0.12 + rnd() * 0.12, z - f.z * 0.12,
        car.vel.x * drag - f.x * back + Math.cos(a) * s, (0.35 + rnd() * 0.9) * lift, car.vel.z * drag - f.z * back + Math.sin(a) * s,
        size * (0.75 + 0.5 * rnd()), alpha * (0.6 + 0.7 * rnd()), r * shade, g * shade, b * shade, floor);
    }
  }

  /** Smoke, spray and dust of one car, and its skid marks if it is the own one. `share` 0..1 scales the puff count. */
  function drive(car, wheels, dt, own, share) {
    const quarter = car.spec.mass * G / 4;
    // Fewer new puffs when the pool runs full; the others give way first.
    const room = own ? 1 - smooth(0.72, 1, smoke.fill) : share * (1 - smooth(0.4, 0.7, smoke.fill));
    const vx = car.vel.x, vz = car.vel.z;
    const flat = Math.max(0.5, Math.hypot(vx, vz));
    for (let i = 0; i < 4; i++) {
      const c = car.wheels[i], w = wheels[i];
      const gap = 1.2 + car.speed * dt * 2.5;
      if (!w.seen || Math.hypot(c.pos.x - w.x, c.pos.y - w.y, c.pos.z - w.z) > gap) {
        w.x = c.pos.x; w.y = c.pos.y; w.z = c.pos.z;
        w.spin = c.spin; w.debt = 0; w.heat = 0; w.seen = true;
      }
      const onTar = c.surface === 'asphalt' || c.surface === 'curb' || c.surface === 'damp', wet = c.surface === 'wet' || c.surface === 'puddle';
      const load = c.grounded ? Math.min(1.6, c.load / quarter) : 0;
      const slip = clamp01((c.slip - 0.12) / 0.88);
      // The spin of another car is an estimate (js/net/bodies.js): its driven wheels spin up with slip and throttle.
      const tread = own ? Math.abs((c.spin - w.spin) / dt) * c.r : i > 1 ? c.slip * car.throttle * 24 : 0;
      const speed = Math.max(car.speed, tread * 0.5);
      w.spin = c.spin;
      if (own && i === 0) groundY = c.pos.y - c.r;

      // Uneven output makes the trail billow instead of forming a smooth wall: quick puffs on slow swells.
      const gust = noise2(time * 5.5, i * 9.1, 0, 3), swell = noise2(time * 1.7, i * 4.3, 0, 8);
      let rate = 0, type = SMOKE, size = 1, alpha = 0, r = 1, g = 1, b = 1, kick = 0;
      // Rubber needs a moment to heat up and smokes on briefly, so smoke swells instead of switching.
      const want = onTar && load > 0 ? slip * Math.min(1.15, 0.35 + 0.65 * load) * smooth(1.2, 7, speed) : 0;
      w.heat += (want - w.heat) * (1 - Math.exp(-dt * (want > w.heat ? 5.5 : 4)));
      if (load > 0) {
        if (onTar) {
          const h = w.heat;
          // At walking pace the puffs pile up in one place, so far fewer are needed for the same density.
          rate = h > 0.03 ? 125 * Math.pow(h, 1.1) * (0.4 + 0.6 * smooth(2, 13, car.speed)) : 0;
          size = 0.7 + 0.4 * h;
          alpha = (0.18 + 0.64 * h) * (0.55 + 0.7 * swell);
          if (c.surface === 'damp') { rate *= DAMP_RATE; alpha *= DAMP_ALPHA; }
          r = 0.98; g = 0.98; b = 0.99;
          kick = c.locked ? 0 : 1.6 * h;
        } else if (wet) {
          type = SPRAY;
          const roll = smooth(4, 24, car.speed);
          rate = 150 * roll + 80 * slip * smooth(1, 8, speed);
          size = 0.9 + 0.8 * roll;
          alpha = 0.05 + 0.05 * roll + 0.03 * slip;
          r = 0.80; g = 0.86; b = 0.92;
          kick = 1.5 + 2.5 * slip;
        } else {
          type = DUST;
          const stone = c.surface === 'gravel', roll = smooth(2, 18, car.speed);
          rate = (stone ? 105 : 46) * Math.max(roll * 0.75, slip * smooth(0.6, 5, speed));
          size = 0.8 + 0.45 * roll;
          alpha = stone ? 0.32 : 0.2;
          if (stone) { r = 0.92; g = 0.77; b = 0.57; } else { r = 0.56; g = 0.50; b = 0.35; }
          kick = 1 + 3 * slip;
        }
      }
      if (!own) { size *= OTHERS_SIZE; if (type === SMOKE) alpha *= OTHERS_ALPHA; }
      w.debt = Math.min(24, w.debt + rate * (0.4 + 0.9 * gust + 0.4 * swell) * room * dt);
      const n = w.debt | 0;
      if (n > 0) { w.debt -= n; puffs(type, n, w, car, c, size, alpha, r, g, b, kick, 0.5 + 1.5 * gust); }

      if (!own) { w.x = c.pos.x; w.y = c.pos.y; w.z = c.pos.z; continue; }
      // Tire marks. A tire sliding sideways draws a wider band than a rolling one.
      const a = car.yaw - c.steer;
      const side = Math.min(1, Math.abs(vx * Math.cos(a) - vz * Math.sin(a)) / flat);
      if (!c.grounded) skid.lift(i);
      else skid.mark(i, c.pos.x - car.up.x * c.r, c.pos.y - car.up.y * c.r, c.pos.z - car.up.z * c.r,
        car.up.x, car.up.y, car.up.z, 0.2 + 0.09 * side, inkOf(c.surface, c.slip, load, car.speed), kindOf(c.surface), gap);
      w.x = c.pos.x; w.y = c.pos.y; w.z = c.pos.z;
    }
  }

  return {
    /**
     * Read the car and advance every effect. `camera` is used for depth sorting.
     * @param {object[]} [list] other cars (online room): { car, carId } each
     * @param {object} [lights] lamps of the picture, see smokeLamps; without it no lamp lights the smoke
     */
    update(car, dt, camera, list = null, lights = null) {
      if (!(dt > 0)) return;
      time += dt;
      vx = car.vel.x; vz = car.vel.z;
      drive(car, wheels, dt, true, 1);
      if (list?.length || others.size) {
        updates++;
        const e = camera.matrixWorld.elements;
        for (const { car: o } of list ?? []) {
          const share = OTHERS_RATE * (1 - smooth(OTHERS_NEAR, OTHERS_FAR, Math.hypot(o.pos.x - e[12], o.pos.y - e[13], o.pos.z - e[14])));
          if (share <= 0) continue;
          let t = others.get(o);
          if (!t) { t = { wheels: makeTrail(), seen: 0 }; others.set(o, t); }
          t.seen = updates;
          drive(o, t.wheels, dt, false, share);
        }
        for (const [o, t] of others) if (t.seen !== updates) others.delete(o); // gone or far: starts fresh
      }
      if (lights) smoke.setLamps(smokeLamps(lamps, car, list, lights));
      smoke.update(dt, camera, car.pos, car.vel);
      skid.update(dt);
      sparks.update(dt);
    },

    /** Wall contact. (nx, nz) is the wall normal, impact the speed in m/s into the wall. */
    sparks(pos, nx, nz, impact) {
      // Along the wall in the direction the car was sliding.
      const vn = vx * nx + vz * nz;
      let tx = vx - vn * nx, tz = vz - vn * nz;
      const slide = Math.hypot(tx, tz);
      if (slide > 0.1) { tx /= slide; tz /= slide; } else { tx = -nz; tz = nx; }
      const hard = Math.abs(impact);
      if (hard < 0.15 && slide < 3) return;
      const amount = Math.min(46, Math.round(1 + hard * 3.2 + slide * 0.12));
      const floor = Math.max(groundY, pos.y - 1.2);
      sparks.burst(pos, nx, nz, tx, tz, slide * 0.75 + 1, amount, Math.min(floor, pos.y));
      if (hard > 2) {
        for (let k = 0; k < Math.min(8, hard); k++) {
          smoke.emit(DUST, pos.x, pos.y, pos.z, nx * 2 + tx * rnd() * 2, 0.6 + rnd(), nz * 2 + tz * rnd() * 2,
            0.55, 0.16, 0.7, 0.69, 0.67, Math.min(floor, pos.y));
        }
      }
    },

    /** Remove every particle, strip and spark at once. The next strip starts fresh. */
    clear() {
      smoke.clear();
      skid.clear();
      sparks.clear();
      others.clear();
      for (const w of wheels) { w.seen = false; w.debt = 0; w.heat = 0; }
    },

    /** Live counts for debugging. */
    stats() { return { particles: smoke.count, sparks: sparks.count }; },

    dispose() { smoke.dispose(); skid.dispose(); sparks.dispose(); },
  };
}
