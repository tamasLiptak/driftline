// Hand-over-hand steering: pure state machine for the driver's hands, stepped at the fixed rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSteeringHands, createWheelMotion, WHEEL_RATIO, WHEEL_MAX_RATE } from '../js/car/steeringHands.js';

const DT = 1 / 120;
const PI = Math.PI;
const DEG = PI / 180;
const REV = 2 * PI;       // 1 rev/s in rad/s

const copy = (h) => ({ grip: h.grip, attached: h.attached, open: h.open, moving: h.moving, onLever: h.onLever });

/**
 * Step `hands` for `seconds` at DT with wheel = wheelOf(t) and handbrake = handbrake(t) (or a number).
 * `t` counts from the start of this run. Returns one record per step, taken after the update.
 */
function run(hands, wheelOf, seconds, handbrake = 0) {
  const out = [];
  const n = Math.round(seconds / DT);
  for (let i = 1; i <= n; i++) {
    const t = i * DT;
    const wheel = wheelOf(t);
    const hb = typeof handbrake === 'function' ? handbrake(t) : handbrake;
    hands.update(wheel, hb, DT);
    out.push({ t, wheel, hb, left: copy(hands.left), right: copy(hands.right) });
  }
  return out;
}

/** Piecewise wheel motion: segments of [duration, from, to], linear in between. */
function path(...segs) {
  return (t) => {
    let t0 = 0;
    for (const [d, a, b] of segs) {
      if (t <= t0 + d) return a + (b - a) * ((t - t0) / d);
      t0 += d;
    }
    return segs[segs.length - 1][2];
  };
}
const total = (...segs) => segs.reduce((s, [d]) => s + d, 0);

/** Regrips per hand: [start index, length in steps] for every run of moving > 0. */
function regrips(steps, side) {
  const out = [];
  let start = -1;
  steps.forEach((s, i) => {
    const m = s[side].moving > 0;
    if (m && start < 0) start = i;
    if (!m && start >= 0) { out.push([start, i - start]); start = -1; }
  });
  if (start >= 0) out.push([start, steps.length - start]);
  return out;
}

function assertRest(h) {
  assert.ok(Math.abs(h.left.grip + PI / 2) < 0.05, `left grip ${h.left.grip}`);
  assert.ok(Math.abs(h.right.grip - PI / 2) < 0.05, `right grip ${h.right.grip}`);
  assert.ok(h.left.attached && h.right.attached, 'both attached');
  assert.ok(h.left.open < 0.2 && h.right.open < 0.2, 'hands closed');
}

const LOCK = 390 * DEG;
const sweep = (to) => [[Math.abs(to) / REV, 0, to], [0.5, to, to], [Math.abs(to) / REV, to, 0], [0.5, 0, 0]];

test('WHEEL_RATIO is 7.5', () => {
  assert.equal(WHEEL_RATIO, 7.5);
});

test('rest: grips at 9 and 3 o\'clock, both attached', () => {
  const h = createSteeringHands();
  run(h, () => 0, 0.5);
  assertRest(h);
  assert.equal(h.left.onLever, false);
  assert.equal(h.right.onLever, false);
});

test('up to 90 degrees both hands ride along without a regrip', () => {
  const h = createSteeringHands();
  const steps = run(h, path([0.5, 0, PI / 2]), 0.5);
  for (const s of steps) {
    assert.ok(s.left.attached && s.right.attached, `attached at t=${s.t}`);
    assert.equal(s.left.moving, 0);
    assert.equal(s.right.moving, 0);
    assert.ok(Math.abs(s.left.grip - s.wheel + PI / 2) < 0.02, `left rides at t=${s.t}`);
    assert.ok(Math.abs(s.right.grip - s.wheel - PI / 2) < 0.02, `right rides at t=${s.t}`);
  }
});

test('full lock 390 degrees regrips at least twice and the wheel is always held', () => {
  for (const to of [LOCK, -LOCK]) {
    const h = createSteeringHands();
    const segs = sweep(to);
    const steps = run(h, path(...segs), total(...segs));
    const turnEnd = Math.round((segs[0][0] + segs[1][0]) / DT); // index where the way back starts
    const all = [...regrips(steps, 'left'), ...regrips(steps, 'right')];
    const out = all.filter(([i]) => i < turnEnd).length, back = all.filter(([i]) => i >= turnEnd).length;
    assert.ok(out >= 2, `${out} regrips on the way to ${to}`);
    assert.ok(back >= 2, `${back} regrips on the way back from ${to}`);
    for (const s of steps) assert.ok(s.left.attached || s.right.attached, `wheel held at t=${s.t}`);
    for (const [, n] of all) {
      const sec = n * DT;
      assert.ok(sec >= 0.12 - 1e-9 && sec <= 0.2 + 1e-9, `regrip lasts ${sec} s`);
    }
    assertRest(h);
  }
});

test('both directions are mirror images', () => {
  const a = createSteeringHands(), b = createSteeringHands();
  const pa = path(...sweep(LOCK)), pb = path(...sweep(-LOCK)), secs = total(...sweep(LOCK));
  const ra = run(a, pa, secs), rb = run(b, pb, secs);
  for (let i = 0; i < ra.length; i++) {
    assert.ok(Math.abs(ra[i].left.grip + rb[i].right.grip) < 1e-9, `left/right mirror at step ${i}`);
    assert.ok(Math.abs(ra[i].right.grip + rb[i].left.grip) < 1e-9, `right/left mirror at step ${i}`);
    assert.equal(ra[i].left.attached, rb[i].right.attached);
    assert.ok(Math.abs(ra[i].left.moving - rb[i].right.moving) < 1e-9);
  }
});

test('a hand never sits more than 0.6 rad past 12 o\'clock on its own side for longer than a regrip', () => {
  // Slow, 1 rev/s, and just under the free-spin rate of 3 rev/s: the hands regrip, the wheel never spins free.
  for (const rate of [0.5 * REV, REV, 1.9 * REV, 2.8 * REV]) {
    for (const to of [LOCK, -LOCK]) {
      const h = createSteeringHands();
      const segs = [[LOCK / rate, 0, to], [0.3, to, to], [LOCK / rate, to, 0], [0.5, 0, 0]];
      const steps = run(h, path(...segs), total(...segs));
      for (const s of steps) {
        if (s.left.moving === 0) assert.ok(s.left.grip <= 0.6, `left grip ${s.left.grip} at t=${s.t} (rate ${rate}, to ${to})`);
        if (s.right.moving === 0) assert.ok(s.right.grip >= -0.6, `right grip ${s.right.grip} at t=${s.t} (rate ${rate}, to ${to})`);
        assert.ok(s.left.attached || s.right.attached, `wheel let go at t=${s.t} (rate ${rate}, to ${to})`);
      }
    }
  }
});

test('fast counter-steer opens both hands, then they catch the wheel', () => {
  const h = createSteeringHands();
  const A = 200 * DEG;
  run(h, path([A / REV, 0, A]), A / REV);
  run(h, () => A, 0.5);
  const spin = run(h, path([0.15, A, -A]), 0.15);
  const open = spin.find((s) => s.t <= 0.1 + 1e-9 && s.left.open > 0.5 && s.right.open > 0.5 && !s.left.attached && !s.right.attached);
  assert.ok(open, 'both hands open and off the rim within 0.1 s');
  const still = run(h, () => -A, 1);
  const caught = still.find((s) => s.left.attached && s.right.attached);
  assert.ok(caught && caught.t <= 0.25 + 0.2 + 1e-9, `caught after ${caught?.t} s`);
  assert.ok(still[still.length - 1].left.open < 0.2 && still[still.length - 1].right.open < 0.2, 'hands closed again');
});

test('during busy drift steering the wheel is never unheld for long', () => {
  // Quick counter-steer back and forth, as in a drift: peak rate about 55 rad/s at the wheel.
  const h = createSteeringHands();
  const A = 200 * DEG;
  let free = 0, longest = 0;
  for (let i = 1; i <= Math.round(4 / DT); i++) {
    h.update(A * Math.sin(2 * Math.PI * 2.5 * i * DT), 0, DT);
    free = h.left.attached || h.right.attached ? 0 : free + DT;
    longest = Math.max(longest, free);
  }
  assert.ok(longest <= 0.6, `no hand on the rim for ${longest.toFixed(2)} s`);
});

test('handbrake while the left hand regrips: the right hand waits for it, the wheel stays held', () => {
  // Turning right, the left hand crosses the top first. The right hand may only leave once the left one holds.
  const h = createSteeringHands();
  const wheel = path([LOCK / REV, 0, LOCK]);
  let pulledAt = -1, lever = -1;
  for (let i = 1; i <= Math.round(2 / DT); i++) {
    const t = i * DT;
    if (pulledAt < 0 && h.left.moving > 0) pulledAt = t;
    const hb = pulledAt >= 0 && t < pulledAt + 0.6 ? 1 : 0;
    h.update(wheel(t), hb, DT);
    assert.ok(h.left.attached || h.right.attached, `no hand on the rim at t=${t.toFixed(3)}`);
    if (lever < 0 && h.right.onLever) lever = t;
  }
  assert.ok(pulledAt > 0, 'a regrip started');
  assert.ok(lever > 0 && lever - pulledAt <= 0.35 + 1e-9, `right hand on the lever after ${(lever - pulledAt).toFixed(3)} s`);
});

test('handbrake wins over a regrip, left hand keeps the rim', () => {
  // Turning left, the right hand would cross the top first and regrips.
  const h = createSteeringHands();
  const wheel = path([LOCK / REV, 0, -LOCK]);
  let pulledAt = -1;
  const steps = [];
  for (let i = 1; i <= Math.round(2 / DT); i++) {
    const t = i * DT;
    if (pulledAt < 0 && h.right.moving > 0) pulledAt = t;
    const hb = pulledAt >= 0 && t < pulledAt + 0.4 ? 1 : 0;
    h.update(wheel(t), hb, DT);
    steps.push({ t, hb, left: copy(h.left), right: copy(h.right) });
  }
  assert.ok(pulledAt > 0, 'a regrip started');
  const onLever = steps.find((s) => s.t >= pulledAt && s.right.onLever);
  assert.ok(onLever && onLever.t - pulledAt <= 0.2 + 1e-9, 'right hand on the lever within 0.2 s');
  const releasedAt = pulledAt + 0.4;
  const back = steps.find((s) => s.t >= releasedAt && s.right.attached && !s.right.onLever);
  assert.ok(back && back.t - releasedAt <= 0.4 + 1e-9, `right hand back on the rim after ${back && back.t - releasedAt} s`);
  for (const s of steps) {
    if (s.t > back.t) break;
    assert.ok(s.left.attached, `left hand holds at t=${s.t}`);
  }
});

test('a small gamepad wobble moves nothing', () => {
  const h = createSteeringHands();
  const steps = run(h, (t) => 0.3 * Math.sin(2 * PI * 3 * t), 2);
  for (const s of steps) {
    assert.ok(s.left.attached && s.right.attached, `attached at t=${s.t}`);
    assert.equal(s.left.moving, 0);
    assert.equal(s.right.moving, 0);
  }
});

// --- the drawn wheel: follows the physics angle like a wheel with mass, never jumps --------------------------

test('wheel motion: a sudden 60 degree jump of the assist becomes a quick, smooth turn', () => {
  const m = createWheelMotion();
  m.reset(164 * DEG);
  const angles = [];
  for (let i = 0; i < 60; i++) angles.push(m.update(228 * DEG, 1 / 60));
  // no step between two frames is bigger than the rate limit allows
  let prev = 164 * DEG;
  for (const a of angles) { assert.ok(Math.abs(a - prev) <= WHEEL_MAX_RATE / 60 + 1e-9, 'rate limit'); prev = a; }
  assert.ok(Math.abs(angles[0] - 164 * DEG) < 20 * DEG, 'the first frame does not jump');
  const settled = angles.findIndex((a) => Math.abs(a - 228 * DEG) < 2 * DEG);
  assert.ok(settled >= 0 && settled / 60 <= 0.25, `settles within 0.25 s (${settled / 60})`);
  assert.ok(Math.max(...angles) <= 230 * DEG, 'overshoot under 2 degrees');
});

test('wheel motion: normal steering is followed closely', () => {
  const m = createWheelMotion();
  m.reset(0);
  let worst = 0;
  for (let i = 1; i <= 60; i++) {
    const target = REV * i / 60;              // 1 rev/s, a quick hand-over-hand turn
    const a = m.update(target, 1 / 60);
    if (i > 10) worst = Math.max(worst, Math.abs(a - target));
  }
  assert.ok(worst < 12 * DEG, `lag ${(worst / DEG).toFixed(1)} degrees`);
});

test('wheel motion: frame rate does not change the path much, dt 0 freezes it', () => {
  const run = (fps) => { const m = createWheelMotion(); m.reset(0); let a = 0; for (let i = 0; i < fps / 5; i++) a = m.update(PI, 1 / fps); return a; };
  assert.ok(Math.abs(run(60) - run(165)) < 4 * DEG);
  const m = createWheelMotion(); m.reset(0.5);
  assert.equal(m.update(2, 0), 0.5);
  assert.equal(m.update(2, 0.5), 2, 'a long pause (dt over 0.25 s) snaps to the target');
});

test('a hand never jumps on the rim: no pops from regrip points passed mid-move or from the lever', () => {
  // Busy drift steering with handbrake pulls: per step a hand moves at most what the wheel moved plus a
  // fast but continuous regrip (well under half a radian at 120 Hz).
  const h = createSteeringHands();
  const wheel = (t) => 6.5 * Math.sin(1.3 * t) * Math.sin(0.37 * t + 0.4) + 1.2 * Math.sin(5.1 * t);
  const hb = (t) => (Math.sin(0.9 * t) > 0.85 ? 1 : 0);
  const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
  let prev = null, lastWheel = wheel(0);
  for (let i = 1; i <= Math.round(30 / DT); i++) {
    const t = i * DT, w = wheel(t);
    h.update(w, hb(t), DT);
    const now = [h.left.grip, h.right.grip];
    if (prev) {
      for (let s = 0; s < 2; s++) {
        const jump = Math.abs(wrap(now[s] - prev[s])) - Math.abs(w - lastWheel);
        assert.ok(jump < 0.5, `${s ? 'right' : 'left'} hand jumps ${jump.toFixed(2)} rad at t=${t.toFixed(3)}`);
      }
    }
    prev = now;
    lastWheel = w;
  }
});
