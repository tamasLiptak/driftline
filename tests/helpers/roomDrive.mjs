// Players of a simulated room (room.mjs) who drive on the expressway among the shared traffic, the way js/main.js does it.
import { createTraffic } from '../../js/game/traffic.js';
import { createRoadEvents } from '../../js/game/roadEvents.js';
import { createBodies } from '../../js/net/bodies.js';
import { createCar } from '../../js/physics/car.js';
import { buildSpec } from '../../js/physics/specs.js';
import { packFrame, FRAME_SIZE } from '../../js/physics/frame.js';

const DT = 1 / 120, FRAME = 1000 / 60;

/** o: s along the road, lat, v m/s: the car is carried along; drive(p, t): may change them */
export function driver(track, net, o) {
  const car = createCar(buildSpec('kaido86'), 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }), bodies = createBodies(), works = o.events ? createRoadEvents(track) : null, sim = createTraffic(track, works ? { works } : {}), frame = new Array(FRAME_SIZE), at = {};
  const p = { net, car, sim, works, bodies, s: o.s, lat: o.lat ?? 0, v: o.v ?? 0, paused: false, hits: [], drive: o.drive ?? null, old: !!o.old, off: false };
  const others = () => bodies.list.map((b) => ({ id: b.id, car: b.car, spec: b.spec, late: net.lateOf(b.id), carries: !!net.players.get(b.id)?.carries }));
  p.put = () => {
    const q = track.pointAt(p.s, at), yaw = Math.atan2(q.tx, q.tz); car.pos.x = q.x + q.nx * p.lat; car.pos.z = q.z + q.nz * p.lat; car.pos.y = q.y + 0.5;
    car.vel.x = q.tx * p.v; car.vel.z = q.tz * p.v; car.forward.x = q.tx; car.forward.z = q.tz; car.quat && Object.assign(car.quat, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  };
  p.put();
  net.on('traffic', (m) => { if (!p.old) sim.room?.take(m.rows, m.late); });
  net.on('works', (m) => { if (!p.old) works?.room?.take(m.rows, m.late, m.id); });
  p.enter = () => { if (!p.old) sim.setLevel(net.traffic); if (!p.old) sim.join({ me: net.id, seed: net.seed, age: () => net.age() }); bodies.update(net, 0); sim.room?.meet(others(), net.players.size - 1); if (!p.old) works?.join({ me: net.id, seed: net.seed, age: () => net.age(), share: sim.room }); if (!p.old) works?.reset(car.pos.x, car.pos.z); if (!p.old) sim.reset(car.pos.x, car.pos.z); };
  p.jump = (s) => { p.s = s; p.put(); if (!p.old) sim.makeRoom(car.pos.x, car.pos.z); };
  p.frame = (t) => {
    if (p.paused || p.off) return;
    p.drive?.(p, t); bodies.update(net, FRAME / 1000);
    sim.room?.meet(others(), net.players.size - 1);
    for (let k = 0; k < 2; k++) { p.s = track.over(p.s + p.v * DT); p.put(); if (!p.old) { works?.step(car, sim.list, DT); if (works?.hits) p.knocks = (p.knocks ?? 0) + works.hits; const hit = sim.step(car, DT); if (hit) p.hits.push({ t, id: hit.vehicle?.id, hard: hit.hard }); p.put(); } }
    net.sendState(packFrame(car, frame), false, 0, 0, sim.room ? sim.room.pack : null, works?.room ? works.room.pack : null);
  };
  return p;
}

/** Everybody drives for so many seconds; look(t) after every frame. */
export function drive(rig, players, seconds, look = () => {}) {
  for (let k = 0; k < seconds * 60; k++) { rig.pass(FRAME); for (const p of players) p.frame(rig.t / 1000); look(rig.t / 1000, k); }
}

/** What two players see of the vehicles that both must see: how far apart in m, and the ones only one of them has. */
export function compare(track, a, b, { back = -150, ahead = 500 } = {}) {
  const inside = (o, p) => { const d = track.gap(p.s, o.s); return d > back && d < ahead; }, out = { apart: [], sliding: [], only: 0, both: 0 };
  for (const [p, q] of [[a, b], [b, a]]) for (const o of p.sim.list) {
    if (!inside(o, a) || !inside(o, b)) continue;
    const other = q.sim.list.find((x) => x.id === o.id);
    if (!other) { out.only++; continue; }
    if (p === b) continue;
    out.both++; (o.state === 'drive' && other.state === 'drive' ? out.apart : out.sliding).push(Math.hypot(o.x - other.x, o.z - other.z));
  }
  return out;
}
export const share = (list, q) => { const s = [...list].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
/** Pairs of vehicles of one player that stand in each other. */
export function overlaps(track, p) {
  let n = 0; const l = p.sim.list;
  for (let i = 0; i < l.length; i++) for (let k = 0; k < i; k++) if (l[i].road === l[k].road && Math.abs(l[i].lat - l[k].lat) < 1.4 && Math.abs(track.gap(l[i].s, l[k].s)) < (l[i].spec.length + l[k].spec.length) / 2 - 0.5) n++;
  return n;
}

/** A driver who weaves: the lane with the most room, slower behind somebody. */
export function weave(top) {
  return (p) => {
    const lanes = track_(p).lanes, lat = (i) => ((lanes - 1) / 2 - i) * 3.5; let best = 0, room = -1;
    const free = (l) => { let d = 200; for (const o of p.sim.list) if (Math.abs(o.lat - l) < 2.4 && o.road === p.sim.ownRoad) { const g = o.rel - o.spec.length / 2 - 2.6; if (g > -o.spec.length - 5 && g < d) d = Math.max(0, g); } return d; };
    for (let i = 0; i < lanes; i++) { const d = free(lat(i)) - 6 * Math.abs(lat(i) - p.lat); if (d > room) { room = d; best = lat(i); } }
    const go = free(p.lat), want = Math.min(top, 18 + go * 0.8), side = best - p.lat, step = Math.sign(side) * Math.min(Math.abs(side), 4 / 60);
    // Only over when nobody is beside.
    if (!p.sim.list.some((o) => o.road === p.sim.ownRoad && Math.abs(o.rel) < o.spec.length / 2 + 4 && Math.abs(o.lat - p.lat - step * 12) < 2)) p.lat += step;
    p.v += Math.max(-9 / 60, Math.min(4 / 60, want - p.v)); if (go < 3) p.v = Math.max(0, p.v - 12 / 60);
  };
}
const track_ = (p) => p.sim.ownRoad;
