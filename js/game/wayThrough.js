// Is there a way through the traffic? High traffic (js/game/traffic.js) may take all lanes, but a car must be able to weave through. Looks at a stretch of
// road as it is at one moment, metre by metre and lane by lane. Pure JS.
/** m of a car to each side of its middle: nobody has more than that to spare who drifts through a gap; half its width with room beside it. */
const HALF = 2.2, SIDE = 1.05;

/** @param {number} most lanes at most @param {number} length m of road */
export function createWayThrough(most, length) {
  const size = length + 20, busy = new Uint8Array(most * size), seen = new Uint8Array(most * size), stack = new Int32Array(most * size);
  return {
    clear() { busy.fill(0); },
    /** A vehicle with its middle d m from the start of the stretch. laneAt(lane, lanes): lateral of a lane. */
    block(d, lat, spec, lanes, laneAt) {
      const a = Math.max(0, Math.floor(d - spec.length / 2 - HALF)), b = Math.min(size - 1, Math.ceil(d + spec.length / 2 + HALF)); if (b < a) return;
      for (let k = 0; k < lanes; k++) if (Math.abs(lat - laneAt(k, lanes)) < spec.width / 2 + SIDE) busy.fill(1, k * size + a, k * size + b + 1);
    },
    /** How far a car gets that needs `change` m for a change of lane. @returns {number} m from the start; length: all the way */
    reach(lanes, change) {
      seen.fill(0); let n = 0, far = 0;
      const go = (k, d) => { const i = k * size + d; if (!busy[i] && !seen[i]) { seen[i] = 1; stack[n++] = i; } };
      for (let k = 0; k < lanes; k++) go(k, 0);
      while (n) {
        const i = stack[--n], k = Math.floor(i / size), d = i % size;
        if (d >= length) return length;
        if (d > far) far = d;
        go(k, d + 1); if (d > 0) go(k, d - 1);
        for (let j = k - 1; j <= k + 1; j += 2) {
          if (j < 0 || j >= lanes || seen[j * size + d + change]) continue;
          let free = true; for (let e = d; e <= d + change && free; e++) free = !busy[k * size + e] && !busy[j * size + e];
          if (free) go(j, d + change);
        }
      }
      return far;
    },
  };
}
