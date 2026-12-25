// The driver seen from outside (js/car/driverFigure.js): hands on the rim, limbs, elbows, room in the cabin, sleep, one pair of hands
// with the cockpit, and where he does not appear.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { createDriverFigure } = await import('../js/car/driverFigure.js');
const { createDriverLook } = await import('../js/car/driverLook.js');
const { createControls, stickAt, stickOf, TILT } = await import('../js/car/controls.js');
const { createCockpit } = await import('../js/car/cockpit.js');
const { createCarView } = await import('../js/car/carView.js');
const { createGhostView } = await import('../js/car/ghostView.js');
const { buildModel } = await import('../js/car/model.js');
const { cabinLight } = await import('../js/car/cabinMaterial.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { createCar } = await import('../js/physics/state.js');
const { recordDrive } = await import('./helpers/recordDrive.mjs');

const CARS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'], RIM = 0.17, UPPER = 0.29, FORE = 0.27, FPS = 60, DT = 1 / FPS;
const WRIST = new THREE.Vector3(0, 0.03, 0.105);
const seats = Object.fromEntries(CARS.map((id) => [id, buildModel(CAR_SPECS[id], '#ffffff', false, null).seat]));
const drives = {};
const driveOf = (id) => (drives[id] ??= recordDrive({ carId: id, maxTime: 60 }).filter((_, i) => i % 2 === 0));
const still = (id) => createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });

/** A figure with its own controls, so that a test sees what the hands do. */
function sit(id, { wheel = true, controls = createControls(CAR_SPECS[id]) } = {}) {
  const seat = { ...seats[id] }, figure = createDriverFigure(id, seat, CAR_SPECS[id], { wheel, controls });
  return { id, seat, figure, controls, bones: figure.bones, step(car, dt = DT) { controls.update(car, dt); figure.update(car, dt); } };
}
/** m from the middle of a fist to the middle of the rim that is drawn. */
function offRim({ bones }, side) {
  const p = bones[side].hand.position.clone().sub(bones.wheel.position).applyQuaternion(bones.wheel.quaternion.clone().conjugate());
  return Math.hypot(Math.hypot(p.x, p.y) - RIM, p.z);
}
const along = (bone, length) => new THREE.Vector3(0, length, 0).applyQuaternion(bone.quaternion).add(bone.position);
const elbowOf = (d, side) => d.bones[side].fore.position;

test('the gear lever stands where the cockpit draws it', () => {
  for (const id of CARS) {
    const cockpit = createCockpit(seats[id], CAR_SPECS[id]), { uStickAt } = cabinLight(seats[id]).uniforms, mine = stickOf(id, seats[id]);
    assert.ok(mine.pivot.distanceTo(uStickAt.value) < 0.004, `${id}: ${mine.pivot.distanceTo(uStickAt.value)} m`);
    cockpit.dispose();
  }
  assert.equal(stickAt({ foot: new THREE.Vector3(0, 1, 0), knob: new THREE.Vector3(0, 1.2, 0), pose: 'tee' }).pose, 'tee');
});

test('the fists lie on the rim, at every steering angle, left and right, slow and fast, and the wheel turns with them', () => {
  for (const id of CARS) for (const time of [6, 1.5]) for (const sign of [1, -1]) {
    const d = sit(id), car = still(id);
    let held = 0;
    for (let i = 0; i < 2 * time * FPS; i++) {
      car.steerAngle = sign * CAR_SPECS[id].maxSteer * Math.sin(Math.PI * i / (2 * time * FPS)) ;
      d.step(car);
      for (const side of ['left', 'right']) {
        const h = d.controls.hands[side];
        if (h.lift > 0 || h.lever > 0 || h.knob > 0) continue;
        held++;
        assert.ok(offRim(d, side) < 0.01, `${id} ${side} at ${d.controls.turn.toFixed(2)} rad: ${offRim(d, side)} m off`);
        // Riding along: where the state says, seen on the drawn wheel.
        const at = d.bones[side].hand.position.clone().sub(d.bones.wheel.position).applyQuaternion(d.bones.wheel.quaternion.clone().conjugate());
        const grip = Math.atan2(-at.x, at.y), want = h.offset + (side === 'left' ? 0.2 : -0.2);
        assert.ok(Math.abs(Math.sin((grip - want) / 2)) < 0.01, `${id} ${side}: ${grip} on the rim, ${want} wanted`);
      }
    }
    assert.ok(held > 2 * time * FPS, 'mostly held');
    const plane = new THREE.Vector3(0, 0, 1).applyQuaternion(d.bones.wheel.quaternion), tilt = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(TILT, 0, 0));
    assert.ok(plane.distanceTo(tilt) < 1e-6, 'the wheel stays in its plane');
  }
});

test('recorded drives: limbs keep their length and hold together, elbows never turn over or jump, the shoulders stay in the chest', () => {
  for (const id of CARS) {
    const d = sit(id), last = {}, rest = { chest: d.bones.chest.position.clone(), left: d.bones.left.upper.position.clone(), right: d.bones.right.upper.position.clone() };
    let first = null;
    for (const car of driveOf(id)) {
      d.step(car);
      const { chest } = d.bones;
      for (const side of ['left', 'right']) {
        const { upper, fore, hand } = d.bones[side], s = side === 'left' ? 1 : -1, note = `${id} ${side} at ${car.t.toFixed(2)} s`;
        const wrist = WRIST.clone().applyQuaternion(hand.quaternion).add(hand.position);
        assert.ok(along(upper, UPPER).distanceTo(fore.position) < 0.03 * UPPER, `${note}: elbow open by ${along(upper, UPPER).distanceTo(fore.position)}`);
        assert.ok(along(fore, FORE).distanceTo(wrist) < 0.03 * FORE, `${note}: wrist open by ${along(fore, FORE).distanceTo(wrist)}`);
        for (const b of [upper, fore, hand]) assert.ok(b.position.toArray().every(Number.isFinite) && Math.abs(b.quaternion.length() - 1) < 1e-3 && Math.abs(b.scale.x - 1) < 1e-6 && Math.abs(b.scale.y - 1) < 0.03, `${note}: ${b.name} ${b.quaternion.length()} ${b.scale.toArray()}`);
        // Below the line from shoulder to wrist, or on the outside of it, never on top toward the inside.
        const line = wrist.clone().sub(upper.position).normalize(), out = fore.position.clone().sub(upper.position);
        out.addScaledVector(line, -out.dot(line));
        assert.ok(s * out.x * 0.6 - out.y > -0.01, `${note}: elbow at ${out.toArray().map((x) => x.toFixed(3))}`);
        const bend = new THREE.Vector3(0, 0, -1).applyQuaternion(hand.quaternion).angleTo(new THREE.Vector3(0, 1, 0).applyQuaternion(fore.quaternion));
        assert.ok(bend < 1.4, `${note}: wrist bent by ${bend} rad`);
        if (last[side]) assert.ok(last[side].distanceTo(fore.position) * FPS < 9, `${note}: elbow at ${last[side].distanceTo(fore.position) * FPS} m/s`);
        last[side] = fore.position.clone();
        // The chest carries the joint: seen from it, the shoulder hardly moves.
        const joint = upper.position.clone().sub(chest.position).applyQuaternion(chest.quaternion.clone().conjugate());
        (first ??= {})[side] ??= joint.clone();
        assert.ok(joint.distanceTo(first[side]) < 0.035, `${note}: shoulder ${joint.distanceTo(first[side])} m out of its joint`);
      }
      assert.ok(chest.position.distanceTo(rest.chest) < 0.1 && 2 * Math.acos(Math.min(1, Math.abs(chest.quaternion.w))) < 0.35, `${id}: chest at ${car.t}`);
    }
    assert.ok(last.left && last.right);
  }
});

test('the neck goes with the chest, the head looks where the car goes, and the left elbow keeps off the door', () => {
  for (const id of CARS) {
    const d = sit(id), { chest, head } = d.bones, look = createDriverLook(), up = chest.quaternion.clone(), turn = new THREE.Euler(0, 0, 0, 'ZYX');
    const neck = head.position.clone().sub(chest.position).applyQuaternion(up.clone().conjugate());
    let tipped = 0, turned = 0;
    for (const car of driveOf(id)) {
      d.step(car); look.update(car, DT);
      const at = head.position.clone().sub(chest.position).applyQuaternion(chest.quaternion.clone().conjugate());
      assert.ok(at.distanceTo(neck) < 1e-6, `${id} at ${car.t}: head ${at.distanceTo(neck)} m off the neck`);
      turn.setFromQuaternion(head.quaternion, 'ZYX');
      for (const [is, want] of [[turn.x, look.pitch], [turn.y, look.yaw], [turn.z, look.roll]]) assert.ok(Math.abs(is - want) < 1e-6, `${id} at ${car.t}: ${is} instead of ${want}`);
      tipped = Math.max(tipped, chest.quaternion.angleTo(up)); turned = Math.max(turned, Math.abs(turn.y));
      assert.ok(elbowOf(d, 'left').x < d.seat.side - 0.06, `${id} at ${car.t}: elbow at ${elbowOf(d, 'left').x}, door at ${d.seat.side}`);
    }
    assert.ok(tipped > 0.1 && turned > 0.4, `${id}: chest ${tipped}, head ${turned} rad`);
  }
});

test('he sits in the light of the cabin he is in', () => {
  const { seat, figure } = sit('kaido86');
  assert.equal(cabinLight(seat).uniforms.uBody.value, figure.mesh.matrixWorld);
});

test('no hand flicks round: on its way to a lever it keeps the way round it has set out on, and a wrist gives way in time', () => {
  for (const id of CARS) {
    const d = sit(id), last = {};
    for (const car of driveOf(id)) {
      d.step(car);
      for (const side of ['left', 'right']) {
        const q = d.bones[side].hand.quaternion.clone(), h = d.controls.hands[side], before = last[side];
        last[side] = { q, grip: h.grip };
        if (!before) continue;
        // A regrip half round the rim is as quick as steeringHands.js makes it, up to 33 rad/s; the hand adds next to nothing.
        const rate = q.angleTo(before.q) * FPS, along = Math.abs(h.grip - before.grip) * FPS;
        assert.ok(rate < Math.max(32, along + 3), `${id} ${side} at ${car.t.toFixed(2)} s, ${h.mode}: ${rate.toFixed(0)} rad/s, ${along.toFixed(0)} along the rim`);
      }
    }
  }
});

/** Half height and half width of the glove at z (hand space) from its opening down to the back of the hand, and its outline in shares of them, as js/car/driverShape.js draws it. */
const GLOVE = [[0.148, 0.034, 0.037], [0.142, 0.042, 0.0455], [0.112, 0.036, 0.0405], [0.09, 0.0225, 0.032], [0.062, 0.0205, 0.0405]];
const OUTLINE = [[-1, 0.1], [-0.76, 0.95], [-0.5, 1], [-0.25, 1.04], [0, 1], [0.25, 1.08], [0.5, 1], [0.76, 1], [1, 0.1], [0.72, -0.9], [0, -1], [-0.72, -0.9]];
/** m a point beside the glove lies outside of it, else 0. */
function besideGlove({ x, y, z }) {
  const i = GLOVE.findIndex(([at], k) => k && z >= at);
  if (z > GLOVE[0][0] || i < 0) return 0;
  const [z0, h0, w0] = GLOVE[i - 1], [z1, h1, w1] = GLOVE[i], s = (z0 - z) / (z0 - z1), a = x / (w0 + (w1 - w0) * s), b = (y - 0.03) / (h0 + (h1 - h0) * s);
  const far = Math.max(...OUTLINE.map((p, k) => { const n = OUTLINE[(k + 1) % OUTLINE.length], u = p[1] - n[1], v = n[0] - p[0]; return (a * u + b * v) / (u * p[0] + v * p[1]); }));
  return far > 1 ? (1 - 1 / far) * Math.hypot(x, y - 0.03) : 0;
}

test('the dark end of the sleeve stays in the glove while he steers, changes gear and pulls the handbrake', () => {
  const N = 6, DARK = (0.5 + 0.9 * 127) / 288; // from here on down the sleeve is dark in the picture of the driver
  for (const id of CARS) {
    const d = sit(id), car = still(id), { mesh } = d.figure, { index, attributes: { uv, position, skinIndex } } = mesh.geometry, ends = { left: [], right: [] }, p = new THREE.Vector3(), seen = new Set();
    for (let t = 0; t < index.count; t += 3) {
      const at = [0, 1, 2].map((k) => index.getX(t + k));
      if (at.every((i) => uv.getX(i) >= 0.75 && uv.getY(i) < 128 / 288) && at.some((i) => uv.getY(i) > DARK)) ends[mesh.skeleton.bones[skinIndex.getX(at[0])].name.endsWith('L') ? 'left' : 'right'].push(at);
    }
    assert.ok(ends.left.length > 20 && ends.right.length > 20, id);
    for (let i = 0; i < 7 * FPS; i++) {
      const t = i / FPS;
      car.steerAngle = t < 3 ? 0.87 * Math.sin(t * 2 * Math.PI / 3) : t > 5 && t < 6 ? 0.5 : 0;
      car.handbrake = (t > 3.5 && t < 4.2) || (t > 5.2 && t < 5.9) ? 1 : 0;
      car.gear = t > 6 ? 3 : 2;
      d.step(car);
      if (i % 3) continue;
      mesh.updateMatrixWorld(true); mesh.skeleton.update();
      if (d.controls.hands.right.lever > 0.9) seen.add('lever');
      for (const side of ['left', 'right']) {
        const toHand = d.bones[side].hand.matrixWorld.clone().invert(), points = new Map();
        const at = (v) => { if (!points.has(v)) points.set(v, mesh.applyBoneTransform(v, new THREE.Vector3().fromBufferAttribute(position, v)).applyMatrix4(mesh.matrixWorld).applyMatrix4(toHand)); return points.get(v); };
        for (const [a, b, c] of ends[side]) for (let j = 0; j < N; j++) for (let k = 0; k < N - j; k++) {
          const u = (j + 1 / 3) / N, w = (k + 1 / 3) / N;
          if (uv.getY(a) * (1 - u - w) + uv.getY(b) * u + uv.getY(c) * w < DARK) continue;
          const out = besideGlove(p.copy(at(a)).multiplyScalar(1 - u - w).addScaledVector(at(b), u).addScaledVector(at(c), w));
          assert.ok(out < 0.004, `${id}, ${t.toFixed(2)} s, ${side}: ${(out * 1000).toFixed(1)} mm beside the glove`);
        }
      }
    }
    assert.ok(seen.has('lever'), id);
  }
});

test('nothing of him goes through the roof, the door or the windscreen', () => {
  const v = new THREE.Vector3();
  for (const id of CARS) {
    const d = sit(id), { mesh } = d.figure, { cabin, side } = d.seat, n = mesh.geometry.attributes.position.count;
    let k = 0;
    for (const car of driveOf(id)) {
      d.step(car);
      if (k++ % 12) continue;
      mesh.updateMatrixWorld(true);
      for (let i = k % 7; i < n; i += 7) {
        mesh.applyBoneTransform(i, v.fromBufferAttribute(mesh.geometry.attributes.position, i));
        assert.ok(v.y < cabin.roofAt(v.x, v.z) - 0.02, `${id} at ${car.t}: ${v.toArray()} in the roof`);
        assert.ok(v.x < side, `${id} at ${car.t}: ${v.toArray()} in the door, ${side}`);
      }
    }
    // The helmet turned as far as it goes, leaning as far as it goes.
    for (const yaw of [-1.2, -0.6, 0, 0.6, 1.2]) for (const roll of [-0.16, 0.16]) for (const pitch of [-0.1, 0.1]) {
      d.bones.head.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'ZYX'));
      mesh.updateMatrixWorld(true);
      for (let i = 0; i < n; i += 5) {
        mesh.applyBoneTransform(i, v.fromBufferAttribute(mesh.geometry.attributes.position, i));
        assert.ok(v.y < cabin.roofAt(v.x, v.z) - 0.02 && v.x < side, `${id}: helmet at ${v.toArray()}`);
      }
    }
  }
});

test('the opening under the glass leaves the feet of the front pillars whole and lets him be seen', () => {
  const dense = [];
  for (let a = 0; a <= 1; a += 0.0625) for (let b = 0; a + b <= 1; b += 0.0625) dense.push([a, b]);
  for (const id of CARS) {
    const model = buildModel(CAR_SPECS[id], '#ffffff', false, null), { x, y0, y1, z0, z1, slant: [k, most] } = model.seat.open, v = new THREE.Vector3(), corner = [0, 1, 2].map(() => new THREE.Vector3());
    const cut = (p) => Math.abs(p.x) < x && p.y > y0 && p.y < y1 && p.z > z0 && p.z < z1 && Math.abs(p.x) + k * p.z < most; // as PAINT_CUT in carPaint.js
    let lid = 0;
    for (const mesh of [...model.cabin.children, ...model.group.children]) {
      if (mesh.material !== model.paint) continue;
      const { index, attributes: { position } } = mesh.geometry, n = index ? index.count : position.count;
      for (let i = 0; i < n; i += 3) {
        corner.forEach((c, j) => c.fromBufferAttribute(position, index ? index.getX(i + j) : i + j));
        for (const [a, b] of mesh.parent === model.cabin ? dense : [[1 / 3, 1 / 3]]) {
          v.set(0, 0, 0).addScaledVector(corner[0], a).addScaledVector(corner[1], b).addScaledVector(corner[2], 1 - a - b);
          if (!cut(v)) continue;
          if (mesh.parent === model.cabin) assert.fail(`${id}: a hole in the pillar at ${v.toArray().map((q) => q.toFixed(3))}`);
          lid++;
        }
      }
    }
    assert.ok(lid > 500, `${id}: the skin over seats and wheel is left out`);
  }
});

test('hidden he does nothing; when he is back he sits as if he had never been away', () => {
  const id = 'raijinGt', controls = createControls(CAR_SPECS[id]), a = sit(id, { controls }), b = sit(id, { controls }), rec = driveOf(id);
  let asleep = 0, worst = 0;
  rec.forEach((car, i) => {
    const on = Math.floor(i / 37) % 2 === 0; // wakes up in the middle of everything
    controls.update(car, DT);
    b.figure.setVisible(on);
    const before = b.bones.left.hand.position.clone(), head = b.bones.head.quaternion.clone();
    a.figure.update(car, DT); b.figure.update(car, DT);
    if (!on) { asleep++; assert.ok(b.bones.left.hand.position.equals(before) && b.bones.head.quaternion.equals(head)); return; }
    for (const side of ['left', 'right']) for (const bone of ['upper', 'fore', 'hand']) worst = Math.max(worst, a.bones[side][bone].position.distanceTo(b.bones[side][bone].position));
  });
  assert.ok(asleep > 500);
  assert.ok(worst < 0.02, `${worst} m apart`);

  // Nothing of the drive is run for a hidden figure of another player.
  const own = createDriverFigure(id, { ...seats[id] }, CAR_SPECS[id], { wheel: true });
  own.setVisible(false);
  let reads = 0;
  own.update(new Proxy(rec[0], { get(t, k) { reads++; return t[k]; } }), DT);
  assert.equal(reads, 0);
});

test('reset(), dt 0 and broken input are harmless', () => {
  const id = 'kaido86', figure = createDriverFigure(id, { ...seats[id] }, CAR_SPECS[id], { wheel: true }), rec = driveOf(id), { bones } = figure;
  const sane = () => figure.mesh.skeleton.bones.every((b) => [...b.position.toArray(), ...b.quaternion.toArray()].every(Number.isFinite));
  figure.update(rec[600], 0);
  assert.ok(sane());
  for (const car of [{}, { steerAngle: NaN, gear: NaN, vel: { x: NaN } }, rec[700], { pos: {}, vel: {} }]) for (const dt of [DT, 0, 3]) { figure.update(car, dt); assert.ok(sane()); }
  for (let i = 600; i < 700; i++) figure.update(rec[i], DT);
  const at = bones.left.hand.position.clone();
  figure.update(rec[650], 0);
  assert.ok(bones.left.hand.position.distanceTo(at) < 1e-9, 'dt 0 freezes the hands');
  figure.reset();
  figure.update(still(id), DT);
  const fresh = createDriverFigure(id, { ...seats[id] }, CAR_SPECS[id], { wheel: true });
  fresh.update(still(id), DT);
  assert.ok(bones.right.hand.position.distanceTo(fresh.bones.right.hand.position) < 1e-6 && bones.head.quaternion.angleTo(fresh.bones.head.quaternion) < 1e-6);
});

test('update makes no garbage worth a word, and disposing leaves the shared shape alone', () => {
  const id = 'raijinGt', d = sit(id), rec = driveOf(id);
  const run = (n) => { for (let i = 0; i < n; i++) d.step(rec[i % rec.length]); };
  run(4000);
  // Short bursts: the median is not disturbed by a collection in between. What is left are numbers; one matrix per bone would be 10 kB more.
  const grown = Array.from({ length: 25 }, () => { const h = process.memoryUsage().heapUsed; run(200); return (process.memoryUsage().heapUsed - h) / 200; });
  const middle = grown.sort((a, b) => a - b)[12];
  assert.ok(middle < 6000, `${middle.toFixed(0)} bytes per frame`);

  const other = sit(id), group = new THREE.Group();
  assert.equal(other.figure.mesh.geometry, d.figure.mesh.geometry, 'one shape per kind of car');
  assert.notEqual(other.figure.mesh.skeleton, d.figure.mesh.skeleton);
  group.add(other.figure.mesh);
  let freed = 0;
  other.figure.mesh.geometry.addEventListener('dispose', () => freed++);
  other.figure.dispose();
  assert.equal(freed, 0);
  assert.equal(group.children.length, 0);
});

const drivers = (root) => { const out = []; root.traverse((o) => { if (o.name === 'driver') out.push(o); }); return out; };

test('own car: seen from the outside cameras only, one pair of hands with the cockpit', () => {
  const id = 'raijinGt', scene = new THREE.Scene(), view = createCarView(scene, CAR_SPECS[id]), car = still(id), [mesh] = drivers(view.group);
  assert.equal(drivers(view.group).length, 1);
  assert.equal(mesh.castShadow, false);
  for (const [mode, on] of [['chase', true], ['cockpit', false], ['drift', true], ['hood', false], ['far', true]]) { view.setView(mode); assert.equal(mesh.visible, on, mode); }
  const wheel = view.cockpit.group.children[0], hand = view.figure.bones.left.hand;
  for (let i = 0; i < 400; i++) {
    car.steerAngle = 0.5 * Math.sin(i / 25); car.handbrake = i % 200 > 150 ? 1 : 0;
    view.setView(i % 90 > 60 ? 'cockpit' : 'chase');
    view.update(car, DT);
    if (!mesh.visible) continue;
    const h = view.cockpit.hands.left;
    if (h.lift > 0) continue;
    wheel.updateMatrix(); wheel.children[0].updateMatrix();
    const p = hand.position.clone().applyMatrix4(wheel.matrix.clone().multiply(wheel.children[0].matrix).invert());
    assert.ok(Math.hypot(Math.hypot(p.x, p.y) - RIM, p.z) < 1e-6, 'on the wheel the cockpit draws, in the same frame');
    assert.ok(Math.abs(Math.sin((Math.atan2(-p.x, p.y) - h.offset - 0.2) / 2)) < 1e-6);
  }

  // Back at the start of a run, on the spot: as in a car that was just built, not halfway back from the last pose.
  view.setView('chase');
  const slide = still(id), start = still(id), { bones } = view.figure;
  Object.assign(slide.vel, { x: 8, y: 0, z: 12 }); slide.steerAngle = -0.5; slide.handbrake = 1;
  for (let i = 0; i < 90; i++) view.update(slide, DT);
  const fresh = createCarView(scene, CAR_SPECS[id]);
  fresh.setView('chase'); fresh.update(start, DT);
  const off = () => fresh.figure.bones.head.quaternion.angleTo(bones.head.quaternion);
  assert.ok(off() > 0.3, 'he looked aside');
  view.resetFx(); view.update(start, DT);
  assert.ok(off() < 1e-6, `${off()} rad`);
  for (const side of ['left', 'right']) assert.ok(bones[side].hand.position.distanceTo(fresh.figure.bones[side].hand.position) < 1e-6);
  fresh.dispose();
  view.dispose();
  assert.equal(scene.children.length, 0);
});

test('no driver in the garage and in the ghost car', () => {
  const scene = new THREE.Scene(), view = createCarView(scene, CAR_SPECS.kaido86, { driver: false });
  view.setView('chase'); view.update(still('kaido86'), DT); view.resetFx();
  assert.equal(drivers(scene).length, 0);
  assert.equal(view.figure, null);
  view.dispose();
  const ghost = createGhostView(scene, CAR_SPECS.kaido86);
  assert.equal(drivers(scene).length, 0);
  ghost.dispose();
});
