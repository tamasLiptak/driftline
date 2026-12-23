// Tire marks (js/fx/skidmarks.js): ink against slip and load, soft ends, and the ring buffer that uploads changed quads only.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
// The drawn stand-in of the asphalt needs a canvas; nothing here looks at its pixels.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ fillRect() {}, putImageData() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) };
const THREE = await import('three');
const { createSkidmarks, inkOf, kindOf, KIND, CAP } = await import('../js/fx/skidmarks.js');

const make = (wheels = 1) => {
  const scene = new THREE.Scene(), skid = createSkidmarks(scene, wheels), g = scene.children[0].geometry;
  return { skid, g, mark: g.attributes.aMark, pos: g.attributes.position, scene };
};
/** Roll wheel w along x from a to b in small steps, on flat ground. */
const roll = (skid, a, b, ink, { w = 0, step = 0.1, z = 0, kind = KIND.rubber } = {}) => { for (let x = a; x <= b + 1e-6; x += step) skid.mark(w, x, 0, z, 0, 1, 0, 0.25, ink, kind, 2); };
const inkAt = (mark, q) => [mark.getY(q * 4), mark.getY(q * 4 + 2)];
/** What three.js does after an upload. */
const uploaded = (g) => { for (const a of Object.values(g.attributes)) a.clearUpdateRanges(); };
const ranges = (a) => a.updateRanges.map((r) => [r.start / a.itemSize / 4, r.count / a.itemSize / 4]);

test('ink: nothing when gripping, a trace in a small correction, clear in a drift', () => {
  for (const s of ['asphalt', 'curb']) {
    assert.equal(inkOf(s, 0.03, 1, 20), 0);
    const small = inkOf(s, 0.2, 1, 20), drift = inkOf(s, 0.8, 1, 20);
    assert.ok(small > 0.01 && small < 0.15, `small ${small}`);
    assert.ok(drift > 0.6 && drift <= 1, `drift ${drift}`);
  }
});

test('ink: grows with slip and with load, never over 1, none in the air or standing', () => {
  let last = -1;
  for (let s = 0; s <= 1.001; s += 0.05) { const i = inkOf('asphalt', s, 1, 20); assert.ok(i >= last && i <= 1); last = i; }
  last = -1;
  for (let l = 0; l <= 1.6; l += 0.1) { const i = inkOf('asphalt', 0.7, l, 20); assert.ok(i >= last && i <= 1); last = i; }
  assert.ok(inkOf('asphalt', 0.7, 1.4, 20) > 1.3 * inkOf('asphalt', 0.7, 0.5, 20), 'the loaded wheel draws darker');
  assert.equal(inkOf('asphalt', 1, 0, 20), 0);
  assert.equal(inkOf('asphalt', 1, 1, 0.2), 0);
});

test('ink: no rubber on a wet road, little on a damp one, ruts on soft ground', () => {
  assert.ok(inkOf('damp', 0.8, 1, 20) < 0.5 * inkOf('asphalt', 0.8, 1, 20));
  assert.equal(kindOf('damp'), KIND.rubber);
  for (const s of ['wet', 'puddle']) assert.equal(kindOf(s), KIND.water);
  for (const s of ['grass', 'gravel']) { assert.equal(kindOf(s), KIND.soil); assert.ok(inkOf(s, 0, 1, 10) > 0.1); }
});

test('a mark swells over the first metre and thins out after the last', () => {
  const { skid, mark } = make();
  roll(skid, 0, 5, 0.8);
  roll(skid, 5.1, 12, 0);
  assert.equal(inkAt(mark, 0)[0], 0, 'starts at nothing');
  assert.ok(inkAt(mark, 0)[1] < 0.5, 'does not start hard');
  let peak = 0, n = 0;
  while (mark.getY(n * 4 + 2) > 0) n++;
  for (let q = 0; q < n; q++) {
    const [a, b] = inkAt(mark, q);
    peak = Math.max(peak, b);
    if (q) assert.equal(a, inkAt(mark, q - 1)[1], 'no step between two pieces');
    assert.ok(Math.abs(a - b) < 0.45, `jump ${a} -> ${b}`);
  }
  assert.ok(peak > 0.7);
  assert.equal(mark.getY(n * 4 + 2), 0, 'ends at nothing');
  const end = mark.count && scan(mark);
  assert.ok(end > 5.5 / 0.4 && end < 9 / 0.15, `${end} pieces: about 6 to 9 m`);
  skid.dispose();
  function scan(m) { let k = 0; for (let q = 0; q < 60; q++) if (m.getY(q * 4) > 0 || m.getY(q * 4 + 2) > 0) k = q + 1; return k; }
});

test('pieces join: the end edge of one is the start edge of the next', () => {
  const { skid, pos } = make();
  for (let k = 0; k < 60; k++) skid.mark(0, 10 * Math.sin(k / 20), 0, 10 * Math.cos(k / 20), 0, 1, 0, 0.25, 0.8, KIND.rubber, 2);
  for (let q = 1; q < 8; q++) for (let c = 0; c < 6; c++) assert.equal(pos.array[q * 12 + c], pos.array[(q - 1) * 12 + 6 + c]);
  skid.dispose();
});

test('lift, a jump and a change of ground end the strip at once', () => {
  for (const cut of [(s) => s.lift(0), (s) => s.mark(0, 50, 0, 0, 0, 1, 0, 0.25, 0.8, KIND.rubber, 2), (s) => s.mark(0, 3.1, 0, 0, 0, 1, 0, 0.25, 0.8, KIND.soil, 2)]) {
    const { skid, g, mark } = make();
    roll(skid, 0, 3, 0.8);
    cut(skid);
    skid.update(0.01);
    const used = g.drawRange.count / 6;
    assert.equal(mark.getY((used - 1) * 4 + 2), 0);
    assert.equal(mark.getY((used - 1) * 4 + 3), 0);
    skid.dispose();
  }
});

test('upload: only changed quads, summed up until three.js has taken them', () => {
  const { skid, g, pos, mark } = make();
  roll(skid, 0, 4, 0.8);
  skid.update(0.01);
  const first = g.drawRange.count / 6;
  assert.deepEqual(ranges(pos), [[0, first]]);
  roll(skid, 4.1, 6, 0.8);
  skid.update(0.01);                                  // two updates before one upload
  const second = g.drawRange.count / 6;
  assert.deepEqual(ranges(pos), [[0, second]]);
  uploaded(g);
  roll(skid, 6.1, 7, 0.8);
  skid.update(0.01);
  const third = g.drawRange.count / 6;
  assert.ok(third > second);
  for (const a of [pos, mark]) assert.deepEqual(ranges(a), [[second, third - second]]);
  uploaded(g);
  skid.update(0.01);
  assert.deepEqual(ranges(pos), [], 'nothing new, nothing uploaded');
  skid.dispose();
});

test('ring: past the end it starts over in two short ranges and stays in the buffer', () => {
  const { skid, g, pos } = make();
  let x = 0;
  const upTo = (n) => { while (skid.written < n) skid.mark(0, x += 0.5, 0, 0, 0, 1, 0, 0.25, 0.8, KIND.rubber, 2); };
  upTo(CAP - 3);
  skid.update(0.01);
  uploaded(g);
  upTo(CAP + 4);
  skid.update(0.01);
  assert.equal(g.drawRange.count, CAP * 6, 'the whole ring is drawn');
  assert.deepEqual(ranges(pos), [[CAP - 3, 3], [0, 4]]);
  uploaded(g);
  upTo(CAP + 6);
  skid.update(0.01);
  assert.deepEqual(ranges(pos), [[4, 2]]);
  uploaded(g);
  // More than a full round between two uploads: everything, once.
  upTo(3 * CAP);
  skid.update(0.01);
  assert.deepEqual(ranges(pos), [[0, CAP]]);
  skid.dispose();
});

test('ring: a strip whose last piece was overwritten does not touch the new one', () => {
  const { skid, mark } = make(2);
  roll(skid, 0, 3, 0.8, { w: 1 });
  let x = 0;
  while (skid.written < CAP + 30) skid.mark(0, x += 0.5, 0, 5, 0, 1, 0, 0.25, 0.8, KIND.rubber, 2);
  const before = mark.array.slice();
  skid.lift(1);
  assert.deepEqual(mark.array, before);
  skid.dispose();
});

test('clear: nothing drawn, the next strip starts fresh', () => {
  const { skid, g, pos } = make();
  roll(skid, 0, 4, 0.8);
  skid.update(0.01);
  skid.clear();
  assert.equal(g.drawRange.count, 0);
  roll(skid, 100, 102, 0.8);
  skid.update(0.01);
  assert.ok(g.drawRange.count > 0 && Math.min(...pos.array.slice(0, g.drawRange.count / 6 * 12).filter((_, i) => i % 3 === 0)) >= 99.9);
  skid.dispose();
});
