// Traffic of an expressway (TrackDef.lanes): ordinary cars, vans, buses and trucks around the player, new in every run.
// A stream of vehicles rolls along the road; only the stretch around the player exists. Each keeps its lane, follows the one
// ahead and brakes behind the player. After a hard hit a vehicle is a free body that slides, spins and stays with hazard lights.
// Contact with the player's car is js/game/contact.js, as between the cars of a room. Pure JS: no three.js, no DOM.
// Spec: docs/superpowers/specs/2026-12-25-akagane-expressway-design.md
// A route that leaves the ring and comes back (js/track/routes.js) has its own stream; some of the ring drive on to it, and all of it merges into the ring.
import { LANE } from '../track/trackDefs.js';
import { ROUTE } from '../track/routes.js';
import { createContact, overlap } from './contact.js';
import { createShare } from './trafficShare.js';
import { createWayThrough } from './wayThrough.js';

/** m ahead of and behind the player in which vehicles exist. */
export const AHEAD = 560, BEHIND = 170;
/** m around the player that stay empty at a start or a respawn. */
export const CLEAR_BACK = 45, CLEAR_AHEAD = 95;
/** m of road within which one lane is always free: nobody drives four abreast. */
export const GAP = 30;
/** m/s of impact from which a hit is hard: it ends the drift, and the vehicle gives up. */
export const HARD = 4.5;
/** Vehicles at most (high traffic: LEVELS). */
export const MOST = 72;

/** Size in m and mass in kg; `slow`: only on the left lanes, at truck speed; share: how common it is. */
export const KINDS = Object.freeze({
  saloon: { length: 4.56, width: 1.78, height: 1.43, mass: 1350, share: 0.3 },
  hatch: { length: 3.96, width: 1.72, height: 1.47, mass: 1080, share: 0.24 },
  tall: { length: 4.64, width: 1.9, height: 1.74, mass: 1650, share: 0.18 },
  van: { length: 5.1, width: 1.94, height: 2.32, mass: 2100, share: 0.12 },
  bus: { length: 11.2, width: 2.5, height: 3.2, mass: 12500, share: 0.06, slow: true },
  truck: { length: 15.9, width: 2.5, height: 4, mass: 19000, share: 0.1, slow: true },
});
const NAMES = Object.keys(KINDS);

const STREAM = 25;               // m/s, mean speed of the traffic
const LANE_SPEED = [21.5, 24.5, 27, 29.5]; // m/s from the left lane to the right one
const TRUCK_SPEED = 23;          // m/s
const FOLLOW = { a: 1.6, b: 3, stand: 4 }; // following: m/s², m/s², m
const WAY = { length: 200, speed: 25, hill: 19, sway: 0.5, pace: 0.35 }; // high traffic: m of road looked at for a way through; m/s of everybody on the ring and on a route; m/s and 1/s of the play in it
const MAX_BRAKE = 8, HALT = 3;
const STEER = { back: 2.2, damp: 2.6 };  // how a nudged vehicle comes back to its lane
const LOOSE_DV = 1.8;            // m/s a hit must change a vehicle's speed by to throw it off its line
const SLIDE = { along: 3.6, across: 6.8, spin: 1.1 }; // m/s² of a sliding body, 1/s for its turning
const WALL_BOUNCE = 0.25;
const KNOCK = 0.15;              // restitution between two vehicles
const MAX_SPIN = 3.2;            // rad/s
const YAW_SHARE = 0.6;
/** Before closed lanes (js/game/roadEvents.js): m from which drivers look for a gap; m/s² they slow down with; m of free lane kept within a narrow place; share of the usual traffic that comes there. */
const MERGE = { from: 300, slow: 1.1, gap: 12, share: 0.42 };
/** Routes. share: of the usual traffic; stream m/s; most m/s; grip m/s² in curves (cars, heavy ones), slow: m/s² they brake with before one; climb: m/s of a heavy one up a slope (rise per m). */
const ROUTES = { share: 0.6, stream: 17.5, most: 23, grip: [3.3, 2.1], slow: 1.2, step: 10, climb: (rise) => 23 - 105 * Math.max(0, rise - 0.015) };
/** Beside the road that a route leaves. near: m from fork or joint within which the other road has traffic; early: m before the fork in which one makes up its mind, leave: chance per lane; from: m from the first metre of a route from which one moves over.
 *  line: m before the joint from which three lanes become one (two: line2). The rest follows from how a route opens and closes (makeRoad). */
const JOIN = { near: 720, early: 1500, leave: [0.55, 0.35], from: -15, speed: 21, line: 460, line2: 300 };
/** High traffic at closed lanes drives slowly for a long way before and after them, so the road stays full although fewer get past: m/s there, m before, m/s² towards them and away from them, and m after; who is slower than aside in an open lane moves on to the next open one. */
const CRAWL = { v: 14, from: 450, slow: 0.9, go: 0.3, to: 650, aside: 8 };
/** High traffic where the road is thin, as past closed lanes (refill): m ahead of every player from which new ones may appear, m between two places looked at, m to each side that count, vehicles there at least; places in the list kept for others. */
const REFILL = { from: 330, step: 30, beside: 17, least: 2, spare: 12 };
/** High traffic keeps its gaps (evenOut), m between bumpers along the road, to who is next in the lanes beside: near, about a car's length, is what a car can drift through, and who is closer than pair goes there; over far a hole closes. 1/s of the pull; m/s at most; shares of those who do not mind somebody right beside them and of those who close up to a pair; s one who made way stays out of a pair; m before closed lanes from which they line up to merge. */
const EVEN = { near: 7, pair: 14, far: 24, pull: 0.5, most: 3, easy: 0.06, close: 0.4, apart: 20, zip: 600 };
/** High traffic, when the way through ahead of the player has closed (openUp): s between two looks; m/s on top for who opens it, for s; m within which the one before goes along. */
const OPEN = { every: 0.25, faster: 4, hold: 0.6, near: 25 };
/** The traffic modes (TRAFFICS of js/world/conditions.js). open, mixed, dense: chance of a vehicle per lane and chunk; chunk: m of the stream that are filled at once; gap: one lane is free within so many m between bumpers, where new ones come in and for who drives;
 *  time: s one keeps behind another; most: vehicles at most; held: share that comes where lanes are closed ahead, first: of the first one of a chunk; hill: share of the usual on a route at least; leave: of those who would take an exit; clear: m kept free behind and ahead of a player who starts;
 *  tight: where they are so close, one holds back for somebody who changes over only where that leaves room (roomIn wants 3 m), and brakes for the new lane from the start of a change;
 *  weave: all lanes may be taken, new ones come in only where a way through stays (wayThrough.js) with so many m for a change of lane, and all drive equally fast, so it stays open. 0: a lane is always free;
 *  pair: chance that one comes in a lane that is left empty to let them drive staggered; skew: 1 or more, how close the vehicles of one chunk come to those of the next. */
const USUAL = { open: 0.07, mixed: 0.3, dense: 0.85, chunk: 40, gap: [GAP * 0.6, GAP + 12], time: 1.1, most: MOST, tight: false, weave: 0, held: MERGE.share, first: MERGE.share, hill: 0, leave: 1, clear: [CLEAR_BACK, CLEAR_AHEAD] };
const LEVELS = { none: { ...USUAL, open: 0, mixed: 0, dense: 0 }, low: { ...USUAL, open: 0.03, mixed: 0.13, dense: 0.36 }, medium: USUAL, high: { open: 1, mixed: 1, dense: 1, held: 0, first: 0.8, hill: 1, leave: 0.5, clear: [45, 45], chunk: 20, gap: [0, 1], time: 0.3, most: 98, tight: true, weave: 1, pair: 0.15, skew: 3 } };
const RUBBLE_BACK = 110;         // m behind the player at which a vehicle that stands is taken away

/** Lateral of a lane's middle, m to the left of the centre line. Lane 0 is the left one. */
export const laneAt = (lane, lanes) => ((lanes - 1) / 2 - lane) * LANE;

/** An empty vehicle: what this file moves, contact.js hits and the view draws. */
export function makeVehicle() {
  return {
    id: 0, kind: '', paint: 0, spec: null, lane: 0, s: 0, lat: 0, latV: 0, v: 0, want: 0, yaw: 0, x: 0, y: 0, z: 0,
    /** 'drive', or 'loose' while it slides after a hit, or 'wreck' once it stands. */
    state: 'drive', braking: false, hazard: false, rel: 0, yieldTo: -1,
    /** Belongs to an event of the road (roadEvents.js) and does not budge; merging: the lane it wants to change to, or -1. */
    fixed: false, merging: -1, hurry: 0, even: 0,
    /** The road it is on; lane -1 of the ring lies to the left of it, where a route opens (exit: the one it wants to take) or ends (join). */
    road: null, exit: null, join: null,
    // What contact.js reads of another car.
    car: { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, spec: null }, frame: [0, 0, 0], vel: { x: 0, z: 0 }, push: { x: 0, z: 0 },
    yawRate: 0, solid: true, clear: true, ghost: false,
    // In an online room (trafficShare.js): whose it is, how often that has changed and when, last heard of and sent, what its place is still off.
    owner: 0, turn: 0, since: 0, heard: 0, sent: 0, due: false, need: 0, netV: 0, acc: 0, offS: 0, offL: 0, offX: 0, offZ: 0, offYaw: 0,
  };
}

const NOTHING = Object.freeze([]);
/**
 * @param {object} track contract Track of a closed road with `def.lanes`
 * @param {{ random?: () => number, works?: { zones: object[], bodies: object[] } }} [opts] works: createRoadEvents() of roadEvents.js
 */
export function createTraffic(track, { random = Math.random, works = null } = {}) {
  const zones = works?.zones ?? NOTHING, bodies = works?.bodies ?? NOTHING;
  const L = track.length, contact = createContact();
  /** The ring and the routes, each with a stream of its own: way: the player's place along it (on the ring without the jump at the line), flow: m the stream has moved, lo, hi: the stretch of it that is filled. */
  const makeRoad = (o) => ({ route: o, base: o?.base ?? 0, length: o?.length ?? L, lanes: o?.def.lanes ?? track.def.lanes, room: (o ? o.def.width / 2 + (o.def.runoff ?? track.def.runoff ?? 0) : 0), l: o?.def.from.l ?? 0, share: o ? o.def.traffic ?? ROUTES.share : 1, stream: o ? ROUTES.stream : STREAM,
    // parent: the road it leaves; until, part: m from its start up to which one may still move over, and where one is on it; clear, line: nobody new before and behind these;
    // take: m before its end where its last lane counts as beside the parent, last: m behind the joint where one has to be over; heavy: lorries and buses use it.
    parent: null, heavy: !o || o.def.lanes > 2, ...(o && { until: o.split[0] / 2, part: o.split[0] * 0.8, clear: o.split[0] + 34, line: o.def.lanes > 2 ? JOIN.line : JOIN.line2, take: o.open[1] * 0.9, last: o.def.to.taper * 0.72 }),
    limit: o ? limits(o) : null, on: false, way: 0, flow: 0, lo: 0, hi: 0, mood: 'mixed', moodLeft: 0, shift: 0 });
  const roads = [makeRoad(null), ...(track.routes ?? []).filter((o) => o.def.traffic !== 0).map(makeRoad)], ringRoad = roads[0];
  for (const r of roads) if (r.route) r.parent = roads.find((q) => (q.route?.number ?? 0) === r.route.parent.number);
  const sameRoad = (a, b) => Math.floor(a / ROUTE) === Math.floor(b / ROUTE);
  const roadOf = (s) => { if (roads.length > 1 && s >= roads[1].base) for (let i = 1; i < roads.length; i++) if (s >= roads[i].base && s <= roads[i].base + roads[i].length) return roads[i]; return ringRoad; };
  const over = (s) => track.over(s);
  /** m from b to a along the road. */
  const past = (a, b) => (a < ROUTE && b < ROUTE ? a - b - L * Math.round((a - b) / L) : track.gap(b, a));
  /** A lateral on road b as one on road a: both lie side by side where they part and meet. */
  const across = (a, b, lat) => (a === b ? lat : b.parent === a ? lat + b.l : a.parent === b ? lat - a.l : 1e3);

  /** m/s that the curves of a route allow every ROUTES.step m, for cars and for heavy ones; those brake in time, and climb slowly. */
  function limits(o) {
    const n = Math.ceil(o.length / ROUTES.step) + 1, p = {}, out = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      const u = o.base + Math.min(o.length, i * ROUTES.step), y = track.pointAt(Math.max(o.base, u - 15), p).y, rise = (track.pointAt(Math.min(o.base + o.length, u + 15), p).y - y) / 30, k = Math.abs(track.pointAt(u, p).curvature);
      for (const h of [0, 1]) out[h][i] = Math.min(ROUTES.most, Math.sqrt(ROUTES.grip[h] / Math.max(k, 1e-4)), h ? ROUTES.climb(rise) : Infinity);
    }
    for (const v of out) for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ROUTES.slow * ROUTES.step));
    return out;
  }
  const list = [], free = [], near = [], at = {}, spot = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const event = { impact: 0, hard: false, pos: { x: 0, y: 0, z: 0 }, nx: 0, nz: 0, vehicle: null };
  const boxA = { x: 0, z: 0, fx: 0, fz: 1, hl: 0, hw: 0 }, boxB = { ...boxA };
  let stop = Infinity;           // atZone()
  let time = 0;                  // s driven
  let me = 0;                    // the player's place along the road, m
  let ids = 0;
  let room = null;               // trafficShare.js in an online room
  let level = USUAL;             // setLevel()
  /** Share of the usual traffic on a road; a quiet one stays quiet. */
  const shareOf = (road) => (road.share < 0.5 ? road.share : Math.max(road.share, level.hill));

  /** Lanes that are closed for a vehicle at s, with `before` m to go or `after` m past the end, as bits. */
  function closedAt(s, before = 0, after = 0) {
    let mask = 0;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], d = past(s, z.from); if (sameRoad(z.from, s) && d > -before && d < z.length + after) mask |= z.mask; }
    return mask;
  }
  /** The place with closed lanes ahead of s or around it, else null. */
  function zoneAhead(s, reach) {
    let best = null, near = Infinity;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], d = past(z.from, s); if (sameRoad(z.from, s) && d < reach && d > -z.length - 12 && d < near) { near = d; best = z; } }
    return best;
  }
  const SPECS = Object.fromEntries(NAMES.map((k) => {
    const { length, width, height, mass } = KINDS[k];
    return [k, Object.freeze({ length, width, height, mass, inertia: Object.freeze({ y: mass * (length * length + width * width) / 12 }) })];
  }));

  function pickKind(road, lane, random) {
    const slow = road.heavy && lane < 2;
    let total = 0;
    for (const k of NAMES) if (!KINDS[k].slow || slow) total += KINDS[k].share;
    let r = random() * total;
    for (const k of NAMES) if (!KINDS[k].slow || slow) { r -= KINDS[k].share; if (r <= 0) return k; }
    return 'saloon';
  }

  /** World pose from the place on the road. */
  function pose(o) {
    const p = track.pointAt(o.s, at);
    o.x = p.x + p.nx * o.lat; o.z = p.z + p.nz * o.lat;
    // It points where it goes: along the road, turned a little while it moves across.
    const cross = o.v > 1 ? Math.max(-0.2, Math.min(0.2, o.latV / o.v)) : 0;
    const yaw = Math.atan2(p.tx + p.nx * cross, p.tz + p.nz * cross);
    o.yaw = yaw;
    // On the outside of a curve the way is longer, so its own speed is a little higher than along the centre line.
    const speed = o.v * (1 - p.curvature * o.lat);
    o.vel.x = p.tx * speed + p.nx * o.latV; o.vel.z = p.tz * speed + p.nz * o.latV;
    o.yawRate = p.curvature * o.v;
    share(o);
  }
  /** Copy the pose to where contact.js and the view read it. */
  function share(o) {
    const c = o.car;
    c.forward.x = Math.sin(o.yaw); c.forward.z = Math.cos(o.yaw);
    if (Math.abs(o.rel) < 30) o.y = track.heightAt(o.x, o.z);
    c.pos.x = o.frame[0] = o.x; c.pos.z = o.frame[2] = o.z; c.pos.y = o.frame[1] = o.y + 0.5;
  }

  const through = createWayThrough(Math.max(...roads.map((r) => r.lanes)), WAY.length);
  /** Would there still be a way through with this vehicle? */
  function staysOpen(road, s, lane, spec) {
    through.clear(); through.block(WAY.length / 2, laneAt(lane, road.lanes), spec, road.lanes, laneAt);
    for (let i = 0; i < list.length; i++) { const o = list[i]; if (o.road === road) through.block(WAY.length / 2 + past(o.s, s), o.lat, o.spec, road.lanes, laneAt); }
    return through.reach(road.lanes, level.weave) === WAY.length;
  }
  let looked = 0;
  /** The gaps between the lanes: two that drive staggered leave enough to slip through, and no stretch of road stays empty. In between everybody is where it came in, so no two gaps are the same. */
  function evenOut() {
    for (let i = 0; i < list.length; i++) {
      const o = list[i]; o.even = 0; o.apart -= OPEN.every; if (o.lane < 0 || o.state !== 'drive' || !o.road.on) continue;
      let ahead = 2 * EVEN.far, behind = ahead; const zip = zones.length && zoneAhead(o.s, EVEN.zip); // before closed lanes everybody goes to the middle between the others
      for (let k = 0; k < list.length; k++) {
        const p = list[k]; if (p === o || p.road !== o.road || p.lane < 0 || Math.abs(p.lane - o.lane) > 1) continue;
        const d = past(p.s, o.s), g = Math.abs(d) - (p.spec.length + o.spec.length) / 2;
        if (g < EVEN.near && p.lane !== o.lane && !zip && (easy(o) || easy(p))) continue;
        if (d > 0 || (d === 0 && p.id < o.id)) ahead = Math.min(ahead, g); else behind = Math.min(behind, g);
      }
      if (o.rel > AHEAD - 2 * EVEN.far) ahead = Math.min(ahead, EVEN.far); if (o.rel < 2 * EVEN.far - BEHIND) behind = Math.min(behind, EVEN.far); // beyond what there is nobody knows
      o.even = Math.max(-EVEN.most, Math.min(EVEN.most, EVEN.pull * (zip ? (ahead - behind) / 2 : wish(o, ahead) - wish(o, behind))));
    }
  }
  /** m too far (or too near) a gap of g m is. */
  const wish = (o, g) => (g < EVEN.near || (g < EVEN.pair && o.apart <= 0 && (o.paint * 7) % 1 < EVEN.close) ? Math.min(2, g - EVEN.near) : Math.max(0, g - EVEN.far));
  const easy = (o) => (o.paint * 13) % 1 < EVEN.easy;
  /** Fewer get past closed lanes than the road beyond holds: new ones come in there, too, far from everybody. One place per look. */
  function refill() {
    const { road } = player;
    for (let rel = REFILL.from; rel < AHEAD && list.length < level.most - REFILL.spare; rel += REFILL.step) {
      const s = over(me + rel); if (road.route ? s > road.base + road.length - road.line : roadOf(s) !== road) return;
      if (zoneAhead(s, 650) || (room && !room.mayAdd(s))) continue;
      let n = 0; for (let i = 0; i < list.length; i++) if (list[i].road === road && Math.abs(past(list[i].s, s)) < REFILL.beside) n++;
      if (n >= REFILL.least) continue;
      const first = Math.floor(random() * road.lanes); let came = 0;
      for (let k = 0; k < road.lanes && n + came < road.lanes / 2; k++) { const o = add(road, s + REFILL.step * (random() - 0.5), (first + k) % road.lanes); if (o) { came++; room?.own(o); } }
      if (came) return;
    }
  }
  /** No way through ahead of the player: of those who close it, the one with the most room before it drives on a little faster, and who is right before that one too. */
  function openUp(dt) {
    if ((looked += dt) < OPEN.every) return;
    looked = 0; evenOut(); refill(); const { road } = player; if (zoneAhead(me, WAY.length + 100)) return; // a queue
    through.clear(); for (let i = 0; i < list.length; i++) { const o = list[i]; if (o.road === road && o.rel > 0) through.block(o.rel - 12, o.lat, o.spec, road.lanes, laneAt); }
    const far = through.reach(road.lanes, level.weave) + 12; if (far >= WAY.length + 12) return;
    let best = null, most = -1;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], half = o.spec.length / 2; if (o.road !== road || o.lane < 0 || o.state !== 'drive' || o.hazard || o.rel + half < far - 4 || o.rel - half > far + 12) continue;
      const room = before(o).room; if (room > most) { most = room; best = o; }
    }
    for (let k = 0; best && k < 4; k++) { best.hurry = OPEN.hold; best.apart = EVEN.apart; const b = before(best); best = b.room < OPEN.near ? b.o : null; }
  }
  const next = { o: null, room: 0 };
  /** The next one in the lane, and the m up to it. */
  function before(o) {
    next.o = null; next.room = 200;
    for (let i = 0; i < list.length; i++) { const p = list[i]; if (p === o || p.road !== o.road || p.lane !== o.lane) continue; const d = past(p.s, o.s) - (p.spec.length + o.spec.length) / 2; if (d > -2 && d < next.room) { next.room = d; next.o = p; } }
    return next;
  }

  /** May a vehicle stand here? Room to the others in its lane, and never the last free lane, or in high traffic not in the last way through. */
  function fits(road, s, lane, spec) {
    const { length } = spec;
    const shut = closedAt(s, 130, 20 + length);
    if (shut & (1 << lane)) return false;
    let used = (1 << lane) | shut;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], d = Math.abs(past(o.s, s));
      if (o.road !== road) continue;
      if (o.lane === lane && d < (o.spec.length + length) / 2 + 14) return false;
      if (o.lane >= 0 && d < level.gap[0] + (o.spec.length + length) / 2) used |= 1 << o.lane;
    }
    return level.weave ? staysOpen(road, s, lane, spec) : used !== (1 << road.lanes) - 1;
  }

  const rnd = random;
  function add(road, s, lane, random = rnd, id = 0) {
    if (list.length >= level.most) return null;
    const kind = pickKind(road, lane, random), spec = SPECS[kind];
    s = over(s);
    if (!fits(road, s, lane, spec)) return null;
    const o = free.pop() ?? makeVehicle();
    o.id = id || ++ids; o.kind = kind; o.spec = o.car.spec = spec; o.paint = random(); o.road = road; o.lane = lane; o.s = s; o.lat = laneAt(lane, road.lanes); o.exit = o.join = null;
    const usual = KINDS[kind].slow ? Math.min(TRUCK_SPEED, LANE_SPEED[lane]) : LANE_SPEED[Math.min(3, lane)];
    o.want = usual * (0.94 + 0.12 * random()); if (level.weave) o.want = road.route ? WAY.hill : WAY.speed; o.v = road.limit ? Math.min(o.want, limitAt(o)) : o.want;
    if (lane < 2) for (let i = 1; i < roads.length; i++) { const r = roads[i]; if (r.parent !== road || (KINDS[kind].slow && !r.heavy)) continue; const d = past(r.route.def.from.at, s); if (d > 90 && d < JOIN.early && random() < level.leave * JOIN.leave[lane] * Math.min(1, r.share / road.share + 0.4 * (road === ringRoad))) o.exit = r; }
    if (level.weave) o.v = Math.min(o.v, afterZone(o));
    o.latV = o.yawRate = 0; o.push.x = o.push.z = 0; o.state = 'drive'; o.braking = o.hazard = false; o.solid = o.clear = true; o.yieldTo = o.merging = -1; o.hurry = o.even = o.apart = 0;
    o.rel = past(s, me);
    o.y = track.heightAt(track.pointAt(s, at).x + at.nx * o.lat, at.z + at.nz * o.lat);
    pose(o);
    list.push(o);
    return o;
  }

  function remove(i) { free.push(list[i]); list[i] = list[list.length - 1]; list.pop(); }

  /** The traffic after a stretch of this mood, and for how many chunks. */
  function moodAfter(mood, random) {
    const r = random(), next = mood === 'dense' ? (r < 0.65 ? 'open' : 'mixed') : r < 0.55 ? 'dense' : mood === 'open' ? 'mixed' : 'open';
    return [next, next === 'dense' ? 4 + Math.floor(random() * 6) : 3 + Math.floor(random() * 5)];
  }

  /** High traffic comes staggered, every other lane in one chunk and the lanes between them in the next. Is this lane mostly left empty in chunk k? */
  const skips = (k, lane) => ((k + lane) & 1) === 1;
  /** Where in chunk k a vehicle is made, from a chance. High traffic: late in one chunk and early in the next, so many drive as a staggered pair with a narrow gap between them. */
  const spotIn = (r, k) => 0.1 + 0.8 * (level.weave ? r ** (k & 1 ? level.skew : 1 / level.skew) : r);

  /** Fill one chunk of the stream, which starts at u. The traffic changes between dense groups and open road. */
  function fill(road, u, keepClear) {
    const lanes = road.lanes;
    if (road.moodLeft <= 0) [road.mood, road.moodLeft] = moodAfter(road.mood, random);
    road.moodLeft--; const { mood } = road;
    // The lanes in a random order, so the one left free is not always the same.
    const first = Math.floor(random() * lanes), turn = random() < 0.5 ? 1 : lanes - 1; let came = 0;
    for (let k = 0; k < lanes; k++) {
      const lane = (first + k * turn) % lanes;
      if (random() >= level[mood] * shareOf(road) * (level.weave && skips(Math.round(u / level.chunk) + road.shift, lane) ? level.pair : 1)) continue;
      const s = u + road.flow + spotIn(random(), Math.round(u / level.chunk) + road.shift) * level.chunk, rel = s - road.way;
      // Near its ends a route gets nobody new: they come from the ring, and there they merge.
      if (road.route && (s < road.base + road.clear || s > road.base + road.length - road.line)) continue;
      if (zones.length && zoneAhead(over(s), 650) && random() > (came ? level.held : level.first)) continue; // they were held up far before; high: one of a row at most
      if (keepClear && rel > -level.clear[0] && rel < level.clear[1]) continue;
      if (add(road, s, lane)) came++;
    }
  }

  /** How hard to brake or push on: free road, or the nearest one ahead in the same lane (IDM). */
  function pull(v, want, gap, dv) {
    const go = FOLLOW.a * (1 - (v / Math.max(want, 0.1)) ** 4);
    if (gap === Infinity) return Math.max(-MAX_BRAKE, go);
    const wish = FOLLOW.stand + Math.max(0, v * level.time + (v * dv) / (2 * Math.sqrt(FOLLOW.a * FOLLOW.b)));
    const held = FOLLOW.a * (wish / Math.max(gap, 0.5)) ** 2;
    if (level.weave) return Math.max(-MAX_BRAKE, Math.min(go, 2 * (FOLLOW.a - held))); // one that keeps its distance drives as fast as the others
    return Math.max(-MAX_BRAKE, Math.min(FOLLOW.a, go) - held);
  }

  /** One lane always stays free: who would close the last one waits behind the others. */
  function giveWay(o) {
    if (o.lane < 0) return Infinity;
    const shut = zones.length ? closedAt(o.s, 30, 0) : 0, tight = shut && !level.weave ? MERGE.gap : level.gap[1];
    let used = (1 << o.lane) | shut, slowest = Infinity;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || p.lane === o.lane || p.lane < 0 || p.road !== o.road || p.state !== 'drive') continue;
      const d = past(p.s, o.s), reach = tight + (p.spec.length + o.spec.length) / 2;
      // Side by side the one behind waits; at the same height the newer one does.
      if (d < 0 || d > reach || (d === 0 && p.id > o.id)) continue;
      used |= 1 << p.lane;
      slowest = Math.min(slowest, p.v);
    }
    return used === (1 << o.road.lanes) - 1 ? Math.max(5, slowest - 2.5) : Infinity;
  }

  /** Is there room beside for a change to this lane? Whoever comes from behind there must not have to brake hard. */
  function roomIn(o, lane, player) {
    const lat = laneAt(lane, o.road.lanes);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || ((p.lane !== lane || p.road !== o.road) && Math.abs(across(o.road, p.road, p.lat) - lat) > (p.spec.width + o.spec.width) / 2 + 0.3)) continue;
      const d = past(p.s, o.s), far = (p.spec.length + o.spec.length) / 2 + 3;
      if (d >= 0 ? d < far + Math.max(0, o.v - p.v) * 1.5 : -d < far + Math.max(0, p.v - o.v) * 1.8) return false;
    }
    if (player && Math.abs(across(o.road, player.road, player.lat) - lat) < LANE * 0.75) { const d = -o.rel, far = o.spec.length / 2 + 5; if (d > -far - Math.max(0, player.v - o.v) * 1.6 && d < far) return false; }
    if (room) for (let i = 0; i < room.crowd.length; i++) {
      const c = room.crowd[i]; if (Math.abs(across(o.road, c.road, c.lat) - lat) >= LANE * 0.75) continue;
      const d = past(c.s, o.s), far = o.spec.length / 2 + 5; if (d > -far - Math.max(0, c.v - o.v) * 1.6 && d < far) return false;
    }
    return true;
  }

  /** Closed lanes ahead: slow down, change over in time, or stop before them. @returns {number} m/s it wants to go; `stop` is m to where it has to stand */
  function atZone(o, player) {
    stop = Infinity; o.merging = -1;
    const z = zoneAhead(o.s, level.weave ? CRAWL.from : MERGE.from + 60);
    if (!z) return level.weave ? afterZone(o) : o.want;
    const d = past(z.from, o.s) - o.spec.length / 2;
    if (o.lane >= 0 && z.mask & (1 << o.lane)) {
      // Each driver has a spot from which to look for a gap; one lane after the other.
      if (d < (level.weave ? CRAWL.from : MERGE.from) * (0.45 + 0.55 * o.paint)) {
        const lane = o.lane + z.inward;
        o.merging = lane;
        if (settled(o) && roomIn(o, lane, player)) o.lane = lane;
      }
      stop = Math.max(0.5, d - 5);
    } else if (level.weave && o.lane >= 0 && d > 0 && o.v < CRAWL.aside) { // all merge into this lane and it jams: on to the next open one
      const lane = o.lane + z.inward; if (lane >= 0 && lane < o.road.lanes && !(z.mask & (1 << lane)) && settled(o) && roomIn(o, lane, player)) o.lane = lane;
    }
    return Math.min(o.want, Math.sqrt(speedAt(z) ** 2 + 2 * (level.weave ? CRAWL.slow : MERGE.slow) * Math.max(0, d - 25)));
  }
  const speedAt = (z) => (level.weave ? Math.min(CRAWL.v, z.speed) : z.speed);
  /** High traffic past closed lanes: m/s, slowly faster again. */
  function afterZone(o) {
    let want = o.want;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], d = past(o.s, z.from) - z.length; if (d > 0 && d < CRAWL.to && sameRoad(z.from, o.s)) want = Math.min(want, Math.sqrt(speedAt(z) ** 2 + 2 * CRAWL.go * d)); }
    return want;
  }

  const settled = (o) => Math.abs(o.lat - laneAt(o.lane, o.road.lanes)) < 0.9;
  const limitAt = (o) => { const v = o.road.limit[KINDS[o.kind].slow ? 1 : 0], t = Math.max(0, Math.min(v.length - 1.001, (o.s - o.road.base) / ROUTES.step)), i = Math.floor(t); return (v[i] + (v[i + 1] - v[i]) * (t - i)) * (0.93 + 0.12 * o.paint); };

  /** Where a route leaves a road or comes back to it. Sets `stop` and o.merging like atZone. @returns {number} m/s it wants to go */
  function atJoin(o, want, player) {
    if (o.road.route) want = Math.min(want, limitAt(o));
    if (o.road.route && !o.join && !o.exit) {
      const { road } = o, { def } = road.route, left = road.base + road.length - o.s, last = road.lanes - 1;
      if (left > road.line) return want;
      // Its lanes become one, one driver after the other; it runs on beside the other road.
      if (o.lane < last) {
        if (left < road.line * (0.45 + 0.55 * o.paint)) { o.merging = o.lane + 1; if (settled(o) && roomIn(o, o.lane + 1, player)) o.lane++; }
        stop = Math.min(stop, Math.max(0.5, left - 25 - o.spec.length / 2));
      } else if (left < road.take && settled(o)) { o.join = road; o.road = road.parent; o.lane = -1; o.s = over(def.to.at - left); o.s = findPlace(o); o.lat = spot.lateral; }
      return Math.min(want, 21);
    }
    if (o.join) {
      const d = past(o.s, o.join.route.def.to.at) + o.spec.length / 2;
      o.merging = 0; stop = Math.min(stop, Math.max(0.5, o.join.last - d));
      if (settled(o) && roomIn(o, 0, player)) { o.lane = 0; o.join = null; o.merging = -1; }
    } else if (o.exit) {
      const { route } = o.exit, u = past(o.s, route.def.from.at);
      if (o.lane < 0) {
        if (u > o.exit.part) { o.road = o.exit; o.exit = null; o.lane = o.road.lanes - 1; o.s = o.road.base + u; o.s = findPlace(o); o.lat = spot.lateral; }
      } else if (u > o.exit.until) o.exit = null;
      else if (settled(o)) { if (o.lane > 0 ? u > -520 && roomIn(o, o.lane - 1, player) : u > JOIN.from && roomIn(o, -1, player)) o.lane--; }
      if (u > -140 && o.exit) want = Math.min(want, JOIN.speed, o.exit.limit[0][0] + 1);
    }
    return want;
  }

  function drive(o, player, dt) {
    let gap = Infinity, ahead = 0;
    stop = Infinity; o.merging = -1;
    let want = zones.length ? atZone(o, player) : o.want;
    if (o.road.route || o.join || o.exit) want = atJoin(o, want, player);
    gap = stop;
    if (o.hurry > 0) { o.hurry -= dt; want += OPEN.faster; } else if (level.weave) want = Math.max(4, want + o.even);
    if (level.weave) want += WAY.sway * Math.sin(time * WAY.pace + o.paint * 50);
    // In a row, one lets one in: it holds back behind somebody who waits to change over.
    if ((zones.length || o.road.route || o.lane === 0) && (o.merging < 0 || level.tight)) for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (p.merging !== o.lane || p === o || (p.v > 9 && !level.tight) || p.road !== o.road || p.state !== 'drive') continue;
      const g = past(p.s, o.s) - (p.spec.length + o.spec.length) / 2; if (g > (level.tight ? 3.1 : 2) && g < 26 && g < gap) { gap = g; ahead = p.v; }
    }
    const aside = gap, asideV = ahead; if (level.tight) { gap = stop; ahead = 0; } // both count: who is let in, and who is right ahead
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || (Math.abs(across(o.road, p.road, p.lat) - o.lat) > (p.spec.width + o.spec.width) / 2 + (p.state === 'drive' ? 0.2 : 0.9) && !(level.tight && p.lane === o.lane && p.road === o.road && p.state === 'drive'))) continue;
      const d = past(p.s, o.s);
      if (d <= 0) continue;
      const g = d - (p.spec.length + o.spec.length) / 2;
      if (g < gap) { gap = g; ahead = p.state === 'drive' ? p.v : 0; }
    }
    for (let i = 0; i < bodies.length; i++) { // what stands beside keeps to its lane, unless somebody pushed it over
      const p = bodies[i]; if (Math.abs(across(o.road, roadOf(p.s), p.lat) - o.lat) > (p.spec.width + o.spec.width) / 2 + 0.25) continue;
      const g = past(p.s, o.s) - (p.spec.length + o.spec.length) / 2; if (g > -1 && g < gap) { gap = Math.max(0.5, g); ahead = 0; }
    }
    if (player && Math.abs(across(o.road, player.road, player.lat) - o.lat) < o.spec.width / 2 + player.half) {
      const d = -o.rel, g = d - o.spec.length / 2 - 2.4;
      if (d > 0 && g < gap) { gap = g; ahead = Math.max(0, player.v); }
    }
    if (room) for (let i = 0; i < room.crowd.length; i++) {
      const c = room.crowd[i]; if (Math.abs(across(o.road, c.road, c.lat) - o.lat) >= o.spec.width / 2 + c.half) continue;
      const d = past(c.s, o.s), g = d - o.spec.length / 2 - 2.4;
      if (d > 0 && g < gap) { gap = g; ahead = Math.max(0, c.v); }
    }
    want = Math.min(want, giveWay(o));
    const a = Math.min(o.hazard ? -HALT : MAX_BRAKE, pull(o.v, want, gap, o.v - ahead), level.tight ? pull(o.v, want, aside, o.v - asideV) : MAX_BRAKE);
    o.braking = a < -1.2 || (o.hazard && o.v < 0.5);
    o.v = Math.max(0, o.v + a * dt);
    o.latV += (STEER.back * (laneAt(o.lane, o.road.lanes) - o.lat) - STEER.damp * o.latV) * dt;
    // Nobody steers sideways while standing.
    if (o.v < 1) o.latV *= Math.exp(-6 * dt);
    o.s = over(o.s + o.v * dt);
    o.lat += o.latV * dt;
    pose(o);
  }

  /** Off its line: the tires slide, the walls hold it. */
  function slide(o, dt) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
    let along = o.vel.x * fx + o.vel.z * fz, across = o.vel.x * fz - o.vel.z * fx;
    const slow = (v, by) => (Math.abs(v) <= by ? 0 : v - Math.sign(v) * by);
    along = slow(along, SLIDE.along * dt); across = slow(across, SLIDE.across * dt);
    o.vel.x = fx * along + fz * across; o.vel.z = fz * along - fx * across;
    o.yawRate *= Math.exp(-SLIDE.spin * dt);
    o.yaw += o.yawRate * dt;
    o.x += o.vel.x * dt; o.z += o.vel.z * dt;
    const p = track.pointAt(o.road.route ? findPlace(o) : track.project(o.x, o.z, undefined, spot).dist, at), c = Math.cos(o.yaw), s = Math.sin(o.yaw);
    const reach = (Math.abs(s * p.nx + c * p.nz) * o.spec.length + Math.abs(c * p.nx - s * p.nz) * o.spec.width) / 2;
    const room = Math.max(0, (o.road.route ? o.road.room : p.width / 2 + (track.def.runoff ?? 0)) - 0.3 - reach);
    let lat = spot.lateral;
    if (Math.abs(lat) > room) {
      const side = Math.sign(lat), out = (o.vel.x * p.nx + o.vel.z * p.nz) * side;
      lat = side * room;
      o.x = p.x + p.nx * lat; o.z = p.z + p.nz * lat;
      if (out > 0) {
        const j = -(1 + WALL_BOUNCE) * out * side;
        o.vel.x += p.nx * j; o.vel.z += p.nz * j;
        o.vel.x *= 0.97; o.vel.z *= 0.97;
        o.yawRate *= 0.6;
      }
    }
    o.s = spot.dist; o.lat = lat;
    o.v = o.vel.x * p.tx + o.vel.z * p.tz;
    if (Math.hypot(o.vel.x, o.vel.z) < 0.25 && Math.abs(o.yawRate) < 0.1) { o.state = 'wreck'; o.vel.x = o.vel.z = o.yawRate = o.v = 0; }
    share(o);
  }

  /** Place of a vehicle on its road as it stands in the world, found from the last one; its lateral is in `spot`. */
  function findPlace(o) {
    let s = o.s;
    for (let k = 0; k < 2; k++) { const p = track.pointAt(s, at); s = over(s + (o.x - p.x) * p.tx + (o.z - p.z) * p.tz); }
    const p = track.pointAt(s, at); spot.dist = s; spot.lateral = (o.x - p.x) * p.nx + (o.z - p.z) * p.nz;
    return s;
  }

  function throwOff(o) {
    o.state = 'loose'; o.hazard = true; o.braking = true;
  }

  /** A push (m/s) at a point: a nudge, or enough to throw the vehicle off its line. */
  function shove(o, dx, dz, hx, hz, impact) {
    if (room && !o.fixed && !room.push(o, Math.hypot(dx, dz))) return;
    const rx = hx - o.x, rz = hz - o.z, m = o.spec.mass, spin = YAW_SHARE * (rz * dx - rx * dz) * m / o.spec.inertia.y;
    if (o.state !== 'drive' || Math.hypot(dx, dz) > LOOSE_DV) {
      if (o.state === 'drive') throwOff(o);
      else if (o.state === 'wreck') o.state = 'loose';
      o.vel.x += dx; o.vel.z += dz;
      o.yawRate = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, o.yawRate + spin));
      return;
    }
    const p = track.pointAt(o.s, at);
    o.v = Math.max(0, o.v + dx * p.tx + dz * p.tz);
    o.latV += dx * p.nx + dz * p.nz;
    if (impact >= HARD) o.hazard = true; // a truck hardly moves, but its driver stops
  }

  const setBox = (b, o) => { b.x = o.x; b.z = o.z; b.fx = o.car.forward.x; b.fz = o.car.forward.z; b.hl = o.spec.length / 2; b.hw = o.spec.width / 2; };

  /** A sliding vehicle takes others along. */
  function pileUp(o) {
    for (let i = 0; i < list.length + bodies.length; i++) {
      const p = i < list.length ? list[i] : bodies[i - list.length];
      if (p === o || Math.abs(past(p.s, o.s)) > (p.spec.length + o.spec.length) / 2 + 1) continue;
      if (p.state === 'loose' && p.id < o.id) continue; // each pair once
      setBox(boxA, o); setBox(boxB, p);
      const c = overlap(boxA, boxB);
      if (!c) continue;
      const { nx, nz, x, z, depth } = c, vn = (o.vel.x - p.vel.x) * nx + (o.vel.z - p.vel.z) * nz, ma = 1 / o.spec.mass, mb = p.fixed ? 0 : 1 / p.spec.mass, part = ma / (ma + mb);
      o.x += nx * depth * part; o.z += nz * depth * part;
      if (p.state !== 'drive' && !p.fixed) { p.x -= nx * depth * (1 - part); p.z -= nz * depth * (1 - part); share(p); }
      share(o);
      if (vn >= 0) continue;
      const j = -(1 + KNOCK) * vn / (ma + mb);
      shove(o, nx * j * ma, nz * j * ma, x, z, -vn);
      if (!p.fixed) shove(p, -nx * j * mb, -nz * j * mb, x, z, -vn);
    }
  }

  const player = { lat: 0, v: 0, half: 1.3, road: ringRoad };

  /** A driver's place along a road, also while it drives beside it near a fork or a joint; NaN where that road is far. */
  function placeOn(road, player, me) {
    if (road === player.road) return me;
    if (player.road.parent === road) { const r = player.road.route, u = me - r.base; return u < JOIN.near ? r.def.from.at + u : r.length - u < JOIN.near ? r.def.to.at - r.length + u : NaN; }
    if (road.parent !== player.road) return NaN;
    const u = past(me, road.route.def.from.at), d = past(me, road.route.def.to.at);
    return Math.abs(u) < JOIN.near && Math.abs(u) < Math.abs(d) ? road.base + u : d > -JOIN.near && d < JOIN.near / 2 ? road.base + road.length + d : NaN;
  }

  /** The stretch of each stream around the player: new vehicles come in at both ends, far away. */
  function streams(dt) {
    if (room) { room.flow(dt); return; }
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i], place = placeOn(r, player, me), was = r.on;
      r.on = place === place;
      if (!r.on) continue;
      if (!was || (r.route && Math.abs(place - r.way) > 600)) { r.way = place; r.flow = 0; r.moodLeft = 0; r.lo = place - BEHIND; r.hi = r.lo; if (level.weave) r.shift = Math.floor(random() * 512); while (r.hi < place + AHEAD) { fill(r, r.hi, true); r.hi += level.chunk; } continue; }
      r.way += r.route ? place - r.way : past(place, over(r.way)); r.flow += r.stream * dt;
      const front = r.way + AHEAD - r.flow, back = r.way - BEHIND - r.flow;
      r.hi = Math.min(r.hi, front + level.chunk); r.lo = Math.max(r.lo, back - level.chunk);
      if (r.hi < front) { fill(r, r.hi, false); r.hi += level.chunk; }
      if (r.lo > back) { r.lo -= level.chunk; fill(r, r.lo, false); }
    }
  }

  const traffic = {
    /** How much traffic there is from the next join() and reset() on: 'none', 'low', 'medium' or 'high'. */
    setLevel(mode) { level = LEVELS[mode] ?? USUAL; },
    /** Vehicles that are there now (reused objects, any order): id, kind, paint 0..1, x, y, z, yaw, v, state, braking, hazard, rel (m ahead of the player). */
    list,

    /** New traffic around a car that stands or starts at (x, z). */
    reset(x, z) {
      room?.scatter();
      while (list.length) free.push(list.pop());
      me = track.through(track.project(x, z, undefined, spot).dist); player.road = roadOf(me);
      for (const r of roads) { r.on = false; r.mood = 'mixed'; }
      streams(0);
    },

    /** After a respawn: the same traffic, but room around the car. */
    makeRoom(x, z) {
      const to = track.through(track.project(x, z, undefined, spot).dist);
      if (Math.abs(past(to, me)) > 60) { traffic.reset(x, z); return; }
      for (let i = list.length - 1; i >= 0; i--) { const d = past(list[i].s, to); if (d > -level.clear[0] && d < level.clear[1]) { if (room) room.kill(i); else remove(i); } }
    },

    /**
     * Share the traffic with the others of an online room, or drive alone again (null). Before reset().
     * @param {{ me: number, seed: number, age: () => number|null }|null} o trafficShare.js
     */
    join(o) {
      while (list.length) free.push(list.pop());
      room = o ? createShare({
        track, list, roads, names: NAMES, specs: SPECS, chunk: level.chunk, shareIn: (k, lane) => (level.weave && skips(k, lane) ? level.pair : 1), spotIn, ahead: AHEAD, far: REFILL.from, behind: BEHIND, rubble: RUBBLE_BACK, clear: level.clear, fillOf: (mood, road, s, came) => (level.weave && zones.length && zoneAhead(over(s), 650) ? (came ? level.held : level.first) : level[mood] * shareOf(road)), moodAfter, me: () => me, player,
        past, over, roadOf, placeOf: (road, d) => placeOn(road, d, d === player ? me : d.s), pose, share, slide, add, remove, make: () => free.pop() ?? makeVehicle(),
        spring: (o, lat) => STEER.back * (laneAt(o.lane, o.road.lanes) - lat) - STEER.damp * o.latV,
      }, o) : null;
    },
    /** The other side of an online room, or null: meet(others) once per frame, take(rows, late) of a message, pack(ahead) for one. */
    get room() { return room; },
    /** The road the player is on: { lanes, route (null: the ring) }. */
    get ownRoad() { return player.road; },

    /**
     * One fixed step, after stepCars.
     * @param {object} car the player's CarState; a hit changes it
     * @param {number} dt
     * @returns {{ impact, hard, pos, nx, nz, vehicle }|null} the strongest hit of this step (reused); the normal points at the player
     */
    step(car, dt) {
      const p = track.project(car.pos.x, car.pos.z, undefined, spot), here = track.through(p.dist);
      if (Math.abs(past(here, me)) > 600) { traffic.reset(car.pos.x, car.pos.z); return null; }
      me = here; player.road = roadOf(me);
      player.lat = here === p.dist ? p.lateral : 60; // in a rest area it stands in nobody's way
      const t = track.pointAt(me, at), sideways = Math.abs(car.forward.x * t.nx + car.forward.z * t.nz);
      player.v = car.vel.x * t.tx + car.vel.z * t.tz;
      player.half = car.spec.width / 2 + sideways * (car.spec.length - car.spec.width) / 2 + 0.15;

      near.length = 0; time += dt;
      for (let i = list.length - 1; i >= 0; i--) {
        const o = list[i];
        o.rel = past(o.s, me);
        if (room) { if (!room.keep(o)) remove(i); continue; }
        if (!o.road.on || o.rel > AHEAD + level.chunk || o.rel < -BEHIND - level.chunk || (o.state !== 'drive' && o.rel < -RUBBLE_BACK)) remove(i);
      }
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (room && o.owner !== room.me) room.follow(o, dt);
        else if (o.state === 'drive') drive(o, player, dt);
        else if (o.state === 'loose') slide(o, dt);
        if (Math.abs(o.rel) < 16) near.push(o);
      }
      for (let i = 0; i < bodies.length; i++) {
        const o = bodies[i]; o.rel = past(o.s, me); o.road = roadOf(o.s);
        if (room && o.owner && o.owner !== room.me) room.follow(o, dt);
        else if (o.state === 'loose') slide(o, dt);
        if (Math.abs(o.rel) < 16) near.push(o);
      }
      for (let i = 0; i < list.length; i++) if (list[i].state === 'loose' && (!room || list[i].owner === room.me)) pileUp(list[i]);
      for (let i = 0; i < bodies.length; i++) if (bodies[i].state === 'loose' && (!room || !bodies[i].owner || bodies[i].owner === room.me)) pileUp(bodies[i]);

      if (level.weave) openUp(dt);
      streams(dt);

      if (!near.length) return null;
      const hit = contact.step(car, near, 0);
      if (hit) { event.pos.x = hit.pos.x; event.pos.y = hit.pos.y; event.pos.z = hit.pos.z; event.nx = hit.nx; event.nz = hit.nz; event.impact = hit.impact; event.vehicle = null; }
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (o.fixed) { if (o.push.x || o.push.z) { o.push.x = o.push.z = 0; if (hit && hit.id === o.id) event.vehicle = o; } o.frame[0] = o.x; o.frame[2] = o.z; continue; }
        // contact.js has moved the two apart a little ...
        const mx = o.frame[0] - o.x, mz = o.frame[2] - o.z;
        if (mx || mz) {
          o.x += mx; o.z += mz;
          if (o.state === 'drive') { const q = track.pointAt(o.s, at); o.lat += mx * q.nx + mz * q.nz; o.s = over(o.s + mx * q.tx + mz * q.tz); }
          share(o);
        }
        // ... and left the vehicle's share of the hit in its push.
        if (o.push.x || o.push.z) {
          const dx = o.push.x, dz = o.push.z;
          o.push.x = o.push.z = 0;
          if (hit && hit.id === o.id) event.vehicle = o;
          shove(o, dx, dz, hit ? hit.pos.x : o.x, hit ? hit.pos.z : o.z, hit ? hit.impact : 0);
        }
      }
      if (!hit) return null;
      event.hard = event.impact >= HARD;
      return event;
    },

    /** Height of the ground for the vehicles that are drawn; step() keeps only the near ones exact. Once per frame. */
    settle() { for (let i = 0; i < list.length; i++) { const o = list[i]; if (Math.abs(o.rel) >= 30) o.y = track.heightAt(o.x, o.z); } },

    /** 'dense', 'mixed' or 'open': what comes into view next. */
    get mood() { return player.road.mood; },
  };
  return traffic;
}
