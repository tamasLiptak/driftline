// The edge of an old mountain road (TrackDef routes[].wild), as a plan: what stands between the road and the drop, and how the land rises
// or falls right behind it. passEdgeBuild.js draws it, shore.js shapes the land, walls.js leaves the plain steel rail out. No three.js.
import { noise2, smooth } from '../noise.js';
import { cutOf, highAt } from './cuts.js';

/** What stands at the edge, from the start of a stretch on: [u, left, right]. stone: a low wall of field stones; steel: an old rail on wooden posts; timber: round wood. */
const EDGES = {
  lookout: [[0, 'steel', 'stone'], [620, 'stone', 'steel'], [1080, 'steel', 'stone'], [1430, 'stone', 'timber'], [2560, 'timber', 'timber'], [2905, 'steel', 'stone'], [3330, 'stone', 'steel'], [3560, 'steel', 'stone'], [3790, 'timber', 'stone'], [4190, 'steel', 'stone'], [4385, 'stone', 'steel'], [4640, 'stone', 'steel'], [4900, 'timber', 'stone'], [5260, 'stone', 'timber'], [5800, 'steel', 'stone'], [6120, 'stone', 'steel']],
  mountain: [[0, 'steel', 'steel'], [1745, 'stone', 'steel'], [2200, 'steel', 'stone'], [2800, 'steel', 'steel'], [3505, 'stone', 'steel'], [4640, 'steel', 'stone'], [5590, 'stone', 'steel'], [6365, 'steel', 'stone'], [6900, 'stone', 'steel'], [7350, 'steel', 'steel']],
};
/** The wild stretch u belongs to: 0 outside, up to 1 inside. */
export function wildAt(road, u) { let k = 0; for (const [a, b] of road?.def.wild ?? []) k = Math.max(k, smooth(a, a + 30, u) * smooth(b, b - 30, u)); return k; }
/** @returns {'stone'|'steel'|'timber'|'rock'|null} what stands there; null: the edge of any other road */
export function edgeAt(road, u, side) {
  if (!(road?.def.wild ?? []).some(([a, b]) => u >= a && u <= b)) return null; const c = cutOf(road, u, side); if (c?.kind === 'crag' && highAt(c, u) > 1.6) return 'rock';
  const list = EDGES[road.id] ?? EDGES.mountain; let e = list[0]; for (const o of list) if (u >= o[0]) e = o; return e[side > 0 ? 1 : 2];
}
/** 0..1 how much room the land beside u has before another bend of the same road begins: between the legs of a hairpin it stays as it is. */
function roomAt(road, u) {
  if (!rooms.has(road)) {
    const step = 6, n = Math.ceil(road.length / step), P = []; for (let i = 0; i <= n; i++) { const k = Math.min(road.n - 1, Math.round(i * step / road.step)); P.push([road.x[k], road.z[k]]); }
    rooms.set(road, P.map(([x, z], i) => { let d = Infinity; for (let j = 0; j <= n; j++) if (Math.abs(j - i) * step > 150) d = Math.min(d, Math.hypot(P[j][0] - x, P[j][1] - z)); return smooth(74, 128, d); }));
  }
  const r = rooms.get(road), i = Math.min(r.length - 1, Math.max(0, u / 6)), k = Math.floor(i); return r[k] + ((r[k + 1] ?? r[k]) - r[k]) * (i - k);
}
const rooms = new WeakMap();
/** m the land stands higher (+) or lower (-) `out` m beyond the edge: banks and hollows, so that no road runs over a plate. */
export function bankAt(road, u, side, out) {
  let k = wildAt(road, u); if (k <= 0 || out < 0.6) return 0;
  // Where rock stands at the road the land in front of it and beside it lies as it is.
  for (const c of road.def.cuts ?? []) if (c.side === side) k *= 1 - smooth(c.from - 38, c.from - 4, u) * smooth(c.to + 38, c.to + 4, u); k *= roomAt(road, u); if (k <= 0) return 0;
  const long = noise2(u * 0.0075, side * 7.3, 0, 901) - 0.5, lie = Math.max(-1, Math.min(1, long * 3.4 + (noise2(u * 0.031, side * 3.1, 0, 903) - 0.5) * 1.2));
  return k * (lie > 0 ? 7.5 * lie * smooth(0.6, 19, out) : 6.5 * lie * smooth(1.2, 21, out)) * smooth(62, 30, out) + k * 0.7 * smooth(2, 9, out) * smooth(62, 30, out) * (noise2(u * 0.09, out * 0.11 * side, 0, 905) - 0.5);
}
