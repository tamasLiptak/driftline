// Makes the driver's glove: models/glove.bin, textures/glove-n.webp and textures/glove-m.webp. Left hand, js/car/arm.js mirrors it.
//   node dev/hands/glove.mjs [--shape] (only the mesh, the pictures stay); the pictures need Chrome, see webp.mjs
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodeSkin, encodeSkin } from '../../js/car/skinFile.js';
import { gradient, surfaceNets } from './mesher.mjs';
import { neighbours, simplify } from './simplify.mjs';
import { flatten, pack } from './unwrap.mjs';
import { BONES, CHAINS, KNOB, LEVER, OFFSET, PARENT, REST, RIM_TURN, TUBE, forward, makePoses, rim } from './skeleton.mjs';
import { CUFF, WRIST, cuff, hand, locator, padding, step } from './shape.mjs';
import { relief } from './relief.mjs';
import { bake } from './bake.mjs';
import { writeWebps } from './webp.mjs';
import * as THREE from '../../vendor/three.module.js';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const TRIANGLES = 12000, SIZE = 1024, MOST = 0.0055; // m, MOST: longest correction of the closed hand
const clock = performance.now(), say = (s) => console.log(`${((performance.now() - clock) / 1000).toFixed(1).padStart(5)} s  ${s}`);

const rest = hand(REST), locate = locator(rest), poses = makePoses(padding), closed = hand(poses.rim.q);
const surface = relief(rest, locate);
/** The glove at rest without its fine relief; with `coarse` only what the mesh shows: strap, knuckle guard, slack of the leather. */
const shape = (x, y, z) => cuff(rest.body(x, y, z) - surface.coarse(x, y, z), x, y, z);

// --- mesh ---
/** Edges that do not have exactly two triangles: where the grid cannot tell which way a surface runs. */
function crowded({ index, position }) {
  const n = position.length / 3, edges = new Map();
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = index[i + k], b = index[i + (k + 1) % 3], e = a < b ? a * n + b : b * n + a; edges.set(e, (edges.get(e) ?? 0) + 1); }
  return [...edges.values()].filter((c) => c !== 2).length;
}
let fine;
for (let push = 0; push < 6; push++) { // a grid that lies a little differently has no such place
  const o = push * 0.00021;
  fine = surfaceNets(shape, { min: [-0.0563 - o, -0.0437 - o, -0.0743 - o], max: [0.097, 0.064, 0.1285], cell: 0.0016 });
  if (!crowded(fine)) break;
}
const hollow = (x, y, z) => z > CUFF - 0.02 && Math.hypot(x / WRIST.x, (y - WRIST.y) / WRIST.h) < 1 - 0.0015 / WRIST.h; // inside of the cuff
/** Longest edge: short where the outline shows, at the round tips and along the thumb, and where the wrist bends. */
const smooth = (x, y, z) => {
  if (hollow(x, y, z)) return 0.02;
  if (z > 0.072) return 0.0068;
  const at = surface.where(x, y, z);
  return at.f < 0 ? 0.0115 : at.s > CHAINS[at.f].len[0] + CHAINS[at.f].len[1] + 0.004 ? 0.0050 : at.f === 4 ? 0.0066 : 0.0085;
};
const mesh = simplify(fine.position, fine.index, { target: TRIANGLES, longest: smooth, care: (x, y, z) => (hollow(x, y, z) ? 0.02 : z > 0.098 ? 0.25 : 1) });
const count = mesh.position.length / 3, P = mesh.position, tri = mesh.index, near = neighbours(count, tri), g = [0, 0, 0];
for (let v = 0; v < count; v++) for (let k = 0; k < 2; k++) { // back onto the surface
  const [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  if (hollow(x, y, z)) continue;
  const d = Math.max(-5e-4, Math.min(5e-4, shape(x, y, z)));
  gradient(shape, x, y, z, 2e-4, g);
  for (let a = 0; a < 3; a++) P[v * 3 + a] -= g[a] * d;
}
const normal = new Float32Array(count * 3);
for (let v = 0; v < count; v++) { gradient(shape, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], 6e-4, g); normal.set(g, v * 3); }
say(`mesh ${tri.length / 3} triangles, ${count} corners`);

// --- weights ---
/** Joints at rest: place, and the direction in which the finger goes on through them. */
const joints = CHAINS.map((_, f) => [0, 1, 2].map((k) => {
  const e = rest.bone[1 + f * 3 + k], d = [-e[8], -e[9], -e[10]], b = k ? rest.bone[f * 3 + k] : null, before = b ? [-b[8], -b[9], -b[10]] : [0, 0, -1];
  const n = f === 4 && !k ? d : d.map((x, i) => x + before[i]), l = Math.hypot(...n);
  return [e[12], e[13], e[14], ...n.map((x) => x / l)];
}));
const beyond = ([x, y, z, a, b, c], v) => (P[v * 3] - x) * a + (P[v * 3 + 1] - y) * b + (P[v * 3 + 2] - z) * c;
let W = Array.from({ length: count }, (_, v) => {
  const w = new Float64Array(16), [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  let left = 1;
  const t0 = joints[4][0], t1 = joints[4][1], along = Math.min(1, Math.max(0, beyond(t0, v) / CHAINS[4].len[0]));
  const away = Math.hypot(x - t0[0] - (t1[0] - t0[0]) * along, y - t0[1] - (t1[1] - t0[1]) * along, z - t0[2] - (t1[2] - t0[2]) * along);
  const thumb = Math.max(step(0.034, 0.014, away) * step(-0.012, 0.016, beyond(t0, v)), rest.finger(4, x, y, z) < 0.002 ? step(-0.006, 0.006, beyond(t1, v)) : 0);
  const split = (f, all) => {
    const b = 1 + f * 3, j = joints[f], one = step(-0.0070, 0.0070, beyond(j[1], v)), two = step(-0.0058, 0.0058, beyond(j[2], v)) * one;
    w[b] += all * (1 - one); w[b + 1] += all * (one - two); w[b + 2] += all * two;
  };
  if (thumb > 0) { split(4, thumb); left -= thumb; }
  const d = [0, 1, 2, 3].map((f) => Math.exp(-Math.max(0, rest.finger(f, x, y, z)) / 0.0028)), all = d.reduce((a, b) => a + b, 1e-9);
  const front = left;
  for (let f = 0; f < 4; f++) { const s = front * d[f] / all * step(-0.0100, 0.0110, beyond(joints[f][0], v)); if (s > 0) { split(f, s); left -= s; } }
  w[0] += left;
  return w;
});
for (let round = 0; round < 3; round++) W = W.map((w, v) => w.map((x, b) => x * 0.5 + 0.5 * near[v].reduce((s, u) => s + W[u][b], 0) / near[v].length));
const skinIndex = new Uint8Array(count * 4), skinWeight = new Uint8Array(count * 4);
W.forEach((w, v) => {
  const top = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), sum = top.reduce((s, b) => s + w[b], 0), q = top.map((b) => Math.round(w[b] / sum * 255));
  q[0] += 255 - q.reduce((a, b) => a + b, 0);
  top.forEach((b, i) => { skinIndex[v * 4 + i] = q[i] ? b : 0; skinWeight[v * 4 + i] = q[i]; });
});
say('weights');

// --- the closed hand: where skinning alone puts a corner, and where the formula of the closed hand wants it ---
const toPose = (q) => forward(q).map((m, b) => m.multiply(new THREE.Matrix4().fromArray(rest.bone[b]).invert()).elements);
/** Blended matrix (first three rows, three columns and the shift) of a corner. */
const blended = (move, v) => {
  const m = new Float64Array(12);
  for (let i = 0; i < 4; i++) { const w = skinWeight[v * 4 + i] / 255, e = move[skinIndex[v * 4 + i]]; if (w) for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r] += e[c * 4 + r] * w; }
  return m;
};
const put = (m, x, y, z) => [m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]];
const inverse3 = (m) => new THREE.Matrix3().set(m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]).invert();
// All of it in the space of the hand: the hand stays, the rim comes to it.
const wheel = rim(RIM_TURN), [tx, ty, tz] = poses.rim.t, wheelAt = (x, y, z) => wheel.distance({ x: x + tx, y: y + ty, z: z + tz });
const move = toPose(poses.rim.q), M = Array.from({ length: count }, (_, v) => blended(move, v)), posed = [], start = [];
const outOfRim = (p) => { const d = wheelAt(...p); if (d < 0) { gradient(wheelAt, ...p, 1e-4, g); for (let a = 0; a < 3; a++) p[a] += g[a] * Math.min(-d, 0.005); } return p; };
for (let v = 0; v < count; v++) {
  const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], p = put(M[v], x, y, z), own = [1, 4, 7, 10, 13].map((b) => W[v][b] + W[v][b + 1] + W[v][b + 2]), f = own.indexOf(Math.max(...own));
  start.push([...p]);
  const only = own[f] > 0.5 ? f : -1, body = (a, b, c) => closed.body(a, b, c, only), keep = Math.max(-0.003, Math.min(0.003, rest.body(x, y, z))), much = step(0.085, 0.070, z);
  for (let k = 0; k < 8 && much; k++) {
    const d = Math.max(-0.0015, Math.min(0.0015, body(...p) - keep));
    if (Math.abs(d) < 2e-5) break;
    gradient(body, ...p, 3e-4, g);
    for (let a = 0; a < 3; a++) p[a] -= g[a] * d * 0.8;
  }
  const off = p.map((a, i) => a - start[v][i]), l = Math.hypot(...off), most = 0.0065 * much, s = l > most ? most / l : 1;
  posed.push(off.map((a, i) => start[v][i] + a * s));
}
let shift = posed.map((p, v) => p.map((a, i) => a - start[v][i]));
const even = (list, rounds) => { for (let round = 0; round < rounds; round++) list = list.map((s, v) => s.map((a, i) => a * 0.45 + 0.55 * near[v].reduce((t, u) => t + list[u][i], 0) / near[v].length)); return list; };
shift = even(shift, 3);
const pushed = () => { shift = shift.map((s, v) => outOfRim(s.map((a, i) => a + start[v][i])).map((a, i) => a - start[v][i])); };
pushed(); shift = even(shift, 2); // what gives way takes its surroundings along
// The thumb gets less of it: in the button pose the hand is as closed, but the thumb is stretched.
shift = shift.map((s, v) => { const l = Math.hypot(...s), most = MOST * (1 - 0.7 * Math.min(1, W[v][13] + W[v][14] + W[v][15])); return l > most ? s.map((a) => a * most / l) : s; });
pushed();
shift.forEach((s, v) => { posed[v] = s.map((a, i) => a + start[v][i]); });
const fist = new Float64Array(count * 3), nFist = new Int8Array(count * 4), sum = new Float64Array(count * 3);
for (let t = 0; t < tri.length; t += 3) {
  const [a, b, c] = [posed[tri[t]], posed[tri[t + 1]], posed[tri[t + 2]]], u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) sum[tri[t + k] * 3 + i] += n[i];
}
let fistScale = 1e-4;
for (let v = 0; v < count; v++) {
  const back = inverse3(M[v]), d = new THREE.Vector3(...shift[v]).applyMatrix3(back);
  fist.set(d.toArray(), v * 3);
  fistScale = Math.max(fistScale, Math.abs(d.x), Math.abs(d.y), Math.abs(d.z));
  const n = new THREE.Vector3(sum[v * 3], sum[v * 3 + 1], sum[v * 3 + 2]).applyMatrix3(back).normalize();
  // Where the skin folds up inside a bent joint its normals turn over; other poses with the same bend of the hand would show that as a hole.
  const own = new THREE.Vector3(...normal.subarray(v * 3, v * 3 + 3)), angle = own.angleTo(n), most = 0.9 - 0.45 * Math.min(1, W[v][13] + W[v][14] + W[v][15]);
  if (angle > most) n.applyAxisAngle(own.clone().cross(n).normalize(), most - angle);
  nFist.set([n.x, n.y, n.z, surface.bends(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])].map((x) => Math.round(x * 127)), v * 4);
}
say(`closed hand, corrections up to ${(fistScale * 1000).toFixed(1)} mm`);

// --- pieces: the glove is cut where a glove has its seams ---
const NAMES = ['back', 'palm', ...CHAINS.flatMap((c) => [`${c.name} back`, `${c.name} inside`]), 'cuff inside'];
const pieceAt = (x, y, z) => {
  if (hollow(x, y, z)) return NAMES.length - 1;
  const at = surface.where(x, y, z);
  if (at.f >= 0) return 2 + at.f * 2 + (at.back ? 0 : 1);
  return y > surface.seamHeight(x, z) ? 0 : 1;
};
const middle = (t) => [0, 1, 2].map((a) => (P[tri[t * 3] * 3 + a] + P[tri[t * 3 + 1] * 3 + a] + P[tri[t * 3 + 2] * 3 + a]) / 3);
const piece = Array.from({ length: tri.length / 3 }, (_, t) => pieceAt(...middle(t)));
const edgeOf = new Map(), beside = piece.map(() => []);
for (let t = 0; t < piece.length; t++) for (let k = 0; k < 3; k++) {
  const a = tri[t * 3 + k], b = tri[t * 3 + (k + 1) % 3], key = a < b ? a * count + b : b * count + a, o = edgeOf.get(key);
  if (o === undefined) edgeOf.set(key, t); else { beside[t].push(o); beside[o].push(t); }
}
for (let round = 0; round < 12; round++) piece.forEach((c, t) => { const n = beside[t].map((o) => piece[o]); for (const x of n) if (x !== c && n.filter((y) => y === x).length >= 2) piece[t] = x; });
// Lone islands go to the piece around them.
for (let again = 0; again < 4; again++) {
  const group = new Int32Array(piece.length).fill(-1), groups = [];
  for (let t = 0; t < piece.length; t++) if (group[t] < 0) { const list = [t]; group[t] = groups.length; for (let i = 0; i < list.length; i++) for (const o of beside[list[i]]) if (group[o] < 0 && piece[o] === piece[t]) { group[o] = groups.length; list.push(o); } groups.push(list); }
  const largest = new Map();
  groups.forEach((l) => { if (l.length > (largest.get(piece[l[0]])?.length ?? 0)) largest.set(piece[l[0]], l); });
  for (const l of groups) if (largest.get(piece[l[0]]) !== l) { const c = piece[l[0]], other = l.flatMap((t) => beside[t]).map((o) => piece[o]).filter((o) => o !== c); if (other.length) for (const t of l) piece[t] = other[0]; }
}
const charts = NAMES.map((name, c) => {
  // A corner where the piece only touches itself is doubled: one copy for each fan of triangles.
  const fans = new Map(), from = [], list = [], mine = [];
  piece.forEach((x, t) => { if (x === c) { mine.push(t); for (let k = 0; k < 3; k++) { const v = tri[t * 3 + k]; if (!fans.has(v)) fans.set(v, []); fans.get(v).push({ t, id: -1 }); } } });
  for (const [v, fan] of fans) for (const first of fan) if (first.id < 0) {
    first.id = from.length;
    for (const list2 = [first]; list2.length;) { const a = list2.pop(); for (const b of fan) if (b.id < 0 && beside[a.t].includes(b.t)) { b.id = first.id; list2.push(b); } }
    from.push(v);
  }
  for (const t of mine) for (let k = 0; k < 3; k++) list.push(fans.get(tri[t * 3 + k]).find((e) => e.t === t).id);
  const uv = flatten(from.map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), list);
  // Turned so that +v of the picture runs toward the finger tips, and the cuff's unseen inside made small.
  let sx = 0, sy = 0;
  const mean = from.reduce((s, v) => s + P[v * 3 + 2], 0) / from.length;
  from.forEach((v, i) => { sx += uv[i * 2] * (mean - P[v * 3 + 2]); sy += uv[i * 2 + 1] * (mean - P[v * 3 + 2]); });
  const l = Math.hypot(sx, sy) || 1, scale = c === NAMES.length - 1 ? 0.35 : 1;
  sx /= l; sy /= l;
  for (let i = 0; i < from.length; i++) { const a = uv[i * 2], b = uv[i * 2 + 1]; uv[i * 2] = (a * sy - b * sx) * scale; uv[i * 2 + 1] = (a * sx + b * sy) * scale; }
  return { name, uv, tri: list, from };
});
const atlas = pack(charts, { size: SIZE, padding: 5 });
let far = 0;
for (const c of charts.slice(0, -1)) for (let t = 0; t < c.tri.length; t += 3) { // stretch, for the log
  const [a, b] = [c.tri[t], c.tri[t + 1]], real = Math.hypot(...[0, 1, 2].map((i) => P[c.from[a] * 3 + i] - P[c.from[b] * 3 + i])), drawn = Math.hypot(c.uv[a * 2] - c.uv[b * 2], c.uv[a * 2 + 1] - c.uv[b * 2 + 1]) * atlas.metres;
  far += Math.abs(Math.log(drawn / real));
}
say(`${charts.length} pieces, picture covers ${atlas.metres.toFixed(3)} m, mean stretch ${(far / (tri.length / 3) * 100).toFixed(1)} %`);

// --- file ---
const total = charts.reduce((s, c) => s + c.from.length, 0), positionScale = P.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const out = { position: new Int16Array(total * 3), normal: new Int8Array(total * 4), uv: new Uint16Array(total * 2), skinIndex: new Uint8Array(total * 4), skinWeight: new Uint8Array(total * 4), aFist: new Int16Array(total * 3), nFist: new Int8Array(total * 4), index: new Uint16Array(tri.length) };
let at = 0, k = 0;
for (const c of charts) {
  c.from.forEach((v, i) => {
    const o = at + i;
    for (let a = 0; a < 3; a++) { out.position[o * 3 + a] = Math.round(P[v * 3 + a] / positionScale * 32767); out.normal[o * 4 + a] = Math.round(normal[v * 3 + a] * 127); out.aFist[o * 3 + a] = Math.round(fist[v * 3 + a] / fistScale * 32767); }
    for (let a = 0; a < 4; a++) { out.skinIndex[o * 4 + a] = skinIndex[v * 4 + a]; out.skinWeight[o * 4 + a] = skinWeight[v * 4 + a]; out.nFist[o * 4 + a] = nFist[v * 4 + a]; }
    for (let a = 0; a < 2; a++) out.uv[o * 2 + a] = Math.round(c.uv[i * 2 + a] * 65535);
  });
  for (const i of c.tri) out.index[k++] = at + i;
  at += c.from.length;
}
const round = (x) => Math.round(x * 1e6) / 1e6, turn = (x) => Math.round(x * 1e5) / 1e5;
const info = {
  bones: BONES.map((name, b) => ({ name, parent: PARENT[b], matrix: new THREE.Matrix4().compose(OFFSET[b], REST[b], new THREE.Vector3(1, 1, 1)).elements.map(round) })),
  positionScale, fistScale,
  poses: Object.fromEntries(Object.entries(poses).map(([name, p]) => [name, { q: p.q.map((q) => q.toArray().map(turn)), fist: p.fist, t: p.t.map(round) }])),
  atlas: { metres: atlas.metres }, hold: { rim: { radius: TUBE }, lever: { radius: LEVER }, knob: KNOB },
};
const arrays = Object.fromEntries(Object.entries(out).map(([name, array]) => [name, { array, size: { uv: 2, position: 3, aFist: 3, index: 1 }[name] ?? 4, normalized: !['index', 'skinIndex'].includes(name) }]));
const file = encodeSkin({ arrays, info });
decodeSkin(file); // throws before a broken file is written
const files = ['models/glove.bin', 'textures/glove-n.webp', 'textures/glove-m.webp'].map(root);
if (!process.argv.includes('--shape')) {
  const pictures = bake({ charts, P, normal, size: SIZE, surface, shape });
  say('pictures baked');
  writeWebps([{ path: `${files[1]}.new`, rgba: pictures.relief, width: SIZE, height: SIZE, quality: 0.84 }, { path: `${files[2]}.new`, rgba: pictures.mask, width: SIZE, height: SIZE, quality: 0.8 }]);
  renameSync(`${files[1]}.new`, files[1]); renameSync(`${files[2]}.new`, files[2]);
}
// Mesh and pictures belong together: all of them change in one go.
writeFileSync(`${files[0]}.new`, new Uint8Array(file)); renameSync(`${files[0]}.new`, files[0]);
say(`${tri.length / 3} triangles, ${total} corners; ${files.map((p) => `${p.split(/[\\/]/).pop()} ${(readFileSync(p).length / 1024).toFixed(0)} KB`).join(', ')}`);
