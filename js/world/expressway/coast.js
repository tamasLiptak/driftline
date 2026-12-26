// The land beside the expressway (shore.js) on screen: ground in pieces, fine near the road and coarse in the hills, the forest,
// concrete tetrapods along the water, a lighthouse on the point, small islands.
import * as THREE from 'three';
import { passGroundMaterial } from '../ground.js';
import { matteMaterial } from '../matte.js';
import { scatter, merge } from '../instances.js';
import { createTreeField } from '../treeField.js';
import { dressTree } from '../forest.js';
import { seeded, noise2, smooth } from '../noise.js';
import { STATION, rimOf, stationAt } from '../../track/stations.js';
import { REGION, SEA, createLand } from './shore.js';
import { lampLit } from './streetLamps.js';
import { createCanopy } from './canopy.js';
import { villagePlan } from './village.js';

const PIECE = 420, HIDE = 1750;  // m
const POINT = { x: 478, z: -172, high: 19 };

/** Four legs of concrete, 2.4 m high. */
function tetrapod() {
  const legs = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  return merge(legs.map((d) => new THREE.CylinderGeometry(0.34, 0.56, 1.45, 7, 1).translate(0, 0.72, 0).applyQuaternion(q.setFromUnitVectors(up, new THREE.Vector3(...d))).toNonIndexed()));
}

/**
 * @param {THREE.Group} group
 * @param {object} track contract Track
 * @param {object} tex the world's textures
 * @param {object} mood
 * @param {{ trees: number, ground: number, blocks: number, near: number[] }} detail js/world/quality.js `expressway`
 */
export function createCoast(group, track, tex, mood, detail, map = null) {
  const land = createLand(track), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], root = new THREE.Group(), rnd = seeded(515);
  root.name = 'coast'; group.add(root);
  const ground = keep(lampLit(passGroundMaterial(tex), map));

  // Fuel stations stay free of the closed forest.
  const villages = villagePlan(track, land), yards = (track.stations ?? []).map((s) => stationAt(track, s, 0, 25, {})), canopy = createCanopy(root, { noise: tex.noise, map, cells: detail.canopy, clear: (x, z, e) => !villages.seen(x, z) && !villages.clear(x, z) && (e > 110 || yards.every((p) => Math.hypot(p.x - x, p.z - z) > 215)) });

  // ---- the ground
  for (let px = REGION.minX; px < REGION.maxX; px += PIECE) for (let pz = REGION.minZ; pz < REGION.maxZ; pz += PIECE) {
    const mx = px + PIECE / 2, mz = pz + PIECE / 2, away = land.roadNear(mx, mz);
    let any = false; for (let i = 0; i <= 4 && !any; i++) for (let j = 0; j <= 4 && !any; j++) any = land.inland(px + PIECE * i / 4, pz + PIECE * j / 4) > -40;
    if (!any) continue;
    const fine = away < 330 || Math.hypot(mx - 600, mz + 600) < 700, cells = Math.round(PIECE / (fine ? 100 / detail.ground : away < 900 ? 26 : 44)), n = cells + 1, step = PIECE / cells;
    // One more row all around for the slopes, so neighbours meet in one shade.
    const H = new Float32Array((n + 2) * (n + 2)), S = new Float32Array(H.length), E = new Float32Array(H.length);
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) { const x = px + i * step, z = pz + j * step, k = (j + 1) * (n + 2) + i + 1, s = land.inland(x, z), near = land.roadNear(x, z); S[k] = s; E[k] = near; H[k] = land.heightAt(x, z, s, near); }
    const rows = n + 2, count = rows * rows, pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), info = new Float32Array(count * 4), cover = new Float32Array(count * 4), idx = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < rows; i++) {
      // The outermost row hangs down as a skirt over the joint to a coarser neighbour.
      const ci = Math.min(n - 1, Math.max(0, i - 1)), cj = Math.min(n - 1, Math.max(0, j - 1)), skirt = ci !== i - 1 || cj !== j - 1, k = (cj + 1) * (n + 2) + ci + 1, v = j * rows + i, x = px + ci * step, z = pz + cj * step;
      const gx = (H[k + 1] - H[k - 1]) / (2 * step), gz = (H[k + n + 2] - H[k - n - 2]) / (2 * step), l = 1 / Math.hypot(gx, gz, 1), wild = land.wild(x, z);
      pos.set([x, H[k] - (skirt ? 9 : 0), z], v * 3); nrm.set([-gx * l, l, -gz * l], v * 3);
      const steep = Math.max(smooth(0.85, 1.3, Math.hypot(gx, gz)), smooth(17, 3, S[k]));
      const town = (1 - smooth(0.05, 0.25, wild)) * smooth(25, 60, S[k]);
      info.set([0, 0.85 * town, smooth(0.3, 0.7, wild) * smooth(70, 150, E[k]) * smooth(30, 70, S[k]) * (1 - steep), steep], v * 4);
      cover.set([0.75 * smooth(0.25, 0.6, wild) * smooth(24, 60, S[k]) * (0.5 + noise2(x * 0.05, z * 0.05, 0, 61)), 0, 0, 0.5], v * 4);
      if (i < rows - 1 && j < rows - 1) { const a = v, b = v + 1, c = v + rows, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('aGround', new THREE.BufferAttribute(info, 4)); g.setAttribute('aCover', new THREE.BufferAttribute(cover, 4));
    g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(keep(g), ground); mesh.receiveShadow = true; mesh.castShadow = detail.cast && away < 240; mesh.renderOrder = 4; root.add(mesh);
    pieces.push({ mesh, x: mx, z: mz });
    const crowns = canopy.add(px, pz, PIECE, n, step, H, S, E, land.wild, fine); if (crowns) pieces.push({ mesh: crowns, x: mx, z: mz });
  }

  // ---- the forest, thinner toward the shore; and trees between the road and the fuel stations
  const trees = [], at = {}, half = track.def.width / 2 + track.def.runoff;
  const free = (x, z, room) => {
    if (land.roadNear(x, z) > 190) return true;
    const p = track.project(x, z, undefined, at);
    if (p.lateral < 0) return -p.lateral > 31 + room;
    const u = track.stations.map((s) => p.dist - s.at - track.length * Math.round((p.dist - s.at) / track.length)).find((v) => Math.abs(v) < STATION.long + 6);
    return p.lateral > (u === undefined ? half : Math.max(half, rimOf(Math.max(-STATION.long, Math.min(STATION.long, u)), 1))) + room;
  };
  for (let tries = 0; tries < detail.trees * 14 && trees.length < detail.trees; tries++) {
    let x, z;
    if (rnd() < 0.86) { const p = track.pointAt((8380 + rnd() * 5500) % track.length, at), l = (rnd() < 0.45 ? 11 + rnd() ** 1.6 * 150 : -34 - rnd() ** 1.35 * 260); x = p.x + p.nx * l; z = p.z + p.nz * l; }
    else { x = -1500 + rnd() * 4600; z = -1100 + rnd() * 2600; }
    const s = land.inland(x, z), island = z < -450, w = island ? 1 : land.wild(x, z);
    if (s < 17 || rnd() > smooth(0.12, 0.5, w) * (0.25 + 1.3 * noise2(x * 0.017, z * 0.017, 0, 71)) * smooth(12, 45, s) || !free(x, z, 5) || villages.clear(x, z, 3) || (villages.seen(x, z) && rnd() < 0.86)) continue;
    // The view over the sea stays open: only a few trees on that side of the shore road.
    if (!island && at.lateral > 0 && land.onDam(at.dist) && land.roadNear(x, z) < 190 && noise2(at.dist * 0.011, 4, 0, 83) < 0.66) continue;
    const y = land.heightAt(x, z), gx = land.heightAt(x + 3, z) - y, gz = land.heightAt(x, z + 3) - y;
    if (Math.hypot(gx, gz) > 2.6) continue;
    // Far hills are drawn with wide cells that cut the crests: a tree there stands on the lowest the ground may be drawn.
    const far = land.roadNear(x, z), wide = far > 900 ? 22 : 13;
    const foot = far < 330 || island ? y : Math.min(y, (land.heightAt(x + wide, z) + land.heightAt(x - wide, z)) / 2, (land.heightAt(x, z + wide) + land.heightAt(x, z - wide)) / 2) - 0.8;
    const species = rnd() < (island ? 0.9 : 0.35 + 0.4 * noise2(x * 0.006, z * 0.006, 0, 73)) ? 'cedar' : rnd() < 0.05 ? 'cherry' : 'broadleaf';
    trees.push({ x, y: foot - 0.2, z, yaw: rnd() * 6.28, scale: 0.75 + rnd() * 0.6, ...dressTree(species, rnd) });
  }
  for (const s of track.stations ?? []) for (let u = -78; u <= 84; u += 13) {
    const a = rimOf(u, -1), l = half + (a - half) * 0.5; if (a - half < 3.6 || Math.abs(u + 47) < 5) continue;
    const p = stationAt(track, s, u, l, {});
    trees.push({ x: p.x, y: track.heightAt(p.x, p.z), z: p.z, yaw: rnd() * 6.28, scale: 0.5 + rnd() * 0.12, ...dressTree('cherry', rnd) });
  }
  const forest = createTreeField(root, trees, { at: detail.near, cast: detail.cast, beam: false, dress: (m) => lampLit(m, map) });

  // ---- tetrapods where the road runs near the water
  const every = 100 / detail.blocks, blocks = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), stone = keep(lampLit(matteMaterial({ color: '#8b8a84' }), map));
  for (let d = 0; d < track.length; d += every) {
    if (!land.onDam(d)) continue;
    const p = track.pointAt(d, at);
    let l = 20; while (l < 150 && land.inland(p.x + p.nx * l, p.z + p.nz * l) > 1.5) l += 1.5;
    if (l >= 150) continue;
    for (let k = 0; k < 3; k++) {
      const a = l - 2.8 + k * 2.5 + rnd() * 1.3, b = (rnd() - 0.5) * every, x = p.x + p.nx * a + p.tx * b, z = p.z + p.nz * a + p.tz * b, size = 1.05 + rnd() * 0.35;
      blocks.push({ m: m.compose(v.set(x, Math.max(SEA - 0.5, land.heightAt(x, z)) + 0.55 * size, z), q.setFromEuler(e.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28)), sc.setScalar(size)).clone(), color: new THREE.Color().setScalar(0.65 + rnd() * 0.45) });
    }
  }
  const legs = keep(tetrapod()), tetrapods = scatter(root, [{ geometry: legs, material: stone, cast: false }], blocks, { cell: 160, hideAt: 420 });

  // ---- the lighthouse
  const tower = new THREE.Group(), white = keep(matteMaterial({ color: '#c9c8c2' })), dark = keep(matteMaterial({ color: '#3a3d40' })), lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.5, 3.4) }));
  const part = (g, mat, y) => { const o = new THREE.Mesh(keep(g), mat); o.position.y = y; o.castShadow = mat !== lamp; o.renderOrder = -2; tower.add(o); };
  part(new THREE.CylinderGeometry(2.1, 3.1, POINT.high, 20), white, POINT.high / 2); part(new THREE.CylinderGeometry(3, 2.3, 0.7, 20), white, POINT.high + 0.2); part(new THREE.CylinderGeometry(1.45, 1.45, 2.3, 14), lamp, POINT.high + 1.7); part(new THREE.ConeGeometry(2, 1.6, 16), dark, POINT.high + 3.6); part(new THREE.CylinderGeometry(4.6, 5.2, 2.2, 20), white, 0);
  tower.position.set(POINT.x, land.heightAt(POINT.x, POINT.z), POINT.z); root.add(tower);

  return {
    land, root, villages,
    /** Lamps and beacons for js/world/port/glow.js. */
    glows: [{ x: POINT.x, y: tower.position.y + POINT.high + 1.7, z: POINT.z, color: [2.6, 2.3, 1.6], size: 9, blink: 1 }],
    /** The lamp of the lighthouse, 0..1. */
    setLamp(k) { lamp.color.setRGB(5, 4.5, 3.4).multiplyScalar(0.2 + 0.8 * k); },
    update(focus) { forest.update(focus); tetrapods.update(focus); for (let i = 0; i < pieces.length; i++) { const o = pieces[i], dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < HIDE * HIDE; } },
    dispose() { root.removeFromParent(); forest.dispose(); canopy.dispose(); tetrapods.dispose(); for (const t of trash) t.dispose(); },
  };
}
