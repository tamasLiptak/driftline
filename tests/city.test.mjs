// The city of the expressway and what stands at the road: nothing in either carriageway, in a tunnel or on a fuel station.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { STATION } from '../js/track/stations.js';
import { KINDS } from '../js/game/traffic.js';
const { createLand } = await import('../js/world/expressway/shore.js');
const { CITY, cityPlan, touch } = await import('../js/world/expressway/cityPlan.js');
const { GANTRIES, SCREENS, createRoadside } = await import('../js/world/expressway/roadside.js');
const { depthIn } = await import('../js/world/expressway/tubeLight.js');
const { lampPosts, STREET } = await import('../js/world/expressway/streetLamps.js');
const { rangeAt } = await import('../js/world/expressway/mountain.js');
const { dense } = await import('../js/world/expressway/canopy.js');

const def = ALL_TRACKS.find((d) => d.dams), track = buildTrack(def), land = createLand(track), L = track.length, plan = cityPlan(track, land, 520), at = {};
/** A drawing surface that takes every call: node has none. */
const paper = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 100 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: paper }) };

test('no house and no street of the city lies over a carriageway, a tunnel or a fuel station', () => {
  assert.ok(plan.houses.length > 700, `${plan.houses.length} houses`);
  for (const o of [...plan.houses, ...plan.streets]) {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const a = (i / 8 - 0.5) * o.w, b = (j / 8 - 0.5) * o.deep, c = Math.cos(o.yaw), s = Math.sin(o.yaw), x = o.x + a * c + b * s, z = o.z - a * s + b * c;
      if (Math.abs(x - 800) > 2600) continue;
      const near = land.roadNear(x, z); if (near > 110) continue;
      const p = track.project(x, z, undefined, at);
      assert.ok(p.lateral > 12 || p.lateral < (track.routeOf(p.dist) ? -12 : -32), `${o.street ? 'street' : o.front} at ${p.dist}, ${p.lateral}`);
      if (o.street) continue;
      assert.ok(depthIn(def.tunnels, p.dist) < -20 || Math.abs(p.lateral) > 60, `house at a tunnel, ${p.dist}`);
      for (const y of track.stations) if (p.lateral > 0 && Math.abs(p.dist - y.at) < STATION.long) assert.ok(p.lateral > STATION.depth, `house on ${y.name}`);
    }
  }
});

test('houses do not stand in each other, and the rows close both sides of the road', () => {
  const h = plan.houses; for (let i = 0; i < h.length; i++) for (let j = 0; j < i; j++) assert.ok(!touch(h[i], h[j]), `${i} in ${j}`);
  for (const side of [1, -1]) for (let d = CITY.from + 100; d < CITY.to - 160; d += 100) assert.ok(h.some((o) => o.row < 5 && o.side === side && Math.abs(o.d - d) < 90), `gap at ${d}, side ${side}`);
  assert.ok(Math.max(...h.map((o) => o.high)) > 110 && h.every((o) => o.high > 14));
});

test('the plan is the same every time and grows with the tier', () => {
  const again = cityPlan(track, land, 520), small = cityPlan(track, land, 100);
  assert.deepEqual(again.houses.map((o) => [o.x, o.z, o.high]), plan.houses.map((o) => [o.x, o.z, o.high]));
  assert.ok(small.houses.length < plan.houses.length - 350);
});

test('gantries, noise walls, blades and joints leave the road free', () => {
  for (const [d] of GANTRIES) { assert.ok(depthIn(def.tunnels, d) < -30, `gantry in a tunnel at ${d}`); for (const s of track.stations) assert.ok(Math.abs(d - s.at) > STATION.split + 10, `gantry at ${s.name}`); }
  for (const [a, b, side] of SCREENS) { assert.ok(depthIn(def.tunnels, a) < 0 && depthIn(def.tunnels, b) < 0); if (side > 0) for (const s of track.stations) assert.ok(b < s.at - STATION.long || a > s.at + STATION.long, `noise wall ${a} at ${s.name}`); }
  const group = new THREE.Group(), flat = new THREE.DataTexture(new Uint8Array(4), 1, 1), r = createRoadside(group, track, { map: null, noise: flat, lit: true, onDam: land.onDam });
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), tall = Math.max(...Object.values(KINDS).map((k) => k.height)); let seen = 0;
  r.root.traverse((o) => {
    if (!o.isMesh) return; const P = o.geometry.attributes.position;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) { if (o.isInstancedMesh) o.getMatrixAt(k, m); else m.identity(); for (let i = 0; i < P.count; i += 1) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); const p = track.project(v.x, v.z, undefined, at), up = v.y - track.pointAt(p.dist, {}).y; seen++;
      if (up > 0.2 && up < tall + 0.6) assert.ok(track.routeOf(p.dist) ? Math.abs(p.lateral) > track.routeOf(p.dist).half + track.routeOf(p.dist).def.runoff + 0.2 : p.lateral > 9.2 || (p.lateral < -9.2 && p.lateral > -10.6) || p.lateral < -29, `in the road at ${p.dist.toFixed(0)}, ${p.lateral.toFixed(1)}, ${up.toFixed(1)}`);
    } }
  });
  assert.ok(seen > 5000); r.dispose(); assert.equal(group.children.length, 0);
});

test('lamp posts stand between the carriageways, not in tunnels', () => {
  const posts = lampPosts(track); assert.ok(posts.length > 180);
  for (const o of posts) { const p = track.project(o.x, o.z, undefined, at); assert.ok(Math.abs(p.lateral - STREET.mid) < 0.6, `post at ${p.dist}, ${p.lateral}`); assert.ok(depthIn(def.tunnels, p.dist) < 1, `post in a tunnel at ${p.dist}`); }
});

test('ranges rise from nothing to a crest; the forest keeps away from road and beach', () => {
  const o = { from: 10, to: 60, d: 12, high: 0.9, low: 0.4, seed: 5 };
  assert.ok(rangeAt(o, 35, 0) < 0.05 && rangeAt(o, 35, 0.8) > 0.1 && rangeAt(o, 10, 0.8) < 1e-6 && rangeAt(o, 60, 0.8) < 1e-6);
  assert.equal(dense(500, 900, 300, 20, 1), 0); assert.equal(dense(500, 900, 10, 300, 1), 0); assert.equal(dense(500, 900, 300, 300, 0), 0);
});
