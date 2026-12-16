// All driving effects that read the CarState: tire smoke, spray, dust, skid marks, sparks.
// Exhaust flames sit on the car model (js/car/carView.js), because only it knows the pipe positions.
import { createSmoke, SMOKE, SPRAY, DUST } from './smoke.js';
import { createSkidmarks } from './skidmarks.js';
import { createSparks } from './sparks.js';
import { clamp01, smooth, seeded, noise2 } from '../world/noise.js';

const G = 9.81;

/**
 * Effects for one car. Create the world first, so smoke picks up its light.
 * @param {THREE.Scene} scene
 */
export function createFx(scene) {
  const smoke = createSmoke(scene), skid = createSkidmarks(scene), sparks = createSparks(scene);
  const rnd = seeded(5);
  const wheels = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, spin: 0, seen: false, debt: 0, heat: 0 }));
  let vx = 0, vz = 0, groundY = -Infinity, time = 0;

  /** Emit `n` puffs spread evenly between the last and the current wheel position. */
  function puffs(type, n, w, car, wheel, size, alpha, r, g, b, kick, lift) {
    const floor = wheel.pos.y - wheel.r, f = car.forward;
    const drag = type === SMOKE ? 0.16 : type === SPRAY ? 0.62 : 0.45;    // share of the car speed kept in its wake
    for (let k = 0; k < n; k++) {
      const t = (k + rnd()) / n;
      const x = w.x + (wheel.pos.x - w.x) * t, z = w.z + (wheel.pos.z - w.z) * t, y = w.y + (wheel.pos.y - w.y) * t - wheel.r;
      const a = rnd() * 6.283, s = 0.3 + rnd() * 0.9, back = kick * (0.5 + rnd()), shade = 0.84 + 0.16 * rnd();
      // The tire throws smoke off its trailing side; the rest is carried a little by the car.
      smoke.emit(type, x - f.x * 0.12, y + 0.12 + rnd() * 0.12, z - f.z * 0.12,
        car.vel.x * drag - f.x * back + Math.cos(a) * s, (0.35 + rnd() * 0.9) * lift, car.vel.z * drag - f.z * back + Math.sin(a) * s,
        size * (0.75 + 0.5 * rnd()), alpha, r * shade, g * shade, b * shade, floor);
    }
  }

  return {
    /** Read the car and advance every effect. `camera` is used for depth sorting. */
    update(car, dt, camera) {
      if (!(dt > 0)) return;
      const quarter = car.spec.mass * G / 4;
      const room = 1 - smooth(0.72, 1, smoke.fill);    // fewer new puffs when the pool runs full
      vx = car.vel.x; vz = car.vel.z;
      time += dt;
      const flat = Math.max(0.5, Math.hypot(vx, vz));
      for (let i = 0; i < 4; i++) {
        const c = car.wheels[i], w = wheels[i];
        const gap = 1.2 + car.speed * dt * 2.5;
        if (!w.seen || Math.hypot(c.pos.x - w.x, c.pos.y - w.y, c.pos.z - w.z) > gap) {
          w.x = c.pos.x; w.y = c.pos.y; w.z = c.pos.z;
          w.spin = c.spin; w.debt = 0; w.heat = 0; w.seen = true;
        }
        const onTar = c.surface === 'asphalt' || c.surface === 'curb', wet = c.surface === 'wet';
        const load = c.grounded ? Math.min(1.6, c.load / quarter) : 0;
        const slip = clamp01((c.slip - 0.12) / 0.88);
        const tread = Math.abs((c.spin - w.spin) / dt) * c.r;
        const speed = Math.max(car.speed, tread * 0.5);
        w.spin = c.spin;
        if (i === 0) groundY = c.pos.y - c.r;

        let rate = 0, type = SMOKE, size = 1, alpha = 0, r = 1, g = 1, b = 1, kick = 0;
        // Rubber needs a moment to heat up and smokes on briefly, so smoke swells instead of switching.
        const want = onTar && load > 0 ? slip * Math.min(1.15, 0.35 + 0.65 * load) * smooth(1.2, 7, speed) : 0;
        w.heat += (want - w.heat) * (1 - Math.exp(-dt * (want > w.heat ? 5.5 : 4)));
        if (load > 0) {
          if (onTar) {
            const h = w.heat;
            // At walking pace the puffs pile up in one place, so far fewer are needed for the same density.
            rate = h > 0.03 ? 235 * Math.pow(h, 1.1) * (0.13 + 0.87 * smooth(2, 13, car.speed)) : 0;
            size = 0.72 + 0.5 * h;
            alpha = 0.14 + 0.46 * h;
            r = 0.97; g = 0.97; b = 0.985;
            kick = c.locked ? 0 : 1.6 * h;
          } else if (wet) {
            type = SPRAY;
            const roll = smooth(4, 24, car.speed);
            rate = 150 * roll + 130 * slip * smooth(1, 8, speed);
            size = 0.9 + 0.8 * roll;
            alpha = 0.16 + 0.16 * roll + 0.12 * slip;
            r = 0.80; g = 0.86; b = 0.92;
            kick = 1.5 + 2.5 * slip;
          } else {
            type = DUST;
            const stone = c.surface === 'gravel', roll = smooth(2, 18, car.speed);
            rate = (stone ? 105 : 46) * Math.max(roll * 0.75, slip * smooth(0.6, 5, speed));
            size = 0.8 + 0.45 * roll;
            alpha = stone ? 0.42 : 0.24;
            if (stone) { r = 0.92; g = 0.81; b = 0.65; } else { r = 0.56; g = 0.50; b = 0.35; }
            kick = 1 + 3 * slip;
          }
        }
        // Uneven output makes the trail billow instead of forming a smooth wall.
        const gust = noise2(time * 5.5, i * 9.1, 0, 3);
        w.debt = Math.min(24, w.debt + rate * (0.45 + 1.1 * gust) * room * dt);
        const n = w.debt | 0;
        if (n > 0) { w.debt -= n; puffs(type, n, w, car, c, size, alpha, r, g, b, kick, 0.5 + 1.5 * gust); }

        // Skid marks: rubber on tar, ruts on soft ground, nothing on water.
        let ink = 0;
        if (load > 0 && car.speed > 0.8) {
          if (onTar) ink = smooth(0.16, 0.75, c.slip) * Math.min(1, 0.35 + 0.6 * load) * 0.78;
          else if (!wet) ink = 0.35 + 0.3 * slip;
        }
        // A tire sliding sideways draws a wider band than a rolling one.
        const a = car.yaw - c.steer;
        const side = Math.min(1, Math.abs(vx * Math.cos(a) - vz * Math.sin(a)) / flat);
        skid.mark(i, c.pos.x - car.up.x * c.r, c.pos.y - car.up.y * c.r, c.pos.z - car.up.z * c.r,
          car.up.x, car.up.y, car.up.z, 0.2 + 0.09 * side, ink, onTar ? 0 : 1, gap);
        w.x = c.pos.x; w.y = c.pos.y; w.z = c.pos.z;
      }
      smoke.update(dt, camera, car.pos);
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
      for (const w of wheels) { w.seen = false; w.debt = 0; w.heat = 0; }
    },

    /** Live counts for debugging. */
    stats() { return { particles: smoke.count, sparks: sparks.count }; },

    dispose() { smoke.dispose(); skid.dispose(); sparks.dispose(); },
  };
}
