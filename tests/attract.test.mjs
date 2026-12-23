// The title camera on a narrow mountain road: it films from the road, never from inside the forest or the rock.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { createAttract } = await import('../js/menu/attract.js');
const { buildTrack } = await import('../js/track/buildTrack.js');
const { TRACK_DEFS } = await import('../js/track/trackDefs.js');

const track = buildTrack(TRACK_DEFS[0]);

/** Film a car that swings from side to side down the whole pass; calls seen(camera, car, road) on every frame. */
function film(pilot, seen) {
  const camera = new THREE.PerspectiveCamera(), attract = createAttract(camera), v = 22, dt = 1 / 30;
  const car = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: v, yaw: 0, flippedTime: 0 };
  const place = (d) => {
    const p = track.pointAt(d), off = Math.sin(d / 40) * (p.width / 2 - 1.2);
    Object.assign(car.pos, { x: p.x + p.nx * off, y: p.y + 0.5, z: p.z + p.nz * off });
    Object.assign(car.vel, { x: p.tx * v, z: p.tz * v });
    car.yaw = Math.atan2(p.tx, p.tz);
  };
  if (pilot) attract.setFactory(() => ({ control: (c, d, r, out) => out }));
  place(20);
  attract.setup(track, car, { carId: 'kaido86', mode: 'arcade' });
  let hint;
  for (let d = 20; d < track.length - 60; d += v * dt) {
    if (pilot) place(d);
    attract.update(car, dt);
    const at = track.project(camera.position.x, camera.position.z, hint = track.project(car.pos.x, car.pos.z, hint).index);
    seen(camera, car, { off: Math.abs(at.lateral) - track.pointAt(at.dist).width / 2, y: track.pointAt(at.dist).y, d });
  }
}

for (const pilot of [true, false]) {
  test(`the title camera stays between the rails of the pass (${pilot ? 'driving' : 'parked'})`, () => {
    film(pilot, (camera, car, road) => {
      assert.ok(road.off < 0.8, `${road.off.toFixed(1)} m beside the road at ${road.d.toFixed(0)} m`);
      assert.ok(camera.position.y - road.y < 4.5, `${(camera.position.y - road.y).toFixed(1)} m up in the trees at ${road.d.toFixed(0)} m`);
    });
  });
}

test('the title camera does not cut from shot to shot in a hurry', () => {
  let cuts = 0, frames = 0;
  const was = new THREE.Vector3();
  film(true, (camera) => { if (frames++ && was.distanceTo(camera.position) > 4) cuts++; was.copy(camera.position); });
  assert.ok(cuts > 10 && cuts < frames / 30 / 3, `${cuts} cuts in ${(frames / 30).toFixed(0)} s`);
});
