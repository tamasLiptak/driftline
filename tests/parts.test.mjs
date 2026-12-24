// Garage performance parts (js/physics/specs.js buildSpec): identity for stock, each part moves only its
// fields and only inside the bounds of docs/superpowers/specs/2026-12-17-garage-design.md section 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPECS, PART_EFFECTS, buildSpec, sampleCurve } from '../js/physics/specs.js';
import { CAR_IDS, defaultBuild } from '../js/car/build.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const within = (v, lo, hi, what) => assert.ok(v >= lo - 1e-9 && v <= hi + 1e-9, `${what}: ${v} not in [${lo}, ${hi}]`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changed = (a, b) => Object.keys(a).filter((k) => !same(a[k], b[k])).sort();
const torque = (s, x) => s.peakTorque * sampleCurve(s.torqueCurve, x);
const TURBO_BOUNDS = { kaido86: [1.15, 1.22], brawlerV8: [1.08, 1.14], raijinGt: [1.12, 1.19], valkor: [1.07, 1.13] };

/** Every number in a nested value, for the NaN check. */
const numbers = (v, out = []) => {
  if (typeof v === 'number') out.push(v);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) numbers(x, out);
  return out;
};
const deepFrozen = (v) => !v || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(deepFrozen));

const ALL_BUILDS = [false, true].flatMap((turbo) => ['stock', 'cold-air'].flatMap((intake) => ['stock', 'coilover']
  .flatMap((suspension) => ['street', 'grip', 'drift'].map((tires) => ({ turbo, intake, suspension, tires })))));

test('parts: a stock build or none returns CAR_SPECS itself', () => {
  for (const id of CAR_IDS) {
    assert.equal(buildSpec(id), CAR_SPECS[id]);
    assert.equal(buildSpec(id, null), CAR_SPECS[id]);
    assert.equal(buildSpec(id, {}), CAR_SPECS[id]);
    assert.equal(buildSpec(id, defaultBuild(id)), CAR_SPECS[id]);
    // Look fields and unknown part values do not tune anything.
    assert.equal(buildSpec(id, { ...defaultBuild(id), paint: 5, wheel: 'mesh', livery: false }), CAR_SPECS[id]);
    assert.equal(buildSpec(id, { turbo: 'yes', intake: 'ram', suspension: 'air', tires: 'slick' }), CAR_SPECS[id]);
  }
  assert.equal(buildSpec('nope', { turbo: true }), undefined);
});

test('parts: tuned specs are memoized, frozen, finite and shaped like CAR_SPECS', () => {
  for (const id of CAR_IDS) for (const b of ALL_BUILDS) {
    const s = buildSpec(id, b);
    assert.equal(buildSpec(id, { ...b, paint: 3 }), s, 'same parts give the same object');
    assert.deepEqual(Object.keys(s), Object.keys(CAR_SPECS[id]), `${id} ${JSON.stringify(b)} keys`);
    // CAR_SPECS entries (the stock build) are frozen at the top level only, as before the garage.
    assert.ok(s === CAR_SPECS[id] ? Object.isFrozen(s) : deepFrozen(s), `${id} ${JSON.stringify(b)} frozen`);
    assert.ok(numbers(s).every(Number.isFinite), `${id} ${JSON.stringify(b)} finite`);
    assert.equal(s.id, id);
  }
  assert.ok(deepFrozen(PART_EFFECTS));
});

test('parts: tuning leaves CAR_SPECS untouched', () => {
  const before = JSON.stringify(CAR_SPECS);
  for (const id of CAR_IDS) for (const b of ALL_BUILDS) buildSpec(id, b);
  assert.equal(JSON.stringify(CAR_SPECS), before);
});

test('parts: turbo raises power within bounds, with lag below 40 % of redline', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id], s = buildSpec(id, { turbo: true });
    assert.deepEqual(changed(s, a), ['peakTorque', 'powerKw', 'torqueCurve']);
    within(s.powerKw / a.powerKw, ...TURBO_BOUNDS[id], `${id} turbo power`);
    for (let x = 0; x < 0.4; x += 0.01) {
      assert.ok(sampleCurve(s.torqueCurve, x) < sampleCurve(a.torqueCurve, x), `${id} curve at ${x.toFixed(2)}`);
      assert.ok(torque(s, x) < torque(a, x), `${id} torque at ${x.toFixed(2)}`);
    }
    for (let x = 0.5; x <= 1 + 1e-9; x += 0.01) {
      assert.ok(sampleCurve(s.torqueCurve, x) > sampleCurve(a.torqueCurve, x), `${id} curve at ${x.toFixed(2)}`);
      assert.ok(torque(s, x) > torque(a, x), `${id} torque at ${x.toFixed(2)}`);
    }
  }
});

test('parts: cold-air intake raises power by 2-5 %', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id], s = buildSpec(id, { intake: 'cold-air' });
    assert.deepEqual(changed(s, a), ['peakTorque', 'powerKw']);
    within(s.powerKw / a.powerKw, 1.02, 1.05, `${id} intake power`);
    assert.ok(close(s.peakTorque / a.peakTorque, s.powerKw / a.powerKw), 'same curve, torque follows power');
  }
});

test('parts: turbo and intake stack multiplicatively', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id].powerKw;
    const t = buildSpec(id, { turbo: true }).powerKw / a, i = buildSpec(id, { intake: 'cold-air' }).powerKw / a;
    assert.ok(close(buildSpec(id, { turbo: true, intake: 'cold-air' }).powerKw / a, t * i));
    assert.deepEqual(buildSpec(id, { turbo: true, intake: 'cold-air' }).torqueCurve, buildSpec(id, { turbo: true }).torqueCurve);
  }
});

test('parts: coilover stiffens and lowers within bounds', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id], s = buildSpec(id, { suspension: 'coilover' });
    assert.deepEqual(changed(s, a), ['antiRoll', 'cgHeight', 'damper', 'damping', 'mountY', 'restHeight', 'springFreq', 'springK']);
    s.springFreq.forEach((f, i) => within(f / a.springFreq[i], 1.1, 1.2, `${id} springFreq ${i}`));
    within(s.damping / a.damping, 1.05, 1.15, `${id} damping`);
    s.antiRoll.forEach((k, i) => within(k / a.antiRoll[i], 1.1, 1.2, `${id} antiRoll ${i}`));
    within(s.cgHeight - a.cgHeight, -0.02, -0.01, `${id} cgHeight`);
    assert.equal(s.restHeight, s.cgHeight);
  }
});

test('parts: grip tires add grip on both axles, drift tires trade rear grip for front', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id], g = buildSpec(id, { tires: 'grip' }), d = buildSpec(id, { tires: 'drift' });
    assert.deepEqual(changed(g, a), ['grip']);
    assert.deepEqual(changed(d, a), ['grip']);
    g.grip.forEach((v, i) => within(v / a.grip[i], 1.03, 1.06, `${id} grip tires axle ${i}`));
    within(d.grip[0] / a.grip[0], 1.02, 1.04, `${id} drift tires front`);
    within(d.grip[1] / a.grip[1], 0.94, 0.97, `${id} drift tires rear`);
  }
});

test('parts: a full build combines every part', () => {
  for (const id of CAR_IDS) {
    const a = CAR_SPECS[id], s = buildSpec(id, { turbo: true, intake: 'cold-air', suspension: 'coilover', tires: 'grip' });
    assert.ok(close(s.powerKw, buildSpec(id, { turbo: true, intake: 'cold-air' }).powerKw));
    assert.deepEqual(s.springFreq, buildSpec(id, { suspension: 'coilover' }).springFreq);
    assert.deepEqual(s.grip, buildSpec(id, { tires: 'grip' }).grip);
    assert.equal(s.mass, a.mass);
  }
});
