// The lamps of the players' cars as light, for a room and for the own car: a glow on every lamp that looks at the camera (head, tail,
// turn signals, headlight flash), one on burning exhausts, and the light on the road under and before the car. No light sources: two draw
// calls for all cars together (js/fx/lampGlow.js) and one for the lights under them (underglow.js), so a car that joins changes no shader.
import { createLampGlow } from '../fx/lampGlow.js';
import { LAMPS } from './carView.js';
import { lampColor } from './beam.js';
import { createUnderglow } from './underglow.js';

const HEAD = Object.fromEntries(Object.keys(LAMPS).map((id) => [id, lampColor(id).toArray()]));
const TAIL = [1, 0.035, 0.02], AMBER = [1, 0.36, 0.03], POP = [1, 0.42, 0.1], NITRO = [0.3, 0.45, 1], FLAME = [0, 0, 0];
/** Strength and size (m) of the glows. */
const GLOW = { head: [0.9, 0.75], flash: [2.6, 1.3], tail: [0.8, 0.5], brake: [2.4, 0.7], turn: [3.4, 0.7], flame: [2.4, 1.1] };
/** Turn signals and brake lamps are so many times stronger with the headlights on: they have to be seen in the light of the car behind. */
const IN_BEAM = { turn: 1.3, brake: 2.4 };
/** m from the camera up to which there is light on the road, and over how many of them it goes. */
const POOL_FAR = 220, POOL_FADE = 70;
/** m before the lamps where the road is looked up, and how far (m) it may lie off the plane of the car: a bend at a slope has no road there. */
const POOL_LOOK = 9, POOL_OFF = 0.9;

/** No road in reach: js/car/underglow.js takes the plane the wheels stand on. */
const LEVEL = () => Infinity;

/** @param {THREE.Scene} scene */
export function createCarGlow(scene) {
  const glow = createLampGlow(scene, { most: 96, sheets: 8, size: 150 });
  glow.points.name = 'car glow'; glow.pools.name = 'car light';
  const under = createUnderglow(scene), e = new Array(16).fill(0), eye = { x: 0, y: 0, z: 0 };
  e[15] = 1;
  let on = 0, ground = null, car = null, at = null;

  /** One lamp at (x, y, z) of the model space. */
  function lamp(x, y, z, size, c, s) {
    const p = car.pos, l = car.left, u = car.up, f = car.forward, X = x * at.scale.x, Y = y * at.scale.y - at.low, Z = z * at.scale.z + at.back;
    glow.spark(p.x + l.x * X + u.x * Y + f.x * Z, p.y + l.y * X + u.y * Y + f.y * Z, p.z + l.z * X + u.z * Y + f.z * Z, size, c[0] * s, c[1] * s, c[2] * s);
  }

  function pool(d, front, beam, red) {
    const p = car.pos, l = car.left, u = car.up, f = car.forward, far = front + POOL_LOOK, y = p.y - u.y * at.rest;
    let fade = Math.min(1, (POOL_FAR - d) / POOL_FADE);
    if (ground) fade *= 1 - Math.min(1, Math.abs(ground(p.x + f.x * far, p.z + f.z * far) - (y + f.y * far)) / POOL_OFF);
    if (!(fade > 0.02)) return;
    e[0] = l.x; e[1] = l.y; e[2] = l.z; e[4] = u.x; e[5] = u.y; e[6] = u.z; e[8] = f.x; e[9] = f.y; e[10] = f.z;
    e[12] = p.x - u.x * at.rest; e[13] = y; e[14] = p.z - u.z * at.rest;
    glow.pool(e, front, fade, beam, red);
  }

  glow.begin(); glow.end(); under.end();
  return {
    /**
     * Start of a frame.
     * @param {THREE.Camera} camera @param {boolean} lights the headlights burn
     * @param {((x: number, z: number) => number)|null} [heightAt] the road, for the light on it
     * @param {boolean} [table] the own car stands on something level above the road (js/menu/stage.js): the light under it lies there
     */
    begin(camera, lights, heightAt = null, table = false) {
      const m = camera.matrixWorld.elements;
      eye.x = m[12]; eye.y = m[13]; eye.z = m[14];
      on = lights ? 1 : 0; ground = heightAt;
      glow.begin(); under.begin(eye, table ? LEVEL : heightAt);
    },

    /**
     * A car.
     * @param {object} state CarState as drawn @param {object} place glowPlace() of js/car/carView.js
     * @param {{ left, right, flash }|null} signals js/car/signals.js
     * @param {{ brake?: number, flames?: object }|null} [other] of another player: all its lamps shine. Without it only the turn signals do: the own
     *   car has a real light, and the camera is close behind it.
     */
    put(state, place, signals, other = null) {
      car = state; at = place;
      const dx = eye.x - car.pos.x, dy = eye.y - car.pos.y, dz = eye.z - car.pos.z, d = Math.hypot(dx, dy, dz) || 1, f = car.forward;
      const face = (dx * f.x + dy * f.y + dz * f.z) / d, ahead = face > 0, side = Math.abs(face), sees = Math.min(1, Math.max(0, (side - 0.12) / 0.4));
      if (signals) {
        const t = ahead ? at.front : at.rear, s = GLOW.turn[0] * (on ? IN_BEAM.turn : 1) * Math.min(1, (side + 0.15) / 0.4); // they reach round the corner
        if (signals.left > 0.02) lamp(t[0], t[1], t[2], GLOW.turn[1], AMBER, s * signals.left);
        if (signals.right > 0.02) lamp(-t[0], t[1], t[2], GLOW.turn[1], AMBER, s * signals.right);
      }
      if (!other) return;
      under.put(state, place);
      const flash = signals && signals.flash > 0.02 ? signals.flash : 0, brake = other.brake ?? 0, [lx, ly, lz] = LAMPS[at.id] ?? LAMPS.kaido86;
      const s = sees * (ahead ? on * GLOW.head[0] * sees + GLOW.flash[0] * flash : on * GLOW.tail[0] + GLOW.brake[0] * (on ? IN_BEAM.brake : 1) * brake);
      if (s > 0.01) {
        const size = ahead ? GLOW.head[1] + (GLOW.flash[1] - GLOW.head[1]) * flash : GLOW.tail[1] + (GLOW.brake[1] - GLOW.tail[1]) * brake;
        const t = at.tail;
        for (let k = -1; k <= 1; k += 2) if (ahead) lamp(lx * k, ly, lz + 0.02, size, HEAD[at.id] ?? HEAD.kaido86, s); else lamp(t[0] * k, t[1], t[2], size, TAIL, s);
      }
      const shine = other.flames?.shine ?? 0;
      if (shine > 0.02) {
        const b = other.flames.blueness, k = GLOW.flame[0] * shine, c = FLAME;
        for (let i = 0; i < 3; i++) c[i] = POP[i] + (NITRO[i] - POP[i]) * b;
        for (const t of at.tips) lamp(t[0], t[1], t[2] - 0.3, GLOW.flame[1], c, k);
      }
      if ((on || flash) && d < POOL_FAR) pool(d, lz, 0.7 * on + 0.9 * flash, on + 2 * brake);
    },

    /** The light under the own car (js/car/underglow.js): also in the views in which put() is left out. Of the others put() does it. */
    putUnder(state, place) { under.put(state, place); },
    under,

    /** Cars seen from close by on a flat place (main menu). */
    set flat(on) { glow.flat = on; },

    /** End of a frame: hand it to the graphics card. */
    end() { glow.end(); under.end(); },
    /** Points and pools of the last frame (checks). */
    get count() { return { points: glow.points.geometry.drawRange.count, pools: glow.pools.count }; },
    dispose() { under.dispose(); glow.points.removeFromParent(); glow.pools.removeFromParent(); glow.dispose(); },
  };
}
