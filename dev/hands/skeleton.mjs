// Skeleton of the driver's left hand and the poses it takes. Hand space as in js/car/arm.js: metres, origin = centre of the
// bar the hand holds, x across the knuckles (index +x), y = back of the hand, z = toward the wrist. Bones run along their -z,
// their +y is the back of the finger (the nail side), a turn about -x closes the finger.
import * as THREE from '../../vendor/three.module.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), rad = Math.PI / 180;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

export const TUBE = 0.0175, RIM = 0.17;    // m, tube of the steering wheel rim, radius of the rim (its centre is at -y)
export const LEVER = 0.0168;               // m, grip of the handbrake, a bar along x
const LOOSE = 0.008;                        // m between the rim and the fingers of the pose `loose`
export const KNOB = { radius: 0.024, centre: [0, 0, 0] }; // ball of the gear lever

/**
 * A finger, thin glove included. at: knuckle joint; len: joint to joint, the last one to where the round tip starts;
 * splay (deg, + = toward the little finger) and roll about its length in the half open rest pose; size: thickness.
 */
export const FINGERS = [
  { name: 'index', at: [0.0292, 0.0322, 0.0085], len: [0.0435, 0.0262, 0.0165], cap: 0.0072, size: 0.97, splay: -7, roll: -4 },
  { name: 'middle', at: [0.0084, 0.0342, 0.0045], len: [0.0475, 0.0300, 0.0172], cap: 0.0074, size: 1.0, splay: -1, roll: 0 },
  { name: 'ring', at: [-0.0128, 0.0326, 0.0090], len: [0.0445, 0.0282, 0.0172], cap: 0.0072, size: 0.95, splay: 5, roll: 4 },
  { name: 'little', at: [-0.0316, 0.0286, 0.0165], len: [0.0350, 0.0212, 0.0155], cap: 0.0064, size: 0.84, splay: 12, roll: 9 },
];
export const THUMB = { name: 'thumb', at: [0.0215, 0.0160, 0.0730], len: [0.0450, 0.0335, 0.0178], cap: 0.0080, size: 1 };

/** Bone names, root to tip; bone 0 is the hand itself. */
export const CHAINS = [...FINGERS, THUMB];
export const BONES = ['hand', ...CHAINS.flatMap((f) => [0, 1, 2].map((k) => f.name + k))];
export const PARENT = BONES.map((_, i) => (i === 0 ? -1 : (i - 1) % 3 === 0 ? 0 : i - 1));

/** Place of each bone in its parent. */
export const OFFSET = BONES.map((_, i) => {
  if (!i) return V(0, 0, 0);
  const f = CHAINS[Math.floor((i - 1) / 3)], k = (i - 1) % 3;
  return k ? V(0, 0, -f.len[k - 1]) : V(...f.at);
});

const turn = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * rad);
/** Finger: splay, roll and three angles of flexion, all in degrees. */
const finger = (splay, roll, a, b, c) => [turn(Y, splay).multiply(turn(Z, roll)).multiply(turn(X, -a)), turn(X, -b), turn(X, -c)];
/** Thumb: the first bone points along `dir` with its nail side toward `nail`; then two angles of flexion. */
function thumb(dir, nail, b, c) {
  const z = V(...dir).normalize().negate(), y = V(...nail);
  y.addScaledVector(z, -y.dot(z)).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(y, z), y, z));
  return [q, turn(X, -b), turn(X, -c)];
}
/** Thumb of a hand moved by t that ends at `tip` (centre of the round tip): it bends until it fits; share: how much of the bend is in the last joint. */
function thumbTo(t, tip, nail, share = 0.55) {
  const chord = V(...tip).sub(V(...t)).sub(V(...THUMB.at)), want = chord.length(), [l0, l1, l2] = THUMB.len;
  const end = (b, c) => {
    const p = V(0, 0, -l0), d = V(0, 0, -1).applyAxisAngle(X, -b * rad);
    p.addScaledVector(d, l1);
    return p.addScaledVector(d.applyAxisAngle(X, -c * rad), l2);
  };
  let lo = 0, hi = 160;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (end(m * (1 - share), m * share).length() > want) lo = m; else hi = m; }
  const b = lo * (1 - share), c = lo * share, e = end(b, c);
  const q = thumb(chord.toArray(), nail, b, c);
  q[0].multiply(turn(X, Math.atan2(-e.y, -e.z) / rad)); // the chord lies below the first bone by this angle
  return q;
}

/** World matrices of all bones for local quaternions q; t: place of the hand against the thing it holds. */
export function forward(q, t = [0, 0, 0]) {
  const m = [];
  q.forEach((r, i) => {
    const l = new THREE.Matrix4().compose(i ? OFFSET[i] : V(...t), r, V(1, 1, 1));
    m.push(i ? m[PARENT[i]].clone().multiply(l) : l);
  });
  return m;
}

const ident = () => new THREE.Quaternion();
const pose = (fingers, th) => [ident(), ...fingers.flatMap((a) => finger(...a)), ...th];

/** Half open: every joint is about in the middle of the way it goes. */
export const REST = pose(FINGERS.map((f, i) => [f.splay, f.roll, [22, 20, 20, 22][i], [42, 42, 42, 40][i], [22, 24, 24, 24][i]]), thumb([0.62, -0.36, -0.70], [-0.05, -0.62, 0.78], 12, 14));

/**
 * The steering wheel's rim in the frame of the hand: a circle through the origin, along x there. `turn` (deg): how far its
 * plane is turned about x; js/car/cockpit.js gives 2 at 9 o'clock, 9 at 10, 29 at 12, and the same mirrored for the right hand.
 */
export function rim(turn) {
  const c = Math.cos(turn * rad), s = Math.sin(turn * rad);
  return {
    radius: TUBE,
    /** Distance to its surface. */
    distance: (p) => Math.hypot(Math.hypot(p.x, RIM + p.y * c - p.z * s) - RIM, p.y * s + p.z * c) - TUBE,
    /** Point beside it: arc from the hand in m, angle around the tube in degrees (0 = toward the driver, 90 = toward the hub), distance from the centre of the tube. */
    beside(arc, around, r) {
      const a = arc / RIM, out = -Math.sin(around * rad) * r, up = Math.cos(a) * (RIM + out) - RIM, side = Math.cos(around * rad) * r;
      return V(Math.sin(a) * (RIM + out), up * c + side * s, -up * s + side * c);
    },
  };
}
/** A straight bar of this radius along x, with the same questions as the rim. */
const straight = (radius) => ({
  radius,
  distance: (p) => Math.hypot(p.y, p.z) - radius,
  beside: (arc, around, r) => V(arc, -Math.sin(around * rad) * r, Math.cos(around * rad) * r),
});
/** Turn of the rim the grip is made for: between 9 and 10 o'clock, where the hands are most of the time; and the one at 12 o'clock. */
export const RIM_TURN = 6, TOP_TURN = 29;

/**
 * Thumb that lies along the rim or a bar: every joint `pads` away from its surface, turned around the tube by `around`.
 * Its bones point from joint to joint, the nail away from it; the first one turns only a third of the way about its own
 * length, or the leather at its root would be wrung.
 */
function thumbAlong(t, ring, around, pads) {
  const from = V(...THUMB.at).add(V(...t)), joints = [from], quats = [];
  let arc = 0;
  for (let k = 0; k < 3; k++) {
    let lo = arc, hi = arc + 0.08;
    const spot = (a) => ring.beside(a, around[k], ring.radius + pads[k]);
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (spot(m).distanceTo(joints[k]) < THUMB.len[k]) lo = m; else hi = m; }
    arc = lo;
    joints.push(spot(arc));
  }
  let before = ident();
  for (let k = 0; k < 3; k++) {
    const mid = joints[k].clone().add(joints[k + 1]).multiplyScalar(0.5), h = 1e-4, d = (x, y, z) => ring.distance(V(mid.x + x, mid.y + y, mid.z + z)) - ring.distance(mid);
    const world = thumb(joints[k + 1].clone().sub(joints[k]).toArray(), [d(h, 0, 0), d(0, h, 0), d(0, 0, h)], 0, 0)[0];
    if (!k) {
      const twist = REST[13].clone().invert().multiply(world);
      world.multiply(turn(Z, -2 * Math.atan(twist.z / twist.w) / rad * 2 / 3));
    }
    quats.push(before.clone().invert().multiply(world));
    before = world;
  }
  return quats;
}

/**
 * Closes the four fingers around what they hold: joint after joint until the bone, with its padding, is `gap` away.
 * @param {(p: THREE.Vector3) => number} hold distance to the thing; t: place of the hand
 * @param {number[][]} style per finger: splay, roll, gap at the three bones (m)
 * @param {(f: number, k: number, t: number) => number} padding from the axis of bone k of finger f to its palm side
 */
export function close(hold, style, padding, t) {
  return FINGERS.map((f, i) => {
    const [splay, roll, ...gaps] = style[i], a = [-10, 2, 2];
    for (let k = 0; k < 3; k++) {
      const clear = () => {
        const q = [ident(), ...FINGERS.flatMap((_, j) => (j === i ? finger(splay, roll, ...a) : finger(0, 0, 0, 0, 0))), ident(), ident(), ident()];
        const m = forward(q, t)[1 + i * 3 + k], p = V(0, 0, 0);
        let least = 1;
        for (let s = k ? 0.12 : 0.3; s <= 1.001; s += 0.05) least = Math.min(least, hold(p.set(0, 0, -s * f.len[k]).applyMatrix4(m)) - padding(i, k, s));
        return least;
      };
      while (a[k] < [88, 104, 78][k] && clear() > gaps[k]) a[k] += 0.25;
    }
    return [splay, roll, ...a];
  });
}

/** All poses: local quaternions, how closed the hand is, and where the hand lies against the centre of what it holds. */
export function makePoses(padding) {
  const ring = rim(RIM_TURN), top = rim(TOP_TURN), bar = straight(LEVER), ball = (p) => p.length() - KNOB.radius;
  // The palm lies on the thing just below the knuckles; only then the fingers close.
  const at = { rim: [0, 0.0058, -0.0200], lever: [0, 0.0056, -0.0200], knob: [-0.0040, 0.0110, -0.0120], loose: [0, 0.0098, -0.0170], tee: [0.0055, 0.0056, -0.0200] };
  // Not four equal hooks: the index lies looser, the little finger is turned in.
  const around = [[-3, -6, -0.0010, 0.0016, -0.0006], [-0.5, -1.5, -0.0010, 0.0008, -0.0006], [2, 3, -0.0010, 0.0012, -0.0006], [6, 8, -0.0010, 0.0006, -0.0006]];
  const grip = close(ring.distance, around, padding, at.rim), high = close(top.distance, around, padding, at.rim), along = (r) => thumbAlong(at.rim, r, [-8, 2, 14], [0.0145, 0.0110, 0.0084]);
  const lever = close(bar.distance, [[-2, -3, -0.0010, 0.0010, -0.0005], [0, 0, -0.0010, 0.0008, -0.0005], [1.5, 2, -0.0010, 0.0010, -0.0005], [5, 5, -0.0010, 0.0006, -0.0005]], padding, at.lever);
  // The bar of a T-handle is oval and stands on a shaft: middle and ring finger go past it left and right.
  const tee = close((p) => (Math.hypot(p.y / 0.0165, p.z / 0.0188) - 1) * 0.0176, [[-5, -3, -0.0004, 0.0010, -0.0002], [-3, 4, -0.0004, 0.0008, -0.0002], [8, -7, -0.0004, 0.0010, -0.0002], [8, 5, -0.0004, 0.0006, -0.0002]], padding, at.tee);
  // Half open around the rim: it runs through the hand without leaving it, the thumb follows it a good centimetre away.
  const wide = close((p) => ring.distance(p) - LOOSE, around.map(([splay, ...x]) => [splay * 1.3, ...x]), padding, at.loose);
  const knob = close(ball, [[-6, -3, -0.0004, 0.0008, -0.0004], [-1, 0, -0.0006, 0.0010, -0.0004], [4, 3, 0, 0.0008, -0.0004], [7.5, 7, 0, 0.0004, -0.0006]], padding, at.knob);
  const lifted = thumbAlong(at.loose, ring, [-16, -8, 2], [0.0200, 0.0215, 0.0220]);
  const above = (tip, t) => tip.map((x, i) => x + t[i]);
  return {
    rim: { q: pose(grip, along(ring)), fist: 1, t: at.rim, angles: grip },
    rimTop: { q: pose(high, along(top)), fist: 1, t: at.rim, angles: high },
    loose: { q: pose(wide, lifted), fist: 0.6, t: at.loose, angles: wide },
    // The thumb closes the hand: on the handbrake.
    lever: { q: pose(lever, thumbAlong(at.lever, bar, [0, 42, 82], [0.0150, 0.0117, 0.0091])), fist: 1, t: at.lever, angles: lever },
    // A T-handle is short: the thumb goes under its end.
    tee: { q: pose(tee, thumbAlong(at.tee, bar, [20, 75, 105], [0.0180, 0.0160, 0.0135])), fist: 1, t: at.tee, angles: tee },
    knob: { q: pose(knob, thumbTo(at.knob, [0.0255, -0.0165, 0.0090], [0.75, -0.45, 0.45], 0.5)), fist: 0.6, t: at.knob, angles: knob },
    button: { q: pose(grip, thumbTo(at.rim, [0.0300, -0.0470, 0.0140], [0.1, -0.35, 0.92], 0.45)), fist: 1, t: at.rim },
    open: { q: pose([[-5, -4, 10, 24, 14], [-1, 0, 12, 27, 15], [3.5, 3, 15, 30, 16], [8, 7, 18, 30, 16]], thumb([0.80, -0.22, -0.45], [-0.02, -0.46, 0.88], 9, 11)), fist: 0.1, t: above([0, 0.002, 0], at.rim) },
    relaxed: { q: pose([[-4, -4, 24, 28, 14], [-0.5, 0, 28, 34, 18], [3.5, 3, 32, 38, 20], [9, 8, 36, 38, 20]], thumb([0.50, -0.38, -0.78], [0.15, -0.55, 0.8], 14, 20)), fist: 0.3, t: at.rim },
  };
}
