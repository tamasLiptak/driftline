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
 * and back, across or `upright`; `shell` is the bucket of the cover around the centre.
 */
const LOOKS = {
  sport: {
    shell: 'interior', lean: 0.3, height: 0.6, rest: 0.15, pipes: [5, 7],
    cW: [[0, 0.235], [0.5, 0.25], [1, 0.245]], cB: [[0, 0.115], [0.45, 0.15], [1, 0.12]], cC: [[0, 0.07], [0.6, 0.085], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.215], [0.3, 0.225], [0.68, 0.262], [0.88, 0.24], [1, 0.17]], bB: [[0, 0.13], [0.35, 0.185], [0.7, 0.175], [0.9, 0.12], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.118], [0.7, 0.1], [1, 0.1]],
  },
  /** Muscle car: broad leather buckets with wide pipes lying across. */
  muscle: {
    shell: 'interior', lean: 0.31, height: 0.58, rest: 0.14, pipes: [4, 6],
    cW: [[0, 0.24], [0.5, 0.258], [1, 0.252]], cB: [[0, 0.115], [0.45, 0.142], [1, 0.118]], cC: [[0, 0.07], [0.6, 0.088], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.222], [0.3, 0.24], [0.7, 0.262], [0.9, 0.232], [1, 0.17]], bB: [[0, 0.128], [0.35, 0.176], [0.7, 0.168], [0.9, 0.12], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.118], [0.7, 0.1], [1, 0.1]],
  },
  /** Eighties: all cloth, low soft bolsters, broad upright pipes. */
  retro: {
    shell: 'seatCloth', lean: 0.3, height: 0.54, rest: 0.115, pipes: [6, 6], upright: true,
    cW: [[0, 0.225], [0.5, 0.242], [1, 0.235]], cB: [[0, 0.105], [0.45, 0.128], [1, 0.108]], cC: [[0, 0.07], [0.6, 0.09], [0.9, 0.1], [1, 0.07]],
    bW: [[0, 0.215], [0.4, 0.235], [0.75, 0.235], [0.92, 0.205], [1, 0.16]], bB: [[0, 0.12], [0.4, 0.158], [0.75, 0.15], [0.92, 0.115], [1, 0.1]], bC: [[0, 0.1], [0.3, 0.116], [0.7, 0.102], [1, 0.1]],
  },
};

function sportSeat(out, x, floor, z, look = 'sport', hoop = null) {
  const { shell: cover, lean, height: L, rest, pipes: [nc, nb], upright, cW, cB, cC, bW, bB, bC } = LOOKS[look];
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
    const at = (u, v, off) => { const t = t0 + (t1 - t0) * v, w = along(width, t) * 0.55, a = (u * 2 - 1) * w; return frame(t, a, along(centre, t) + 0.004 + off + (upright ? 0.007 : 0.003) * Math.abs(Math.sin((upright ? u : v) * Math.PI * pipes)) ** 0.5 + 0.006 * (u * 2 - 1) ** 6); };
    const up = new THREE.Vector3(...frame(0.5, 0, 0.2)).sub(new THREE.Vector3(...frame(0.5, 0, 0))).normalize();
    const g = proGrid(upright ? pipes * 6 + 1 : 9, pipes * 6 + 1, (u, v) => [...at(u, v, 0), up.x, up.y, up.z]);
    g.computeVertexNormals();
    out.seatCloth.add(uv(g));
    for (const u of [0, 1]) {
      const pts = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(...at(u, i / 13, 0.002)));
      out.seatAccent.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0017, 5));
    }
  };
  panel(cushion, cW, cC, 0.14, 0.9, nc);
  panel(back, bW, bC, 0.1, 0.9, nb);
  // Headrest on two posts, seat rails.
  const [, hy, hz] = back(1, 0, 0.12);
  out[cover].add(uv(roundBox(0.245, rest, 0.095, 0.042, 5).rotateX(-0.16).translate(x, hy + 0.03 + rest / 2, hz - 0.005)));
  out.seatCloth.add(uv(roundBox(0.15, rest - 0.055, 0.02, 0.009, 3).rotateX(-0.16).translate(x, hy + 0.037 + rest / 2, hz + 0.038)));
  const steel = hoop ? out.interior : out.cage; // a painted cage keeps its colour to itself
  for (const s of [0.055, -0.055]) steel.add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 10).rotateX(-0.2).translate(x + s, hy + 0.02, hz));
  for (const s of [0.17, -0.17]) steel.add(roundBox(0.035, 0.05, 0.5, 0.008, 1).translate(x + s, floor + 0.04, z + 0.2));
  // Side shell with the recliner wheel.
  for (const s of [1, -1]) out.interior.add(uv(roundBox(0.022, 0.11, 0.4, 0.01, 2).translate(x + s * 0.238, floor + 0.095, z + 0.16)));
  // Harness: two shoulder straps from the lap over the back to the hoop behind the seat, one lap strap.
  if (hoop) {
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
  if (hoop) { out.cage.add(new THREE.CylinderGeometry(0.018, 0.018, wide * 2 - 0.1, 10).rotateZ(Math.PI / 2).translate(0, hoop.y, hoop.z)); return; }
  // Three-point belts: from the pillar down behind each seat.
  for (const s of [1, -1]) {
    const path = new THREE.CatmullRomCurve3([[wide - 0.09, 1.13, seatZ - 0.16], [wide - 0.075, 0.95, seatZ - 0.12], [wide - 0.1, 0.7, seatZ - 0.06], [wide - 0.12, floor + 0.04, seatZ - 0.03]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
    out.interior.add(proSweep(18, 4, (i, j) => { const p = path.getPointAt(i / 17); return [p.x + [0.0012, -0.0012, -0.0012, 0.0012][j], p.y, p.z + [0.023, 0.023, -0.023, -0.023][j]]; }));
  }
}
