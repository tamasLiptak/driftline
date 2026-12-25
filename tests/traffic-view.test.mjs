// The vehicles of the expressway as drawn: their size fits the boxes of the contact, wheels turn, lamps sit at both ends.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { KINDS } = await import('../js/game/traffic.js');
const { trafficShapes, LAMPS_AT } = await import('../js/world/expressway/carShapes.js');

test('every shape is as large as its box, has wheels, and is light from afar', () => {
  const shapes = trafficShapes();
  assert.deepEqual(Object.keys(shapes).sort(), Object.keys(KINDS).sort());
  for (const [kind, list] of Object.entries(shapes)) for (const [near, far] of list) for (const g of [near, far]) {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox, k = KINDS[kind];
    assert.ok(Math.abs(max.z - min.z - k.length) < 0.45, `${kind} length ${max.z - min.z}`);
    assert.ok(Math.abs(max.z + min.z) < 0.3, `${kind} middle ${(max.z + min.z) / 2}`);
    assert.ok(max.x - min.x > k.width - 0.15 && max.x - min.x < k.width + 0.9, `${kind} width ${max.x - min.x}`); // mirrors stand out
    assert.ok(Math.abs(max.y - k.height) < 0.3 && min.y > -0.1, `${kind} height ${max.y}`);
    for (const name of ['position', 'normal', 'uv', 'aWheel']) { const a = g.attributes[name]; assert.ok(a, `${kind} ${name}`); for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) assert.fail(`${kind} ${name} ${i}`); }
    assert.ok(g.attributes.aWheel.array.some((v) => v !== 0), `${kind}: wheels`);
    assert.ok(g.index.count / 3 < (g === near ? 9000 : 2000), `${kind}: ${g.index.count / 3} triangles`);
  }
});

test('the lamps lie at the ends of the body, within its width', () => {
  assert.deepEqual(Object.keys(LAMPS_AT).sort(), Object.keys(KINDS).sort());
  for (const [kind, [high, half, front, rear]] of Object.entries(LAMPS_AT)) {
    const k = KINDS[kind];
    assert.ok(high > 0.4 && high < 1.1 && half < k.width / 2, kind);
    for (const at of [front, rear]) assert.ok(Math.abs(at - k.length / 2) < 0.35, `${kind}: lamp at ${at}`);
  }
});
