// The five sections of the pass and what the roadside planner plants in them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { planRoadside } from '../js/world/roadsidePlan.js';
import { SECTIONS, VIEWS, sectionMix, pickSpecies, inView } from '../js/world/passSections.js';

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'kurogane-pass'));
const trees = planRoadside(track, 'medium').filter((i) => i.kind === 'treeNear');

test('section weights: sum 1 everywhere, soft borders, each section reaches 1', () => {
  let last = sectionMix(0);
  const top = {};
  for (let d = 0; d <= track.length; d++) {
    const m = sectionMix(d);
    assert.ok(Math.abs(Object.values(m).reduce((a, v) => a + v, 0) - 1) < 1e-9, `sum at ${d}`);
    for (const { id } of SECTIONS) {
      assert.ok(Math.abs(m[id] - last[id]) <= 0.02, `${id} jumps at ${d}`);
      top[id] = Math.max(top[id] ?? 0, m[id]);
    }
    last = m;
  }
  for (const { id } of SECTIONS) assert.ok(top[id] > 0.999, id);
  assert.equal(SECTIONS[0].from, 0);
  assert.ok(sectionMix(1e5).village === 1 && sectionMix(-50).cedar === 1);
});

test('near trees: every section has its own mix', () => {
  const share = (id) => {
    const s = SECTIONS.find((x) => x.id === id), list = trees.filter((t) => t.dist > s.from + 45 && t.dist < s.to - 45), n = {};
    for (const t of list) n[t.species] = (n[t.species] ?? 0) + 1 / list.length;
    assert.ok(list.length > 25, `${id}: ${list.length} trees`);
    return n;
  };
  assert.ok(share('cedar').cedar > 0.5);
  assert.ok(!share('cedar').cherry);
  assert.ok(share('bamboo').bamboo > 0.5);
  assert.ok(share('cherry').cherry > 0.5 && share('cherry').cherry < 0.95, 'mixed with other trees');
  const b = share('blossom');
  assert.ok(Object.keys(b).length >= 3 && b.cherry >= 0.1 && b.cherry <= 0.35, JSON.stringify(b));
  assert.ok(Object.keys(share('village')).length >= 3);
});

test('near trees: branches reach over the road in the cherry tunnel, on both sides', () => {
  const s = SECTIONS.find((x) => x.id === 'cherry');
  for (const side of [1, -1]) assert.ok(trees.filter((t) => t.side === side && t.overhang && t.species === 'cherry' && t.dist > s.from && t.dist < s.to).length > 25);
  assert.ok(trees.every((t) => typeof t.overhang === 'boolean'));
});

test('views: two gaps on the valley side without trees', () => {
  assert.equal(VIEWS.length, 2);
  for (const v of VIEWS) {
    assert.ok(v.length >= 30);
    assert.ok(inView(v.dist, v.side) && !inView(v.dist, -v.side) && !inView(v.dist + v.length, v.side));
  }
  for (const t of trees) assert.ok(!inView(t.dist, t.side), `tree in the view at ${t.dist}`);
});

test('pickSpecies follows the weights', () => {
  assert.equal(pickSpecies(300, 0), 'cedar');
  for (let d = 0; d < 4800; d += 37) for (const r of [0, 0.5, 0.999999]) assert.ok(['cedar', 'broadleaf', 'maple', 'cherry', 'bamboo'].includes(pickSpecies(d, r)));
});
