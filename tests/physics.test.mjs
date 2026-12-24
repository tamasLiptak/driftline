import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DT, CAR_SPECS, createCar, resetCar, setMode, stepCars, snapshotCar, restoreCar,
  FRAME_SIZE, packFrame, lerpFrame, applyFrame,
} from '../js/physics/car.js';
import { createFlatTrack, wall } from './helpers/flatTrack.mjs';

const DEG = Math.PI / 180;
const KMH = 1 / 3.6;
const SPAWN = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 };
const SPECS = Object.values(CAR_SPECS);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const input = (over = {}) => ({
  throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false, ...over,
});

/** Step one car. `control` is an input object or a function (car, t) => input. onStep may return true to stop. */
function drive(car, track, seconds, control, onStep) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const inp = typeof control === 'function' ? control(car, i * DT) : control;
    const events = stepCars([car], [inp], track);
    if (onStep && onStep(car, (i + 1) * DT, events)) return (i + 1) * DT;
  }
  return seconds;
}

/** Full throttle in a straight line until the car does `kmh`, then settle at that speed. */
function bringTo(car, track, kmh) {
  drive(car, track, 40, input({ throttle: 1 }), (c) => c.speed >= kmh * KMH);
  assert.ok(car.speed >= kmh * KMH * 0.99, `${car.spec.id} reached ${kmh} km/h`);
}

/** Simple human-like drift driver holding `targetDeg` (+ = right-hand drift). Steers and modulates the throttle. */
function driftDriver(targetDeg, { throttle = 0.75 } = {}) {
  let prev = null;
  const side = Math.sign(targetDeg);
  return (car) => {
    const slip = car.slipAngle;
    const rate = prev === null ? 0 : (slip - prev) / DT;
    prev = slip;
    const err = targetDeg * DEG - slip;
    return input({
      steer: clamp(side * 0.3 + err * 2.5 - rate * 0.35, -1, 1),
      throttle: clamp(throttle + side * err * 1.2, 0.15, 1),
    });
  };
}

/** Handbrake flick to the right (dir = 1) or left (dir = -1) until 20 degrees. */
function handbrakeEntry(car, track, dir = 1) {
  drive(car, track, 1.2, input({ steer: dir, handbrake: 1 }), (c) => c.slipAngle * dir > 20 * DEG);
  assert.ok(car.slipAngle * dir >= 20 * DEG, `${car.spec.id} handbrake entry, slip ${car.slipAngle / DEG}`);
}

function assertFinite(value, path = 'car') {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) assert.fail(`${path} is ${value}`);
  } else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) if (key !== 'spec') assertFinite(value[key], `${path}.${key}`);
  }
}

// --- engine and grip -----------------------------------------------------------------------------

const ZERO_100 = { kaido86: [6.0, 8.5], brawlerV8: [4.0, 6.0], raijinGt: [5.0, 7.0], valkor: [4.4, 5.6] };
const TOP_KMH = { kaido86: [180, 210], brawlerV8: [230, 265], raijinGt: [205, 235], valkor: [235, 260] };

for (const spec of SPECS) {
  test(`${spec.id}: 0 to 100 km/h in Arcade`, (t) => {
    const car = createCar(spec, 'arcade', SPAWN);
    const time = drive(car, createFlatTrack(), 15, input({ throttle: 1 }), (c) => c.speed >= 100 * KMH);
    t.diagnostic(`0-100 ${time.toFixed(2)} s`);
    const [lo, hi] = ZERO_100[spec.id];
    assert.ok(time >= lo && time <= hi, `0-100 in ${time.toFixed(2)} s`);
    assert.ok(Math.abs(car.pos.x) < 0.5, `launch stays straight, x ${car.pos.x}`);
  });

  test(`${spec.id}: top speed, and what boost adds`, (t) => {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    drive(car, track, 90, input({ throttle: 1 }));
    const top = car.speed * 3.6;
    drive(car, track, 60, input({ throttle: 1, boost: 1 }));
    const boosted = car.speed * 3.6;

    // Drive force: same state, same gear, with and without boost.
    const c2 = createCar(spec, 'arcade', SPAWN);
    bringTo(c2, track, 140);
    drive(c2, track, 1, input({ throttle: 1 }));
    const snap = snapshotCar(c2);
    const force = (boost) => {
      restoreCar(c2, snap);
      drive(c2, track, 0.25, input({ throttle: 1, boost }));
      return c2.driveForce;
    };
    const ratio = force(1) / force(0) - 1;
    t.diagnostic(`top ${top.toFixed(1)} km/h, boosted ${boosted.toFixed(1)} (+${((boosted / top - 1) * 100).toFixed(1)} %), force +${(ratio * 100).toFixed(1)} %`);
    const [lo, hi] = TOP_KMH[spec.id];
    assert.ok(top >= lo && top <= hi, `top speed ${top}`);
    assert.ok(boosted / top >= 1.09 && boosted / top <= 1.15, `boosted top speed x${boosted / top}`);
    // The engine makes 40 % more torque. The direct thrust also speeds the car up, so a few percent of that torque
    // go into spinning up wheels and engine instead of reaching the road.
    assert.ok(ratio >= 0.32 && ratio <= 0.45, `boost drive force +${ratio}`);
  });

  test(`${spec.id}: a full boost bar is worth using`, (t) => {
    const run = (seconds) => {
      const track = createFlatTrack();
      const car = createCar(spec, 'arcade', SPAWN);
      bringTo(car, track, 80);
      const z0 = car.pos.z;
      return drive(car, track, 20, (c, time) => input({ throttle: 1, boost: time < seconds ? 1 : 0 }), (c) => c.pos.z - z0 >= 390);
    };
    const gain = run(0) - run(3);
    t.diagnostic(`saves ${gain.toFixed(2)} s over 390 m from 80 km/h`);
    assert.ok(gain >= 0.7 && gain <= 1.6, `gain ${gain}`);
  });

  test(`${spec.id}: steady cornering grip, dry and wet`, (t) => {
    /** Best lateral acceleration in g held for one second at about 70 km/h without drifting, over a few steering amounts. */
    const grip = (mode, surface) => {
      let best = 0;
      const track = createFlatTrack({ surface });
      for (const steer of [0.3, 0.45, 0.6, 0.8, 1]) {
        const car = createCar(spec, mode, SPAWN);
        bringTo(car, track, 70);
        const hold = (c, time) => input({
          steer: steer * Math.min(1, time / 0.5),
          throttle: clamp((70 * KMH - c.speed) * 0.4 + 0.15, 0, 0.6),
        });
        drive(car, track, 0.8, hold);
        let window = [];
        let course = Math.atan2(car.vel.x, car.vel.z);
        drive(car, track, 3, hold, (c) => {
          const next = Math.atan2(c.vel.x, c.vel.z);
          let d = next - course;
          if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
          course = next;
          if (Math.abs(c.slipAngle) > 12 * DEG) window = [];
          window.push(Math.abs(d) / DT * c.speed / 9.81);
          if (window.length > 120) window.shift();
          if (window.length === 120) best = Math.max(best, window.reduce((a, b) => a + b) / 120);
        });
      }
      return best;
    };
    const dry = grip('arcade', 'asphalt'), wet = grip('arcade', 'wet');
    const simDry = grip('sim', 'asphalt'), simWet = grip('sim', 'wet');
    t.diagnostic(`arcade dry ${dry.toFixed(2)} g, wet ${wet.toFixed(2)} g; sim dry ${simDry.toFixed(2)} g, wet ${simWet.toFixed(2)} g`);
    assert.ok(dry >= 0.95 && dry <= 1.35, `dry ${dry} g`);
    assert.ok(wet > 0.3 && wet <= dry * 0.8, `arcade wet ${wet} g vs dry ${dry} g`);
    assert.ok(simWet > 0.3 && simWet <= simDry * 0.7, `sim wet ${simWet} g vs dry ${simDry} g`);
  });
}

// --- drifting ------------------------------------------------------------------------------------

for (const spec of SPECS) {
  test(`${spec.id}: handbrake entry at 80 km/h, then a held 30 degree drift`, (t) => {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    bringTo(car, track, 80);
    handbrakeEntry(car, track);
    const driver = driftDriver(30);
    drive(car, track, 1, driver);
    const v0 = car.speed * 3.6;
    let lo = 999, hi = -999;
    const held = drive(car, track, 20, driver, (c) => {
      const deg = c.slipAngle / DEG;
      if (deg < 18 || deg > 42) return true;
      lo = Math.min(lo, deg); hi = Math.max(hi, deg);
      return false;
    });
    t.diagnostic(`held ${held.toFixed(1)} s (cap 20), slip ${lo.toFixed(1)}..${hi.toFixed(1)} deg, speed ${v0.toFixed(0)} -> ${(car.speed * 3.6).toFixed(0)} km/h`);
    assert.ok(held >= 5, `held ${held} s`);
    assert.ok(car.speed * 3.6 > 40, 'the drift keeps its speed');
  });

  test(`${spec.id}: lifting the throttle in a held drift reduces the angle within 1 s`, (t) => {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    bringTo(car, track, 80);
    handbrakeEntry(car, track);
    let steer = 0;
    const driver = driftDriver(32);
    drive(car, track, 2.5, (c) => { const i = driver(c); steer += (i.steer - steer) * 0.02; return i; });
    const before = car.slipAngle / DEG;
    drive(car, track, 1, input({ steer })); // the same steering, no throttle
    const after = car.slipAngle / DEG;
    t.diagnostic(`slip ${before.toFixed(1)} -> ${after.toFixed(1)} deg with steer ${steer.toFixed(2)}`);
    assert.ok(before > 20, `was drifting, ${before}`);
    assert.ok(after < before - 5, `slip ${before} -> ${after}`);
    assert.ok(after > -15, `does not snap to the other side, ${after}`);
  });

  test(`${spec.id}: transition from +25 to -25 degrees`, (t) => {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    bringTo(car, track, 80);
    handbrakeEntry(car, track);
    drive(car, track, 2, driftDriver(30));
    let lastPlus = 0, low = 0, lowMax = 0;
    const end = drive(car, track, 4, input({ steer: -1, throttle: 0.8 }), (c, time) => {
      const deg = c.slipAngle / DEG;
      if (deg >= 25) lastPlus = time;
      low = Math.abs(deg) < 12 ? low + DT : 0;
      lowMax = Math.max(lowMax, low);
      return deg <= -25;
    });
    t.diagnostic(`transition ${(end - lastPlus).toFixed(2)} s, below 12 deg for ${lowMax.toFixed(2)} s`);
    assert.ok(car.slipAngle <= -25 * DEG, `reached ${car.slipAngle / DEG}`);
    assert.ok(end - lastPlus < 2, `took ${end - lastPlus} s`);
    assert.ok(lowMax <= 0.6, `below 12 degrees for ${lowMax} s`);
    // ... and the new drift can be caught and held.
    drive(car, track, 1, driftDriver(-30));
    drive(car, track, 2, driftDriver(-30), (c) => {
      assert.ok(c.slipAngle < -15 * DEG && c.slipAngle > -50 * DEG, `caught drift, slip ${c.slipAngle / DEG}`);
    });
  });

  /** 0.4 s handbrake, then full throttle and full lock into the turn. Returns the largest slip in degrees. */
  const keyboardScript = (mode, steerAfter = 1) => {
    const track = createFlatTrack();
    const car = createCar(spec, mode, SPAWN);
    bringTo(car, track, 80);
    let max = 0;
    const note = (c) => { max = Math.max(max, Math.abs(c.slipAngle) / DEG); };
    drive(car, track, 0.4, input({ steer: 1, handbrake: 1 }), note);
    drive(car, track, 3, input({ steer: steerAfter, throttle: 1 }), note);
    return max;
  };

  test(`${spec.id}: digital keyboard script stays under 90 degrees in Arcade`, (t) => {
    const arcade = keyboardScript('arcade');
    const sim = keyboardScript('sim');
    t.diagnostic(`max slip arcade ${arcade.toFixed(0)} deg, sim ${sim.toFixed(0)} deg`);
    assert.ok(arcade < 90, `arcade ${arcade}`);
    assert.ok(arcade > 25, `it is a real drift, ${arcade}`);
    assert.ok(sim > arcade, `sim ${sim} > arcade ${arcade}`);
  });
}

test('brawlerV8: throttle kick reaches 15 degrees without the handbrake', (t) => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.brawlerV8, 'arcade', SPAWN);
  bringTo(car, track, 60);
  drive(car, track, 0.5, input({ steer: 0.7, throttle: 0.2 }));
  const gripSlip = Math.abs(car.slipAngle) / DEG;
  const time = drive(car, track, 2, input({ steer: 0.7, throttle: 1 }), (c) => c.slipAngle > 15 * DEG);
  t.diagnostic(`slip ${gripSlip.toFixed(1)} deg before the kick, 15 deg after ${time.toFixed(2)} s`);
  assert.ok(gripSlip < 12, `was gripping, ${gripSlip}`);
  assert.ok(car.slipAngle > 15 * DEG);
});

test('brawlerV8: weight transfer (quick left-right steer) reaches 15 degrees without the handbrake', (t) => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.brawlerV8, 'arcade', SPAWN);
  bringTo(car, track, 80);
  let before = 0;
  drive(car, track, 0.45, input({ steer: -1, throttle: 0.3 }), (c) => { before = Math.max(before, Math.abs(c.slipAngle)); });
  const time = drive(car, track, 1.5, input({ steer: 1, throttle: 0.3 }), (c) => c.slipAngle > 15 * DEG);
  t.diagnostic(`15 deg after ${time.toFixed(2)} s, ${(before / DEG).toFixed(1)} deg on the first swing`);
  assert.ok(car.slipAngle > 15 * DEG, `slip ${car.slipAngle / DEG}`);
});

test('releasing everything ends a drift without a violent snap', (t) => {
  for (const spec of SPECS) {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    bringTo(car, track, 80);
    handbrakeEntry(car, track);
    drive(car, track, 2, driftDriver(32));
    let min = 0;
    drive(car, track, 3, input({ throttle: 0.2 }), (c) => { min = Math.min(min, c.slipAngle / DEG); });
    t.diagnostic(`${spec.id} counter swing ${min.toFixed(1)} deg, final ${(car.slipAngle / DEG).toFixed(1)} deg`);
    assert.ok(min > -12, `${spec.id} swings to ${min}`);
    assert.ok(Math.abs(car.slipAngle) < 4 * DEG, `${spec.id} straight again, ${car.slipAngle / DEG}`);
  }
});

// --- stability, determinism, state ---------------------------------------------------------------

/** Small seeded generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random inputs, changed every 0.05 to 0.5 s. */
function randomDriver(seed) {
  const r = rng(seed);
  let left = 0, cur = input();
  return () => {
    if (--left > 0) return { ...cur, shift: 0 };
    left = 6 + Math.floor(r() * 54);
    cur = input({
      throttle: r() < 0.6 ? r() : 0, brake: r() < 0.25 ? r() : 0, steer: r() < 0.5 ? Math.round(r() * 2 - 1) : r() * 2 - 1,
      handbrake: r() < 0.2 ? 1 : 0, boost: r() < 0.2 ? 1 : 0, shift: Math.floor(r() * 3) - 1, manual: r() < 0.3,
    });
    return cur;
  };
}

const BOX = [wall(-60, -60, 60, -60), wall(60, -60, 60, 60), wall(60, 60, -60, 60), wall(-60, 60, -60, -60)];
const patchwork = (x, z) => ['asphalt', 'wet', 'curb', 'grass', 'gravel'][(Math.floor(x / 9) * 7 + Math.floor(z / 9) * 3 + 5000) % 5];

test('stability: 60 s of random inputs and a run at 83 m/s stay finite', () => {
  for (const spec of SPECS) {
    for (const mode of ['arcade', 'sim']) {
      const check = (c) => {
        assertFinite(c);
        for (const w of c.wheels) {
          assert.ok(w.slip >= 0 && w.slip <= 1 && w.compression >= 0 && w.compression <= 1 && w.load >= 0);
        }
        assert.ok(c.rpm >= 0 && c.rpm <= 1 && c.speed < 120);
      };
      const car = createCar(spec, mode, SPAWN);
      const track = createFlatTrack({ walls: BOX, surface: patchwork });
      drive(car, track, 60, randomDriver(spec.mass + mode.length), check);
      assert.ok(Math.abs(car.pos.x) < 60 && Math.abs(car.pos.z) < 60, 'still inside the box');

      const fast = createCar(spec, mode, SPAWN);
      fast.vel.z = 83;
      drive(fast, createFlatTrack(), 2, (c, t) => input({ throttle: 1, boost: 1, steer: Math.sin(t * 3) * 0.3 }), check);
      drive(fast, createFlatTrack(), 5, (c, t) => input({ brake: t > 2 ? 1 : 0, steer: 1 }), check);
    }
  }
});

test('broken inputs never break the car', () => {
  const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  const track = createFlatTrack();
  drive(car, track, 1, input({ throttle: NaN, steer: Infinity, brake: undefined }), (c) => assertFinite(c));
  stepCars([car], [], track);
  assertFinite(car);
});

test('determinism: identical runs are equal, snapshots continue bit-identically', () => {
  const track = createFlatTrack({ walls: BOX, surface: patchwork });
  const run = () => {
    const car = createCar(CAR_SPECS.brawlerV8, 'arcade', SPAWN);
    drive(car, track, 20, randomDriver(7));
    return car;
  };
  const a = run(), b = run();
  assert.deepStrictEqual(snapshotCar(a), snapshotCar(b));
  assert.deepStrictEqual(a, b);

  const snap = JSON.parse(JSON.stringify(snapshotCar(a)));
  assert.deepStrictEqual(snap, snapshotCar(a), 'plain JSON data');
  drive(a, track, 200 * DT, randomDriver(11));
  const first = snapshotCar(a);
  restoreCar(a, snap);
  drive(a, track, 200 * DT, randomDriver(11));
  assert.deepStrictEqual(snapshotCar(a), first);

  // ... also into a fresh car object.
  const c = createCar(CAR_SPECS.brawlerV8, 'sim', SPAWN);
  restoreCar(c, snap);
  drive(c, track, 200 * DT, randomDriver(11));
  assert.deepStrictEqual(snapshotCar(c), first);
});

test('resetCar clears everything', () => {
  const track = createFlatTrack();
  const spawn = { pos: { x: 3, y: 0, z: 4 }, yaw: 1 };
  const car = createCar(CAR_SPECS.kaido86, 'sim', spawn);
  drive(car, track, 5, randomDriver(3));
  resetCar(car, spawn);
  assert.deepStrictEqual(car, createCar(CAR_SPECS.kaido86, 'sim', spawn));
  assert.ok(Math.abs(car.pos.y - car.spec.restHeight) < 1e-9);
  setMode(car, 'arcade');
  assert.equal(car.mode, 'arcade');
});

test('frames: fixed size, interpolation and round trip', () => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  drive(car, track, 3, input({ throttle: 1, steer: 0.3 }));
  const a = packFrame(car);
  drive(car, track, 0.1, input({ throttle: 1, steer: 0.3 }));
  const b = packFrame(car);
  assert.equal(a.length, FRAME_SIZE);
  assert.ok(a.every(Number.isFinite));
  const mid = lerpFrame(a, b, 0.5);
  assert.equal(mid.length, FRAME_SIZE);
  assert.ok(Math.abs(mid[2] - (a[2] + b[2]) / 2) < 1e-9);
  assert.ok(Math.abs(Math.hypot(mid[3], mid[4], mid[5], mid[6]) - 1) < 1e-9);
  const ghost = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  applyFrame(ghost, b);
  assert.ok(Math.abs(ghost.pos.z - car.pos.z) < 1e-9);
  assert.ok(Math.abs(ghost.yaw - car.yaw) < 1e-9);
  assert.ok(Math.abs(ghost.wheels[2].pos.x - car.wheels[2].pos.x) < 1e-6);
  assert.equal(ghost.gear, car.gear);
});

// --- walls ---------------------------------------------------------------------------------------

test('walls: never crossed at 20, 40, 70 m/s and 10, 45, 90 degrees', () => {
  for (const spec of SPECS) {
    for (const v of [20, 40, 70]) {
      for (const deg of [10, 45, 90]) {
        // Two collinear pieces, so the joint is tested as well. The car starts at x = 0, the wall is at x = 8.
        const track = createFlatTrack({ walls: [wall(8, -300, 8, 12), wall(8, 12, 8, 900)] });
        const yaw = deg * DEG;
        const car = createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw });
        car.vel.x = Math.sin(yaw) * v;
        car.vel.z = Math.cos(yaw) * v;
        let first = null;
        drive(car, track, 4, input({ throttle: 0.3 }), (c, t, events) => {
          assert.ok(c.pos.x < 8 - c.spec.width * 0.4, `${spec.id} ${v} m/s ${deg} deg: x ${c.pos.x}`);
          assertFinite(c);
          for (const e of events) if (e.type === 'wall' && !first) first = { impact: e.impact, nx: e.nx, car: e.car };
        });
        assert.ok(first, `${spec.id} ${v} m/s ${deg} deg: wall event`);
        const expected = v * Math.sin(yaw);
        assert.ok(Math.abs(first.impact - expected) < expected * 0.15 + 0.5, `${v} m/s ${deg} deg: impact ${first.impact}, expected ${expected}`);
        assert.ok(first.nx < -0.99, 'normal points away from the wall');
        assert.equal(first.car, car);
      }
    }
  }
});

test('walls: a glancing hit slides along and keeps most of the speed', () => {
  const track = createFlatTrack({ walls: [wall(5, -300, 5, 20), wall(5, 20, 5, 900)] });
  const car = createCar(CAR_SPECS.kaido86, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 8 * DEG });
  car.vel.x = Math.sin(8 * DEG) * 30;
  car.vel.z = Math.cos(8 * DEG) * 30;
  drive(car, track, 2, input({ throttle: 0.5 }));
  assert.ok(car.vel.z > 18, `still ${car.vel.z} m/s along the wall`);
});

test('wedged in a 90 degree corner: no jitter, and reverse gets out', (t) => {
  for (const spec of SPECS) {
    const track = createFlatTrack({ walls: [wall(-50, 10, 10, 10), wall(10, 10, 10, -50)] });
    const car = createCar(spec, 'arcade', { pos: { x: 4, y: 0, z: 4 }, yaw: 45 * DEG });
    drive(car, track, 4, input({ throttle: 1 }));
    const p0 = { x: car.pos.x, z: car.pos.z };
    let jitter = 0;
    drive(car, track, 1, input({ throttle: 1 }), (c) => { jitter = Math.max(jitter, Math.hypot(c.pos.x - p0.x, c.pos.z - p0.z)); });
    assert.ok(jitter < 0.05, `${spec.id} wedged jitter ${jitter}`);
    assert.ok(car.pos.x < 10 && car.pos.z < 10);
    const from = { x: car.pos.x, z: car.pos.z };
    drive(car, track, 3, input({ brake: 1 }));
    const moved = Math.hypot(car.pos.x - from.x, car.pos.z - from.z);
    t.diagnostic(`${spec.id} jitter ${(jitter * 1000).toFixed(1)} mm, reversed ${moved.toFixed(1)} m`);
    assert.equal(car.gear, -1);
    assert.ok(moved >= 2, `${spec.id} moved ${moved} m`);
  }
});

// --- low speed and controls ----------------------------------------------------------------------

test('parked cars stay put, flat and on an 8 % slope', (t) => {
  for (const spec of SPECS) {
    for (const mode of ['arcade', 'sim']) {
      for (const yaw of [0, 60 * DEG, 180 * DEG]) {
        for (const [slope, handbrake] of [[0.08, 1], [0, 0], [0.08, 0]]) {
          const track = createFlatTrack({ slope });
          const car = createCar(spec, mode, { pos: { x: 0, y: 0, z: 0 }, yaw });
          const { x, z } = car.pos;
          let moved = 0;
          drive(car, track, 5, input({ handbrake }), (c) => { moved = Math.max(moved, Math.hypot(c.pos.x - x, c.pos.z - z)); });
          assert.ok(moved < 0.05, `${spec.id} ${mode} yaw ${yaw} slope ${slope} hb ${handbrake}: ${moved} m`);
          assert.ok(car.speed < 0.005, `${spec.id} at rest, ${car.speed} m/s`);
          assert.equal(car.slipAngle, 0);
          assert.equal(car.groundedCount, 4);
        }
      }
    }
    const car = createCar(spec, 'arcade', SPAWN);
    drive(car, createFlatTrack(), 2, input());
    assert.ok(Math.abs(car.pos.y - spec.restHeight) < 0.005, `${spec.id} rest height ${car.pos.y}`);
  }
});

test('signs: steer right turns right, slip is positive in a right-hand drift', () => {
  const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  const track = createFlatTrack();
  bringTo(car, track, 50);
  drive(car, track, 0.5, input({ steer: 0.5, throttle: 0.2 }));
  assert.ok(car.steerAngle > 0 && car.wheels[0].steer > 0);
  assert.ok(car.yaw < 0 && car.vel.x < 0, 'right is -X when facing +Z');
  drive(car, track, 0.5, input({ steer: 1, handbrake: 1 }));
  assert.ok(car.slipAngle > 0);
  assert.ok(car.wheels[2].locked && car.wheels[2].slip > 0.3);
});

test('brake stops, then reverses; throttle drives forward again', () => {
  for (const spec of SPECS) {
    const track = createFlatTrack();
    const car = createCar(spec, 'arcade', SPAWN);
    bringTo(car, track, 100);
    const z0 = car.pos.z;
    drive(car, track, 8, input({ brake: 1 }), (c) => c.forwardSpeed <= 0.3);
    const dist = car.pos.z - z0;
    assert.ok(dist > 28 && dist < 60, `${spec.id} 100-0 in ${dist} m`);
    assert.ok(Math.abs(car.slipAngle) < 2 * DEG);
    drive(car, track, 2, input({ brake: 1 }));
    assert.ok(car.forwardSpeed < -2 && car.gear === -1, `${spec.id} reversing at ${car.forwardSpeed}`);
    drive(car, track, 3, input({ throttle: 1 }));
    assert.ok(car.forwardSpeed > 5 && car.gear >= 1);
  }
});

test('gearbox: automatic shifts up and down, manual does what it is told', () => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  const gears = [];
  drive(car, track, 20, input({ throttle: 1 }), (c, t, ev) => { for (const e of ev) if (e.type === 'shift') gears.push(e.gear); });
  assert.deepEqual(gears, [2, 3, 4, 5].slice(0, gears.length));
  assert.ok(gears.length >= 3);
  drive(car, track, 6, input({ brake: 1 }), (c) => c.speed < 8);
  assert.ok(car.gear <= 2, `gear ${car.gear}`);

  const man = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  drive(man, track, 8, input({ throttle: 1, manual: true }));
  assert.equal(man.gear, 1);
  assert.ok(man.rpm > 0.9 && man.speed < 25);
  drive(man, track, 1, (c, t) => input({ throttle: 1, manual: true, shift: t === 0 ? 1 : 0 }));
  assert.equal(man.gear, 2);
});

test('automatic: a handbrake stop leaves the car in first gear', () => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  bringTo(car, track, 120);
  assert.ok(car.gear >= 3, `gear ${car.gear} at speed`);
  drive(car, track, 8, input({ handbrake: 1 }), (c) => c.speed < 0.3);
  drive(car, track, 0.2, input());
  assert.equal(car.gear, 1);
});

test('grass and gravel slow the car down hard', () => {
  const coast = (surface) => {
    const car = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
    car.vel.z = 25;
    car.gear = 4;
    drive(car, createFlatTrack({ surface }), 2, input());
    return car.speed;
  };
  const road = coast('asphalt');
  assert.ok(road > 20);
  assert.ok(coast('grass') < road - 3 && coast('gravel') < road - 5);
});

test('landing emits an event, a car on its roof counts flippedTime', () => {
  const track = createFlatTrack();
  const car = createCar(CAR_SPECS.brawlerV8, 'arcade', SPAWN);
  car.pos.y += 1.5;
  let land = null;
  drive(car, track, 2, input(), (c, t, ev) => { for (const e of ev) if (e.type === 'land') land = Math.max(land, e.impact); });
  assert.ok(land > 3 && land < 7, `landing impact ${land}`);

  const roof = createCar(CAR_SPECS.kaido86, 'arcade', SPAWN);
  roof.quat.x = 0; roof.quat.y = 0; roof.quat.z = 1; roof.quat.w = 0;
  roof.pos.y = 1.5;
  drive(roof, track, 3, input({ throttle: 1 }), (c) => assertFinite(c));
  assert.ok(roof.flippedTime > 2, `flipped for ${roof.flippedTime} s`);
  assert.ok(roof.pos.y > 0.2 && roof.speed < 1);
});

test('one car step averages under 0.05 ms', (t) => {
  const track = createFlatTrack({ walls: BOX });
  const car = createCar(CAR_SPECS.brawlerV8, 'arcade', SPAWN);
  const inp = input({ throttle: 1, steer: 0.6 });
  const cars = [car], inputs = [inp];
  for (let i = 0; i < 2000; i++) stepCars(cars, inputs, track);
  const n = 20000;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) stepCars(cars, inputs, track);
  const ms = (performance.now() - t0) / n;
  t.diagnostic(`${(ms * 1000).toFixed(1)} us per step`);
  assert.ok(ms < 0.05, `${ms} ms`);
});

// Keyboard steering is all or nothing. Full input must not turn the front wheels so far that they plough:
// it has to corner nearly as hard as the best partial input, at a speed where the car still grips.
test('full steering input corners nearly as hard as the best partial input', () => {
  const track = createFlatTrack();
  const corner = (spec, mode, kmh, steer) => {
    const car = createCar(spec, mode, SPAWN);
    setMode(car, mode);
    while (car.speed < kmh * KMH) stepCars([car], [{ throttle: 1 }], track);
    let lat = 0, n = 0;
    for (let t = 0; t < 1.5; t += DT) {
      stepCars([car], [{ throttle: 0.2, steer }], track);
      if (t > 0.7) { lat += car.speed * car.internal.courseRate; n++; }
    }
    return Math.abs(lat / n);
  };
  for (const spec of SPECS) for (const mode of ['arcade', 'sim']) for (const kmh of [40, 60]) {
    const best = Math.max(...[0.5, 0.6, 0.7, 0.8, 0.9].map((s) => corner(spec, mode, kmh, s)));
    const full = corner(spec, mode, kmh, 1);
    assert.ok(full > best * 0.96, `${spec.id} ${mode} ${kmh} km/h: full ${full.toFixed(2)} vs best ${best.toFixed(2)} m/s²`);
  }
});
