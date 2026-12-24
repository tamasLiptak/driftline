// Coarse shapes of a finished car part, for the cars of other players (js/net/remote.js): fewer triangles over the same vertices.
//
// A vertex is moved onto a neighbour along an edge, and the triangles between them are gone. That is done where the place it leaves
// is still met by what is left: place, normal and picture there differ by less than a step allows. So a crease, a corner and the edge
// of an opening keep their vertices, a plain door loses most of them, and the paint shades as before, because every vertex that is
// left has the normal it always had. Vertices that share a place move together: a closed skin stays closed.
// The result is only a new index. The vertex buffers are shared with the fine shape, so a coarse one costs hardly any memory.
import * as THREE from 'three';

const GRID = 1e-5;     // m: vertices closer than this share a place
const SAME = 1e-3;     // difference up to which two vertices at one place count as one
const MOST = 40;       // triangles around a vertex; a hub with more stays
const PAUSE = 256;     // vertices between two looks at the clock

const length = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/**
 * Finds vertices at one place. Fills place[v] with the first vertex there and same[v] with the first one that also looks the same.
 * Vertices with a twin on the other side and those without are places of their own: where they meet, both are pinned.
 */
function weld(P, looks, twin, used, place, same, pinned) {
  const n = place.length, bits = 32 - Math.clz32(n * 2), mask = (1 << bits) - 1, heads = new Int32Array(1 << bits).fill(-1), next = new Int32Array(n).fill(-1);
  for (let v = 0; v < n; v++) {
    if (!used[v]) continue;
    const x = Math.round(P[v * 3] / GRID), y = Math.round(P[v * 3 + 1] / GRID), z = Math.round(P[v * 3 + 2] / GRID);
    const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)), slot = (h ^ (h >>> 15)) & mask;
    let at = -1, like = -1;
    for (let u = heads[slot]; u >= 0; u = next[u]) {
      if (Math.abs(P[u * 3] - P[v * 3]) > GRID || Math.abs(P[u * 3 + 1] - P[v * 3 + 1]) > GRID
        || Math.abs(P[u * 3 + 2] - P[v * 3 + 2]) > GRID) continue;
      if (!twin[u] !== !twin[v]) { pinned[place[u]] = pinned[v] = 1; continue; }
      at = place[u];
      if (looks.every(({ array: A, itemSize: k }) => { for (let i = 0; i < k; i++) if (Math.abs(A[u * k + i] - A[v * k + i]) > SAME) return false; return true; })) { like = u; break; }
    }
    place[v] = at < 0 ? v : at;
    if (pinned[v]) pinned[place[v]] = 1;
    same[v] = like < 0 ? v : like;
    if (like < 0) { next[v] = heads[slot]; heads[slot] = v; }
  }
}

const ALONE = 0, LEFT = 1, RIGHT = 2;
/**
 * Mirrored halves are worked out once. `pairs`: [first vertex, vertices] of every left half, the right one follows it (Bucket in
 * js/car/shell.js). twin[v]: from a vertex on the left to its twin, else 0; right[v]: the way back. kind[t]: LEFT, RIGHT or ALONE. A part that was cut open
 * afterwards has triangles that belong to no half; if the halves differ in any other way, everything stands alone.
 */
function halvesOf(pairs, I, n) {
  const twin = new Int32Array(n), right = new Int32Array(n), kind = new Uint8Array(I.length / 3);
  for (let k = 0; k < pairs.length; k += 2) {
    const first = pairs[k], size = pairs[k + 1];
    twin.fill(size, first, first + size); right.fill(size, first + size, first + 2 * size);
  }
  const lefts = [];
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    if (twin[a] && twin[b] && twin[c]) { kind[i / 3] = LEFT; lefts.push(i); } else if (right[a] && right[b] && right[c]) kind[i / 3] = RIGHT;
  }
  // Both halves of a pair have the same order, so the rights come in the order of the lefts.
  const mirrored = (l, r) => I[l] + twin[I[l]] === I[r] && I[l + 1] + twin[I[l + 1]] === I[r + 2] && I[l + 2] + twin[I[l + 2]] === I[r + 1];
  let k = 0, whole = true;
  for (let i = 0; i < I.length && whole; i += 3) if (kind[i / 3] === RIGHT) whole = k < lefts.length && mirrored(lefts[k++], i);
  if (!whole || k < lefts.length) { twin.fill(0); right.fill(0); kind.fill(ALONE); }
  return { twin, right, kind };
}

/**
 * Coarse versions of `g`, each made from the one before. A generator, so that the work can be spread over frames: it yields every
 * PAUSE vertices and returns the geometries.
 * @param {THREE.BufferGeometry} g indexed, with normals
 * @param {{ off: number, edge: number, turn: number }[]} steps how far the surface may leave its place, m; the same for open edges;
 *   how far a normal may turn, rad. Each step allows at least as much as the one before
 * @param {{ uv?: boolean }} [o] uv: false for a material without a picture
 * @returns {Generator<void, THREE.BufferGeometry[]>}
 */
export function* coarsen(g, steps, { uv = true } = {}) {
  const { position, normal, color, aSkin } = g.attributes, P = position.array, N = normal.array, UV = uv ? g.attributes.uv?.array : null, C = color?.array, I = g.index.array;
  const n = P.length / 3, { twin, right, kind } = halvesOf(g.userData.twins ?? [], I, n), pinned = new Uint8Array(n);
  yield;
  const used = new Uint8Array(n), place = new Int32Array(n), same = new Int32Array(n);
  for (let i = 0; i < I.length; i++) {
    const v = I[i], k = kind[i / 3 | 0];
    if (k !== RIGHT) used[v] = 1;
    if (k === ALONE && (twin[v] || right[v])) pinned[v] = pinned[v - right[v]] = 1; // belongs to a half as well: both twins stay
  }
  weld(P, [normal, UV && g.attributes.uv, color, aSkin].filter(Boolean), twin, used, place, same, pinned);
  yield;
  const T = new Int32Array(I.length); // corners of the triangles that are left, three each
  let count = 0;
  const pair = new Uint8Array(kind.length); // by triangle in T: it stands for its twin as well
  for (let t = 0; t < kind.length; t++) {
    if (kind[t] === RIGHT) continue;
    const a = same[I[t * 3]], b = same[I[t * 3 + 1]], c = same[I[t * 3 + 2]];
    if (place[a] === place[b] || place[b] === place[c] || place[c] === place[a]) continue;
    pair[count / 3] = kind[t] === LEFT ? 1 : 0;
    T[count++] = a; T[count++] = b; T[count++] = c;
  }
  /** Triangles around place v: list[from[v]] to list[from[v + 1]]. stuck: stays for this step. hit: has changed in this round. */
  const from = new Int32Array(n + 1), list = new Int32Array(count), stuck = new Uint8Array(n), hit = new Uint8Array(n);
  const near = new Int32Array(n), seen = new Int32Array(n); // marks, compared with `stamp`
  const off = new Float32Array(n), turn = new Float32Array(n); // what a place has given away so far
  const [ra, rp, rq, rt, sp, sq, to, best] = Array.from({ length: 8 }, () => new Int32Array(MOST));
  const out = [];
  let stamp = 0, m = 0, limit = null, newOff = 0, newTurn = 0;

  /** A geometry with the triangles that are left, both halves, over the vertices of g. */
  function shapeOf() {
    let size = count;
    for (let t = 0; t < count; t += 3) if (pair[t / 3]) size += 3;
    const index = new (n > 65535 ? Uint32Array : Uint16Array)(size), c = new THREE.BufferGeometry();
    index.set(T.subarray(0, count));
    for (let t = 0, i = count; t < count; t += 3) {
      const a = T[t], b = T[t + 1], d = T[t + 2];
      if (pair[t / 3]) { index[i++] = a + twin[a]; index[i++] = d + twin[d]; index[i++] = b + twin[b]; }
    }
    c.name = g.name;
    Object.assign(c.attributes, g.attributes);
    c.setIndex(new THREE.BufferAttribute(index, 1));
    c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox;
    return c;
  }

  /**
   * An open edge, or a line where the looks change, runs through a with the triangles of the look w on one side. When a goes to pb the line
   * goes straight from there to its other neighbour: how far that passes a. Without this a corner of an opening would fill up unseen,
   * because its place is still covered.
   */
  function shift(w, pb, ax, ay, az) {
    let far = 0;
    for (let k = 0; k < m; k++) {
      if (ra[k] !== w) continue;
      let p = true, q = true;
      for (let j = 0; j < m; j++) if (ra[j] === w) { if (sq[j] === sp[k]) p = false; if (sp[j] === sq[k]) q = false; }
      for (const e of [p ? sp[k] : pb, q ? sq[k] : pb]) {
        if (e === pb) continue;
        const bx = P[pb * 3], by = P[pb * 3 + 1], bz = P[pb * 3 + 2], dx = P[e * 3] - bx, dy = P[e * 3 + 1] - by, dz = P[e * 3 + 2] - bz;
        const t = Math.min(1, Math.max(0, ((ax - bx) * dx + (ay - by) * dy + (az - bz) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
        far = Math.max(far, length(ax - bx - dx * t, ay - by - dy * t, az - bz - dz * t));
      }
    }
    return far;
  }

  /** What is lost when the ring triangles go to `to[k]` instead of the vertex a. Sets newOff and newTurn; false: too much. */
  function fits(pa, pb, border, lines) {
    const ax = P[pa * 3], ay = P[pa * 3 + 1], az = P[pa * 3 + 2], most = border ? limit.edge : limit.off;
    newOff = newTurn = 0;
    for (let k = 0; k < m; k++) {
      let first = true;
      for (let j = 0; j < k; j++) if (ra[j] === ra[k]) first = false;
      if (!first) continue;
      const w = ra[k], b = to[k], bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az;
      let inside = -Infinity, u0 = 0, u1 = 0, u2 = 0, c = 0, d = 0;
      for (let j = k; j < m; j++) {
        if (ra[j] !== w || sp[j] === pb || sq[j] === pb) continue;
        const p = rp[j] * 3, q = rq[j] * 3;
        // Edges from b, and the normals of the triangle before (a, p, q) and after (b, p, q).
        const px = P[p] - ax, py = P[p + 1] - ay, pz = P[p + 2] - az, qx = P[q] - ax, qy = P[q + 1] - ay, qz = P[q + 2] - az;
        const ox = py * qz - pz * qy, oy = pz * qx - px * qz, oz = px * qy - py * qx;
        const ex = px - bx, ey = py - by, ez = pz - bz, fx = qx - bx, fy = qy - by, fz = qz - bz;
        const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx, l2 = x * x + y * y + z * z, o2 = ox * ox + oy * oy + oz * oz, dot = x * ox + y * oy + z * oz;
        if (l2 < 1e-18) { if (o2 > 1e-18) return false; continue; }
        if (o2 > 1e-18 && (dot <= 0 || dot * dot < 0.12 * l2 * o2)) return false; // turned over, or tipped by 70 degrees
        // Shares of p and q at the foot of a (the origin) on the new triangle.
        const vp = ((-by) * fz - (-bz) * fy) * x + ((-bz) * fx - (-bx) * fz) * y + ((-bx) * fy - (-by) * fx) * z, vq = (ey * (-bz) - ez * (-by)) * x + (ez * (-bx) - ex * (-bz)) * y + (ex * (-by) - ey * (-bx)) * z;
        const s = vp / l2, t = vq / l2, least = Math.min(s, t, 1 - s - t);
        if (least > inside) { inside = least; u0 = 1 - s - t; u1 = s; u2 = t; c = rp[j]; d = rq[j]; }
      }
      if (inside === -Infinity) return false; // nothing would be left of this side
      if (inside < 0) { u0 = Math.max(0, u0); u1 = Math.max(0, u1); u2 = Math.max(0, u2); const sum = u0 + u1 + u2; u0 /= sum; u1 /= sum; u2 /= sum; }
      const at = (A, k, i) => A[b * k + i] * u0 + A[c * k + i] * u1 + A[d * k + i] * u2;
      let gone = length(at(P, 3, 0) - ax, at(P, 3, 1) - ay, at(P, 3, 2) - az);
      if (UV) { // how far the picture slides, m
        const du = at(UV, 2, 0) - UV[w * 2], dv = at(UV, 2, 1) - UV[w * 2 + 1], slide = du * du + dv * dv;
        if (slide > 1e-12) {
          const eu = UV[b * 2] - UV[w * 2], ev = UV[b * 2 + 1] - UV[w * 2 + 1];
          gone = Math.max(gone, Math.sqrt(slide * (bx * bx + by * by + bz * bz) / (eu * eu + ev * ev || 1e-12)));
        }
      }
      if (lines) gone = Math.max(gone, shift(w, pb, ax, ay, az));
      if (gone + off[pa] > most) return false;
      const nx = at(N, 3, 0), ny = at(N, 3, 1), nz = at(N, 3, 2), l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      let bent = length(nx / l - N[w * 3], ny / l - N[w * 3 + 1], nz / l - N[w * 3 + 2]);
      if (C) bent = Math.max(bent, Math.abs(at(C, 3, 0) - C[w * 3]), Math.abs(at(C, 3, 1) - C[w * 3 + 1]), Math.abs(at(C, 3, 2) - C[w * 3 + 2]));
      if (bent + turn[pa] > limit.turn) return false;
      newOff = Math.max(newOff, gone + off[pa]); newTurn = Math.max(newTurn, bent + turn[pa]);
    }
    return true;
  }

  /**
   * Ring of triangles around a, each turned so that a comes first: ra a itself, rp and rq the other two
   * (sp, sq: their places), rt where it starts in T.
   */
  function ringOf(a) {
    m = 0;
    for (let i = from[a]; i < from[a + 1]; i++) {
      const t = list[i];
      if (T[t] < 0) continue;
      if (m === MOST) return false;
      const s = place[T[t]] === a ? 0 : place[T[t + 1]] === a ? 1 : 2;
      rt[m] = t; ra[m] = T[t + s]; rp[m] = T[t + (s + 1) % 3]; rq[m] = T[t + (s + 2) % 3];
      sp[m] = place[rp[m]]; sq[m] = place[rq[m]]; m++;
    }
    return m > 0;
  }

  const give = (v, o, t) => { if (o > off[v]) off[v] = o; if (t > turn[v]) turn[v] = t; };

  /** Move place a onto the neighbour where the least is lost. */
  function collapse(a) {
    if (!ringOf(a)) { stuck[a] = 1; return; }
    // On an open edge two neighbours belong to one triangle only; more of them, or one met twice on a side, and a has to stay.
    let e0 = -1, e1 = -1;
    for (let k = 0; k < m; k++) {
      const p = sp[k], q = sq[k];
      let before = 0, behind = 0;
      for (let j = 0; j < m; j++) {
        if (sq[j] === p) before++;
        if (sp[j] === q) behind++;
        if (j > k && (sp[j] === p || sq[j] === q)) { stuck[a] = 1; return; }
      }
      if (!before) { if (e0 >= 0) { stuck[a] = 1; return; } e0 = p; }
      if (!behind) { if (e1 >= 0) { stuck[a] = 1; return; } e1 = q; }
    }
    let lines = e0 >= 0;
    for (let k = 1; k < m; k++) if (ra[k] !== ra[0]) lines = true;
    const border = e0 >= 0, middle = twin[a] && Math.abs(P[a * 3]) < 1e-6;
    const ring = ++stamp;
    for (let k = 0; k < m; k++) near[sp[k]] = near[sq[k]] = ring;
    let found = -1, least = Infinity, wait = false, keepOff = 0, keepTurn = 0;
    for (let c = 0; c < (border ? 2 : m); c++) {
      const b = border ? (c ? e1 : e0) : sp[c];
      if (middle && Math.abs(P[b * 3]) > 1e-6) continue; // the halves meet there
      if (hit[b]) { wait = true; continue; }
      // Every look of a needs one at b that it shares an edge with: a line where the looks change stays such a line.
      let ok = true, shared = 0;
      for (let k = 0; k < m && ok; k++) {
        to[k] = k && ra[k] === ra[k - 1] ? to[k - 1] : -1;
        for (let j = 0; j < m && to[k] < 0; j++) if (ra[j] === ra[k]) to[k] = sp[j] === b ? rp[j] : sq[j] === b ? rq[j] : -1;
        ok = to[k] >= 0;
        if (sp[k] === b || sq[k] === b) shared++;
      }
      if (!ok) continue;
      if (!fits(a, b, border, lines)) continue;
      const cost = newOff / limit.off + newTurn / limit.turn;
      if (cost >= least) continue;
      // More neighbours in common than triangles between them: the skin would touch itself.
      const token = ++stamp;
      let both = 0;
      for (let i = from[b]; i < from[b + 1]; i++) {
        const t = list[i];
        if (T[t] < 0) continue;
        for (let j = 0; j < 3; j++) { const v = place[T[t + j]]; if (v !== a && v !== b && near[v] === ring && seen[v] !== token) { seen[v] = token; both++; } }
      }
      if (both !== shared) continue;
      least = cost; found = b; keepOff = newOff; keepTurn = newTurn;
      for (let k = 0; k < m; k++) best[k] = to[k];
      if (cost < 0.05) break; // as good as nothing
    }
    if (found < 0) { if (!wait) stuck[a] = 1; return; }
    for (let k = 0; k < m; k++) {
      const t = rt[k];
      if (sp[k] === found || sq[k] === found) { T[t] = -1; continue; }
      T[t] = best[k]; T[t + 1] = rp[k]; T[t + 2] = rq[k];
      give(sp[k], keepOff, keepTurn); give(sq[k], keepOff, keepTurn);
    }
    give(found, keepOff, keepTurn);
    hit[found] = hit[a] = 1; // its list of triangles is out of date until the next round
  }

  for (limit of steps) {
    stuck.set(pinned);
    for (let was = Infinity; count && count < was * 0.98;) {
      was = count;
      from.fill(0); hit.fill(0);
      for (let i = 0; i < count; i++) from[place[T[i]] + 1]++;
      for (let v = 0; v < n; v++) from[v + 1] += from[v];
      for (let i = 0; i < count; i++) list[from[place[T[i]]]++] = i - i % 3;
      for (let v = n; v > 0; v--) from[v] = from[v - 1];
      from[0] = 0;
      for (let a = 0, k = 0; a < n; a++) if (from[a + 1] > from[a] && !stuck[a] && !hit[a]) { collapse(a); if (++k % PAUSE === 0) yield; }
      let i = 0;
      for (let t = 0; t < count; t += 3) if (T[t] >= 0) { T[i] = T[t]; T[i + 1] = T[t + 1]; T[i + 2] = T[t + 2]; pair[i / 3] = pair[t / 3]; i += 3; }
      count = i;
      yield;
    }
    out.push(shapeOf());
  }
  return out;
}
