// The driver's arms: suit sleeve, knitted cuff and a glove. Each arm is one skinned mesh (one draw call). Bones sit
// directly in cockpit space and are set every frame: upper arm and forearm from a two-bone reach, the hand on a
// "bar" (the rim or the handbrake lever), three bones per finger and per thumb curled by `open`. Fingers and thumb
// are one continuous tube each whose skin weights blend across the joints, so they bend like a glove, not like
// links of a chain; the palm is a soft rounded shape.
import * as THREE from 'three';
import { cabinSurface } from './interiorTextures.js';

const UPPER = 0.29, FORE = 0.27;             // m, shoulder to elbow, elbow to wrist
const BAR = 0.0275;                          // m, finger axis around the bar: rim tube radius plus a finger
const WRIST = new THREE.Vector3(0, 0.03, 0.105); // hand space: where the forearm ends
const RING = 14;                             // segments around a finger
// Fingers, index to little: x across the knuckles, radius at the root, three bone lengths.
const FINGERS = [
  [0.0265, 0.0094, [0.036, 0.024, 0.021]],
  [0.0088, 0.0097, [0.04, 0.027, 0.022]],
  [-0.0088, 0.0093, [0.037, 0.025, 0.021]],
  [-0.0255, 0.0082, [0.03, 0.019, 0.018]],
];
// Thumb, index side (+x): base and the joints of the closed grip (it lies along the bar on the inner side,
// behind it) and of the open hand. Hand space, before mirroring.
const THUMB = {
  r: 0.0108,
  base: [0.032, 0.014, 0.052],
  closed: [[0.043, -0.012, 0.035], [0.059, -0.027, 0.02], [0.075, -0.031, 0.006]],
  open: [[0.05, 0.002, 0.04], [0.07, -0.008, 0.03], [0.088, -0.012, 0.02]],
};
const OPEN_CURL = [0.3, 0.32, 0.2];          // rad per joint with the hand open
const SPREAD = [0.1, 0.03, -0.04, -0.12];    // rad, fingers fan out when the hand opens

/** Per car: suit, cuff, glove, glove panels, sleeve stripe. */
const LOOK = {
  kaido86: { suit: '#34476a', cuff: '#1c1d21', glove: '#3a3c42', panel: '#62656c', stripe: null },
  brawlerV8: { suit: '#25262b', cuff: '#18191c', glove: '#2f3136', panel: '#d06a1c', stripe: '#d06a1c' },
  raijinGt: { suit: '#1d2740', cuff: '#15171c', glove: '#31353d', panel: '#27559f', stripe: '#27559f' },
  valkor: { suit: '#232427', cuff: '#141517', glove: '#2c2d30', panel: '#c25a1c', stripe: '#c25a1c' },
};

/** Collects skinned geometry in rest (mesh) space with up to two bones per vertex. */
class Skin {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.si = []; this.sw = []; this.i = []; }
  vertex(x, y, z, nx, ny, nz, u, v, color, b0, b1 = 0, w1 = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(color.r, color.g, color.b);
    this.si.push(b0, b1, 0, 0); this.sw.push(1 - w1, w1, 0, 0);
    return this.p.length / 3 - 1;
  }
  /** A three.js geometry, rigid on one bone; `rest` places it in mesh space; `mirror` flips x. */
  add(g, bone, color, mirror, rest = null) {
    if (rest) g.applyMatrix4(rest);
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    const base = this.p.length / 3, col = new THREE.Color(color), k = mirror ? -1 : 1;
    for (let v = 0; v < pos.count; v++) {
      this.vertex(pos.getX(v) * k, pos.getY(v), pos.getZ(v), nrm.getX(v) * k, nrm.getY(v), nrm.getZ(v),
        uv ? uv.getX(v) * 3 : 0, uv ? uv.getY(v) * 3 : 0, col, bone);
    }
    const n = g.index ? g.index.count : pos.count, at = (j) => base + (g.index ? g.index.getX(j) : j);
    for (let j = 0; j < n; j += 3) {
      if (mirror) this.i.push(at(j), at(j + 2), at(j + 1)); else this.i.push(at(j), at(j + 1), at(j + 2));
    }
    g.dispose();
  }
  /**
   * A tube along −z from `root` (mesh space), over a chain of bones with the given lengths; `bones[0]` holds the
   * part behind the root (inside the palm). Rounded tip; weights blend over about one radius around each joint.
   */
  tube(root, r0, lengths, bones, color) {
    const col = new THREE.Color(color), total = lengths.reduce((a, b) => a + b, 0);
    const back = r0 * 1.1, joints = [0];
    for (const l of lengths) joints.push(joints[joints.length - 1] + l);
    const rings = [];
    const radius = (d) => r0 * (1 - 0.16 * Math.max(0, d) / total);
    for (let d = -back; d < total - radius(total) * 0.5; d += r0 * 0.45) rings.push([d, radius(d), 0]);
    const tipR = radius(total), tip0 = total - tipR;
    for (let k = 0; k <= 5; k++) {
      const a = (k / 5) * Math.PI / 2;
      rings.push([tip0 + Math.sin(a) * tipR * 1.05, Math.max(1e-4, Math.cos(a) * tipR), Math.sin(a)]);
    }
    const weights = (d) => {
      // Segment s spans joints[s]..joints[s+1] and belongs to bones[s + 1]; bones[0] is the hand.
      const w = r0 * 0.9;
      for (let s = 0; s < joints.length - 1; s++) {
        const j = joints[s], t = (d - (j - w)) / (2 * w);
        if (t < 1) return t <= 0 ? [bones[s], bones[s], 0] : [bones[s], bones[s + 1], t * t * (3 - 2 * t)];
      }
      return [bones[bones.length - 1], bones[bones.length - 1], 0];
    };
    const start = this.p.length / 3;
    rings.forEach(([d, r, cap], k) => {
      const [b0, b1, w1] = weights(d);
      for (let s = 0; s <= RING; s++) {
        const a = (s / RING) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a) * 0.9;
        const nz = -cap, nr = Math.sqrt(1 - cap * cap);
        this.vertex(root[0] + cx * r, root[1] + cy * r, root[2] - d, cx * nr, Math.sin(a) * nr, nz,
          s / RING, d * 30, col, b0, b1, w1);
      }
      if (k > 0) {
        const a0 = start + (k - 1) * (RING + 1), a1 = start + k * (RING + 1);
        for (let s = 0; s < RING; s++) this.i.push(a0 + s, a1 + s, a0 + s + 1, a0 + s + 1, a1 + s, a1 + s + 1);
      }
    });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.i);
    return g;
  }
}

/**
 * Rounded block with half sizes (x, y, z) at c: a sphere pushed toward a box in x and z (`square` 1 = ellipsoid,
 * smaller = boxier); `flatTop` flattens its +y half (back of the hand).
 */
function blob(x, y, z, c, flatTop = 1, seg = 20, square = 0.6) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  const p = g.attributes.position;
  const n = 2 / square;
  for (let v = 0; v < p.count; v++) {
    const px = p.getX(v), pz = p.getZ(v), h = Math.hypot(px, pz);
    if (h > 1e-6) {
      // Superellipse footprint: corners pushed out, same height profile.
      const k = Math.pow(Math.pow(Math.abs(px / h), n) + Math.pow(Math.abs(pz / h), n), -1 / n);
      p.setX(v, px * k); p.setZ(v, pz * k);
    }
    if (p.getY(v) > 0) p.setY(v, p.getY(v) * flatTop);
  }
  g.scale(x, y, z).translate(c[0], c[1], c[2]);
  g.computeVertexNormals();
  // The sphere's seam has doubled vertices: give both the same normal so no crease shows.
  const nr = g.attributes.normal, w = seg + 1;
  for (let row = 0; row < p.count / w; row++) {
    const a = row * w, b = a + seg;
    const nx = nr.getX(a) + nr.getX(b), ny = nr.getY(a) + nr.getY(b), nz = nr.getZ(a) + nr.getZ(b), l = Math.hypot(nx, ny, nz) || 1;
    nr.setXYZ(a, nx / l, ny / l, nz / l); nr.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

/** Joint angles of a finger closed around the bar: each phalanx is a chord of the circle of radius BAR. */
function closedCurl(lengths) {
  const half = lengths.map((l) => Math.asin(Math.min(0.99, l / (2 * BAR))));
  return [half[0], half[0] + half[1], half[1] + half[2]];
}

/**
 * One arm. side: +1 = left arm (car +x), -1 = right arm; light: cabinLight of the car; shade: body heights that are dark and open.
 * @returns {{mesh: THREE.SkinnedMesh, rig: THREE.Group, pose(shoulder, frame, open): void, dispose(): void}}
 */
export function createArm(side, carId, light, shade) {
  const look = LOOK[carId] ?? LOOK.kaido86;
  const mirror = side < 0, mx = mirror ? -1 : 1;
  const rig = new THREE.Group();
  const upper = new THREE.Bone(), fore = new THREE.Bone(), hand = new THREE.Bone();
  rig.add(upper, fore, hand);
  const bones = [upper, fore, hand];
  const rest = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]; // rest pose in mesh space
  const skin = new Skin();
  const U = 0, F = 1, H = 2;
  /** A child bone at `at` (parent space, rest pose has no rotation). */
  const child = (parent, at) => {
    const b = new THREE.Bone();
    b.position.set(at[0], at[1], at[2]);
    bones[parent].add(b);
    bones.push(b);
    rest.push(rest[parent].clone().multiply(new THREE.Matrix4().makeTranslation(at[0], at[1], at[2])));
    return bones.length - 1;
  };

  // Upper arm and forearm: bone +Y runs along the limb, +Z is the outer side (where the stripe goes).
  skin.add(new THREE.CapsuleGeometry(0.047, UPPER - 0.03, 6, 18).translate(0, UPPER / 2, 0), U, look.suit, mirror);
  skin.add(new THREE.CylinderGeometry(0.036, 0.044, FORE - 0.04, 20, 4).translate(0, (FORE - 0.04) / 2, 0), F, look.suit, mirror);
  skin.add(new THREE.SphereGeometry(0.044, 18, 12), F, look.suit, mirror); // elbow
  if (look.stripe) skin.add(new THREE.CylinderGeometry(0.0372, 0.0446, FORE - 0.07, 20, 1, true, -0.18, 0.36).translate(0, (FORE - 0.07) / 2 + 0.015, 0), F, look.stripe, mirror);
  // Knitted cuff with ribs.
  const cuff = new THREE.CylinderGeometry(0.035, 0.037, 0.045, 32, 1, true);
  const cp = cuff.attributes.position;
  for (let v = 0; v < cp.count; v++) {
    const a = Math.atan2(cp.getZ(v), cp.getX(v)), s = 1 + 0.05 * Math.max(0, Math.cos(a * 14));
    cp.setX(v, cp.getX(v) * s); cp.setZ(v, cp.getZ(v) * s);
  }
  cuff.computeVertexNormals();
  skin.add(cuff.translate(0, FORE - 0.035, 0), F, look.cuff, mirror);
  skin.add(new THREE.CircleGeometry(0.035, 20).rotateX(-Math.PI / 2).translate(0, FORE - 0.04, 0), F, look.cuff, mirror);

  // Glove, in hand space: X across the knuckles (index at +X), Y = back of the hand, Z = toward the wrist,
  // origin = centre of the bar the hand holds. Soft overlapping shapes: palm, knuckle ridge, ball of the thumb.
  skin.add(blob(0.043, 0.018, 0.046, [0, 0.029, 0.05], 0.62, 24, 0.55), H, look.glove, mirror);         // palm
  skin.add(blob(0.043, 0.0135, 0.017, [0, 0.03, 0.009], 0.9), H, look.glove, mirror);       // knuckle ridge
  skin.add(blob(0.017, 0.015, 0.027, [0.028, 0.019, 0.058], 1), H, look.glove, mirror);      // ball of the thumb
  skin.add(blob(0.03, 0.0042, 0.031, [0.003, 0.0398, 0.053], 1, 20, 0.5), H, look.panel, mirror); // back panel
  skin.add(blob(0.04, 0.0045, 0.0085, [0, 0.0405, 0.009], 1, 20, 0.7), H, look.panel, mirror);     // knuckle pad
  const gaunt = new THREE.CylinderGeometry(0.036, 0.031, 0.05, 24, 1).rotateX(Math.PI / 2).scale(1, 0.76, 1).translate(0, 0.03, 0.1);
  skin.add(gaunt, H, look.glove, mirror);                                                     // wrist
  skin.add(new THREE.TorusGeometry(0.0345, 0.005, 8, 24).scale(1, 0.78, 1).translate(0, 0.03, 0.118), H, look.panel, mirror); // strap

  const fingers = FINGERS.map(([x, r, lengths], f) => {
    const root = [x * mx, BAR, 0];
    const b0 = child(H, root), b1 = child(b0, [0, 0, -lengths[0]]), b2 = child(b1, [0, 0, -lengths[1]]);
    skin.tube(root, r, lengths, [H, b0, b1, b2], look.glove);
    return { bones: [bones[b0], bones[b1], bones[b2]], closed: closedCurl(lengths), spread: SPREAD[f] * mx };
  });
  const tb = THUMB.base, tBase = [tb[0] * mx, tb[1], tb[2]];
  const tPoints = (pts) => [tb, ...pts].map((p) => new THREE.Vector3(p[0] * mx, p[1], p[2]));
  const closedPts = tPoints(THUMB.closed), openPts = tPoints(THUMB.open);
  const tLen = [0, 1, 2].map((k) => closedPts[k + 1].distanceTo(closedPts[k]));
  const t0 = child(H, tBase), t1 = child(t0, [0, 0, -tLen[0]]), t2 = child(t1, [0, 0, -tLen[1]]);
  skin.tube(tBase, THUMB.r, tLen, [H, t0, t1, t2], look.glove);
  const thumb = [bones[t0], bones[t1], bones[t2]];
  const dirClosed = [0, 1, 2].map((k) => closedPts[k + 1].clone().sub(closedPts[k]).normalize());
  const dirOpen = [0, 1, 2].map((k) => openPts[k + 1].clone().sub(openPts[k]).normalize());

  const geo = skin.build();
  const mat = cabinSurface(light, 'suede', { vertexColors: true, shade, per: 1, tile: [0.5, 0.5], relief: 2.4, rough: 0.8, edge: 1.4 });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.bind(new THREE.Skeleton(bones, rest.map((m) => m.clone().invert())), new THREE.Matrix4());
  rig.add(mesh);

  const wrist = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3();
  const elbow = new THREE.Vector3(), m = new THREE.Matrix4(), bx = new THREE.Vector3(), bz = new THREE.Vector3();
  const pole = new THREE.Vector3(side * 0.75, -1, 0.15), lastPole = new THREE.Vector3(side * 0.75, -1, 0.15).normalize();
  const NZ = new THREE.Vector3(0, 0, -1), dir = new THREE.Vector3(), prevDir = new THREE.Vector3();
  const qWorld = new THREE.Quaternion(), qPrev = new THREE.Quaternion(), qStep = new THREE.Quaternion();

  /** Limb bone from a to b: +Y along it, +Z toward `out`, stretched to fit. */
  function limb(b, a, to, len, out) {
    d.subVectors(to, a);
    const l = d.length() || 1;
    d.multiplyScalar(1 / l);
    bz.copy(out).addScaledVector(d, -out.dot(d)).normalize();
    bx.crossVectors(d, bz);
    m.makeBasis(bx, d, bz);
    b.position.copy(a);
    b.quaternion.setFromRotationMatrix(m);
    b.scale.set(1, l / len, 1);
  }

  return {
    mesh, rig,

    /**
     * @param {THREE.Vector3} shoulder cockpit space
     * @param {{position: THREE.Vector3, quaternion: THREE.Quaternion}} frame hand space in cockpit space
     * @param {number} open 0 = fist around the bar, 1 = fingers spread
     */
    pose(shoulder, frame, open) {
      hand.position.copy(frame.position);
      hand.quaternion.copy(frame.quaternion);
      wrist.copy(WRIST).applyQuaternion(frame.quaternion).add(frame.position);
      // Two-bone reach: the elbow bends down and outward. The bend direction is smoothed and never turns over.
      d.subVectors(wrist, shoulder);
      const dist = d.length();
      u.copy(d).multiplyScalar(1 / (dist || 1));
      p.copy(pole).addScaledVector(u, -pole.dot(u));
      if (p.lengthSq() < 1e-6) p.copy(lastPole);
      p.normalize();
      if (p.dot(lastPole) < 0) p.negate();
      lastPole.copy(p);
      if (dist >= UPPER + FORE - 1e-4) elbow.copy(shoulder).addScaledVector(u, dist * UPPER / (UPPER + FORE));
      else {
        const a = (UPPER * UPPER - FORE * FORE + dist * dist) / (2 * dist);
        elbow.copy(shoulder).addScaledVector(u, a).addScaledVector(p, Math.sqrt(Math.max(0, UPPER * UPPER - a * a)));
      }
      limb(upper, shoulder, elbow, UPPER, p);
      // The stripe on the forearm faces up and out.
      limb(fore, elbow, wrist, FORE, u.set(side * 0.5, 1, 0).normalize());
      const o = Math.min(1, Math.max(0, open)), e = o * o * (3 - 2 * o);
      for (const f of fingers) {
        for (let k = 0; k < 3; k++) f.bones[k].rotation.x = -(f.closed[k] + (OPEN_CURL[k] - f.closed[k]) * e);
        f.bones[0].rotation.y = f.spread * e;
      }
      // Thumb: each bone points along its blended direction, turned from the one before (no twist).
      qPrev.identity(); prevDir.copy(NZ);
      for (let k = 0; k < 3; k++) {
        dir.copy(dirClosed[k]).lerp(dirOpen[k], e).normalize();
        qStep.setFromUnitVectors(prevDir, dir);
        qWorld.copy(qStep).multiply(qPrev);
        thumb[k].quaternion.copy(qPrev).invert().multiply(qWorld);
        qPrev.copy(qWorld); prevDir.copy(dir);
      }
    },

    dispose() { geo.dispose(); mat.dispose(); },
  };
}
