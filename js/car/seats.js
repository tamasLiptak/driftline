// Cabin behind the dash: two sports seats, a rear bench, parcel shelf, carpet and belts.
// Body space; buckets: interior (leather), seatCloth (centre panels), seatAccent (stitching, belts).
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proGrid, proSweep } from './solids.js';
import { metricUv } from './interiorTextures.js';

/**
 * Cross-section of a padded shell, half width `w`: flat underside, full side bolsters of height `b`, a hollow centre of
 * height `c`, a sunk seam where the bolster is sewn on. Returns [across, up] pairs.
 */
function padded(w, b, c) {
  const half = [[w * 0.9, 0], [w, b * 0.18], [w * 1.01, b * 0.55], [w * 0.97, b * 0.86], [w * 0.87, b], [w * 0.8, b * 0.985], [w * 0.782, b * 0.985 - 0.006], [w * 0.765, b * 0.955], [w * 0.64, (b + c) / 2 + 0.004], [w * 0.52, c + 0.003], [w * 0.28, c]];
  return [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
}
const ease = (t) => t * t * (3 - 2 * t);
/** Smooth value through [t, v] pairs. */
const along = (pts, t) => { let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]]; return a[1] + (b[1] - a[1]) * ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])))); };

/**
 * Seat looks. Width, bolster height and centre height of cushion (c) and back (b) as [t, v] curves; `pipes` cushion
 * and back, across or `upright`, `flute`: how far they stand out, m; `shell` is the bucket of the cover around the centre; `sewn`: with
 * welts, runners and a harness of webbing; `caged`: the bar for the harness belongs to a cage; `posts`: how far out the posts of the head
 * rest stand if they rise out of the top of the back, `spread`: how much wider the shoulder straps lie there, so that they pass beside.
 */
const LOOKS = {
  sport: {
    shell: 'interior', lean: 0.3, height: 0.6, rest: 0.15, pipes: [5, 7],
    cW: [[0, 0.235], [0.5, 0.25], [1, 0.245]], cB: [[0, 0.115], [0.45, 0.15], [1, 0.12]], cC: [[0, 0.07], [0.6, 0.085], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.215], [0.3, 0.225], [0.68, 0.262], [0.88, 0.24], [1, 0.17]], bB: [[0, 0.13], [0.35, 0.185], [0.7, 0.175], [0.9, 0.12], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.118], [0.7, 0.1], [1, 0.1]],
  },
  /** Muscle car: broad leather buckets, the centre in suede sewn into fat rolls lying across. */
  muscle: {
    shell: 'interior', lean: 0.31, height: 0.58, rest: 0.14, pipes: [6, 8], flute: 0.0075, sewn: true, posts: 0.047, spread: 0.32,
    cW: [[0, 0.24], [0.5, 0.258], [1, 0.252]], cB: [[0, 0.115], [0.45, 0.142], [1, 0.118]], cC: [[0, 0.07], [0.6, 0.088], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.222], [0.3, 0.24], [0.7, 0.262], [0.9, 0.232], [1, 0.17]], bB: [[0, 0.128], [0.35, 0.176], [0.7, 0.168], [0.9, 0.12], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.118], [0.7, 0.1], [1, 0.1]],
  },
  /**
   * Modern bucket: the back runs up into its own head rest (`whole`), orange leather all over; `inserts`: a black strip down the middle, black
   * patches on the bolsters and a dark opening below the head rest, in the bucket of the plain interior.
   */
  modern: {
    shell: 'seatCloth', lean: 0.3, height: 0.79, rest: 0, pipes: [5, 7], whole: true, inserts: 'interior', flute: 0.004,
    cW: [[0, 0.235], [0.5, 0.254], [1, 0.246]], cB: [[0, 0.115], [0.45, 0.152], [1, 0.118]], cC: [[0, 0.07], [0.6, 0.085], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.212], [0.22, 0.228], [0.52, 0.266], [0.68, 0.25], [0.78, 0.165], [0.86, 0.135], [1, 0.112]],
    bB: [[0, 0.128], [0.28, 0.188], [0.55, 0.176], [0.72, 0.122], [0.8, 0.108], [0.92, 0.116], [1, 0.1]], bC: [[0, 0.1], [0.24, 0.12], [0.55, 0.1], [0.74, 0.092], [0.84, 0.108], [0.94, 0.122], [1, 0.1]],
  },
  /** Eighties sport seat: plain dark bolsters, a checked cloth centre sewn into three broad fields, webbing that lies on the seat. */
  retro: {
    shell: 'interior', lean: 0.3, height: 0.54, rest: 0.125, pipes: [3, 3], upright: true, sewn: true, caged: true,
    cW: [[0, 0.225], [0.5, 0.242], [1, 0.235]], cB: [[0, 0.105], [0.45, 0.128], [1, 0.108]], cC: [[0, 0.07], [0.6, 0.09], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.215], [0.4, 0.235], [0.75, 0.235], [0.92, 0.205], [1, 0.16]], bB: [[0, 0.12], [0.4, 0.158], [0.75, 0.15], [0.92, 0.115], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.116], [0.7, 0.102], [1, 0.1]],
  },
};

function sportSeat(out, x, floor, z, look = 'sport', hoop = null) {
  const { shell: cover, lean, height: L, rest, pipes: [nc, nb], upright, flute = upright ? 0.007 : 0.003, sewn, posts, spread = 0, whole, inserts, cW, cB, cC, bW, bB, bC } = LOOKS[look];
  const uv = (g) => metricUv(g, 9), N = 26;
  // Seat frames: a point at distance `t` along the part, `a` across, `h` out of the padding.
  const cushion = (t, a, h) => [x + a, floor + 0.075 + 0.045 * t + h, z - 0.04 + 0.5 * t];
  const root = [floor + 0.12, z + 0.015];
  const back = (t, a, h) => { const l = L * t, c = Math.cos(lean), s = Math.sin(lean); return [x + a, root[0] + l * c + (h - 0.1) * s, root[1] - l * s + (h - 0.1) * c]; };
  const shell = (frame, width, bolster, centre) => {
    const g = loftRings(N, 22, (i, j) => {
      const t = i / (N - 1), e = Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(t - 0.5) - 0.42) / 0.085) ** 2)); // rounded ends
      const [a, h] = padded(along(width, t), along(bolster, t), along(centre, t))[j];
      return frame(t, a * (0.9 + 0.1 * e), h * (0.45 + 0.55 * e));
    });
    out[cover].add(uv(g));
  };
  shell(cushion, cW, cB, cC);
  shell(back, bW, bB, bC);
  // Cloth centre with cross pipes, framed by a stitched seam.
  const panel = (frame, width, centre, t0, t1, pipes) => {
    const rolls = (u) => (upright || !sewn ? 1 : Math.sqrt(Math.min(1, u * 7, (1 - u) * 7))); // rolls lying across run out at the welt
    const at = (u, v, off) => { const t = t0 + (t1 - t0) * v, w = along(width, t) * 0.55, a = (u * 2 - 1) * w; return frame(t, a, along(centre, t) + 0.004 + off + flute * rolls(u) * Math.abs(Math.sin((upright ? u : v) * Math.PI * pipes)) ** 0.5 + 0.006 * (u * 2 - 1) ** 6); };
    const up = new THREE.Vector3(...frame(0.5, 0, 0.2)).sub(new THREE.Vector3(...frame(0.5, 0, 0))).normalize();
    const g = proGrid(upright ? pipes * 6 + 1 : 9, upright && sewn ? 15 : pipes * 6 + 1, (u, v) => [...at(u, v, 0), up.x, up.y, up.z]);
    g.computeVertexNormals();
    out.seatCloth.add(uv(g));
    for (const u of [0, 1]) {
      const pts = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(...at(u, i / 13, 0.002)));
      out.seatAccent.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0017, 5));
    }
  };
  panel(cushion, cW, cC, 0.14, 0.9, nc);
  panel(back, bW, bC, 0.1, whole ? 0.66 : 0.9, nb);
  if (inserts) insertParts(out[inserts], { frames: [cushion, back], widths: [cW, bW], bolsters: [cB, bB], centres: [cC, bC], flute });
  // Headrest on two posts, seat rails.
  const [, hy, hz] = back(1, 0, 0.12);
  const steel = hoop ? out.interior : out.cage; // a painted cage keeps its colour to itself
  if (!whole) {
    out[cover].add(uv(roundBox(0.245, rest, 0.095, 0.042, 5).rotateX(-0.16).translate(x, hy + 0.03 + rest / 2, hz - 0.005)));
    out.seatCloth.add(uv(roundBox(0.15, rest - 0.055, 0.02, 0.009, 3).rotateX(-0.16).translate(x, hy + 0.037 + rest / 2, hz + 0.038)));
    if (posts) for (const s of [posts, -posts]) steel.add(new THREE.CylinderGeometry(0.006, 0.006, 0.105, 10).rotateX(0.4).translate(x + s, hy + 0.005, hz - 0.031));
    else for (const s of [0.055, -0.055]) steel.add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 10).rotateX(-0.2).translate(x + s, hy + 0.02, hz));
  }
  for (const s of [0.17, -0.17]) steel.add(roundBox(0.035, 0.05, 0.5, 0.008, 1).translate(x + s, floor + 0.04, z + 0.2));
  // Side shell with the recliner wheel.
  for (const s of [1, -1]) out.interior.add(uv(roundBox(0.022, 0.11, 0.4, 0.01, 2).translate(x + s * 0.238, floor + 0.095, z + 0.16)));
  if (sewn) sewnParts(out, { frames: [cushion, back], widths: [cW, bW], bolsters: [cB, bB], centres: [cC, bC], x, floor, z, rest, head: [hy, hz], hoop, posts, spread });
  // Harness: two shoulder straps from the lap over the back to the hoop behind the seat, one lap strap.
  if (hoop && !sewn) {
    const buckle = new THREE.Vector3(...back(0.1, 0, 0.16));
    for (const s of [1, -1]) {
      const path = new THREE.CatmullRomCurve3([buckle, ...[0.35, 0.6, 0.85, 0.97].map((t) => new THREE.Vector3(...back(t, s * (0.045 + 0.04 * t), along(bC, t) + 0.018))), new THREE.Vector3(x + s * 0.08, hy - 0.005, hz - 0.1), new THREE.Vector3(x + s * 0.07, hoop.y, hoop.z)]);
      const tan = new THREE.Vector3(), n = new THREE.Vector3();
      out.seatAccent.add(proSweep(30, 4, (i, j) => { const p = path.getPointAt(i / 29); path.getTangentAt(i / 29, tan); n.set(0, -tan.z, tan.y).normalize(); const k = [1, -1, -1, 1][j] * 0.0015; return [p.x + [0.023, 0.023, -0.023, -0.023][j], p.y + n.y * k, p.z + n.z * k]; }));
      const lap = new THREE.CatmullRomCurve3([buckle, new THREE.Vector3(x + s * 0.13, buckle.y - 0.015, buckle.z + 0.02), new THREE.Vector3(x + s * 0.22, floor + 0.17, z + 0.06), new THREE.Vector3(x + s * 0.25, floor + 0.05, z - 0.02)]);
      out.seatAccent.add(proSweep(16, 4, (i, j) => { const p = lap.getPointAt(i / 15); return [p.x, p.y + [0.02, 0.02, -0.02, -0.02][j], p.z + [1, -1, -1, 1][j] * 0.0015]; }));
    }
    out.cage.add(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 20).rotateX(Math.PI / 2 - lean).translate(buckle.x, buckle.y, buckle.z + 0.004));
  }
}

/** Black leather on the modern bucket: patches that follow its padding 2 mm above it. */
function insertParts(bucket, { frames, widths, bolsters, centres, flute }) {
  /** Patch between t0 and t1, from a0 to a1 (shares of half the width), its edges sunk into the padding. */
  const patch = (k, t0, t1, a0, a1, height, nu = 7, nv = 24, sink = 0.003) => {
    const at = (u, v) => { const t = t0 + (t1 - t0) * v, a = a0 + (a1 - a0) * u, rim = Math.min(1, u * 6, (1 - u) * 6, v * 12, (1 - v) * 12); return frames[k](t, a * along(widths[k], t), height(t, a, v) - sink + (sink + 0.0025) * Math.sqrt(Math.max(0, rim))); };
    const up = new THREE.Vector3(...frames[k](0.5, 0, 0.2)).sub(new THREE.Vector3(...frames[k](0.5, 0, 0))).normalize(), g = proGrid(nu, nv, (u, v) => [...at(u, v), up.x, up.y, up.z]);
    g.computeVertexNormals();
    bucket.add(metricUv(g, 9));
  };
  const crest = (k) => (t, a) => { const b = along(bolsters[k], t), q = Math.abs(a); return q < 0.8 ? b * (0.955 + 0.03 * ease(Math.min(1, Math.max(0, (q - 0.765) / 0.035)))) : b * (1 - 0.14 * ease(Math.min(1, Math.max(0, (q - 0.87) / 0.1)))); };
  for (const [k, end] of [[0, 0.9], [1, 0.66]]) {
    patch(k, k ? 0.1 : 0.14, end, -0.15, 0.15, (t) => along(centres[k], t) + 0.0045 + flute, 7, 30, 0);
    for (const s of [1, -1]) patch(k, k ? 0.26 : 0.3, k ? 0.58 : 0.78, s * 0.8, s * 0.955, crest(k), 7, 18);
  }
  patch(1, 0.7, 0.765, -0.62, 0.62, (t) => along(centres[1], t) + 0.004, 13, 7); // the opening below the head rest
}

/** Woven strap through `pts`, each [place, way out of what it lies on], `w` half its width. */
function webbing(pts, w, n = 26) {
  const path = new THREE.CatmullRomCurve3(pts.map(([p]) => p), false, 'centripetal'), tan = new THREE.Vector3(), up = new THREE.Vector3(), across = new THREE.Vector3(), m = pts.length - 1;
  return loftRings(n, 6, (i, j) => {
    const t = i / (n - 1), k = Math.min(m - 1, Math.floor(t * m)), p = path.getPoint(t);
    path.getTangent(t, tan);
    across.crossVectors(tan, up.lerpVectors(pts[k][1], pts[k + 1][1], t * m - k)).normalize(); up.crossVectors(across, tan).normalize();
    const [a, h] = [[1, 0], [0.94, 0.0014], [-0.94, 0.0014], [-1, 0], [-0.94, -0.0012], [0.94, -0.0012]][j];
    return p.addScaledVector(across, a * w).addScaledVector(up, h).toArray();
  });
}

/** What the sewn seat has beside its padding: seams on the bolsters, a framed head rest, runners on the floor, and a harness with its round lock. */
function sewnParts(out, { frames, widths, bolsters, centres, x, floor, z, rest, head: [hy, hz], hoop, posts, spread }) {
  const V = (p) => new THREE.Vector3(...p), way = (frame, t, a, h) => V(frame(t, a, h + 0.1)).sub(V(frame(t, a, h))).normalize();
  frames.forEach((frame, k) => { // welt along the crest of both bolsters
    for (const s of [1, -1]) out.seatAccent.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const t = 0.1 + 0.8 * i / 8; return V(frame(t, s * along(widths[k], t) * 0.835, along(bolsters[k], t) + 0.0004)); })), 20, 0.0019, 5));
  });
  // Head rest: a rubber sleeve on each post, a welt around its front.
  const oval = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 1 / (c ** 6 + s ** 6) ** (1 / 6); return new THREE.Vector3(c * n * 0.08, s * n * (rest / 2 - 0.022), 0.0545); });
  out.seatAccent.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(oval, true), 36, 0.0017, 5).rotateX(-0.16).translate(x, hy + 0.033 + rest / 2, hz - 0.006));
  if (posts) for (const s of [posts, -posts]) out.interior.add(new THREE.CylinderGeometry(0.0115, 0.014, 0.014, 14).rotateX(-0.2).translate(x + s, hy - 0.013, hz - 0.039));
  else for (const s of [0.055, -0.055]) out.interior.add(new THREE.CylinderGeometry(0.0115, 0.014, 0.014, 14).translate(x + s, hy + 0.001, hz + 0.004));
  // Runners: a rail in a channel, a foot with a bolt at both ends, the bar that unlocks them, the wheel for the back.
  for (const s of [0.17, -0.17]) {
    out.interior.add(roundBox(0.05, 0.014, 0.56, 0.003, 1).translate(x + s, floor + 0.017, z + 0.2));
    for (const e of [-0.085, 0.485]) { out.interior.add(roundBox(0.06, 0.01, 0.05, 0.003, 1).translate(x + s, floor + 0.015, z + e)); out.interior.add(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 6).translate(x + s, floor + 0.023, z + e)); }
  }
  out.interior.add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.33, 10).rotateZ(Math.PI / 2).translate(x, floor + 0.045, z + 0.475));
  for (const s of [1, -1]) out.interior.add(new THREE.CylinderGeometry(0.036, 0.038, 0.02, 24).rotateZ(Math.PI / 2).translate(x + s * 0.253, floor + 0.13, z + 0.012));
  if (!hoop) return;
  // Harness: shoulder straps over the back to the bar behind it, lap straps over the bolsters to the floor.
  const [cushion, back] = frames, [cW, bW] = widths, [cB] = bolsters, [cC, bC] = centres, lock = V(cushion(0.3, 0, along(cC, 0.3) + 0.022)), lift = way(cushion, 0.3, 0, 0.1);
  const on = (frame, t, a, h) => [V(frame(t, a, h)), way(frame, t, a, h)], out_ = new THREE.Vector3();
  for (const s of [1, -1]) {
    const y = (t) => along(bC, t) + 0.0145, apart = (t, a) => s * a * (1 + spread * t);
    out.seatAccent.add(webbing([[lock.clone().add(new THREE.Vector3(s * 0.012, 0, -0.01)), lift], on(cushion, 0.2, s * 0.03, along(cC, 0.2) + 0.018), on(back, 0.13, apart(0.13, 0.042), y(0.13) + 0.006), on(back, 0.32, apart(0.32, 0.052), y(0.32)), on(back, 0.55, apart(0.55, 0.062), y(0.55)), on(back, 0.78, apart(0.78, 0.07), y(0.78)),
      on(back, 0.96, apart(0.96, 0.074), y(0.96)), [V([x + apart(1, 0.074), hy + 0.006, hz - 0.03]), new THREE.Vector3(0, 1, 0)], [V([x + apart(1, 0.07), hoop.y + 0.02, hoop.z + 0.012]), new THREE.Vector3(0, 0.7, -0.7)]], 0.0225, 36));
    const [p, up] = on(back, 0.42, apart(0.42, 0.0565), y(0.42) + 0.002), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    out.interior.add(roundBox(0.056, 0.034, 0.007, 0.003, 1).applyQuaternion(turn).translate(p.x, p.y, p.z)); // adjuster
    const side = out_.set(s, 0, 0).clone(), slope = new THREE.Vector3(s * 0.6, 0.8, 0), w = along(cW, 0.2), b = along(cB, 0.2);
    out.seatAccent.add(webbing([[lock.clone().add(new THREE.Vector3(s * 0.016, 0, 0)), lift], on(cushion, 0.26, s * w * 0.42, along(cC, 0.26) + 0.018), [V(cushion(0.22, s * w * 0.72, b)), new THREE.Vector3(-s * 0.35, 0.95, 0)], [V(cushion(0.2, s * w * 0.9, b + 0.007)), slope],
      [V(cushion(0.17, s * (w * 1.02 + 0.016), b * 0.55)), side], [V([x + s * 0.27, floor + 0.05, z + 0.01]), side]], 0.0225, 24));
  }
  const toLift = (g) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lift)).translate(lock.x, lock.y, lock.z), turned = (pts, n) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), n);
  out.interior.add(toLift(turned([[0.031, -0.006], [0.031, 0.004], [0.028, 0.0075], [0.0001, 0.0075]], 24)));
  out.cage.add(toLift(turned([[0.019, 0.007], [0.019, 0.012], [0.017, 0.0145], [0.0001, 0.0145]], 20)));
  out.interior.add(toLift(roundBox(0.03, 0.007, 0.006, 0.002, 1).translate(0, 0.0155, 0)));
}

/**
 * Bolted cage behind the front seats: a main hoop that follows the inside of the glasshouse down to the floor, a diagonal, the bar the
 * harness hangs on, two stays to the back; foam on what a head can reach, plates with bolts at the feet.
 * @param {object} o cabin: the glasshouse; belt, floor: heights; z: of the hoop; hoop: { y, z } of the harness bar; tail: z of the feet of the stays
 */
export function rollCage(out, { cabin, belt, floor, z, hoop, tail }) {
  const R = 0.018, V = (x, y, q) => new THREE.Vector3(x, y, q), p = V(0, 0, 0);
  const wall = (y) => { // half width of the glasshouse at height y beside the hoop
    let lo = cabin.pillarA[1], hi = cabin.columns, t = 0;
    for (let k = 0; k < 4; k++) {
      let a = 0, b = 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (cabin.point((lo + hi) / 2, m, p).y < y) a = m; else b = m; } t = a;
      let c = cabin.pillarA[1], d = cabin.sideColumn * 2; for (let i = 0; i < 16; i++) { const m = (c + d) / 2; if (cabin.point(m, t, p).z > z) c = m; else d = m; } lo = hi = c;
    }
    return cabin.point(lo, t, p).x;
  };
  const top = (x) => cabin.roofAt(x, z) - 0.074, leg = 0.605, yt = top(0.4), inset = 0.05, xs = Math.min(leg, wall(belt + 0.09) - inset), xt = wall(yt - 0.05) - inset;
  const tube = (bucket, pts, r, n, m, closed = false) => out[bucket].add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), n, r, m));
  const hoopPts = [V(leg, floor + 0.01, z), V(leg, belt - 0.05, z), V(xs, belt + 0.09, z), V(xt, yt - 0.05, z), V(xt - 0.012, yt - 0.018, z), V(xt - 0.045, top(xt - 0.045) + 0.002, z), V(xt - 0.1, top(xt - 0.1) + 0.004, z)], mirrored = hoopPts.map((q) => V(-q.x, q.y, q.z)).reverse();
  tube('cage', [...hoopPts, V(0, top(0), z), ...mirrored], R, 72, 10);
  const node = V(xt - 0.02, yt - 0.03, z), low = V(-leg, belt - 0.04, z);
  tube('cage', [low, V(node.x, node.y, z)], R * 0.9, 1, 10);
  out.cage.add(new THREE.CylinderGeometry(R * 0.95, R * 0.95, leg * 2, 12).rotateZ(Math.PI / 2).translate(0, hoop.y, hoop.z));
  for (const s of [1, -1]) {
    const foot = V(0.545 * s, belt - 0.005, tail);
    tube('cage', [V(node.x * s, node.y, z), foot], R * 0.95, 1, 10);
    out.cage.add(roundBox(0.1, 0.008, 0.12, 0.002, 1).translate(foot.x, foot.y, foot.z), false);
    out.cage.add(roundBox(0.12, 0.012, 0.13, 0.003, 1).translate(leg * s, floor + 0.016, z));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      out.interior.add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.01, 6).translate(leg * s + a * 0.044, floor + 0.026, z + b * 0.048));
      out.interior.add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.009, 6).translate(foot.x + a * 0.037, foot.y + 0.007, foot.z + b * 0.046));
    }
    // Weld beads where tubes meet, foam from the shoulder over the head with straps around it.
    for (const [q, r] of [[V(node.x * s, node.y, z), R * 1.32], [V(leg * s, hoop.y, z), R * 1.25]]) out.cage.add(new THREE.SphereGeometry(r, 14, 8).translate(q.x, q.y, q.z));
    const soft = new THREE.CatmullRomCurve3([hoopPts[2].clone().lerp(hoopPts[3], 0.3), hoopPts[3].clone().lerp(hoopPts[2], 0.22)].map((q) => V(q.x * s, q.y, q.z)));
    const over = new THREE.CatmullRomCurve3([0.1, 0.4, 0.7, 1].map((t) => { const x = (xt - 0.08) * (1 - t) + 0.06 * t; return V(x * s, top(x) - 0.004, z); }));
    for (const [c, n] of [[soft, 3], [over, 5]]) {
      out.interior.add(new THREE.TubeGeometry(c, 8, 0.029, 12));
      const tan = V(0, 0, 0), up = V(0, 1, 0);
      for (let k = 0; k <= n; k++) { const t = k / n, end = k === 0 || k === n, turn = new THREE.Quaternion().setFromUnitVectors(up, c.getTangentAt(t, tan)), q = c.getPointAt(t); out[end ? 'interior' : 'seatAccent'].add(new THREE.CylinderGeometry(end ? 0.027 : 0.0298, end ? 0.027 : 0.0298, end ? 0.012 : 0.006, 12).applyQuaternion(turn).translate(q.x, q.y, q.z)); }
    }
  }
}

/**
 * Everything in the cabin behind the dash, scaled to the width of the body.
 * @param {object} o seatZ, floor; look of the seats (LOOKS); carpet: bucket of floor and shelf; belts 'three' or 'harness'
 */
export function sportCabin(out, body, d, { seatZ, floor, look = 'sport', carpet = 'seatCloth', belts = 'three' }) {
  const uv = (g) => metricUv(g, 9), wide = d.halfWidth - 0.16, half = d.halfWidth / 0.89;
  const hoop = belts === 'harness' ? { y: floor + 0.5, z: seatZ - 0.22 } : null;
  for (const x of [0.35, -0.35]) sportSeat(out, x, floor, seatZ, look, hoop);
  // Carpet with a raised tunnel, bulkhead in front of the feet.
  const front = d.axle - d.arch - 0.12;
  out[carpet].add(uv(roundBox(wide * 2, 0.012, front - seatZ + 0.75, 0.004, 1).translate(0, floor + 0.004, (front + seatZ - 0.75) / 2)));
  const wall = Math.min(0.46, (body.topAt(wide, front) - 0.03 - floor) / 0.97); // stays under the bonnet
  out.interior.add(uv(roundBox(wide * 2, wall, 0.03, 0.01, 1).rotateX(-0.25).translate(0, floor + wall / 2 - 0.01, front + 0.02)));
  // Rear bench: two shaped places, side pads over the wheel arches.
  const bz = seatZ - 0.42;
  const cover = LOOKS[look].shell;
  for (const x of [0.27 * half, -0.27 * half]) {
    out[cover].add(uv(roundBox(0.5 * half, 0.14, 0.42, 0.055, 4).rotateX(-0.12).translate(x, floor + 0.12, bz - 0.06)));
    out.seatCloth.add(uv(roundBox(0.3, 0.02, 0.33, 0.009, 2).rotateX(-0.12).translate(x, floor + 0.19, bz - 0.05)));
    out[cover].add(uv(roundBox(0.5 * half, 0.44, 0.13, 0.055, 4).rotateX(-0.42).translate(x, floor + 0.35, bz - 0.34)));
    out.seatCloth.add(uv(roundBox(0.3, 0.34, 0.02, 0.009, 2).rotateX(-0.42).translate(x, floor + 0.365, bz - 0.278)));
    if (LOOKS[look].flute) { // rolls and a welt, as on the seats in front
      const welt = (w, h) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[w, h], [-w, h], [-w, -h], [w, -h]].flatMap(([a, b], k, q) => { const [c, e] = q[(k + 1) % 4]; return [0.04, 0.5, 0.96].map((t) => new THREE.Vector3(a + (c - a) * t, b + (e - b) * t, 0)); }), true), 36, 0.0019, 4);
      out.seatAccent.add(welt(0.149, 0.169).translate(0, 0, 0.0085).rotateX(-0.42).translate(x, floor + 0.365, bz - 0.278));
      out.seatAccent.add(welt(0.149, 0.164).rotateX(-Math.PI / 2).translate(0, 0.0085, 0).rotateX(-0.12).translate(x, floor + 0.19, bz - 0.05));
      const rolls = (h) => { const g = proGrid(5, 31, (u, v) => [(u - 0.5) * 0.29, (v - 0.5) * h, 0.0085 + 0.009 * Math.sqrt(Math.min(1, u * 5, (1 - u) * 5) * Math.abs(Math.sin(v * Math.PI * 5))), 0, 0, 1]); g.computeVertexNormals(); return g; };
      out.seatCloth.add(uv(rolls(0.33).rotateX(-0.42).translate(x, floor + 0.365, bz - 0.278)));
      out.seatCloth.add(uv(rolls(0.32).rotateX(-Math.PI / 2).rotateX(-0.12).translate(x, floor + 0.19, bz - 0.05)));
    }
  }
  for (const s of [1, -1]) out.interior.add(uv(roundBox(0.17, 0.5, 0.75, 0.05, 3).translate(s * (wide - 0.095), floor + 0.245, bz - 0.16)));
  // Parcel shelf up to the rear screen, with two speaker grilles.
  const b = d.cabin.base, z0 = bz - 0.3;
  const shelf = new Bucket();
  shelf.add(proGrid(25, 10, (u, v) => {
    const x = (u * 2 - 1) * (b.c[0] - 0.03), end = b.rear + 0.02 + (b.c[1] - b.rear) * (x / b.c[0]) ** 2, zz = z0 + (end - z0) * v;
    return [x, body.topAt(x, zz) + 0.004, zz, 0, 1, 0];
  }));
  out[carpet].add(uv(shelf.build()));
  for (const x of [0.42, -0.42]) out.interior.add(new THREE.CylinderGeometry(0.075, 0.08, 0.016, 28).translate(x, body.topAt(0.42, z0 - 0.25) + 0.01, z0 - 0.23));
  if (hoop) { if (!LOOKS[look].caged) out.cage.add(new THREE.CylinderGeometry(0.018, 0.018, wide * 2 - 0.1, 10).rotateZ(Math.PI / 2).translate(0, hoop.y, hoop.z)); return; } // a full cage brings its own bar
  // Three-point belts: from the pillar down behind each seat.
  for (const s of [1, -1]) {
    const path = new THREE.CatmullRomCurve3([[wide - 0.09, 1.13, seatZ - 0.16], [wide - 0.075, 0.95, seatZ - 0.12], [wide - 0.1, 0.7, seatZ - 0.06], [wide - 0.12, floor + 0.04, seatZ - 0.03]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
    out.interior.add(proSweep(18, 4, (i, j) => { const p = path.getPointAt(i / 17); return [p.x + [0.0012, -0.0012, -0.0012, 0.0012][j], p.y, p.z + [0.023, 0.023, -0.023, -0.023][j]]; }));
  }
}
