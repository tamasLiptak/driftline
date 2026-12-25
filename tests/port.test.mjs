// The port around Hagane Harbor: nothing stands in the road, the crane's load stays high above it, lamps light every corner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../js/track/buildTrack.js';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { planPort, isSea, liftAt, truckAt, CRANES, CRANE, LIFT, SHIP, QUAY, HALL, SHEDS, RAIL, YARD_SHIP } from '../js/world/port/plan.js';
import { addLamps, blockers, openSky } from '../js/world/port/light.js';
import { TOWERS, WHEEL } from '../js/world/port/horizon.js';

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'hagane-harbor')), plan = planPort(track);
/** m from a point to the nearest wall, negative inside the walls (where cars drive). */
const outside = (x, z) => {
  let best = Infinity;
  for (const w of track.walls) {
    const ex = w.x2 - w.x1, ez = w.z2 - w.z1, t = Math.min(1, Math.max(0, ((x - w.x1) * ex + (z - w.z1) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - w.x1 - ex * t, z - w.z1 - ez * t));
  }
  const c = track.points.reduce((a, p) => { const d = Math.hypot(p.x - x, p.z - z); return d < a.d ? { d, p } : a; }, { d: Infinity });
  let inside = true; // no wall between the point and the middle of the road
  for (const w of track.walls) {
    const side = (ax, az, bx, bz, px, pz) => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    if (side(w.x1, w.z1, w.x2, w.z2, x, z) * side(w.x1, w.z1, w.x2, w.z2, c.p.x, c.p.z) < 0 && side(x, z, c.p.x, c.p.z, w.x1, w.z1) * side(x, z, c.p.x, c.p.z, w.x2, w.z2) < 0) { inside = false; break; }
  }
  return inside ? -best : best;
};

test('the whole track lies on land', () => {
  for (const p of track.points) assert.ok(!isSea(p.x, p.z), `road in the sea at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
  for (const w of track.walls) assert.ok(!isSea(w.x1, w.z1), `wall in the sea at ${w.x1.toFixed(0)}, ${w.z1.toFixed(0)}`);
  for (const [x, z] of QUAY.slice(1, -1)) assert.ok(outside(x, z) > 2);
});

test('nothing stands between the walls', () => {
  assert.ok(plan.masts.length > 25);
  for (const m of plan.masts) assert.ok(outside(m.x, m.z) > 0.6, `lamp post at ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`);
  for (const f of plan.floods) if (f.mast) assert.ok(outside(f.x, f.z) > 1.5 && !isSea(f.x, f.z));
  // Corners of everything that stands on the ground, turned as it stands.
  const clear = (o, w, d, m, what) => { const c = Math.cos(o.yaw ?? 0), n = Math.sin(o.yaw ?? 0); for (const u of [-w / 2, 0, w / 2]) for (const v of [-d / 2, d / 2]) { const x = o.x + u * c + v * n, z = o.z - u * n + v * c; assert.ok(outside(x, z) > m && !isSea(x, z), `${what} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`); } };
  assert.ok(plan.stacks.length > 5000);
  for (const s of plan.stacks) if (s.y === 0) clear(s, 12.2, 2.44, 0.9, 'containers');
  for (const s of plan.sheds) clear(s, ...SHEDS[s.size], 1, 'shed');
  for (const t of [...plan.tanks, ...plan.spheres, ...plan.columns]) clear(t, t.r * 2, t.r * 2, 1, 'tank');
  assert.ok(plan.houses.length > 15 && plan.silo && plan.racks.length > 1 && plan.rtgs.length > 8);
  for (const o of plan.houses) clear(o, o.w, o.d + 2.6, 0.3, 'house'); // with its shop front
  clear(plan.silo, 50, 22, 2, 'silo'); clear(plan.station, 60, 15, 2, 'station');
  for (const o of plan.piers) clear(o, 2.4, 6, 0.8, 'pier of the bridge');
  for (const o of plan.rtgs) for (const v of [-11.4, 11.4]) clear({ x: o.x, z: o.z + v }, 10.8, 1.4, 1, 'crane over the blocks');
  for (const l of plan.racks) for (const [x, z, yaw] of l) clear({ x, z, yaw }, 1, 4, 1, 'pipes');
  for (const { a, b } of [...plan.gates, ...plan.crossings]) for (const [x, z] of [a, b]) assert.ok(outside(x, z) > 0.6, 'post beside the road');
  for (const l of plan.fences) for (const [x, z] of l) assert.ok(outside(x, z) > 0.35, `fence at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  for (const o of plan.props) if (o.kind !== 'boat') clear(o, ...({ truck: [16, 2.5], reach: [11.6, 3.4], van: [5, 2], car: [4.3, 1.8], section: [13, 11], turbine: [4, 4] }[o.kind] ?? [2, 1.4]), 0.2, o.kind);
  const h = plan.hall; // its side walls stand outside the walls of the road
  for (let u = -h.long / 2; u <= h.long / 2; u += 4) for (const v of [-h.wide / 2, h.wide / 2]) assert.ok(outside(h.x + u * Math.cos(h.yaw) + v * Math.sin(h.yaw), h.z - u * Math.sin(h.yaw) + v * Math.cos(h.yaw)) > 0.5, 'hall');
  for (let x = RAIL.shed; x > -470; x -= 5) assert.ok(outside(x, RAIL.z + 2) > 5, 'railway');
  const k = YARD_SHIP.scale; for (const x of [SHIP.x0, 0, SHIP.x1]) for (const z of [SHIP.z0, SHIP.z1]) assert.ok(outside(YARD_SHIP.x + k * x, YARD_SHIP.z + k * z) > 3, 'hull on the slipway');
  for (const c of CRANES) for (const z of [CRANE.land, CRANE.sea]) for (const x of [-12.7, -9, 0, 9, 12.7]) for (const dz of [-0.9, 0.9]) assert.ok(outside(c.x + x, z + dz) > 0.2, `crane ${c.no}`);
  assert.ok(outside(SHIP.x0, SHIP.z0) > 5 && outside(SHIP.x1, SHIP.z0) > 5);
});

test('the load of the crane never comes down over the road', () => {
  let loaded = 0;
  for (let t = 0; t < LIFT.round * 2; t += 0.05) {
    const a = liftAt(t), b = liftAt(t + 0.05), v = truckAt(t);
    if (Math.abs(a.z) < 14) assert.ok(a.y > CRANE.portal + 3, `${a.y.toFixed(1)} m over the road at ${t.toFixed(1)} s`);
    assert.ok(Math.abs(a.z - b.z) < 0.6 && Math.abs(a.y - b.y) < 0.6, `jump at ${t.toFixed(2)} s`);
    assert.ok(outside(v.x + 9, LIFT.leave) > 1);
    if (a.loaded) loaded++;
    if (a.loaded !== b.loaded && t % LIFT.round > 30) { assert.ok(Math.abs(a.y - LIFT.low) < 0.05 && Math.abs(a.z - LIFT.leave) < 0.05); assert.ok(b.loaded || truckAt(t + 0.05).box); }
  }
  assert.ok(loaded > 200);
});

test('every stretch of the road gets lamp light', () => {
  const area = { minX: track.bounds.minX - 60, maxX: track.bounds.maxX + 60, minZ: track.bounds.minZ - 60, maxZ: track.bounds.maxZ + 40 };
  const { nx, flux } = addLamps(plan.lamps, area);
  let dark = 0, run = 0;
  for (const p of track.points) {
    const e = flux[(Math.floor((p.z - area.minZ) / 1.6) * nx + Math.floor((p.x - area.minX) / 1.6)) * 4 + 3];
    assert.ok(Number.isFinite(e)); run = e < 0.15 ? run + 1 : 0; dark = Math.max(dark, run);
  }
  assert.ok(dark < 60, `${dark} points in a row without light`);
});

test('the hall is dry in the rain, the road before and behind it is wet', () => {
  assert.deepEqual(track.def.roofed, [[HALL.from, HALL.to]]);
  track.setRoad('wet', true);
  const at = (d) => { const p = track.pointAt(d); return track.surfaceAt(p.x, p.z); };
  assert.equal(at(1880), 'asphalt'); assert.equal(at(1825), 'wet'); assert.equal(at(1935), 'wet');
  track.setRoad('dry');
});

test('towers and the big wheel stand far from the road', () => {
  for (const [x, z, w, d] of [...TOWERS, [WHEEL.x, WHEEL.z, 72, 104]]) {
    const far = Math.min(...track.points.map((p) => Math.hypot(p.x - x, p.z - z))) - Math.hypot(w, d) / 2;
    assert.ok(far > 30, `${x.toFixed(0)}, ${z.toFixed(0)}: ${far.toFixed(0)} m`);
  }
});

test('beside a high stack the ground sees less of the sky than in the open', () => {
  const b = blockers([{ x: 0, z: 0, w: 12, d: 30, top: 12 }], { minX: -60, maxX: 60, minZ: -60, maxZ: 60 }), sky = openSky(b);
  const at = (x, z) => sky[(Math.floor((z + 60) / 1.6) * b.nx + Math.floor((x + 60) / 1.6)) * 2];
  assert.ok(at(8, 0) < 0.8, `beside: ${at(8, 0)}`); assert.ok(at(8, 0) < at(20, 0) && at(20, 0) < at(50, 50)); assert.ok(at(55, 55) > 0.97);
});
