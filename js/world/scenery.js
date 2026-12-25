// Trees, light poles, banners and a start gantry. Everything stands outside the walls.
import * as THREE from 'three';
import { scatter, merge } from './instances.js';
import { leafTexture, BARK } from './textures.js';
import { matteMaterial } from './matte.js';
import { seeded } from './noise.js';

/** Trunk plus many leaf cards with normals pointing away from the crown centre, so crowns shade softly. */
/** Square card without its bottom left corner, where the leaf texture holds the bark patch. */
function leafCard(size) {
  const uv = [0.3, 0, 1, 0, 1, 1, 0, 1, 0, 0.3], pos = [], nrm = [];
  for (let i = 0; i < 10; i += 2) { pos.push((uv[i] - 0.5) * size, (uv[i + 1] - 0.5) * size, 0); nrm.push(0, 0, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  return g;
}

// `thin` keeps every third card and enlarges it, for distant trees.
export function treeParts(conifer, thin = false) {
  const rnd = seeded(conifer ? 3 : 7);
  let nth = 0;
  const H = conifer ? 9 : 7.2;
  const trunk = [new THREE.CylinderGeometry(0.05, conifer ? 0.17 : 0.2, H * 0.8, thin ? 4 : 9, 1, true).translate(0, H * 0.4, 0)];
  const cards = [], q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
  const c = new THREE.Vector3(0, conifer ? H * 0.5 : H * 0.66, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const blob = (x, y, z, size, tilt) => {
    e.set((rnd() - 0.5) * tilt, rnd() * Math.PI * 2, (rnd() - 0.5) * tilt);
    if (thin) { if (nth++ % 3) return; size *= 1.5; }
    cards.push(leafCard(size).applyMatrix4(m.compose(v.set(x, y, z), q.setFromEuler(e), one)));
  };
  if (conifer) {
    for (let i = 0; i < 46; i++) {
      const t = i / 46, r = 1.75 * (1 - t) + 0.12, a = i * 2.4;
      const y = H * (0.16 + 0.82 * t);
      blob(Math.cos(a) * r * 0.55, y, Math.sin(a) * r * 0.55, 1.0 + r * 1.05, 1.7);
    }
  } else {
    // A few overlapping clumps give a less spherical crown.
    const clumps = [[0, 0.72, 0, 1.7], [1.1, 0.6, 0.4, 1.25], [-0.9, 0.62, 0.8, 1.3], [0.1, 0.56, -1.1, 1.25], [0.2, 0.9, 0.2, 1.05]];
    for (const [cx, cy, cz, r] of clumps) {
      for (let i = 0; i < 15; i++) {
        const u = rnd() * 2 - 1, a = rnd() * 6.283, k = Math.sqrt(1 - u * u), d = r * (0.55 + 0.45 * rnd());
        blob(cx + Math.cos(a) * k * d, cy * H + u * d * 0.8, cz + Math.sin(a) * k * d, 1.5 + rnd() * 0.5, 3);
      }
    }
  }
  const leaves = merge(cards), pos = leaves.attributes.position, nrm = leaves.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (conifer) v.set(v.x, 0.6, v.z); else v.sub(c).setY(v.y + 0.5);
    v.normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
  }
  const stem = merge(trunk), uv = stem.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, BARK / 256, BARK / 256);
  return merge([stem, leaves]);
}

export function leafMaterial(tex) {
  // Cards are lit by the crown normal on both sides.
  return matteMaterial({ map: tex, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }, (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  }, 'leaves');
}

function bannerTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = fg;
  g.font = 'italic 900 92px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 70);
  g.fillRect(0, 0, 1024, 7); g.fillRect(0, 121, 1024, 7);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Distance from (x, z) along (dx, dz) to the first wall, or Infinity. */
function wallDistance(walls, x, z, dx, dz) {
  let best = Infinity;
  for (const w of walls) {
    const ex = w.x2 - w.x1, ez = w.z2 - w.z1, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = w.x1 - x, az = w.z1 - z;
    const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
    if (t > 0 && t < best && u >= -0.01 && u <= 1.01) best = t;
  }
  return best;
}

/** Crowd on the seat rows: coloured dots on dark seats. */
function crowdTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  const rnd = seeded(77);
  g.fillStyle = '#2c3440'; g.fillRect(0, 0, 512, 64);
  const shirts = ['#d8d4c8', '#c23a2a', '#2b4f8c', '#e0b23a', '#3c3c3c', '#f2f0ea', '#5f8a3a', '#e46a1f'];
  for (let i = 0; i < 1500; i++) {
    if (rnd() < 0.12) continue; // empty seats
    const x = rnd() * 512, y = 8 + rnd() * 48;
    g.fillStyle = shirts[Math.floor(rnd() * shirts.length)];
    g.fillRect(x, y, 3, 5);
    g.fillStyle = `hsl(28,${30 + rnd() * 30}%,${25 + rnd() * 45}%)`;
    g.fillRect(x + 0.5, y - 2.5, 2, 2.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * Grandstand of length `len` in local space: x along the road, +z away from it, y up.
 * Returns the seat rows (crowd texture) and the structure (concrete and roof).
 */
function grandstandParts(len) {
  const rows = [], frame = [];
  const ROWS = 12, STEP = 0.85, RISE = 0.5, BASE = 2.2;
  for (let i = 0; i < ROWS; i++) {
    const g = new THREE.BoxGeometry(len, 0.5, STEP).translate(0, BASE + i * RISE + 0.25, 1 + i * STEP + STEP / 2);
    // Crowd texture repeats along the row, one row of people per step.
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / 12, uv.getY(k));
    rows.push(g);
  }
  const depth = 1 + ROWS * STEP, top = BASE + ROWS * RISE;
  frame.push(new THREE.BoxGeometry(len, BASE, depth).translate(0, BASE / 2, depth / 2 + 0.5));        // base block
  frame.push(new THREE.BoxGeometry(len, top + 3.2, 0.4).translate(0, (top + 3.2) / 2, depth + 0.6)); // back wall
  frame.push(new THREE.BoxGeometry(len + 1, 0.25, depth + 2.5).translate(0, top + 3.3, depth / 2 + 0.2).rotateX(0)); // roof
  for (let x = -len / 2; x <= len / 2 + 0.1; x += len / Math.max(1, Math.round(len / 12))) {
    frame.push(new THREE.BoxGeometry(0.3, top + 3.2, 0.3).translate(x, (top + 3.2) / 2, depth + 0.3));
    frame.push(new THREE.BoxGeometry(0.4, top + 3.3, 0.4).translate(x, (top + 3.3) / 2, -0.2));
  }
  frame.push(new THREE.BoxGeometry(len, 1.1, 0.12).translate(0, BASE + 0.55, 0.9)); // front railing wall
  return { rows: merge(rows), frame: merge(frame) };
}

/** Scatter scenery for any contract track. `terrain.heightAt` also works outside the bounds. */
export function createScenery(scene, track, terrain, quality, mood = {}) {
  const group = new THREE.Group();
  const trash = [], sets = [];
  const keep = (x) => { trash.push(x); return x; };
  const rnd = seeded(2024);
  const pts = track.points, b = track.bounds, pad = track.pad;
  const pass = track.def?.kind === 'pass', port = !!track.def?.place;
  const runout = pass ? track.entrance : null;
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const updaters = [];

  // Coarse occupancy of paved ground: keep scenery off the road, the pad and the run-off.
  const clear = (x, z, r) => {
    if (pad && x > pad.minX - r && x < pad.maxX + r && z > pad.minZ - r && z < pad.maxZ + r) return false;
    if (runout && x > runout.minX - r && x < runout.maxX + r && z > runout.minZ - r && z < runout.maxZ + r) return false;
    for (let i = 0; i < pts.length; i += 3) {
      const d = pts[i].width / 2 + r, dx = x - pts[i].x, dz = z - pts[i].z;
      if (dx * dx + dz * dz < d * d) return false;
    }
    return true;
  };
  /** Outside = the straight line to the nearest road point meets a wall. */
  const outside = (x, z) => {
    let best = Infinity, bp = pts[0];
    for (let i = 0; i < pts.length; i += 2) {
      const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz;
      if (d < best) { best = d; bp = pts[i]; }
    }
    const d = Math.sqrt(best);
    return wallDistance(track.walls, x, z, (bp.x - x) / d, (bp.z - z) / d) < d;
  };

  // ---- trees (circuits; a pass plants its own forest, forest.js)
  const leafy = [], conifers = [];
  const want = pass || port ? 0 : quality === 'low' ? 260 : (quality === 'high' || quality === 'ultra') ? 1100 : 750;
  const spanX = b.maxX - b.minX + 260, spanZ = b.maxZ - b.minZ + 260;
  for (let tries = 0; tries < want * 14 && leafy.length + conifers.length < want; tries++) {
    const x = b.minX - 130 + rnd() * spanX, z = b.minZ - 130 + rnd() * spanZ;
    const inside = x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;
    if (!clear(x, z, 8)) continue;
    if (inside && !outside(x, z)) continue;
    const clump = Math.sin(x * 0.045) * Math.cos(z * 0.051) + rnd() * 0.9;
    if (clump < 0.15) continue;
    const con = Math.sin(x * 0.021 + 2) + Math.sin(z * 0.027) + (rnd() - 0.5) > 0.35;
    const k = 0.72 + rnd() * 0.75;
    q.setFromAxisAngle(Y, rnd() * 6.283);
    const tint = 0.78 + rnd() * 0.4;
    (con ? conifers : leafy).push({
      m: new THREE.Matrix4().compose(p.set(x, terrain.heightAt(x, z) - 0.15, z), q, s.set(k * (0.9 + rnd() * 0.2), k, k)),
      color: new THREE.Color(tint * (0.95 + rnd() * 0.25), tint, tint * 0.9),
    });
  }
  for (const [list, con] of [[leafy, false], [conifers, true]]) {
    if (!list.length) continue;
    const near = keep(treeParts(con)), far = keep(treeParts(con, true));
    const mat = keep(leafMaterial(keep(leafTexture(con))));
    sets.push(scatter(group, [
      { geometry: near, far, farAt: 35, material: mat, order: 2, cast: quality !== 'low' },
    ], list, { cell: 120 }));
  }

  // ---- light poles just behind the wall, alternating sides (circuits)
  const poles = [];
  let last = -100, side = 1;
  for (let i = 0; i < pts.length && !pass && !port; i += 4) {
    if (pts[i].dist - last < 46) continue;
    for (const k of [side, -side]) {
      const a = pts[i];
      const hit = wallDistance(track.walls, a.x, a.z, a.nx * k, a.nz * k);
      if (hit > 40) continue;
      const x = a.x + a.nx * k * (hit + 1.3), z = a.z + a.nz * k * (hit + 1.3);
      if (!clear(x, z, 2.5)) continue;
      q.setFromAxisAngle(Y, Math.atan2(-a.nx * k, -a.nz * k));
      poles.push({ m: new THREE.Matrix4().compose(p.set(x, terrain.heightAt(x, z) - 0.1, z), q, s.set(1, 1, 1)) });
      last = a.dist;
      side = -side;
      break;
    }
  }
  if (poles.length) {
    const metal = keep(matteMaterial({ color: '#63686c' }));
    const lamp = keep(matteMaterial({ color: '#e9e6da' }));
    const body = keep(merge([
      new THREE.CylinderGeometry(0.06, 0.11, 8, 12).translate(0, 4, 0),
      new THREE.CylinderGeometry(0.045, 0.05, 2.2, 10).rotateX(Math.PI / 2 - 0.12).translate(0, 8.1, 1.05),
      new THREE.CylinderGeometry(0.16, 0.2, 0.35, 12).translate(0, 0.17, 0),
      new THREE.BoxGeometry(0.26, 0.09, 0.62).translate(0, 8.24, 2.3),
    ]));
    const glass = keep(new THREE.BoxGeometry(0.2, 0.03, 0.5).translate(0, 8.19, 2.3));
    sets.push(scatter(group, [{ geometry: body, material: metal }, { geometry: glass, material: lamp, cast: false }], poles, { cell: 200 }));
  }

  // ---- gantries: posts outside the walls, deck high above the road
  let steel = null;
  const gantry = (dist, text, fg) => {
    const a = track.pointAt(dist);
    const l = wallDistance(track.walls, a.x, a.z, a.nx, a.nz), r = wallDistance(track.walls, a.x, a.z, -a.nx, -a.nz);
    if (!(l < 26 && r < 26)) return;
    steel ??= keep(new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.5, roughness: 0.5 }));
    const left = l + 0.9, right = r + 0.9, span = left + right, mid = (left - right) / 2, h = 5.6;
    const g = new THREE.Group();
    const parts = [];
    const bar = (w, hh, d, x, y, z) => parts.push(new THREE.BoxGeometry(w, hh, d).translate(x, y, z));
    for (const x of [left, -right]) {
      for (const z of [-0.35, 0.35]) bar(0.12, h + 1.6, 0.12, x, (h + 0.4) / 2, z);
      for (let y = 0.4; y < h; y += 0.9) { bar(0.06, 0.06, 0.7, x, y, 0); }
    }
    for (const y of [h, h + 1.1]) for (const z of [-0.35, 0.35]) bar(span, 0.1, 0.1, mid, y, z);
    for (let x = -right; x < left; x += 1.4) bar(0.05, 1.1, 0.05, x, h + 0.55, 0.35);
    const frame = new THREE.Mesh(keep(merge(parts)), steel);
    frame.castShadow = true;
    const tex = keep(bannerTexture(text, '#15181c', fg));
    const sign = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
    const board = keep(new THREE.PlaneGeometry(8, 1));
    const front = new THREE.Mesh(board, sign), back = new THREE.Mesh(board, sign);
    front.position.set(0, h + 0.55, -0.42); front.rotation.y = Math.PI;
    back.position.set(0, h + 0.55, 0.42);
    front.castShadow = true;
    g.add(frame, front, back);
    g.position.set(a.x, track.heightAt(a.x, a.z), a.z);
    g.rotation.y = Math.atan2(a.tx, a.tz);
    group.add(g);
  };
  if (pass) {
    gantry(track.startDist, 'KUROGANE', '#ffb347');
    gantry(track.length, 'FINISH', '#ffb347');
  } else gantry(0, track.def?.place === 'harbour' ? 'HAGANE' : port ? 'AKAGANE' : 'DRIFTLINE', '#ff5a1f');

  // ---- grandstands along the main straight and at the slow corners (circuits without a practice pad)
  if (!pass && !pad && !port) {
    const stands = [];
    // Longest straight: the main straight with the start line.
    let run = 0, bestRun = 0, bestEnd = 0;
    for (let i = 0; i < 2 * pts.length; i++) {
      run = Math.abs(pts[i % pts.length].curvature) < 1 / 1000 ? run + 1 : 0;
      if (run > bestRun) { bestRun = run; bestEnd = i; }
    }
    const mid = (bestEnd - bestRun / 2) * (track.length / pts.length);
    stands.push([mid - 70, 120, 1], [mid + 75, 60, 1], [mid - 20, 90, -1]);
    for (const c of track.corners) if (c.radius < 36) stands.push([(c.from + c.to) / 2, 50, -c.side]);
    const crowd = keep(crowdTexture());
    const seatMat = keep(matteMaterial({ map: crowd }));
    const frameMat = keep(matteMaterial({ color: '#b9b6ae' }));
    const roofMat = keep(new THREE.MeshStandardMaterial({ color: '#d8dade', metalness: 0.3, roughness: 0.5 }));
    void roofMat;
    for (const [dist, len, k] of stands) {
      const a = track.pointAt(dist);
      const hit = wallDistance(track.walls, a.x, a.z, a.nx * k, a.nz * k);
      if (hit > 45) continue;
      const off = hit + 2.5;
      const x = a.x + a.nx * k * off, z = a.z + a.nz * k * off;
      // The whole stand must stand on free ground.
      let ok = true;
      for (let u = -len / 2; u <= len / 2 && ok; u += 6) {
        for (const depth of [0, 12]) {
          const px = x + a.tx * u + a.nx * k * depth, pz = z + a.tz * u + a.nz * k * depth;
          ok = clear(px, pz, 2) && outside(px, pz);
        }
      }
      if (!ok) continue;
      const { rows, frame } = grandstandParts(len);
      keep(rows); keep(frame);
      const sg = new THREE.Group();
      const m1 = new THREE.Mesh(rows, seatMat), m2 = new THREE.Mesh(frame, frameMat);
      m1.castShadow = m2.castShadow = true;
      m1.receiveShadow = m2.receiveShadow = true;
      sg.add(m1, m2);
      sg.position.set(x, terrain.heightAt(x, z) - 0.3, z);
      // Local +z points away from the road, +x along it.
      sg.rotation.y = Math.atan2(a.nx * k, a.nz * k);
      group.add(sg);
    }
  }

  // ---- night on a circuit: lit edge markers along both road edges every 25 m (emissive only, no lights)
  if (!pass && mood.edgeMarkers) {
    const marks = [];
    for (let d = 0; d < track.length; d += 25) {
      const a = track.pointAt(d);
      for (const k of [1, -1]) {
        // On an open yard they stand on the wall, not in the way.
        const out = port ? wallDistance(track.walls, a.x, a.z, a.nx * k, a.nz * k) : a.width / 2 + 1.1;
        if (out > 40) continue;
        const x = a.x + a.nx * k * out, z = a.z + a.nz * k * out;
        if (pad && x > pad.minX - 1 && x < pad.maxX + 1 && z > pad.minZ - 1 && z < pad.maxZ + 1) continue;
        q.setFromAxisAngle(Y, Math.atan2(a.tx, a.tz));
        marks.push({ m: new THREE.Matrix4().compose(p.set(x, track.heightAt(x, z) + (port ? 0.9 : 0), z), q, s.set(1, port ? 0.4 : 1, 1)) });
      }
    }
    const post = keep(new THREE.BoxGeometry(0.1, 0.7, 0.1).translate(0, 0.35, 0));
    const cap = keep(new THREE.BoxGeometry(0.12, 0.12, 0.12).translate(0, 0.76, 0));
    const postMat = keep(matteMaterial({ color: '#d9d9d4' }));
    const capMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.7), fog: true }));
    sets.push(scatter(group, [{ geometry: post, material: postMat, cast: false }, { geometry: cap, material: capMat, cast: false }], marks, { cell: 200, cast: false }));
  }

  // ---- lamps along a pass: on the valley side behind the rail, emissive heads, a few real lights near the car
  const lamps = [], streetLights = [];
  if (pass) {
    const near = [];
    for (let d = track.startDist + 10; d < track.length - 5; d += 50) {
      const a = track.pointAt(d);
      let pick = null;
      for (const k of [1, -1]) {
        const hit = wallDistance(track.walls, a.x, a.z, a.nx * k, a.nz * k);
        if (hit > 20) continue;
        track.wallsNear(a.x + a.nx * k * hit, a.z + a.nz * k * hit, 0.2, near);
        const rail = near.length && near.every((w) => w.kind === 'rail');
        if (rail || !pick) pick = { k, hit, rail };
        if (rail) break;
      }
      if (!pick) continue;
      const out = pick.hit + (pick.rail ? 0.9 : 2.2);
      const x = a.x + a.nx * pick.k * out, z = a.z + a.nz * pick.k * out;
      const y = pick.rail ? track.heightAt(x, z) : track.heightAt(a.x + a.nx * pick.k * pick.hit, a.z + a.nz * pick.k * pick.hit);
      const yaw = Math.atan2(-a.nx * pick.k, -a.nz * pick.k);
      q.setFromAxisAngle(Y, yaw);
      lamps.push({
        m: new THREE.Matrix4().compose(p.set(x, y - 0.1, z), q, s.set(1, 1, 1)),
        head: new THREE.Vector3(x - a.nx * pick.k * 2.05, y + 6.7, z - a.nz * pick.k * 2.05),
      });
    }
    const metal = keep(matteMaterial({ color: '#4c5155' }));
    const glow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3.1, 1.6), fog: true }));
    const body = keep(merge([
      new THREE.CylinderGeometry(0.06, 0.1, 7, 10).translate(0, 3.5, 0),
      new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8).rotateX(Math.PI / 2 - 0.08).translate(0, 7.0, 1.0),
      new THREE.BoxGeometry(0.3, 0.14, 0.55).translate(0, 7.08, 2.05),
    ]));
    const lens = keep(new THREE.BoxGeometry(0.24, 0.04, 0.46).translate(0, 6.99, 2.05));
    sets.push(scatter(group, [{ geometry: body, material: metal }, { geometry: lens, material: glow, cast: false }], lamps, { cell: 200 }));

    // Real lights: the lamps nearest to the focus. Always the same count, so shaders never recompile.
    const count = mood.lamps ?? 0;
    const lights = [];
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight('#ffc27a', 0, 34, 1.6);
      group.add(light);
      lights.push(light);
      streetLights.push(light);
    }
    const order = new Float64Array(lamps.length);
    const used = new Uint8Array(lamps.length);
    if (lights.length && lamps.length) {
      updaters.push((focus) => {
        for (let i = 0; i < lamps.length; i++) {
          const h = lamps[i].head;
          order[i] = (h.x - focus.x) ** 2 + (h.z - focus.z) ** 2;
          used[i] = 0;
        }
        // Pick the nearest lamps without sorting or allocating.
        for (const light of lights) {
          let best = -1;
          for (let i = 0; i < lamps.length; i++) if (!used[i] && (best < 0 || order[i] < order[best])) best = i;
          if (best < 0 || order[best] > 140 * 140) { light.intensity = 0; continue; }
          used[best] = 1;
          light.position.copy(lamps[best].head);
          // Fade with distance, so a light handed over to the next lamp does not pop.
          light.intensity = 70 * Math.max(0, Math.min(1, (140 - Math.sqrt(order[best])) / 40));
        }
      });
    }
  }

  scene.add(group);
  return {
    lamps: lamps.length,
    /** Places of all street lamps of a pass that are lit. */
    lampHeads: mood.lamps ? lamps.map((l) => l.head) : [],
    /** The real street lamp lights (pass at dusk and night), moved to the lamps nearest the car. */
    streetLights,
    update(focus) { for (const x of sets) x.update(focus); for (const u of updaters) u(focus); },
    dispose() {
      scene.remove(group);
      for (const x of sets) x.dispose();
      for (const t of trash) t.dispose();
      group.traverse((o) => { if (o.isLight) o.dispose(); });
    },
  };
}
