// The lamps of the traffic as light: which ones look at the camera, and how bright. Drawn by js/fx/lampGlow.js.
import { createLampGlow } from '../../fx/lampGlow.js';
import { LAMPS_AT } from './carShapes.js';

const POINTS = 900, POOLS = 96, POOL_FAR = 260;
const HEAD = [1, 0.93, 0.8], TAIL = [1, 0.035, 0.02], AMBER = [1, 0.42, 0.04];

/** @param {THREE.Group} group */
export function createTrafficLights(group) {
  const glow = createLampGlow(group, { most: POINTS, sheets: POOLS });

  return {
    begin: glow.begin,
    /** One vehicle: e is its matrix (columns right, up, forward, place). */
    put(o, e, eye, d2, on, blink) {
      const [y, half, front, back, yr] = LAMPS_AT[o.kind], dx = eye.x - e[12], dz = eye.z - e[14], d = Math.sqrt(d2) || 1, face = (dx * e[8] + dz * e[10]) / d, sees = Math.min(1, Math.max(0, (Math.abs(face) - 0.12) / 0.4));
      if (sees > 0 && glow.room(2)) {
        const ahead = face > 0, len = ahead ? front : -back, h = ahead ? y : yr, c = blink > 0 ? AMBER : ahead ? HEAD : TAIL, s = sees * (blink > 0 ? 1.1 : ahead ? on * 1.15 * sees : on * 0.5 + (o.braking ? 0.9 : 0));
        if (s > 0.01) for (let k = -1, f = -half; k <= 1; k += 2, f = half) glow.spark(e[12] + e[0] * f + e[4] * h + e[8] * len, e[13] + e[1] * f + e[5] * h + e[9] * len, e[14] + e[2] * f + e[6] * h + e[10] * len, ahead ? 0.85 : 0.5, c[0] * s, c[1] * s, c[2] * s);
      }
      if (on > 0 && d < POOL_FAR) glow.pool(e, front, Math.min(1, (POOL_FAR - d) / 80), on, on + (o.braking ? 2 : 0));
    },
    /** Any other lamp: size in m, colour as light. */
    spark: glow.spark,
    end: glow.end,
    dispose: glow.dispose,
  };
}
