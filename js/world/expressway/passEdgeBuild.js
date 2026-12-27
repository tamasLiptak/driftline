// The edge of an old mountain road on screen (passEdge.js says what stands where): gravel and grass up to the tarmac, walls of field stones
// with moss, old rails on wooden posts, round wood; tufts, ferns, stones and dry leaves at the foot of all of it.
import * as THREE from 'three';
import { scatter, bakeCells } from '../instances.js';
import { matteMaterial } from '../matte.js';
import { foliageMaterial } from '../foliage.js';
import { wallMaterial, rockMaterial, ribbon } from '../ground.js';
import { strip } from '../road.js';
import { plantGeometry } from '../roadside.js';
import { noise2, seeded, smooth } from '../noise.js';
import { edgeAt } from './passEdge.js';
import { FOREST, lakeAt } from './highland.js';
import { stretchAt } from './passNature.js';
import { boulder, rockGeometry } from './highlandBuild.js';
import { reach } from './shore.js';

/** 0..1 how deep in the forest a road runs at u: litter and ferns instead of grass. */
const WOODED = { bamboo: 0.5, cedar: 1, beech: 0.7, gold: 0.6, moss: 1, maple: 0.8, lower: 0.3 };
const shady = (road, u) => (road.id === 'mountain' ? WOODED[stretchAt(u)?.id] ?? 0 : smooth(FOREST[0] - 60, FOREST[0], u) * smooth(FOREST[1] + 400, FOREST[1] + 200, u));

const PIECE = 60, HIGH = { stone: 0.86, steel: 0.8, timber: 0.8 };

/** W-shaped beam of 1 m, a little bent and dented by the years. */
function oldBeam() {
  const pos = [], idx = [], form = [[0.02, -0.155], [0.075, -0.12], [0.075, -0.07], [0.024, -0.03], [0.024, 0.03], [0.075, 0.07], [0.075, 0.12], [0.02, 0.155]], nz = 4;
  for (const s of [1, -1]) for (let k = 0; k < nz; k++) for (let i = 0; i < form.length - 1; i++) { const o = pos.length / 3, z0 = k / nz, z1 = (k + 1) / nz, a = form[i], b = form[i + 1]; pos.push(a[0] * s + 0.02, a[1], z0, b[0] * s + 0.02, b[1], z0, b[0] * s + 0.02, b[1], z1, a[0] * s + 0.02, a[1], z1); if (s > 0) idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Steel and wood that stood outside for long: rust from the edges and under the bolts, lichen, silver grain. */
function agedMaterial(noise, wood) {
  return matteMaterial({}, (s) => {
    s.uniforms.uNoise = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn; varying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvOwn = transformed; vAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; varying vec3 vOwn; varying vec3 vAt;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vec2(vAt.x + vAt.z, vAt.y); vec4 a = texture2D(uNoise, q * vec2(0.21, 0.6)), b = texture2D(uNoise, q * vec2(1.3, 2.9)), c = texture2D(uNoise, vAt.xz * 0.04);
      ${wood ? `float line = texture2D(uNoise, vec2(q.x * 0.35, q.y * 6.0)).r; vec3 w = mix(vec3(0.13, 0.105, 0.08), vec3(0.3, 0.28, 0.25), smoothstep(0.3, 0.75, line * 0.6 + a.r * 0.5)); w *= 0.7 + 0.5 * b.g; diffuseColor.rgb *= mix(w, vec3(0.12, 0.15, 0.05) * (0.6 + 0.8 * b.r), smoothstep(0.52, 0.7, a.b * 0.6 + b.a * 0.4 + 0.25 * (0.5 - fract(vOwn.y))));`
        : `float rust = smoothstep(0.42, 0.7, a.r * 0.5 + b.g * 0.35 + c.b * 0.3); vec3 steel = vec3(0.27, 0.285, 0.29) * (0.65 + 0.6 * b.r); diffuseColor.rgb *= mix(steel, mix(vec3(0.09, 0.052, 0.034), vec3(0.17, 0.095, 0.055), b.a) * (0.6 + 0.7 * a.g), rust * 0.75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.15, 0.07), 0.6 * smoothstep(0.62, 0.74, a.a * 0.6 + b.b * 0.4));`}`);
  }, `pass-edge-${wood ? 'wood' : 'steel'}`);
}

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ ground: THREE.Material, noise: THREE.Texture, share: number, cast: boolean }} o ground: coast.js, the material of the land
 */
export function createPassEdge(group, track, land, { ground, noise, share = 1, cast = false, ledges = [] }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], fields = [], at = {}, far = {}; root.name = 'pass edge'; group.add(root);
  const roads = (track.routes ?? []).filter((o) => o.def.wild); if (!roads.length) return { root, update() {}, dispose() { root.removeFromParent(); } };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), d = new THREE.Vector3(), X = new THREE.Vector3(), basis = new THREE.Matrix4();
  const rnd = seeded(947), beams = [], posts = [], logs = [], poles = [], walls = [], plants = { tuft: [], dry: [], mix: [], frond: [], sprig: [] }, stones = new Map(), hours = (x, z, out, k) => { const a = land.range && land.alp(x, z) > 0 ? land.range.sun(x, z) : [0, 24]; out[k] = a[0]; out[k + 1] = a[1]; };
  for (const road of roads) {
    const { half } = road, edge = half + (road.def.runoff ?? track.def.runoff), place = (u, l) => { const p = track.pointAt(road.base + u, at); return [p.x + p.nx * l, p.y, p.z + p.nz * l]; };
    // Metres of either side where the wall of the road really stands: not in front of a station or a branch.
    const stands = { 1: new Set(), [-1]: new Set() }; for (const w of track.walls) { if (w.solid || w.kind !== 'rail') continue; const p = track.project((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2, undefined, far); if (track.routeOf(p.dist) !== road || Math.abs(Math.abs(p.lateral) - edge) > 0.7) continue; const l = Math.hypot(w.x2 - w.x1, w.z2 - w.z1), u = p.dist - road.base; for (let k = Math.floor(u - l / 2 - 0.6); k <= u + l / 2 + 0.6; k++) stands[Math.sign(p.lateral)].add(k); }
    for (const [from, to] of road.def.wild) {
      // ---- the ground from the tarmac to the land
      for (let a = from; a < to; a += PIECE) for (const side of [1, -1]) {
        const b = Math.min(to, a + PIECE), rows = Math.round((b - a) / 1.5) + 1, uAt = (i) => a + (b - a) * i / (rows - 1), form = [[half - 0.12, 0.013, 1], [half + 0.2, 0.01, 1], [half + 0.62, -0.02, 0.62], [edge + 0.05, -0.05, 0.3], [edge + 0.7, -0.12, 0.12], [edge + 1.6, -0.5, 0], [edge + 2.6, -1.5, 0]], n = form.length;
        const g = strip(rows, n, false, (i, j, e) => { const u = uAt(i), k = side > 0 ? j : n - 1 - j, [l0, up, stone] = form[k], w = k > 0 && k < 5 ? 0.14 * (noise2(u * 0.7, k * 3 + side, 0, 911) - 0.5) : 0, P = place(u, side * (l0 + w)); e.x = P[0]; e.z = P[2]; e.y = P[1] + up + (k > 1 && k < 5 ? 0.06 * (noise2(u * 0.5, k * 5 + side, 0, 913) - 0.4) : 0); e.e[0] = stone; e.e[1] = 0; e.e[2] = 0; e.e[3] = 0; }, 'aGround');
        g.computeVertexNormals(); const count = rows * n, cover = new Float32Array(count * 4), alp = new Float32Array(count * 4), day = new Float32Array(count * 2), P = g.attributes.position;
        for (let k = 0; k < count; k++) { const u = uAt(Math.floor(k / n)); cover.set([0.95 * shady(road, u), 0, 0, 0.4], k * 4); hours(P.getX(k), P.getZ(k), day, k * 2); }
        g.setAttribute('aCover', new THREE.BufferAttribute(cover, 4)); g.setAttribute('aAlp', new THREE.BufferAttribute(alp, 4)); g.setAttribute('aDay', new THREE.BufferAttribute(day, 2)); g.computeBoundingSphere();
        const mesh = new THREE.Mesh(keep(g), ground), c = g.boundingSphere.center; mesh.receiveShadow = true; mesh.renderOrder = -1; root.add(mesh); pieces.push({ mesh, x: c.x, z: c.z, far: 1300 });
      }
      // ---- what stands at the edge
      for (const side of [1, -1]) {
        const kind = (u) => (stands[side].has(Math.floor(u)) ? edgeAt(road, u, side) : null), long = (list, u0, u1, l, up, over, color, size = 1) => { const A = place(u0, l), B = place(u1, l); d.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); const len = d.length(); d.divideScalar(len); X.crossVectors(Y, d).normalize(); if (side < 0) X.negate(); basis.makeBasis(X, new THREE.Vector3().crossVectors(d, X), d); q.setFromRotationMatrix(basis); list.push({ m: m4.compose(v.set(A[0], A[1] + up, A[2]).addScaledVector(d, -over), q, s.set(size * (side < 0 ? 1 : 1), size, len + 2 * over)).clone(), color }); }, tone = (k) => new THREE.Color(k, k, k);
        let run = null; const close = () => { if (run && run.b - run.a > 3) walls.push({ road, side, a: run.a, b: run.b, l: edge + 0.02 }); run = null; };
        for (let u = from; u < to; u++) { if (kind(u + 0.5) === 'stone') { run ??= { a: u, b: u }; run.b = u + 1; } else close(); } close();
        for (let u = from; u + 3 <= to; u += 3) {
          const k = kind(u + 0.5), k2 = kind(u + 2.5), dip = (w) => 0.05 * (noise2(w * 0.23, side, 0, 917) - 0.5);
          if (k === 'steel' && k2 === 'steel') { long(beams, u, u + 3, side * (edge - 0.02), HIGH.steel - 0.2 + dip(u), 0.04, tone(0.85 + 0.3 * rnd())); const P = place(u + 0.1, side * (edge + 0.12)); posts.push({ m: m4.compose(v.set(P[0], P[1] - 0.45, P[2]), q.setFromAxisAngle(Y, rnd() * 6.28), s.set(1, HIGH.steel + 0.5 + 0.06 * rnd(), 1)).clone(), color: tone(0.75 + 0.5 * rnd()) }); }
          if (k === 'timber' && k2 === 'timber') { for (const up of [0.36, 0.74]) long(logs, u, u + 3, side * edge, up + dip(u + up * 9), 0.13, tone(0.8 + 0.45 * rnd()), 0.92 + 0.2 * rnd()); const P = place(u, side * (edge + 0.03)); poles.push({ m: m4.compose(v.set(P[0], P[1] - 0.45, P[2]), q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.06, rnd() * 6.28, (rnd() - 0.5) * 0.06)), s.set(1, 1.42 + 0.08 * rnd(), 1)).clone(), color: tone(0.75 + 0.45 * rnd()) }); }
        }
        // ---- what grows there
        const lie = (out) => { const l = side * (edge + out); return l; };
        for (let u = from; u < to; u += 0.2 / share) {
          const r = rnd(), out = r < 0.42 ? -0.55 + 0.75 * rnd() : 0.15 + 13 * rnd() ** 1.7, w = u + rnd(), k = kind(w), P = place(w, lie(out)), dense = noise2(P[0] * 0.21, P[2] * 0.21, 0, 921), wood = shady(road, w), a = rnd(), t = rnd(), yaw = rnd() * 6.283;
          if (!k || dense < 0.36 || (k === 'rock' && out > -0.1) || lakeAt(P[0], P[2]) > -0.6) continue;
          let y = P[1] - 0.06; if (out > 0.5) { const o = track.project(P[0], P[2], undefined, far); if (land.beyond(o.dist, o.lateral) < out - 0.7) continue; y = land.heightAt(P[0], P[2]); if (out < 2.6) y = Math.max(y, P[1] - (out < 0.7 ? 0.12 : out < 1.6 ? 0.12 + (out - 0.7) * 0.42 : 0.5 + out - 1.6)); }
          const name = a < 0.5 * wood ? 'frond' : a > 0.93 ? 'sprig' : t < 0.42 ? 'tuft' : t < 0.42 + 0.3 * (1 - wood) + 0.1 ? 'dry' : 'mix', small = out < 0.1 ? 0.55 : 1, size = small * (0.6 + 0.65 * rnd()) * (0.7 + 0.6 * dense), c = 0.72 + 0.5 * rnd();
          plants[name].push({ m: m4.compose(v.set(P[0], y - 0.03, P[2]), q.setFromAxisAngle(Y, yaw), s.set(size, size * (0.8 + 0.45 * rnd()), size)).clone(), color: new THREE.Color(c, c, c * 0.94) });
        }
        for (let u = from; u < to; u += 2.2) { if (rnd() > 0.55) continue; const out = rnd() < 0.5 ? -0.1 + 0.6 * rnd() : 1 + 9 * rnd() ** 1.5, w = u + rnd() * 2, k = kind(w); if (!k) continue; const P = place(w, lie(out)), big = out > 1.2 ? 0.16 + 0.75 * rnd() ** 3 : 0.05 + 0.1 * rnd(), y = out > 1 ? land.heightAt(P[0], P[2]) : P[1] - 0.05; if (out > 1.2 && k === 'rock') continue; const key = Math.floor(w / PIECE) * 2 + (side > 0); if (!stones.has(key)) stones.set(key, []); stones.get(key).push([P[0], y, P[2], big]); }
      }
    }
  }
  // ---- walls of field stones: a rough body, a row of larger stones on top
  if (walls.length) {
    const parts = walls.flatMap(({ road, side, a, b, l }) => {
      const rows = Math.max(2, Math.round((b - a) / 0.45) + 1), form = [[-0.17, -0.7], [-0.17, 0.0], [-0.15, 0.3], [-0.12, 0.62], [-0.13, 0.7], [-0.09, 0.85], [0.06, 0.9], [0.24, 0.86], [0.31, 0.7], [0.33, 0.3], [0.38, -0.9]], n = form.length, run = [0]; for (let j = 1; j < n; j++) run.push(run[j - 1] + Math.hypot(form[j][0] - form[j - 1][0], form[j][1] - form[j - 1][1]));
      return ribbon(rows, n, (i, j, o) => { const u = a + (b - a) * i / (rows - 1), k = side > 0 ? j : n - 1 - j, [x, y0] = form[k], ends = i === 0 || i === rows - 1, y = y0 < 0 ? y0 : y0 * (ends ? 0.2 : 1) * (0.93 + 0.14 * noise2(u * 0.16, side, 0, 931)) + (k > 3 && k < 9 ? 0.09 * (noise2(u * 2.1, k * 0.7, 0, 933) - 0.5) : 0), p = track.pointAt(road.base + u, at), t = side * (l + x + 0.05 * (noise2(u * 1.7, k * 1.3, 0, 935) - 0.5)); o.x = p.x + p.nx * t; o.z = p.z + p.nz * t; o.y = p.y + y; o.e[0] = u / 1.9; o.e[1] = (run[k] + 0.1) / 1.9; }, 40);
    });
    const set = bakeCells(root, keep(wallMaterial(noise, true, null)), parts, { cell: 150, hideAt: 700 }); for (const p of parts) p.geometry.dispose(); for (const m of set.meshes) { m.castShadow = cast; m.receiveShadow = true; } fields.push(set);
  }
  const steel = keep(agedMaterial(noise, false)), wood = keep(agedMaterial(noise, true)), round = (r, r2, n) => new THREE.CylinderGeometry(r, r2, 1, n, 1);
  const put = (list, geometry, material, hideAt, cell = 170, shadow = cast) => { if (list.length) fields.push(scatter(root, [{ geometry: keep(geometry), material }], list, { cell, cast: shadow, hideAt })); };
  put(beams, oldBeam(), steel, 800, 150); put(posts, round(0.075, 0.085, 9).translate(0, 0.5, 0), wood, 420); put(logs, round(0.075, 0.075, 9).rotateX(Math.PI / 2).translate(0, 0, 0.5), wood, 700, 150); put(poles, round(0.088, 0.1, 9).translate(0, 0.5, 0), wood, 500);
  // ---- growth
  // On the rock: grass that hangs over the rim, tufts and ferns on the ledges, turf right behind.
  const grow = new THREE.Vector3(), roll = new THREE.Quaternion();
  for (const [x, y, z, nx, ny, nz, where] of ledges) for (let n = where === 0 ? 3 : where === 1 ? 1 : 2; n--;) {
    const a = rnd(), b = rnd(), size = where === 0 ? 0.42 + 0.5 * b : where === 1 ? 0.25 + 0.35 * b : 0.4 + 0.55 * b, g = 0.62 + 0.4 * rnd(), turn = rnd() * 6.283, dx = (rnd() - 0.5) * 1.1, dz = (rnd() - 0.5) * 1.1; if (rnd() > share * (where === 1 ? 0.5 : 0.85)) continue;
    const l = Math.hypot(nx, nz) || 1, out = where === 0 ? 0.35 + 1.3 * a : where === 1 ? 0.5 : 0; grow.set(nx / l * out, 1 - 0.35 * out, nz / l * out).normalize();
    // Along the wall only: across it the plant would stand in the air.
    const s0 = (dx * -nz + dz * nx) / l, sx = where === 2 ? dx : -nz / l * s0, sz = where === 2 ? dz : nx / l * s0;
    plants[a < 0.16 ? 'dry' : a < 0.55 ? 'tuft' : a < 0.75 ? 'mix' : a < 0.9 ? 'frond' : 'sprig'].push({ m: m4.compose(v.set(x + sx - nx / l * 0.12, y - 0.1 - 0.06 * size, z + sz - nz / l * 0.12), q.setFromUnitVectors(Y, grow).multiply(roll.setFromAxisAngle(Y, turn)), s.set(size, size, size)).clone(), color: new THREE.Color(g * 0.95, g, g * 0.85) });
  }
  for (const o of plants.dry) { const c = o.color; c.setRGB(c.r * 0.56, c.g * 0.68, c.b * 0.95); } // straw, not rust
  const leaf = keep(foliageMaterial({ leaf: [0.95, 1.0, 0.82], through: 0.55, atlas: 'conifers' })), each = (list, geos, hideAt) => geos.forEach((g, i) => put(list.filter((_, k) => k % geos.length === i), g, leaf, hideAt, 84, false));
  each(plants.tuft, [plantGeometry('tuft', { w: 1.0, h: 1.05, cards: 5, lean: 0.3, out: 0.16, seed: 51 }), plantGeometry('tuft', { w: 0.8, h: 1.35, cards: 5, lean: 0.22, out: 0.12, seed: 52 })], 100); each(plants.dry, [plantGeometry('tuftDry', { w: 0.95, h: 1.3, cards: 5, lean: 0.28, out: 0.15, seed: 53 })], 100); each(plants.mix, [plantGeometry('tuftB', { w: 1.05, h: 1.1, cards: 5, lean: 0.35, out: 0.18, seed: 54 })], 100);
  each(plants.frond, [plantGeometry('frond', { w: 1.35, h: 0.95, cards: 5, lean: 0.75, seed: 55 }), plantGeometry('frond', { w: 1.1, h: 0.75, cards: 4, lean: 0.95, seed: 56 })], 115); each(plants.sprig, [plantGeometry('sprig', { w: 0.8, h: 0.6, cards: 6, lean: 0.6, out: 0.3, seed: 57 })], 90);
  const rock = keep(rockMaterial(noise)); for (const list of stones.values()) { const pos = [], col = [], idx = []; let x = 0, z = 0; for (const [a, b, c, r] of list) { boulder(pos, col, idx, a, b, c, r, 0.6 + 0.35 * Math.abs((a * 7.3) % 1)); x += a / list.length; z += c / list.length; } const mesh = new THREE.Mesh(keep(rockGeometry(pos, col, idx)), rock); mesh.receiveShadow = true; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x, z, far: 260 }); }
  return {
    root,
    update(focus) { for (const o of fields) o.update(focus); for (let i = 0; i < pieces.length; i++) { const o = pieces[i], dx = o.x - focus.x, dz = o.z - focus.z, f = reach(o.far, focus.y); o.mesh.visible = dx * dx + dz * dz < f * f; } },
    dispose() { root.removeFromParent(); for (const o of fields) o.dispose(); for (const t of trash) t.dispose(); },
  };
}
