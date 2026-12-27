// The other carriageway: vehicles that come toward the player behind the barrier, for the eye only. Pure JS, no three.js.
import { KINDS } from '../../game/traffic.js';
import { LANE } from '../../track/trackDefs.js';

/** From the centre line of the driven carriageway to that of the other one, m (to the right). */
export const OTHER_SIDE = 19.8;
const RANGE = 620, SPACE = 46;   // m around the player; mean gap per lane
const SPEEDS = [29, 27, 24, 21.5]; // m/s, from the middle of the expressway outward
const NAMES = Object.keys(KINDS);
const wrap = (x, n) => ((x % n) + n) % n;

/** @param {object} track contract Track; `random` new for every world */
export function createOncoming(track, random = Math.random) {
  const L = track.length, lanes = track.def.lanes, all = [], list = [], at = {};
  function fill() {
    for (let lane = 0; lane < lanes; lane++) for (let s = random() * SPACE; s < L - 20; s += 18 + random() * (SPACE - 18) * 2) {
      let r = random(), kind = 'saloon';
      for (const k of NAMES) if (lane >= lanes - 2 || !KINDS[k].slow) { r -= KINDS[k].share; if (r <= 0) { kind = k; break; } }
      all.push({ kind, paint: random(), lane, s, from: s, x: 0, y: 0, z: 0, yaw: 0, vel: { x: 0, z: 0 } });
    }
  }
  fill();
  return {
    /** Other cars, drawn from this: in an online room the same for everyone. */
    draw(rnd) { random = rnd; all.length = 0; fill(); },
    /** The ones near the player (reused). */
    list,
    /** Once per frame: dt s later, seen from the place `s0` along the road. age: s since they were drawn, by the clock of a room, instead of dt. */
    update(dt, s0, age = null) {
      list.length = 0;
      for (let i = 0; i < all.length; i++) {
        const o = all[i];
        if (age !== null) o.s = wrap(o.from - SPEEDS[o.lane] * age, L); else { o.s -= SPEEDS[o.lane] * dt; if (o.s < 0) o.s += L; }
        const d = o.s - s0 - L * Math.round((o.s - s0) / L);
        if (d > RANGE || d < -200) continue;
        const p = track.pointAt(o.s, at), side = -OTHER_SIDE + ((lanes - 1) / 2 - o.lane) * LANE;
        o.x = p.x + p.nx * side; o.z = p.z + p.nz * side; o.y = p.y;
        o.yaw = Math.atan2(-p.tx, -p.tz);
        list.push(o);
      }
    },
  };
}
