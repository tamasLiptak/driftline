// The named places of the pass, so that a corner looks like its name: stone lanterns, shrine, bell tower, waterfall and
// creek, rope bridge, tea house, village and rice terraces. planPlaces says what stands where (pure JS, deterministic),
// createPlaces builds it: one group per place with one mesh per material, hidden when it is far away. At dusk, night and in
// heavy rain the lamps glow: emissive paper, warm light baked into the vertices around each lamp and painted light pools.
import * as THREE from 'three';
import { seeded, smooth } from './noise.js';
import { bakeCells } from './instances.js';
import { matteMaterial } from './matte.js';
import { photo, flatStandIn, flatNormal } from './photos.js';
import { foliageMaterial } from './foliage.js';
import { WaterSheets, ribbon, createWater, sprayGeometry, poolMaterial } from './water.js';
import * as model from './placeModels.js';

/** @typedef {'lantern'|'gate'|'steps'|'shrine'|'bellTower'|'waterfall'|'creek'|'ropeBridge'|'teaHouse'|'paperLantern'|'house'|'terrace'} PlaceKind */

/** Things that hang over the road stay at least this high above it, m. */
export const CLEAR_HEIGHT = 5.5;
const WALL = 0.12;            // m kept behind the wall line
const LAMPS = [30, 50, 0.9];  // street lamps of the pass (scenery.js): first, spacing, m behind the wall

/**
 * @param {object} track contract Track (a pass)
 * @param {(x: number, z: number) => number} heightAt ground height, also beyond the bounds
 * @returns {{ kind: PlaceKind, group: string, x: number, y: number, z: number, yaw: number, scale: number, r: number,
 *   dist: number, side: number, spots?: [number, number][], sight?: number }[]}
 *   local +z of an item looks to the road. The footprint is the circle of radius r around the item or, for long and
 *   square things, around each of `spots` (see footprint). `sight`: trees leave a gap from the road this many m before it.
 */
export function planPlaces(track, heightAt) {
  const out = [], rnd = seeded(5501), near = [], proj = { dist: 0, lateral: 0, index: 0 }, runoff = track.def?.runoff ?? 1, pts = track.points;

  /** Is a circle behind the wall line of the nearest road part, with no wall inside it, and off the run-out? */
  const free = (x, z, r) => {
    const e = track.entrance;
    if (e && x > e.minX - 14 - r && x < e.maxX + 14 + r && z > e.minZ - 14 - r && z < e.maxZ + 14 + r) return false;
    track.wallsNear(x, z, r + WALL, near);
    if (near.some((w) => segmentDistance(x, z, w) < r + WALL * 0.5)) return false;
    track.project(x, z, undefined, proj);
    return Math.hypot(x - pts[proj.index].x, z - pts[proj.index].z) > pts[proj.index].width / 2 + runoff + r;
  };
  /**
   * Axes of a place: q metres from the road centre at `dist` along an axis that points away from the road, turned by `turn`
   * so that the front looks to the arriving driver; u metres to the side of it.
   */
  const axes = (dist, side, turn = 0) => {
    const p = track.pointAt(dist), c = Math.cos(turn), s = Math.sin(turn), ax = p.nx * side * c + p.tx * s, az = p.nz * side * c + p.tz * s, yaw = Math.atan2(-ax, -az);
    return { p, dist, side, yaw, at: (q, u = 0) => [p.x + ax * q + Math.cos(yaw) * u, p.z + az * q - Math.sin(yaw) * u] };
  };
  const push = (group, kind, a, q, u, o = {}) => {
    const [x, z] = a.at(q, u);
    const it = { kind, group, x, y: o.y ?? heightAt(x, z), z, yaw: a.yaw + (o.ry ?? 0), scale: o.scale ?? 1, r: o.r ?? 0.5, dist: a.dist, side: a.side, ...o };
    delete it.ry;
    out.push(it);
    return it;
  };
  /** Circles over a rectangle q0..q1, u0..u1. */
  const cover = (a, q0, q1, u0, u1) => {
    const r = Math.min(1.5, (q1 - q0) / 2, (u1 - u0) / 2), nq = Math.max(1, Math.ceil((q1 - q0 - 2 * r) / (1.5 * r)) + 1), nu = Math.max(1, Math.ceil((u1 - u0 - 2 * r) / (1.5 * r)) + 1), spots = [];
    for (let i = 0; i < nq; i++) for (let j = 0; j < nu; j++) spots.push(a.at(nq > 1 ? q0 + r + ((q1 - q0 - 2 * r) * i) / (nq - 1) : (q0 + q1) / 2, nu > 1 ? u0 + r + ((u1 - u0 - 2 * r) * j) / (nu - 1) : (u0 + u1) / 2));
    return { r, spots };
  };
  /** Highest ground under a rectangle. */
  const top = (a, q0, q1, u0, u1) => { let h = -Infinity; for (const q of [q0, (q0 + q1) / 2, q1]) for (const u of [u0, 0, u1]) { const [x, z] = a.at(q, u); h = Math.max(h, heightAt(x, z)); } return h; };

  // ---- stone lanterns: pairs along the cedar road, and the stepped rows of Stone lantern corner
  for (let d = 300; d < 760; d += 24 + rnd() * 22) {
    const lamp = ((d - LAMPS[0]) % LAMPS[1] + LAMPS[1]) % LAMPS[1];
    if (lamp < 2.5 || lamp > LAMPS[1] - 2.5) d += 5;
    if (d > 536 && d < 590) continue; // the shrine has its own
    for (const side of [1, -1]) {
      const a = axes(d, side), p = a.p, up = heightAt(p.x + p.nx * side * 13, p.z + p.nz * side * 13) > p.y;
      // On the mountain side they stand on a plinth, high enough to look over the rock face.
      const q = p.width / 2 + (up ? 5.1 : 2.3), [x, z] = a.at(q);
      if (!free(x, z, 0.5)) continue;
      const base = up ? Math.max(heightAt(x, z), p.y + 2.9) : heightAt(x, z);
      push('lanterns', 'lantern', a, q, 0, { y: base, plinth: up ? base - heightAt(x, z) : 0, scale: 0.92 + rnd() * 0.2, r: 0.5 });
    }
  }
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) {
    const a = axes(338 + i * 3.4 + row * 1.7, 1), q = 9.4 + row * 2.6, [x, z] = a.at(q), y = Math.max(heightAt(x, z), a.p.y + (row ? 0 : 2.7));
    push('lantern corner', 'lantern', a, q, 0, { y, plinth: y - heightAt(x, z), scale: 1.05 + ((i * 7 + row * 3) % 5) * 0.07, r: 0.55, sight: i === 3 && row === 1 ? 45 : 0 });
  }

  /** The village is built as two groups, few enough draw calls and still culled in halves. */
  const village = (dist) => (dist < 4562 ? 'upper village' : 'lower village');

  /** Landing over the rock face with a big gate, stairs with a row of gates, and a shrine hall on top. */
  const shrine = (group, dist, side, { turn, half, land, stairs, up, q0, gates, hall, width }) => {
    const a = axes(dist, side, turn), y0 = a.p.y + land, y1 = y0 + up, q1 = q0 + 4.6, qs = q1 - 1.2, q2 = qs + stairs, q3 = q2 + hall.deep, w = cover(a, qs, q2, -width / 2, width / 2), l = cover(a, q0, q1, -half, half);
    push(group, 'steps', a, qs, 0, { y: y0, width, length: stairs, rise: up, landing: { front: qs - q0, back: q1 - qs, half }, r: 1.5, spots: [...l.spots, ...w.spots], sight: 50 });
    push(group, 'gate', a, q0 + 1.5, 0, { y: y0, span: 4, h: 4.9, r: 0.4, spots: [a.at(q0 + 1.5, -2), a.at(q0 + 1.5, 2)] });
    for (let i = 0; i < gates; i++) {
      const t = (i + 0.7) / gates, q = qs + stairs * t, s = width / 2 + 0.12;
      push(group, 'gate', a, q, 0, { y: y0 + up * t, span: 2 * s, h: 3.5, r: 0.25, spots: [a.at(q, -s), a.at(q, s)] });
    }
    const h = cover(a, q2, q3, -hall.half, hall.half);
    push(group, 'shrine', a, (q2 + q3) / 2 + 0.5, 0, { y: y1, scale: hall.scale, base: { q0: (q3 - q2) / 2 + 0.5, q1: (q2 - q3) / 2 + 0.5, half: hall.half }, ...h, sight: 60 });
    for (const s of [1, -1]) {
      push(group, 'lantern', a, q0 + 0.9, s * (half - 1), { y: y0, plinth: 0, scale: 1.1, r: 0.5 });
      push(group, 'lantern', a, q2 + 0.9, s * (width / 2 + 1), { y: y1, plinth: 0, r: 0.5 });
    }
  };
  shrine('shrine', 568, -1, { turn: 0.32, half: 5, land: 3.9, stairs: 6.6, up: 4.3, q0: 8.6, gates: 4, width: 2.7, hall: { deep: 7.6, half: 5.2, scale: 0.86 } });
  shrine(village(4541), 4541, 1, { turn: 0.5, half: 4.4, land: 3.9, stairs: 15, up: 7.6, q0: 9.1, gates: 7, width: 3, hall: { deep: 6.6, half: 4.6, scale: 0.78 } });

  // ---- bell tower on a high stone base
  {
    const a = axes(886, -1, 0.3), y = a.p.y + 5;
    push('bell tower', 'bellTower', a, 11.9, 0, { y, base: { half: 3.4 }, ...cover(a, 8.5, 15.3, -3.4, 3.4), sight: 60 });
    for (const s of [1, -1]) push('bell tower', 'lantern', a, 9.3, s * 2.7, { y, plinth: 0, scale: 0.85, r: 0.4 });
  }

  // ---- waterfall on the mountain side, creek on the valley side
  {
    // The road bends around the rock, so its front steps back towards the ends.
    const a = axes(1664, -1), half = 13, bend = 2, spots = [];
    for (let u = -half + 1.5; u <= half - 1.4; u += 2) for (let q = 7.5 + bend * (u / half) ** 2; q < 20; q += 2) spots.push(a.at(q, u));
    push('waterfall', 'waterfall', a, 12, 0, { y: a.p.y, shape: { half, bend, front: 6.15, pool: 3.5, face: 1.4, lip: 11, back: -9 }, r: 1.5, spots, sight: 70 });
    const b = axes(1664, 1), line = [];
    for (let q = 10.4; q < 58; q += 1.2) { const u = 1.6 * Math.sin(q * 0.21) * smooth(10, 18, q), [x, z] = b.at(q, u); if (!free(x, z, 1.6)) break; line.push([x, z]); }
    push('creek', 'creek', b, 9.2, 0, { y: b.p.y, r: 1.4, spots: [b.at(9.2), ...line], line });
  }

  // ---- rope bridge from the road's edge to a rock with a shelter, over the falling slope
  {
    const p = track.pointAt(3550), c = Math.cos(0.4), s = Math.sin(0.4), out3 = p.width / 2 + 4.6, dx = p.tx * c - p.nx * s, dz = p.tz * c - p.nz * s, x = p.x - p.nx * out3, z = p.z - p.nz * out3, length = 27;
    const along = (t) => [x + dx * t, z + dz * t], spots = [];
    for (let t = -1.4; t <= length + 4; t += 1.4) spots.push(along(t));
    out.push({ kind: 'ropeBridge', group: 'rope bridge', x, y: p.y + 1.1, z, yaw: Math.atan2(-dx, -dz), scale: 1, r: 1.5, dist: 3550, side: -1, length, rise: 1.2, spots, sight: 45 });
  }

  // ---- tea house above a garden terrace
  {
    const a = axes(4021, -1, 0.26), y = a.p.y + 4, y1 = a.p.y + 6.9;
    push('tea house', 'teaHouse', a, 16, 0, { y: y1, base: { front: 4.1, back: -4, half: 6.2 }, garden: { front: 7.9, back: 4, half: 6.4, y: y - y1 }, ...cover(a, 7.6, 20, -6.3, 6.3), sight: 65 });
    push('tea house', 'lantern', a, 8.6, 5.2, { y, plinth: 0, r: 0.5 });
  }

  // ---- village houses: on the falling side level with the road, on the rising side on a stone base above the rock
  const HOUSES = [
    [4404, -1, { w: 7.3, floors: 2, front: 'sdls' }], [4437, -1, { w: 9.1, front: 'lsdsb', turn: 0.12 }], [4449, -1, { w: 5.5, floors: 2, front: 'sdl', wall: 'ochre', turn: 0.1 }], [4487, -1, { w: 7.3, front: 'bdsl' }],
    [4508, -1, { w: 7.3, floors: 2, front: 'lsds', hip: 0.5 }], [4478, 1, { w: 7.3, front: 'ssdl', floors: 2 }], [4576, 1, { w: 7.3, front: 'sdls', wall: 'ochre' }], [4590, -1, { w: 9.1, front: 'bsdsl', hip: 0.5 }],
    [4604, 1, { w: 9.1, front: 'lsdss', floors: 2 }], [4712, -1, { w: 7.3, front: 'sdlb', floors: 2 }], [4738, -1, { w: 7.3, front: 'lsds' }], [4768, 1, { w: 9.1, front: 'sldss', floors: 2, turn: 0.2 }], [4784, 1, { w: 7.3, front: 'sdls', wall: 'ochre', hip: 0.5, turn: 0.1 }], [4818, -1, { w: 7.3, front: 'dsls', floors: 2 }],
  ];
  HOUSES.forEach(([dist, side, o]) => {
    const turn = o.turn ?? 0, a = axes(dist, side, turn), up = heightAt(...a.at(13)) > a.p.y, half = o.w / 2 + 1.1, deep = 8.4, q0 = (a.p.width / 2 + 1.4 + half * Math.sin(turn)) / Math.cos(turn) + (up ? 2.6 : 0);
    const y = up ? top(a, q0, q0 + deep, -half, half) - 0.35 : Math.max(a.p.y, heightAt(...a.at(q0 + 1, half)), heightAt(...a.at(q0 + 1, -half))) + 0.1, c = cover(a, q0, q0 + deep, -half, half);
    if (c.spots.every(([x, z]) => free(x, z, c.r))) push(village(dist), 'house', a, q0 + 4.6, 0, { y, w: o.w, floors: o.floors ?? 1, front: o.front, wall: o.wall ?? 'plaster', hip: o.hip ?? 0, base: { front: 4.6, back: 4.6 - deep, half }, ...c, sight: up ? 40 : 30 });
  });

  // ---- paper lanterns over the village road
  const houses = out.filter((it) => it.kind === 'house' || (it.kind === 'steps' && it.dist > 4000)).flatMap(footprint);
  for (let d = 4396; d < 4836; d += 25 + rnd() * 9) {
    const lamp = (d - LAMPS[0]) % LAMPS[1];
    if (lamp < 3 || lamp > LAMPS[1] - 3) d += 6;
    // The posts stand between the houses: go on along the road until there is room for both.
    let a, half, foot;
    for (let tries = 0; tries < 12; tries++, d += 1.5) {
      a = axes(d, 1); half = a.p.width / 2 + 2.05; foot = [a.at(-half), a.at(half)];
      if (foot.every(([x, z]) => free(x, z, 0.12) && !houses.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.5))) break;
      foot = null;
    }
    if (!foot) continue;
    // Local x runs across the road.
    push(village(d), 'paperLantern', a, 0, 0, { y: a.p.y + CLEAR_HEIGHT + 0.15, yaw: Math.atan2(-a.p.nz, a.p.nx), span: 2 * half, sag: 0.55, foot: foot.map(([x, z]) => heightAt(x, z)), r: 0.12, spots: foot });
  }

  // ---- rice terraces: level fields behind stone walls, stepping down from the road at Rice fields
  for (let i = 0; i < 4; i++) for (let row = 0; row < 4; row++) {
    const d0 = 4612 + i * 22, a = axes(d0 + 11, -1), deep = 6.6, q0 = a.p.width / 2 + 1.9 + row * (deep + 0.3), hw = 11 + (row + 1) * 0.55, c = cover(a, q0, q0 + deep, -hw, hw);
    if (!c.spots.every(([x, z]) => free(x, z, c.r))) continue;
    const y = row ? top(a, q0 + 0.6, q0 + deep, -hw, hw) + 0.12 : track.pointAt(d0 + 22).y - 0.12;
    push(village(d0), 'terrace', a, q0 + deep / 2, 0, { y, half: hw, deep, ...c, sight: row ? 0 : 45 });
  }
  return out;
}

/** Circles { x, z, r } an item stands on. */
export const footprint = (it) => (it.spots ? it.spots.map(([x, z]) => ({ x, z, r: it.r })) : [{ x: it.x, z: it.z, r: it.r }]);

function segmentDistance(x, z, w) {
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1, t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - w.x1 - dx * t, z - w.z1 - dz * t);
}

const MARGIN = 1.6; // m around a footprint that stays free of trees and rocks

/**
 * Where trees, rocks, wall panels, bushes and poles stay away: the footprints, and the view from the road onto a place.
 * @returns {(x: number, z: number) => boolean}
 */
export function keepFree(track, plan) {
  const CELL = 8, cells = new Map(), views = [];
  const add = (x, z, r) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const key = i * 10007 + j; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(x, z, r);
    }
  };
  for (const it of plan) {
    for (const c of footprint(it)) add(c.x, c.z, c.r + (it.kind === 'lantern' || it.kind === 'paperLantern' ? 0.9 : MARGIN));
    // A strip from the driver's eye to the place, as wide as the place at its end; crowns reach about 3 m into it.
    if (it.sight) for (let back = 14; back <= it.sight; back += 12) {
      const p = track.pointAt(Math.max(0, it.dist - back)), wide = Math.min(8, Math.max(...footprint(it).map((c) => Math.hypot(c.x - it.x, c.z - it.z) + c.r)) * 0.8);
      views.push([p.x, p.z, it.x - p.x, it.z - p.z, wide]);
    }
  }
  return (x, z) => {
    const near = cells.get(Math.floor(x / CELL) * 10007 + Math.floor(z / CELL));
    if (near) for (let i = 0; i < near.length; i += 3) if ((near[i] - x) ** 2 + (near[i + 1] - z) ** 2 < near[i + 2] ** 2) return true;
    for (const [ax, az, dx, dz, wide] of views) {
      const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      if (t > 0 && t < 1.02 && Math.hypot(x - ax - dx * t, z - az - dz * t) < 2.6 + wide * t) return true;
    }
    return false;
  };
}

// ---- building ----------------------------------------------------------------------------------------------------------

/** Lambert surface with the light of nearby lamps baked per vertex (aGlow); glow map colours are tinted by the vertex colour. */
function surface(params, lit, key) {
  const m = matteMaterial(params, lit ? (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', `
      #ifdef USE_EMISSIVEMAP
        totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).rgb * vColor;
      #endif
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.52, 0.2) * vGlow;`);
  } : undefined, `place-${key}${lit ? '-lit' : ''}`);
  m.vertexColors = true;
  return m;
}

/** What to build for each kind; `k` stands in the axes of the item (Kit.frame). */
const BUILD = {
  lantern: (k, it) => model.lantern(k, { plinth: it.plinth / it.scale }),
  gate: (k, it) => model.gate(k, it),
  steps(k, it) {
    const l = it.landing;
    model.masonry(k, -l.half, l.half, -l.back, l.front);
    model.steps(k, it);
    for (const s of [1, -1]) model.stoneFence(k, [s * l.half, l.front - 0.15], [s * 2.6, l.front - 0.15]);
  },
  shrine(k, it) {
    const b = it.base, f = 1 / it.scale;
    model.masonry(k, -b.half * f, b.half * f, b.q1 * f, b.q0 * f);
    model.shrine(k, it);
  },
  bellTower(k, it) {
    const h = it.base.half;
    model.masonry(k, -h, h, -h, h, { lean: 0.16 });
    model.bellTower(k);
    for (const [a, b] of [[[-h, h], [h, h]], [[-h, -h], [-h, h]], [[h, h], [h, -h]]]) model.stoneFence(k, a, b);
  },
  teaHouse(k, it) {
    const b = it.base, g = it.garden;
    model.masonry(k, -g.half, g.half, g.back, g.front, { y: g.y, topColor: model.PAINT.mossy });
    model.masonry(k, -b.half, b.half, b.back, b.front);
    model.teaHouse(k, {});
    model.umbrella(k, -4.3, g.y, 6.4, 0.2); model.umbrella(k, 0.4, g.y, 6.6, -0.1);
    model.bambooFence(k, [-g.half, g.front - 0.2], [g.half, g.front - 0.2], g.y);
    for (let i = 0; i < 9; i++) k.plant(i % 3 ? 'bush' : 'fern', -g.half + 0.8 + i * 1.5, g.y, 4.6 + (i % 2) * 0.4, 1.3, 0.9, new THREE.Color(0.8, 0.9, 0.7), 4);
  },
  house(k, it) {
    const b = it.base;
    model.masonry(k, -b.half, b.half, b.back, b.front);
    model.house(k, it);
    for (const s of [1, -1]) k.plant('bush', s * (b.half - 0.6), 0, b.front - 0.7, 1.2, 1, new THREE.Color(0.8, 0.9, 0.7), 4);
  },
  paperLantern: (k, it) => model.lanternString(k, { span: it.span, y0: it.sag + 0.75, sag: it.sag, foot: it.foot.map((y) => y - it.y), floor: -CLEAR_HEIGHT - 0.15 }),
  ropeBridge(k, it) {
    model.masonry(k, -1.5, 1.5, 0, 2.6, { y: 0 });
    model.ropeBridge(k, it);
    // The far end: a rock tower that carries the shelter.
    const end = -it.length - 2.4;
    model.masonry(k, -2.3, 2.3, end - 2.3, end + 2.4, { y: it.rise, lean: 0.2 });
    k.frame({ ...it, ...at(k, 0, it.rise, end) }); model.shelter(k); k.frame(it);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28, x = Math.cos(a) * 3.1, z = end + Math.sin(a) * 3.1; model.boulder(k, x, k.ground(x, z) + 0.4, z, 1.2 + k.rnd() * 1.1, new THREE.Color(0.7, 0.75, 0.7)); }
  },
};
const at = (k, x, y, z) => { const w = k.world(x, y, z); return { x: w.x, y: w.y, z: w.z }; };

/** Waterfall, creek and rice fields also have water; `wet` collects the sheets and spray sources of the group. */
const WET = {
  waterfall(k, it, wet, quality) {
    const s = it.shape, put = (x, y, z, white, speed, t) => ({ ...at(k, x, y, z), s: x, t, white, speed });
    const rock = model.cliff(k, s, quality), skew = model.faceSkew;
    // Upper stream over the lip, then the free fall, a little wider at the foot.
    const lip = s.face - 0.7, fall = s.lip - s.pool;
    wet.sheets.grid(10, 16, (u, v) => {
      const x = (u - 0.5) * (3 + v * 0.8), t = Math.max(0, v - 0.2) / 0.8;
      if (v < 0.2) return put(x, s.lip + 0.12, lip - 2.4 * (1 - v / 0.2) + skew(x), 0.25, 2.5, v * 12);
      return put(x, s.lip + 0.1 - fall * t * t * 0.4 - fall * t * 0.6, lip + 0.35 + 0.95 * Math.sqrt(t) + skew(x), 0.45 + 0.5 * Math.min(1, t * 3), 5.5, 2.4 + t * fall);
    });
    // Thin side strand on the rock.
    wet.sheets.grid(3, 10, (u, v) => { const x = 2.6 + (u - 0.5) * 0.7 + Math.sin(v * 5) * 0.15; return put(x, s.lip - 0.8 - (fall - 0.8) * v, lip + 1.0 + 0.5 * v + skew(x), 0.55, 5, v * fall); });
    // Pool, then the small lower fall over the rock face into the gutter.
    wet.sheets.grid(8, 5, (u, v) => { const wide = 6.2 - 2.4 * v; return put((u - 0.5) * wide, s.pool + 0.02, s.face - 0.3 + skew((u - 0.5) * wide) * (1 - v) + (s.front - s.face - 0.3) * v, 0.55 * (1 - v) ** 2 + 0.05, 0.7, v * 4); });
    wet.sheets.grid(8, 12, (u, v) => { const x = (u - 0.5) * (3.6 - 0.8 * v), y = (s.pool + 0.04) * (1 - v ** 1.5) + 0.12 * v; return put(x, y, s.front - 0.6 + 1.4 * Math.sqrt(v), 0.35 + 0.5 * v, 3.2, v * 4); });
    for (const [y, z, spread, rise, size] of [[s.pool, s.face + 0.7, 3.6, 1.5, 1.25], [0.2, s.front + 0.6, 2.6, 0.5, 0.55]]) wet.spray.push({ ...at(k, 0, y, z), spread, rise, size, ax: Math.abs(Math.cos(it.yaw)) + 0.15, az: Math.abs(Math.sin(it.yaw)) + 0.15 });
    const dark = new THREE.Color(0.45, 0.5, 0.48), dry = new THREE.Color(0.95, 0.98, 0.88);
    for (const [x, y, z, r] of [[-3.0, s.pool, s.front - 1.3, 0.9], [3.1, s.pool, s.front - 1.2, 0.75], [-1.6, s.pool - 0.1, s.front - 0.9, 0.42], [1.9, s.pool - 0.1, s.front - 0.85, 0.36], [0.5, s.pool - 0.15, s.front - 0.95, 0.3], [-3.3, s.pool + 0.2, s.face + 2.6, 0.9], [0.4, s.lip - 0.1, lip - 1.6, 0.45]]) model.boulder(k, x, y, z, r, dark);
    for (let i = 0; i < 9; i++) { const x = (i / 8 - 0.5) * 2 * (s.half - 1), z = s.front - s.bend * (x / s.half) ** 2 - 1.5 - k.rnd() * 2; if (Math.abs(x) > 5) model.boulder(k, x, k.ground(x, z) + 1 + k.rnd(), z, 0.9 + k.rnd() * 1.1, dry); }
    // Ferns and grass in the ledges.
    for (let i = 0; i < 70; i++) { const [x, y, z] = rock((k.rnd() < 0.5 ? -1 : 1) * (2.7 + k.rnd() * 8.5), k.rnd() < 0.35 ? 0.2 + k.rnd() * 0.15 : 0.35 + k.rnd() * 0.5); k.plant(k.rnd() < 0.6 ? 'fern' : 'grass', x, y - 0.12, z + 0.1, 0.8 + k.rnd() * 0.5, 0.6 + k.rnd() * 0.3, new THREE.Color(0.75, 0.85, 0.65), 3); }
  },
  creek(k, it, wet) {
    // Culvert head: the stream comes out from under the road.
    const y = -0.35, face = -1.35;
    k.box('stone', 3.6, 3.4, 1.5, 0, y - 3.4, face + 0.75, model.PAINT.white); k.box('granite', 3.9, 0.22, 1.75, 0, y, face + 0.75, model.PAINT.stone);
    k.post('wood', 0.75, 0.75, 0.12, 0, y - 1.35, face + 0.04, model.PAINT.black, { seg: 18, rx: -Math.PI / 2 });
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; k.box('granite', 0.3, 0.3, 0.2, Math.cos(a) * 0.9, y - 1.35 + Math.sin(a) * 0.9 - 0.15, face - 0.06, model.PAINT.stone, { rz: a - Math.PI / 2 }); }
    const line = it.line, mouth = at(k, 0, y - 1.75, face - 0.05), pts = [{ ...mouth, w: 1.1, white: 0.5, speed: 2.5 }, { ...at(k, 0, y - 1.95, face - 0.45), w: 1.2, white: 0.8, speed: 3 }];
    let last = pts[1].y;
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i], steep = i % 4 === 3; // small steps between flatter pools
      last = Math.min(last - 0.05, k.heightAt(x, z) + (steep ? 0.12 : 0.3)); last = Math.max(last, k.heightAt(x, z) + 0.08);
      pts.push({ x, y: last, z, w: 1.5 + 0.5 * Math.sin(i * 1.3), white: steep ? 0.7 : 0.25, speed: steep ? 2.6 : 1.7 });
    }
    ribbon(wet.sheets, pts, 4);
    k.frame({ x: 0, y: 0, z: 0 });
    line.forEach(([x, z], i) => { const [nx, nz] = line[Math.min(i + 1, line.length - 1)], [px, pz] = line[Math.max(0, i - 1)], l = Math.hypot(nx - px, nz - pz) || 1; for (const s of [1, -1]) { if (k.rnd() < 0.2) continue; const o = s * (1 + k.rnd() * 0.5), X = x + ((nz - pz) / l) * o, Z = z - ((nx - px) / l) * o; model.boulder(k, X, k.heightAt(X, Z) + 0.05, Z, 0.35 + k.rnd() * 0.45, new THREE.Color(0.55, 0.62, 0.56)); } });
  },
  terrace(k, it, wet, quality) {
    const { half, deep } = it, z1 = deep / 2, bund = 0.3;
    model.masonry(k, -half, half, -z1, z1, { cap: false, topColor: new THREE.Color(0.1, 0.075, 0.05), lean: 0.14 });
    for (const [a, b] of [[[-half, z1], [half, z1]], [[half, z1], [half, -z1]], [[half, -z1], [-half, -z1]], [[-half, -z1], [-half, z1]]]) k.bar('plaster', [a[0], 0.06, a[1]], [b[0], 0.06, b[1]], 0.5, 0.26, new THREE.Color(0.1, 0.13, 0.045));
    wet.sheets.grid(1, 1, (u, v) => { const x = (u - 0.5) * 2 * (half - bund), z = (v - 0.5) * 2 * (z1 - bund); return { ...at(k, x, 0.1, z), s: x, t: z + 20, white: 0, speed: 0 }; }, false);
    // Rows of young rice: one card per clump, each turned a little out of the row.
    const gap = quality === 'low' ? 0.8 : (quality === 'high' || quality === 'ultra') ? 0.4 : 0.5, green = [new THREE.Color(1.25, 1.4, 0.6), new THREE.Color(1.1, 1.3, 0.5), new THREE.Color(1.4, 1.5, 0.75)];
    for (let z = -z1 + 0.6; z < z1 - 0.4; z += 0.5) for (let x = -half + 0.6; x < half - 0.4; x += gap) k.plant('grass', x, 0.04, z + (k.rnd() - 0.5) * 0.12, 0.62, 0.42 + k.rnd() * 0.14, green[Math.floor(k.rnd() * 3)], 1, (k.rnd() - 0.5) * 1.5);
    for (let i = 0; i < half * 2; i++) k.plant('grass', -half + i + k.rnd(), 0.05, z1 + (k.rnd() - 0.5) * 0.2, 0.7, 0.45, green[1], 2);
  },
};

/** Light that reaches a vertex from the lamps of its place, stored as aGlow. */
function bakeGlow(mesh, lamps) {
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, glow = new Float32Array(p.count);
  for (const l of lamps) {
    const R = l.r;
    for (let i = 0; i < p.count; i++) {
      const dx = l.x - p.getX(i), dy = l.y - p.getY(i), dz = l.z - p.getZ(i);
      if (dx > R || dx < -R || dz > R || dz < -R || dy > R || dy < -R) continue;
      const d2 = dx * dx + dy * dy + dz * dz; if (d2 > R * R) continue;
      const d = Math.sqrt(d2), face = Math.max(0, (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / (d + 0.01)), fade = 1 - d2 / (R * R);
      glow[i] += (l.power * (0.2 + 0.8 * face) * fade * fade * 2.6) / (1 + d2 * 0.35);
    }
  }
  mesh.geometry.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
}

/** Discs around the lamps, 6 x 6 cells each: on a masonry top cut off at its edge, elsewhere following the ground. */
function poolGeometry(lamps, heightAt) {
  const pos = [], uv = [], power = [], idx = [], N = 6, p = new THREE.Vector3();
  for (const l of lamps) {
    if (l.floor === null) continue;
    const r = Math.min(4.2, l.r * 0.55), o = pos.length / 3;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      p.set(l.x + ((i / N) * 2 - 1) * r, l.floor, l.z + ((j / N) * 2 - 1) * r);
      if (l.deck) { const d = l.deck; p.applyMatrix4(d.inv); p.set(Math.max(d.x0, Math.min(d.x1, p.x)), d.y, Math.max(d.z0, Math.min(d.z1, p.z))).applyMatrix4(d.m); } else p.y = heightAt(p.x, p.z);
      pos.push(p.x, p.y + (l.deck ? 0.03 : 0.07), p.z); uv.push((p.x - l.x) / r, (p.z - l.z) / r); power.push(l.power);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = o + j * (N + 1) + i, c = a + N + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aPower', new THREE.Float32BufferAttribute(power, 1));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

/**
 * Build the places of a pass. Call it before the forest and the roadside: they ask `taken` where to leave room.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {{ heightAt(x: number, z: number): number }} terrain
 * @param {'low'|'medium'|'high'} quality
 * @param {object} mood Mood (moods.js)
 */
export function createPlaces(scene, track, terrain, quality, mood = {}) {
  const root = new THREE.Group(), trash = [], groups = new Map(), lit = !!mood.headlights, heightAt = terrain.heightAt;
  root.name = 'places';
  const keep = (x) => { trash.push(x); return x; };
  const plan = planPlaces(track, heightAt);
  const { map, glow } = model.timberAtlas(), texture = (c) => { const t = keep(new THREE.CanvasTexture(c)); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const relief = (key, css) => ({ map: photo(key, { standIn: flatStandIn(css) }), ...(quality !== 'low' && { normalMap: photo(key, { normal: true, standIn: flatNormal }) }) });
  const materials = {
    timber: keep(surface({ map: texture(map), ...(lit && { emissiveMap: texture(glow), emissive: new THREE.Color(3.2, 2.0, 0.9) }) }, lit, 'timber')),
    roof: keep(surface(relief('roof', '#6c7074'), lit, 'photo')),
    stone: keep(surface(relief('stoneWall', '#77766e'), lit, 'photo')),
    rock: keep(surface(relief('mossRock', '#5d6150'), lit, 'photo')),
    plant: keep(foliageMaterial({ leaf: [0.95, 1, 0.85], through: 0.45 })),
  };
  materials.plant.vertexColors = true;
  const water = keep(createWater(mood)), pool = lit ? keep(poolMaterial()) : null, far = (mood.fog?.far ?? 900) * 0.85;
  const cast = quality !== 'low' && (mood.sunIntensity ?? 0) > 1.4;

  for (const it of plan) {
    // The lanterns along the road are spread out: one group per 120 m.
    const name = it.group === 'lanterns' ? `lanterns ${Math.floor(it.dist / 120)}` : it.group;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(it);
  }
  const shown = [], lamps = [];
  for (const [name, items] of groups) {
    const k = new model.Kit(heightAt, 77 + name.length * 13 + Math.round(items[0].dist)), wet = { sheets: new WaterSheets(), spray: [] }, group = new THREE.Group();
    group.name = name;
    for (const it of items) { k.frame(it); if (WET[it.kind]) WET[it.kind](k, it, wet, quality); else BUILD[it.kind](k, it); }
    for (const [set, pieces] of Object.entries(k.sets)) {
      if (!pieces.length) continue;
      const baked = keep(bakeCells(group, materials[set], pieces, { cell: 1e5, order: set === 'plant' ? 2 : -2 }));
      for (const mesh of baked.meshes) {
        mesh.castShadow = cast && set !== 'plant'; mesh.receiveShadow = true;
        if (lit && set !== 'plant') bakeGlow(mesh, k.lamps);
      }
    }
    const add = (geometry, material, order) => { if (!geometry) return; const m = new THREE.Mesh(keep(geometry), material); m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); };
    add(wet.sheets.geometry(), water.water, 3);
    if (wet.spray.length) add(sprayGeometry(wet.spray, quality === 'low' ? 14 : 34, k.rnd), water.spray, 5);
    if (lit) add(poolGeometry(k.lamps, heightAt), pool, 4);
    if (lit) for (const { x, y, z, power } of k.lamps) lamps.push({ x, y, z, power });
    k.dispose();
    root.add(group);
    const box = new THREE.Box3().setFromObject(group), c = box.getCenter(new THREE.Vector3()), r = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
    shown.push({ group, x: c.x, z: c.z, at: r + Math.min(far, items.every((it) => it.kind === 'lantern') ? 160 : 290) });
  }
  scene.add(root);
  return {
    plan,
    /** Lit lanterns and door lamps, world space (js/fx/air.js). */
    lamps,
    /** Water that can be heard, world space (js/audio/nature.js): the waterfall as one point, the creek as its line. */
    water: plan.filter((it) => it.kind === 'waterfall' || it.kind === 'creek').map((it) => ({
      kind: it.kind,
      points: it.line ? [{ x: it.x, y: it.y - 1.5, z: it.z }, ...it.line.map(([x, z]) => ({ x, y: heightAt(x, z), z }))] : [{ x: it.x, y: it.y + it.shape.pool, z: it.z }],
    })),
    taken: keepFree(track, plan),
    /** Clock of the moving water, s. */
    get waterTime() { return water.time.value; },
    /** Runs every frame: moves the water (dt = 0 holds it) and hides places far from the focus. */
    update(dt, focus) {
      water.update(dt);
      if (!focus) return;
      for (let i = 0; i < shown.length; i++) { const s = shown[i], dx = s.x - focus.x, dz = s.z - focus.z; s.group.visible = dx * dx + dz * dz < s.at * s.at; }
    },
    dispose() { scene.remove(root); for (const t of trash) t.dispose(); },
  };
}
