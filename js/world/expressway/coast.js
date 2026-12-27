// The land beside the expressway (shore.js) on screen: ground in pieces, fine near the road and coarse in the hills, the forest,
// concrete tetrapods along the water, a lighthouse on the point, small islands.
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { scatter, merge } from '../instances.js';
import { createTreeField } from '../treeField.js';
import { dressTree } from '../forest.js';
import { clearFalls, onWing, planNatureSteps, stretchAt } from './passNature.js';
import { clearHamlet } from './passVillage.js';
import { seeded, noise2, smooth } from '../noise.js';
import { STATION, rimOf, stationAt } from '../../track/stations.js';
import { REGION, SEA, createLand, reach } from './shore.js';
import { lampLit } from './streetLamps.js';
import { createCanopy, dense } from './canopy.js';
import { alpineGround, belt, createFirs, sunHour } from './alps.js';
import { villagePlan } from './village.js';
import { breakUp } from './rockwork.js';

const PIECE = 420, HIDE = 1750, TILE = 105;  // m; a piece beside the roads of the mountains is laid in tiles, fine ones where a road is near
const CLOSE = 260; // m from such a road: the land is laid finely and its walls are broken up into rock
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
 * In steps: js/track/steps.js.
 */
export function* coastSteps(group, track, tex, mood, detail, map = null) {
  const land = createLand(track), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], root = new THREE.Group(), rnd = seeded(515);
  root.name = 'coast'; group.add(root);
  const ground = keep(alpineGround(tex, map, detail.alps <= 14));

  /** Where one is to look far no crown stands in the way. */
  const seenAt = {}, looks = (x, z) => { const p = track.project(x, z, undefined, seenAt), o = track.routeOf(p.dist), v = o?.def.view, u = p.dist - (o?.base ?? 0); return !!v && u > v[0] && u < v[1] && (p.lateral * (o.def.viewSide ?? -1) > 0 || o.def.traffic === 0); };
  // Fuel stations stay free of the closed forest.
  const villages = villagePlan(track, land), { high, range } = land, yards = (track.stations ?? []).map((s) => stationAt(track, s, 0, 25, {})), open = (x, z, e) => !villages.seen(x, z) && !villages.clear(x, z) && !high?.clear(x, z) && !land.bare(x, z, 12) && !clearFalls(land.falls, x, z, 6) && !clearHamlet(land.hamlet, x, z, 5) && (e > 110 || yards.every((p) => Math.hypot(p.x - x, p.z - z) > 215)) && !(e < 150 && looks(x, z));
  /** When the sun gets to a place over the crests, and until when: hours into `out`. */
  const sun = (x, z, out, k, up) => { const share = up && range ? land.alp(x, z) : 0; if (share > 0) { const [a, b] = range.sun(x, z); out[k] = a * share; out[k + 1] = 24 - (24 - b) * share; } else { out[k] = 0; out[k + 1] = 24; } };
  const thin = (x, z, c, y, slope) => { const k = land.alp(x, z); if (z > 1560) c *= smooth(1.75, 1.2, slope); return k > 0 ? c + (belt(x, z, y, slope, range.flow(x, z)) - c) * k : c; };
  const canopy = createCanopy(root, { noise: tex.noise, map, cells: detail.canopy, march: detail.crowns, clear: (x, z, e) => open(x, z, e) && !onWing(land.falls, x, z), thin, sun, low: (x, z) => (z > 1600 ? 1 + (0.34 - 1) * smooth(1600, 1750, z) : 1) });

  // ---- the ground
  const special = [0, 0, 0, 0], onWay = {};
  for (let px = REGION.minX; px < REGION.maxX; px += PIECE) for (let pz = REGION.minZ; pz < REGION.maxZ; pz += PIECE) {
    const mx = px + PIECE / 2, mz = pz + PIECE / 2, away = land.roadNear(mx, mz);
    yield; let any = false; for (let i = 0; i <= 4 && !any; i++) for (let j = 0; j <= 4 && !any; j++) any = land.inland(px + PIECE * i / 4, pz + PIECE * j / 4) > -40;
    if (!any) continue;
    let high0 = false; if (range && pz + PIECE > 1700) for (let i = 0; i <= 4 && !high0; i++) for (let j = 0; j <= 4 && !high0; j++) high0 = land.alp(px + PIECE * i / 4, pz + PIECE * j / 4) > 0;
    const fine = away < 330 || Math.hypot(mx - 600, mz + 600) < 700, wide = Math.min(high0 ? detail.alps * (mz > 3750 ? 2 : 1) : 99, fine ? 100 / detail.ground : away < 900 ? 26 : 44);
    const m = { pos: [], nrm: [], idx: [], much: [], info: [], cover: [], alp: [], day: [] }, more = [{ list: m.info, size: 4 }, { list: m.cover, size: 4 }, { list: m.alp, size: 4 }, { list: m.day, size: 2 }];
    if (!range || pz + PIECE < 1400) lay(px, pz, PIECE, wide, false);
    else for (let tx = px; tx < px + PIECE; tx += TILE) for (let tz = pz; tz < pz + PIECE; tz += TILE) { yield; let e = Infinity; for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) e = Math.min(e, land.routeNear(tx + i * TILE / 2, tz + j * TILE / 2)); lay(tx, tz, TILE, e < CLOSE + 40 ? detail.close : wide, e < CLOSE + 40); }
    const g = new THREE.BufferGeometry(); for (const [name, list, size] of [['position', m.pos, 3], ['normal', m.nrm, 3], ['aGround', m.info, 4], ['aCover', m.cover, 4], ['aAlp', m.alp, 4], ['aDay', m.day, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    g.setIndex(m.idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(keep(g), ground); mesh.receiveShadow = true; mesh.castShadow = detail.cast && away < 240; mesh.renderOrder = 4; root.add(mesh);
    // The mountains behind the city are seen from everywhere.
    const tall = high0 || pz > 1400; pieces.push({ mesh, x: mx, z: mz, high: tall });
    const crowns = canopy.take(); if (crowns) pieces.push({ mesh: crowns, x: mx, z: mz, high: tall });

    /** One square of ground from (px, pz), `size` m wide, a corner every `about` m, added to the piece. close: near a road of the mountains. */
    function lay(px, pz, size, about, close) {
    const cells = Math.max(1, Math.round(size / about)), n = cells + 1, step = size / cells, first = m.much.length, from = m.idx.length, { info, cover, alp, day, idx, pos, nrm, much } = m, put = (list, v, at) => { for (let i = 0; i < v.length; i++) list[at + i] = v[i]; };
    // One more row all around for the slopes, so neighbours meet in one shade.
    const H = new Float32Array((n + 2) * (n + 2)), S = new Float32Array(H.length), E = new Float32Array(H.length);
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) { const x = px + i * step, z = pz + j * step, k = (j + 1) * (n + 2) + i + 1, s = land.inland(x, z), near = land.roadNear(x, z); S[k] = s; E[k] = near; H[k] = land.heightAt(x, z, s, near); }
    const rows = n + 2;
    for (let j = 0; j < rows; j++) for (let i = 0; i < rows; i++) {
      // The outermost row hangs down as a skirt over the joint to a coarser neighbour.
      const ci = Math.min(n - 1, Math.max(0, i - 1)), cj = Math.min(n - 1, Math.max(0, j - 1)), skirt = ci !== i - 1 || cj !== j - 1, k = (cj + 1) * (n + 2) + ci + 1, k0 = k, v = first + j * rows + i, x = px + ci * step, z = pz + cj * step;
      const gx = (H[k + 1] - H[k - 1]) / (2 * step), gz = (H[k + n + 2] - H[k - n - 2]) / (2 * step), l = 1 / Math.hypot(gx, gz, 1), wild = land.wild(x, z);
      put(pos, [x, H[k] - (skirt ? 9 : 0), z], v * 3); put(nrm, [-gx * l, l, -gz * l], v * 3); put(alp, [0, 0, 0, 0], v * 4); much[v] = 0;
      if (close && !skirt) { const r = land.routeNear(x, z); much[v] = land.bare(x, z, 14) || clearFalls(land.falls, x, z, 20) ? 0 : smooth(0.95, 1.5, Math.hypot(gx, gz)) * smooth(9, 24, Math.min(r, land.roadNear(x, z))) * smooth(CLOSE, CLOSE - 60, r) * smooth(-2, 3, H[k]); alp[v * 4 + 2] = Math.min(1, much[v] * 3); }
      const steep = Math.max(smooth(0.85, 1.3, Math.hypot(gx, gz)), smooth(17, 3, S[k]));
      const town = (1 - smooth(0.05, 0.25, wild)) * smooth(25, 60, S[k]);
      put(info, [0, 0.85 * town, smooth(0.3, 0.7, wild) * smooth(70, 150, E[k]) * smooth(30, 70, S[k]) * (1 - steep), steep], v * 4);
      put(cover, [0.75 * smooth(0.25, 0.6, wild) * smooth(24, 60, S[k]) * (0.5 + noise2(x * 0.05, z * 0.05, 0, 61)), 0, 0, 0.5], v * 4);
      const own = high?.cover(x, z, special); if (own) { for (let k = 0; k < 4; k++) cover[v * 4 + k] += (own[k] - cover[v * 4 + k]) * own.share; info[v * 4 + 2] *= 1 - own.share; }
      sun(x, z, day, v * 2, high0);
      // Under the trees beside the road over the mountains lies litter, not grass.
      if (z > 1380 && E[k0] < 48) { const p = track.project(x, z, undefined, onWay), o = track.routeOf(p.dist), s = o?.id === 'mountain' && !clearHamlet(land.hamlet, x, z) ? stretchAt(p.dist - o.base) : null, f = s ? { heights: 0, shore: 0, lower: 0.35 }[s.id] ?? 0.85 : 0; if (f) { const w = f * smooth(48, 24, E[k0]) * smooth(6, 10, E[k0]); cover[v * 4] += (0.95 - cover[v * 4]) * w; cover[v * 4 + 3] += (1 - cover[v * 4 + 3]) * w * (s.id === 'moss' || s.id === 'cedar' ? 1 : 0.2); } }
      if (high0) { const k = land.alp(x, z); if (k > 0) { const flow = range.flow(x, z), slope = Math.hypot(gx, gz); put(alp, [smooth(0, 0.8, k), flow, alp[v * 4 + 2], belt(x, z, H[(cj + 1) * (n + 2) + ci + 1], slope, flow) * (open(x, z, 300) ? 1 : 0)], v * 4); info[v * 4 + 2] *= 1 - k; } }
      // Where the roads of the mountains are cut into the slope the same rock shows.
      if (range && z > 1560) { const k = smooth(0.62, 0.95, Math.hypot(gx, gz)) * (x > 1600 && x < 2500 ? smooth(1560, 1640, z) * smooth(-6, 4, H[k0]) : smooth(1800, 1950, z) * smooth(40, 90, H[k0])) * smooth(24, 60, S[k0]); if (k > alp[v * 4]) alp[v * 4] = k; }
      if (i < rows - 1 && j < rows - 1) { const a = v, b = v + 1, c = v + rows, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    canopy.add(px, pz, size, n, step, H, S, E, land.wild, fine, high0, size < PIECE);
    if (close) breakUp({ pos, nrm, idx, much, more }, from, first, detail.close * 0.75);
    }
  }

  // ---- the forest, thinner toward the shore; and trees between the road and the fuel stations
  const trees = [], at = {}, half = track.def.width / 2 + track.def.runoff;
  const free = (x, z, room) => {
    if (land.roadNear(x, z) > 190) return true;
    const p = track.project(x, z, undefined, at);
    const road = track.routeOf(p.dist), side = half, place = road?.place;
    if (place && Math.hypot(x - place.x, z - place.z) < place.r + room) return false;
    if (road) return land.beyond(p.dist, p.lateral) > room - 0.6;
    if (p.lateral < 0) return -p.lateral > 31 + room;
    const yard = track.stations.find((s) => Math.abs(track.apart(p.dist, s.at)) < STATION.long + 6);
    return p.lateral > (yard ? Math.max(side, rimOf(Math.max(-STATION.long, Math.min(STATION.long, track.apart(p.dist, yard.at))), 1) - yard.shift) : side) + room;
  };
  for (let tries = 0; tries < detail.trees * 14 && trees.length < detail.trees; tries++) {
    if (!(tries & 511)) yield;
    let x, z;
    if (rnd() < 0.86) { const p = track.pointAt((8380 + rnd() * 5500) % track.length, at), l = (rnd() < 0.45 ? 11 + rnd() ** 1.6 * 150 : -34 - rnd() ** 1.35 * 260); x = p.x + p.nx * l; z = p.z + p.nz * l; }
    else { x = -1500 + rnd() * 4600; z = -1100 + rnd() * 2600; }
    const s = land.inland(x, z), island = z < -450, w = island ? 1 : land.wild(x, z);
    if (s < 17 || rnd() > smooth(0.12, 0.5, w) * (0.25 + 1.3 * noise2(x * 0.017, z * 0.017, 0, 71)) * smooth(12, 45, s) || !free(x, z, 5) || land.bare(x, z) || clearFalls(land.falls, x, z) || clearHamlet(land.hamlet, x, z, 6) || (z > 1500 && land.routeNear(x, z) < 34) || villages.clear(x, z, 3) || high?.clear(x, z, 4) || (villages.seen(x, z) && rnd() < 0.86)) continue;
    // The view over the sea stays open: only a few trees on that side of the shore road.
    if (!island && at.lateral > 0 && land.onDam(at.dist) && land.roadNear(x, z) < 190 && noise2(at.dist * 0.011, 4, 0, 83) < 0.66) continue;
    if (z > 1700 && land.roadNear(x, z) < 150 && looks(x, z)) continue;
    const y = land.heightAt(x, z), gx = land.heightAt(x + 3, z) - y, gz = land.heightAt(x, z + 3) - y;
    if (Math.hypot(gx, gz) > 2.6) continue;
    // Far hills are drawn with wide cells that cut the crests: a tree there stands on the lowest the ground may be drawn.
    const far = land.roadNear(x, z), wide = far > 900 ? 22 : 13;
    const foot = far < 330 || island ? y : Math.min(y, (land.heightAt(x + wide, z) + land.heightAt(x - wide, z)) / 2, (land.heightAt(x, z + wide) + land.heightAt(x, z - wide)) / 2) - 0.8;
    const species = rnd() < (island ? 0.9 : 0.35 + 0.4 * noise2(x * 0.006, z * 0.006, 0, 73)) ? 'cedar' : rnd() < 0.05 ? 'cherry' : 'broadleaf';
    trees.push({ x, y: foot - 0.2, z, yaw: rnd() * 6.28, scale: 0.75 + rnd() * 0.6, ...dressTree(species, rnd) });
  }
  for (const s of track.stations ?? []) if (!s.rest) for (let u = -78; u <= 84; u += 13) {
    const a = rimOf(u, -1), l = half + (a - half) * 0.5; if (a - half < 3.6 || Math.abs(u + 47) < 5) continue;
    const p = stationAt(track, s, u, l, {});
    trees.push({ x: p.x, y: track.heightAt(p.x, p.z), z: p.z, yaw: rnd() * 6.28, scale: 0.5 + rnd() * 0.12, ...dressTree('cherry', rnd) });
  }
  for (const t of high?.trees(land, Math.min(1, detail.trees / 5000)) ?? []) { const look = dressTree(t.species, rnd); trees.push({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, scale: t.scale, ...look, tone: look.tone.map((v) => v * (t.giant ? 0.85 : 1)) }); }
  // The slopes beside the roads of the mountains: real trees with trunks as far as one sees them one by one; the closed forest is only their undergrowth there.
  if (range) {
    const STEP = 10, want = Math.min(1.15, detail.trees / 5000), look = [0, 0, 0];
    for (let cz = 1580; cz < 3500; cz += 60) for (let cx = -1500; cx < 2800; cx += 60) {
      yield;
      if (land.routeNear(cx + 30, cz + 30) > 165) continue;
      for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
        const x = cx + (i + rnd()) * STEP, z = cz + (j + rnd()) * STEP, r = rnd(), kind = rnd(), size = rnd(), yaw = rnd() * 6.28, e = land.routeNear(x, z); if (e < 33 || e > 128 || r > want * (e < 75 ? 1 : 0.72) || land.roadNear(x, z) < 33) continue;
        const s = land.inland(x, z), slopeOfTown = x > 1900 && z < 1880; if ((!slopeOfTown && dense(x, z, s, Math.max(e, 62), land.wild(x, z)) < 0.3) || !open(x, z, e)) continue; const y = land.heightAt(x, z); if (slopeOfTown && y < -2) continue; const slope = Math.hypot(land.heightAt(x + 3, z) - y, land.heightAt(x, z + 3) - y) / 3; if (slope > (slopeOfTown ? 1.9 : 1.45)) continue;
        const wood = noise2(x * 0.009, z * 0.009, 0, 79), alpine = smooth(170, 290, y + 60 * (wood - 0.5)), species = size < alpine * 0.86 ? (kind > 0.9 ? 'pine' : 'fir') : kind < 0.35 + 0.75 * wood ? 'cedar' : kind > 0.95 ? 'maple' : 'broadleaf';
        trees.push({ x, y: y - 0.3 - 0.4 * slope, z, yaw, scale: 0.85 + size * 0.75, ...dressTree(species, rnd) });
      }
    }
  }
  yield; const nature = yield* planNatureSteps(track, land, { trees: detail.trees / 5000, under: detail.fittings }); trees.push(...nature.trees); for (let i = trees.length - 1; i >= 0; i--) if (onWing(land.falls, trees[i].x, trees[i].z)) trees.splice(i, 1);
  yield; const forest = createTreeField(root, trees, { at: detail.near, cast: detail.cast, beam: false, dress: (m) => lampLit(m, map) });

  yield; const firs = createFirs(root, land, { share: detail.firs, map, clear: open, box: { minX: -2500, maxX: 3300, minZ: 1750, maxZ: 3750 } });

  yield;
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
    land, root, villages, ground, nature,
    /** Lamps and beacons for js/world/port/glow.js. */
    glows: [{ x: POINT.x, y: tower.position.y + POINT.high + 1.7, z: POINT.z, color: [2.6, 2.3, 1.6], size: 9, blink: 1 }],
    /** @param {number} hour @param {boolean} shines the sun, not the moon */
    setSun(hour, shines) { sunHour.value.set(hour, shines ? 1 : 0); },
    /** The lamp of the lighthouse, 0..1. */
    setLamp(k) { lamp.color.setRGB(5, 4.5, 3.4).multiplyScalar(0.2 + 0.8 * k); },
    update(focus) { const far = reach(HIDE, focus.y) ** 2; forest.update(focus); firs.update(focus); tetrapods.update(focus); for (let i = 0; i < pieces.length; i++) { const o = pieces[i], dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < Math.max(far, o.high ? 17.6e6 : 0); } },
    dispose() { root.removeFromParent(); forest.dispose(); firs.dispose(); canopy.dispose(); tetrapods.dispose(); for (const t of trash) t.dispose(); },
  };
}
