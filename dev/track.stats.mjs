// Developer tool: layout numbers for every track. Usage: node dev/track.stats.mjs [id]
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';

const only = process.argv[2];
for (const def of TRACK_DEFS) {
  if (only && def.id !== only) continue;
  const t0 = performance.now();
  const t = buildTrack(def);
  const ms = performance.now() - t0;
  const P = t.points, N = P.length, closed = t.closed;
  const rd = (a, b) => { const d = Math.abs(a - b); return closed ? Math.min(d, t.length - d) : d; };
  let gap = Infinity, gapAt = null;
  for (let i = 0; i < N; i += 2) for (let j = i + 1; j < N; j += 2) {
    if (rd(P[i].dist, P[j].dist) < 80) continue;
    const g = Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z) - P[i].width / 2 - P[j].width / 2;
    if (g < gap) { gap = g; gapAt = [P[i].dist | 0, P[j].dist | 0]; }
  }
  let maxG = 0, maxAt = 0;
  for (let i = 0; i + 20 < N; i++) { const g = Math.abs(P[i + 20].y - P[i].y) / 20; if (g > maxG) { maxG = g; maxAt = i; } }
  const step = t.length / (closed ? N : N - 1);
  const corners = [];
  let cur = null;
  for (const p of P) {
    const s = Math.abs(p.curvature) > 1 / 130 ? Math.sign(p.curvature) : 0;
    if (cur && cur.s === s) { cur.to = p.dist; cur.k = Math.max(cur.k, Math.abs(p.curvature)); cur.sum += Math.abs(p.curvature) * step; }
    else { cur = { s, from: p.dist, to: p.dist, k: Math.abs(p.curvature), sum: Math.abs(p.curvature) * step }; if (s) corners.push(cur); }
  }
  const ys = P.map((p) => p.y);
  console.log(`${def.id}: length ${t.length.toFixed(0)} m, ${N} pts, build ${ms.toFixed(0)} ms, bounds ${JSON.stringify(t.bounds)}`);
  console.log(`  min edge gap ${gap.toFixed(1)} m at ${gapAt}, max grade/20m ${(maxG * 100).toFixed(1)}% at ${maxAt}, y ${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)}, start-finish drop ${(P[0].y - P[N - 1].y).toFixed(1)}`);
  console.log(`  walls ${t.walls.length}: ${['rail', 'concrete', 'tires'].map((k) => k + ' ' + t.walls.filter((w) => w.kind === k).length).join(', ')}, rock ${t.walls.filter((w) => w.rock).length}, tilt ${t.tilt ? `${t.tilt.a.toFixed(3)} ${t.tilt.b.toFixed(3)}` : '-'}`);
  console.log('  corners: ' + corners.map((c) => `${c.from | 0}-${c.to | 0} r${(1 / c.k).toFixed(0)} ${(c.sum * 180 / Math.PI).toFixed(0)}°${c.s > 0 ? 'L' : 'R'}`).join(', '));
}
