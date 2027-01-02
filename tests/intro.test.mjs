// The start in the dark (js/fx/intro.js): what comes when, and a camera that goes round the car without touching anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { INTRO, createIntro, revealAt, lampsAt, revAt, lampTint, paintLight } = await import('../js/fx/intro.js');
const { SAMPLES } = await import('../js/audio/samples.js');
const { createChaseCamera } = await import('../js/fx/camera.js');
const { buildTrack } = await import('../js/track/buildTrack.js');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');
const { createCar } = await import('../js/physics/car.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');

test('first the lamps, then the shape and the rev, then the world', () => {
  assert.equal(lampsAt(INTRO.lamps - 0.01), 0);
  assert.equal(lampsAt(INTRO.rev[0]), 1);
  assert.equal(revealAt(INTRO.rev[2]), 0, 'dark while it revs');
  assert.equal(revealAt(INTRO.end), 1);
  assert.equal(revealAt(INTRO.seatEnd, true), 0, 'the cut to the seat happens in the dark');
});

test('the lamps come on with the hit of the sound', () => { assert.ok(Math.abs(INTRO.lamps - SAMPLES.intro.hit) < 0.02); });

test('one rev: up from idle and back to it', () => {
  const idle = 0.13;
  assert.deepEqual(revAt(0, idle), { rpm: idle, throttle: 0 });
  const top = revAt(INTRO.rev[1], idle);
  assert.ok(top.rpm > 0.7 && top.rpm < 1 && top.throttle === 1);
  assert.deepEqual(revAt(INTRO.end, idle), { rpm: idle, throttle: 0 });
});

test('the lamps are white in the dark and have their own colour when the run begins', () => {
  const own = new THREE.Color(1.4, 0.95, 0.5), c = new THREE.Color();
  assert.deepEqual(lampTint(INTRO.reveal[0], own, c).toArray(), [1, 1, 1]);
  assert.ok(lampTint((INTRO.tint[0] + INTRO.tint[1]) / 2, own, c).g < 0.6, 'softly down in between');
  assert.ok(Math.abs(lampTint(INTRO.seatEnd - INTRO.dip, own, c).b - own.b) < 1e-9);
  assert.ok(INTRO.tint[0] >= INTRO.swing[0], 'while the camera moves');
  const lamp = { emissiveMap: null, emissive: own.clone() }, intro = createIntro({}), car = { ...view, lampGlass: lamp, spotLight: { color: own.clone() }, beam: { color: own.clone() } };
  intro.start(car, [0.6, 0.6, 2]); intro.step(1);
  for (const o of [lamp.emissive, car.spotLight.color, car.beam.color]) assert.deepEqual(o.toArray(), [1, 1, 1]);
  intro.start(car, [0.6, 0.6, 2]); intro.step(1); intro.stop(); // begun twice, ended early
  for (const o of [lamp.emissive, car.spotLight.color, car.beam.color]) assert.deepEqual(o.toArray(), own.toArray());
});

test('the light around the car has its colour, and a dark paint gives light too', () => {
  const blue = paintLight('#0f1f57'), yellow = paintLight('#f2c418');
  assert.ok(blue.b > blue.r * 3 && yellow.r > yellow.b * 3);
  assert.ok(Math.max(...paintLight('#15171b').toArray()) > 0.7);
});

const view = { lampGlass: { emissiveMap: null, emissive: new THREE.Color() }, group: new THREE.Group(), glowAt: { rest: 0.5, back: 0 } };
const crosses = (ax, az, bx, bz, w) => {
  const side = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return side(ax, az, bx, bz, w.x1, w.z1) * side(ax, az, bx, bz, w.x2, w.z2) < 0 && side(w.x1, w.z1, w.x2, w.z2, ax, az) * side(w.x1, w.z1, w.x2, w.z2, bx, bz) < 0;
};
for (const def of TRACK_DEFS) test(`the camera has room on ${def.name} and ends where the chase camera is`, () => {
  const track = buildTrack(def), car = createCar(CAR_SPECS.kaido86, 'arcade', track.spawn), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), chase = createChaseCamera(camera), intro = createIntro({});
  chase.snap(car, track);
  intro.start(view, [0.6, 0.6, 2]);
  const was = new THREE.Vector3(), dt = 1 / 60;
  for (let k = 0, over = false; !over; k++) {
    over = intro.step(dt);
    chase.update(car, dt, track);
    const to = camera.position.clone(), turned = camera.quaternion.clone(), { fov } = camera;
    intro.film(camera, car, track);
    const p = camera.position, d = Math.hypot(p.x - car.pos.x, p.z - car.pos.z);
    assert.ok(d > 2.4, `${d.toFixed(1)} m from the middle of the car`);
    assert.ok(p.y > track.heightAt(p.x, p.z) + 0.25, 'above the ground');
    for (const w of track.wallsNear(car.pos.x, car.pos.z, 12, [])) assert.ok(!crosses(car.pos.x, car.pos.z, p.x, p.z, w), `a wall between car and camera at ${intro.time.toFixed(1)} s`);
    if (k) assert.ok(was.distanceTo(p) < 0.25, `${was.distanceTo(p).toFixed(2)} m in one frame`);
    was.copy(p);
    if (over) { assert.ok(p.distanceTo(to) < 1e-3 && camera.quaternion.angleTo(turned) < 1e-2 && Math.abs(camera.fov - fov) < 1e-3, `ends ${p.distanceTo(to)} m and ${camera.quaternion.angleTo(turned)} rad away`); }
  }
});
