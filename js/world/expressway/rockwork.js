// Steep land close to a road, broken up into rock: the wide triangles of a wall are split until they are small, and every corner moves out
// of the wall or into it by what stands there: pillars, clefts, ledges, blocks. A place alone decides, so pieces that meet stay closed.
// Pure functions, no three.js.
import { noise2, smooth } from '../noise.js';

/** 0..1 ridges of a noise, sharp at the top. */
const ridge = (v) => 1 - Math.abs(2 * v - 1);
/** m a wall stands out (+) or back (-) at a place; `x`, `z` along any wall, `y` up. About -2.6 to 3.4. */
export function craggy(x, y, z) {
  const a = x * 0.8 + z * 0.6, b = z * 0.8 - x * 0.6, bend = 5 * (noise2(a * 0.03, y * 0.02, 0, 931) - 0.5);
  // Pillars and clefts that run down the wall, wide ones and narrow ones.
  const wide = ridge(noise2((a + bend) * 0.035, y * 0.008 + b * 0.02, 0, 933)), slim = ridge(noise2((b + bend) * 0.085, y * 0.02 + a * 0.05, 0, 935));
  // Beds: ledges that lean a little, each of its own depth.
  const lift = y * 0.23 + 0.03 * a + 1.1 * noise2(a * 0.04, b * 0.04, 0, 937), row = Math.floor(lift), t = lift - row, one = (k) => noise2(k * 7.31, a * 0.05, 0, 939), bed = one(row) + (one(row + 1) - one(row)) * smooth(0.78, 1, t);
  return 3.2 * (wide - 0.55) + 1.5 * (slim - 0.5) + 2.4 * (bed - 0.45) + 0.9 * (noise2(a * 0.3, y * 0.3 + b * 0.2, 0, 941) - 0.5);
}

/**
 * Splits and moves the triangles from `from` on. All lists grow; `much` has 0..1 per corner: how far it is rock near a road.
 * @param {{ pos: number[], nrm: number[], idx: number[], much: number[], more: { list: number[], size: number }[] }} m @param {number} from first index of idx @param {number} long m: longest edge left @param {number} first first corner of this piece
 */
export function breakUp(m, from, first, long) {
  const { pos, nrm, much, more } = m; let tris = m.idx.splice(from); const rest = [];
  const limit = long * long, wants = (a, b) => { if (much[a] + much[b] < 0.12) return false; const x = pos[a * 3] - pos[b * 3], y = pos[a * 3 + 1] - pos[b * 3 + 1], z = pos[a * 3 + 2] - pos[b * 3 + 2]; return x * x + y * y + z * z > limit; };
  for (let pass = 0; pass < 5; pass++) {
    const half = new Map(), next = []; let cut = false;
    const mid = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a; let k = half.get(key); if (k !== undefined) return k;
      k = much.length; half.set(key, k); much.push((much[a] + much[b]) / 2); for (let i = 0; i < 3; i++) { pos.push((pos[a * 3 + i] + pos[b * 3 + i]) / 2); nrm.push((nrm[a * 3 + i] + nrm[b * 3 + i]) / 2); }
      for (const { list, size } of more) for (let i = 0; i < size; i++) list.push((list[a * size + i] + list[b * size + i]) / 2); return k;
    };
    for (let i = 0; i < tris.length; i += 3) {
      let a = tris[i], b = tris[i + 1], c = tris[i + 2], ab = wants(a, b), bc = wants(b, c), ca = wants(c, a); const n = ab + bc + ca;
      if (!n) { rest.push(a, b, c); continue; } cut = true;
      if (n === 3) { const p = mid(a, b), q = mid(b, c), r = mid(c, a); next.push(a, p, r, p, b, q, r, q, c, p, q, r); continue; }
      // Turned so that the first edge is cut and, with two, the last one is not.
      while (!(ab && !ca)) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      const p = mid(a, b); if (n === 1) next.push(a, p, c, p, b, c); else { const q = mid(b, c); next.push(a, p, c, p, q, c, p, b, q); }
    }
    tris = next; if (!cut) break;
  }
  for (let i = 0; i < tris.length; i++) rest.push(tris[i]);
  const sum = new Map(); let any = false;
  for (let k = first; k < much.length; k++) if (much[k] > 0.02) {
    any = true; const nx = nrm[k * 3], nz = nrm[k * 3 + 2], l = Math.hypot(nx, nz); if (l < 0.05) continue; const out = much[k] * craggy(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]) / l;
    pos[k * 3] += nx * out; pos[k * 3 + 2] += nz * out; sum.set(k, [0, 0, 0]);
  }
  if (any) {
    for (let i = 0; i < rest.length; i += 3) { const a = rest[i], b = rest[i + 1], c = rest[i + 2], A = sum.get(a), B = sum.get(b), C = sum.get(c); if (!A && !B && !C) continue; const x = pos[a * 3], y = pos[a * 3 + 1], z = pos[a * 3 + 2], ux = pos[b * 3] - x, uy = pos[b * 3 + 1] - y, uz = pos[b * 3 + 2] - z, vx = pos[c * 3] - x, vy = pos[c * 3 + 1] - y, vz = pos[c * 3 + 2] - z, n0 = uy * vz - uz * vy, n1 = uz * vx - ux * vz, n2 = ux * vy - uy * vx; for (const o of [A, B, C]) if (o) { o[0] += n0; o[1] += n1; o[2] += n2; } }
    for (const [k, n] of sum) { const l = Math.hypot(...n) || 1; for (let i = 0; i < 3; i++) nrm[k * 3 + i] = n[i] / l; }
  }
  for (let i = 0; i < rest.length; i++) m.idx.push(rest[i]);
  return any;
}
