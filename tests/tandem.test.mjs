// Tandem bonus (js/game/tandem.js): a drifting car 2-10 m ahead along the track and close laterally, both cars
// covering fresh forward ground (no farming with donuts, reversing or a parked partner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTandem, tandemScale, TANDEM_SHARE, TANDEM_MIN_GAP, TANDEM_MAX_GAP, TANDEM_LATERAL, TANDEM_FAR_SCALE,
  TANDEM_MIN_SPEED,
} from '../js/game/tandem.js';

/** Straight road along +z: track distance = z (wrapped on a circuit), lateral = x. */
function straight(closed, length = 1000) {
  return {
    closed, length,
    project(x, z, hint, out = {}) {
      out.dist = closed ? ((z % length) + length) % length : Math.max(0, Math.min(length, z));
      out.lateral = x;
      out.index = 0;
      out.offRoad = false;
      return out;
    },
  };
}

const DT = 1 / 120;
const V = 15;       // m/s, default speed of every car along +z
const WARM = 60;    // steps before the scored one (0.5 s)

const at = (x, z, v = V) => ({ x, z, v });
const other = (id, x, z, drifting = true, v = V) => ({ id, x, z, v, drifting });

/**
 * Cars driving straight along z at their own speeds. The given positions are where they are on step WARM
 * (the scored step of `step`); earlier and later steps are back- and forward-dated. Objects are reused.
 */
function rig(t, self, others = []) {
  let k = 0;
  const car = { pos: { x: self.x, y: 0, z: 0 } };
  const list = others.map((o) => ({ id: o.id, pos: { x: o.x, y: 0, z: 0 }, drifting: o.drifting }));
  return {
    list,
    tick(score, active = true) {
      car.pos.z = self.z + self.v * DT * (k - WARM);
      for (let i = 0; i < list.length; i++) list[i].pos.z = others[i].z + others[i].v * DT * (k - WARM);
      k++;
      return t.update(car, { active, score }, list, DT);
    },
    warm() { while (k < WARM) this.tick(0); },
  };
}

/** Warm up with score 0, then one step that gains `gain` points. */
function step(t, self, others, gain = 100, active = true) {
  const r = rig(t, self, others);
  r.warm();
  return r.tick(gain, active);
}

test('scale is 1 at the minimum gap and TANDEM_FAR_SCALE at the maximum', () => {
  assert.equal(tandemScale(TANDEM_MIN_GAP), 1);
  assert.ok(Math.abs(tandemScale(TANDEM_MAX_GAP) - TANDEM_FAR_SCALE) < 1e-12);
  assert.ok(Math.abs(tandemScale(6) - (1 + TANDEM_FAR_SCALE) / 2) < 1e-12);
  assert.equal(tandemScale(1.9), 0);
  assert.equal(tandemScale(10.1), 0);
});

test('a drifting car close ahead, both driving forward, pays a share of the own drift points', () => {
  const t = createTandem(straight(false));
  const pts = step(t, at(0, 100), [other('a', 1, 102)]);
  assert.ok(Math.abs(pts - TANDEM_SHARE * 100) < 1e-9, `points ${pts}`);
  assert.equal(t.active, true);
  assert.equal(t.partner, 'a');
  assert.equal(t.gap, 2);
  const far = step(createTandem(straight(false)), at(0, 100), [other('a', 0, 110)]);
  assert.ok(Math.abs(far - TANDEM_SHARE * 100 * TANDEM_FAR_SCALE) < 1e-9);
});

test('the closest qualifying car ahead is the partner', () => {
  const t = createTandem(straight(false));
  step(t, at(0, 100), [other('far', 0, 108), other('near', 0, 104), other('side', 0, 101)]);
  assert.equal(t.partner, 'near');
});

test('behind, side by side, too far, or too wide: no bonus', () => {
  for (const [name, o] of [
    ['behind', other('a', 0, 95)], ['alongside', other('a', 0, 101)], ['too far', other('a', 0, 111)],
    ['wide', other('a', TANDEM_LATERAL + 0.5, 105)],
  ]) {
    const t = createTandem(straight(false));
    assert.equal(step(t, at(0, 100), [o]), 0, name);
    assert.equal(t.active, false, name);
    assert.equal(t.partner, null, name);
  }
});

test('no bonus when the other car is not drifting, or the own drift is not active', () => {
  const t = createTandem(straight(false));
  assert.equal(step(t, at(0, 100), [other('a', 0, 104, false)]), 0);
  assert.equal(t.active, false);
  const u = createTandem(straight(false));
  assert.equal(step(u, at(0, 100), [other('a', 0, 104)], 100, false), 0);
  assert.equal(u.active, false);
  assert.equal(step(createTandem(straight(false)), at(0, 100), []), 0);
});

test('a circuit wraps across the finish line both ways', () => {
  const L = 1000;
  const t = createTandem(straight(true, L));
  const pts = step(t, at(0, L - 3), [other('a', 0, 3)]); // 6 m ahead, across the line
  assert.ok(pts > 0);
  assert.equal(t.gap, 6);
  const u = createTandem(straight(true, L));
  assert.equal(step(u, at(0, 3), [other('a', 0, L - 3)]), 0, 'behind across the line');
  // A pass does not wrap.
  const v = createTandem(straight(false, L));
  assert.equal(step(v, at(0, L - 3), [other('a', 0, 3)]), 0);
});

test('points follow drift score deltas; a drift end does not pay twice', () => {
  const t = createTandem(straight(false));
  const r = rig(t, at(0, 100), [other('a', 0, 104)]);
  r.warm();
  const a = r.tick(50);
  const b = r.tick(50);
  assert.ok(a > 0);
  assert.equal(b, 0, 'no new drift points, no bonus');
  // Score fell back to 0 (drift ended) and the next drift starts: only its own points count.
  const c = r.tick(10);
  assert.ok(Math.abs(c - TANDEM_SHARE * 10 * tandemScale(4)) < 1e-9, `points ${c}`);
  t.reset();
  assert.equal(t.active, false);
  assert.equal(t.partner, null);
});

test('reversing pair: no bonus', () => {
  const t = createTandem(straight(false));
  assert.equal(step(t, at(0, 500, -V), [other('a', 0, 504, true, -V)]), 0);
  assert.equal(t.active, false);
  // Reversing with the partner "ahead" the other way round (both backwards, partner at the lower distance).
  assert.equal(step(createTandem(straight(false)), at(0, 504, -V), [other('a', 0, 500, true, -V)]), 0);
});

test('a parked partner pays nothing, even while the own car drives up to it', () => {
  const t = createTandem(straight(false));
  // Own car at 10 m/s from 9 m behind to 4 m behind a car that stands still.
  assert.equal(step(t, at(0, 100, 10), [other('a', 0, 104, true, 0)]), 0);
  assert.equal(t.active, false);
});

test('both cars slower than TANDEM_MIN_SPEED along the track: no bonus', () => {
  const v = TANDEM_MIN_SPEED * 0.6;
  assert.equal(step(createTandem(straight(false)), at(0, 100, v), [other('a', 0, 104, true, v)]), 0);
  assert.ok(step(createTandem(straight(false)), at(0, 100, TANDEM_MIN_SPEED * 1.5),
    [other('a', 0, 104, true, TANDEM_MIN_SPEED * 1.5)]) > 0, 'a bit faster pays');
});

/** Circle of radius r around (cx, cz) at angular speed w, phase p, at time s. */
const circle = (pos, cx, cz, r, w, p, s) => { pos.x = cx + r * Math.cos(w * s + p); pos.z = cz + r * Math.sin(w * s + p); };

test('donuts near each other farm nothing after the first circle', () => {
  const t = createTandem(straight(false));
  const car = { pos: { x: 0, y: 0, z: 0 } };
  const others = [{ id: 'a', pos: { x: 0, y: 0, z: 0 }, drifting: true }];
  const w = 6, period = (2 * Math.PI) / w, steps = Math.ceil(period / DT); // 12 m/s on a 2 m circle
  let score = 0, total = 0;
  for (let k = 0; k < steps * 6; k++) {
    const s = k * DT;
    circle(car.pos, 0, 100, 2, w, 0, s);
    circle(others[0].pos, 0, 106, 2, w, 0, s);
    score += 5;
    const pts = t.update(car, { active: true, score }, others, DT);
    if (k >= steps) total += pts;
  }
  assert.equal(total, 0);
});

test('own donuts pay nothing even while a partner drives forward past them', () => {
  // A 24 m circuit: the partner laps it at 15 m/s and keeps passing through the 2-10 m window ahead.
  const L = 24;
  const t = createTandem(straight(true, L));
  const car = { pos: { x: 0, y: 0, z: 0 } };
  const others = [{ id: 'a', pos: { x: 0, y: 0, z: 0 }, drifting: true }];
  const w = 6, period = (2 * Math.PI) / w, steps = Math.ceil(period / DT);
  let score = 0, total = 0;
  for (let k = 0; k < steps * 5; k++) {
    const s = k * DT;
    circle(car.pos, 0, 5, 2, w, 0, s);
    others[0].pos.z = 11 + V * s;
    score += 5;
    const pts = t.update(car, { active: true, score }, others, DT);
    if (k >= steps) total += pts;
  }
  assert.equal(total, 0);
});

test('a partner that leaves and comes back must show forward speed again first', () => {
  const t = createTandem(straight(false));
  const r = rig(t, at(0, 100), [other('a', 0, 104)]);
  r.warm();
  assert.ok(r.tick(10) > 0);
  // One step without the partner drops its state; on return its speed is not known yet.
  const list = r.list.slice();
  r.list.length = 0;
  assert.equal(r.tick(20), 0);
  r.list.push(...list);
  assert.equal(r.tick(30), 0, 'no speed estimate yet after coming back');
});
