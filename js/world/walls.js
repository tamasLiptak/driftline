// Barriers from track.walls: steel rails on posts, concrete blocks, tire stacks, rock faces (a pass).
import * as THREE from 'three';
import { scatter, extrudeProfile } from './instances.js';
import { concreteTexture, rockTexture } from './textures.js';
import { seeded } from './noise.js';
import { matteMaterial } from './matte.js';

const Y = new THREE.Vector3(0, 1, 0);

/** Double-sided W-beam cross-section, centred on x = 0, y from -0.155 to 0.155. */
function beamGeometry() {
  const half = [[0.018, -0.155], [0.07, -0.125], [0.07, -0.065], [0.022, -0.03], [0.022, 0.03], [0.07, 0.065], [0.07, 0.125], [0.018, 0.155]];
  return extrudeProfile([...half, ...half.map(([x, y]) => [-x, y]).reverse()]);
}

function tireStackGeometry(tires, height) {
  const r = 0.33, t = height / tires, pts = [];
  for (let i = 0; i < tires; i++) {
    const y = i * t;
    for (const [u, v] of [[0.8, 0], [1, 0.22], [1, 0.78], [0.8, 1]]) pts.push(new THREE.Vector2(r * u, y + t * v));
  }
  pts.push(new THREE.Vector2(0.12, height - 0.06));
  return new THREE.LatheGeometry(pts, 12);
}

/** Build all walls with instancing. */
export function createWalls(scene, track) {
  const group = new THREE.Group();
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const rails = [], posts = [], blocks = [], stacks = [], rocks = [];
  const proj = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const rnd = seeded(91);
  const dir = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), X = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const orient = (d) => {
    X.crossVectors(Y, d).normalize();
    const up = new THREE.Vector3().crossVectors(d, X);
    return q.setFromRotationMatrix(basis.makeBasis(X, up, d));
  };
  const tone = (v) => new THREE.Color(v, v, v);
  let tireH = 1;

  for (const w of track.walls) {
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    if (len < 0.05) continue;
    const at = (u) => {
      const x = w.x1 + (w.x2 - w.x1) * u, z = w.z1 + (w.z2 - w.z1) * u;
      return { x, y: track.heightAt(x, z), z };
    };
    const piece = (u1, u2, lift, sy, over, list, color) => {
      const a = at(u1), b = at(u2);
      dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const l = dir.length();
      dir.divideScalar(l);
      orient(dir);
      p.set(a.x, a.y + lift, a.z).addScaledVector(dir, -over);
      s.set(1, sy, l + 2 * over);
      list.push({ m: new THREE.Matrix4().compose(p, q, s), color });
    };
    if (w.rock) {
      // Rock face leaning back into the slope: the segment runs so that local +X points away from the road.
      const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2;
      const r = track.points[track.project(mx, mz, undefined, proj).index];
      const ox = mx - r.x, oz = mz - r.z, flip = (w.z2 - w.z1) * ox - (w.x2 - w.x1) * oz < 0;
      const n = Math.max(1, Math.round(len / 3));
      for (let i = 0; i < n; i++) {
        const u1 = (flip ? n - i : i) / n, u2 = (flip ? n - i - 1 : i + 1) / n;
        const a = at(u1), b = at(u2), hgt = 2.2 + rnd() * 1.6;
        dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
        const l = dir.length();
        dir.divideScalar(l);
        orient(dir);
        p.set(a.x, a.y - 0.4, a.z).addScaledVector(dir, -0.25);
        s.set(hgt * 0.75, hgt + 0.4, l + 0.5);
        rocks.push({ m: new THREE.Matrix4().compose(p, q, s), color: tone(0.75 + rnd() * 0.4) });
      }
    } else if (w.kind === 'rail') {
      const n = Math.max(1, Math.round(len / 4));
      for (let i = 0; i < n; i++) piece(i / n, (i + 1) / n, w.h - 0.17, 1, 0.03, rails, tone(0.86 + rnd() * 0.14));
      for (let i = 0; i < Math.max(1, Math.round(len / 2)); i++) {
        const c = at((i + 0.5) / Math.max(1, Math.round(len / 2)));
        q.setFromAxisAngle(Y, Math.atan2(w.x2 - w.x1, w.z2 - w.z1));
        posts.push({ m: new THREE.Matrix4().compose(p.set(c.x, c.y - 0.2, c.z), q, s.set(1, w.h + 0.16, 1)) });
      }
    } else if (w.kind === 'tires') {
      tireH = w.h;
      const n = Math.max(1, Math.round(len / 0.64));
      for (let i = 0; i < n; i++) {
        const c = at((i + 0.5) / n);
        q.setFromAxisAngle(Y, rnd() * 6.28);
        const band = Math.floor(i / 4) % 2;
        stacks.push({ m: new THREE.Matrix4().compose(p.set(c.x, c.y - 0.04, c.z), q, s.set(1, (w.h + 0.04), 1)), color: new THREE.Color(band ? '#8f1c18' : '#c9c6bd') });
      }
    } else {
      const n = Math.max(1, Math.round(len / 3));
      for (let i = 0; i < n; i++) piece(i / n, (i + 1) / n, -0.06, w.h + 0.06, -0.012, blocks, tone(0.8 + rnd() * 0.25));
    }
  }

  const sets = [];
  // A pass is long and narrow: bigger cells (fewer draw calls), nothing drawn deep in the fog.
  const pass = track.def?.kind === 'pass';
  const opts = pass ? { cell: 220, hideAt: 480 } : {};
  if (rails.length) {
    const steel = keep(new THREE.MeshStandardMaterial({ color: '#aab0b4', metalness: 0.85, roughness: 0.42 }));
    const post = keep(matteMaterial({ color: '#5c6165' }));
    const postGeo = keep(new THREE.BoxGeometry(0.06, 1, 0.1).translate(0, 0.5, 0));
    sets.push(scatter(group, [{ geometry: keep(beamGeometry()), material: steel }], rails, opts));
    sets.push(scatter(group, [{ geometry: postGeo, material: post, cast: !pass }], posts, opts));
  }
  if (blocks.length) {
    const tex = keep(concreteTexture());
    const mat = keep(matteMaterial({ map: tex }));
    // Jersey barrier of height 1, so the instance scale sets the real height.
    const prof = [[0.29, 0], [0.29, 0.09], [0.15, 0.36], [0.1, 0.97], [0.07, 1], [-0.07, 1], [-0.1, 0.97], [-0.15, 0.36], [-0.29, 0.09], [-0.29, 0]];
    const g = keep(extrudeProfile(prof));
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, g.attributes.uv.getX(i) * 1.5, g.attributes.uv.getY(i));
    sets.push(scatter(group, [{ geometry: g, material: mat }], blocks));
  }
  if (stacks.length) {
    const rubber = keep(matteMaterial({}));
    const far = keep(new THREE.CylinderGeometry(0.31, 0.31, 1, 7, 1).translate(0, 0.5, 0));
    sets.push(scatter(group, [{ geometry: keep(tireStackGeometry(Math.max(3, Math.round(tireH / 0.24)), 1)), far, material: rubber }], stacks, { cell: 70 }));
  }
  if (rocks.length) {
    const tex = keep(rockTexture());
    const mat = keep(matteMaterial({ map: tex }));
    // Height 1, leaning back; x = 0 is the wall line, +x the slope behind it.
    const prof = [[-0.12, 0], [-0.08, 0.18], [0.02, 0.42], [0.08, 0.58], [0.2, 0.8], [0.34, 0.93], [0.55, 1], [1.1, 1], [1.1, 0]];
    const g = keep(extrudeProfile(prof));
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, g.attributes.uv.getX(i) * 0.8, g.attributes.uv.getY(i) * 0.6);
    sets.push(scatter(group, [{ geometry: g, material: mat }], rocks, opts));
  }
  scene.add(group);
  return { update(focus) { for (const x of sets) x.update(focus); }, dispose() { scene.remove(group); for (const x of sets) x.dispose(); for (const t of trash) t.dispose(); } };
}


