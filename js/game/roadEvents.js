// What happens on the expressway: roadworks, broken-down cars, accidents. Two or three per lap, at places drawn from several hundred, never near one
// of the last ten, built far ahead of the player and taken away behind. Here is where everything stands and what it does; the traffic
// (traffic.js) keeps off the closed lanes, js/world/expressway/works.js draws it. Pure JS: no three.js, no DOM.
// Spec: docs/superpowers/specs/2026-12-25-living-expressway-design.md
import { LANE } from '../track/trackDefs.js';
import { STATION } from '../track/stations.js';
import { openings } from '../track/routes.js';
import { KINDS, makeVehicle } from './traffic.js';
import { makeLoose, stepLoose } from './looseThings.js';
import { createEventShare } from './eventShare.js';

/** m between two places; m of free sight a driver has before the first closed metre. */
export const GRID = 10, SIGHT = 160;
/** m ahead of the player where an event is built, and behind where it goes. */
export const BUILD = [700, 1000], GONE = 360;
/** m between two events; m around one of the last KEEP places that are left out. */
export const APART = [1700, 6300], AGAIN = 260, KEEP = 10;
/** On a route in the mountains (js/track/routes.js): m of free sight, m between two events, m left free at its start and before its end; only one lane is ever closed there. */
export const HILLS = Object.freeze({ sight: 115, apart: [1300, 3000], start: 260, end: 520 });
/** m of road an event needs before and behind its first closed metre. */
const BEFORE = 40, LEAST = 190, MOST = 370;

const smooth = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/**
 * All places where something may happen.
 * @returns {{ s: number, room: number, left: boolean, right: boolean, where: 'open'|'bridge'|'tunnel' }[]} s: first closed metre; room: m of road from there; left, right: seen early enough on that side
 */
export function eventSpots(track) {
  const { length: L } = track, wrap = (d) => d - L * Math.round(d / L), spots = spotsOf(track, track.def, 0, L, SIGHT, wrap);
  for (const o of throughRoutes(track)) spots.push(...spotsOf(track, { ...track.def, ...o.def, tunnels: o.def.tunnels, bridges: o.def.bridges, stations: [], base: o.base }, o.base + HILLS.start, o.base + o.length - HILLS.end, HILLS.sight, (d) => d));
  return spots;
}
/** Routes with traffic of their own: from the ring to the ring. */
const throughRoutes = (track) => (track.routes ?? []).filter((o) => !o.parent.number);

function spotsOf(track, def, begin, stop, sight, wrap) {
  const L = track.length, at = {}, eye = {}, over = (d) => track.over(d), base = def.base ?? 0, wall = def.width / 2 + def.runoff, lateral = def.width / 2 - 4.1;
  const inside = (list, d) => (list ?? []).findIndex(([a, b]) => d - base >= a && d - base <= b);
  const zoneOf = (d) => { const t = inside((def.tunnels ?? []).map((o) => [o.from - 12, o.to + 12]), d), b = inside(def.bridges, d); return t >= 0 ? `tunnel${t}` : b >= 0 ? `bridge${b}` : 'open'; };
  const yard = (d) => (base && (d < begin || d > stop)) || def.stations?.some((s) => s.at < L && Math.abs(wrap(d - s.at)) < STATION.long + 25) || openings(track).some(([a, b]) => d > a - 60 && d < b + 40);
  /** Can a driver `sight` m before see the lateral `lat` there, without a barrier or a crest between? */
  const seen = (s, lat) => (base ? [-1.8, 1.8] : [-3.6, 0, 3.6]).every((from) => {
    track.pointAt(over(s - sight), eye); const ex = eye.x + eye.nx * from, ez = eye.z + eye.nz * from, ey = eye.y + 1.4;
    track.pointAt(s, at); const tx = at.x + at.nx * lat, tz = at.z + at.nz * lat, ty = at.y + 1;
    for (let k = 1; k < 16; k++) {
      const t = k / 16, x = ex + (tx - ex) * t, z = ez + (tz - ez) * t; track.pointAt(over(s - sight * (1 - t)), at);
      if (Math.abs((x - at.x) * at.nx + (z - at.z) * at.nz) > wall || ey + (ty - ey) * t < at.y + 0.1) return false;
    }
    return true;
  });
  const spots = [];
  for (let s = base ? Math.ceil(begin / GRID) * GRID : 0; s < stop; s += GRID) {
    const where = zoneOf(s); let room = 0;
    if (Array.from({ length: BEFORE / GRID + 1 }, (_, i) => over(s - i * GRID)).some((d) => yard(d) || zoneOf(d) !== where)) continue;
    while (room < MOST && !yard(over(s + room + GRID)) && zoneOf(over(s + room + GRID)) === where) room += GRID;
    if (room < LEAST) continue;
    const left = seen(s, lateral), right = seen(s, -lateral);
    if (left || right) spots.push({ s, room, left, right, where: where.replace(/\d/, '') });
  }
  return spots;
}

const body = (length, width, height, mass) => Object.freeze({ length, width, height, mass, inertia: Object.freeze({ y: mass * (length * length + width * width) / 12 }) });
/** Vehicles and machines that work here. They do not give way: a car that hits one stops like at a wall. */
export const MACHINES = Object.freeze({
  guard: body(8.2, 2.45, 3.1, 1e7), roller: body(4.3, 2.0, 2.9, 1e7), paver: body(5.8, 2.6, 3.0, 1e7), tipper: body(7.6, 2.45, 2.9, 1e7), lift: body(7.4, 2.4, 3.2, 1e7),
  painter: body(6.4, 2.2, 2.6, 1e7), washer: body(8, 2.45, 3.2, 1e7), digger: body(3.6, 1.9, 2.5, 1e7), generator: body(1.7, 1.0, 1.3, 1e7), tow: body(8.4, 2.4, 2.8, 1e7), crates: body(2.2, 1.3, 1.1, 1e7),
});

/** Jobs of a roadworks site: where it fits, how common, and what stands there one behind the other. */
const JOBS = {
  resurface: { where: ['open'], share: 3, row: ['paver', 'roller', 'tipper'], strip: 'fresh' },
  dig: { where: ['open'], share: 2.4, row: ['digger', 'crates', 'tipper'], strip: 'milled' },
  bridge: { where: ['bridge'], share: 4, row: ['lift', 'crates', 'generator'], strip: null },
  paint: { where: ['open', 'bridge'], share: 1.8, row: ['painter', 'crates'], strip: 'lines' },
  wash: { where: ['tunnel'], share: 4, row: ['washer', 'crates'], strip: 'soaked' },
};

/**
 * @param {object} track contract Track of an expressway
 * @param {{ random?: () => number }} [o]
 */
export function createRoadEvents(track, { random: chance = Math.random } = {}) {
  let random = chance, room = null; // room: eventShare.js in an online room
  const L = track.length, over = (d) => track.over(d), past = (a, b) => track.gap(b, a), spots = eventSpots(track), last = [], at = {}, through = throughRoutes(track);
  /** Cross-section of the road at s. inner(n): m from the middle to where n closed lanes begin; cones: m that their line lies inside of that; hill: a narrow route, no wide shoulder. */
  const sectionOf = ({ width, lanes }, hill) => { const half = width / 2, rim = half - lanes * LANE / 2; return { half, lanes, hill, inner: (n) => half - rim - LANE * n, cones: hill ? 0.2 : 1.35 }; };
  const RING = sectionOf(track.def, false), sections = through.map((o) => sectionOf(o.def, true)), routeAt = (s) => through.findIndex((o) => s >= o.base && s <= o.base + o.length);
  let road = RING; // of the event that is built
  const gates = Array.from({ length: track.def.checkpoints ?? 0 }, (_, i) => i / track.def.checkpoints * L);
  const between = (a, b) => a + (b - a) * random(), pick = (list) => list[Math.floor(random() * list.length)];
  const movers = [], pool = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0, fx: 0, fz: 1, hl: 0, hw: 0, vx: 0, vz: 0, w: 0 }));
  let me = null, way = 0, next = 0, ids = 0, kindBefore = '';

  /** m to drive from the player to s: round the ring, along its route, or from there on to the ring. Infinity: not on its way. */
  function ahead(s) {
    const k = routeAt(me), o = through[k];
    if (!o) return s < L ? over(s - me) : Infinity;
    if (s < L) return o.base + o.length - me + over(s - o.def.to.at);
    return routeAt(s) === k && s > me ? s - me : Infinity;
  }
  const works = {
    /** Events that stand there now: { id, kind 'roadworks'|'breakdown'|'accident', job, side 1 left, -1 right, lanes, s0, s1, s2, things, people, strips, balloons, beacon, rel }. */
    list: [],
    /** For the traffic: closed lanes { from, length, mask (bit per lane), open (nearest open lane on the way from the left or right), speed m/s }. */
    zones: [],
    /** Vehicles and machines that stand there (makeVehicle of traffic.js, + look, fixed). */
    bodies: [],
    /** Light things hit in the last step: how many, and the fastest hit in m/s. */
    hits: 0, hitSpeed: 0, hitKind: '',
    /** All places (eventSpots). */
    spots,
    reset(x, z) {
      while (works.list.length) drop(0);
      last.length = 0; me = track.through(track.project(x, z).dist); way = 0; next = between(1000, 2300); kindBefore = '';
      room?.arrive();
    },
    /**
     * The events of an online room, or drive alone again (null). Before reset().
     * @param {{ me: number, seed: number, age: () => number|null, share: object }|null} o eventShare.js
     */
    join(o) {
      while (works.list.length) drop(0);
      room = o ? createEventShare({ track, works, spots, routes: through, apart: APART, hills: HILLS, reach: BUILD[1], gone: GONE, past, ahead, me: () => me, drop, build(spot, id, rnd) { random = rnd; kindBefore = ''; try { return build(spot, { id }); } finally { random = chance; } } }, o) : null;
    },
    /** The other side of an online room, or null: take(rows, late, from) of a message, pack() for one. */
    get room() { return room; },
    /** Build one now, for tests and pictures. */
    make(spot, o) { return build(spot, o); },
    clear() { while (works.list.length) drop(0); },
    /**
     * One fixed step, before the traffic moves.
     * @param {object} car the player's CarState @param {object[]} vehicles traffic.list @param {number} dt
     */
    step(car, vehicles, dt) {
      const d = track.through(track.project(car.pos.x, car.pos.z).dist), moved = me === null ? 0 : past(d, me), turned = me !== null && routeAt(d) !== routeAt(me);
      me = d;
      if (room) {
        works.hits = 0; works.hitSpeed = 0; if (Math.abs(moved) > 600) { works.reset(car.pos.x, car.pos.z); return; }
        for (let i = works.list.length - 1; i >= 0; i--) { const e = works.list[i]; e.rel = past(e.s1, me); if (past(e.s2, me) < -GONE || e.rel > 1500) drop(i); }
        room.step(dt);
        for (const e of works.list) if (e.rel < 420 && e.s2 - e.s1 + e.rel > -160) things(e, car, vehicles, dt);
        return;
      }
      // It took the other road: what was planned lies on the one it left.
      if (turned && d >= L) next = Math.min(next, way + between(900, 1900)); way += Math.abs(moved) < 600 ? moved : 0; works.hits = 0; works.hitSpeed = 0;
      for (let i = works.list.length - 1; i >= 0; i--) { const e = works.list[i]; e.rel = past(e.s1, me); if (past(e.s2, me) < -GONE || e.rel > 1500) drop(i); }
      if (next - way < BUILD[1]) plan();
      for (const e of works.list) if (e.rel < 420 && e.s2 - e.s1 + e.rel > -160) things(e, car, vehicles, dt);
    },
  };

  /** Draw the next event around the place that is due. */
  function plan() {
    const a = Math.max(BUILD[0], next - way - 150), near = [];
    for (let grow = 150; grow <= 1200 && !near.length; grow += 150) for (const p of spots) {
      const rel = ahead(p.s);
      if (rel >= a && rel <= a + grow && !last.some((s) => Math.abs(past(s, p.s)) < AGAIN)) near.push(p);
    }
    if (!near.length) { next += 300; return; }
    const spot = pick(near), e = build(spot, {});
    last.push(spot.s); if (last.length > KEEP) last.shift();
    next = way + ahead(spot.s) + between(...(spot.s < L ? APART : HILLS.apart));
    kindBefore = e.kind;
  }

  function drop(i) {
    const e = works.list[i]; works.list.splice(i, 1);
    for (let k = works.bodies.length - 1; k >= 0; k--) if (works.bodies[k].event === e.id) works.bodies.splice(k, 1);
    works.zones.splice(works.zones.indexOf(e.zone), 1);
  }

  function build(spot, { kind, job, side, count, length, id }) {
    road = sections[routeAt(spot.s)] ?? RING; const { half, lanes } = road;
    kind ??= (() => { const r = random(), k = r < 0.46 ? 'roadworks' : r < 0.78 ? 'breakdown' : 'accident'; return k === kindBefore && random() < 0.6 ? pick(['roadworks', 'breakdown', 'accident']) : k; })();
    side ??= spot.left && spot.right ? (random() < 0.65 ? 1 : -1) : spot.left ? 1 : -1;
    // Two closed lanes reach the middle, where the car is put back on the road: not at such a place.
    let clear = spot.room; for (const g of gates) { const d = spot.s < L ? past(g, spot.s) : Infinity; if (d > -30) clear = Math.min(clear, d - 30); }
    count ??= kind === 'breakdown' || clear < LEAST ? 1 : random() < 0.5 ? 2 : 1;
    if (road.hill || (count === 2 && clear < LEAST)) count = 1;
    if (count === 2) spot = { ...spot, room: clear };
    const e = { id: id ?? ++ids, count: 0, kind, job: '', side, lanes: count, spot, s0: spot.s, s1: spot.s, s2: spot.s, things: [], people: [], strips: [], balloons: [], beacon: null, rel: past(spot.s, me) };
    if (kind === 'roadworks') roadworks(e, job, length); else if (kind === 'breakdown') breakdown(e); else accident(e);
    let mask = 0; for (let i = 0; i < count; i++) mask |= 1 << (side > 0 ? i : lanes - 1 - i);
    e.zone = { from: over(e.s0), length: e.s2 - e.s0, mask, inward: side, open: side > 0 ? count : lanes - 1 - count, speed: (kind === 'roadworks' ? 17 : 15) - (road.hill ? 4 : 0) };
    works.zones.push(e.zone); works.list.push(e);
    return e;
  }

  // ---- places: s along the road, x outward from the middle of the road on the closed side
  /** World pose at s, x; turn: 0 looks the way of the road, more turns outward. */
  function pose(e, s, x, turn = 0) { const p = track.pointAt(over(s), at), l = e.side * x; return { x: p.x + p.nx * l, z: p.z + p.nz * l, yaw: Math.atan2(p.tx, p.tz) + e.side * turn, s: over(s), l }; }
  function loose(e, kind, model, s, x, turn = 0) { const p = pose(e, s, x, turn), o = makeLoose(kind, model, p.x, track.heightAt(p.x, p.z), p.z, p.yaw); o.phase = random(); o.s = p.s; o.l = p.l; e.things.push(o); return o; }
  function stand(e, look, s, x, turn = 0, { kind = look, spec = MACHINES[look], fixed = true, paint = 0, hazard = false, dark = false } = {}) {
    const p = pose(e, s, x, turn), o = makeVehicle();
    if (kind === 'hatch') paint = (2 * Math.floor(paint * 4) + 0.5) / 8; // the one of the two shapes that the dents fit
    Object.assign(o, { id: -(e.id * 100 + ++e.count), nr: e.count, event: e.id, kind, look, spec, paint, fixed, hazard, dark, state: 'wreck', lane: -1, s: p.s, lat: p.l, x: p.x, z: p.z, yaw: p.yaw, y: track.heightAt(p.x, p.z), rel: past(p.s, me), phase: random() });
    o.car.spec = spec; o.car.forward.x = Math.sin(p.yaw); o.car.forward.z = Math.cos(p.yaw); o.car.pos.x = o.frame[0] = p.x; o.car.pos.y = o.frame[1] = o.y + 0.5; o.car.pos.z = o.frame[2] = p.z;
    works.bodies.push(o); return o;
  }
  const usual = (kind) => { const { length, width, height, mass } = KINDS[kind]; return body(length, width, height, mass); };
  function person(e, pose_, s, x, turn = 0, wear = 'work') { const p = pose(e, s, x, turn); e.people.push({ pose: pose_, wear, x: p.x, y: track.heightAt(p.x, p.z), z: p.z, yaw: p.yaw, s: p.s, l: p.l, phase: random(), size: 0.94 + 0.12 * random() }); }
  /** Boards beside the road before the place, on both sides where there is room. */
  function signs(e, list) {
    const { half, hill } = road, from = hill ? through[routeAt(e.s0)].base + 200 : -Infinity;
    for (const [back, model, both] of list) for (const side of both ? [1, -1] : [1]) {
      const s = over(e.s0 - back), lat = side * e.side * (half + 0.3);
      if (e.s0 - back < from || (track.routes?.length && openings(track).some(([a, b, on]) => s > a - 8 && s < b + 8 && on === Math.sign(lat)))) continue;
      if (track.stationNear?.(s, half + 0.5) || track.def.stations?.some((q) => q.at < L && s < L && Math.abs(past(s, q.at)) < STATION.long + 8 && lat > 0)) continue;
      loose(e, 'sign', model, e.s0 - back, side * (half + (hill ? 0.4 : 0.05)), 0);
    }
  }
  /** Cones from the shoulder in to the line between open and closed lanes, along it, and out again. */
  function coneLine(e, taper, every, out = 18, posts = 3) {
    const { half } = road, edge = road.inner(e.lanes) + road.cones, far = half + 0.35; let k = 0; // edge: a little inside the closed lane
    const put = (s, x) => { k++; if (k % posts === 0) loose(e, 'post', 'post', s, x); else loose(e, 'cone', 'cone', s, x, random() * 6); };
    for (let s = e.s0; s < e.s0 + taper; s += 5.5) put(s, far + (edge - far) * smooth((s - e.s0) / taper));
    for (let s = e.s0 + taper; s < e.s2 - out; s += every) put(s, edge);
    for (let s = e.s2 - out; s <= e.s2; s += 6) put(s, edge + (far - edge) * smooth((s - e.s2 + out) / out));
  }
  const arrowOf = (e) => (e.side > 0 ? 'Right' : 'Left'); // where the traffic has to go

  function roadworks(e, job, length) {
    const fits = Object.entries(JOBS).filter(([, j]) => j.where.includes(e.spot.where)); let r = random() * fits.reduce((n, [, j]) => n + j.share, 0);
    e.job = job ?? (fits.find(([, j]) => (r -= j.share) <= 0) ?? fits.at(-1))[0];
    const { half, hill } = road, inner = road.inner(e.lanes), mid = inner + LANE / 2, one = hill ? 'N' : `${e.lanes}`; // N: a road of three lanes
    const { row, strip } = JOBS[e.job], taper = e.lanes === 2 ? 95 : hill ? 42 : 55, room = e.spot.room - taper - 10;
    length = Math.min(room, length ?? between(Math.max(75, room * 0.35), Math.min(250, room)));
    e.s1 = e.s0 + taper; e.s2 = e.s1 + length;
    signs(e, [[430, 'work500', true], [270, 'work300', true], [130, `closed${arrowOf(e)}${one}`, true], [55, hill ? 'limit40' : 'limit', true]]);
    loose(e, 'sign', 'flagman', e.s0 + 5, half + 0.35);
    coneLine(e, taper, e.job === 'paint' ? 12 : 9);
    // The first thing a careless car meets: a heavy lorry with a cushion and a lit arrow.
    stand(e, 'guard', e.s1 + 9, e.lanes === 2 ? 2.1 : mid).arrow = arrowOf(e);
    if (e.lanes === 2) stand(e, 'guard', e.s1 - 16, 5.7).arrow = arrowOf(e);
    // The machines with their backs to the barrier: the crew stands in the gap behind them, where no car fits in.
    const deep = half - 2, from = e.s1 + 30, until = e.s2 - 14, step = (until - from) / row.length; let s = from + MACHINES[row[0]].length / 2; const taken = [];
    row.forEach((look, i) => {
      const { length: long } = MACHINES[look], x = deep + (2.5 - MACHINES[look].width) / 2;
      if (s + long / 2 > until + 8) return;
      stand(e, look, s, x, 0, { paint: random() }); taken.push([s - long / 2 - 2, s + long / 2 + 2]);
      person(e, pick(['shovel', 'stand', 'point']), s - long * 0.2, half + 0.5, pick([-1.5, 0.3, 2.8]));
      if (long > 5) person(e, pick(['stand', 'kneel', 'phone']), s + long * 0.28, half + 0.45, pick([3.1, -1.4, 0.2]));
      s += Math.max(long / 2 + MACHINES[row[i + 1] ?? look].length / 2 + 4, Math.min(step, 46));
    });
    for (let q = from - 8, k = 0; q < until && k < 3; q += Math.max(26, (until - from) / 2.2), k++) e.balloons.push(light(e, q));
    for (let q = e.s1 + 20; q < e.s2 - 24; q += 15) if (random() < 0.7 && !(hill && taken.some(([a, b]) => q > a && q < b))) loose(e, 'bar', random() < 0.5 ? 'barA' : 'barB', q, inner + (hill ? 1.4 : 2.3), Math.PI / 2 + between(-0.15, 0.15));
    if (strip) {
      const line = hill ? inner : inner + 1, wide = strip === 'lines' ? [line - 0.08, line + 0.08] : [e.lanes === 2 ? line + LANE + 0.2 : line + (hill ? 0.35 : 0.6), half - 0.2];
      e.strips.push({ kind: strip, s0: strip === 'lines' ? e.s1 + 4 : from - 12, s1: strip === 'milled' ? from + 34 : until - 4, a: e.side * wide[0], b: e.side * wide[1] });
    }
  }
  /** A light balloon on its generator. */
  function light(e, s) { const o = stand(e, 'generator', s, road.half + 0.25, 0, { paint: random() }); return { x: o.x, y: o.y + 4.6, z: o.z, s: o.s, l: o.lat, body: o }; }

  function breakdown(e) {
    const { half, hill } = road, kind = pick(['saloon', 'hatch', 'tall', 'van', 'saloon', 'hatch']), towed = random() < 0.45 && e.spot.room > 120, x = half - 1.05, car = e.s0 + 58;
    e.job = towed ? 'towed' : 'alone'; e.s1 = car - 6; e.s2 = car + (towed ? 34 : 14);
    loose(e, 'triangle', 'triangle', e.s0 + 4, half - 2.2); for (const [d, l] of [[14, 0.4], [25, 1.3], [37, 2.1]]) loose(e, 'flare', 'flare', e.s0 + d, half + 0.4 - l);
    stand(e, 'broken', car, x, between(-0.05, 0.06), { kind, spec: usual(kind), fixed: false, paint: random(), hazard: true, dark: true }).bonnet = kind !== 'van' && random() < 0.75;
    if (!towed) return;
    signs(e, [[140, `closed${arrowOf(e)}${hill ? 'N' : 1}`, true]]);
    for (let k = 0; k < 8; k++) loose(e, 'cone', 'cone', e.s0 + 6 + k * 6, half + 0.3 - 3.4 * smooth(k / 7));
    for (let k = 0; k < 5; k++) loose(e, 'cone', 'cone', car - 2 + k * 8, half - 3.2);
    stand(e, 'tow', car + 14, half - 1.9, 0, { paint: random() });
    person(e, 'phone', car + 12, half + 0.5, 2.6, 'plain'); person(e, 'point', car + 15.4, half + 0.5, -2.7);
  }

  function accident(e) {
    const { half, hill } = road, two = e.lanes === 2, mid = two ? 3.9 : hill ? 3.6 : 5.6, taper = two ? 46 : 32, [a, b] = [pick(['saloon', 'hatch', 'tall']), pick(['saloon', 'hatch', 'van', 'tall'])];
    e.job = two ? 'wide' : 'narrow'; e.s1 = e.s0 + taper; e.s2 = e.s1 + 88;
    signs(e, [[300, 'accident', true], [120, `closed${arrowOf(e)}${hill ? 'N' : e.lanes}`, true]]);
    for (const d of [70, 48, 26]) loose(e, 'flare', 'flare', e.s0 - d, half + 0.2);
    coneLine(e, taper, 10, 12, 99);
    const police = stand(e, 'police', e.s1 + 7, two ? 2.4 : hill ? 3.6 : 5.2, 0.42, { kind: 'saloon', spec: { ...usual('saloon'), mass: 1e7 }, paint: 0 });
    if (two) stand(e, 'police', e.s1 - 9, 6.1, 0.3, { kind: 'tall', spec: { ...usual('tall'), mass: 1e7 }, paint: 0 });
    e.beacon = { s: police.s, l: police.lat, y: 1.7 };
    const crash = (kind, s, x, turn, paint) => { const o = stand(e, 'crash', s, x, turn, { kind, spec: usual(kind), fixed: false, paint, hazard: random() < 0.6, dark: true }); o.bent = random() < 0.5 ? 1 : 0; return o; };
    crash(a, e.s1 + 34, mid + (hill ? 0.35 : 0.7), (hill ? between(0.45, 0.75) : between(0.9, 1.5)) * (random() < 0.5 ? 1 : -1), random()); crash(b, e.s1 + 42, mid + (two ? -0.6 : 0.3), between(2.6, 3.5), random());
    stand(e, 'ambulance', e.s1 + 62, half - 1.75, 0, { kind: 'van', spec: { ...usual('van'), mass: 1e7 }, paint: 0 });
    person(e, 'stand', e.s1 + 60.5, half + 0.45, -1.5, 'medic'); person(e, 'phone', e.s1 + 63.4, half + 0.45, 2.7, 'plain');
    for (let k = 0; k < 7; k++) loose(e, 'part', `part${k % 3}`, e.s1 + between(24, 50), mid + between(-1.6, 2.4), random() * 6);
    loose(e, 'tyre', 'tyre', e.s1 + between(26, 52), mid + 1.5, random() * 6);
    e.strips.push({ kind: 'skid', s0: e.s0 + 6, s1: e.s1 + 34, a: e.side * (mid - 2.4), b: e.side * (mid + 1.4) }, { kind: 'glass', s0: e.s1 + 26, s1: e.s1 + 50, a: e.side * (mid - 2), b: e.side * (mid + 2.6) });
  }

  // ---- what lies in the way of a car
  function mover(n, o, x, y, z, fx, fz, spec, v, w) { const m = pool[n] ?? (pool[n] = { ...pool[0] }); m.x = x; m.y = y; m.z = z; m.fx = fx; m.fz = fz; m.hl = spec.length / 2; m.hw = spec.width / 2; m.vx = v.x; m.vz = v.z; m.w = w; movers.push(m); }
  function things(e, car, vehicles, dt) {
    movers.length = 0; let n = 0;
    const f = car.forward, l = Math.hypot(f.x, f.z) || 1; mover(n++, car, car.pos.x, car.pos.y - 0.5, car.pos.z, f.x / l, f.z / l, car.spec, car.vel, car.angVel.y);
    for (const list of [vehicles, works.bodies]) for (let i = 0; i < list.length && n < 12; i++) { const o = list[i]; if (o.state === 'loose' && (!room || o.owner === room.me)) mover(n++, o, o.x, o.y, o.z, o.car.forward.x, o.car.forward.z, o.spec, o.vel, o.yawRate); }
    for (let i = 0; i < e.things.length; i++) {
      const o = e.things[i]; if (o.state === 'rest') { const m = movers[0], dx = o.x - m.x, dz = o.z - m.z; if (n === 1 && dx * dx + dz * dz > 25) continue; }
      const flew = o.state === 'fly', v = stepLoose(o, movers, track, dt, random);
      if (room) { if (v > 0) room.hit(o); else if (flew && o.state === 'rest') room.rest(o); }
      if (v > 0) { works.hits++; if (v > works.hitSpeed) { works.hitSpeed = v; works.hitKind = o.kind; } }
    }
  }
  return works;
}
