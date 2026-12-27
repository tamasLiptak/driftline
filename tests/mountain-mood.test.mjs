// Walls, gallery and mist beside the road over the mountains (js/world/expressway/cuts.js, passSites.js, wisps.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createLand } from '../js/world/expressway/shore.js';
import { cutOf, highAt, topOut } from '../js/world/expressway/cuts.js';
import { galleryCover, galleryLamps, galleryRoof } from '../js/world/expressway/passSites.js';
import { airOf, dripOf, wispPlan } from '../js/world/expressway/wisps.js';

const track = buildTrack(ALL_TRACKS.find((d) => d.routes)), land = createLand(track), pass = track.routes[0], at = {};

test('walls: beside the road, clear of bridges, stations and forks; the land stands behind them and never in front', () => {
  for (const c of pass.def.cuts) {
    for (const [a, b] of pass.def.bridges) assert.ok(c.to < a || c.from > b, `${c.from} at a bridge`);
    for (const o of track.routes) if (o.parent === pass || o.def.from.at > pass.base) for (const e of [o.def.from, o.def.to]) if (track.routeOf(e.at) === pass) assert.ok(c.to < e.at - pass.base - e.taper || c.from > e.at - pass.base + e.taper, `${c.from} at a fork`);
    assert.equal(cutOf(pass, c.from - 1, c.side * 9), null); assert.equal(cutOf(pass, (c.from + c.to) / 2, -c.side * 9), null);
    for (let u = c.from + 32; u < c.to - 32; u += 12) {
      const p = track.pointAt(pass.base + u, at), high = highAt(c, u), edge = pass.half + pass.def.runoff + 0.6, h = (out) => land.heightAt(p.x + p.nx * c.side * (edge + out), p.z + p.nz * c.side * (edge + out)) - p.y;
      assert.ok(Math.abs(high - c.high) < 0.2); for (let out = 0; out < topOut(c, high) + 12; out += 2) assert.ok(h(out) < (out < topOut(c, high) + 7 ? 2.6 : high), `${c.kind} ${u}: ${h(out)} m, ${out} m out`); // behind the top it rises, hidden by the wall
      assert.ok(h(topOut(c, high) + 21) > high - 1.5, `${c.kind} ${u}: nothing behind the wall`);
    }
  }
});

test('the gallery: straight, dry in any weather, its box covers the road; lamps below the roof', () => {
  const c = pass.def.cuts.find((v) => v.roof), cover = galleryCover(track), box = galleryRoof(track), a = pass.base + c.roof[0], b = pass.base + c.roof[1];
  assert.equal(cover(a - 1), 0); assert.equal(cover((a + b) / 2), 1); assert.equal(cover(5000), 0);
  track.setWater({ film: 1, cover: 1, pools: 1 });
  for (let d = a + 2; d < b; d += 6) for (const l of [-5, 0, 5]) { const p = track.pointAt(d, at), x = p.x + p.nx * l, z = p.z + p.nz * l; assert.equal(track.surfaceAt(x, z), 'asphalt'); assert.ok(Math.abs((x - box.x) * -box.dz + (z - box.z) * box.dx) < box.wide / 2 && Math.abs((x - box.x) * box.dx + (z - box.z) * box.dz) < box.long / 2 + 0.1); }
  const p = track.pointAt(a - 20, at); assert.notEqual(track.surfaceAt(p.x, p.z), 'asphalt'); track.setWater(null);
  for (const o of galleryLamps(track)) assert.ok(o.y - o.ground > 4.6 && o.y - o.ground < 5.75);
});

test('mist: in the valleys on calm mornings, on the walls after rain, none on a dry day; every card near the ground', () => {
  const o = (v) => airOf({ hour: 12, rain: 0, wind: 0.1, wet: 0, ...v });
  assert.deepEqual(o({}), [0, 0, 0]); assert.ok(o({ hour: 6.5 })[0] > 0.9); assert.ok(o({ hour: 6.5, wind: 0.8 })[0] < 0.01); assert.ok(o({ wet: 0.6 })[1] > 0.9); assert.ok(o({ hour: 6.5, clouds: 1 })[0] === 0);
  for (let hour = 0; hour < 24; hour += 0.1) for (const v of [{}, { rain: 0.5, wet: 1 }, { wet: 1 }]) { const a = o({ hour, ...v }), b = o({ hour: hour + 0.1, ...v }); a.forEach((x, k) => assert.ok(x >= 0 && x <= 1 && Math.abs(x - b[k]) < 0.13, `jump at ${hour}`)); }
  assert.equal(dripOf(4900, { rain: 0, wet: 0 }), 0); assert.ok(dripOf(4900, { rain: 0, wet: 1 }) > 0.9); assert.equal(dripOf(4900, { rain: 0.5, wet: 1 }), 0); assert.equal(dripOf(3000, { rain: 0, wet: 1 }), 0);
  const plan = wispPlan(track, land, 0.5); for (const k of [0, 1, 2]) assert.ok(plan.filter((c) => c.kind === k).length > 60);
  for (const c of plan) { assert.ok(Object.values(c).every(Number.isFinite)); assert.ok(c.y - c.h < 60 && c.y > c.h); assert.ok(c.from <= c.till); }
  assert.deepEqual(wispPlan(track, land, 0.5), plan);
});
