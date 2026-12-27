// Broken rock beside the mountain roads (rockwork.js) and the falls (cascade.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const { breakUp, craggy } = await import('../js/world/expressway/rockwork.js'), { curtain, rockBowl } = await import('../js/world/expressway/cascade.js');

test('craggy: stays within a few metres and never jumps', () => {
  for (let i = 0; i < 4000; i++) { const x = i * 1.7, y = (i * 0.37) % 90, z = i * -0.9, h = craggy(x, y, z); assert.ok(h > -4 && h < 5, `${h}`); assert.ok(Math.abs(craggy(x + 0.02, y, z) - h) < 0.35); }
});
test('breakUp: small triangles, no holes between them, the rim of the piece stays closed', () => {
  // A wall of two triangles, 12 m wide and 16 m high, all rock.
  const m = { pos: [0, 0, 0, 12, 0, 0, 12, 16, 3, 0, 16, 3], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2, 0, 2, 3], much: [1, 1, 1, 1], more: [] };
  breakUp(m, 0, 0, 1.5); assert.ok(m.idx.length > 300); assert.ok(m.pos.every(Number.isFinite)); assert.equal(m.pos.length, m.nrm.length);
  const edges = new Map(); for (let i = 0; i < m.idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = m.idx[i + a], q = m.idx[i + b], k = p < q ? `${p},${q}` : `${q},${p}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
  const once = [...edges.values()].filter((n) => n === 1).length; assert.ok([...edges.values()].every((n) => n <= 2)); assert.ok(once >= 56 / 1.5 && once < 120, `${once} open edges`);
});
test('falls: water and bowl have sound shapes', () => {
  const at = (b, t, out) => [b, 40 - 40 * t, out], w = curtain(at, { high: 40, wide: 6, arms: [[5, 0.2, 2]] }), r = rockBowl({ at: (a, b) => [a, b], r: 12, lean: 6, bottom: 0, lip: 40, open: 1.9, water: 6 });
  for (const g of [w, r]) { assert.ok(g.index.count > 300); const n = g.attributes.position.count; for (const a of Object.values(g.attributes)) { assert.equal(a.count, n); assert.ok(a.array.every(Number.isFinite)); } assert.ok(Math.max(...g.index.array) < n); }
});
