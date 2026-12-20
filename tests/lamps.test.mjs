// Openings in the body skin (DESIGNS[id].cuts) and the lamps that sit in them. Geometry only, no canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { Body } = await import('../js/car/shell.js');
const { DESIGNS } = await import('../js/car/designs.js');

const CUT_CARS = Object.keys(DESIGNS).filter((id) => DESIGNS[id].cuts?.length);

/** Edges used by one triangle only, as [[x, y, z], [x, y, z]], over all parts of the left half. */
function openEdges(parts) {
  const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join(' '), seen = new Map();
  for (const g of parts) {
    const p = g.attributes.position, ix = g.index;
    for (let t = 0; t < ix.count; t += 3) {
      const k = [0, 1, 2].map((e) => key(p, ix.getX(t + e)));
      if (new Set(k).size < 3) continue; // no area
      for (let e = 0; e < 3; e++) { const id = [k[e], k[(e + 1) % 3]].sort().join('|'); seen.set(id, (seen.get(id) ?? 0) + 1); }
    }
  }
  return [...seen].filter(([, n]) => n === 1).map(([id]) => id.split('|').map((v) => v.split(' ').map(Number)));
}

test('the Raijin has its lamps, air intakes, number plate and diffuser in real openings', () => {
  assert.ok(CUT_CARS.includes('raijinGt'));
  assert.deepEqual(DESIGNS.raijinGt.cuts.map((c) => c.name), 
    ['head', 'grille', 'mouth', 'sideIntake', 'duct', 'tailOuter', 'tailInner', 'plate', 'valance']);
});

test('the skin around each opening has no crack: the only new open edges are the opening itself', () => {
  for (const id of CUT_CARS) {
    const body = new Body(DESIGNS[id]), plain = new Body({ ...DESIGNS[id], cuts: [] });
    // The left half is open along the centre line anyway, where the mirrored half continues it.
    const aside = (b) => openEdges(b.skin()).filter((e) => !e.every((p) => Math.abs(p[0]) < 1e-4)).length;
    // An opening across the centre line is an open line from one end of the centre line to the other.
    const rims = body.cuts.reduce((n, loop) => n + loop.length - (loop.centre ? 1 : 0), 0);
    // Each extra column splits one edge of the sill.
    const extra = body.columns().length - plain.columns().length;
    assert.equal(aside(body) - aside(plain), rims + extra, `${id}: open edges`);
  }
});

test('the skin leaves the inside of every opening free and faces outwards around it', () => {
  for (const id of CUT_CARS) {
    const body = new Body(DESIGNS[id]), parts = body.skin(), L = body.outline.length;
    for (const loop of body.cuts) {
      const c = [0, 1].map((k) => (Math.min(...loop.map((p) => p[k])) + Math.max(...loop.map((p) => p[k]))) / 2);
      const near = Math.min(...parts.slice(0, 1).map((g) => {
        let best = 1; const uv = g.attributes.uv, ix = g.index;
        for (let t = 0; t < ix.count; t++) { const i = ix.getX(t), [u, v] = body.uvWall(...c); best = Math.min(best, Math.hypot((uv.getX(i) - u) * L, uv.getY(i) - v)); }
        return best;
      }));
      const [, low] = body.uvWall(0, Math.min(...loop.map((p) => p[1]))), [, high] = body.uvWall(0, c[1]);
      assert.ok(near > 0.7 * (high - low), `${id}: skin at the middle of an opening`);
    }
    for (const g of parts.slice(2)) {
      const p = g.attributes.position, n = g.attributes.normal, ix = g.index, at = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
      for (let t = 0; t < ix.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((e) => at(ix.getX(t + e))), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], i = ix.getX(t);
        assert.ok(f[0] * n.getX(i) + f[1] * n.getY(i) + f[2] * n.getZ(i) > -1e-7, `${id}: inverted triangle in a rim`);
      }
    }
  }
});

test('an opening across the centre line starts and ends on it', () => {
  const across = new Body(DESIGNS.raijinGt).cuts.filter((loop) => loop.centre);
  assert.deepEqual(across.map((loop) => loop.name), ['grille', 'mouth', 'plate', 'valance']);
  const body = new Body(DESIGNS.raijinGt), L = body.outline.length;
  for (const loop of across) for (const [s] of [loop[0], loop[loop.length - 1]]) assert.ok(Math.min(Math.abs(s), Math.abs(s - L)) < 1e-6, `${loop.name} ends at s = ${s}`);
});

test('an opening that reaches into the shoulder is refused with a clear message', () => {
  const d = { ...DESIGNS.raijinGt, cuts: [{ rear: true, c: [0.6, 0.9], r: 0.08 }] };
  assert.throws(() => new Body(d).skin(), /reaches into the shoulder/);
});
