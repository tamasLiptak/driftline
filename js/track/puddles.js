// Fixed puddle spots of a track, used when the road is wet with puddles (heavy rain, storm). Found from the
// track data alone, so every run and every player in a room gets the same ones and they can be learnt:
// dips in the height profile first, then flat stretches, spread along the road, away from start, finish and pad.

export const PUDDLE_GAP = 40;     // m along the road between two puddles
export const PUDDLE_CLEAR = 25;   // m kept free around start, finish, pad and run-out
const R_MIN = 1.5, R_MAX = 4;     // m
const WINDOW = 20;                // m each side for the dip test

/** Small deterministic hash 0..1 of an integer. */
function hash(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Distance of a point to a rectangle {minX, maxX, minZ, maxZ}; 0 inside. */
function rectDistance(r, x, z) {
  const dx = Math.max(r.minX - x, 0, x - r.maxX), dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

/**
 * @param {{ closed: boolean, length: number, startDist: number, points: Array<{x,y,z,nx,nz,width,dist}>,
 *   pad?: object|null, entrance?: object|null }} track the public data of buildTrack (before or after)
 * @returns {Array<{ x: number, z: number, r: number, dist: number }>} 4 to 8 puddles, ordered along the road
 */
export function findPuddles(track) {
  const { points: pts, closed, length, startDist } = track;
  const n = pts.length, step = length / (closed ? n : n - 1);
  const win = Math.max(1, Math.round(WINDOW / step));
  const at = (i) => pts[closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i))];
  const along = (a, b) => { const d = Math.abs(a - b); return closed ? Math.min(d, length - d) : d; };
  const rects = [track.pad, track.entrance].filter(Boolean);

  const allowed = (i) => {
    const p = pts[i];
    if (along(p.dist, startDist) < PUDDLE_CLEAR) return false;
    if (track.def?.roofed?.some(([from, to]) => p.dist > from - R_MAX && p.dist < to + R_MAX)) return false; // it does not rain there
    if (!closed && (p.dist < startDist + PUDDLE_CLEAR || length - p.dist < PUDDLE_CLEAR)) return false;
    return rects.every((r) => rectDistance(r, p.x, p.z) >= PUDDLE_CLEAR + R_MAX);
  };

  // Score: how far the road sits below the mean of its surroundings (a dip collects water), plus a little for
  // flatness, plus a tiny hash so equal scores do not pick neighbours.
  const score = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -win; k <= win; k++) sum += at(i + k).y;
    const dip = sum / (2 * win + 1) - pts[i].y;
    const slope = Math.abs(at(i + win).y - at(i - win).y) / (2 * win * step);
    score[i] = dip * 4 + (0.02 - Math.min(0.02, slope)) * 10 + hash(i) * 0.01;
  }
  const order = Array.from({ length: n }, (_, i) => i).filter(allowed).sort((a, b) => score[b] - score[a] || a - b);

  const want = Math.min(8, Math.max(4, Math.round(length / 500)));
  const picked = [];
  for (const i of order) {
    if (picked.length >= want) break;
    if (picked.some((j) => along(pts[i].dist, pts[j].dist) < PUDDLE_GAP)) continue;
    picked.push(i);
  }
  return picked.sort((a, b) => a - b).map((i) => {
    const p = pts[i], half = p.width / 2;
    const r = Math.min(R_MIN + hash(i + 7) * (R_MAX - R_MIN), half - 0.5);
    const room = Math.max(0, half - r - 0.3);
    const lateral = (hash(i + 13) * 2 - 1) * room * 0.8;
    return { x: p.x + p.nx * lateral, z: p.z + p.nz * lateral, r: Math.max(R_MIN, r), dist: p.dist };
  });
}
