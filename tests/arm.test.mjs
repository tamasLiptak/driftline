// The driver's arms (js/car/arm.js): stand-in without files, mirror image, reach like the plain arms, stored poses, clean-up.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { createArm, loadArms } = await import('../js/car/arm.js');
const { createArm: createPlainArm } = await import('../js/car/hands.js');
const { decodeSkin, encodeSkin } = await import('../js/car/skinFile.js');
const { buildModel } = await import('../js/car/model.js');
const { cabinLight } = await import('../js/car/cabinMaterial.js');
const { createCockpit } = await import('../js/car/cockpit.js');
const { createCarView } = await import('../js/car/carView.js');
const { NITRO_AT } = await import('../js/car/cockpitParts.js');
const { playOf, pullOf, reachOf } = await import('../js/car/driverHands.js');
const { recordDrive } = await import('./helpers/recordDrive.mjs');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { createCar, resetCar } = await import('../js/physics/state.js');
const { defaultBuild, PAINTS } = await import('../js/car/build.js');

const b = defaultBuild('raijinGt'), light = cabinLight(buildModel(CAR_SPECS.raijinGt, PAINTS[b.paint].hex, b.livery, b).seat), SHADE = [0.2, 1];
const read = async (name) => { const f = readFileSync(new URL(`../models/${name}`, import.meta.url)); return f.buffer.slice(f.byteOffset, f.byteOffset + f.length); };
const arm = (side, car = 'raijinGt') => createArm(side, car, light, SHADE);
const at = (rig, name) => { rig.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(rig.getObjectByName(name).matrixWorld); };
const near = (a, c, tolerance, note) => assert.ok(a.distanceTo(c) < tolerance, `${note}: ${a.distanceTo(c)} m apart`);

/** Places of a left hand: on the rim, crossed over, on a lever beside the seat, out of reach. */
const SHOULDER = new THREE.Vector3(0.2, -0.34, -0.02);
const FRAMES = [[[0.17, -0.2, 0.47], [0.4, 0.3, 1.4]], [[-0.02, -0.06, 0.44], [0.6, 0, 0.1]], [[0.2, -0.4, 0.3], [1.1, 0.4, 1.7]], [[0, 0.2, 0.75], [0.2, -0.3, 0.8]]]
  .map(([p, e]) => ({ position: new THREE.Vector3(...p), quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(...e)) }));
const mirror = ({ position: p, quaternion: q }) => ({ position: new THREE.Vector3(-p.x, p.y, p.z), quaternion: new THREE.Quaternion(q.x, -q.y, -q.z, q.w) });
/** Every `step`-th vertex as drawn. */
function skin(mesh, step = 97) {
  mesh.parent.updateMatrixWorld(true);
  const fist = mesh.geometry.attributes.aFist, k = mesh.material.userData.cabin.uFist.value.x, out = [];
  for (let i = 0; i < mesh.geometry.attributes.position.count; i += step) {
    const v = new THREE.Vector3().fromBufferAttribute(fist, i).multiplyScalar(k).add(new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i));
    out.push(mesh.applyBoneTransform(i, v));
  }
  return out;
}
const meshes = (a) => a.rig.children.filter((o) => o.isSkinnedMesh);

test('without files, or with a broken one, the arms are the plain ones, and one line in the console names the file', async (t) => {
  const { mock } = t.mock.method(console, 'warn', () => {}), named = () => { const said = mock.calls.map((c) => /(glove|sleeve)\.bin/.exec(c.arguments.join(' '))?.[0]); mock.resetCalls(); return said; };
  assert.equal(await loadArms(async (name) => { if (name === 'glove.bin') throw new TypeError('Failed to fetch'); return read(name); }), false);
  assert.deepEqual(named(), ['glove.bin']);
  const a = arm(1), plain = createPlainArm(1, 'raijinGt', light, SHADE);
  assert.equal(meshes(a).length, 1);
  assert.equal(a.mesh.geometry.attributes.position.count, plain.mesh.geometry.attributes.position.count);
  a.pose(SHOULDER, FRAMES[0], 0, { pose: 'lever', amount: 1 });
  assert.equal(await loadArms(async (name) => (name === 'sleeve.bin' ? new ArrayBuffer(8) : read(name))), false);
  assert.deepEqual(named(), ['sleeve.bin']);
  assert.equal(meshes(arm(1)).length, 1);
});

test('files: two meshes per arm, within the budget, sound weights', async () => {
  assert.equal(await loadArms(read), true);
  for (const [name, bytes] of [['glove.bin', 280 * 1024], ['sleeve.bin', 80 * 1024]]) assert.ok((await read(name)).byteLength <= bytes, name);
  const list = meshes(arm(1)), { arrays: { nFist } } = decodeSkin(await read('glove.bin'));
  assert.equal(list.length, 2);
  // The fourth byte says how a fold answers to the fist: kept as it is, the sleeve has none.
  for (let i = 3; i < nFist.array.length; i += 4) assert.equal(list[0].geometry.attributes.nFist.array[i], nFist.array[i]);
  assert.ok(list[1].geometry.attributes.nFist.array.every((v, i) => i % 4 !== 3 || v === 0));
  list.forEach((m, i) => {
    const g = m.geometry, { array: w } = g.attributes.skinWeight, { array: bone } = g.attributes.skinIndex;
    assert.ok(g.index.count / 3 <= [16000, 6000][i], `${g.index.count / 3} triangles`);
    for (let v = 0; v < w.length; v += 4) {
      assert.equal(w[v] + w[v + 1] + w[v + 2] + w[v + 3], 255);
      for (let c = 0; c < 4; c++) assert.ok(bone[v + c] < m.skeleton.bones.length);
    }
    for (const a of ['position', 'normal', 'aFist', 'nFist', 'uv', 'aGrain']) assert.ok(g.attributes[a].array.every(Number.isFinite), a);
  });
});

test('the rest pose of the bones leaves every vertex where the file has it', () => {
  const list = meshes(arm(1));
  for (const m of list) m.skeleton.pose();
  for (const m of list) for (let i = 0; i < m.geometry.attributes.position.count; i += 61) {
    const v = new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, i);
    near(m.applyBoneTransform(i, v.clone()), v, 1e-5, `vertex ${i}`);
  }
});

/** The frame moved by the way `t` of a pose, as hand and wrist see it. */
const shifted = ({ position, quaternion }, t = [0, 0, 0]) => ({ position: new THREE.Vector3(...t).applyQuaternion(quaternion).add(position), quaternion });
/** The real files with other ways in their poses. */
const readWith = (ways) => async (name) => {
  const buffer = await read(name);
  if (name !== 'glove.bin') return buffer;
  const file = decodeSkin(buffer);
  for (const [pose, p] of Object.entries(file.info.poses)) if (ways[pose]) p.t = ways[pose]; else delete p.t;
  return encodeSkin(file);
};

test('a pose moves hand and wrist against the frame, mirrored on the right; the bar stays; without a way nothing moves', async () => {
  const ways = { rim: [0.004, 0.005, -0.02], loose: [0.002, 0.012, -0.01], open: [0, 0.03, 0.01], lever: [-0.01, 0, 0.02] };
  assert.equal(await loadArms(readWith(ways)), true);
  const left = arm(1), right = arm(-1), frame = FRAMES[0], bar = left.mesh.material.userData.cabin.uBar.value;
  const check = (t, note) => {
    const f = shifted(frame, t), wrist = new THREE.Vector3(0, 0.03, 0.105).applyQuaternion(f.quaternion).add(f.position);
    near(at(left.rig, 'hand'), f.position, 1e-6, `${note}, hand`);
    near(at(left.rig, 'wrist'), wrist, 1e-6, `${note}, wrist`);
    near(at(right.rig, 'hand'), f.position.clone().setX(-f.position.x), 1e-6, `${note}, right hand`);
    near(new THREE.Vector3(bar.x, bar.y, bar.z), frame.position, 1e-6, `${note}, bar`);
  };
  const pose = (...how) => { left.pose(SHOULDER, frame, ...how); right.pose(SHOULDER.clone().setX(-SHOULDER.x), mirror(frame), ...how); };
  pose(0); check(ways.rim, 'rim');
  pose(1); check(ways.open, 'open');
  pose(0.3); check(ways.rim.map((v, i) => (v + ways.loose[i]) / 2), 'half way to loose');
  pose(0, { pose: 'lever', amount: 0.5 }); check(ways.rim.map((v, i) => (v + ways.lever[i]) / 2), 'half on the lever');
  pose(0, { pose: 'relaxed', amount: 1 }); check([0, 0, 0], 'relaxed');
  assert.equal(await loadArms(read), true);
});

test('hand and wrist are where the plain arm has them, the elbow too', async () => {
  const { t } = decodeSkin(await read('glove.bin')).info.poses.rim;
  const a = arm(1), plain = createPlainArm(1, 'raijinGt', light, SHADE), [, fore, hand] = plain.rig.children;
  for (const [i, bar] of FRAMES.entries()) {
    const frame = shifted(bar, t);
    a.pose(SHOULDER, bar, 0); plain.pose(SHOULDER, frame, 0);
    near(at(a.rig, 'hand'), hand.position, 1e-6, `hand ${i}`);
    near(at(a.rig, 'fore'), fore.position, 1e-6, `elbow ${i}`);
    const wrist = new THREE.Vector3(0, 0.03, 0.105).applyQuaternion(frame.quaternion).add(frame.position);
    near(at(a.rig, 'wrist'), wrist, 1e-6, `wrist ${i}`);
    near(at(a.rig, 'cuff'), wrist, 1e-6, `cuff ${i}`);
  }
});

test('the right arm is the mirror image of the left one, its triangles face outward too', () => {
  const left = arm(1), right = arm(-1);
  for (const [i, frame] of FRAMES.entries()) {
    left.pose(SHOULDER, frame, 0.3); right.pose(new THREE.Vector3(-SHOULDER.x, SHOULDER.y, SHOULDER.z), mirror(frame), 0.3);
    meshes(left).forEach((m, k) => {
      const r = skin(meshes(right)[k]);
      skin(m).forEach((v, n) => near(v.setX(-v.x), r[n], 2e-5, `frame ${i}, mesh ${k}, sample ${n}`));
    });
  }
  const u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3();
  for (const m of [...meshes(left), ...meshes(right)]) {
    const { position, normal } = m.geometry.attributes, idx = m.geometry.index.array;
    let same = 0;
    for (let t = 0; t < idx.length; t += 3) {
      u.fromBufferAttribute(position, idx[t]); v.fromBufferAttribute(position, idx[t + 1]).sub(u); w.fromBufferAttribute(position, idx[t + 2]).sub(u);
      if (v.cross(w).dot(n.fromBufferAttribute(normal, idx[t])) >= 0) same++;
    }
    assert.ok(same / (idx.length / 3) > 0.97, `${same} of ${idx.length / 3} triangles`);
  }
});

test('open 0 and 1 and a grasp of 1 end exactly at the stored poses', async () => {
  const { info } = decodeSkin(await read('glove.bin')), a = arm(1), fingers = a.mesh.skeleton.bones;
  const is = (name) => {
    const q = info.poses[name].q.flat(), stored = new THREE.Quaternion();
    for (let i = 1; i < info.bones.length; i++) assert.ok(fingers[i].quaternion.angleTo(stored.fromArray(q, i * 4).normalize()) < 3e-3, `${name}, ${info.bones[i].name}`);
    assert.ok(Math.abs(a.mesh.material.userData.cabin.uFist.value.x - info.poses[name].fist) < 1e-6, `${name}, fist`);
  };
  a.pose(SHOULDER, FRAMES[0], 0); is('rim');
  a.pose(SHOULDER, FRAMES[0], 1); is('open');
  for (const pose of ['lever', 'tee', 'knob', 'button', 'relaxed', 'loose']) { a.pose(SHOULDER, FRAMES[0], 0.4, { pose, amount: 1 }); is(pose); }
  a.pose(SHOULDER, FRAMES[0], 0, { pose: 'lever', amount: 0 }); is('rim');
  // Near 12 o'clock the hand is tipped against the wheel: a grip of its own keeps the thumb out of the rim.
  a.pose(SHOULDER, FRAMES[0], 0, { pose: 'lever', amount: 0, turn: 0.1 }); is('rim');
  a.pose(SHOULDER, FRAMES[0], 0, { pose: 'lever', amount: 0, turn: 0.52 }); is('rimTop');
  a.pose(SHOULDER, FRAMES[0], 1, { pose: 'lever', amount: 0, turn: 0.52 }); is('open');
  a.pose(SHOULDER, FRAMES[0], 0, { pose: 'lever', amount: 1, turn: 0.52 }); is('lever');
});

/** Lowest height over the rim tube (m) of the thumb, the wheel tipped `turn` rad against a hand at 12 o'clock. */
function thumbOverRim(a, turn) {
  const R = 0.17, r = 0.0175, s = Math.sin(turn), c = Math.cos(turn), { skinIndex, skinWeight } = a.mesh.geometry.attributes, { bones } = a.mesh.skeleton;
  return Math.min(...skin(a.mesh, 1).map((v, i) => {
    let main = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, main)) main = k;
    if (!bones[skinIndex.getComponent(i, main)].name.startsWith('thumb')) return Infinity;
    return Math.hypot(Math.hypot(v.x, v.y * c - v.z * s + R) - R, v.y * s + v.z * c) - r;
  }));
}

test('the thumb stays out of the rim however the hand is tipped against the wheel', () => {
  const a = arm(1), frame = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, shoulder = new THREE.Vector3(0.1, -0.1, 0.5);
  for (const deg of [0, 6, 12, 20, 29, 34]) {
    const turn = deg * Math.PI / 180;
    a.pose(shoulder, frame, 0, { pose: 'lever', amount: 0, turn });
    const height = thumbOverRim(a, turn);
    assert.ok(height > -0.0025, `${deg} deg: ${(height * 1000).toFixed(1)} mm`);
  }
});

test('the wrist never shears: cuff and end of the glove turn as one, the forearm turns in small steps', () => {
  const a = arm(1), bone = (n) => a.rig.getObjectByName(n).quaternion, toArm = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  for (const frame of FRAMES) {
    a.pose(SHOULDER, frame, 0);
    assert.ok(bone('wrist').clone().multiply(toArm).angleTo(bone('cuff')) < 1e-6);
    const steps = [['fore', 'twist0'], ['twist0', 'twist1'], ['twist1', 'twist2']].map(([p, q]) => bone(p).angleTo(bone(q)));
    assert.ok(Math.max(...steps) <= Math.PI / 3 + 1e-6 && Math.max(...steps) - Math.min(...steps) < 1e-3, steps.join());
  }
});

test('the thumb that presses lies on the point it is given; a finger that plays leaves the others alone', () => {
  const a = arm(1), frame = FRAMES[0], thumb = () => { a.rig.updateMatrixWorld(true); return new THREE.Vector3(0, 0, -0.0178).applyMatrix4(a.rig.getObjectByName('thumb2').matrixWorld); };
  a.pose(SHOULDER, frame, 0, { pose: 'button', amount: 1 });
  for (const off of [[0, 0, 0], [0.006, 0.004, 0], [-0.005, 0, 0.008]]) {
    const at = new THREE.Vector3(...off).add(thumb());
    a.pose(SHOULDER, frame, 0, { pose: 'lever', amount: 0, press: 1, at });
    near(thumb(), at, 5e-4, `thumb ${off}`);
    a.pose(SHOULDER, frame, 0, { pose: 'button', amount: 1 });
  }
  a.pose(SHOULDER, frame, 0);
  const before = a.mesh.skeleton.bones.map((b) => b.quaternion.clone());
  a.pose(SHOULDER, frame, 0, { pose: 'lever', amount: 0, play: [0, 0.5, 0, 0, 0] });
  a.mesh.skeleton.bones.slice(0, 16).forEach((b, i) => assert.equal(b.quaternion.angleTo(before[i]) > 0.02, i >= 4 && i <= 6, b.name));
});

/** A car with its driver, the state that moves it, and what the tests ask of both. */
function drive(id) {
  const build = defaultBuild(id), { seat } = buildModel(CAR_SPECS[id], PAINTS[build.paint].hex, build.livery, build), cockpit = createCockpit(seat, CAR_SPECS[id]);
  cockpit.setActive(true);
  const all = [], brake = cockpit.group.children.find((g) => g.children.length === 2 && g.children.every((m) => m.isMesh) && Math.abs(g.position.x - 0.13) < 1e-6);
  cockpit.group.traverse((o) => { if (o.isSkinnedMesh) all.push(o); });
  const gloves = { left: all[0], right: all[2] }, sleeves = { left: all[1], right: all[3] };
  const car = { steerAngle: 0, handbrake: 0, gear: 2, boosting: 0, slipAngle: 0, vel: { x: 0, y: 0, z: 0 }, pos: { x: 0, y: 0, z: 0 }, left: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, forward: { x: 0, y: 0, z: 1 } };
  const step = (dt = 1 / 60) => { cockpit.update(car, dt); cockpit.group.updateMatrixWorld(true); };
  step(); // the first update sets the driver down
  /** Puts the hands by hand: the steps of js/car/steeringHands.js are off. */
  const put = (left, right, stick = { x: 0, y: 0 }) => {
    const zero = { open: 0, lift: 0, lever: 0, knob: 0, button: 0, rest: 0 }, { hands } = cockpit;
    hands.update = () => {};
    Object.assign(hands.left, zero, { grip: -Math.PI / 2 }, left); Object.assign(hands.right, zero, { grip: Math.PI / 2 }, right); Object.assign(hands.stick, stick);
    for (let i = 0; i < 20; i++) step();
  };
  /** m inside the rim (+) or outside of it. */
  const q = new THREE.Vector3(), tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.38), f = new THREE.Vector3();
  const inRim = (p) => { q.copy(p).sub(seat.wheel).applyQuaternion(tilt); return 0.0175 - Math.hypot(Math.hypot(q.x, q.y) - 0.17, q.z); };
  /** m inside the handbrake, taken as a round bar. */
  const inBrake = (p) => { q.copy(p).applyMatrix4(toBrake); return 0.0172 - Math.hypot(q.x, q.y - THREE.MathUtils.clamp(q.y, 0, 0.265), q.z); };
  const toBrake = new THREE.Matrix4();
  /** The deepest of every `every`-th vertex as drawn. Goes over a whole drive: no garbage, no second update of the matrices. */
  const deepest = (mesh, inside, every = 5) => {
    const { aFist, position } = mesh.geometry.attributes, k = mesh.material.userData.cabin.uFist.value.x, p = new THREE.Vector3();
    toBrake.copy(brake.matrixWorld).invert();
    let most = -1;
    for (let i = 0; i < position.count; i += every) most = Math.max(most, inside(mesh.applyBoneTransform(i, p.fromBufferAttribute(aFist, i).multiplyScalar(k).add(f.fromBufferAttribute(position, i)))));
    return most;
  };
  const { uniforms: light } = cabinLight(seat); // shared by the whole cabin
  return { seat, cockpit, car, brake, step, put, gloves, sleeves, inRim, inBrake, deepest, light };
}
const IDS = ['raijinGt', 'kaido86', 'brawlerV8', 'valkor'];

test('the gear lever: at rest its geometry stands as it is stored, and its foot does not move', () => {
  for (const id of IDS) {
    const { put, cockpit, light } = drive(id), marked = [];
    put({}, {});
    assert.deepEqual([light.uStick.value.x, light.uStick.value.y, light.uPress.value.x, light.uPress.value.y], [0, 0, 0, 0]);
    cockpit.group.traverse((o) => { if (o.geometry?.attributes.aMove) marked.push(o); });
    let stick = 0, foot = 0;
    for (const { geometry: { attributes: { aMove, position } } } of marked) for (let i = 0; i < aMove.count; i++) {
      const share = aMove.getX(i);
      if (share > 0) { stick++; assert.ok(Math.hypot(position.getX(i) - light.uStickAt.value.x, position.getZ(i) - light.uStickAt.value.z) < 0.12, id); }
      if (share > 0 && share < 0.02) foot++;
    }
    assert.ok(stick > 500 && foot > 0, `${id}: ${stick} vertices move, ${foot} hardly`);
    put({}, {}, { x: -1, y: 1 });
    const h = 0.17 + 0.07, along = light.uStick.value.x * h, across = -light.uStick.value.y * h;
    assert.ok(along > 0.02 && along < 0.035 && across > 0.012 && across < 0.022, `${id}: ${along} ${across}`);
  }
});

test('a second car of the same kind keeps its own gear lever and its own buttons', () => {
  const mine = drive('raijinGt'), other = drive('raijinGt');
  other.put({}, {});
  mine.put({ button: 1 }, { knob: 1 }, { x: 1, y: 1 });
  assert.ok(mine.light.uStick.value.x > 0.05 && mine.light.uPress.value.x > 0.001);
  assert.deepEqual([...other.light.uStick.value.toArray(), ...other.light.uPress.value.toArray()], [0, 0, 0, 0]);
});

test('in every gate of every car the hand is on the knob', () => {
  for (const id of IDS) {
    const { put, cockpit, gloves, light } = drive(id), hand = gloves.right.skeleton.bones[0], from = new THREE.Matrix4();
    let rest = null;
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
      put({}, { knob: 1 }, { x, y });
      const { uStick: { value: lean }, uStickAt: { value: pivot } } = light;
      // The hand in the space of the lever: there it must not move.
      from.makeTranslation(pivot).multiply(new THREE.Matrix4().makeRotationZ(lean.y)).multiply(new THREE.Matrix4().makeRotationX(lean.x)).multiply(new THREE.Matrix4().makeTranslation(pivot.clone().negate())).invert();
      const place = hand.getWorldPosition(new THREE.Vector3()).applyMatrix4(from);
      rest ??= place;
      near(place, rest, 0.004, `${id}, gate ${x} ${y}`);
    }
    assert.ok(cockpit.group.visible);
  }
});

test('the thumb lies on the nitro button and goes down with it, at every grip the button is pressed from', () => {
  for (const id of IDS) {
    const { put, seat, gloves, light } = drive(id), tilt = new THREE.Vector3(1, 0, 0);
    for (const side of [1, -1]) for (const off of [-0.2, 0, 0.2]) for (const button of [0.7, 1]) {
      const h = { grip: -side * (Math.PI / 2 + off), button };
      put(side > 0 ? h : {}, side > 0 ? {} : h);
      const deep = button === 1 ? 0.002 : 0, bone = gloves[side > 0 ? 'left' : 'right'].skeleton.bones[15];
      assert.ok(Math.abs(light.uPress.value[side > 0 ? 'x' : 'y'] - deep) < 1e-6);
      const tip = new THREE.Vector3(0, 0, -0.0178).applyMatrix4(bone.matrixWorld).sub(seat.wheel).applyAxisAngle(tilt, 0.38);
      near(tip, NITRO_AT.clone().setX(side * NITRO_AT.x).add(new THREE.Vector3(0, 0, deep - 0.0074)), 0.0025, `${id}, side ${side}, ${off}`);
    }
  }
});

test('no part of a hand that holds the rim lies more than 1.5 mm in it, wherever it holds', () => {
  const { put, gloves, inRim, deepest, cockpit } = drive('raijinGt');
  cockpit.motion.update = () => {};
  cockpit.motion.tight = 1; // the firm grip; a loose one is further away
  for (let past = 0.45; past > -4.2; past -= 0.31) {
    put({ grip: past }, { grip: -past });
    for (const side of ['left', 'right']) { const d = deepest(gloves[side], inRim, 3); assert.ok(d < 0.0015, `${side} at ${past.toFixed(2)}: ${(d * 1000).toFixed(1)} mm`); }
  }
});

test('the hand lies round the knob, not in it', () => {
  for (const id of IDS) {
    const { put, cockpit, gloves } = drive(id), knob = [], p = new THREE.Vector3(), on = new THREE.Vector3(), n = new THREE.Vector3();
    put({}, { knob: 1 });
    // The knob is what moves as a whole with the lever.
    cockpit.group.traverse(({ geometry: g, matrixWorld, isSkinnedMesh }) => {
      if (!g?.attributes.aMove || isSkinnedMesh) return;
      const { aMove, position } = g.attributes, corner = (i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
      for (let i = 0; i < g.index.count; i += 3) {
        const at = [0, 1, 2].map((k) => g.index.getX(i + k));
        if (at.every((k) => aMove.getX(k) > 0.99)) knob.push(new THREE.Triangle(...at.map(corner)));
      }
    });
    assert.ok(knob.length > 100, id);
    let most = -1;
    for (const v of skin(gloves.right, 9)) {
      let least = 1, deep = -1;
      for (const t of knob) {
        t.closestPointToPoint(v, on);
        const d = on.distanceTo(v);
        if (d < least - 1e-7) { least = d; deep = p.copy(on).sub(v).dot(t.getNormal(n)) > 0 ? d : -d; }
      }
      if (deep < 0.02) most = Math.max(most, deep); // deeper than the knob is thick: a point far off that sees an open edge from behind
    }
    assert.ok(most < 0.0025, `${id}: ${(most * 1000).toFixed(1)} mm in the knob`);
    assert.ok(most > -0.002, `${id}: ${(-most * 1000).toFixed(1)} mm off the knob`);
  }
});

test('a hand that comes from the top of the rim or from across it takes its sleeve past the handbrake, not through it', () => {
  for (const id of IDS) {
    const { put, step, cockpit: { hands }, sleeves, inBrake, deepest } = drive(id);
    for (const grip of [-0.4, -0.1, 0.2, 0.5, 0.8]) {
      put({}, { grip, open: 0.6 });
      for (let lever = 0.05; lever < 0.3; lever += 0.01) {
        hands.right.lever = lever;
        step(); step();
        const deep = deepest(sleeves.right, inBrake, 16);
        assert.ok(deep < 0, `${id} from ${grip}, lever ${lever.toFixed(2)}: ${(deep * 1000).toFixed(1)} mm`);
      }
    }
  }
});

/** Everything a drive can ask of the hands within 15 s, without a step in the steering. */
function series(car, t) {
  car.steerAngle = t > 2 && t < 2 + 4 * Math.PI / 1.9 ? 0.55 * Math.sin((t - 2) * 1.9) : 0;
  car.gear = t < 1 ? 2 : t < 5 ? 3 : t < 10 ? 2 : t < 11.5 ? 3 : 4;
  car.handbrake = (t > 3 && t < 3.6) || (t > 5.2 && t < 5.28) || (t > 10.1 && t < 10.7) ? 1 : 0; // the second one is a tap, the third comes with the hand on the gear lever
  car.boosting = t > 12.8 && t < 13.8 ? 1 : 0;
}

/**
 * How deep (m) the gloves lie in the rim and glove and sleeve in the handbrake in this frame. The right glove may lie in the
 * handbrake once it holds it: from `lever` 0.4 on that is `grip`. A hand that just goes on holding is looked at less closely.
 */
function depths({ cockpit: { hands }, gloves, sleeves, inRim, inBrake, deepest }) {
  const out = { rim: -1, brake: -1, grip: -1 };
  for (const side of ['left', 'right']) {
    const h = hands[side], every = h.mode === 'held' && h.since > 0.1 ? 151 : 16;
    out.rim = Math.max(out.rim, deepest(gloves[side], inRim, every));
    if (side === 'left') continue;
    const d = deepest(gloves.right, inBrake, every);
    if (h.lever > 0.4) out.grip = d; else out.brake = Math.max(d, deepest(sleeves.right, inBrake, every));
  }
  return out;
}

/** Checks each frame, and says where a hand is when it fails. */
function clean(d, note) {
  const { rim, brake, grip } = depths(d), h = d.cockpit.hands, mm = (x) => `${(x * 1000).toFixed(1)} mm`;
  const where = () => `${note}, left ${h.left.mode} ${h.left.lift.toFixed(2)}, right ${h.right.mode} ${h.right.lift.toFixed(2)} knob ${h.right.knob.toFixed(2)} lever ${h.right.lever.toFixed(2)}`;
  assert.ok(rim < 0.003, `${where()}: ${mm(rim)} in the rim`);
  assert.ok(brake < 0.004, `${where()}: ${mm(brake)} in the handbrake`);
  assert.ok(grip < 0.0055, `${where()}: ${mm(grip)} in the grip of the handbrake`);
}

test('in no frame of a run with everything in it a hand goes through rim or handbrake', () => {
  for (const id of IDS) {
    const d = drive(id), seen = { regrip: 0, knob: 0, lever: 0 };
    for (let i = 0; i < 900; i++) {
      series(d.car, i / 60);
      d.step();
      clean(d, `${id}, ${(i / 60).toFixed(2)} s`);
      const { left, right } = d.cockpit.hands;
      if (left.moving || right.moving) seen.regrip++;
      if (right.knob > 0 && right.knob < 1) seen.knob++;
      if (right.lever > 0 && right.lever < 0.5) seen.lever++;
    }
    assert.ok(seen.regrip > 60 && seen.knob > 60 && seen.lever > 40, `${id}: ${JSON.stringify(seen)}`);
  }
});

test('in no frame of a real drive either; and the wrists never move by jerks', () => {
  for (const id of IDS) {
    const d = drive(id), states = recordDrive({ carId: id }), { cockpit, gloves, brake } = d, last = {}, speed = {};
    for (let i = 0; i < states.length; i += 2) {
      cockpit.update(states[i], 1 / 60);
      for (const o of [gloves.left.parent, gloves.right.parent, brake]) o.updateMatrixWorld(true);
      const note = `${id}, ${(i / 120).toFixed(2)} s`;
      clean(d, note);
      for (const side of ['left', 'right']) {
        const p = gloves[side].skeleton.bones[0].getWorldPosition(new THREE.Vector3()), v = last[side] && p.clone().sub(last[side]).multiplyScalar(60);
        // 4.5 m/s from one frame to the next is what the fastest regrip on a whirling wheel needs; the steady limit is in the next test.
        if (speed[side]) assert.ok(v.distanceTo(speed[side]) < 4.5, `${note}, ${side} ${cockpit.hands[side].mode}: ${v.distanceTo(speed[side]).toFixed(2)} m/s`);
        last[side] = p; speed[side] = v;
      }
    }
  }
});

/**
 * How far (m) a point lies behind the first thing in front of the steering wheel: dash, dials, vents. The still parts of the cabin as
 * heights over the plane of the wheel, one for every 2 mm.
 */
function dashOf({ cockpit, seat, brake }) {
  const HALF = 0.3, CELL = 0.002, N = Math.round(2 * HALF / CELL) + 1, front = new Float32Array(N * N).fill(9), p = new THREE.Vector3(), tri = [0, 0, 0].map(() => new THREE.Vector3());
  const toWheel = new THREE.Matrix4().makeRotationX(0.38).setPosition(seat.wheel).invert(), cell = (x, y) => (Math.abs(x) < HALF && Math.abs(y) < HALF ? Math.round((y + HALF) / CELL) * N + Math.round((x + HALF) / CELL) : -1);
  const spin = cockpit.group.getObjectByName('wheel rim').parent;
  cockpit.group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.parent === spin || o.parent === brake) return;
    const { attributes: { position, aMove }, index } = o.geometry, all = position.clone().applyMatrix4(toWheel.clone().multiply(o.matrixWorld));
    for (let t = 0; t < (index ?? all).count; t += 3) {
      const at = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      if (aMove && at.some((k) => aMove.getX(k) > 0)) continue; // the gear lever
      at.forEach((k, i) => tri[i].fromBufferAttribute(all, k));
      const [A, B, C] = tri;
      if (Math.min(A.x, B.x, C.x) > HALF || Math.max(A.x, B.x, C.x) < -HALF || Math.min(A.y, B.y, C.y) > HALF || Math.max(A.y, B.y, C.y) < -HALF) continue;
      const n = Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / CELL * 1.4) || 1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        p.copy(A).multiplyScalar(1 - (i + j) / n).addScaledVector(B, i / n).addScaledVector(C, j / n);
        const c = cell(p.x, p.y);
        if (c >= 0 && p.z > 0 && p.z < front[c]) front[c] = p.z;
      }
    }
  });
  return (v) => { p.copy(v).applyMatrix4(toWheel); const c = cell(p.x, p.y); return c < 0 ? -1 : p.z - front[c]; };
}

test('no glove goes into the dash: from lock to lock, quick and slow, while the hands change their grip and while they hold', () => {
  for (const id of IDS) {
    const d = drive(id), { cockpit, car, step, gloves, deepest } = d, inDash = dashOf(d), max = CAR_SPECS[id].maxSteer, seen = { left: 0, right: 0 };
    for (const dir of [1, -1]) for (const T of [0.35, 0.6, 1, 2]) for (const share of [1, 0.6]) {
      cockpit.reset();
      for (let t = 0; t < 2 * T + 1.2; t += 1 / 60) {
        car.steerAngle = dir * share * max * Math.max(0, Math.min(1, t / T, 1 - (t - T - 0.7) / T)); // to the side, hold, back
        step();
        for (const side of ['left', 'right']) {
          const h = cockpit.hands[side], deep = deepest(gloves[side], inDash, 11);
          if (h.mode === 'move') seen[side]++;
          assert.ok(deep < 0, `${id}, ${dir * share} of the lock in ${T} s, at ${t.toFixed(2)} s: ${side} ${h.mode} ${h.lift.toFixed(2)}, ${(deep * 1000).toFixed(1)} mm in the dash`);
        }
      }
    }
    assert.ok(seen.left > 100 && seen.right > 100, `${id}: ${JSON.stringify(seen)}`);
  }
});

/*
 * What the eye sees as a jerk is a step: the speed changes at once, by the same amount however short the frame is. A quick but
 * smooth movement changes by a quarter as much in a quarter of the time. So the frames here are a quarter as long (240 fps):
 * the quickest turn round changes by 2.2 m/s then, and a hand that hops by only 1 cm by 2.4.
 */
test('no hand jumps, in place or in speed', () => {
  for (const id of IDS) {
    const { cockpit, car, gloves } = drive(id), last = {}, speed = {}, FPS = 240;
    let pressed = 0;
    for (let i = 0; i < 15 * FPS; i++) {
      series(car, i / FPS);
      cockpit.update(car, 1 / FPS);
      for (const side of ['left', 'right']) {
        const p = gloves[side].skeleton.bones[0].getWorldPosition(new THREE.Vector3()), v = last[side] && p.clone().sub(last[side]).multiplyScalar(FPS), h = cockpit.hands[side];
        if (speed[side]) {
          const at = () => `${id}, ${(i / FPS).toFixed(3)} s, ${side} ${h.mode}`;
          assert.ok(v.length() < 8, `${at()}: ${v.length().toFixed(2)} m/s`);
          assert.ok(v.distanceTo(speed[side]) < 2.4, `${at()}: ${v.distanceTo(speed[side]).toFixed(2)} m/s from one frame to the next`);
        }
        last[side] = p; speed[side] = v;
      }
      pressed = Math.max(pressed, cockpit.hands.left.button);
    }
    assert.equal(pressed, 1, 'the thumb was on the button in this run');
  }
});

test('a new run: in the first frame both hands lie on the wheel, wheel, levers and buttons are at rest', () => {
  for (const id of IDS) {
    const used = drive(id), fresh = drive(id), wheel = used.cockpit.group.children[0].children[0], place = (d, side) => at(d.gloves[side].parent, 'hand');
    fresh.step();
    // Out of three moments: at the handbrake with the wheel at lock, on the way to the gear lever, thumb on the button.
    for (const [state, frames] of [[{ steerAngle: 0.6, handbrake: 1 }, 40], [{ gear: 4 }, 8], [{ boosting: 1 }, 40]]) {
      const { car, cockpit, light: { uPress, uStick } } = used, start = { ...car, pos: car.pos };
      for (let i = 0; i < 60; i++) used.step();
      Object.assign(car, state);
      for (let i = 0; i < frames; i++) { car.vel.z = 40; used.step(); }
      assert.ok(cockpit.hands.right.mode !== 'held' || uPress.value.x + uPress.value.y > 0, 'something is going on');
      Object.assign(car, start, { pos: { x: 0, y: 0, z: 0.5 } }); car.vel.z = 0;
      cockpit.reset();
      used.step();
      for (const side of ['left', 'right']) near(place(used, side), place(fresh, side), 0.001, `${id}, ${JSON.stringify(state)}, ${side}`);
      assert.deepEqual([wheel.rotation.z, uPress.value.x, uPress.value.y, cockpit.hands.right.mode, cockpit.hands.right.lever], [0, 0, 0, 'held', 0]);
      assert.ok(uStick.value.distanceTo(fresh.light.uStick.value) < 1e-6);
      for (let i = 0; i < 30; i++) { used.step(); assert.equal(cockpit.hands.right.mode, 'held'); }
    }
  }
});

test('what js/main.js calls after it has put the car somewhere, resetFx(), brings the hands back too', () => {
  const view = createCarView(new THREE.Scene(), CAR_SPECS.raijinGt, { build: defaultBuild('raijinGt') }), car = createCar(CAR_SPECS.raijinGt, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  view.setView('cockpit');
  Object.assign(car, { steerAngle: 0.5, handbrake: 1 });
  for (let i = 0; i < 60; i++) view.update(car, 1 / 60);
  assert.equal(view.cockpit.hands.right.mode, 'lever');
  resetCar(car, { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  view.resetFx();
  view.update(car, 1 / 60);
  assert.deepEqual([view.cockpit.hands.right.mode, view.cockpit.hands.right.lever, view.cockpit.hands.right.grip], ['held', 0, Math.PI / 2]);
  view.dispose();
});

test('seen from outside the hands leave no shade and no pressed button; back in the seat they are where they would have been', () => {
  const { cockpit, car, step, light, gloves } = drive('raijinGt'), other = drive('raijinGt');
  const both = (n, set) => { for (const c of [car, other.car]) Object.assign(c, set); for (let i = 0; i < n; i++) { step(); other.step(); } };
  both(60, {});
  both(30, { boosting: 1 });
  assert.ok(light.uPress.value.x > 0.001 && light.uHands.value[0].w > 0.5);
  cockpit.setActive(false);
  assert.deepEqual([...light.uPress.value.toArray(), ...light.uHands.value.map((v) => v.w)], [0, 0, 0, 0]);
  both(120, { boosting: 0 });
  both(20, { handbrake: 1 });
  cockpit.setActive(true);
  both(1, {});
  for (const side of ['left', 'right']) near(at(gloves[side].parent, 'hand'), at(other.gloves[side].parent, 'hand'), 0.002, side);
});

test('hand first, then the lever: both curves start and end where they should; the play of the fingers starts and ends at rest', () => {
  assert.deepEqual([reachOf(0), reachOf(0.5), reachOf(1), pullOf(0), pullOf(0.5), pullOf(1)], [0, 1, 1, 0, 0, 1]);
  for (let f = 0; f < 5; f++) {
    let most = 0;
    for (let p = 0; p <= 1; p += 0.01) most = Math.max(most, playOf(f, p));
    assert.ok(most > 0.3 && most < 0.7 && playOf(f, 0.005) < 0.01 && playOf(f, 0.995) < 0.01, `finger ${f}`);
  }
});

test('arms share geometry; dispose frees materials and skeletons and leaves the geometry to the next car', () => {
  const a = arm(1), c = arm(1, 'kaido86');
  let geometry = 0, material = 0;
  meshes(a).forEach((m, i) => {
    assert.equal(m.geometry, meshes(c)[i].geometry);
    m.geometry.addEventListener('dispose', () => geometry++);
    m.material.addEventListener('dispose', () => material++);
    m.skeleton.computeBoneTexture();
  });
  a.dispose();
  assert.deepEqual([geometry, material], [0, 2]);
  for (const m of meshes(a)) assert.equal(m.skeleton.boneTexture, null);
});
