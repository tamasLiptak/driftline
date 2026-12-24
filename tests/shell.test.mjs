// The body builder (js/car/shell.js): stations, creases and wheel arch lips. A design without them must stay as it was.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const THREE = await import('three');
const { Body } = await import('../js/car/shell.js');

const V = () => new THREE.Vector3(), DEG = 180 / Math.PI;
const hashOf = (parts) => {
  const h = createHash('sha1');
  for (const g of parts) {
    for (const a of [g.attributes.position, g.attributes.normal, g.attributes.uv]) h.update(new Uint8Array(new Float32Array(a.array).buffer));
    h.update(new Uint8Array(new Uint32Array(g.index.array).buffer));
  }
  return h.digest('hex');
};

/** Developer design: the shape of the old Raijin with every new field. It must not depend on the real car, which will change. */
const SMOOTH = [[0.18, 0.05], [0.26, 0.02], [0.4, 0.012], [0.6, 0.004], [0.7, 0], [0.8, 0.012], [0.98, 0.045]];
const BASE = {
  halfWidth: 0.89, axle: 1.33, wheelY: 0.32, arch: 0.385, sill: 0.195,
  outline: [[0, 2.215], [0.42, 2.205], [0.66, 2.165], [0.79, 2.07], [0.848, 1.88], [0.866, 1.45], [0.872, 0.6], [0.874, -0.2], [0.88, -1.2], [0.872, -1.8], [0.845, -2.12], [0.745, -2.275], [0.44, -2.325], [0, -2.335]],
  topY: [[-2.335, 0.955], [-2.15, 0.984], [-1.7, 0.984], [-1.0, 0.958], [0, 0.93], [0.6, 0.926], [0.82, 0.918], [1.5, 0.858], [2.0, 0.782], [2.215, 0.742]],
  crown: 0.022, shoulder: [0.032, 0.024, 0.022], side: SMOOTH,
  front: [[0.18, 0.075], [0.21, 0.03], [0.25, 0.006], [0.5, 0], [0.69, 0.05], [0.75, 0.066]],
  rear: [[0.18, 0.12], [0.24, 0.03], [0.29, 0.004], [0.6, 0], [0.88, 0.052], [0.97, 0.066]],
  flare: [0.045, 0.055], flareWidth: 0.12,
};
const DOOR = [[0.18, 0.05], [0.26, 0.028], [0.4, 0.03], [0.6, 0.018], [0.7, 0.004], [0.8, 0.016], [0.98, 0.045]];
const DEV = {
  ...BASE,
  stations: [{ z: -1.6, side: SMOOTH }, { z: 0, side: DOOR }, { z: 1.5, side: SMOOTH }],
  creases: [
    { name: 'waist', on: 'flank', line: [[-2.1, 0.8], [0, 0.765], [1.9, 0.74]], depth: 0.006, sharp: 1, width: 0.07 },
    { name: 'door', on: 'flank', line: [[-0.75, 0.42], [0.8, 0.36]], depth: 0.008, sharp: 1, width: [0.09, 0.02] },
    { name: 'bonnet', on: 'top', line: [[0.7, 0.42], [2.05, 0.34]], depth: 0.012, sharp: 1, width: [0.16, 0.05] },
  ],
  archLip: { width: 0.012, turn: 0.022 },
  cuts: [
    { name: 'mouth', centre: true, round: 0.03, pts: [[0, 0.25], [0.33, 0.25], [0.385, 0.458], [0, 0.462]] },
    { name: 'lamp', rear: true, c: [0.655, 0.78], r: 0.08 },
  ],
};
const crease = (b, name) => b.creases.find((c) => c.name === name);

/** All triangles as [a, b, c] with { p, n } corners. */
function* triangles(g) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index;
  for (let t = 0; t < ix.count; t += 3) yield [0, 1, 2].map((e) => { const i = ix.getX(t + e); return { i, p: V().fromBufferAttribute(p, i), n: V().fromBufferAttribute(n, i) }; });
}
/** Edges used by one triangle only, over all parts together. */
function openEdges(parts) {
  const key = (v) => v.p.toArray().map((x) => x.toFixed(5)).join(' '), seen = new Map();
  for (const g of parts) for (const tri of triangles(g)) {
    const k = tri.map(key);
    if (new Set(k).size < 3) continue; // no area
    for (let e = 0; e < 3; e++) { const id = [k[e], k[(e + 1) % 3]].sort().join('|'); seen.set(id, (seen.get(id) ?? 0) + 1); }
  }
  return [...seen].filter(([, n]) => n !== 1 ? n > 2 : true).map(([id, n]) => ({ n, ends: id.split('|').map((v) => v.split(' ').map(Number)) }));
}

// ---- nothing changes for a design without the new fields
// The first body of the Brawler, as the game had it on 2026-12-23, and the body the builder made of it then.
const bump = (v, a, b) => { const t = Math.min(1, Math.max(0, (b - v) / (b - a))); return t * t * (3 - 2 * t); };
const OLD = {
  halfWidth: 0.96, axle: 1.36, wheelY: 0.34, arch: 0.42, sill: 0.2, tireWidth: 0.27,
  outline: [[0, 2.34], [0.42, 2.33], [0.7, 2.285], [0.85, 2.17], [0.91, 1.88], [0.932, 1.36], [0.912, 0.5], [0.908, 0], [0.932, -0.8], [0.955, -1.36], [0.938, -1.9], [0.9, -2.2], [0.8, -2.375], [0.46, -2.445], [0, -2.46]],
  topY: [[-2.46, 0.972], [-2.3, 1.004], [-1.75, 1.028], [-1.35, 1.018], [-0.8, 0.972], [-0.2, 0.948], [0.5, 0.948], [0.75, 0.943], [1.5, 0.905], [2.1, 0.842], [2.34, 0.785]],
  crown: 0.035, shoulder: [0.075, 0.05, 0.03],
  relief: (x, z) => 0.04 * bump(x, 0.2, 0.36) * bump(Math.abs(z - 1.35), 0.5, 1.0),
  side: [[0.18, 0.075], [0.28, 0.03], [0.4, 0.02], [0.55, 0.027], [0.68, 0.012], [0.735, 0], [0.76, 0.002], [0.8, 0.012], [0.9, 0.038], [1.02, 0.08]],
  front: [[0.18, 0.12], [0.22, 0.035], [0.28, 0.016], [0.39, 0.012], [0.42, 0], [0.5, 0], [0.525, 0.012], [0.55, 0.03], [0.68, 0.016], [0.7, 0.004], [0.74, 0], [0.8, 0.02]],
  rear: [[0.18, 0.12], [0.26, 0.03], [0.36, 0.004], [0.5, 0], [0.63, 0.004], [0.68, 0.014], [0.71, 0.034], [0.86, 0.026], [0.885, 0.006], [0.92, 0], [1.0, 0.012]],
  flare: [0.06, 0.07], flareWidth: 0.14, fineCorners: true,
  cuts: [
    { name: 'grille', centre: true, round: 0.035, pts: [[0, 0.548], [0.855, 0.556], [0.84, 0.692], [0, 0.7]] },
    { name: 'chin', centre: true, round: 0.03, pts: [[0, 0.25], [0.6, 0.25], [0.54, 0.376], [0, 0.376]] },
    { name: 'duct', round: 0.018, pts: [[0.7, 0.262], [0.93, 0.272], [0.91, 0.366], [0.67, 0.366]] },
    { name: 'band', rear: true, centre: true, round: 0.03, pts: [[0, 0.708], [0.91, 0.712], [0.895, 0.864], [0, 0.868]] },
    { name: 'plate', rear: true, centre: true, round: 0.02, pts: [[0, 0.484], [0.245, 0.484], [0.225, 0.628], [0, 0.628]] },
    { name: 'valance', rear: true, centre: true, round: 0.025, pts: [[0, 0.214], [0.74, 0.222], [0.64, 0.372], [0, 0.372]] },
  ],
};
const PINNED = { skin: '8f9c24ad9e11e7f60b8427fff94ba45ce218d3a5', rest: '938e2e23dcdf655e7425104d09bbe2c165673825' };

test('a design without stations, creases and lips gives exactly the body it gave before', () => {
  const b = new Body(OLD), parts = [];
  assert.equal(hashOf(b.skin()), PINNED.skin, 'skin');
  parts.push(...b.liners(0.6));
  for (const c of OLD.cuts) parts.push(b.loft(c, [[1, 0], [0.9, -0.05]]), b.loft(c, [[1, 0], [0.5, 0.002]], { smooth: true }));
  parts.push(b.patch([[1.9, 0.4], [2.4, 0.4], [2.4, 0.6], [1.9, 0.6]], 0.003), b.sweep(1.9, 3.5, [[0, 0.2], [0.03, 0.2], [0.03, 0.24], [0, 0.24]], { taper: 0.1 }));
  assert.equal(hashOf(parts), PINNED.rest, 'liners, lofts, patch, sweep');
});

// ---- stations
test('stations: each one is met at its z, in between there is no step in position or slope', () => {
  const b = new Body({ ...BASE, flare: [0, 0], stations: DEV.stations }), L = b.outline.length;
  const skinX = (z, y) => b.flank(z, y, 0, V()).x;
  const flat = (side) => new Body({ ...BASE, flare: [0, 0], stations: [{ z: 0, side }] });
  for (const y of [0.3, 0.42, 0.62]) {
    for (const { z, side } of DEV.stations) assert.ok(Math.abs(skinX(z, y) - flat(side).flank(z, y, 0, V()).x) < 1e-4, `station ${z} at ${y}`);
    // Seen along the car: the position moves less than the slope allows, and the slope itself does not jump.
    const h = 0.004, s0 = b.outline.sAtZ(1.75), s1 = b.outline.sAtZ(-1.75);
    let last = null;
    for (let s = s0; s < s1; s += h) {
      const k = b.inset(b.outline.at(s, { x: 0, z: 0, nx: 0, nz: 0 }), y), n = b.wallNormal(s, y, V());
      if (last) { assert.ok(Math.abs(k - last.k) < 0.0004, `step at s ${s}`); assert.ok(n.angleTo(last.n) * DEG < 0.5, `slope step of ${n.angleTo(last.n) * DEG} degrees at s ${s}`); }
      last = { k, n };
    }
  }
  assert.ok(L > 5);
});

test('stations in the wrong order are refused', () => {
  assert.throws(() => new Body({ ...BASE, stations: [{ z: 1, side: SMOOTH }, { z: 0, side: SMOOTH }] }), /stations.*sorted by z/);
});

// ---- creases
/** Slope of the swell just beside the line, in metres per metre. */
const slope = (c, w) => 2 * c.depth / w * (1 - c.e / w);

test('a sharp crease folds the light within 4 mm by the angle that depth and width give', () => {
  // On a flat flank the angle is known: both slopes of the swell.
  const flat = [[0.18, 0.02], [0.98, 0.02]];
  const c0 = { name: 'fold', on: 'flank', line: [[-0.8, 0.5], [0.8, 0.5]], depth: 0.008, sharp: 1, width: [0.08, 0.05] };
  const b = new Body({ ...BASE, flare: [0, 0], side: flat, creases: [c0] }), c = b.creases[0], s = b.outline.sAtZ(0);
  const want = (Math.atan(slope(c, 0.08)) + Math.atan(slope(c, 0.05))) * DEG, at = (dy) => b.wallNormal(s, 0.5 + dy, V());
  assert.ok(want > 20, `a fold worth testing: ${want}`);
  assert.ok(c.e <= 0.002, 'the edge is a few millimetres wide');
  assert.ok(Math.abs(at(-c.e).angleTo(at(c.e)) * DEG - want) < 0.5, `${at(-c.e).angleTo(at(c.e)) * DEG} instead of ${want}`);
  assert.ok(at(0.002).angleTo(at(0.004)) * DEG < 1.5, 'no more folding beside the edge');
  // The mesh shows the same: rows on both sides of the line, not further than 2 mm away.
  const near = new Map(), g = b.skin()[0], p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 0.1 && Math.abs(p.getY(i) - 0.5) < 0.0021 && p.getX(i) > 0.5) {
    const k = p.getZ(i).toFixed(3); if (!near.has(k)) near.set(k, []);
    near.get(k).push({ y: p.getY(i), n: V().fromBufferAttribute(n, i) });
  }
  assert.ok(near.size >= 2, 'columns to look at');
  for (const rows of near.values()) {
    rows.sort((u, v) => u.y - v.y);
    assert.equal(rows.length, 3, 'three rows on the line');
    assert.ok(Math.abs(rows[1].y - 0.5) < 1e-5, 'the middle one exactly on it');
    assert.ok(Math.abs(rows[0].n.angleTo(rows[2].n) * DEG - want) < 0.6);
  }
});

test('the rows of the mesh lie on every crease of a whole car, at the place wall() and topAt() give', () => {
  const b = new Body(DEV), [flank, top] = b.skin();
  for (const c of b.creases) {
    const g = c.on === 'flank' ? flank : top, p = g.attributes.position, uv = g.attributes.uv;
    let seen = 0;
    const zs = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (c.on === 'flank') {
        const s = uv.getX(i) * b.outline.length, o = b.outline.at(s, { x: 0, z: 0, nx: 0, nz: 0 });
        if (c.strength(o.s) < 0.2 || Math.abs(y - c.at(o.z)) > 2e-5) continue;
        assert.ok(b.wall(s, y, 0, V()).distanceTo(V().set(x, y, z)) < 3e-4, `${c.name}: mesh away from wall()`);
      } else {
        if (c.strength(-z) < 0.2 || Math.abs(x - c.at(z)) > 2e-5) continue;
        assert.ok(Math.abs(b.topAt(x, z) - y) < 3e-4, `${c.name}: mesh away from topAt()`);
      }
      seen++; zs.push(z);
    }
    zs.sort((u, v) => u - v);
    const holes = zs.slice(1).map((z, i) => z - zs[i]);
    assert.ok(seen > 8, `${c.name}: ${seen} points on the line`);
    // The arch may interrupt a flank crease; elsewhere a point at least every 12 cm.
    assert.ok(holes.filter((h) => h > 0.13).length <= (c.on === 'flank' ? 2 : 0), `${c.name}: gaps ${holes.filter((h) => h > 0.13)}`);
  }
});

test('between the points of the mesh the skin stays close to wall()', () => {
  const b = new Body(DEV), g = b.skin()[0], uv = g.attributes.uv, L = b.outline.length, p = g.attributes.position;
  let worst = 0, n = 0;
  for (const [u, v, w] of triangles(g)) {
    const y = (u.p.y + v.p.y + w.p.y) / 3, s = (uv.getX(u.i) + uv.getX(v.i) + uv.getX(w.i)) / 3 * L;
    if (y > b.shoulder(s) - 0.005) continue;
    const mid = u.p.clone().add(v.p).add(w.p).divideScalar(3), q = b.wall(s, y, 0, V()), nn = b.wallNormal(s, y, V());
    worst = Math.max(worst, Math.abs(q.sub(mid).dot(nn))); n++;
  }
  assert.ok(n > 1000 && p.count > 1000);
  assert.ok(worst < 0.0025, `skin up to ${worst * 1000} mm away from the surface`);
});

test('a crease fades out softly at its ends and runs through the centre line when it reaches the nose', () => {
  const b = new Body(DEV), c = crease(b, 'door'), s0 = b.outline.sAtZ(0.8), s1 = b.outline.sAtZ(-0.75);
  assert.equal(c.strength(s0 - 0.001), 0); assert.equal(c.strength(s1 + 0.001), 0);
  assert.ok(c.strength((s0 + s1) / 2) > 0.999);
  for (let s = s0; s < s1; s += 0.01) assert.ok(Math.abs(c.strength(s + 0.01) - c.strength(s)) < 0.12);
  const round = new Body({ ...BASE, creases: [{ name: 'belt', on: 'flank', line: [[1.0, 0.55], [2.3, 0.52]], depth: 0.006, sharp: 1 }] });
  assert.equal(round.creases[0].strength(0), 1);
  const n = round.wallNormal(0, round.creases[0].at(2.2), V());
  assert.ok(Math.abs(n.x) < 1e-9 && n.z > 0.9);
});

test('creases that cross are refused with a clear message', () => {
  const cross = { ...BASE, creases: [{ name: 'up', on: 'flank', line: [[-0.8, 0.4], [0.8, 0.6]], depth: 0.005, sharp: 1 }, { name: 'down', on: 'flank', line: [[-0.8, 0.6], [0.8, 0.4]], depth: 0.005, sharp: 1 }] };
  assert.throws(() => new Body(cross).skin(), /creases (up and down|down and up) cross/);
});

// ---- wheel arch lips
test('the arch lip stands proud, turns inward by `turn` and faces outward and towards the wheel', () => {
  const b = new Body(DEV), lips = b.archRings(), lip = DEV.archLip;
  assert.equal(lips.length, 2);
  for (const [k, z] of [[0, DEV.axle], [1, -DEV.axle]]) {
    const top = DEV.wheelY + DEV.arch, edge = b.flank(z, top + 0.004, 0, V()).x, beside = b.flank(z, top + 0.03, 0, V()).x;
    assert.ok(edge > beside, 'the lip is the widest place');
    let inner = Infinity, low = Infinity, faces = 0, wrong = 0;
    for (const [u, v, w] of triangles(lips[k])) {
      for (const q of [u, v, w]) {
        const dz = q.p.z - z, dy = q.p.y - DEV.wheelY, r = dy < 0 ? Math.abs(dz) : Math.hypot(dz, dy);
        assert.ok(r > DEV.arch - 0.003, `nothing inside the opening: ${r}`);
        if (Math.abs(dz) < 0.01) inner = Math.min(inner, q.p.x);
        low = Math.min(low, q.p.y);
      }
      const f = v.p.clone().sub(u.p).cross(w.p.clone().sub(u.p));
      if (f.length() < 1e-10) continue;
      faces++; if (f.dot(u.n.clone().add(v.n).add(w.n)) <= 0) wrong++;
    }
    assert.equal(wrong, 0, `${wrong} of ${faces} triangles turned over`);
    assert.ok(Math.abs(edge - inner - lip.turn) < 0.002, `turned in by ${(edge - inner) * 1000} mm`);
    assert.ok(Math.abs(low - DEV.sill) < 1e-5, 'the lip runs down to the sill');
  }
});

test('the liner of the wheel arch begins behind the lip', () => {
  const b = new Body(DEV), z = DEV.axle, p = b.liners(0.6)[0].attributes.position;
  let out = 0, r = Infinity;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - z) < 0.02) { out = Math.max(out, p.getX(i)); r = Math.min(r, p.getY(i) - DEV.wheelY); }
  const skin = b.flank(z, DEV.wheelY + DEV.arch + 0.004, 0, V()).x;
  assert.ok(skin - out > 0.01 && skin - out < DEV.archLip.turn, `${skin - out} m inside the skin`);
  assert.ok(r >= DEV.arch, 'it does not come closer to the tire than the lip');
});

// ---- the whole skin
test('the skin has no crack: open edges lie on the centre line, the sill, the openings and the inner edge of the lips', () => {
  const kinds = { all: DEV, 'without lips': { ...DEV, archLip: undefined }, 'creases only': { ...BASE, creases: DEV.creases }, 'stations only': { ...BASE, stations: DEV.stations } };
  for (const [what, d] of Object.entries(kinds)) {
    const b = new Body(d);
    const onLoop = (p) => b.cuts.some((loop) => loop.some(([s, y]) => b.wall(s, y, 0, V()).distanceTo(V().fromArray(p)) < 2e-4));
    const turned = (p) => [d.axle, -d.axle].some((z) => { const dz = p[2] - z, dy = p[1] - d.wheelY, r = dy < 0 ? Math.abs(dz) : Math.hypot(dz, dy); return Math.abs(r - d.arch) < 0.006; });
    const bad = openEdges(b.skin()).filter(({ n, ends }) => n > 2 || !(ends.every((p) => Math.abs(p[0]) < 1e-4) || ends.every((p) => Math.abs(p[1] - d.sill) < 1e-4) || ends.every(onLoop) || ends.every(turned)));
    assert.equal(bad.length, 0, `${what}: ${bad.length} open edges, first ${JSON.stringify(bad[0])}`);
  }
});

test('every triangle faces the way its normals do, and normals have length 1', () => {
  for (const g of new Body(DEV).skin()) {
    for (const [u, v, w] of triangles(g)) {
      const f = v.p.clone().sub(u.p).cross(w.p.clone().sub(u.p)), area = f.length();
      assert.ok(Math.abs(u.n.length() - 1) < 1e-5);
      if (area < 1e-9) continue;
      const cos = f.divideScalar(area).dot(u.n.clone().add(v.n).add(w.n).normalize());
      assert.ok(cos > (area > 1e-6 ? 0.8 : 0), `cos ${cos} at ${u.p.toArray().map((x) => x.toFixed(3))}`);
    }
  }
});

test('triangles go where the shape needs them: a car with everything stays below 45k, a crease costs only a few rows', () => {
  const count = (d) => new Body(d).skin().reduce((n, g) => n + g.index.count / 3 * 2, 0);
  const all = count(DEV), plain = count({ ...DEV, creases: [] });
  assert.ok(all < 45000, `${all} triangles`);
  assert.ok((all - plain) / DEV.creases.length < 4500, `${(all - plain) / DEV.creases.length} triangles per crease`);
});

test('parts that lie on the skin follow a crease: patch, sweep and loft', () => {
  const b = new Body(DEV), y = crease(b, 'waist').at(0.2), s = b.outline.sAtZ(0.2);
  const g = b.patch([[s - 0.05, y - 0.05], [s + 0.05, y - 0.05], [s + 0.05, y + 0.05], [s - 0.05, y + 0.05]], 0.002, { nu: 3, nv: 11 }), p = g.attributes.position;
  const mid = 1 * 11 + 5;
  assert.ok(Math.abs(p.getX(mid) - b.wall(s, y, 0.002, V()).x) < 1e-6);
  assert.ok(p.getX(mid) > (p.getX(mid - 3) + p.getX(mid + 3)) / 2 + 0.002, 'the patch has the ridge as well');
  const sw = b.sweep(s - 0.1, s + 0.1, [[0.004, y - 0.002], [0.004, y + 0.002], [-0.004, y + 0.002], [-0.004, y - 0.002]]).attributes.position;
  let far = 0; for (let i = 0; i < sw.count; i++) if (Math.abs(sw.getZ(i) - 0.2) < 0.03) far = Math.max(far, sw.getX(i));
  assert.ok(Math.abs(far - b.wall(s, y, 0.004, V()).x) < 5e-4);
  // An opening across a crease: its edge has a point on the line, for the skin and for whatever sits in it.
  const cut = { round: 0.01, pts: [[s - 0.06, y - 0.03], [s + 0.06, y - 0.03], [s + 0.06, y + 0.03], [s - 0.06, y + 0.03]] }, d = { ...DEV, cuts: [cut] }, open = new Body(d);
  const on = open.cuts[0].filter(([a, h]) => Math.abs(h - crease(open, 'waist').at(open.outline.at(a, {}).z)) < 1e-5);
  assert.equal(on.length, 2);
  assert.equal(open.loft(cut, [[1, 0], [1, -0.02]]).attributes.position.count, (open.cuts[0].length + 1) * 2);
});
