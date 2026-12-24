import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSkin, encodeSkin } from '../js/car/skinFile.js';
import { smin, surfaceNets } from '../dev/hands/mesher.mjs';

test('a skin file gives back its arrays and its info', () => {
  const file = encodeSkin({ arrays: {
    position: { array: new Int16Array([1, -2, 3, 4, 5, -6, 7]), size: 3, normalized: true }, index: { array: new Uint16Array([0, 1, 2]), size: 1 },
    normal: { array: new Float32Array([0.5, 1]), size: 1 },
  }, info: { bones: ['Händ'] } });
  const { arrays, info } = decodeSkin(file);
  assert.deepEqual([...arrays.position.array], [1, -2, 3, 4, 5, -6, 7]);
  assert.equal(arrays.position.size, 3);
  assert.equal(arrays.position.normalized, true);
  assert.deepEqual([...arrays.index.array], [0, 1, 2]);
  assert.deepEqual([...arrays.normal.array], [0.5, 1]);
  assert.deepEqual(info, { bones: ['Händ'] });
});

test('a cut file throws instead of giving half a hand', () => {
  const file = encodeSkin({ arrays: { a: { array: new Float32Array(100), size: 1 } } });
  assert.throws(() => decodeSkin(file.slice(0, 300)));
  assert.throws(() => decodeSkin(file.slice(0, 10)));
});

test('surface nets: closed, on the surface, facing outward', () => {
  const ball = (x, y, z, cx) => Math.hypot(x - cx, y, z) - 0.02, f = (x, y, z) => smin(ball(x, y, z, 0), ball(x, y, z, 0.025), 0.01);
  const { position: p, normal: n, index } = surfaceNets(f, { min: [-0.03, -0.03, -0.03], max: [0.055, 0.03, 0.03], cell: 0.002 });
  const edges = new Map();
  let volume = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index[t + k]), v = [a, b, c].map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    volume += (v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])) / 6;
    for (const [i, j] of [[a, b], [b, c], [c, a]]) edges.set(`${i},${j}`, (edges.get(`${i},${j}`) ?? 0) + 1);
  }
  for (const [e, count] of edges) { assert.equal(count, 1); assert.ok(edges.has(e.split(',').reverse().join(','))); }
  assert.ok(volume > 4.5e-5 && volume < 6.7e-5, `volume ${volume}`);
  for (let i = 0; i < p.length; i += 3) {
    assert.ok(Math.abs(f(p[i], p[i + 1], p[i + 2])) < 2e-4);
    assert.ok(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-3);
  }
});
