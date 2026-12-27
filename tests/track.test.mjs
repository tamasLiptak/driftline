import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS, ARCHIVED_TRACKS, ALL_TRACKS } from '../js/track/trackDefs.js';
import { YARD } from '../js/track/stations.js';
import { openings } from '../js/track/routes.js';
import { buildTrack, trackOutline } from '../js/track/buildTrack.js';

/** Spec table (design 2026-12-15, section 6). `widthAll` bounds every sample, `width` the straights. */
const TABLE = {
  'redline-circuit': { name: 'Redline Circuit', kind: 'circuit', laps: 3, mood: 'afternoon', length: [2000, 2400], width: [14, 16], widthAll: [14, 18] },
  'kurogane-pass': { name: 'Kurogane Pass', kind: 'pass', laps: 1, mood: 'dusk', length: [4800, 5300], width: [8, 9], widthAll: [8, 12.5] },
  'hagane-harbor': { name: 'Hagane Harbor', kind: 'circuit', laps: 3, mood: 'night', length: [2600, 3000], width: [12, 14], widthAll: [12, 15] },
  'akagane-expressway': { name: 'Akagane Expressway', kind: 'circuit', laps: 1, mood: 'dusk', length: [10000, 11000], width: [17, 17], widthAll: [17, 17] },
  'proving-ground': { name: 'Proving Ground', kind: 'circuit', laps: 3, mood: 'day', length: [1400, 1900], width: [12, 15], widthAll: [12, 15] },
};

test('track order and ids', () => {
  assert.deepEqual(TRACK_DEFS.map((d) => d.id), ['kurogane-pass', 'hagane-harbor', 'akagane-expressway'], 'the tracks in the game');
  assert.deepEqual(ARCHIVED_TRACKS.map((d) => d.id), ['redline-circuit', 'proving-ground']);
  assert.deepEqual(ALL_TRACKS, [...TRACK_DEFS, ...ARCHIVED_TRACKS]);
  for (const d of ALL_TRACKS) {
    assert.equal(d.name, TABLE[d.id].name);
    assert.ok(typeof d.blurb === 'string' && d.blurb.length > 10 && d.blurb.length < 90, `blurb of ${d.id}`);
  }
});

/** Does segment a-b cross wall w? */
function crosses(ax, az, bx, bz, w) {
  const rx = bx - ax, rz = bz - az, sx = w.x2 - w.x1, sz = w.z2 - w.z1;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return false;
  const qx = w.x1 - ax, qz = w.z1 - az;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  return t >= 0 && t <= 1 && u >= -1e-9 && u <= 1 + 1e-9;
}
/** Distance along a ray to the first wall, or Infinity. */
function rayToWall(walls, x, z, dx, dz) {
  let best = Infinity;
  for (const w of walls) {
    const ex = w.x2 - w.x1, ez = w.z2 - w.z1, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const ax = w.x1 - x, az = w.z1 - z;
    const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
    if (t > 0 && t < best && u >= -1e-9 && u <= 1 + 1e-9) best = t;
  }
  return best;
}
const offset = (p, lat) => ({ x: p.x + p.nx * lat, z: p.z + p.nz * lat });
const inRect = (r, q) => !!r && q.x >= r.minX && q.x <= r.maxX && q.z >= r.minZ && q.z <= r.maxZ;

for (const def of ALL_TRACKS) {
  const id = def.id;
  const spec = TABLE[id];
  const track = buildTrack(def);
  const { points, closed } = track;
  const N = points.length;
  const at = (i) => (closed ? points[((i % N) + N) % N] : points[Math.max(0, Math.min(N - 1, i))]);
  const roadDist = (a, b) => {
    const d = Math.abs(a - b);
    return closed ? Math.min(d, track.length - d) : d;
  };
  const hitsWall = (ax, az, bx, bz, list = track.walls) => list.some((w) => crosses(ax, az, bx, bz, w));

  /** Same-sign corners, measured on the centerline itself. */
  function measureCorners() {
    const out = [];
    let cur = null;
    points.forEach((p) => {
      const s = Math.abs(p.curvature) > 1 / 130 ? Math.sign(p.curvature) : 0;
      if (cur && cur.s === s) {
        cur.to = p.dist;
        cur.k.push(Math.abs(p.curvature));
      } else {
        cur = { s, from: p.dist, to: p.dist, k: [Math.abs(p.curvature)] };
        if (s) out.push(cur);
      }
    });
    for (const c of out) {
      c.r = 1 / Math.max(...c.k);
      c.angle = (c.k.reduce((a, b) => a + b, 0) * (track.length / (closed ? N : N - 1)) * 180) / Math.PI;
    }
    return out;
  }

  test(`${id}: matches the table`, () => {
    assert.equal(def.kind, spec.kind);
    assert.equal(def.laps, spec.laps);
    assert.equal(def.mood, spec.mood);
    assert.equal(track.closed, spec.kind === 'circuit');
    assert.equal(track.laps, spec.laps);
    assert.equal(track.mood, spec.mood);
    assert.ok(track.length >= spec.length[0] && track.length <= spec.length[1], `length ${track.length}`);
    assert.ok(def.width >= spec.width[0] && def.width <= spec.width[1], `width ${def.width}`);
    // Straights: no corner within 30 m.
    let straights = 0;
    for (let i = 0; i < N; i++) {
      let quiet = true;
      for (let k = -30; k <= 30 && quiet; k += 2) quiet = Math.abs(at(i + k).curvature) < 1 / 300;
      if (!quiet) continue;
      straights++;
      assert.ok(points[i].width >= spec.width[0] - 1e-9 && points[i].width <= spec.width[1] + 1e-9, `straight width ${points[i].width} at ${i}`);
    }
    assert.ok(straights > 100, `straight samples ${straights}`);
  });

  test(`${id}: length, width and sample spacing are in range`, () => {
    assert.equal(track.closed, def.kind !== 'pass');
    points.forEach((p, i) => {
      assert.ok(p.width >= spec.widthAll[0] - 1e-9 && p.width <= spec.widthAll[1] + 1e-9, `width ${p.width} at ${i}`);
      assert.ok(Math.abs(Math.hypot(p.tx, p.tz) - 1) < 1e-9);
      assert.ok(Math.abs(p.nx - p.tz) < 1e-12 && Math.abs(p.nz + p.tx) < 1e-12);
      if (!closed && i === N - 1) return;
      const q = at(i + 1);
      assert.ok(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 1) < 0.02, `spacing at ${i}`);
      assert.ok(p.tx * q.tx + p.tz * q.tz > 0.99, `tangent jump at ${i}`);
    });
    if (!closed) assert.ok(Math.abs(points[N - 1].dist - track.length) < 1e-9, 'the last sample is the end of the road');
  });

  if (closed) {
    test(`${id}: the loop closes`, () => {
      const a = track.pointAt(track.length - 1e-6), b = track.pointAt(0);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.001);
      const c = track.pointAt(track.length + 25), d = track.pointAt(25), e = track.pointAt(25 - track.length);
      for (const k of ['x', 'y', 'z', 'tx', 'tz', 'width']) {
        assert.ok(Math.abs(c[k] - d[k]) < 1e-6);
        assert.ok(Math.abs(e[k] - d[k]) < 1e-6);
      }
      let turn = 0;
      for (const p of points) turn += (p.curvature * track.length) / N;
      assert.ok(Math.abs(Math.abs(turn) - 2 * Math.PI) < 0.02, `total turn ${turn}`);
    });
  }

  test(`${id}: curvature is positive in left turns`, () => {
    for (let i = 3; i < N - 3; i += 5) {
      const p = points[i], a = at(i - 3), b = at(i + 3);
      // The chord midpoint lies on the inner side of the bend.
      const lat = ((a.x + b.x) / 2 - p.x) * p.nx + ((a.z + b.z) / 2 - p.z) * p.nz;
      if (Math.abs(p.curvature) > 1 / 100) assert.equal(Math.sign(lat), Math.sign(p.curvature), `at ${i}`);
    }
  });

  if (id === 'proving-ground') {
    test('the required features exist', () => {
      const corners = measureCorners();
      const hairpin = corners.find((c) => c.r >= 16 && c.r <= 22 && c.angle > 140);
      assert.ok(hairpin, 'hairpin');
      assert.ok(corners.some((c) => c.r >= 60 && c.r <= 80 && c.angle > 120), 'sweeper');
      assert.ok(corners.some((c, i) => {
        const n = corners[i + 1];
        return n && n.s === -c.s && n.from - c.to < 35 && c.angle > 50 && n.angle > 50;
      }), 'S-bend');

      let run = 0, best = 0;
      for (let i = 0; i < 2 * N; i++) {
        run = Math.abs(at(i).curvature) < 1 / 1000 ? run + 1 : 0;
        best = Math.max(best, run);
      }
      assert.ok(best >= 200 && best < N, `straight ${best}`);

      // Descent: 100 m or more at 4 to 7 %, ending shortly before the hairpin. Nothing is steeper.
      let down = 0, longest = 0, end = 0;
      for (let i = 0; i < N; i++) {
        const g = (at(i + 1).y - at(i - 1).y) / 2;
        assert.ok(Math.abs(g) <= 0.07, `grade ${g} at ${i}`);
        down = g <= -0.04 ? down + 1 : 0;
        if (down > longest) {
          longest = down;
          end = points[i].dist;
        }
      }
      assert.ok(longest >= 100, `descent ${longest}`);
      assert.ok(hairpin.from - end > -15 && hairpin.from - end < 60, `descent ends ${end}, hairpin ${hairpin.from}`);

      // One wet range that covers a full corner.
      const wet = points.filter((p) => p.surface === 'wet');
      assert.ok(wet.length > 40);
      assert.ok(wet.at(-1).dist - wet[0].dist < wet.length + 1, 'one wet range');
      assert.ok(corners.some((c) => c.angle > 60 && c.from >= wet[0].dist && c.to <= wet.at(-1).dist), 'wet corner');
    });
  }

  if (id === 'redline-circuit') {
    test('redline-circuit: wide learning corners with curbs and gravel traps, a long main straight', () => {
      const corners = measureCorners();
      assert.ok(corners.length >= 7, `corners ${corners.length}`);
      assert.ok(corners.filter((c) => c.r >= 35).length >= 4, 'wide corners');
      assert.ok(corners.every((c) => c.r >= 17), `tightest ${Math.min(...corners.map((c) => c.r))}`);
      const gravel = corners.filter((c) => {
        const p = track.points[Math.round((c.from + c.to) / 2 / (track.length / N)) % N];
        return c.s > 0 ? p.gravelRight : p.gravelLeft;
      });
      assert.ok(gravel.length >= 5, `gravel traps ${gravel.length}`);
      let run = 0, best = 0;
      for (let i = 0; i < 2 * N; i++) {
        run = Math.abs(at(i).curvature) < 1 / 1000 ? run + 1 : 0;
        best = Math.max(best, run);
      }
      assert.ok(best >= 300, `main straight ${best}`);
      for (let i = 0; i < N; i++) {
        const g = (at(i + 1).y - at(i - 1).y) / 2;
        assert.ok(Math.abs(g) <= 0.06, `grade ${g} at ${i}`);
      }
    });
  }

  if (id === 'hagane-harbor') {
    test('hagane-harbor: flat and paved up to concrete walls, mostly flowing corners, two hairpins', () => {
      const corners = measureCorners();
      assert.equal(corners.filter((c) => c.r <= 25 && c.angle > 100).length, 2, 'hairpins');
      assert.ok(corners.filter((c) => c.r >= 40).length >= 6, 'flowing corners');
      assert.ok(track.walls.every((w) => w.kind === 'concrete'));
      for (let i = 0; i < N; i += 3) {
        const p = points[i];
        assert.ok(Math.abs(p.y) < 0.6 && !p.curbLeft && !p.curbRight && !p.gravelLeft && !p.gravelRight);
        for (const side of [1, -1]) {
          const d = rayToWall(track.walls, p.x, p.z, p.nx * side, p.nz * side);
          assert.ok(d > p.width / 2 + 2 && d < p.width / 2 + 7, `wall ${d} at ${p.dist}`);
          const q = offset(p, side * (d - 0.3));
          assert.equal(track.surfaceAt(q.x, q.z), 'asphalt');
        }
      }
    });
  }

  if (id === 'kurogane-pass') {
    test('kurogane-pass: open, downhill, not too steep', () => {
      assert.equal(track.closed, false);
      assert.equal(track.pad, null);
      const s = points[0], f = points[N - 1];
      const drop = track.heightAt(s.x, s.z) - track.heightAt(f.x, f.z);
      assert.ok(drop >= 280 && drop <= 450, `drop ${drop}`);
      for (let i = 0; i + 20 < N; i++) {
        const g = Math.abs(points[i + 20].y - points[i].y) / 20;
        assert.ok(g <= 0.12, `grade ${g} at ${i}`);
      }
      const hairpins = measureCorners().filter((c) => c.r <= 25 && c.angle > 140);
      assert.ok(hairpins.length >= 7 && hairpins.length <= 8, `hairpins ${hairpins.length}`);
      // A narrow mountain road: the runoff between edge and wall is 0.5 to 1 m.
      assert.ok(def.runoff >= 0.5 && def.runoff <= 1, `runoff ${def.runoff}`);
      assert.ok(track.startDist >= 15 && track.startDist < 60, `startDist ${track.startDist}`);
    });

    test('kurogane-pass: pointAt and yawAt clamp at both ends', () => {
      assert.deepEqual(track.pointAt(-50), track.pointAt(0));
      assert.deepEqual(track.pointAt(track.length + 50), track.pointAt(track.length));
      assert.equal(track.yawAt(-50), track.yawAt(0));
      assert.equal(track.yawAt(track.length + 50), track.yawAt(track.length));
      const e = track.pointAt(track.length), l = points[N - 1];
      assert.ok(Math.hypot(e.x - l.x, e.z - l.z) < 1e-9);
      const m = track.pointAt(track.length / 2), i = Math.floor(track.length / 2 / (track.length / (N - 1)));
      assert.ok(Math.hypot(m.x - points[i].x, m.z - points[i].z) < 1.01);
    });

    test('kurogane-pass: both road ends are closed by walls', () => {
      const s = points[0], f = points[N - 1];
      assert.ok(rayToWall(track.walls, s.x, s.z, -s.tx, -s.tz) < 25, 'wall behind the start');
      for (const lat of [-3, 0, 3]) {
        const q = offset(f, lat);
        const d = rayToWall(track.walls, q.x, q.z, f.tx, f.tz);
        assert.ok(d > 50 && d < 250, `run-out after the finish ${d}`);
      }
      // The run-out after the finish is paved and flat.
      const c = { x: f.x + f.tx * 30, z: f.z + f.tz * 30 };
      assert.equal(track.surfaceAt(c.x, c.z), 'asphalt');
      assert.ok(Math.abs(track.heightAt(c.x, c.z) - f.y) < 0.3);
    });

    test('kurogane-pass: guard rail on the valley side for the whole length', () => {
      let valley = 0;
      for (let i = 0; i < N; i += 4) {
        const p = points[i];
        if (p.dist > track.length - 10) continue; // the run-out after the finish
        for (const side of [1, -1]) {
          const d = rayToWall(track.walls, p.x, p.z, p.nx * side, p.nz * side);
          assert.ok(d < p.width / 2 + 8, `no wall beside the road at ${p.dist}`);
          const q = offset(p, side * (d + 12));
          if (track.heightAt(q.x, q.z) > p.y - 1.5) continue;
          valley++;
          const hit = track.wallsNear(p.x + p.nx * side * d, p.z + p.nz * side * d, 0.05);
          assert.ok(hit.length && hit.every((w) => w.kind === 'rail'), `valley wall at ${p.dist} is ${hit.map((w) => w.kind)}`);
        }
      }
      assert.ok(valley > N / 8, `valley samples ${valley}`);
      // The hill side is rock or a bank: no rail there.
      assert.ok(track.walls.some((w) => w.kind !== 'rail' && w.rock), 'rock face');
    });
  }

  test(`${id}: non-adjacent road parts stay 12 m apart, edge to edge`, () => {
    let min = Infinity;
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const a = points[i], b = points[j];
        if (roadDist(a.dist, b.dist) < 80) continue; // same bend
        min = Math.min(min, Math.hypot(a.x - b.x, a.z - b.z) - a.width / 2 - b.width / 2);
      }
    }
    assert.ok(min >= 12, `edge gap ${min}`);
  });

  test(`${id}: heightAt is continuous on the road and finite everywhere`, () => {
    for (const p of points) {
      assert.ok(Math.abs(track.heightAt(p.x, p.z) - p.y) < 1e-6);
      for (let lat = -p.width / 2; lat <= p.width / 2; lat += p.width / 8) {
        const q = offset(p, lat);
        const h = track.heightAt(q.x, q.z);
        assert.ok(Math.abs(track.heightAt(q.x + p.tx * 0.5, q.z + p.tz * 0.5) - h) < 0.15);
        assert.ok(Math.abs(track.heightAt(q.x + p.nx * 0.5, q.z + p.nz * 0.5) - h) < 0.15);
      }
    }
    const b = track.bounds;
    for (let x = b.minX - 200; x < b.maxX + 200; x += 17) {
      for (let z = b.minZ - 200; z < b.maxZ + 200; z += 17) assert.ok(Number.isFinite(track.heightAt(x, z)));
    }
  });

  test(`${id}: the road is smooth enough for suspension at 60 m/s`, () => {
    const lanes = [0, -0.36, 0.36]; // centerline and both wheel paths, as a share of the width
    // Vertical acceleration along a driven line is v^2 * h''. 0.0022 at 60 m/s is 0.8 g, so the car
    // stays on the ground. (Spacing below 1 m would measure the kinks of the path itself.)
    for (const spacing of [1, 2.5]) {
      for (const f of lanes) {
        const path = [];
        for (let d = 0; d < track.length; d += spacing) {
          const p = track.pointAt(d);
          const q = offset(p, p.width * f);
          q.h = track.heightAt(q.x, q.z);
          path.push(q);
        }
        for (let i = 1; i < path.length - 1; i++) {
          const a = path[i - 1], b = path[i], c = path[i + 1];
          const d1 = Math.hypot(b.x - a.x, b.z - a.z), d2 = Math.hypot(c.x - b.x, c.z - b.z);
          const dd = (2 * ((c.h - b.h) / d2 - (b.h - a.h) / d1)) / (d1 + d2);
          assert.ok(Math.abs(dd) < 0.0022, `h'' ${dd} at ${i * spacing} lane ${f} spacing ${spacing}`);
        }
      }
    }
    // No stair-steps or facets: h'' of the surface in driving direction changes slowly at every scale.
    for (const e of [0.1, 0.25, 0.5, 1]) {
      for (const f of lanes) {
        let prev = null;
        for (let d = 0; d < track.length; d += 0.25) {
          const p = track.pointAt(d);
          const q = offset(p, p.width * f);
          const dd = (track.heightAt(q.x + p.tx * e, q.z + p.tz * e) - 2 * track.heightAt(q.x, q.z)
            + track.heightAt(q.x - p.tx * e, q.z - p.tz * e)) / (e * e);
          // Tight hairpins (radius under 30 m, slow) on the pass bank hard on a narrow road: a little more there.
          const limit = def.kind === 'pass' && track.corners.some((c) => c.radius < 30 && d > c.from - 15 && d < c.to + 15) ? 0.0003 : 0.0002;
          if (prev !== null) assert.ok(Math.abs(dd - prev) < limit, `h'' jump ${dd - prev} at ${d} lane ${f} scale ${e}`);
          prev = dd;
        }
      }
    }
  });

  test(`${id}: normalAt is a unit vector that matches the height field`, () => {
    const out = {};
    for (let i = 0; i < N; i += 7) {
      const q = offset(points[i], 3);
      const n = track.normalAt(q.x, q.z, out);
      assert.equal(n, out);
      assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-9);
      const e = 0.01;
      const gx = (track.heightAt(q.x + e, q.z) - track.heightAt(q.x - e, q.z)) / (2 * e);
      const gz = (track.heightAt(q.x, q.z + e) - track.heightAt(q.x, q.z - e)) / (2 * e);
      assert.ok(Math.abs(-n.x / n.y - gx) < 1e-4 && Math.abs(-n.z / n.y - gz) < 1e-4);
    }
    assert.ok(track.normalAt(points[0].x, points[0].z).y > 0.9);
  });

  test(`${id}: project finds the position and agrees with and without hint`, () => {
    for (let i = 0; i < N; i += 3) {
      const p = points[i];
      for (const lat of [0, 2.5, -4, p.width / 2 + 2, -p.width / 2 - 2]) {
        const q = offset(p, lat);
        const a = track.project(q.x, q.z);
        if (track.routeOf(a.dist)) { assert.ok(lat > p.width / 2 && openings(track).some(([from, to]) => p.dist > from - 24 && p.dist < to + 32), `route beside the road at ${p.dist}`); continue; }
        assert.ok(roadDist(a.dist, p.dist) < 0.35, `dist ${a.dist} vs ${p.dist} lat ${lat}`);
        assert.ok(Math.abs(a.lateral - lat) < 0.05, `lateral ${a.lateral} vs ${lat}`);
        assert.equal(a.offRoad, Math.abs(lat) > p.width / 2);
        assert.ok(a.dist >= 0 && (closed ? a.dist < track.length : a.dist <= track.length));
        assert.ok(a.index >= 0 && a.index < N && roadDist(points[a.index].dist, a.dist) <= 1.01);
        for (const hint of [i, i + 4, i + N - 4, i + (N >> 1), 0]) {
          assert.deepEqual(track.project(q.x, q.z, hint % N), a);
        }
      }
    }
    if (!closed) {
      const f = points[N - 1], s = points[0];
      assert.equal(track.project(f.x + f.tx * 20, f.z + f.tz * 20).dist, track.length);
      assert.equal(track.project(s.x - s.tx * 5, s.z - s.tz * 5).dist, 0);
    }
  });

  test(`${id}: surfaceAt: road, curbs and run-off`, () => {
    const seen = new Set();
    const paved = (q) => def.paved || inRect(track.entrance, q) || inRect(track.pad, q);
    for (const p of points) {
      assert.equal(track.surfaceAt(p.x, p.z), p.surface);
      for (const side of [1, -1]) {
        const edge = offset(p, side * (p.width / 2 - 0.15));
        assert.ok(['asphalt', 'wet'].includes(track.surfaceAt(edge.x, edge.z)));
        const c = offset(p, side * (p.width / 2 + 0.4));
        const s = track.surfaceAt(c.x, c.z);
        seen.add(s);
        if (!paved(c)) assert.ok(['curb', 'grass', 'gravel'].includes(s), `${s} at ${p.dist}`);
        const r = offset(p, side * (p.width / 2 + 2));
        if (!paved(r)) assert.ok(['grass', 'gravel'].includes(track.surfaceAt(r.x, r.z)));
        seen.add(track.surfaceAt(r.x, r.z));
      }
    }
    if (def.kind === 'pass') {
      // A mountain road: no curbs, no gravel traps.
      assert.ok(!seen.has('curb') && !seen.has('gravel'), [...seen].join());
      assert.ok(seen.has('grass'));
      return;
    }
    if (def.paved) return assert.deepEqual([...seen], ['asphalt'], 'paved up to the walls');
    for (const s of ['curb', 'grass', 'gravel']) assert.ok(seen.has(s), s);
    for (const c of track.corners) {
      const p = track.pointAt((c.from + c.to) / 2);
      const q = offset(p, Math.sign(p.curvature) * (p.width / 2 + 0.4));
      assert.equal(track.surfaceAt(q.x, q.z), 'curb', `inner curb at ${c.from}`);
    }
  });

  if (track.pad) {
    test(`${id}: the practice pad is big, flat, dry and reachable`, () => {
      const { pad, entrance: e } = track;
      assert.ok(pad.maxX - pad.minX >= 80 && pad.maxZ - pad.minZ >= 80);
      const h = track.heightAt((pad.minX + pad.maxX) / 2, (pad.minZ + pad.maxZ) / 2);
      for (let x = pad.minX; x <= pad.maxX; x += 5) {
        for (let z = pad.minZ; z <= pad.maxZ; z += 5) {
          assert.equal(track.surfaceAt(x, z), 'asphalt');
          assert.ok(Math.abs(track.heightAt(x, z) - h) < 0.02);
          assert.ok(Math.abs(track.project(x, z).lateral) > 12, 'pad is off the road');
          assert.equal(track.wallsNear(x, z, 1).length, 0);
        }
      }
      // Parallel drives from the road into the pad, 25 m wide, all asphalt, no wall.
      const mid = (e.minX + e.maxX) / 2;
      assert.ok(e.maxX - e.minX >= 25);
      const roadZ = points[track.project(mid, e.minZ).index].z;
      for (let x = mid - 12.5; x <= mid + 12.5; x += 2.5) {
        assert.ok(!hitsWall(x, roadZ, x, pad.minZ + 5));
        for (let z = roadZ; z <= pad.minZ + 5; z += 0.5) {
          assert.equal(track.surfaceAt(x, z), 'asphalt');
          assert.ok(Math.abs(track.heightAt(x, z) - h) < 0.1);
        }
      }
    });
  }

  test(`${id}: walls form closed lines and never intrude on road, pad or entrance`, () => {
    const ends = new Map();
    // Circuits keep 2.5 m of runoff or more; the pass keeps most of its narrow runoff.
    const clear = def.kind === 'pass' || def.lanes ? def.runoff * 0.7 : 2.5; // an expressway has a narrow shoulder too
    for (const w of track.walls) {
      assert.ok(['rail', 'concrete', 'tires'].includes(w.kind));
      assert.ok(w.h >= 0.6 && w.h <= 2);
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      assert.ok(len > 0.2 && len < (w.solid ? 60 : 20), `wall length ${len}`); // solid: one side of a building
      for (const k of [`${w.x1},${w.z1}`, `${w.x2},${w.z2}`]) ends.set(k, (ends.get(k) || 0) + 1);
      for (let t = 0; t <= len; t += 0.5) {
        const x = w.x1 + ((w.x2 - w.x1) * t) / len, z = w.z1 + ((w.z2 - w.z1) * t) / len;
        const p = track.project(x, z);
        const o = track.routeOf(p.dist);
        assert.ok(Math.abs(p.lateral) > (o ? o.half + o.def.runoff * 0.7 : points[p.index].width / 2 + clear), `wall on road at ${p.dist}: ${p.lateral}`);
        const s = track.surfaceAt(x, z);
        assert.ok(def.paved ? s === 'asphalt' : s === 'grass' || s === 'gravel', `wall on ${s} at ${x},${z}`);
      }
    }
    for (const [k, c] of ends) assert.equal(c, 2, `open wall end at ${k}`);
  });

  test(`${id}: every line from the road outward hits a wall inside the bounds`, () => {
    const b = track.bounds;
    for (const w of track.walls) {
      for (const [x, z] of [[w.x1, w.z1], [w.x2, w.z2]]) {
        assert.ok(x > b.minX + 5 && x < b.maxX - 5 && z > b.minZ + 5 && z < b.maxZ - 5);
      }
    }
    const from = points.filter((_, i) => i % 8 === 0);
    for (const r of [track.pad, track.entrance]) if (r) from.push({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });
    for (const p of from) {
      for (let a = 0; a < 24; a++) {
        const ang = (a * Math.PI) / 12 + 0.013;
        assert.ok(hitsWall(p.x, p.z, p.x + Math.cos(ang) * 3000, p.z + Math.sin(ang) * 3000), `gap at ${p.x},${p.z}`);
      }
    }
  });

  test(`${id}: flood fill: walls enclose road and pad and leak nowhere`, () => {
    const b = track.bounds;
    const nx = Math.floor(b.maxX - b.minX), nz = Math.floor(b.maxZ - b.minZ);
    const seen = new Uint8Array(nx * nz);
    const cell = (x, z) => Math.floor(z - b.minZ) * nx + Math.floor(x - b.minX);
    const stack = [cell(track.spawn.pos.x, track.spawn.pos.z)];
    seen[stack[0]] = 1;
    const near = [];
    while (stack.length) {
      const i = stack.pop();
      const cx = i % nx, cz = Math.floor(i / nx);
      const x = b.minX + cx + 0.5, z = b.minZ + cz + 0.5;
      assert.ok(cx > 1 && cx < nx - 2 && cz > 1 && cz < nz - 2, `leak to the edge at ${x},${z}`);
      track.wallsNear(x, z, 2, near);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = i + dx + dz * nx;
        if (seen[j] || hitsWall(x, z, x + dx, z + dz, near)) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    for (const p of points) assert.ok(seen[cell(p.x, p.z)], `road cut off at ${p.dist}`);
    for (const r of [track.pad, track.entrance]) {
      if (r) assert.ok(seen[cell((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2)], 'pad cut off');
    }
    if (!closed) {
      // Closed ends: nothing far behind the start or far beyond the run-out is reachable.
      const s = points[0];
      assert.ok(!seen[cell(s.x - s.tx * 30, s.z - s.tz * 30)], 'open behind the start');
    }
  });

  test(`${id}: wallsNear returns exactly the walls in range and reuses out`, () => {
    const dist = (w, x, z) => {
      const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
      const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(w.x1 + dx * t - x, w.z1 + dz * t - z);
    };
    const out = [];
    let hits = 0;
    for (let i = 0; i < N; i += 11) {
      for (const [lat, r] of [[0, 4], [6, 8], [-7, 15], [0, 60]]) {
        const q = offset(points[i], lat);
        const got = track.wallsNear(q.x, q.z, r, out);
        assert.equal(got, out);
        const want = track.walls.filter((w) => dist(w, q.x, q.z) <= r);
        assert.equal(got.length, want.length, 'no duplicates, none missing');
        assert.ok(want.every((w) => got.includes(w)));
        hits += got.length;
      }
    }
    assert.ok(hits > 0);
    assert.deepEqual(track.wallsNear(1e5, 1e5, 10), []);
  });

  test(`${id}: checkpoints run from the start line to the end, spawn 8 m before startDist`, () => {
    const c = track.checkpoints;
    assert.ok(c.length >= 8);
    assert.equal(track.startDist, closed ? 0 : track.startDist);
    for (let i = 0; i < c.length; i++) {
      assert.ok(c[i].dist > (i ? c[i - 1].dist : track.startDist));
      const p = track.pointAt(c[i].dist);
      assert.ok(Math.hypot(p.x - c[i].x, p.z - c[i].z) < 1e-6);
      assert.ok(Math.abs(track.heightAt(c[i].x, c[i].z) - c[i].y) < 0.01);
      assert.ok(Math.abs(Math.sin(c[i].yaw) - p.tx) < 1e-6 && Math.abs(Math.cos(c[i].yaw) - p.tz) < 1e-6);
      assert.equal(c[i].width, p.width);
    }
    assert.equal(c.at(-1).dist, track.length);
    if (!closed) {
      const gap = (track.length - track.startDist) / c.length;
      c.forEach((g, i) => assert.ok(Math.abs(g.dist - track.startDist - gap * (i + 1)) < 1e-6, 'evenly spaced'));
    }
    const { pos, yaw } = track.spawn;
    const p = track.project(pos.x, pos.z);
    // The expressway starts at the foot of its mountain route (def.spawn), another track might at a fuel station.
    const start = def.stations?.find((s) => s.start), want = def.spawn ? def.spawn.d : start ? start.at + YARD.start.u : closed ? track.length - 8 : track.startDist - 8;
    assert.ok(Math.abs(p.dist - want) < 0.05, `spawn at ${p.dist}, want ${want}`);
    assert.ok(Math.abs(p.lateral - (def.spawn ? def.spawn.l : start ? YARD.start.l : 0)) < 0.05);
    assert.ok(Math.abs(pos.y - track.heightAt(pos.x, pos.z)) < 1e-6);
    assert.ok(Math.abs(yaw - track.yawAt(p.dist)) < 1e-3);
  });

  test(`${id}: building twice gives identical data`, () => {
    const b = buildTrack(def);
    for (const k of ['length', 'points', 'bounds', 'pad', 'entrance', 'walls', 'checkpoints', 'spawn', 'corners', 'startDist', 'laps', 'mood']) {
      assert.ok(track[k] !== undefined, k);
      assert.deepEqual(b[k], track[k], k);
    }
    for (let i = 0; i < 500; i++) {
      const x = track.bounds.minX + ((i * 37.7) % 500), z = track.bounds.minZ + ((i * 13.3) % 300);
      assert.equal(b.heightAt(x, z), track.heightAt(x, z));
      assert.equal(b.surfaceAt(x, z), track.surfaceAt(x, z));
    }
  });

  test(`${id}: 100,000 heightAt calls take under 50 ms`, () => {
    let best = Infinity, sum = 0;
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now();
      for (let i = 0; i < 100000; i++) {
        const p = points[i % N];
        sum += track.heightAt(p.x + (i % 7) * 0.3, p.z - (i % 5) * 0.3);
      }
      best = Math.min(best, performance.now() - t0);
    }
    assert.ok(Number.isFinite(sum));
    assert.ok(best < 50, `${best} ms`);
  });

  test(`${id}: trackOutline is cheap and close to the built centerline`, () => {
    let best = Infinity, outline;
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now();
      outline = trackOutline(def);
      best = Math.min(best, performance.now() - t0);
    }
    assert.ok(best < 20, `${best} ms`);
    assert.equal(outline.length, 96);
    assert.equal(trackOutline(def, 40).length, 40);
    for (const [x, z] of outline) {
      let d = Infinity;
      for (const p of points) d = Math.min(d, Math.hypot(p.x - x, p.z - z));
      assert.ok(d < 3, `outline point ${x},${z} is ${d} m off`);
    }
    // The outline covers the whole road.
    let len = 0;
    for (let i = 1; i < outline.length; i++) len += Math.hypot(outline[i][0] - outline[i - 1][0], outline[i][1] - outline[i - 1][1]);
    assert.ok(len > track.length * 0.9 && len < track.length * 1.05, `outline length ${len}`);
  });
}
