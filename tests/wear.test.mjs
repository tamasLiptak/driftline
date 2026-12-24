import test from 'node:test';
import assert from 'node:assert/strict';
import { createWear } from '../js/car/wear.js';
import { CAR_SPECS } from '../js/physics/specs.js';
import { createCar } from '../js/physics/state.js';
import { stepCars } from '../js/physics/car.js';
import { FRAME_SIZE, applyFrame, packFrame } from '../js/physics/frame.js';
import { createFlatTrack } from './helpers/flatTrack.mjs';

const KMH = 1 / 3.6;
/** The few fields of a CarState that wear reads. */
const drive = (speed, o = {}) => ({
  speed, forwardSpeed: speed, gear: 3, brake: 0, handbrake: 0, ...o,
  wheels: [0, 1, 2, 3].map((i) => ({ slip: i < 2 ? (o.slip ?? 0) * 0.3 : o.slip ?? 0, surface: o.surface ?? 'asphalt', grounded: true })),
});
const run = (wear, car, seconds, road, dt = 1 / 60) => { for (let k = 0; k < Math.round(seconds / dt); k++) wear.update(car, dt, road); return wear; };
/** Full braking from `kmh` to a stop at 9 m/s². */
function stop(wear, kmh, road) {
  for (let v = kmh * KMH; v > 0; v -= 9 / 60) wear.update(drive(v, { brake: 1 }), 1 / 60, road);
  return wear;
}
const front = (w) => w.brakes[0], rear = (w) => w.brakes[2];

test('one hard stop from 150 km/h glows dull red, three on a downhill bright orange, the front more than the rear', () => {
  const w = stop(createWear(), 150);
  assert.ok(front(w) > 0.25 && front(w) < 0.5, `front ${front(w)}`);
  assert.ok(Math.abs(front(w) / (front(w) + rear(w)) - 0.65) < 0.03, `share ${front(w) / (front(w) + rear(w))}`);
  assert.equal(w.brakes[0], w.brakes[1]);
  assert.equal(w.brakes[2], w.brakes[3]);
  run(w, drive(30), 5); stop(w, 150);
  run(w, drive(30), 5); stop(w, 150);
  assert.ok(front(w) > 0.6 && front(w) <= 1, `after three ${front(w)}`);
  assert.ok(rear(w) < front(w) * 0.7);
});

test('the real physics gives the same picture for every car', () => {
  for (const id of Object.keys(CAR_SPECS)) {
    const car = createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }), track = createFlatTrack(), w = createWear();
    car.vel.z = 150 * KMH;
    const omega = car.vel.z / car.spec.wheelRadius;
    for (const wheel of car.wheels) wheel.omega = omega;
    car.gear = 4;
    for (let k = 0; k < 1200 && (k < 5 || car.speed > 1); k++) {
      stepCars([car], [{ throttle: 0, brake: 1, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false }], track);
      w.update(car, 1 / 120);
    }
    assert.ok(car.speed <= 1, `${id} stands`);
    assert.ok(front(w) > 0.2 && front(w) < 0.55, `${id} front ${front(w)}`);
  }
});

test('cold after 20 s of driving; air at speed cools faster than standing, rain faster still', () => {
  const hot = () => { const w = createWear(); for (let k = 0; k < 3; k++) stop(w, 150); return w; };
  const start = front(hot());
  const moving = front(run(hot(), drive(25), 20)), standing = front(run(hot(), drive(0), 20));
  assert.ok(start > 0.6 && moving < 0.09, `${start} -> ${moving}`);
  assert.ok(standing > moving * 3 && standing < start);
  assert.ok(front(run(hot(), drive(25), 4, { wet: 1, rain: 1 })) < front(run(hot(), drive(25), 4)) * 0.85);
});

test('the handbrake heats the rear only; reversing with the brake key heats nothing', () => {
  const w = run(createWear(), drive(20, { handbrake: 1 }), 3);
  assert.ok(rear(w) > 0.1 && front(w) === 0, `${rear(w)}`);
  assert.equal(front(run(createWear(), drive(8, { brake: 1, gear: -1, forwardSpeed: -8 }), 5)), 0);
});

test('sliding: dust shows after ten seconds and is full after two minutes; straight driving and a wet road leave none', () => {
  const slide = drive(18, { slip: 0.85 });
  const ten = run(createWear(), slide, 10).dust, two = run(createWear(), slide, 120).dust;
  assert.ok(ten > 0.1 && ten < 0.35, `ten ${ten}`);
  assert.ok(two > 0.95 && two <= 1, `two ${two}`);
  assert.equal(run(createWear(), drive(40), 60).dust, 0);
  assert.ok(run(createWear(), drive(18, { slip: 0.85, surface: 'wet' }), 60).dust < 0.05);
});

test('soil grows off the asphalt only, and only while the car moves', () => {
  assert.ok(run(createWear(), drive(12, { surface: 'grass' }), 3).soil > 0.15);
  assert.ok(run(createWear(), drive(12, { surface: 'gravel', slip: 1 }), 30).soil > 0.9);
  assert.equal(run(createWear(), drive(12), 30).soil, 0);
  assert.equal(run(createWear(), drive(0, { surface: 'grass' }), 30).soil, 0);
});

test('wet follows the road or the rain and dries slowly', () => {
  const w = run(createWear(), drive(20, { surface: 'wet' }), 10);
  assert.ok(w.wet > 0.8, `${w.wet}`);
  run(w, drive(20), 5);
  assert.ok(w.wet > 0.5, `${w.wet} is not dry at once`);
  run(w, drive(20), 90);
  assert.ok(w.wet < 0.05);
  assert.ok(run(createWear(), drive(0), 20, { wet: 1, rain: 0.8 }).wet > 0.7, 'rain wets a parked car');
  assert.ok(run(createWear(), drive(20, { surface: 'damp' }), 20, { wet: 0.6, rain: 0.35 }).wet < 0.8, 'drizzle leaves less');
});

test('heavy rain slowly washes dust and soil away, drizzle hardly', () => {
  const dirty = () => { const w = run(createWear(), drive(18, { slip: 0.85 }), 120); return run(w, drive(12, { surface: 'gravel', slip: 1 }), 30); };
  const heavy = run(dirty(), drive(20, { surface: 'wet' }), 60, { wet: 1, rain: 1 }), light = run(dirty(), drive(20, { surface: 'damp' }), 60,
      { wet: 0.6, rain: 0.35 });
  assert.ok(heavy.dust > 0.2 && heavy.dust < 0.7, `${heavy.dust}`);
  assert.ok(heavy.soil < 0.7);
  assert.ok(light.dust > 0.8);
});

test('a frame of 0.1 s gives nearly the same as ten of 0.01 s', () => {
  const car = drive(22, { brake: 0.7, slip: 0.8, surface: 'damp' }), road = { wet: 0.6, rain: 0.35 };
  const a = run(createWear(), car, 8, road, 0.1), b = run(createWear(), car, 8, road, 0.01);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(a.brakes[i] - b.brakes[i]) < 0.005);
  for (const k of ['dust', 'soil', 'wet']) assert.ok(Math.abs(a[k] - b[k]) < 0.005, k);
});

test('dt = 0 changes nothing, reset() clears all, the car is never written to', () => {
  const w = run(createWear(), drive(20, { brake: 1, slip: 1, surface: 'gravel' }), 5, { wet: 1, rain: 1 }), all = () => [...w.brakes, w.dust, w.soil, w.wet];
  const before = all();
  for (const dt of [0, -1, NaN, undefined]) w.update(drive(30, { brake: 1, slip: 1 }), dt);
  assert.deepEqual(all(), before);
  const { brakes } = w;
  w.reset();
  assert.deepEqual(all(), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(w.brakes, brakes, 'the same array: views may keep it');
  const car = createCar(CAR_SPECS.raijinGt, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  car.brake = 1; car.speed = 30;
  const text = JSON.stringify(car);
  w.update(car, 0.1, { wet: 1, rain: 1 });
  assert.equal(JSON.stringify(car), text);
});

test('NaN and missing fields give 0 and never throw', () => {
  const bad = [undefined, null, {}, { wheels: [] }, { speed: NaN, brake: NaN, handbrake: NaN, wheels: [{}, null, { slip: NaN, surface: 'lava' },
      undefined] }, { speed: Infinity, brake: 1, wheels: 3 }];
  for (const car of bad) {
    const w = run(createWear(), car, 1, { wet: NaN, rain: undefined });
    assert.deepEqual([...w.brakes, w.dust, w.soil, w.wet], [0, 0, 0, 0, 0, 0, 0], JSON.stringify(car));
  }
  const w = run(createWear(), { speed: 20, brake: 1, wheels: [] }, 2, null);
  assert.ok(w.brakes[0] > 0, 'brakes need no wheels');
});

test('everything stays in 0..1 whatever comes', () => {
  const w = run(createWear(), drive(90, { brake: 5, handbrake: 5, slip: 9, surface: 'gravel' }), 200, { wet: 7, rain: 9 }, 0.5);
  for (const v of [...w.brakes, w.dust, w.soil, w.wet]) assert.ok(v >= 0 && v <= 1, `${v}`);
});

test("another player's car, known from frames only, heats and gets dirty too", () => {
  const spec = CAR_SPECS.kaido86, at = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }, own = createCar(spec, 'arcade', at), other = createCar(spec, 'arcade',
      at), w = createWear();
  own.vel.z = 25; own.brake = 1;
  for (const wheel of own.wheels) wheel.slip = 0.8;
  const frame = packFrame(own, new Array(FRAME_SIZE));
  for (let k = 0; k < 120; k++) { applyFrame(other, frame); w.update(other, 1 / 60); }
  assert.ok(w.brakes[0] > 0.1 && w.dust > 0.02);
});
