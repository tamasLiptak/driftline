// The glove file made by dev/hands/glove.mjs: whole, within its limits, and in every grip the fingers touch what they hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import './helpers/three.mjs';
import { decodeSkin } from '../js/car/skinFile.js';

const THREE = await import('three');
const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const raw = readFileSync(path('models/glove.bin')), { arrays, info } = decodeSkin(new Uint8Array(raw).buffer);
const count = arrays.position.array.length / 3, index = arrays.index.array;
const at = (v) => [0, 1, 2].map((a) => arrays.position.array[v * 3 + a] / 32767 * info.positionScale);

/** Every corner in a pose, skinned as the shader does it. */
function posed(name) {
  const { q, fist, t } = info.poses[name], world = [], rest = [];
  info.bones.forEach((b, i) => {
    const local = new THREE.Matrix4().fromArray(b.matrix), p = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    local.decompose(p, r, s);
    const turned = new THREE.Matrix4().compose(i ? p : new THREE.Vector3(...t), new THREE.Quaternion(...q[i]), s);
    rest.push(b.parent < 0 ? local : rest[b.parent].clone().multiply(local));
    world.push(b.parent < 0 ? turned : world[b.parent].clone().multiply(turned));
  });
  const move = world.map((m, i) => m.multiply(rest[i].clone().invert()));
  return Array.from({ length: count }, (_, v) => {
    const p = new THREE.Vector3(...at(v).map((x, a) => x + arrays.aFist.array[v * 3 + a] / 32767 * info.fistScale * fist)), out = new THREE.Vector3(), part = new THREE.Vector3();
    for (let i = 0; i < 4; i++) { const w = arrays.skinWeight.array[v * 4 + i] / 255; if (w) out.addScaledVector(part.copy(p).applyMatrix4(move[arrays.skinIndex.array[v * 4 + i]]), w); }
    return out;
  });
}
/** Finger that moves a corner most (0 index .. 3 little, 4 thumb), -1 for the hand. */
const owner = Array.from({ length: count }, (_, v) => {
  const w = new Float64Array(6);
  for (let i = 0; i < 4; i++) { const b = arrays.skinIndex.array[v * 4 + i]; w[b ? 1 + Math.floor((b - 1) / 3) : 0] += arrays.skinWeight.array[v * 4 + i]; }
  return w.indexOf(Math.max(...w)) - 1;
});

test('files stay within their limits', () => {
  assert.ok(index.length / 3 <= 16000, `${index.length / 3} triangles`);
  assert.ok(raw.length <= 280 * 1024, `${raw.length} bytes`);
  const pictures = ['textures/glove-n.webp', 'textures/glove-m.webp'].map((p) => statSync(path(p)).size);
  assert.ok(pictures[0] + pictures[1] <= 200 * 1024, `${pictures} bytes`);
});

test('the bones are those of the interface, and all turns are unit quaternions', () => {
  assert.deepEqual(info.bones.map((b) => b.name), ['hand', ...['index', 'middle', 'ring', 'little', 'thumb'].flatMap((f) => [0, 1, 2].map((k) => f + k))]);
  info.bones.forEach((b, i) => assert.ok(b.parent < i && b.matrix.length === 16));
  assert.deepEqual(Object.keys(info.poses).sort(), ['button', 'knob', 'lever', 'loose', 'open', 'relaxed', 'rim', 'rimTop', 'tee']);
  for (const [name, p] of Object.entries(info.poses)) {
    assert.equal(p.q.length, 16, name);
    for (const q of p.q) assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-4, name);
    assert.ok(p.fist >= 0 && p.fist <= 1);
    assert.ok(p.t.length === 3 && Math.hypot(...p.t) < 0.03, name);
  }
});

test('the surface is closed: every edge has one triangle on each side', () => {
  const key = (v) => at(v).join(), edges = new Map();
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = key(index[i + k]), b = key(index[i + (k + 1) % 3]), e = a < b ? `${a}|${b}` : `${b}|${a}`, n = edges.get(e) ?? [0, 0];
    n[a < b ? 0 : 1]++;
    edges.set(e, n);
  }
  const bad = [...edges.values()].filter(([a, b]) => a !== 1 || b !== 1).length;
  assert.equal(bad, 0, `${bad} open or crowded edges of ${edges.size}`);
});

test('weights sum to 255 and point to bones, normals have length 1', () => {
  for (let v = 0; v < count; v++) {
    let sum = 0;
    for (let i = 0; i < 4; i++) { sum += arrays.skinWeight.array[v * 4 + i]; assert.ok(arrays.skinIndex.array[v * 4 + i] < 16); }
    assert.equal(sum, 255);
    for (const n of [arrays.normal, arrays.nFist]) assert.ok(Math.abs(Math.hypot(...n.array.subarray(v * 4, v * 4 + 3)) / 127 - 1) < 0.03);
  }
});

test('the picture lies on the glove without folds and to one scale', () => {
  let turned = 0, off = 0, used = 0;
  const uv = (v) => [arrays.uv.array[v * 2] / 65535, arrays.uv.array[v * 2 + 1] / 65535];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => uv(index[i + k])), area = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2 * info.atlas.metres ** 2;
    const [p, q, r] = [0, 1, 2].map((k) => new THREE.Vector3(...at(index[i + k]))), real = q.sub(p).cross(r.sub(p)).length() / 2;
    if (p.z > 0.1) continue; // the cuff, under the sleeve
    if (area <= 0) turned++;
    if (Math.abs(area / real - 1) > 0.5) off++;
    used += real;
  }
  assert.ok(turned <= 5, `${turned} triangles turned over or flat`);
  assert.ok(off / (index.length / 3) < 0.02, `${off} triangles far from the common scale`);
  assert.ok(used > 0.03 && used < 0.07, `${used} m2`);
});

/** Distance to the steering wheel's rim: a circle of 0.17 m through the origin, its plane turned about x (deg) as js/car/cockpit.js puts the hand. */
function rim(turn) {
  const R = 0.17, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
  return (p) => Math.hypot(Math.hypot(p.x, R + p.y * c - p.z * s) - R, p.y * s + p.z * c) - info.hold.rim.radius;
}
/** Nearest corner of index, middle, ring, little finger, thumb and palm, in mm. */
function nearest(name, hold) {
  const least = Array(6).fill(1);
  posed(name).forEach((x, v) => { const f = owner[v] < 0 ? 5 : owner[v]; least[f] = Math.min(least[f], hold(x)); });
  return least.map((d) => +(d * 1000).toFixed(2));
}

test('the whole hand lies on the round rim and does not sink in, at 9 and 10 o\'clock and with rimTop at 12', () => {
  // The right hand is the mirror image, and so is the circle.
  for (const [name, turn] of [['rim', 2], ['rim', 9], ['rimTop', 29], ['rimTop', 34]]) {
    const mm = nearest(name, rim(turn)), say = `${name}, turn ${turn}: ${mm} mm (index, middle, ring, little, thumb, palm)`;
    for (const d of mm) assert.ok(d < 1 && d > -1.5, say);
  }
});

test('half open, no finger touches the rim, and none is far from it', () => {
  for (const mm of [nearest('loose', rim(6))]) for (const d of mm.slice(0, 5)) assert.ok(d > 1 && d < 14, `${mm} mm`);
});

test('hands on lever and gear knob touch them and do not sink in', () => {
  const { lever, knob } = info.hold, ball = new THREE.Vector3(...knob.centre);
  for (const [name, hold] of [['lever', (p) => Math.hypot(p.y, p.z) - lever.radius], ['knob', (p) => p.distanceTo(ball) - knob.radius]]) {
    const mm = nearest(name, hold), say = `${name}: ${mm} mm (index, middle, ring, little, thumb, palm)`;
    for (const d of mm.slice(0, 4)) assert.ok(d < 1 && d > -1.8, say);
    assert.ok(mm[4] > -1.8 && mm[4] < 3 && mm[5] > -1.8 && mm[5] < 1.5, say);
  }
});
