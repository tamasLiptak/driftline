// The great bridge and its bay, and the light lines of the houses: what moves and what hangs has to have its place.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../js/track/buildTrack.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
const { createLand } = await import('../js/world/expressway/shore.js');
const { cityPlan } = await import('../js/world/expressway/cityPlan.js');
const { buildHouse } = await import('../js/world/expressway/houses.js');
const { FACE } = await import('../js/world/expressway/fronts.js');
const { Steel } = await import('../js/world/port/build.js');
const { BRIDGE, courseX } = await import('../js/world/expressway/bridge.js');
const { BOATS, GATE, boatAt, boatPlan } = await import('../js/world/expressway/bay.js');
const { ARCH, archAt, archPlaces } = await import('../js/world/expressway/bridgeShow.js');
const { SHOW, createFireworks } = await import('../js/world/expressway/fireworks.js');
const { seeded } = await import('../js/world/noise.js');

const track = buildTrack(ALL_TRACKS.find((t) => t.dams)), land = createLand(track);

test('boats stay on open water, off the piers and the gate', () => {
  const boats = boatPlan(track, land.inland), at = {}, g = track.pointAt(GATE.d, {}), gx = g.x + g.nx * GATE.l, gz = g.z + g.nz * GATE.l;
  assert.ok(boats.length >= BOATS.reduce((n, b) => n + b.count, 0) * 0.8, `${boats.length} boats`);
  for (const o of boats) for (let t = 0; t < 400; t += 5) {
    boatAt(o, t, at); assert.ok(land.inland(at.x, at.z) < -15, `${o.kind} on land`); assert.ok(Math.abs(at.x - courseX(track)) > 30, 'in the way of the ship'); assert.ok(Math.hypot(at.x - gx, at.z - gz) > 45);
    for (const d of BRIDGE.towers) { const p = track.pointAt(d, {}); assert.ok(Math.hypot(at.x - p.x + p.nx * 10, at.z - p.z + p.nz * 10) > 38); }
  }
});

test('arches leave both carriageways and the lamps free', () => {
  assert.ok(archPlaces().length > 18);
  for (let i = 0; i <= 200; i++) { const [l, y] = archAt(i / 200); assert.ok(Number.isFinite(l) && Number.isFinite(y)); if (l < 11 && l > -30.8) assert.ok(y > 5.2, `${l}: ${y}`); }
  assert.ok(archAt(0.5)[1] > 13.5 && ARCH.high > 13.5);
});

test('fireworks burst only while the car is on the bridge', () => {
  const show = createFireworks(track, { sparks: 10 }); let bangs = 0;
  for (let i = 0; i < 300; i++) { show.update(1 / 30, SHOW.from - 500); bangs += show.bangs.length; } assert.equal(bangs, 0); assert.equal(show.points.visible, false);
  for (let i = 0; i < 600; i++) { show.update(1 / 30, 1700); for (const b of show.bangs) { assert.ok(b.power > 0 && b.power <= 1 && b.delay < 4); bangs++; } } assert.ok(bangs > 8, `${bangs} bursts`);
  for (let i = 0; i < 300; i++) show.update(1 / 30, SHOW.to + 300); assert.equal(show.points.visible, false); show.dispose();
});

test('no line of light and no sign of a house hangs in the air', () => {
  const plan = cityPlan(track, land, 300); let lines = 0, signs = 0;
  for (const o of plan.houses) {
    const big = new Steel(), small = new Steel(); buildHouse(big, small, o, { ground: plan.ground - 0.8, level: 14, rnd: seeded(5), glows: [], place: (x, y, z) => ({ x, y, z }), fit: 1 });
    const corner = (i) => big.pos.slice(i * 3, i * 3 + 3), walls = [], lit = [];
    for (let k = 0; k < big.idx.length; k += 6) { const a = big.idx[k], q = [a, a + 1, a + 2, a + 3].map(corner), skin = big.skin[a]; if (skin < FACE.roof) walls.push(q); else if (skin === FACE.glow) lit.push(...q); }
    const roof = Math.max(...walls.map((w) => w[2][1])); // boards on the roof stand on legs
    for (let k = 0; k < small.idx.length; k += 6) if (small.skin[small.idx[k]] === FACE.sign && small.pos[small.idx[k] * 3 + 1] < roof) { // the edge of a sign that is nearest to a wall
      const four = [0, 1, 2, 3].map((n) => small.pos.slice((small.idx[k] + n) * 3, (small.idx[k] + n) * 3 + 3)), p = four[0]; signs++; assert.ok(four.some((p) => walls.some(([a, b, c]) => { const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1, t = ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / n, off = Math.abs((p[0] - a[0]) * dz - (p[2] - a[2]) * dx) / n; return t > -0.5 && t < n + 0.5 && off < 2 && p[1] < c[1] + 0.1; })), `${o.front}: sign at ${p.map((v) => v.toFixed(1))}`);
    }
    for (const p of lit) {
      lines++; const near = walls.some(([a, b, c]) => { const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1, t = ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / n, off = Math.abs((p[0] - a[0]) * dz - (p[2] - a[2]) * dx) / n; return t > -0.3 && t < n + 0.3 && off < 0.3 && p[1] > a[1] - 0.3 && p[1] < c[1] + 0.3; });
      assert.ok(near, `${o.front} house at ${Math.round(o.x)}, ${Math.round(o.z)}: light at ${p.map((v) => v.toFixed(1))}`);
    }
  }
  assert.ok(lines > 100 && signs > 100, `${lines} ${signs}`);
});
