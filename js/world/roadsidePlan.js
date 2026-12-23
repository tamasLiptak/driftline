// Where the roadside of a pass goes: rock cuts, retaining walls, gutters, undergrowth, guide posts,
// signs, poles and the near tree row. Pure JS (no three.js), deterministic, built from the centerline
// per metre so that every distance to the road is right. Everything that looks hard stands beyond
// the wall line (collisions use track.walls); only flat things (the gutter) lie in front of it.
import { seeded, noise2 } from './noise.js';
import { sectionMix, pickSpecies, inView } from './passSections.js';

/** @typedef {'rock'|'retaining'|'gutter'|'undergrowth'|'delineator'|'chevron'|'warning'|'kmpost'|'pole'|'treeNear'} RoadsideKind */

/** Kinds that look like hard obstacles: they never stand on the road or in front of a wall. */
export const SOLID_KINDS = new Set(['rock', 'retaining', 'delineator', 'chevron', 'warning', 'kmpost', 'pole', 'treeNear']);

/** Variants per kind. Rocks and near trees pick their shape while they are built. */
export const VARIANTS = { rock: 4, retaining: 3, gutter: 1, undergrowth: 4, delineator: 2, chevron: 1, warning: 4, kmpost: 4, pole: 2, treeNear: 3 };

const DENSITY = { low: 0.45, medium: 1, high: 1.4, ultra: 1.6 };
const HAIRPIN_R = 30;        // corners tighter than this get chevrons
const WARN_R = 45;           // corners tighter than this get a warning sign
const GANTRY = 14;           // keep clear around the start and finish gantries, m along the road
const LAMP_EVERY = 50;       // pass lamps (scenery.js): startDist + 10 + k * 50, valley side
/** Metres between near trees (at least, plus up to) per section. */
const TREE_GAP = { cedar: [5, 6], blossom: [6, 8], bamboo: [2.6, 2.6], cherry: [6, 4], village: [13, 16] };
/** Undergrowth per section: how dense, and shares of fern, grass, bush, bamboo. */
const UNDER = {
  cedar: [1, [0.62, 0.1, 0.24, 0.04]], blossom: [0.9, [0.22, 0.42, 0.36, 0]], bamboo: [0.8, [0.4, 0.14, 0.06, 0.4]],
  cherry: [0.9, [0.12, 0.54, 0.34, 0]], village: [0.5, [0.05, 0.65, 0.3, 0]],
};

/**
 * @param {object} track contract Track of a pass
 * @param {'low'|'medium'|'high'} [quality]
 * @param {(x: number, z: number) => number} [heightAt] ground height, also beyond the bounds
 * @param {(x: number, z: number) => boolean} [taken] places that stay free of rocks, walls, plants and poles
 * @returns {Array<{ kind: RoadsideKind, x: number, y: number, z: number, yaw: number, scale: number, variant: number, side: number, dist: number }>}
 *   yaw: rotation about +y; local +z points away from the road for ground items, toward the driver
 *   for signs (delineator, warning, kmpost) and toward the road for chevrons. `side` +1 left, -1 right.
 *   `treeNear` items also have `species` (passSections.js) and `overhang`: the crown reaches over the road; their
 *   variant is one of three shapes.
 */
export function planRoadside(track, quality = 'medium', heightAt = track.heightAt, taken = () => false) {
  const pts = track.points, n = pts.length, L = track.length;
  const density = DENSITY[quality] ?? 1;
  const out = [];
  const near = [];

  // ---- wall offset and kind per sample and side: ray along the normal
  const off = [new Float64Array(n).fill(NaN), new Float64Array(n).fill(NaN)];
  const rock = [new Uint8Array(n), new Uint8Array(n)];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1, dx = p.nx * s, dz = p.nz * s;
      const guess = p.width / 2 + 1.5;
      track.wallsNear(p.x + dx * guess, p.z + dz * guess, 6, near);
      let best = Infinity, hit = null;
      for (const w of near) {
        const ex = w.x2 - w.x1, ez = w.z2 - w.z1, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const ax = w.x1 - p.x, az = w.z1 - p.z;
        const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
        if (t > p.width / 2 && t < best && u >= -0.01 && u <= 1.01) { best = t; hit = w; }
      }
      if (hit && best < p.width / 2 + 4) {
        off[k][i] = best;
        rock[k][i] = hit.rock ? 1 : 0;
      }
    }
  }
  const at = (d) => Math.max(0, Math.min(n - 1, Math.round((d / L) * (n - 1))));

  // ---- zones
  const hairpins = track.corners.filter((c) => c.radius < HAIRPIN_R);
  const inHairpin = (d, pad = 0) => hairpins.some((c) => d > c.from - pad && d < c.to + pad);
  const nearGantry = (d) => Math.abs(d - track.startDist) < GANTRY || d > L - GANTRY;
  const lamps = [];
  for (let d = track.startDist + 10; d < L - 5; d += LAMP_EVERY) lamps.push(d);
  const nearLamp = (d, r = 2.5) => lamps.some((l) => Math.abs(l - d) < r);
  /** A value per section, blended at the borders. */
  const blend = (d, of) => { const m = sectionMix(d); let v = 0; for (const id in m) if (m[id] > 0) v += m[id] * of(id); return v; };

  /** Ground position at road distance d, side s, lateral l (from the centerline). */
  const place = (d, s, l) => {
    const i = at(d), p = pts[i];
    const x = p.x + p.nx * s * l, z = p.z + p.nz * s * l;
    return { x, z, p, i };
  };
  /** Solid items: beyond the wall line of every road part nearby, and off any other road. */
  const proj = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const runoff = track.def?.runoff ?? 1;
  const free = (x, z, margin) => {
    track.project(x, z, undefined, proj);
    const p = pts[proj.index];
    if (Math.abs(proj.lateral) < p.width / 2 + runoff + margin) return false;
    // The straight line back to the road must cross a wall.
    const bx = p.x + p.nx * Math.sign(proj.lateral) * (p.width / 2), bz = p.z + p.nz * Math.sign(proj.lateral) * (p.width / 2);
    track.wallsNear((x + bx) / 2, (z + bz) / 2, Math.hypot(x - bx, z - bz) / 2 + 0.5, near);
    for (const w of near) if (crosses(x, z, bx, bz, w)) return true;
    return false;
  };
  const yawOut = (p, s) => Math.atan2(p.nx * s, p.nz * s);
  const yawBack = (p) => Math.atan2(-p.tx, -p.tz);
  /** Kinds that make room for the named places (shrine, tea house ...). */
  const yields = new Set(['rock', 'retaining', 'undergrowth', 'treeNear', 'pole']);
  const push = (kind, x, z, yaw, scale, variant, side, dist, lift = 0) => {
    if (yields.has(kind) && taken(x, z)) return {};
    out.push({ kind, x: r3(x), y: r3(heightAt(x, z) + lift), z: r3(z), yaw: r3(yaw), scale: r3(scale), variant, side, dist: r3(dist) });
    return out.at(-1);
  };
  const sideOf = (k) => (k ? -1 : 1);

  // ---- mountain side: retaining walls in stretches, rock outcrops elsewhere, a concrete gutter in front
  {
    const rnd = seeded(501);
    for (let k = 0; k < 2; k++) {
      const s = sideOf(k);
      let next = track.startDist - 10, nextG = 0;
      for (let d = 2; d < L - 2; d += 1) {
        const i = at(d);
        if (!rock[k][i] || !(off[k][i] > 0)) continue;
        const o = off[k][i];
        // Gutter: 2 m pieces just inside the runoff, flat.
        if (d >= nextG && o > pts[i].width / 2 + 0.75) {
          const { x, z, p } = place(d, s, pts[i].width / 2 + 0.42);
          push('gutter', x, z, yawOut(p, s), 1, 0, s, d, 0);
          nextG = d + 2;
        }
        // Stretch type from smooth noise along the road: about a third is retaining wall.
        const kind = noise2(d / 140, k * 7.3, 0, 17) > 0.6 ? 'retaining' : 'rock';
        if (d < next) continue;
        if (kind === 'retaining') {
          const variant = Math.floor(noise2(Math.floor(d / 140) + 0.5, k * 3.1, 0, 23) * 3) % 3;
          const { x, z, p } = place(d, s, o + 0.06);
          if (free(x, z, 0.02)) push('retaining', x, z, yawOut(p, s), 1, variant, s, d, -0.3);
          next = d + 4;
        } else {
          const { x, z, p } = place(d, s, o + 0.25 + rnd() * 1.1);
          const sc = 0.8 + rnd() * 1.3;
          if (free(x, z, 0.1)) push('rock', x, z, yawOut(p, s) + (rnd() - 0.5) * 0.8, sc, Math.floor(rnd() * 4), s, d, -0.25);
          next = d + (3 + rnd() * 4.5) / Math.min(1, density + 0.2);
        }
      }
    }
  }

  // ---- valley side: delineators every 10-15 m behind the rail, power poles in stretches
  {
    const rnd = seeded(733);
    let next = 0;
    for (let d = track.startDist; d < L - 2; d += 1) {
      if (d < next || nearGantry(d) || inHairpin(d)) continue;
      const i = at(d);
      let placed = false;
      for (let k = 0; k < 2; k++) {
        if (!(off[k][i] > 0) || rock[k][i]) continue;
        const s = sideOf(k);
        const { x, z, p } = place(d, s, off[k][i] + 0.28);
        if (!free(x, z, 0.1)) continue;
        push('delineator', x, z, yawBack(p), 1, rnd() < 0.5 ? 0 : 1, s, d, 0);
        placed = true;
      }
      // Both sides rock: posts on the face of the cut.
      if (!placed) {
        const k = off[0][i] > 0 ? 0 : off[1][i] > 0 ? 1 : -1;
        if (k >= 0) {
          const s = sideOf(k);
          const { x, z, p } = place(d, s, off[k][i] + 0.1);
          if (free(x, z, 0.05)) { push('delineator', x, z, yawBack(p), 1, 0, s, d, 0); placed = true; }
        }
      }
      next = placed ? d + 10 + rnd() * 5 : d + 1;
    }
    // Poles: on stretches where the valley side has a rail for a while, 34-46 m apart.
    let nextP = track.startDist + 30, run = -1;
    for (let d = track.startDist + 30; d < L - 30; d += 1) {
      if (d < nextP) continue;
      const i = at(d);
      const k = off[0][i] > 0 && !rock[0][i] ? 0 : off[1][i] > 0 && !rock[1][i] ? 1 : -1;
      const want = noise2(d / 400, 3.7, 0, 41) > 0.42;
      if (k < 0 || !want || inHairpin(d, 15) || nearLamp(d, 4) || nearGantry(d) || inView(d, sideOf(k), 8)) { run = -1; continue; }
      if (run >= 0 && run !== k) { run = -1; nextP = d + 20; continue; }
      const s = sideOf(k);
      const { x, z, p } = place(d, s, off[k][i] + 1.9 + rnd() * 0.8);
      if (!free(x, z, 0.3)) continue;
      push('pole', x, z, yawOut(p, s), 0.95 + rnd() * 0.1, rnd() < 0.7 ? 0 : 1, s, d, -0.1);
      run = k;
      nextP = d + 34 + rnd() * 12;
    }
  }

  // ---- hairpins: chevrons on the outside; warning signs before the tight corners; km posts
  {
    const rnd = seeded(911);
    for (const c of hairpins) {
      const s = -c.side, k = s > 0 ? 0 : 1;
      const len = c.to - c.from, count = Math.max(4, Math.round(len / 7));
      for (let j = 0; j < count; j++) {
        const d = c.from + ((j + 0.5) * len) / count;
        const i = at(d);
        if (!(off[k][i] > 0)) continue;
        const { x, z, p } = place(d, s, off[k][i] + (rock[k][i] ? 0.12 : 0.4));
        if (!free(x, z, 0.05)) continue;
        push('chevron', x, z, yawOut(p, -s), rock[k][i] ? 1.3 : 1, 0, s, d, 0);
      }
    }
    for (const c of track.corners) {
      if (c.radius >= WARN_R) continue;
      const d = c.from - 70 - rnd() * 30;
      if (d < track.startDist + GANTRY) continue;
      for (const s of [1, -1]) { // left side first: traffic keeps left
        const k = s > 0 ? 0 : 1, i = at(d);
        if (!(off[k][i] > 0)) continue;
        const { x, z, p } = place(d, s, off[k][i] + (rock[k][i] ? 0.12 : 0.5));
        if (!free(x, z, 0.05)) continue;
        push('warning', x, z, yawBack(p), 1, (c.radius < HAIRPIN_R ? 0 : 2) + (c.side > 0 ? 0 : 1), s, d, 0);
        break;
      }
    }
    for (let d = track.startDist + 100, m = 1; d < L - GANTRY; d += 100, m++) {
      if (inHairpin(d, 10) || nearLamp(d)) continue;
      for (const s of [1, -1]) {
        const k = s > 0 ? 0 : 1, i = at(d);
        if (!(off[k][i] > 0)) continue;
        const { x, z, p } = place(d, s, off[k][i] + (rock[k][i] ? 0.12 : 0.45));
        if (!free(x, z, 0.05)) continue;
        push('kmpost', x, z, yawBack(p), 1, m % 4, s, d, 0);
        break;
      }
    }
  }

  // ---- near tree row and undergrowth, both sides, by section; open in the views
  {
    const rnd = seeded(1201);
    for (let k = 0; k < 2; k++) {
      const s = sideOf(k);
      let nextT = track.startDist - 15 + rnd() * 5, nextU = 0;
      for (let d = 1; d < L - 1; d += 0.5) {
        const i = at(d);
        if (!(off[k][i] > 0)) continue;
        const o = off[k][i];
        if (d >= nextT) {
          nextT = d + (blend(d, (id) => TREE_GAP[id][0]) + rnd() * blend(d, (id) => TREE_GAP[id][1])) / Math.min(density, 1.1);
          const species = pickSpecies(d, rnd());
          if (!nearGantry(d) && !nearLamp(d, 3) && !inView(d, s)) {
            const { x, z, p } = place(d, s, o + (rock[k][i] ? 1.0 + rnd() : 0.6 + rnd() * 1.4));
            const overhang = species === 'cherry' ? rnd() < 0.92 : (species === 'broadleaf' || species === 'maple') && !rock[k][i] && rnd() < 0.35;
            const scale = 0.85 + rnd() * 0.35, variant = Math.floor(rnd() * 3);
            if (free(x, z, 0.5)) Object.assign(push('treeNear', x, z, yawOut(p, s), scale, variant, s, d, -0.15), { species, overhang });
          }
        }
        if (d >= nextU) {
          nextU = d + (1.4 + rnd() * 2.2) / (density * blend(d, (id) => UNDER[id][0]));
          const { x, z, p } = place(d, s, o + (rock[k][i] ? 3.1 : 0.95) + rnd() * rnd() * 3.2); // on top of a rock face, not inside it
          track.project(x, z, undefined, proj);
          if (Math.abs(proj.lateral) > pts[proj.index].width / 2 + 0.6) {
            let v = 0, r = rnd();
            while (v < 3 && (r -= blend(d, (id) => UNDER[id][1][v])) >= 0) v++;
            if (v === 3 && !(sectionMix(d).bamboo > 0.05 || sectionMix(d).cedar > 0.05)) v = 1;
            push('undergrowth', x, z, yawOut(p, s) + rnd() * 6.283, 0.7 + rnd() * 0.7, v, s, d, -0.05);
          }
        }
      }
    }
  }
  return out;
}

const r3 = (v) => Math.round(v * 1000) / 1000;

function crosses(ax, az, bx, bz, w) {
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
  const sa = dx * (az - w.z1) - dz * (ax - w.x1);
  const sb = dx * (bz - w.z1) - dz * (bx - w.x1);
  if (sa * sb > 0) return false;
  const mx = bx - ax, mz = bz - az;
  const s1 = mx * (w.z1 - az) - mz * (w.x1 - ax);
  const s2 = mx * (w.z2 - az) - mz * (w.x2 - ax);
  return s1 * s2 <= 0;
}
