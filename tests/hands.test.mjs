// Hand-over-hand steering: pure state machine for the driver's hands, stepped at the fixed rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSteeringHands, createWheelMotion, LEVER_AT, WHEEL_RATIO, WHEEL_MAX_RATE } from '../js/car/steeringHands.js';
import { createDriverMotion } from '../js/car/driverMotion.js';
import { recordDrive } from './helpers/recordDrive.mjs';

const DT = 1 / 120;
const PI = Math.PI;
const DEG = PI / 180;
const REV = 2 * PI;       // 1 rev/s in rad/s

const copy = (h) => ({ grip: h.grip, attached: h.attached, open: h.open, lift: h.lift, moving: h.moving, onLever: h.onLever, lever: h.lever, knob: h.knob, button: h.button, rest: h.rest, mode: h.mode });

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

test('fast counter-steer: the rim runs through loosely closed hands that stay at it, then they close', () => {
  const h = createSteeringHands();
  const A = 200 * DEG;
  run(h, path([A / REV, 0, A]), A / REV);
  run(h, () => A, 0.5);
  const spin = run(h, path([0.15, A, -A]), 0.15);
  const open = spin.find((s) => s.t <= 0.12 + 1e-9 && s.left.open > 0.3 && s.right.open > 0.3 && !s.left.attached && !s.right.attached);
  assert.ok(open, 'both hands loose within 0.12 s');
  for (const s of spin) for (const h of [s.left, s.right]) if (!h.attached) assert.ok(h.open < 0.6 && h.lift < 0.05, `loose at the rim: open ${h.open}, lift ${h.lift}`);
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

// --- gear changes, nitro, idle: layers on top of the steering -------------------------------------------------

/** Largest speed of every value, 1/s (grip: rad/s on top of the wheel's own speed). A regrip over the rim is the fastest grip. */
const FASTEST = { grip: 36, open: 34, lift: 36, lever: 16, knob: 16, button: 30, rest: 8, x: 48, y: 48 };

/**
 * Step fresh hands at `fps`; of(t) gives { wheel, hb, gear, boost, calm }, all optional. One record per frame, the first call at t = 0.
 * What is pressed counts from the start of a frame, so that an event falls on the same moment at every frame rate; the wheel is where it is at its end.
 * Checks on every frame that no value jumps and that the wheel is held.
 */
function play(of, seconds, fps = 120) {
  const hands = createSteeringHands(), out = [], dt = 1 / fps, more = {};
  let prev = null;
  for (let i = 0; i <= Math.round(seconds * fps); i++) {
    const t = i * dt, s = of(Math.max(0, t - dt)), wheel = of(t).wheel ?? 0;
    more.gear = s.gear; more.boost = s.boost; more.calm = s.calm;
    hands.update(wheel, s.hb ?? 0, i ? dt : 0, more);
    const now = { t, wheel, left: copy(hands.left), right: copy(hands.right), stick: { ...hands.stick } };
    assertSane(now, prev, dt);
    out.push(prev = now);
  }
  return out;
}

function assertSane(now, prev, dt) {
  const at = ` at t=${now.t.toFixed(3)}`;
  for (const side of ['left', 'right']) {
    const h = now[side], p = prev?.[side];
    for (const key of ['grip', 'open', 'lift', 'lever', 'knob', 'button', 'rest']) {
      assert.ok(Number.isFinite(h[key]), `${side}.${key} is ${h[key]}${at}`);
      if (key !== 'grip') assert.ok(h[key] >= 0 && h[key] <= 1, `${side}.${key} = ${h[key]}${at}`);
      if (!p) continue;
      let d = Math.abs(h[key] - p[key]);
      if (key === 'grip') d = Math.max(0, Math.abs((h.grip - p.grip) - REV * Math.round((h.grip - p.grip) / REV)) - Math.abs(now.wheel - prev.wheel));
      if (key === 'rest') d = Math.min(d, 1 - d); // a phase: 1 is 0 again
      assert.ok(d <= FASTEST[key] * dt + 1e-9, `${side}.${key} jumps ${d.toFixed(3)} (${(d / dt).toFixed(1)}/s)${at}, mode ${p.mode} to ${h.mode}`);
    }
  }
  for (const key of ['x', 'y']) {
    assert.ok(Math.abs(now.stick[key]) <= 1);
    if (prev) assert.ok(Math.abs(now.stick[key] - prev.stick[key]) <= FASTEST[key] * dt + 1e-9, `stick.${key} jumps${at}`);
  }
  if (now.left.mode !== 'free' && now.right.mode !== 'free') assert.ok(now.left.attached || now.right.attached, `wheel let go${at}`);
  if (now.right.mode === 'shift') assert.ok(now.left.attached || now.left.mode === 'free', `left hand holds during a gear change${at}`);
}

const GATE = { [-1]: [1, -1], 1: [-1, 1], 2: [-1, -1], 3: [0, 1], 4: [0, -1], 5: [1, 1] };
const inGate = (s, gear) => s.stick.x === GATE[gear][0] && s.stick.y === GATE[gear][1];
const steps = (...list) => (t) => { let v = list[0][1]; for (const [from, x] of list) if (t >= from - 1e-9) v = x; return v; };
const trips = (rec) => rec.filter((s, i) => i && s.right.mode === 'shift' && rec[i - 1].right.mode !== 'shift').length;

test('the first call only places the stick, in every gear', () => {
  for (const gear of [-1, 1, 2, 3, 4, 5]) {
    const rec = play(() => ({ gear }), 0.5);
    assert.ok(rec.every((s) => inGate(s, gear) && s.right.mode === 'held' && s.right.knob === 0), `gear ${gear}`);
  }
  assert.ok(play(() => ({}), 0.2).every((s) => s.stick.x === 0 && s.stick.y === 0), 'no gear known: neutral');
  const hands = createSteeringHands();
  for (let i = 0; i < 20; i++) hands.update(0, 0, DT, i < 10 ? undefined : { gear: 3 });
  assert.deepEqual([hands.stick.x, hands.stick.y, hands.right.mode], [0, 1, 'held'], 'the first gear that is known only places it too');
});

test('gear change: hand to the knob in 0.24 s, then the stick in 0.10 s, a wait, and back in 0.26 s', () => {
  const rec = play((t) => ({ gear: t < 0.5 ? 2 : 3 }), 2, 240);
  const when = (f, from = 0.5) => rec.find((s) => s.t >= from - 1e-9 && f(s)).t - 0.5;
  const there = when((s) => s.right.knob === 1), moves = when((s) => !inGate(s, 2)), done = when((s) => inGate(s, 3));
  const leaves = when((s) => s.right.knob < 1, 0.5 + there + 0.01), home = when((s) => s.right.mode === 'held' && s.right.attached, 0.5 + there);
  assert.ok(Math.abs(there - 0.237) < 0.01, `on the knob after ${there}`);
  assert.ok(moves >= there - 1e-9 && moves < there + 0.05, `stick starts at ${moves}, hand there at ${there}`);
  assert.ok(rec.find((s) => s.right.knob === 1 && Math.abs(s.stick.y - GATE[2][1]) > 0.3).right.open < 0.25, 'the hand has closed when the stick has gone a bit of its way');
  assert.ok(done - moves > 0.08 && done - moves < 0.15, `stick takes ${done - moves}`);
  assert.ok(leaves - done > 0.25 && leaves - done < 0.45, `waits ${leaves - done}`);
  assert.ok(home - leaves > 0.2 && home - leaves < 0.27, `back in ${home - leaves}`);
  assert.ok(rec.every((s) => s.left.attached && s.left.moving === 0), 'the left hand holds');
  assert.equal(rec.at(-1).right.knob, 0);
  assert.ok(Math.max(...rec.map((s) => s.right.open)) < 0.72, 'no spread fingers');
});

test('the stick goes through neutral and never sideways inside a gate', () => {
  for (const [a, b] of [[1, 2], [2, 3], [4, 5], [5, -1], [1, 5], [4, 1], [3, 2]]) {
    const rec = play((t) => ({ gear: t < 0.1 ? a : b, wheel: 0 }), 1, 240);
    assert.ok(inGate(rec.at(-1), b), `${a} to ${b}`);
    for (const s of rec) if (s.stick.x % 1 !== 0) assert.ok(Math.abs(s.stick.y) < 0.35, `${a} to ${b}: x ${s.stick.x} at y ${s.stick.y}`);
  }
});

test('changes in quick succession keep the hand on the knob; the last gear counts', () => {
  const down = play((t) => ({ gear: steps([0, 5], [0.2, 4], [0.55, 3], [0.95, 2], [1.0, 1])(t) }), 3);
  assert.equal(trips(down), 1);
  assert.ok(inGate(down.at(-1), 1));
  const on = down.filter((s) => s.t > 0.45 && s.t < 1.3);
  assert.ok(on.every((s) => s.right.knob === 1), 'stays on the knob');
  // A change on the way back turns the hand round without letting it touch the wheel first.
  const again = play((t) => ({ gear: steps([0, 1], [0.2, 2], [0.9, 3])(t) }), 3);
  const mid = again.find((s) => s.t >= 0.9);
  assert.ok(mid.right.knob > 0.05 && mid.right.knob < 1, `on the way back (${mid.right.knob})`);
  assert.equal(trips(again), 1);
  assert.ok(inGate(again.at(-1), 3));
});

test('a series of downshifts under braking is one trip', () => {
  // As recorded on the pass: 0.7 s apart.
  const rec = play((t) => ({ gear: steps([0, 4], [0.5, 3], [1.2, 2], [1.9, 1])(t) }), 4);
  assert.equal(trips(rec), 1);
  assert.ok(rec.filter((s) => s.t > 0.75 && s.t < 2.1).every((s) => s.right.knob === 1));
  assert.ok(rec.at(-1).right.attached && inGate(rec.at(-1), 1));
});

test('no reach while the wheel is turned far or turns fast: the stick arrives alone', () => {
  const cases = {
    far: (t) => 1.2 * Math.min(1, t),
    fast: (t) => 0.9 * Math.sin(12 * t),
    lock: (t) => 5 * Math.min(1, t),
  };
  for (const [name, wheel] of Object.entries(cases)) {
    const rec = play((t) => ({ wheel: wheel(t), gear: t < 1.5 ? 3 : 2 }), 3);
    assert.equal(trips(rec), 0, name);
    assert.ok(inGate(rec.at(-1), 2), name);
    assert.ok(inGate(rec.find((s) => s.t >= 1.7), 2), `${name}: within 0.2 s`);
  }
});

test('steering that starts during a change brings the hand back; the stick still arrives', () => {
  for (const start of [0.55, 0.62, 0.7, 0.85]) {
    const rec = play((t) => ({ gear: t < 0.5 ? 2 : 3, wheel: 4 * Math.min(1, Math.max(0, (t - start) / 0.5)) }), 3);
    const back = rec.find((s) => s.t > start && s.right.attached);
    assert.ok(back.t - start < 0.5, `back after ${back.t - start}`);
    assert.ok(inGate(rec.at(-1), 3));
  }
});

test('handbrake during a change: from the knob straight to the lever, the stick arrives', () => {
  for (const at of [0.52, 0.58, 0.66, 0.72, 0.9, 1.15]) {
    const rec = play((t) => ({ gear: t < 0.5 ? 3 : 2, hb: t >= at - 1e-9 && t < at + 0.6 ? 1 : 0 }), 3);
    const pulled = rec.find((s) => s.t >= at - 1e-9 && s.right.onLever);
    assert.ok(pulled && pulled.t - at < 0.02, `on the way at once (${pulled?.t})`);
    assert.ok(rec.find((s) => s.t >= at + 0.23).right.lever >= LEVER_AT, 'there within 0.23 s');
    assert.ok(rec.find((s) => s.t >= at + 0.35).right.lever === 1, 'pulled within 0.35 s');
    for (const s of rec) if (s.t > at && s.t < at + 0.6) assert.ok(!s.right.attached, 'never via the wheel');
    assert.ok(inGate(rec.at(-1), 2));
    assert.ok(rec.at(-1).right.attached && rec.at(-1).right.knob === 0 && rec.at(-1).right.lever === 0);
  }
});

test('a change while the handbrake is pulled moves the stick alone', () => {
  const rec = play((t) => ({ gear: t < 0.8 ? 3 : 2, hb: t > 0.3 && t < 1.5 ? 1 : 0 }), 2.5);
  assert.equal(trips(rec), 0);
  assert.ok(inGate(rec.find((s) => s.t >= 1), 2));
});

test('handbrake: the fingers close when the hand is at the grip, before it has pulled far, and it goes and comes back in time', () => {
  const rec = play((t) => ({ hb: t > 0.3 && t < 0.9 ? 1 : 0 }), 2, 240);
  for (const s of rec) if (s.right.lever > 0.65) assert.ok(s.right.open < 0.1, `open ${s.right.open} at lever ${s.right.lever}`);
  const at = rec.findIndex((s) => s.right.lever >= LEVER_AT - 1e-9), closed = rec.findIndex((s, i) => i > at && s.right.open < 0.02);
  assert.ok(Math.abs(rec[at].t - 0.3 - 0.22) < 0.012, `at the grip after ${rec[at].t - 0.3}`);
  assert.ok(rec[closed].t - 0.3 <= 0.255 && rec[closed].right.lever < 0.6, `closed after ${rec[closed].t - 0.3} at lever ${rec[closed].right.lever}`);
  assert.ok(Math.max(...rec.map((s) => s.right.open)) < 0.62);
  assert.ok(rec.find((s) => s.right.lever > 0.9).t < 0.3 + 0.35);
  assert.ok(rec.find((s) => s.t > 0.9 && s.right.attached).t < 0.9 + 0.4);
});

test('a tap of the handbrake: a full pull if the hand is half way there, else it turns round softly', () => {
  let pulls = 0, turns = 0;
  for (let tap = 0.02; tap < 0.3; tap += 0.01) {
    const fps = 240, rec = play((t) => ({ hb: t > 0.3 && t < 0.3 + tap ? 1 : 0 }), 1.5, fps), lever = rec.map((s) => s.right.lever), most = Math.max(...lever);
    if (tap > 0.15) assert.equal(most, 1, `tap of ${tap} s`);
    assert.ok(most === 1 || most < LEVER_AT, `tap of ${tap} s: no half pull (${most})`);
    if (most === 1) pulls++; else turns++;
    // One way there, one way back, no jerk in speed.
    const top = lever.indexOf(most);
    for (let i = 2; i < lever.length; i++) {
      assert.ok(i <= top ? lever[i] >= lever[i - 1] - 1e-9 : lever[i] <= lever[i - 1] + 1e-9, `tap of ${tap} s: there and back once`);
      assert.ok(Math.abs(lever[i] - 2 * lever[i - 1] + lever[i - 2]) * fps < 1.6, `tap of ${tap} s: jerk at ${i / fps}`);
    }
    assert.ok(rec.at(-1).right.attached);
  }
  assert.ok(pulls > 5 && turns > 5);
});

test('reverse and back', () => {
  const rec = play((t) => ({ gear: t < 0.5 ? 1 : t < 2.5 ? -1 : 1 }), 5);
  assert.equal(trips(rec), 2);
  assert.ok(inGate(rec.find((s) => s.t >= 1.5), -1));
  assert.ok(inGate(rec.at(-1), 1));
});

test('regrip: the fingers open a bit more than half, and the hand lands before they close', () => {
  const rec = play((t) => ({ wheel: Math.min(LOCK, REV * t) }), 2, 240);
  let most = 0;
  for (const s of rec) for (const h of [s.left, s.right]) {
    most = Math.max(most, h.open);
    if (h.lift > 0.05) assert.ok(h.open > 0.5, `lifts with open ${h.open}`);
  }
  assert.ok(most > 0.5 && most < 0.7, `open at most ${most}`);
  const lands = rec.findIndex((s, i) => i && rec[i - 1].left.moving > 0 && s.left.moving === 0);
  assert.ok(rec[lands].left.lift < 0.05 && rec[lands].left.open > 0.05, 'fingers follow the wrist');
});

test('nitro: one thumb presses, only beside its button and with the wheel near straight', () => {
  const pressed = (s) => Math.max(s.left.button, s.right.button);
  const straight = play((t) => ({ boost: t > 0.5 && t < 1.5 ? 1 : 0, gear: t < 1 ? 3 : 4 }), 3);
  assert.equal(pressed(straight.find((s) => s.t >= 0.7)), 1, 'pressed within 0.2 s');
  assert.ok(straight.every((s) => Math.min(s.left.button, s.right.button) === 0), 'one thumb, also during a gear change');
  assert.equal(pressed(straight.at(-1)), 0);
  const turned = play((t) => ({ wheel: 0.9 * Math.min(1, t * 2), boost: t > 1 ? 1 : 0 }), 2);
  assert.ok(turned.every((s) => pressed(s) === 0), 'wheel turned 0.9 rad: nobody presses');
  const away = play((t) => ({ boost: 1, wheel: t < 1 ? 0 : Math.min(3, 4 * (t - 1)) }), 3);
  assert.ok(away.filter((s) => s.wheel > 1.3).every((s) => pressed(s) === 0), 'lets go when the wheel turns away');
  assert.ok(play(() => ({ boost: 0 }), 1).every((s) => pressed(s) === 0));
});

test('idle: only after seconds of calm, lets go of nothing, and any input ends it without a jump', () => {
  const busy = play((t) => ({ gear: 4, calm: t % 2 < 1.9 ? 1 : 0 }), 20);
  assert.ok(busy.every((s) => s.left.rest === 0 && s.right.rest === 0 && Math.abs(s.right.grip - PI / 2) < 1e-9), 'calm that does not last');
  const calm = play(() => ({ gear: 4, calm: 1 }), 90);
  assert.ok(calm.filter((s) => s.t < 2).every((s) => s.left.rest === 0 && s.right.rest === 0 && s.left.open === 0));
  for (const side of ['left', 'right']) {
    assert.ok(calm.some((s) => s[side].rest > 0.4 && s[side].rest < 0.6), `${side} plays`);
    assert.ok(calm.some((s) => Math.abs(s[side].grip) > PI / 2 + 0.3), `${side} rests lower`);
  }
  assert.ok(calm.every((s) => s.left.attached && s.right.attached && s.left.open < 0.55 && s.right.open < 0.55));
  // Every end: steering, handbrake, gear, nitro, brakes. assertSane looks for jumps.
  for (let k = 0; k < 40; k++) {
    const end = 4 + k * 0.83;
    const rec = play((t) => ({
      gear: t > end && k % 5 === 0 ? 3 : 4, calm: t > end ? 0 : 1, hb: t > end && k % 5 === 1 ? 1 : 0,
      wheel: t > end && k % 5 === 2 ? Math.min(5, 6 * (t - end)) : 0, boost: t > end && k % 5 === 3 ? 1 : 0,
    }), end + 1.2, 60);
    for (const s of rec) if (s.t > end + 0.45) {
      assert.ok(s.left.rest === 0 && s.right.rest === 0, `idle ends (${k})`);
      if (k % 5 !== 2) assert.ok(Math.abs(s.left.grip + PI / 2) < 0.02, `left hand is back (${k}): ${s.left.grip}`);
    }
  }
});

test('after a wild drift the hands come home once the wheel is straight and quiet', () => {
  const rec = play((t) => ({ wheel: t < 3 ? 3.5 * Math.sin(9 * t) : 0 }), 6);
  assert.ok(Math.abs(rec.at(-1).left.grip + PI / 2) < 0.2 && Math.abs(rec.at(-1).right.grip - PI / 2) < 0.2);
});

test('30, 60, 144 and 240 frames per second give nearly the same path', () => {
  // Events lie on multiples of 1/6 s, which every rate hits exactly.
  const story = (t) => ({
    wheel: t < 4 ? 0 : t < 8 ? 4 * Math.sin(2.2 * (t - 4)) : t < 10 ? 4 * Math.sin(8.8) * Math.exp(-3 * (t - 8)) : 0,
    gear: steps([0, 1], [1, 2], [2, 3], [2.5, 4], [6, 3], [11, 4])(t), hb: (t >= 5 && t < 5.5) || (t >= 11.5 && t < 12) ? 1 : 0,
    boost: t >= 3 && t < 3.5 ? 1 : 0, calm: t >= 13 ? 1 : 0,
  });
  const at = (fps) => { const rec = play(story, 24, fps); return Array.from({ length: 24 * 6 }, (_, i) => rec[i * fps / 6]); };
  const base = at(240);
  for (const fps of [30, 60, 144]) {
    let sum = 0, n = 0;
    at(fps).forEach((s, i) => {
      for (const side of ['left', 'right']) for (const key of ['grip', 'open', 'lift', 'lever', 'knob', 'button', 'rest']) {
        const d = Math.abs(s[side][key] - base[i][side][key]);
        assert.ok(d < 0.3, `${fps} fps: ${side}.${key} differs by ${d.toFixed(3)} at t=${s.t.toFixed(2)}`);
        sum += d; n++;
      }
      const off = Math.hypot(s.stick.x - base[i].stick.x, s.stick.y - base[i].stick.y);
      assert.ok(off < 0.4, `${fps} fps: stick differs by ${off.toFixed(3)} at t=${s.t.toFixed(2)}`);
    });
    assert.ok(sum / n < 0.006, `${fps} fps: mean difference ${sum / n}`);
  }
});

test('NaN and missing input are harmless, dt 0 freezes', () => {
  const h = createSteeringHands();
  for (let i = 0; i < 60; i++) h.update(0.4, 0, DT, { gear: 2 });
  for (const args of [[NaN, NaN, DT, { gear: NaN, boost: NaN, calm: NaN }], [undefined, undefined, NaN], [Infinity, 0, DT, {}], [0.4, 0, -1, null], [0.4, 0, DT, undefined]]) h.update(...args);
  assert.ok(Math.abs(h.left.grip - 0.4 + PI / 2) < 1e-6, `a bad angle keeps the last one (${h.left.grip})`);
  assert.deepEqual(h.stick, { x: -1, y: -1 }, 'an unknown gear keeps the last one');
  for (let i = 0; i < 10; i++) h.update(0.4, 0, DT, { gear: 3 });
  const before = JSON.stringify([h.left, h.right, h.stick]);
  assert.equal(h.right.mode, 'shift');
  for (let i = 0; i < 100; i++) h.update(0.4, 0, 0, { gear: 3 });
  assert.equal(JSON.stringify([h.left, h.right, h.stick]), before);
  h.update(0.4, 0, 5, { gear: 3 });
  assert.ok(Number.isFinite(h.right.grip), 'a long pause');
});

test('a recorded drive with drifts, countersteer, handbrake and gear changes: no jump, and calm hands', () => {
  for (const [carId, drift] of [['kaido86', true], ['raijinGt', true], ['valkor', true], ['kaido86', false]]) {
    const drive = recordDrive({ carId, drift }), secs = drive.length * DT;
    const hands = createSteeringHands(), wheel = createWheelMotion(), body = createDriverMotion(), more = {};
    let prev = null, last = drive[0].gear, changes = 0, trip = 0, cut = 0, grips = 0, there = true;
    for (const car of drive) {
      const turn = wheel.update(car.steerAngle * WHEEL_RATIO, DT);
      body.update(car, DT);
      more.gear = car.gear; more.boost = car.boosting; more.calm = body.calm;
      hands.update(turn, car.handbrake, DT, more);
      const now = { t: car.t, wheel: turn, left: copy(hands.left), right: copy(hands.right), stick: { ...hands.stick } };
      assertSane(now, prev, DT);
      if (prev) {
        const on = now.right.mode === 'shift', was = prev.right.mode === 'shift';
        if (on && !was) { trip++; there = false; }
        if (now.right.knob === 1) there = true;
        if (!on && was && !there) cut++; // turned round before it reached the knob
        for (const side of ['left', 'right']) if (now[side].moving > 0 && prev[side].moving === 0) grips++;
      }
      if (car.gear !== last) { changes++; last = car.gear; }
      prev = now;
    }
    const name = `${carId} ${drift ? 'drift' : 'grip'}`, perMin = 60 / secs;
    assert.ok(changes >= 10, `${name}: ${changes} changes recorded`);
    assert.ok(trip * perMin <= 12, `${name}: ${trip * perMin} trips to the knob per minute`);
    assert.ok(cut <= 1, `${name}: ${cut} trips turned round before the knob`);
    assert.ok(trip >= (drift ? 2 : 6), `${name}: only ${trip} trips for ${changes} changes`);
    assert.ok(grips * perMin <= 125, `${name}: ${grips * perMin} regrips per minute, both hands`);
  }
});

test('a sudden countersteer does not drag the hands along: they stay on their side of the wheel', () => {
  const wheel = createWheelMotion(), hands = createSteeringHands();
  let near = -PI, longest = 0, dt = 1 / 240;
  for (let t = 0; t < 1.2; t += dt) {
    hands.update(wheel.update(t < 0.3 ? 0 : 5, dt), 0, dt);
    near = Math.max(near, hands.left.grip); longest = Math.max(longest, hands.right.grip);
  }
  assert.ok(near < 0.1, `left hand up to ${near.toFixed(2)} rad, 12 o'clock is 0`);
  assert.ok(longest < PI, `right hand down to ${longest.toFixed(2)} rad, 6 o'clock is ${PI.toFixed(2)}`);
});

test('a hand on its way to the handbrake lets the wheel turn without it', () => {
  const hands = createSteeringHands();
  for (let i = 0; i < 60; i++) hands.update(0, 0, DT);
  for (let i = 1; i <= 24; i++) {
    hands.update(-12 * i * DT, 1, DT);
    if (hands.right.lever < LEVER_AT) assert.ok(Math.abs(hands.right.grip - PI / 2) < 0.55, `right grip ${hands.right.grip}`);
  }
});

test('while the right hand is at the handbrake the wheel does not drag the left one out of sight', () => {
  const rec = play((t) => ({ hb: t > 0.3 && t < 1.8 ? 1 : 0, wheel: t < 0.6 ? 0 : -Math.min(3, 6 * (t - 0.6)) }), 3);
  for (const s of rec) if (s.right.onLever) assert.ok(s.left.attached && s.left.grip > -2.45, `left grip ${s.left.grip} at t=${s.t}`);
});

/** At 240 fps: a hand that is on its way has open fingers. They open first, and close when the hand is there. */
function assertOpenWay(h, where) {
  assert.ok(h.lift <= 0.05 || h.open >= 0.5, `${where}: lift ${h.lift}, open ${h.open}`);
  assert.ok(h.knob <= 0.02 || h.knob >= 0.97 || h.open >= 0.45, `${where}: knob ${h.knob}, open ${h.open}`);
  assert.ok(h.lever <= 0.02 || h.lever >= 0.43 || h.open >= 0.45, `${where}: lever ${h.lever}, open ${h.open}`);
}

test('the fingers open before the hand leaves and close when it is there: regrip, knob, handbrake', () => {
  const h = createSteeringHands(), more = { gear: 2 }, fps = 240;
  let t = 0;
  const go = (seconds, wheel, handbrake, each) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      t += 1 / fps;
      h.update(wheel(i / fps), handbrake, 1 / fps, more);
      for (const side of ['left', 'right']) assertOpenWay(h[side], `${side} at ${t.toFixed(3)}`);
      each?.((i + 1) / fps, h.right);
    }
  };
  go(1, () => 0, 0);
  more.gear = 3;
  let there = 0, most = 0;
  go(1.2, () => 0, 0, (at, r) => { if (!there && r.knob === 1) there = at; most = Math.max(most, r.open); });
  assert.ok(there > 0.22 && there <= 0.242, `on the knob after ${there}`);
  assert.ok(most > 0.55 && most < 0.65, `open at most ${most}`);
  let pulled = 0;
  go(0.6, () => 0, 1, (at, r) => { if (!pulled && r.lever === 1) pulled = at; });
  assert.ok(pulled > 0.32 && pulled <= 0.35, `pulled after ${pulled}`);
  assert.equal(h.right.open, 0);
  go(0.8, () => 0, 0);
  assert.equal(h.right.open, 0);
  go(1.5, (at) => Math.min(6, 6 * at), 0);
  go(1.5, (at) => Math.max(0, 6 - 6 * at), 0);
});

test('whatever comes in between, a hand in the air has open fingers and nothing snaps on the rim', () => {
  let seed = 7;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let run = 0; run < 300; run++) {
    const h = createSteeringHands(), wheel = createWheelMotion(), more = { gear: 1, boost: 0, calm: 0 }, fps = 240;
    const before = { left: h.left.grip, right: h.right.grip };
    let steer = 0, handbrake = 0;
    for (let i = 0; i < fps * 6; i++) {
      if (random() < 4 / fps) steer = (random() * 2 - 1) * (random() < 0.4 ? 5 : 2);
      if (random() < 3 / fps) handbrake = handbrake ? 0 : 1;
      if (random() < 2 / fps) more.gear = 1 + Math.floor(random() * 5);
      h.update(wheel.update(steer, 1 / fps), handbrake, 1 / fps, more);
      for (const side of ['left', 'right']) {
        const c = h[side], rate = Math.abs(c.grip - before[side]) * fps;
        before[side] = c.grip;
        assert.ok(Math.abs(c.grip) < PI + 1.5, `run ${run} step ${i}: ${side} ${c.mode} at ${c.grip}, round the wheel`);
        assert.ok(rate < 55, `run ${run} step ${i}: ${side} ${c.mode} at ${rate} rad/s`);
        assertOpenWay(c, `run ${run} step ${i} ${side} ${c.mode}`);
      }
    }
  }
});

test('reset: both hands at home at once, nothing goes on moving, as new', () => {
  const busy = (h) => {
    const more = { gear: 2, boost: 0 };
    for (let i = 0; i < 60; i++) h.update(0, 0, DT, more);
    more.gear = 5; more.boost = 1;
    for (let i = 0; i < 70; i++) h.update(i * 0.03, i > 50 ? 1 : 0, DT, more);
  };
  for (const [wheel, gear] of [[0, 1], [0, undefined], [4.5, 4], [undefined, 2]]) {
    const h = createSteeringHands(), fresh = createSteeringHands(), { left, right, stick } = h, more = { gear: gear ?? 3 };
    busy(h);
    assert.ok(h.right.mode !== 'held', h.right.mode);
    h.reset(wheel, gear);
    assert.ok(h.left === left && h.right === right && h.stick === stick, 'the same objects');
    for (const x of [left, right]) {
      assert.equal(x.mode, 'held');
      assert.deepEqual([x.open, x.lift, x.lever, x.knob, x.button, x.rest, x.moving], [0, 0, 0, 0, 0, 0, 0]);
    }
    if (gear) assert.deepEqual([stick.x, stick.y], GATE[gear]);
    const at = wheel ?? 0;
    if (at === 0) assertRest(h);
    fresh.update(at, 0, 0, more);
    for (let i = 0; i < 400; i++) {
      h.update(at, 0, DT, more); fresh.update(at, 0, DT, more);
      assert.deepEqual([copy(h.left), copy(h.right), stick.x, stick.y], [copy(fresh.left), copy(fresh.right), fresh.stick.x, fresh.stick.y], `step ${i}`);
    }
  }
});
