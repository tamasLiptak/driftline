// Cabin of the Raijin behind the dash: two sports seats, a rear bench, parcel shelf, carpet and belts.
// Body space; buckets: interior (leather), seatCloth (centre panels), seatAccent (stitching, belts).
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { loftRings, proGrid, proSweep } from './solids.js';
import { metricUv } from './interiorTextures.js';

/**
 * Cross-section of a padded shell, half width `w`: flat underside, full side bolsters of height `b`, a hollow centre of
 * height `c`. Returns [across, up] pairs.
 */
function padded(w, b, c) {
  const half = [[w * 0.9, 0], [w, b * 0.18], [w * 1.01, b * 0.55], [w * 0.97, b * 0.86], [w * 0.87, b], [w * 0.76, b * 0.95], [w * 0.64, (b + c) / 2 + 0.004], [w * 0.52, c + 0.003], [w * 0.28, c]];
  return [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
}
const ease = (t) => t * t * (3 - 2 * t);
/** Smooth value through [t, v] pairs. */
const along = (pts, t) => { let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]]; return a[1] + (b[1] - a[1]) * ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])))); };

function sportSeat(out, x, floor, z) {
  const uv = (g) => metricUv(g, 9), lean = 0.3, N = 26;
  // Seat frames: a point at distance `t` along the part, `a` across, `h` out of the padding.
  const cushion = (t, a, h) => [x + a, floor + 0.075 + 0.045 * t + h, z - 0.04 + 0.5 * t];
  const root = [floor + 0.12, z + 0.015], L = 0.6;
  const back = (t, a, h) => { const l = L * t, c = Math.cos(lean), s = Math.sin(lean); return [x + a, root[0] + l * c + (h - 0.1) * s, root[1] - l * s + (h - 0.1) * c]; };
  const shell = (frame, width, bolster, centre) => {
    const g = loftRings(N, 18, (i, j) => {
      const t = i / (N - 1), e = Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(t - 0.5) - 0.42) / 0.085) ** 2)); // rounded ends
      const [a, h] = padded(along(width, t), along(bolster, t), along(centre, t))[j];
      return frame(t, a * (0.9 + 0.1 * e), h * (0.45 + 0.55 * e));
    });
    out.interior.add(uv(g));
  };
  const cW = [[0, 0.235], [0.5, 0.25], [1, 0.245]], cB = [[0, 0.115], [0.45, 0.15], [1, 0.12]], cC = [[0, 0.07], [0.6, 0.085], [0.9, 0.1], [1, 0.07]];
  const bW = [[0, 0.215], [0.3, 0.225], [0.68, 0.262], [0.88, 0.24], [1, 0.17]], bB = [[0, 0.13], [0.35, 0.185], [0.7, 0.175], [0.9, 0.12], [1, 0.1]], bC = [[0, 0.1], [0.3, 0.118], [0.7, 0.1], [1, 0.1]];
  shell(cushion, cW, cB, cC);
  shell(back, bW, bB, bC);
  // Cloth centre with cross pipes, framed by a stitched seam.
  const panel = (frame, width, centre, t0, t1, pipes) => {
    const at = (u, v, off) => { const t = t0 + (t1 - t0) * v, w = along(width, t) * 0.55, a = (u * 2 - 1) * w; return frame(t, a, along(centre, t) + 0.004 + off + 0.003 * Math.abs(Math.sin(v * Math.PI * pipes)) ** 0.5 + 0.006 * (u * 2 - 1) ** 6); };
    const up = new THREE.Vector3(...frame(0.5, 0, 0.2)).sub(new THREE.Vector3(...frame(0.5, 0, 0))).normalize();
    const g = proGrid(9, pipes * 6 + 1, (u, v) => [...at(u, v, 0), up.x, up.y, up.z]);
    g.computeVertexNormals();
    out.seatCloth.add(uv(g));
    for (const u of [0, 1]) {
      const pts = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(...at(u, i / 13, 0.002)));
      out.seatAccent.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0026, 5));
    }
  };
  panel(cushion, cW, cC, 0.14, 0.9, 5);
  panel(back, bW, bC, 0.1, 0.9, 7);
  // Headrest on two posts, seat rails.
  const [, hy, hz] = back(1, 0, 0.12);
  out.interior.add(uv(roundBox(0.245, 0.15, 0.095, 0.042, 5).rotateX(-0.16).translate(x, hy + 0.105, hz - 0.005)));
  out.seatCloth.add(uv(roundBox(0.15, 0.095, 0.02, 0.009, 3).rotateX(-0.16).translate(x, hy + 0.112, hz + 0.038)));
  for (const s of [0.055, -0.055]) out.cage.add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 10).rotateX(-0.2).translate(x + s, hy + 0.02, hz));
  for (const s of [0.17, -0.17]) out.cage.add(roundBox(0.035, 0.05, 0.5, 0.008, 1).translate(x + s, floor + 0.04, z + 0.2));
  // Side shell with the recliner wheel.
  for (const s of [1, -1]) out.interior.add(uv(roundBox(0.022, 0.11, 0.4, 0.01, 2).translate(x + s * 0.238, floor + 0.095, z + 0.16)));
}

/** Everything in the cabin behind the dash. */
export function sportCabin(out, body, d, { seatZ, floor }) {
  const uv = (g) => metricUv(g, 9);
  for (const x of [0.35, -0.35]) sportSeat(out, x, floor, seatZ);
  // Carpet with a raised tunnel, bulkhead in front of the feet.
  const front = d.axle - d.arch - 0.12;
  out.seatCloth.add(uv(roundBox(1.46, 0.012, front - seatZ + 0.75, 0.004, 1).translate(0, floor + 0.004, (front + seatZ - 0.75) / 2)));
  out.interior.add(uv(roundBox(1.46, 0.46, 0.03, 0.01, 1).rotateX(-0.25).translate(0, floor + 0.22, front + 0.02)));
  // Rear bench: two shaped places, side pads over the wheel arches.
  const bz = seatZ - 0.42;
  for (const x of [0.27, -0.27]) {
    out.interior.add(uv(roundBox(0.5, 0.14, 0.42, 0.055, 4).rotateX(-0.12).translate(x, floor + 0.12, bz - 0.06)));
    out.seatCloth.add(uv(roundBox(0.3, 0.02, 0.33, 0.009, 2).rotateX(-0.12).translate(x, floor + 0.19, bz - 0.05)));
    out.interior.add(uv(roundBox(0.5, 0.44, 0.13, 0.055, 4).rotateX(-0.42).translate(x, floor + 0.35, bz - 0.34)));
    out.seatCloth.add(uv(roundBox(0.3, 0.34, 0.02, 0.009, 2).rotateX(-0.42).translate(x, floor + 0.365, bz - 0.278)));
  }
  for (const s of [1, -1]) out.interior.add(uv(roundBox(0.17, 0.5, 0.75, 0.05, 3).translate(s * 0.635, floor + 0.245, bz - 0.16)));
  // Parcel shelf up to the rear screen, with two speaker grilles.
  const b = d.cabin.base, z0 = bz - 0.3;
  const shelf = new Bucket();
  shelf.add(proGrid(25, 10, (u, v) => {
    const x = (u * 2 - 1) * (b.c[0] - 0.03), end = b.rear + 0.02 + (b.c[1] - b.rear) * (x / b.c[0]) ** 2, zz = z0 + (end - z0) * v;
    return [x, body.topAt(x, zz) + 0.004, zz, 0, 1, 0];
  }));
  out.seatCloth.add(uv(shelf.build()));
  for (const x of [0.42, -0.42]) out.interior.add(new THREE.CylinderGeometry(0.075, 0.08, 0.016, 28).translate(x, body.topAt(0.42, -1.4) + 0.01, -1.38));
  // Three-point belts: from the pillar down behind each seat.
  for (const s of [1, -1]) {
    const path = new THREE.CatmullRomCurve3([[0.64, 1.13, seatZ - 0.16], [0.655, 0.95, seatZ - 0.12], [0.63, 0.7, seatZ - 0.06], [0.61, floor + 0.04, seatZ - 0.03]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
    out.interior.add(proSweep(18, 4, (i, j) => { const p = path.getPointAt(i / 17); return [p.x + [0.0012, -0.0012, -0.0012, 0.0012][j], p.y, p.z + [0.023, 0.023, -0.023, -0.023][j]]; }));
  }
}
