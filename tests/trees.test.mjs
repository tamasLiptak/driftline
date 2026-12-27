// Trees of the pass: shapes per species (trees.js), wind (foliage.js) and which detail is drawn where (treeField.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const { SPECIES, SHAPES, DETAILS, TRIANGLES, growTree } = await import('../js/world/trees.js');
const { wind, setWind, stepWind } = await import('../js/world/foliage.js');
const { detailAt } = await import('../js/world/treeField.js');

const all = SPECIES.flatMap((s) => SHAPES[s].map((o, i) => ({ name: `${s} ${i}`, s, i, o })));

test('trees: attributes, triangle limits per detail, same tree every time', () => {
  for (const { name, s, i } of all) {
    for (const detail of DETAILS) {
      const { geometry: g } = growTree(s, i, detail), n = g.attributes.position.count;
      for (const [a, size] of [['normal', 3], ['uv', 2], ['aBark', 2], ['aTree', 3]]) {
        assert.equal(g.attributes[a].count, n, `${name} ${detail} ${a}`);
        assert.equal(g.attributes[a].itemSize, size);
        assert.ok(g.attributes[a].array.every(Number.isFinite), `${name} ${detail} ${a} finite`);
      }
      const tris = g.index.count / 3;
      assert.ok(tris <= TRIANGLES[detail] && tris > TRIANGLES[detail] * 0.1, `${name} ${detail}: ${tris} triangles`);
      assert.deepEqual(growTree(s, i, detail, true).geometry.attributes.position.array.slice(0, 300), g.attributes.position.array.slice(0, 300));
    }
  }
});

/** Distance of a point from a bent line. */
function off(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], d = pts[i].map((v, k) => v - a[k]), t = Math.min(1, Math.max(0, d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 1e-9)));
    best = Math.min(best, Math.hypot(...d.map((v, k) => a[k] + v * t - p[k])));
  }
  return best;
}

test('trees: every leaf card starts on a branch, nothing floats', () => {
  for (const { name, s, i } of all) {
    const { twigs, branches } = growTree(s, i, 'near');
    assert.ok(twigs.length > 100, `${name}: ${twigs.length} twigs`);
    for (const t of twigs) assert.ok(branches.some((b) => off(t.p, b.pts) < (s === 'pine' ? 0.4 : 0.05)), `${name}: a twig hangs in the air`);
    for (const b of branches.slice(1)) if (b.level) assert.ok(branches.some((c) => c !== b && off(b.pts[0], c.pts) < 0.05), `${name}: a branch hangs in the air`);
  }
});

test('trees: the foot does not sway, the top does; uv stay inside one atlas cell', () => {
  for (const { name, s, i } of all) {
    const g = growTree(s, i, 'near').geometry, p = g.attributes.position, t = g.attributes.aTree;
    let top = 0;
    for (let k = 0; k < p.count; k++) {
      if (p.getY(k) < 0.3) assert.ok(t.getX(k) < 0.01, `${name}: foot sways`);
      assert.ok(t.getX(k) >= 0 && t.getX(k) <= 1.01 && t.getY(k) > 0.1 && t.getY(k) <= 1);
      top = Math.max(top, t.getX(k));
    }
    assert.ok(top > 0.2, name);
  }
});

test('trees: nothing of a crown hangs lower than 5.3 m toward the road (local -z)', () => {
  for (const { name, s, i, o } of all) if (!o.free) for (const detail of ['near', 'mid', 'far']) { // free ones stand clear of roads: mountain-wild.test.mjs
    const p = growTree(s, i, detail).geometry.attributes.position;
    let reach = 0;
    for (let k = 0; k < p.count; k++) {
      if (p.getZ(k) < -1.25) assert.ok(p.getY(k) > 5.3, `${name} ${detail}: ${p.getY(k).toFixed(2)} m at ${p.getZ(k).toFixed(1)}`);
      reach = Math.min(reach, p.getZ(k));
    }
    if (o.overhang && detail === 'near') assert.ok(reach < -5, `${name} reaches ${reach}`);
  }
});

test('trees: cherry, broadleaf and maple have a shape that leans over the road', () => {
  for (const s of ['cherry', 'broadleaf', 'maple']) assert.ok(SHAPES[s].some((o) => o.overhang) && SHAPES[s].some((o) => !o.overhang), s);
});

test('wind: stands still at dt 0, runs on otherwise, never far from zero', () => {
  setWind(0.5);
  stepWind(0.1);
  const t = wind.time.value;
  stepWind(0);
  assert.equal(wind.time.value, t);
  stepWind(0.02);
  assert.ok(wind.time.value > t);
  setWind(3); assert.ok(wind.strength.value <= 1);
  setWind(undefined); assert.ok(wind.strength.value > 0 && wind.strength.value < 0.3, 'a light breeze in clear weather');
});

test('detail by distance, with hysteresis', () => {
  const at = [40, 110, 230, 900];
  assert.deepEqual([10, 80, 200, 500, 1000].map((d) => detailAt(d, at, -1)), [0, 1, 2, 3, 4]);
  assert.equal(detailAt(42, at, 0), 0, 'stays near a little longer');
  assert.equal(detailAt(42, at, 1), 1);
  assert.equal(detailAt(60, at, 0), 1);
});

test('near trees cast their shadow with the wood and a part of the leaves only', () => {
  for (const species of SPECIES) {
    const { geometry: g } = growTree(species, 0, 'near'), { shadowCount } = g.userData, leaf = g.getAttribute('aTree');
    let wood = 0, leaves = 0, all = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const isLeaf = leaf.getZ(g.index.getX(i)) === 1;
      if (isLeaf) all++;
      if (i < shadowCount) { if (isLeaf) leaves++; else wood++; } else assert.ok(isLeaf, 'all of the wood casts');
    }
    assert.ok(wood > 0 && leaves / all > 0.35 && leaves / all < 0.55, `${species}: ${leaves} of ${all}`);
  }
});
