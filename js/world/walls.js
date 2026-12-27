// Barriers from track.walls: steel rails on posts, concrete blocks, tire stacks, rock faces (a pass).
import * as THREE from 'three';
import { scatter, extrudeProfile, bakeCells } from './instances.js';
import { concreteTexture, noiseTexture } from './textures.js';
import { depthIn } from './expressway/tubeLight.js';
import { seeded, noise2, fbm2, smooth, clamp01 } from './noise.js';
import { rockMaterial, ribbon } from './ground.js';
import { matteMaterial } from './matte.js';
import { edgeAt } from './expressway/passEdge.js';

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

/** Rock face, height 1: x = 0 is the wall line, +x the slope behind it. */
const FACE = [[-0.12, 0], [-0.1, 0.09], [-0.08, 0.18], [-0.03, 0.3], [0.02, 0.42], [0.08, 0.58], [0.14, 0.69], [0.2, 0.8], [0.27, 0.87], [0.34, 0.93], [0.55, 1], [0.8, 0.98]];

/** The rock faces of a pass: segments that touch are one face, 2.2 to 3.8 m high, with ledges and hollows cut into it. */
function rockFaces(track, segments) {
  const lines = [], pieces = [], at = {};
  for (const w of segments) {
    const line = lines.at(-1), end = line?.at(-1);
    if (end && Math.hypot(end.x - w.x1, end.z - w.z1) < 1e-3) line.push({ x: w.x2, z: w.z2 });
    else lines.push([{ x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 }]);
  }
  for (const line of lines) {
    // Which side is the slope? The face must rise on the left of its direction to look at the road.
    const a = line[line.length >> 1], b = line[(line.length >> 1) - 1], r = track.points[track.project(a.x, a.z, undefined, at).index];
    if ((a.z - b.z) * (a.x - r.x) - (a.x - b.x) * (a.z - r.z) < 0) line.reverse();
    const pts = [];
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i], n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.z - p.z) / 0.9));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push({ x: p.x + (q.x - p.x) * k / n, z: p.z + (q.z - p.z) * k / n });
    }
    let s = 0;
    const rows = pts.map((p, i) => {
      const f = pts[Math.max(0, i - 2)], g = pts[Math.min(pts.length - 1, i + 2)], l = Math.hypot(g.x - f.x, g.z - f.z), tx = (g.x - f.x) / l, tz = (g.z - f.z) / l;
      if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const tall = 2.2 + 1.6 * clamp01((fbm2(s * 0.13, line[0].x, 3, 0, 77) - 0.5) * 2 + 0.5);
      return { ...p, tx, tz, s, tall, y: track.heightAt(p.x, p.z) };
    });
    pieces.push(...ribbon(rows.length, FACE.length + 1, (i, j, o) => {
      const p = rows[i];
      let out, y, slide = 0;
      if (j === FACE.length) { // the back goes down to the slope behind
        out = 3.1;
        y = Math.min(p.tall, track.heightAt(p.x + p.tz * out, p.z - p.tx * out) - p.y) - 0.3;
      } else {
        const [fx, fy] = FACE[j], high = fy * (p.tall + 0.4) - 0.4, cut = smooth(0, 0.9, high);
        // Hollows between blocks, and ledges: both only take rock away, the front stays where it was.
        const block = fbm2(p.s * 0.45 + high * 0.25, high * 0.55 + line[0].z, 2, 0, 19), ledge = (high * 1.15 + 1.6 * noise2(p.s * 0.12, 3.3, 0, 29)) % 1;
        out = fx * p.tall * 0.75 + cut * (0.75 * smooth(0.35, 0.75, block) + 0.22 * ledge * ledge);
        y = high + cut * (noise2(p.s * 0.7, j * 1.9, 0, 37) - 0.5) * 0.3;
        slide = cut * (noise2(p.s * 0.8, j * 2.3, 0, 43) - 0.5) * 0.7;
      }
      if (i === 0 || i === rows.length - 1) out += 1.2; // the ends turn into the slope
      o.x = p.x + p.tz * out + p.tx * slide; o.y = p.y + y; o.z = p.z - p.tx * out + p.tz * slide;
    }));
  }
  return pieces;
}

/** Four ropes of wire, one metre long, for a rail one looks through: heights as a share of the wall's. */
function ropeGeometry() {
  const pos = [], nrm = [], idx = [], R = 0.013;
  for (const y of [-0.42, -0.26, -0.1, 0.06]) for (let k = 0; k < 6; k++) { const c = k / 6 * Math.PI * 2, d = c + Math.PI / 3, b = pos.length / 3; for (const [t, z] of [[c, 0], [d, 0], [d, 1], [c, 1]]) { pos.push(Math.cos(t) * R, y + Math.sin(t) * R, z); nrm.push(Math.cos(t), Math.sin(t), 0); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); return g;
}
/** Whether a wall stands where one is to look far (`view` of a route, js/track/trackDefs.js). */
function atView(track, x, z) {
  const p = track.project(x, z), o = track.routeOf?.(p.dist), v = o?.def.view, u = p.dist - (o?.base ?? 0);
  return !!v && u > v[0] && u < v[1] && p.lateral * (o.def.viewSide ?? -1) > 0;
}

/** Build all walls with instancing. concrete(map): another material for the concrete blocks (port/materials.js). */
export function createWalls(scene, track, concrete = null) {
  const group = new THREE.Group();
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const rails = [], posts = [], ropes = [], poles = [], blocks = [], stacks = [], rocks = [];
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
    if (len < 0.05 || w.solid) continue; // solid: whatever stands there is drawn by its owner (track/stations.js)
    // In a tunnel the barrier is part of its walls (expressway/tunnel.js).
    if (track.def?.tunnels && depthIn(track.def.tunnels, track.project((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2).dist) > len) continue;
    // Beside an old mountain road stands something else (expressway/passEdgeBuild.js).
    if (w.kind === 'rail' && track.routes?.some((o) => o.def.wild)) { const p = track.project((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2), o = track.routeOf(p.dist); if (o?.def.wild && Math.abs(Math.abs(p.lateral) - o.half - (o.def.runoff ?? track.def.runoff)) < 0.7 && edgeAt(o, p.dist - o.base, p.lateral)) continue; }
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
      rocks.push(w);
    } else if (w.kind === 'rail') {
      const free = atView(track, (w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2), n = Math.max(1, Math.round(len / 4));
      for (let i = 0; i < n; i++) piece(i / n, (i + 1) / n, w.h - 0.17, 1, 0.03, free ? ropes : rails, tone(0.86 + rnd() * 0.14));
      for (let i = 0; i < Math.max(1, Math.round(len / 2)); i++) {
        const c = at((i + 0.5) / Math.max(1, Math.round(len / 2)));
        q.setFromAxisAngle(Y, Math.atan2(w.x2 - w.x1, w.z2 - w.z1));
        (free ? poles : posts).push({ m: new THREE.Matrix4().compose(p.set(c.x, c.y - 0.2, c.z), q, s.set(1, w.h + 0.16, 1)) });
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
  const lanes = !!track.def?.lanes, opts = pass ? { cell: 220, hideAt: 480 } : lanes ? { cell: 300, hideAt: 1000 } : {}, long = lanes ? { cell: 300, hideAt: 900 } : {};
  if (rails.length) {
    const steel = keep(new THREE.MeshStandardMaterial({ color: '#aab0b4', metalness: 0.85, roughness: 0.42 }));
    const post = keep(matteMaterial({ color: '#5c6165' }));
    const postGeo = keep(new THREE.BoxGeometry(0.06, 1, 0.1).translate(0, 0.5, 0));
    sets.push(scatter(group, [{ geometry: keep(beamGeometry()), material: steel }], rails, opts));
    sets.push(scatter(group, [{ geometry: postGeo, material: post, cast: !pass }], posts, lanes ? { cell: 300, hideAt: 480 } : opts)); // farther away a post is thinner than a pixel
  }
  if (ropes.length) {
    const wire = keep(new THREE.MeshStandardMaterial({ color: '#c9ced0', metalness: 0.7, roughness: 0.45 })), white = keep(matteMaterial({ color: '#c4c6c2' }));
    sets.push(scatter(group, [{ geometry: keep(ropeGeometry()), material: wire }], ropes, { cell: 200, hideAt: 500 }));
    sets.push(scatter(group, [{ geometry: keep(new THREE.CylinderGeometry(0.057, 0.057, 1, 10).translate(0, 0.5, 0)), material: white }], poles, { cell: 200, hideAt: 700 }));
  }
  if (blocks.length) {
    const tex = keep(concreteTexture());
    const mat = keep(concrete?.(tex) ?? matteMaterial({ map: tex }));
    // Jersey barrier of height 1, so the instance scale sets the real height.
    const prof = [[0.29, 0], [0.29, 0.09], [0.15, 0.36], [0.1, 0.97], [0.07, 1], [-0.07, 1], [-0.1, 0.97], [-0.15, 0.36], [-0.29, 0.09], [-0.29, 0]];
    const g = keep(extrudeProfile(prof));
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, g.attributes.uv.getX(i) * 1.5, g.attributes.uv.getY(i));
    sets.push(scatter(group, [{ geometry: g, material: mat }], blocks, long));
  }
  if (stacks.length) {
    const rubber = keep(matteMaterial({}));
    const far = keep(new THREE.CylinderGeometry(0.31, 0.31, 1, 7, 1).translate(0, 0.5, 0));
    sets.push(scatter(group, [{ geometry: keep(tireStackGeometry(Math.max(3, Math.round(tireH / 0.24)), 1)), far, material: rubber }], stacks, { cell: 70 }));
  }
  if (rocks.length) {
    const pieces = rockFaces(track, rocks);
    const set = bakeCells(group, keep(rockMaterial(keep(noiseTexture()))), pieces, { cell: 220, hideAt: 480 });
    for (const p of pieces) p.geometry.dispose();
    for (const m of set.meshes) m.castShadow = m.receiveShadow = true;
    sets.push(set);
  }
  scene.add(group);
  return { update(focus) { for (const x of sets) x.update(focus); }, dispose() { scene.remove(group); for (const x of sets) x.dispose(); for (const t of trash) t.dispose(); } };
}


