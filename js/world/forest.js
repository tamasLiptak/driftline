// Where the trees of a pass stand (behind the near row of roadsidePlan.js): dense beside the road, thinner far away, the
// species by section. Pure JS; treeField.js draws it.
import { seeded, noise2 } from './noise.js';
import { pickSpecies, sectionMix, inView } from './passSections.js';
import { SHAPES, growTree } from './trees.js';

const COUNT = { low: 2400, medium: 5200, high: 7600, ultra: 9400 };
/** Chance that a spot is used, by section. */
const DENSE = { cedar: 1, blossom: 0.7, bamboo: 1, cherry: 0.6, village: 0.22 };
/** Leaf tone per species: [brightness from, to, red against green]. */
const TONE = { cedar: [0.72, 1.12, 0.1], broadleaf: [0.75, 1.15, 0.22], maple: [0.75, 1.15, 0.2], cherry: [0.88, 1.06, 0.04], bamboo: [0.8, 1.15, 0.12], fir: [0.72, 1.12, 0.12], pine: [0.8, 1.12, 0.1] };

/** Shape, tone and height of one tree; `shape` picks among those that suit the place. */
export function dressTree(species, rnd, overhang = false) {
  const fit = SHAPES[species].map((o, i) => (!!o.overhang === overhang ? i : -1)).filter((i) => i >= 0), [lo, hi, red] = TONE[species];
  const k = lo + rnd() * (hi - lo), warm = (rnd() - 0.5) * red;
  return { species, shape: fit[Math.floor(rnd() * fit.length)] ?? 0, tall: 0.92 + rnd() * 0.2, tone: [k * (1 + warm), k, k * (1 - Math.abs(warm) * 0.5)] };
}

/**
 * @param {object} track contract Track (a pass)
 * @param {'low'|'medium'|'high'} quality
 * @param {(x: number, z: number) => number} heightAt
 * @param {(x: number, z: number) => boolean} [taken] places that must stay free (js/world/places.js)
 */
export function planForest(track, quality, heightAt, taken = () => false) {
  const rnd = seeded(2024), out = [], grid = new Map(), want = COUNT[quality] ?? COUNT.medium;
  const pts = track.points, b = track.bounds, e = track.entrance, at = {}, n = { x: 0, y: 1, z: 0 };
  const near = (x, z, r) => {
    const i = Math.floor(x / 4), j = Math.floor(z / 4);
    for (let a = i - 1; a <= i + 1; a++) for (let c = j - 1; c <= j + 1; c++) for (const t of grid.get(a * 10007 + c) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) return true;
    return false;
  };
  for (let tries = 0; tries < want * 8 && out.length < want; tries++) {
    let x, z;
    if (rnd() < 0.8) { // beside the road: most of them in the first 30 m, that is what the driver sees
      const p = pts[Math.floor(rnd() * pts.length)], l = (p.width / 2 + 5.5 + 55 * rnd() ** 1.7) * (rnd() < 0.5 ? 1 : -1), s = (rnd() - 0.5) * 4;
      x = p.x + p.nx * l + p.tx * s; z = p.z + p.nz * l + p.tz * s;
    } else { x = b.minX - 130 + rnd() * (b.maxX - b.minX + 260); z = b.minZ - 130 + rnd() * (b.maxZ - b.minZ + 260); }
    track.project(x, z, undefined, at);
    const p = pts[at.index], l = Math.abs(at.lateral), side = Math.sign(at.lateral);
    if (Math.hypot(x - p.x, z - p.z) < p.width / 2 + 5 || l < p.width / 2 + 5) continue;
    if (e && x > e.minX - 6 && x < e.maxX + 6 && z > e.minZ - 6 && z < e.maxZ + 6) continue;
    if (l < 45 && inView(at.dist, side, 6)) continue;
    const mix = sectionMix(at.dist);
    let dense = 0;
    for (const id in mix) dense += mix[id] * DENSE[id];
    if (rnd() > dense * (0.45 + 1.1 * noise2(x * 0.035, z * 0.035, 0, 31))) continue; // small clearings
    if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) { track.normalAt(x, z, n); if (n.y < 0.7) continue; } // bare rock
    const species = pickSpecies(at.dist, rnd());
    if (near(x, z, species === 'bamboo' ? 1.9 : species === 'cedar' ? 2.8 : 3.8) || taken(x, z)) continue;
    const t = { x, y: heightAt(x, z) - 0.15, z, yaw: rnd() * Math.PI * 2, scale: 0.85 + rnd() * 0.5, ...dressTree(species, rnd) }, key = Math.floor(x / 4) * 10007 + Math.floor(z / 4);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(t);
    out.push(t);
  }
  return out;
}

/** Lowest leaf or twig over the asphalt, m, with some room for the wind and for the larger cards of the coarser details. */
const CLEAR = 4.65;
const SECTORS = 48, REACH = 14, profiles = new Map();

/** Lowest point of a grown shape per direction and metre from the trunk (Infinity: nothing there). */
function profileOf(species, shape) {
  const key = `${species}/${shape}`;
  let low = profiles.get(key);
  if (low) return low;
  low = new Float32Array(SECTORS * REACH).fill(Infinity);
  const P = growTree(species, shape, 'near').geometry.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), r = Math.min(REACH - 1, Math.floor(Math.hypot(x, z))), a = Math.floor(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * SECTORS);
    // Widened by one step: the cards between their corners and the spacing of the road samples.
    for (let da = -1; da <= 1; da++) for (let dr = -1; dr <= 1; dr++) if (r + dr >= 0 && r + dr < REACH) {
      const k = ((a + da + SECTORS) % SECTORS) * REACH + r + dr;
      if (P.getY(i) < low[k]) low[k] = P.getY(i);
    }
  }
  profiles.set(key, low);
  return low;
}

/**
 * Keeps crowns out of the way of the cars. @param {(put: (x, y, z) => void) => void} each calls put for places on the asphalt, about every metre
 * @returns {{ fit(t: object, facing: number): boolean }} fit: whether a tree clears the road; it may turn its high side to it, grow or shrink for that
 */
export function roadRoom(each) {
  const road = new Map(), CELL = 4;
  each((x, y, z) => { const key = Math.floor(x / CELL) * 10007 + Math.floor(z / CELL); if (!road.has(key)) road.set(key, []); road.get(key).push(x, y, z); });
  const clear = (t, yaw, scale, tall) => {
    const low = profileOf(t.species, t.shape), reach = Math.ceil(REACH * scale / CELL), ci = Math.floor(t.x / CELL), cj = Math.floor(t.z / CELL);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      const s = road.get(i * 10007 + j);
      if (!s) continue;
      for (let k = 0; k < s.length; k += 3) {
        const dx = s[k] - t.x, dz = s[k + 2] - t.z, r = Math.floor(Math.hypot(dx, dz) / scale);
        if (r >= REACH) continue;
        const y = low[Math.floor((((Math.atan2(dx, dz) - yaw) / (Math.PI * 2) + 2) % 1) * SECTORS) * REACH + r];
        if (t.y + y * scale * tall < s[k + 1] + CLEAR) return false;
      }
    }
    return true;
  };
  return { fit(t, facing) {
    if (clear(t, t.yaw, t.scale, t.tall)) return true;
    for (const [size, tall] of [[1, 1], [1, 1.08], [1, 1.16], [1, 1.25], [1, 1.35], [0.9, 1.35], [0.8, 1.4]]) {
      if (!clear(t, facing, t.scale * size, t.tall * tall)) continue;
      t.yaw = facing; t.scale *= size; t.tall *= tall;
      return true;
    }
    return false;
  } };
}

/**
 * Every tree of a pass, ready to draw: the near row of planRoadside and the forest behind it. A tree whose crown would hang
 * too low over a road turns its high side (local -z) to it, then grows taller or stays smaller; if nothing helps it is left out.
 * @param {object[]} near items of kind 'treeNear'
 */
export function plantTrees(track, near, quality, heightAt, taken) {
  const rnd = seeded(808), at = {}, pts = track.points;
  const row = near.map((it) => ({ x: it.x, y: it.y, z: it.z, yaw: it.yaw + (rnd() - 0.5) * (it.overhang ? 0.5 : 0.9), facing: it.yaw, scale: it.scale, ...dressTree(it.species, rnd, it.overhang) }));
  const room = roadRoom((put) => {
    for (let i = 0, last = -9; i < pts.length; i++) {
      const p = pts[i];
      if (p.dist - last < 1.2) continue;
      last = p.dist;
      for (let k = -4; k <= 4; k++) { const x = p.x + p.nx * p.width * k / 8, z = p.z + p.nz * p.width * k / 8; put(x, heightAt(x, z), z); }
    }
  });
  return [...row, ...planForest(track, quality, heightAt, taken)].filter((t) => {
    track.project(t.x, t.z, undefined, at);
    const p = pts[at.index];
    return Math.abs(at.lateral) > REACH * 1.5 + p.width / 2 || room.fit(t, t.facing ?? Math.atan2(p.nx * Math.sign(at.lateral), p.nz * Math.sign(at.lateral)));
  });
}
