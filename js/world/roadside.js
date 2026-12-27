// Roadside of a pass, drawn from planRoadside (roadsidePlan.js): rock outcrops and retaining walls on the
// mountain side, a concrete gutter, ferns and bushes, guide posts with reflectors, chevrons in the hairpins,
// warning signs, distance posts, power poles with sagging wires and a near tree row. All instanced per kind
// and variant, split into cells that are hidden beyond a per-kind distance.
import * as THREE from 'three';
import { merge, bakeCells } from './instances.js';
import { matteMaterial } from './matte.js';
import { seeded } from './noise.js';
import { noiseTexture } from './textures.js';
import { rockMaterial, wallMaterial, concreteAtlas, gutterTexture, rockShape, ROCK_SHAPES, WALL, chains, along, ribbon, sharp } from './ground.js';
import { foliageCell } from './photos.js';
import { foliageMaterial } from './foliage.js';
import { plantTrees } from './forest.js';
import { createTreeField } from './treeField.js';
import { tierSettings } from './quality.js';
import { planRoadside } from './roadsidePlan.js';


function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = false, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  return t;
}

/** Sign atlas, 4 x 2 cells of 128 px: chevron, 4 warning signs, 3 distance plates (+ spare). */
function signTexture() {
  const [c, g] = canvas(512, 256);
  const cell = (i) => [(i % 4) * 128, Math.floor(i / 4) * 128];
  // 0: chevron, yellow arrows on black
  {
    const [x, y] = cell(0);
    g.fillStyle = '#111'; g.fillRect(x, y, 128, 128);
    g.fillStyle = '#f2c21b';
    for (const off of [18, 62]) {
      g.beginPath(); g.moveTo(x + off, y + 14); g.lineTo(x + off + 34, y + 64); g.lineTo(x + off, y + 114);
      g.lineTo(x + off + 18, y + 114); g.lineTo(x + off + 52, y + 64); g.lineTo(x + off + 18, y + 14); g.closePath(); g.fill();
    }
  }
  // 1-4: yellow diamond warnings: hairpin left/right, curve left/right
  for (let k = 0; k < 4; k++) {
    const [x, y] = cell(1 + k);
    g.clearRect(x, y, 128, 128);
    g.fillStyle = '#16130c';
    g.beginPath(); g.moveTo(x + 64, y + 2); g.lineTo(x + 126, y + 64); g.lineTo(x + 64, y + 126); g.lineTo(x + 2, y + 64); g.closePath(); g.fill();
    g.fillStyle = '#f0b81c';
    g.beginPath(); g.moveTo(x + 64, y + 9); g.lineTo(x + 119, y + 64); g.lineTo(x + 64, y + 119); g.lineTo(x + 9, y + 64); g.closePath(); g.fill();
    const flip = k % 2 ? -1 : 1, hairpin = k < 2;
    g.save(); g.translate(x + 64, y + 66); g.scale(flip, 1);
    g.strokeStyle = '#16130c'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath();
    if (hairpin) { g.moveTo(10, 32); g.lineTo(10, -6); g.arc(-4, -6, 14, 0, Math.PI, true); g.lineTo(-18, 14); }
    else { g.moveTo(8, 32); g.quadraticCurveTo(10, -8, -16, -16); }
    g.stroke();
    g.fillStyle = '#16130c'; g.beginPath();
    if (hairpin) { g.moveTo(-30, 8); g.lineTo(-6, 8); g.lineTo(-18, 30); } else { g.moveTo(-10, -30); g.lineTo(-30, -14); g.lineTo(-6, -4); }
    g.closePath(); g.fill();
    g.restore();
  }
  // 5-6: distance plates, white numbers on green
  for (let k = 0; k < 2; k++) {
    const [x, y] = cell(5 + k);
    g.fillStyle = '#f4f2ea'; g.fillRect(x, y, 128, 128);
    g.fillStyle = '#1f6b45'; g.fillRect(x + 8, y + 8, 112, 64);
    g.fillStyle = '#f4f2ea'; g.font = 'bold 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(['3.1', '7.4'][k], x + 64, y + 42);
    g.fillStyle = '#333'; g.font = 'bold 26px Arial, sans-serif'; g.fillText('km', x + 64, y + 100);
  }
  // 7: solid patches for posts and reflectors (see PATCH)
  {
    const [x, y] = cell(7);
    g.fillStyle = '#8f9296'; g.fillRect(x, y, 64, 64);
    g.fillStyle = '#e9e7df'; g.fillRect(x + 64, y, 64, 64);
    g.fillStyle = '#1b1b1b'; g.fillRect(x, y + 64, 64, 64);
    g.fillStyle = '#ff9a2a'; g.fillRect(x + 64, y + 64, 32, 64);
    g.fillStyle = '#f2f2ea'; g.fillRect(x + 96, y + 64, 32, 64);
  }
  // Emissive mask: only the reflector patches glow.
  const [ec, eg] = canvas(512, 256);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 256);
  eg.fillStyle = '#ff7a10'; eg.fillRect(448 + 2, 192 + 2, 28, 60);
  eg.fillStyle = '#e8e8e0'; eg.fillRect(480 + 2, 192 + 2, 28, 60);
  return { map: tex(c, { aniso: 8 }), emissive: tex(ec) };
}
/** uv of the solid patches in the sign atlas */
const PATCH = { grey: [0.8125, 0.375], white: [0.9375, 0.375], black: [0.8125, 0.125], orange: [0.906, 0.125], clear: [0.969, 0.125] };

/** Box with uv mapped to one atlas cell (index of a 4 x 2 grid) on its +z face, grey elsewhere. */
function plate(w, h, d, cellIndex, mirror = false) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, u0 = (cellIndex % 4) / 4, v0 = 1 - (Math.floor(cellIndex / 4) + 1) / 2;
  for (let i = 0; i < uv.count; i++) {
    const front = i >= 16 && i < 20; // +z face
    if (front) uv.setXY(i, u0 + (mirror ? 1 - uv.getX(i) : uv.getX(i)) / 4, v0 + uv.getY(i) / 2);
    else uv.setXY(i, ...PATCH.grey);
  }
  return g;
}
/** All uvs on one texel, for parts that only need one colour. */
function flatUv(g, u = 0.999, v = 0.001) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return g;
}

/** A clump of leaning cards of one foliage cell: `cards` around a middle, tips outward. aTree as in foliage.js. */
export function plantGeometry(cell, { w, h, cards = 5, lean = 0.45, out = 0.25, seed = 1 }) {
  const [u, v] = foliageCell(cell), rnd = seeded(seed), pos = [], nrm = [], uv = [], tree = [], idx = [];
  for (let k = 0; k < cards; k++) {
    const a = (k / cards) * Math.PI * 2 + rnd() * 0.7, dx = Math.cos(a), dz = Math.sin(a), s = 0.75 + rnd() * 0.5, tip = lean * (0.5 + rnd());
    const mid = k ? out : 0, o = pos.length / 3;
    for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const r = mid + (k ? tip : 0.05) * j * h * s;
      pos.push(dx * r - dz * i * w * s / 2, h * s * j * (1 - (k ? tip * 0.25 : 0)) - 0.04, dz * r + dx * i * w * s / 2);
      const l = Math.hypot(dx * (0.2 + 0.4 * j), 1, dz * (0.2 + 0.4 * j));
      nrm.push(dx * (0.2 + 0.4 * j) / l, 1 / l, dz * (0.2 + 0.4 * j) / l);
      uv.push(u + (i > 0 ? 0.97 : 0.03) / 4, v + (j ? 0.97 : 0.012) / 2);
      tree.push(j * 0.09 * h, j ? 1 : 0.45, 1);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aTree', new THREE.Float32BufferAttribute(tree, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Build the roadside of a pass.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {{ heightAt(x, z): number }} terrain
 * @param {'low'|'medium'|'high'} quality
 * @param {object} mood Mood (fog.far decides how far the cells are drawn)
 * @param {(x: number, z: number) => boolean} [taken] places kept free of trees
 * @returns {{ items: number, update(focus): void, dispose(): void }}
 */
export function createRoadside(scene, track, terrain, quality, mood = {}, taken = undefined) {
  const group = new THREE.Group();
  group.name = 'roadside';
  const trash = [], sets = [];
  const keep = (x) => { trash.push(x); return x; };
  const plan = planRoadside(track, quality, terrain.heightAt, taken);
  const far = (mood.fog?.far ?? 900) * 0.85;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const rnd = seeded(808);
  const by = (kind, variant) => plan.filter((it) => it.kind === kind && (variant === undefined || it.variant === variant));
  const mat4 = (it, sx = 1, sy = 1, sz = 1, tilt = 0) => {
    e.set(tilt, it.yaw, 0, 'YXZ');
    return new THREE.Matrix4().compose(p.set(it.x, it.y, it.z), q.setFromEuler(e), s.set(it.scale * sx, it.scale * sy, it.scale * sz));
  };
  const tint = (lo, hi, r = 1, g = 1, b = 1) => { const k = lo + rnd() * (hi - lo); return new THREE.Color(k * r, k * g, k * b); };
  const CELL = 220;
  // One baked mesh per material and cell: pieces from every kind that share a material go together.
  const bake = (material, pieces, hideAt, order = -2, shaded = false) => {
    if (!pieces.length) return;
    const set = bakeCells(group, material, pieces, { cell: CELL, hideAt: Math.min(far, hideAt), order });
    for (const m of set.meshes) m.receiveShadow = shaded;
    sets.push(set);
  };
  const lit = (params, patch, key) => { const m = keep(matteMaterial(params, patch, key)); m.vertexColors = true; return m; };

  // ---- rock outcrops: broken shapes, pushed back until their front stands where the rock face behind them begins
  const noise = keep(noiseTexture());
  {
    const geos = Array.from({ length: ROCK_SHAPES }, (_, v) => keep(rockShape(v)));
    const at = {}, v = new THREE.Vector3();
    bake(keep(rockMaterial(noise)), by('rock').map((it) => {
      const geometry = geos[Math.floor(rnd() * ROCK_SHAPES)], P = geometry.attributes.position, m = mat4(it, 1, 0.85 + rnd() * 0.45, 0.9);
      track.project(it.x, it.z, undefined, at);
      const r = track.points[at.index], ox = r.nx * it.side, oz = r.nz * it.side;
      const line = r.width / 2 + (track.def?.runoff ?? 1) - 0.3;
      for (let round = 0; round < 3; round++) { // in a bend another part comes to the front on the way back
        let front = Infinity; // of the turned rock, metres from the road's middle
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m);
          front = Math.min(front, (v.x - r.x) * ox + (v.z - r.z) * oz);
          track.project(v.x, v.z, undefined, at);
          if (Math.abs(at.dist - it.dist) < 40) front = Math.min(front, at.lateral * it.side);
        }
        if (front >= line - 0.01) break;
        m.elements[12] += ox * (line - front); m.elements[14] += oz * (line - front);
      }
      return { geometry, m, color: tint(0.75, 1.1) };
    }), 280, -2, true);
  }

  // ---- retaining walls: neighbours are one wall that leans back and ends in the slope; the variant picks the look
  {
    const lean = 0.245, foot = -0.41, H = WALL.height; // in front of the rock face of walls.js, which goes on behind it
    const mats = [false, true].map((masonry) => keep(wallMaterial(noise, masonry, masonry ? null : keep(concreteAtlas()))));
    const walls = [[], []];
    for (const chain of chains(track, by('retaining'), 4.6)) {
      const { variant } = chain[0], masonry = variant === 2;
      const frames = along(track, terrain.heightAt, chain, 2.05);
      const rows = [0, ...frames.keys(), frames.length - 1]; // the ends turn into the slope
      const v = (h) => (masonry ? h / 1.9 : (variant + h / H * 0.996) * WALL.row), u = 1 / (masonry ? 1.9 : WALL.repeat);
      const strip = (profile, uv, pieces) => {
        for (const p of ribbon(rows.length, profile.length, (i, j, o) => {
          const f = frames[rows[i]], [out, up, t] = profile[j], end = i === 0 || i === rows.length - 1 ? 1.4 : 0;
          o.x = f.x + f.ox * (out + end); o.y = f.y + up; o.z = f.z + f.oz * (out + end);
          o.e[0] = (f.s + (i ? end : -end)) * uv; o.e[1] = t;
        })) { keep(p.geometry); pieces.push({ ...p, color: tint(0.94, 1.04) }); }
      };
      strip([[foot - 0.5 * lean, -0.5, v(0)], [foot + (H - 0.5) * lean, H - 0.5, v(H)]], u, walls[+masonry]);
      // Cap stone: plain concrete, a little proud of the wall.
      const c = foot + (H - 0.6) * lean, y = H - 0.6, plain = (k) => 2 * WALL.row + 0.01 + k * 0.08;
      strip(sharp([[c + 0.1, y, plain(0)], [c - 0.07, y, plain(0.2)], [c - 0.07, y + 0.2, plain(0.45)], [c + 0.6, y + 0.22, plain(1)], [c + 0.6, y - 0.4, plain(0.4)]]), 1 / WALL.repeat, walls[0]);
    }
    walls.forEach((pieces, k) => bake(mats[k], pieces, 380, -2, true));
  }

  // ---- gutter: one concrete channel along the runoff, following the road; the ends sink into the ground
  {
    const mat = lit({ map: keep(gutterTexture()), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const profile = sharp([[-0.29, -0.06, 0], [-0.27, 0.055, 0.08], [-0.16, 0.06, 0.28], [-0.13, 0.036, 0.34], [0.04, 0.036, 0.64], [0.07, 0.075, 0.7], [0.18, 0.085, 0.92], [0.2, -0.06, 1]]);
    const pieces = [];
    for (const chain of chains(track, by('gutter'), 2.6)) {
      const frames = along(track, terrain.heightAt, chain, 1);
      for (const p of ribbon(frames.length, profile.length, (i, j, o) => {
        const f = frames[i], [out, up, t] = profile[j], down = i === 0 || i === frames.length - 1 ? 0.12 : 0;
        o.x = f.x + f.ox * out; o.y = f.y + up - down; o.z = f.z + f.oz * out;
        o.e[0] = f.s / 2; o.e[1] = t;
      })) { keep(p.geometry); pieces.push({ ...p, color: tint(0.86, 0.94) }); }
    }
    bake(mat, pieces, 220, -1, true);
  }

  // ---- undergrowth: fern, grass, bush, bamboo
  {
    const mat = keep(foliageMaterial({ leaf: [0.95, 1, 0.85], through: 0.45 }));
    mat.vertexColors = true;
    // Two looks per plant, so a row of them does not repeat.
    const geos = [
      [{ w: 1.5, h: 1.05, lean: 0.7 }, { w: 1.2, h: 0.8, cards: 4, lean: 0.9 }].map((o, i) => plantGeometry('fern', { ...o, seed: 11 + i })),
      [{ w: 1.3, h: 0.95, cards: 5, lean: 0.35 }, { w: 1.0, h: 0.65, cards: 6, out: 0.45 }].map((o, i) => plantGeometry('grass', { ...o, seed: 21 + i })),
      [{ w: 1.7, h: 1.5, cards: 6, lean: 0.35, out: 0.35 }, { w: 1.4, h: 1.05, cards: 7, lean: 0.4, out: 0.55 }].map((o, i) => plantGeometry('bush', { ...o, seed: 31 + i })),
      [{ w: 1.3, h: 1.5, cards: 7, lean: 0.4, out: 0.3 }, { w: 1.1, h: 1.0, cards: 7, lean: 0.6, out: 0.4 }].map((o, i) => plantGeometry('bamboo', { ...o, seed: 41 + i })),
    ].map((list) => list.map(keep));
    const hide = quality === 'low' ? 100 : quality === 'ultra' ? 200 : quality === 'high' ? 170 : 140;
    bake(mat, by('undergrowth').map((it) => ({
      geometry: geos[it.variant][rnd() < 0.5 ? 0 : 1], m: mat4(it, 1, 0.8 + rnd() * 0.4), color: tint(0.7, 1.15, 1.02, 1, 0.9),
    })), hide, 2);
  }

  // ---- signs and posts: one atlas, one material; reflectors glow through the emissive mask
  const pieces = [], poles = [];
  {
    const atlas = signTexture();
    keep(atlas.map); keep(atlas.emissive);
    const mat = lit({ map: atlas.map, emissiveMap: atlas.emissive, emissive: new THREE.Color(1.8, 1.8, 1.8), alphaTest: 0.5 });
    const white = new THREE.Color(1, 1, 1);
    // Delineator: white post, black band, reflector facing the driver (orange or clear).
    const post = keep(flatUv(new THREE.BoxGeometry(0.09, 1.05, 0.09).translate(0, 0.52, 0), ...PATCH.white));
    const band = keep(flatUv(new THREE.BoxGeometry(0.1, 0.12, 0.1).translate(0, 0.86, 0), ...PATCH.black));
    const glass = [PATCH.orange, PATCH.clear].map((uv) => keep(flatUv(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8).rotateX(Math.PI / 2).translate(0, 1.0, 0.05), ...uv)));
    for (const it of by('delineator')) {
      const m = mat4(it), c = tint(0.9, 1.05);
      pieces.push({ geometry: post, m, color: c }, { geometry: band, m, color: white }, { geometry: glass[it.variant], m, color: white });
    }
    // Chevron: board on two short posts; mirrored for the right side so the arrows point the way.
    const posts2 = keep(flatUv(merge([new THREE.BoxGeometry(0.07, 1.2, 0.07).translate(-0.2, 0.6, -0.04), new THREE.BoxGeometry(0.07, 1.2, 0.07).translate(0.2, 0.6, -0.04)]), ...PATCH.grey));
    const boards = [keep(plate(0.62, 0.78, 0.04, 0).translate(0, 1.55, 0)), keep(plate(0.62, 0.78, 0.04, 0, true).translate(0, 1.55, 0))];
    for (const it of by('chevron')) {
      const m = mat4(it, 1, it.scale, 1);
      pieces.push({ geometry: boards[it.side > 0 ? 0 : 1], m, color: white }, { geometry: posts2, m, color: white });
    }
    // Warning sign: diamond on a pole.
    const pole = keep(flatUv(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 8).translate(0, 1.15, -0.04), ...PATCH.grey));
    const warn = [0, 1, 2, 3].map((v) => keep(plate(0.85, 0.85, 0.03, 1 + v).translate(0, 2.3, 0)));
    for (const it of by('warning')) {
      const m = mat4(it);
      pieces.push({ geometry: warn[it.variant], m, color: white }, { geometry: pole, m, color: white });
    }
    // Distance post: short white post, green plate.
    const kp = keep(flatUv(new THREE.BoxGeometry(0.14, 0.75, 0.14).translate(0, 0.37, 0), ...PATCH.white));
    const plates = [0, 1].map((v) => keep(plate(0.3, 0.3, 0.02, 5 + v).translate(0, 0.92, 0.0)));
    for (const it of by('kmpost')) {
      const m = mat4(it);
      pieces.push({ geometry: plates[it.variant % 2], m, color: white }, { geometry: kp, m, color: white });
    }
    // Power poles: wood or concrete, cross arm with insulators, a transformer can on some.
    const shaft = [
      keep(flatUv(new THREE.CylinderGeometry(0.11, 0.15, 9.6, 8).translate(0, 4.8, 0), ...PATCH.white)),
      keep(flatUv(new THREE.CylinderGeometry(0.12, 0.17, 10.2, 8).translate(0, 5.1, 0), ...PATCH.white)),
    ];
    const arm = keep(flatUv(merge([
      new THREE.BoxGeometry(0.1, 0.1, 1.9).translate(0, 8.9, 0),
      ...[-0.8, 0, 0.8].map((z) => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6).translate(0, 9.06, z)),
    ]), ...PATCH.black));
    const can = keep(flatUv(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8).translate(0.3, 7.3, 0), ...PATCH.grey));
    const wood = new THREE.Color('#5b4836'), concrete = new THREE.Color('#a5a399');
    for (const it of by('pole')) {
      const m = mat4(it);
      pieces.push({ geometry: shaft[it.variant], m, color: (it.variant ? concrete : wood).clone().multiplyScalar(0.85 + rnd() * 0.3) }, { geometry: arm, m, color: white });
      if (rnd() < 0.3) pieces.push({ geometry: can, m, color: white });
      poles.push(it);
    }
    bake(mat, pieces, 300);
  }

  // ---- wires: consecutive poles closer than 60 m, three conductors hanging in a catenary
  {
    poles.sort((a, b) => a.dist - b.dist);
    const pos = [];
    const top = (it, z, out) => {
      // The arm runs along local z (away from the road); insulator tops at y 9.17.
      out.set(it.x + Math.sin(it.yaw) * z * it.scale, it.y + 9.17 * it.scale, it.z + Math.cos(it.yaw) * z * it.scale);
      return out;
    };
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 1; i < poles.length; i++) {
      const A = poles[i - 1], B = poles[i];
      const span = Math.hypot(B.x - A.x, B.z - A.z);
      if (span > 60 || B.dist - A.dist > 60) continue;
      const sag = 0.0012 * span * span + 0.4;
      for (const z of [-0.8, 0, 0.8]) {
        top(A, z, a); top(B, z, b);
        const SEG = 10;
        for (let k = 0; k < SEG; k++) {
          for (const t of [k / SEG, (k + 1) / SEG]) pos.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), a.z + (b.z - a.z) * t);
        }
      }
    }
    if (pos.length) {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeBoundingSphere();
      group.add(new THREE.LineSegments(g, keep(new THREE.LineBasicMaterial({ color: '#15171a' }))));
    }
  }

  // ---- trees: the near row (local -z of a tree looks at the road) and the forest behind it
  let field;
  {
    const trees = plantTrees(track, by('treeNear'), quality, terrain.heightAt, taken);
    const at = { low: [20, 65, 150], medium: [32, 90, 210], high: [40, 120, 280], ultra: [55, 160, 380] }[quality];
    sets.push(field = createTreeField(group, trees, { at: [...at, 850].map((d) => Math.min(d, far)), cast: quality !== 'low' && (mood.sunIntensity ?? 0) >= 1.5,
      beam: !!mood.headlights && tierSettings(quality).beamShadow > 0 }));
  }

  scene.add(group);
  return {
    items: plan.length,
    /** The drawn trees (treeField.js). */
    trees: field,
    update(focus) { for (const x of sets) x.update(focus); },
    dispose() {
      scene.remove(group);
      for (const x of sets) x.dispose();
      for (const t of trash) t.dispose();
    },
  };
}
