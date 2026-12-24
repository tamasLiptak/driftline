// The driver's arms as seen from the seat: a glove and a jacket sleeve (models/glove.bin, models/sleeve.bin, made by dev/hands/), two
// skinned meshes per arm. All bones but the fingers lie directly in cockpit space and are set every frame: a two-bone reach from
// the shoulder to the wrist, the forearm turning step by step with the hand, the cuff and the end of the glove halfway between
// forearm and hand. The fingers blend between stored poses. Without the files the arm is the plain one of js/car/hands.js.
import * as THREE from 'three';
import { armSurface } from './interiorTextures.js';
import { createArm as createPlainArm } from './hands.js';
import { decodeSkin } from './skinFile.js';

const UPPER = 0.29, FORE = 0.27;                 // m, shoulder to elbow, elbow to wrist
const WRIST = new THREE.Vector3(0, 0.03, 0.105); // hand space: where the forearm ends
const WRIST_FROM = 0.08, WRIST_TO = 0.112;       // m, hand space: the glove bends between these
const WRIST_SHARE = 0.5;                         // of the bend of the wrist that cuff and glove end have taken over
const STAGGER = 0.05;                            // each finger opens this much of the way later than the one before
const THUMB_TIP = new THREE.Vector3(0, 0, -0.0178); // last bone of the thumb: middle of its round tip
const TIP_FROM = 0.105, TIP_TO = 0.506;          // rad the hand is tipped against the wheel: from the grip `rim` to `rimTop`
const DEEP = 1.05;                               // rad beyond the rest pose until the folds of the elbow are at their deepest
// Hand space to arm space: along the arm is -z of the hand, the back of the hand is z of the arm, the thumb side stays x.
const HAND_TO_ARM = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const AHEAD = new THREE.Vector3(0, 0, -1), AXIS = new THREE.Vector3(1, 0, 0);

/**
 * Per car. Glove: suede, leather, accent, thread. Sleeve: cloth, knit of the cuff, thread.
 * The tones differ in brightness from the black wheel and the dark dash, or the hand would drown in them.
 */
const LOOK = {
  raijinGt: { glove: ['#4f4d4a', '#1d1c1d', '#1c3768', '#50555d'], sleeve: ['#2c2d31', '#1f1f23', '#6c6e73'] },
  valkor: { glove: ['#3a3a3c', '#161617', '#c25a1c', '#6a6a6c'], sleeve: ['#232427', '#18191b', '#b8571e'] },
  kaido86: { glove: ['#878177', '#232225', '#7c1b17', '#77726a'], sleeve: ['#2e3846', '#222933', '#8a6d48'] },
  brawlerV8: { glove: ['#765638', '#241d19', '#8f3f12', '#a08058'], sleeve: ['#2d2d30', '#1c1c1e', '#6a655f'] },
};

/** Both files, decoded, or null. What each side needs is made on first use and kept: every car draws the same geometry. */
let model = null;

async function fetchFile(name) {
  const r = await fetch(new URL(`../../models/${name}`, import.meta.url));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}

/**
 * Fetch the arm models. Arms made before they are here are the plain ones.
 * @param {(name: string) => Promise<ArrayBuffer>} [read]
 * @returns {Promise<boolean>} false: a file is missing or broken
 */
export async function loadArms(read = fetchFile) {
  model = null;
  try {
    const load = async (name) => { try { return decodeSkin(await read(name)); } catch (e) { throw new Error(`models/${name}: ${e.message}`); } };
    const [glove, sleeve] = await Promise.all([load('glove.bin'), load('sleeve.bin')]);
    const next = { sleeve: sleeve.info, sides: {} };
    for (const side of [1, -1]) next.sides[side] = sideOf(glove, sleeve, side < 0);
    model = next;
  } catch (e) { console.warn(`The driver gets plain arms. ${e.message}`); }
  return !!model;
}

/** Vectors of a file as floats in metres; `flip` mirrors them in x. */
function metres({ array, size, normalized }, scale, flip) {
  const n = array.length / size, out = new Float32Array(n * 3), k = normalized ? scale / 32767 : 1;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = array[i * size + c] * (flip && c === 0 ? -k : k);
  return new THREE.BufferAttribute(out, 3);
}

/** Unit vectors of a file as four signed bytes; the fourth is a value of its own (nFist: how a fold answers to the fist). */
function directions({ array, size, normalized }, flip) {
  const n = array.length / size, out = new Int8Array(n * 4), k = normalized ? 1 : 127;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(array[i * size + c] * (flip && c === 0 ? -k : k));
  if (size > 3) for (let i = 3; i < out.length; i += 4) out[i] = array[i];
  return new THREE.BufferAttribute(out, 4, true);
}

/** What both meshes have in common. uv: place in the pictures of the mesh; grain: metres on the surface, for the photos. */
function geometryOf({ arrays: a, info }, flip, { index, uv, grain, skinIndex, skinWeight }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', metres(a.position, info.positionScale, flip));
  g.setAttribute('normal', directions(a.normal, flip));
  g.setAttribute('aFist', metres(a.aFist, info.fistScale, flip));
  g.setAttribute('nFist', a.nFist ? directions(a.nFist, flip) : g.attributes.normal);
  g.setAttribute('uv', uv);
  g.setAttribute('aGrain', new THREE.BufferAttribute(grain, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4, true));
  if (flip) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** The glove of one side; the part around the wrist is handed to an extra bone after those of the file. */
function gloveGeometry(file, flip) {
  const { arrays: a, info } = file, wrist = info.bones.length, n = a.uv.array.length / 2, k = info.atlas.metres / (a.uv.normalized ? 65535 : 1);
  const skinIndex = a.skinIndex.array.slice(), skinWeight = a.skinWeight.array.slice();
  const { array: at, size, normalized } = a.position, m = normalized ? info.positionScale / 32767 : 1;
  for (let i = 0; i < n; i++) {
    const share = THREE.MathUtils.smoothstep(at[i * size + 2] * m, WRIST_FROM, WRIST_TO);
    let own = -1, free = -1;
    for (let c = i * 4; c < i * 4 + 4; c++) if (skinWeight[c] === 0) free = c; else if (skinIndex[c] === 0) own = c;
    if (!share || own < 0 || free < 0) continue;
    const w = Math.round(skinWeight[own] * share);
    skinWeight[own] -= w; skinWeight[free] = w; skinIndex[free] = wrist;
  }
  const uv = new THREE.BufferAttribute(a.uv.array, 2, a.uv.normalized), grain = Float32Array.from(a.uv.array, (v) => v * k);
  return geometryOf(file, flip, { index: a.index.array.slice(), uv, grain, skinIndex, skinWeight });
}

/** The sleeve of one side: a grid of rows around the arm. */
function sleeveGeometry(file, flip) {
  const { arrays: a, info: { ring, rows } } = file, row = ring + 1, uv = new Float32Array(rows.length * row * 2), grain = new Float32Array(uv.length), index = [];
  rows.forEach(([v, around, along], j) => {
    for (let i = 0, k = j * row; i <= ring; i++, k++) {
      uv[k * 2] = i / ring; uv[k * 2 + 1] = v;
      grain[k * 2] = (i / ring - 0.5) * around; grain[k * 2 + 1] = along;
      if (i < ring && j < rows.length - 1) index.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
    }
  });
  const { skinIndex: { array: skinIndex }, skinWeight: { array: skinWeight } } = a;
  return geometryOf(file, flip, { index: Uint16Array.from(index), uv: new THREE.BufferAttribute(uv, 2), grain, skinIndex, skinWeight });
}

/** Geometry, rest places of the bones, their inverses in the space of the mesh, and poses of one side. */
function sideOf(glove, sleeve, flip) {
  const place = ({ matrix, parent = -1, name }) => {
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
    new THREE.Matrix4().fromArray(matrix).decompose(position, quaternion, new THREE.Vector3());
    if (flip) { position.x *= -1; quaternion.y *= -1; quaternion.z *= -1; } // the same rotation in the mirror
    return { name, parent, position, quaternion, rest: new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(1, 1, 1)) };
  };
  const hand = glove.info.bones.map(place), arm = sleeve.info.bones.map(place), inverse = (b) => b.rest.clone().invert(), poses = {};
  for (const b of hand) if (b.parent >= 0) b.rest.premultiply(hand[b.parent].rest); // parents come first
  for (const [name, { q, fist, t = [0, 0, 0] }] of Object.entries(glove.info.poses)) {
    const flat = Float32Array.from(q.flatMap((v) => new THREE.Quaternion(...v).normalize().toArray()));
    if (flip) for (let i = 0; i < flat.length; i += 4) { flat[i + 1] *= -1; flat[i + 2] *= -1; }
    poses[name] = { q: flat, fist, way: new THREE.Vector3(flip ? -t[0] : t[0], t[1], t[2]) };
  }
  return {
    hand, poses, glove: gloveGeometry(glove, flip), sleeve: sleeveGeometry(sleeve, flip), armInverse: arm.map(inverse),
    handInverse: [...hand.map(inverse), new THREE.Matrix4().makeTranslation(-WRIST.x, -WRIST.y, -WRIST.z)],
  };
}

/**
 * One arm. side: +1 = left arm (car +x), -1 = right arm; light: cabinLight of the car; shade: body heights that are dark and open.
 * @returns {{mesh: THREE.SkinnedMesh, rig: THREE.Group, pose(shoulder, frame, open, grasp?): void, dispose(): void}}
 */
export function createArm(side, carId, light, shade) {
  if (!model) return createPlainArm(side, carId, light, shade);
  const shape = model.sides[side], { poses } = shape, look = LOOK[carId] ?? LOOK.kaido86, rig = new THREE.Group();
  const bone = (name) => Object.assign(new THREE.Bone(), { name });
  const fingers = shape.hand.map(({ name, position, quaternion }) => {
    const b = bone(name);
    b.position.copy(position); b.quaternion.copy(quaternion);
    return b;
  });
  shape.hand.forEach(({ parent }, i) => (parent < 0 ? rig : fingers[parent]).add(fingers[i]));
  const [hand] = fingers, wristEnd = bone('wrist'), arm = ['upper', 'fore', 'twist0', 'twist1', 'twist2', 'cuff'].map(bone), [upper, fore, , , , cuff] = arm;
  const twists = arm.slice(2, 5);
  rig.add(wristEnd, ...arm);

  const skinned = (geometry, material, bones, inverses) => {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    rig.add(mesh);
    return mesh;
  };
  const [cloth, knit, thread] = look.sleeve;
  const mesh = skinned(shape.glove, armSurface(light, 'glove', { colors: look.glove, shade }), [...fingers, wristEnd], shape.handInverse);
  const sleeve = skinned(shape.sleeve, armSurface(light, 'sleeve', { colors: [cloth, knit, knit, thread], shade }), arm, shape.armInverse);
  const grip = mesh.material.userData.cabin, folds = sleeve.material.userData.cabin;

  const wrist = new THREE.Vector3(), way = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3();
  const elbow = new THREE.Vector3(), m = new THREE.Matrix4(), bx = new THREE.Vector3(), bz = new THREE.Vector3(), inner = new THREE.Vector3();
  const pole = new THREE.Vector3(side * 0.75, -1, 0.15), lastPole = pole.clone().normalize(), out = new THREE.Vector3();
  const T0 = fingers.length - 3, [t0, t1, t2] = fingers.slice(T0), goal = new THREE.Vector3(), tip = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), bent = new THREE.Quaternion();
  const swing = new THREE.Quaternion(), turned = new THREE.Quaternion(), qa = new THREE.Quaternion();

  /** Limb bone from a to b: +Y along it, the thumb side toward the inner side of the elbow, stretched to fit. Leaves the direction in d. */
  function limb(b, a, to, len) {
    d.subVectors(to, a);
    const l = d.length() || 1;
    d.multiplyScalar(1 / l);
    bx.copy(inner).addScaledVector(d, -inner.dot(d)).normalize().multiplyScalar(side);
    bz.crossVectors(bx, d);
    b.position.copy(a);
    b.quaternion.setFromRotationMatrix(m.makeBasis(bx, d, bz));
    b.scale.set(1, l / len, 1);
    return l / len;
  }

  const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** Tip of the thumb seen from its root, both outer joints bent further by `more` rad. */
  function reach(more) {
    bent.setFromAxisAngle(AXIS, -more / 2);
    return tip.copy(THUMB_TIP).applyQuaternion(bent).applyQuaternion(q2).add(t2.position).applyQuaternion(bent).applyQuaternion(q1).add(t1.position);
  }
  /** Turns the pose `button` so that the tip of the thumb lies on `at` (space of the rig), and blends it in. */
  function press(at, amount) {
    q0.fromArray(poses.button.q, T0 * 4); q1.fromArray(poses.button.q, T0 * 4 + 4); q2.fromArray(poses.button.q, T0 * 4 + 8);
    goal.copy(at).sub(hand.position).applyQuaternion(qa.copy(hand.quaternion).conjugate()).sub(t0.position);
    // The straighter the thumb, the longer it reaches.
    const far = goal.length();
    let lo = -0.9, hi = 1.1;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (reach(mid).length() > far) lo = mid; else hi = mid; }
    reach(lo).applyQuaternion(q0).normalize();
    q0.premultiply(qa.setFromUnitVectors(tip, goal.multiplyScalar(1 / (far || 1))));
    t0.quaternion.slerp(q0, amount); t1.quaternion.slerp(q1.multiply(bent), amount); t2.quaternion.slerp(q2.multiply(bent), amount);
  }

  return {
    mesh, rig,

    /**
     * @param {THREE.Vector3} shoulder cockpit space
     * @param {{position: THREE.Vector3, quaternion: THREE.Quaternion}} frame hand space in cockpit space
     * @param {number} open 0 = fist around the rim, 0.5 = loose, the rim can run through it, 1 = a hand that reaches for something
     * @param {{pose: string, amount: number, under?: {pose: string, amount: number}, turn?: number, swing?: number, play?: ArrayLike<number>,
     *   press?: number, at?: THREE.Vector3}} [grasp] another stored pose (lever, tee, knob, button, relaxed) mixed in by amount 0..1, after `under`;
     *   turn: rad the hand is tipped about its x against the plane of the wheel, + = the middle of the wheel toward the wrist, as at 12 o'clock;
     *   swing: rad the elbow stands out to the side; play: how far index, middle, ring, little finger and thumb are lifted, 0..1;
     *   press: 0..1, the middle of the round tip of the thumb goes to `at` (cockpit space)
     */
    pose(shoulder, frame, open, grasp) {
      const o = Math.min(1, Math.max(0, open)), held = grasp?.amount > 0 ? poses[grasp.pose] : null, k = held ? Math.min(1, grasp.amount) : 0;
      const under = grasp?.under?.amount > 0 ? poses[grasp.under.pose] : null, uk = under ? Math.min(1, grasp.under.amount) : 0;
      const loose = ramp(0, 0.6, o), spread = ramp(0.35, 1, o), top = poses.rimTop ? THREE.MathUtils.clamp(((grasp?.turn ?? 0) - TIP_FROM) / (TIP_TO - TIP_FROM), 0, 1) : 0;
      // Each pose lies a little differently against the bar, palm and web of the thumb on it: the whole hand moves, wrist included.
      way.copy(poses.rim.way).lerp(poses.loose.way, loose).lerp(poses.open.way, spread);
      if (under) way.lerp(under.way, uk);
      if (held) way.lerp(held.way, k);
      hand.position.copy(way).applyQuaternion(frame.quaternion).add(frame.position);
      hand.quaternion.copy(frame.quaternion);
      wrist.copy(WRIST).applyQuaternion(frame.quaternion).add(hand.position);
      // Two-bone reach: the elbow bends down and outward. The bend direction is smoothed and never turns over.
      d.subVectors(wrist, shoulder);
      const dist = d.length();
      u.copy(d).multiplyScalar(1 / (dist || 1));
      p.copy(pole).addScaledVector(u, -pole.dot(u));
      if (p.lengthSq() < 1e-6) p.copy(lastPole);
      p.normalize();
      if (p.dot(lastPole) < 0) p.negate();
      lastPole.copy(p);
      if (grasp?.swing) { out.crossVectors(u, p).multiplyScalar(side * Math.sin(grasp.swing)); p.multiplyScalar(Math.cos(grasp.swing)).add(out); }
      let bend = 0;
      if (dist >= UPPER + FORE - 1e-4) elbow.copy(shoulder).addScaledVector(u, dist * UPPER / (UPPER + FORE));
      else {
        const a = (UPPER * UPPER - FORE * FORE + dist * dist) / (2 * dist), c = (UPPER * UPPER + FORE * FORE - dist * dist) / (2 * UPPER * FORE);
        elbow.copy(shoulder).addScaledVector(u, a).addScaledVector(p, Math.sqrt(Math.max(0, UPPER * UPPER - a * a)));
        bend = Math.PI - Math.acos(Math.max(-1, c));
      }
      inner.copy(p).negate();
      limb(upper, shoulder, elbow, UPPER);
      const stretch = limb(fore, elbow, wrist, FORE);
      folds.uFist.value.x = Math.min(1, Math.max(-1, (bend - model.sleeve.bend) / DEEP));

      // Forearm: each third turns further toward the roll of the hand. Cuff and end of the glove share the bend of the wrist.
      swing.setFromUnitVectors(u.copy(AHEAD).applyQuaternion(frame.quaternion), d);
      turned.copy(swing).multiply(frame.quaternion).multiply(HAND_TO_ARM);
      for (let i = 0; i < 3; i++) {
        twists[i].position.copy(elbow).addScaledVector(d, model.sleeve.twist[i] * stretch);
        twists[i].quaternion.copy(fore.quaternion).slerp(turned, (i + 1) / 3);
        twists[i].scale.set(1, stretch, 1);
      }
      wristEnd.position.copy(wrist);
      wristEnd.quaternion.identity().slerp(swing, WRIST_SHARE).multiply(frame.quaternion);
      cuff.position.copy(wrist);
      cuff.quaternion.copy(wristEnd.quaternion).multiply(HAND_TO_ARM);

      for (let i = 1; i < fingers.length; i++) { // the thumb lifts from its root first: it lies against the rim
        const late = STAGGER * (Math.floor((i - 1) / 3) % 4), t = Math.min(1, Math.max(0, (o - late) / (1 - late)));
        fingers[i].quaternion.fromArray(poses.rim.q, i * 4);
        if (top) fingers[i].quaternion.slerp(qa.fromArray(poses.rimTop.q, i * 4), top);
        if (t) fingers[i].quaternion.slerp(qa.fromArray(poses.loose.q, i * 4), i < T0 ? ramp(0, 0.6, t) : i === T0 ? ramp(0, 0.3, t) : ramp(0.1, 0.6, t)).slerp(qa.fromArray(poses.open.q, i * 4), ramp(i < T0 ? 0.35 : 0.55, 1, t));
        if (under) fingers[i].quaternion.slerp(qa.fromArray(under.q, i * 4), uk);
        if (held) fingers[i].quaternion.slerp(qa.fromArray(held.q, i * 4), k);
        const lift = grasp?.play?.[Math.floor((i - 1) / 3)];
        if (lift) fingers[i].quaternion.slerp(qa.fromArray(poses.open.q, i * 4), lift);
      }
      if (grasp?.press > 0) press(grasp.at, Math.min(1, grasp.press));
      const { lerp } = THREE.MathUtils;
      let fist = lerp(lerp(poses.rim.fist, poses.loose.fist, loose), poses.open.fist, spread);
      if (under) fist = lerp(fist, under.fist, uk);
      if (held) fist = lerp(fist, held.fist, k);
      grip.uFist.value.x = fist;
      // Where the hand lies on what it holds, no light gets in.
      grip.uBar.value.set(frame.position.x, frame.position.y, frame.position.z, 1 - o);
      grip.uBarAxis.value.set(1, 0, 0).applyQuaternion(frame.quaternion);
      light.uniforms.uHands.value[side > 0 ? 0 : 1].copy(grip.uBar.value);
    },

    dispose() {
      for (const s of [mesh, sleeve]) { s.material.dispose(); s.skeleton.dispose(); }
    },
  };
}
