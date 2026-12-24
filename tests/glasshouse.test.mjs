// Glasshouse with free window outlines (js/car/glasshouse.js), as the Raijin wears it. Geometry only, no canvas.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const THREE = await import('three');
const { Body } = await import('../js/car/shell.js');
const { buildGlasshouse } = await import('../js/car/glasshouse.js');
const { DESIGNS } = await import('../js/car/designs.js');

const d = DESIGNS.raijinGt, body = new Body(d), cabin = buildGlasshouse(body, d.cabin), V = () => new THREE.Vector3();
const at = (g, i) => V().fromBufferAttribute(g.attributes.position, i);

test('every part has finite points, unit normals, and faces that look the way their normals say', () => {
  for (const name of ['paint', 'trim', 'glass']) {
    const g = cabin[name], n = g.attributes.normal, ix = g.index, m = V(), a = V(), b = V();
    assert.ok(ix.count > 300, name);
    let wrong = 0;
    for (let i = 0; i < n.count; i++) { const l = m.fromBufferAttribute(n, i).length(); assert.ok(Math.abs(l - 1) < 1e-3 && Number.isFinite(at(g, i).lengthSq()), `${name} vertex ${i}`); }
    for (let t = 0; t < ix.count; t += 3) {
      const p = at(g, ix.getX(t)); a.subVectors(at(g, ix.getX(t + 1)), p); b.subVectors(at(g, ix.getX(t + 2)), p); a.cross(b);
      if (a.length() > 1e-8 && a.normalize().dot(m.fromBufferAttribute(n, ix.getX(t))) < -0.2) wrong++;
    }
    assert.equal(wrong, 0, `${name}: faces turned over`);
  }
});

test('the painted skin has three windows per half and no other hole', () => {
  const g = cabin.paint, ix = g.index, points = [], seen = new Map();
  // The same point from two ways of reckoning differs in the last digits.
  const key = Array.from({ length: g.attributes.position.count }, (_, i) => { const p = at(g, i), k = points.findIndex((q) => q.distanceToSquared(p) < 1e-9); return k < 0 ? points.push(p) - 1 : k; });
  for (let t = 0; t < ix.count; t += 3) {
    const k = [0, 1, 2].map((e) => key[ix.getX(t + e)]);
    if (new Set(k).size === 3) for (let e = 0; e < 3; e++) { const id = [k[e], k[(e + 1) % 3]].sort().join('|'); seen.set(id, (seen.get(id) ?? 0) + 1); }
  }
  const up = new Map(), top = (k) => { while (up.has(k)) k = up.get(k); return k; }, ends = new Set();
  for (const [id, n] of seen) {
    const [a, b] = id.split('|');
    if (n !== 1 || [a, b].every((k) => Math.abs(points[k].x) < 1e-4)) continue; // the other half goes on at the centre line
    ends.add(a).add(b);
    if (top(a) !== top(b)) up.set(top(a), top(b));
  }
  // The foot on the body, and the inner edge of the painted lip around each of the three windows.
  assert.equal(new Set([...ends].map(top)).size, 4);
});

test('glass lies a few mm behind the skin, never in front of it', () => {
  const g = cabin.glass, p = V();
  for (let i = 0; i < g.attributes.position.count; i += 7) {
    at(g, i, p);
    const y = cabin.roofAt(at(g, i).x, at(g, i).z);
    assert.ok(at(g, i).y < y - 0.02, 'under the roof');
  }
});

test('windows, pillars and post are told in columns from the front to the rear', () => {
  const { windows: [door, quarter], pillarA, columns, sideColumn } = cabin;
  assert.ok(pillarA[0] > 0 && pillarA[0] < pillarA[1] && pillarA[1] <= door[0] + 1e-9);
  assert.ok(door[0] < sideColumn && sideColumn < door[1] && door[1] < quarter[0] && quarter[0] < quarter[1] && quarter[1] < columns);
  const wide = cabin.point(quarter[0], 0.5, V()).distanceTo(cabin.point(door[1], 0.5, V()));
  assert.ok(wide > 0.05 && wide < 0.13, `post ${wide.toFixed(3)} m wide`);
  // Mirrored columns are the right side.
  const l = cabin.point(sideColumn, 0.4, V()), r = cabin.point(-sideColumn, 0.4, V());
  assert.ok(Math.abs(l.x + r.x) < 1e-9 && l.y === r.y && l.z === r.z);
});

test('an opening that reaches into the roof edge is refused with a clear message', () => {
  const c = { ...d.cabin, openings: { ...d.cabin.openings, screen: { ...d.cabin.openings.screen, hi: 0.999 } } };
  assert.throws(() => buildGlasshouse(body, c), /reaches into the edge of the roof/);
});
