// Roadside plan of the pass (pure JS) and the scenery quality per track kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { planRoadside, SOLID_KINDS, VARIANTS } from '../js/world/roadsidePlan.js';
import { sceneryQuality } from '../js/world/quality.js';

const track = buildTrack(ALL_TRACKS.find((d) => d.id === 'kurogane-pass'));
const plan = planRoadside(track, 'medium');
const KINDS = ['rock', 'retaining', 'gutter', 'undergrowth', 'delineator', 'chevron', 'warning', 'kmpost', 'pole', 'treeNear'];

/** Does segment a-b cross wall w? */
function crosses(ax, az, bx, bz, w) {
  const rx = bx - ax, rz = bz - az, sx = w.x2 - w.x1, sz = w.z2 - w.z1;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return false;
  const qx = w.x1 - ax, qz = w.z1 - az;
  const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
  return t >= 0 && t <= 1 && u >= -1e-9 && u <= 1 + 1e-9;
}

test('planRoadside is deterministic', () => {
  assert.deepEqual(planRoadside(track, 'medium'), plan);
});

test('every item is well formed and every kind is used', () => {
  const seen = new Set();
  for (const it of plan) {
    assert.ok(KINDS.includes(it.kind), it.kind);
    for (const k of ['x', 'y', 'z', 'yaw', 'scale']) assert.ok(Number.isFinite(it[k]), `${it.kind}.${k}`);
    assert.ok(Number.isInteger(it.variant) && it.variant >= 0 && it.variant < VARIANTS[it.kind], `${it.kind} variant ${it.variant}`);
    assert.ok(it.scale > 0.3 && it.scale < 3);
    seen.add(it.kind);
  }
  for (const k of KINDS) assert.ok(seen.has(k), `no ${k}`);
  assert.ok(plan.length > 3000, `items ${plan.length}`);
});

test('nothing solid on the road or in front of a wall', () => {
  const runoff = track.def.runoff;
  const near = [];
  for (const it of plan) {
    if (!SOLID_KINDS.has(it.kind)) continue;
    const p = track.project(it.x, it.z);
    const road = track.points[p.index];
    assert.ok(Math.abs(p.lateral) >= road.width / 2 + runoff, `${it.kind} at ${p.dist.toFixed(0)}: lateral ${p.lateral.toFixed(2)}`);
    // The straight line back to the nearest road point crosses a wall.
    const s = Math.sign(p.lateral), bx = road.x + road.nx * s * road.width / 2, bz = road.z + road.nz * s * road.width / 2;
    track.wallsNear((it.x + bx) / 2, (it.z + bz) / 2, Math.hypot(it.x - bx, it.z - bz) / 2 + 1, near);
    assert.ok(near.some((w) => crosses(it.x, it.z, bx, bz, w)), `${it.kind} at ${p.dist.toFixed(0)} is not behind a wall`);
  }
  // The flat gutter lies between the road edge and the wall, never on the road.
  for (const it of plan.filter((i) => i.kind === 'gutter')) {
    const p = track.project(it.x, it.z);
    assert.ok(Math.abs(p.lateral) > track.points[p.index].width / 2 + 0.1);
  }
});

test('delineators every 10-15 m on the valley side', () => {
  const hairpin = (d) => track.corners.some((c) => c.radius < 30 && d > c.from - 30 && d < c.to + 30);
  const gantry = (d) => Math.abs(d - track.startDist) < 30 || d > track.length - 30;
  const dists = plan.filter((i) => i.kind === 'delineator').map((i) => track.project(i.x, i.z).dist).sort((a, b) => a - b);
  // Both sides can carry a post at the same spot: count one.
  const posts = dists.filter((d, i) => i === 0 || d - dists[i - 1] > 3);
  const gaps = posts.slice(1).map((d, i) => [posts[i], d - posts[i]]);
  const sorted = gaps.map((g) => g[1]).sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  assert.ok(median >= 10 && median <= 15, `median gap ${median}`);
  for (const [from, gap] of gaps) {
    if (gap <= 30) continue;
    assert.ok(hairpin(from) || hairpin(from + gap) || gantry(from) || gantry(from + gap), `gap ${gap.toFixed(1)} m at ${from.toFixed(0)}`);
  }
  assert.ok(posts.length > track.length / 20, `posts ${posts.length}`);
});

test('chevrons at every hairpin', () => {
  const chevrons = plan.filter((i) => i.kind === 'chevron').map((i) => track.project(i.x, i.z).dist);
  const hairpins = track.corners.filter((c) => c.radius <= 25);
  assert.ok(hairpins.length >= 7);
  for (const c of hairpins) {
    const count = chevrons.filter((d) => d >= c.from - 2 && d <= c.to + 2).length;
    assert.ok(count >= 3, `hairpin at ${c.from.toFixed(0)}: ${count} chevrons`);
  }
});

test('the near tree row stands 1.5-3.6 m behind the road edge', () => {
  const trees = plan.filter((i) => i.kind === 'treeNear');
  assert.ok(trees.length > track.length / 18, `trees ${trees.length}`);
  for (const t of trees) {
    const p = track.project(t.x, t.z);
    const edge = Math.abs(p.lateral) - track.points[p.index].width / 2;
    assert.ok(edge >= 1.5 && edge <= 3.6, `tree ${edge.toFixed(2)} m behind the edge at ${p.dist.toFixed(0)}`);
  }
});

test('spacing is irregular: no kind repeats at one fixed distance', () => {
  for (const kind of ['treeNear', 'rock', 'undergrowth', 'delineator', 'pole']) {
    const d = plan.filter((i) => i.kind === kind && i.side === 1).map((i) => i.dist).sort((a, b) => a - b);
    const gaps = d.slice(1).map((v, i) => Math.round((v - d[i]) * 2) / 2);
    const counts = new Map();
    for (const g of gaps) counts.set(g, (counts.get(g) ?? 0) + 1);
    const top = Math.max(...counts.values());
    assert.ok(top < gaps.length * 0.5, `${kind}: ${top} of ${gaps.length} gaps are equal`);
  }
});

test('low is lighter', () => {
  const low = planRoadside(track, 'low').length, medium = plan.length, high = planRoadside(track, 'high').length;
  assert.ok(low < medium && medium <= high, `${low} ${medium} ${high}`);
});

test('a circuit gets the same answer every time and no pass dressing is required there', () => {
  const circuit = buildTrack(ALL_TRACKS.find((d) => d.id === 'proving-ground'));
  assert.deepEqual(planRoadside(circuit, 'medium'), planRoadside(circuit, 'medium'));
});

test('sceneryQuality', () => {
  assert.equal(sceneryQuality('circuit', 'high'), 'medium');
  assert.equal(sceneryQuality('circuit', 'low'), 'medium');
  assert.equal(sceneryQuality('circuit', 'medium'), 'medium');
  assert.equal(sceneryQuality('pass', 'low'), 'low');
  assert.equal(sceneryQuality('pass', 'medium'), 'medium');
  assert.equal(sceneryQuality('pass', 'high'), 'high');
  assert.equal(sceneryQuality('pass', 'ultra'), 'ultra');
});

test('plants grow on top of the rock faces, not inside them', () => {
  const near = [];
  for (const it of plan.filter((i) => i.kind === 'undergrowth')) {
    track.wallsNear(it.x, it.z, 2.2, near);
    assert.ok(!near.some((w) => w.rock && Math.abs(((w.x2 - w.x1) * (it.z - w.z1) - (w.z2 - w.z1) * (it.x - w.x1)) / Math.hypot(w.x2 - w.x1, w.z2 - w.z1)) < 1.5
      && ((it.x - w.x1) * (w.x2 - w.x1) + (it.z - w.z1) * (w.z2 - w.z1)) > 0 && ((it.x - w.x2) * (w.x1 - w.x2) + (it.z - w.z2) * (w.z1 - w.z2)) > 0), `plant in the rock at ${it.dist}`);
  }
});
