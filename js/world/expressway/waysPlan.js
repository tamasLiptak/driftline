// The roads and railways that cross high above the expressway in the city: where they run. Pure functions, no three.js.
/**
 * d: m along the expressway; up: m of the deck above it there; line: points [m along, m to the left, up?] in the frame of the road
 * at d; from its first to its last point the way is a smooth curve.
 */
export const WAYS = [
  { d: 4700, kind: 'road', wide: 11, up: 14.6, line: [[-150, -470], [-80, -250], [-14, -60], [0, 0], [2, 60, 17], [-40, 240, 19], [-120, 430, 17]] },
  { d: 5650, kind: 'rail', wide: 9.4, up: 14.8, line: [[120, -480], [60, -240], [10, -60], [0, 0], [-10, 60], [-50, 230], [-140, 450]] },
  { d: 6560, kind: 'road', wide: 13, up: 14.6, line: [[-40, -460], [-20, -240], [0, -60], [0, 0], [0, 60], [-24, 240], [-90, 440]] },
  { d: 6560, kind: 'road', wide: 9, up: 23.5, line: [[190, -430], [120, -230], [62, -60], [44, 0], [24, 60], [-14, 190], [-10, 330]] },
  { d: 6560, kind: 'road', wide: 7.5, up: 15.5, line: [[-350, -500, 14.8], [-318, -330, 14.8], [-268, -140, 14.8], [-200, -52, 15], [-110, -43, 16.5], [-30, -52, 19], [40, -96, 21.6], [92, -165, 23.3], [128, -250, 23.5]] },
  { d: 7230, kind: 'rail', wide: 9.4, up: 14.8, line: [[-90, -470], [-46, -240], [-8, -60], [0, 0], [8, 60], [40, 230], [40, 430]] },
];
const STEP = 6;

/** @returns {{ kind, wide, d, length, points: { x, y, z, tx, tz, nx, nz, s, lateral?: number }[] }[]} points STEP m apart; n points to the left */
export function waysPlan(track) {
  return WAYS.map((w) => {
    const o = track.pointAt(w.d, {}), at = {}, K = w.line.map(([u, l, up = w.up]) => ({ x: o.x + o.tx * u + o.nx * l, z: o.z + o.tz * u + o.nz * l, y: o.y + up }));
    const raw = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
    for (let i = 0; i < K.length - 1; i++) { const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)]; for (let k = 0; k < 60; k++) { const t = k / 60; raw.push({ x: cr(a.x, b.x, c.x, d.x, t), y: cr(a.y, b.y, c.y, d.y, t), z: cr(a.z, b.z, c.z, d.z, t) }); } }
    raw.push(K.at(-1));
    const run = [0]; for (let i = 1; i < raw.length; i++) run.push(run[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
    const length = run.at(-1), n = Math.round(length / STEP), points = [];
    for (let i = 0, k = 0; i <= n; i++) { const s = length * i / n; while (k < raw.length - 2 && run[k + 1] < s) k++; const f = (s - run[k]) / (run[k + 1] - run[k]), a = raw[k], b = raw[k + 1]; points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, s }); }
    points.forEach((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; p.nx = p.tz; p.nz = -p.tx; const q = track.project(p.x, p.z, undefined, at); if (Math.hypot(q.lateral) < 60 && Math.hypot(track.pointAt(q.dist, {}).x - p.x, track.pointAt(q.dist, {}).z - p.z) < 70) { p.lateral = q.lateral; p.dist = q.dist; } });
    return { ...w, length, points };
  });
}
/** Place at s m along a way. */
export function wayAt(way, s, out) {
  const P = way.points, f = Math.max(0, Math.min(P.length - 1.001, s / way.length * (P.length - 1))), i = Math.floor(f), k = f - i, a = P[i], b = P[i + 1];
  for (const q of ['x', 'y', 'z', 'tx', 'tz', 'nx', 'nz']) out[q] = a[q] + (b[q] - a[q]) * k;
  out.lateral = (k < 0.5 ? a : b).lateral; return out;
}
/** Ground that a way needs, as turned rectangles for cityPlan.js. */
export function wayGround(ways) {
  const list = []; for (const w of ways) for (let i = 0; i < w.points.length - 1; i += 3) { const a = w.points[i], b = w.points[Math.min(w.points.length - 1, i + 3)]; list.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(b.x - a.x, b.z - a.z), w: w.wide + 5, deep: Math.hypot(b.x - a.x, b.z - a.z) + 2, way: true }); } return list;
}
