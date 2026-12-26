// Traffic of an expressway (TrackDef.lanes): ordinary cars, vans, buses and trucks around the player, new in every run.
// A stream of vehicles rolls along the road; only the stretch around the player exists. Each keeps its lane, follows the one
// ahead and brakes behind the player. After a hard hit a vehicle is a free body that slides, spins and stays with hazard lights.
// Contact with the player's car is js/game/contact.js, as between the cars of a room. Pure JS: no three.js, no DOM.
// Spec: docs/superpowers/specs/2026-12-25-akagane-expressway-design.md
import { LANE } from '../track/trackDefs.js';
import { createContact, overlap } from './contact.js';

/** m ahead of and behind the player in which vehicles exist. */
export const AHEAD = 560, BEHIND = 170;
/** m around the player that stay empty at a start or a respawn. */
export const CLEAR_BACK = 45, CLEAR_AHEAD = 95;
/** m of road within which one lane is always free: nobody drives four abreast. */
export const GAP = 30;
/** m/s of impact from which a hit is hard: it ends the drift, and the vehicle gives up. */
export const HARD = 4.5;
/** Vehicles at most. */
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
const CHUNK = 40;                // m of the stream that are filled at once
const LANE_SPEED = [21.5, 24.5, 27, 29.5]; // m/s from the left lane to the right one
const TRUCK_SPEED = 23;          // m/s
const FILL = { open: 0.07, mixed: 0.3, dense: 0.85 }; // chance of a vehicle per lane and chunk
const FOLLOW = { a: 1.6, b: 3, time: 1.1, stand: 4 }; // following: m/s², m/s², s, m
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
    fixed: false, merging: -1,
    // What contact.js reads of another car.
    car: { pos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, spec: null }, frame: [0, 0, 0], vel: { x: 0, z: 0 }, push: { x: 0, z: 0 },
    yawRate: 0, solid: true, clear: true, ghost: false,
  };
}

const NOTHING = Object.freeze([]);
/**
 * @param {object} track contract Track of a closed road with `def.lanes`
 * @param {{ random?: () => number, works?: { zones: object[], bodies: object[] } }} [opts] works: createRoadEvents() of roadEvents.js
 */
export function createTraffic(track, { random = Math.random, works = null } = {}) {
  const zones = works?.zones ?? NOTHING, bodies = works?.bodies ?? NOTHING;
  const L = track.length, lanes = track.def.lanes, contact = createContact();
  const wrap = (d) => d - L * Math.round(d / L); // shortest way along the ring
  const list = [], free = [], near = [], at = {}, spot = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const event = { impact: 0, hard: false, pos: { x: 0, y: 0, z: 0 }, nx: 0, nz: 0, vehicle: null };
  const boxA = { x: 0, z: 0, fx: 0, fz: 1, hl: 0, hw: 0 }, boxB = { ...boxA };
  let stop = Infinity;           // atZone()
  let me = 0;                    // the player's place along the road, m
  let way = 0;                   // the same without the jump at the line: grows for ever
  let flow = 0;                  // m the stream has moved
  let lo = 0, hi = 0;            // the stretch of the stream that is filled
  let mood = 'mixed', moodLeft = 0, ids = 0;

  /** Lanes that are closed for a vehicle at s, with `before` m to go or `after` m past the end, as bits. */
  function closedAt(s, before = 0, after = 0) {
    let mask = 0;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], d = wrap(s - z.from); if (d > -before && d < z.length + after) mask |= z.mask; }
    return mask;
  }
  /** The place with closed lanes ahead of s or around it, else null. */
  function zoneAhead(s, reach) {
    let best = null, near = Infinity;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], d = wrap(z.from - s); if (d < reach && d > -z.length - 12 && d < near) { near = d; best = z; } }
    return best;
  }
  const SPECS = Object.fromEntries(NAMES.map((k) => {
    const { length, width, height, mass } = KINDS[k];
    return [k, Object.freeze({ length, width, height, mass, inertia: Object.freeze({ y: mass * (length * length + width * width) / 12 }) })];
  }));

  function pickKind(lane) {
    let total = 0;
    for (const k of NAMES) if (!KINDS[k].slow || lane < 2) total += KINDS[k].share;
    let r = random() * total;
    for (const k of NAMES) if (!KINDS[k].slow || lane < 2) { r -= KINDS[k].share; if (r <= 0) return k; }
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

  /** May a vehicle of this length stand here? Room to the others in its lane, and never the last free lane. */
  function fits(s, lane, length) {
    const shut = closedAt(s, 130, 20 + length);
    if (shut & (1 << lane)) return false;
    let used = (1 << lane) | shut;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], d = Math.abs(wrap(o.s - s));
      if (o.lane === lane && d < (o.spec.length + length) / 2 + 14) return false;
      if (d < GAP * 0.6 + (o.spec.length + length) / 2) used |= 1 << o.lane;
    }
    return used !== (1 << lanes) - 1;
  }

  function add(s, lane) {
    if (list.length >= MOST) return;
    const kind = pickKind(lane), spec = SPECS[kind];
    s = ((s % L) + L) % L;
    if (!fits(s, lane, spec.length)) return;
    const o = free.pop() ?? makeVehicle();
    o.id = ++ids; o.kind = kind; o.spec = o.car.spec = spec; o.paint = random(); o.lane = lane; o.s = s; o.lat = laneAt(lane, lanes);
    const usual = KINDS[kind].slow ? Math.min(TRUCK_SPEED, LANE_SPEED[lane]) : LANE_SPEED[Math.min(3, lane)];
    o.want = usual * (0.94 + 0.12 * random()); o.v = o.want;
    o.latV = o.yawRate = 0; o.push.x = o.push.z = 0; o.state = 'drive'; o.braking = o.hazard = false; o.solid = o.clear = true; o.yieldTo = o.merging = -1;
    o.rel = wrap(s - me);
    o.y = track.heightAt(track.pointAt(s, at).x + at.nx * o.lat, at.z + at.nz * o.lat);
    pose(o);
    list.push(o);
  }

  function remove(i) { free.push(list[i]); list[i] = list[list.length - 1]; list.pop(); }

  /** Fill one chunk of the stream, which starts at u. The traffic changes between dense groups and open road. */
  function fill(u, keepClear) {
    if (moodLeft <= 0) {
      const r = random();
      mood = mood === 'dense' ? (r < 0.65 ? 'open' : 'mixed') : r < 0.55 ? 'dense' : mood === 'open' ? 'mixed' : 'open';
      moodLeft = mood === 'dense' ? 4 + Math.floor(random() * 6) : 3 + Math.floor(random() * 5);
    }
    moodLeft--;
    // The lanes in a random order, so the one left free is not always the same.
    const first = Math.floor(random() * lanes), turn = random() < 0.5 ? 1 : lanes - 1;
    for (let k = 0; k < lanes; k++) {
      const lane = (first + k * turn) % lanes;
      if (random() >= FILL[mood]) continue;
      const s = u + flow + (0.1 + 0.8 * random()) * CHUNK, rel = s - way;
      if (zones.length && zoneAhead(((s % L) + L) % L, 650) && random() > MERGE.share) continue; // they were held up far before
      if (keepClear && rel > -CLEAR_BACK && rel < CLEAR_AHEAD) continue;
      add(s, lane);
    }
  }

  /** How hard to brake or push on: free road, or the nearest one ahead in the same lane (IDM). */
  function pull(v, want, gap, dv) {
    const go = FOLLOW.a * (1 - (v / Math.max(want, 0.1)) ** 4);
    if (gap === Infinity) return Math.max(-MAX_BRAKE, go);
    const wish = FOLLOW.stand + Math.max(0, v * FOLLOW.time + (v * dv) / (2 * Math.sqrt(FOLLOW.a * FOLLOW.b)));
    return Math.max(-MAX_BRAKE, Math.min(FOLLOW.a, go) - FOLLOW.a * (wish / Math.max(gap, 0.5)) ** 2);
  }

  /** One lane always stays free: who would close the last one waits behind the others. */
  function giveWay(o) {
    const shut = zones.length ? closedAt(o.s, 30, 0) : 0, tight = shut ? MERGE.gap : GAP + 12;
    let used = (1 << o.lane) | shut, slowest = Infinity;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || p.lane === o.lane || p.state !== 'drive') continue;
      const d = wrap(p.s - o.s), reach = tight + (p.spec.length + o.spec.length) / 2;
      // Side by side the one behind waits; at the same height the newer one does.
      if (d < 0 || d > reach || (d === 0 && p.id > o.id)) continue;
      used |= 1 << p.lane;
      slowest = Math.min(slowest, p.v);
    }
    return used === (1 << lanes) - 1 ? Math.max(5, slowest - 2.5) : Infinity;
  }

  /** Is there room beside for a change to this lane? Whoever comes from behind there must not have to brake hard. */
  function roomIn(o, lane, player) {
    const lat = laneAt(lane, lanes);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || (p.lane !== lane && Math.abs(p.lat - lat) > (p.spec.width + o.spec.width) / 2 + 0.3)) continue;
      const d = wrap(p.s - o.s), far = (p.spec.length + o.spec.length) / 2 + 3;
      if (d >= 0 ? d < far + Math.max(0, o.v - p.v) * 1.5 : -d < far + Math.max(0, p.v - o.v) * 1.8) return false;
    }
    if (player && Math.abs(player.lat - lat) < LANE * 0.75) { const d = -o.rel, far = o.spec.length / 2 + 5; if (d > -far - Math.max(0, player.v - o.v) * 1.6 && d < far) return false; }
    return true;
  }

  /** Closed lanes ahead: slow down, change over in time, or stop before them. @returns {number} m/s it wants to go; `stop` is m to where it has to stand */
  function atZone(o, player) {
    stop = Infinity; o.merging = -1;
    const z = zoneAhead(o.s, MERGE.from + 60);
    if (!z) return o.want;
    const d = wrap(z.from - o.s) - o.spec.length / 2;
    if (z.mask & (1 << o.lane)) {
      // Each driver has a spot from which to look for a gap; one lane after the other.
      if (d < MERGE.from * (0.45 + 0.55 * o.paint)) {
        const lane = o.lane + z.inward;
        o.merging = lane;
        if (Math.abs(o.lat - laneAt(o.lane, lanes)) < 0.9 && roomIn(o, lane, player)) o.lane = lane;
      }
      stop = Math.max(0.5, d - 5);
    }
    return Math.min(o.want, Math.sqrt(z.speed * z.speed + 2 * MERGE.slow * Math.max(0, d - 25)));
  }

  function drive(o, player, dt) {
    let gap = Infinity, ahead = 0;
    const want = zones.length ? atZone(o, player) : o.want;
    if (zones.length) gap = stop;
    // In a row, one lets one in: it holds back behind somebody who waits to change over.
    if (zones.length && o.merging < 0) for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (p.merging !== o.lane || p === o || p.v > 9 || p.state !== 'drive') continue;
      const g = wrap(p.s - o.s) - (p.spec.length + o.spec.length) / 2; if (g > 2 && g < 26 && g < gap) { gap = g; ahead = p.v; }
    }
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === o || Math.abs(p.lat - o.lat) > (p.spec.width + o.spec.width) / 2 + (p.state === 'drive' ? 0.2 : 0.9)) continue;
      const d = wrap(p.s - o.s);
      if (d <= 0) continue;
      const g = d - (p.spec.length + o.spec.length) / 2;
      if (g < gap) { gap = g; ahead = p.state === 'drive' ? p.v : 0; }
    }
    for (let i = 0; i < bodies.length; i++) { // what stands beside keeps to its lane, unless somebody pushed it over
      const p = bodies[i]; if (Math.abs(p.lat - o.lat) > (p.spec.width + o.spec.width) / 2 + 0.25) continue;
      const g = wrap(p.s - o.s) - (p.spec.length + o.spec.length) / 2; if (g > -1 && g < gap) { gap = Math.max(0.5, g); ahead = 0; }
    }
    if (player && Math.abs(player.lat - o.lat) < o.spec.width / 2 + player.half) {
      const d = -o.rel, g = d - o.spec.length / 2 - 2.4;
      if (d > 0 && g < gap) { gap = g; ahead = Math.max(0, player.v); }
    }
    const a = Math.min(o.hazard ? -HALT : MAX_BRAKE, pull(o.v, Math.min(want, giveWay(o)), gap, o.v - ahead));
    o.braking = a < -1.2 || (o.hazard && o.v < 0.5);
    o.v = Math.max(0, o.v + a * dt);
    o.latV += (STEER.back * (laneAt(o.lane, lanes) - o.lat) - STEER.damp * o.latV) * dt;
    // Nobody steers sideways while standing.
    if (o.v < 1) o.latV *= Math.exp(-6 * dt);
    o.s = (o.s + o.v * dt + L) % L;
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
    track.project(o.x, o.z, undefined, spot);
    const p = track.pointAt(spot.dist, at), c = Math.cos(o.yaw), s = Math.sin(o.yaw);
    const reach = (Math.abs(s * p.nx + c * p.nz) * o.spec.length + Math.abs(c * p.nx - s * p.nz) * o.spec.width) / 2;
    const room = Math.max(0, p.width / 2 + (track.def.runoff ?? 0) - 0.3 - reach);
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

  function throwOff(o) {
    o.state = 'loose'; o.hazard = true; o.braking = true;
  }

  /** A push (m/s) at a point: a nudge, or enough to throw the vehicle off its line. */
  function shove(o, dx, dz, hx, hz, impact) {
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
      if (p === o || Math.abs(wrap(p.s - o.s)) > (p.spec.length + o.spec.length) / 2 + 1) continue;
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

  const player = { lat: 0, v: 0, half: 1.3 };

  const traffic = {
    /** Vehicles that are there now (reused objects, any order): id, kind, paint 0..1, x, y, z, yaw, v, state, braking, hazard, rel (m ahead of the player). */
    list,

    /** New traffic around a car that stands or starts at (x, z). */
    reset(x, z) {
      while (list.length) free.push(list.pop());
      me = way = track.project(x, z, undefined, spot).dist;
      flow = 0; moodLeft = 0; mood = 'mixed';
      lo = way - BEHIND; hi = lo;
      while (hi < way + AHEAD) { fill(hi, true); hi += CHUNK; }
    },

    /** After a respawn: the same traffic, but room around the car. */
    makeRoom(x, z) {
      const to = track.project(x, z, undefined, spot).dist;
      if (Math.abs(wrap(to - me)) > 60) { traffic.reset(x, z); return; }
      for (let i = list.length - 1; i >= 0; i--) { const d = wrap(list[i].s - to); if (d > -CLEAR_BACK && d < CLEAR_AHEAD) remove(i); }
    },

    /**
     * One fixed step, after stepCars.
     * @param {object} car the player's CarState; a hit changes it
     * @param {number} dt
     * @returns {{ impact, hard, pos, nx, nz, vehicle }|null} the strongest hit of this step (reused); the normal points at the player
     */
    step(car, dt) {
      const p = track.project(car.pos.x, car.pos.z, undefined, spot), moved = wrap(p.dist - me);
      me = p.dist; way += moved; flow += STREAM * dt;
      player.lat = p.lateral;
      const t = track.pointAt(me, at), sideways = Math.abs(car.forward.x * t.nx + car.forward.z * t.nz);
      player.v = car.vel.x * t.tx + car.vel.z * t.tz;
      player.half = car.spec.width / 2 + sideways * (car.spec.length - car.spec.width) / 2 + 0.15;

      near.length = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const o = list[i];
        o.rel = wrap(o.s - me);
        if (o.rel > AHEAD + CHUNK || o.rel < -BEHIND - CHUNK || (o.state !== 'drive' && o.rel < -RUBBLE_BACK)) remove(i);
      }
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o.state === 'drive') drive(o, player, dt);
        else if (o.state === 'loose') slide(o, dt);
        if (Math.abs(o.rel) < 16) near.push(o);
      }
      for (let i = 0; i < bodies.length; i++) {
        const o = bodies[i]; o.rel = wrap(o.s - me);
        if (o.state === 'loose') slide(o, dt);
        if (Math.abs(o.rel) < 16) near.push(o);
      }
      for (let i = 0; i < list.length; i++) if (list[i].state === 'loose') pileUp(list[i]);
      for (let i = 0; i < bodies.length; i++) if (bodies[i].state === 'loose') pileUp(bodies[i]);

      // The stretch of the stream around the player: new vehicles come in at both ends, far away.
      const front = way + AHEAD - flow, back = way - BEHIND - flow;
      hi = Math.min(hi, front + CHUNK); lo = Math.max(lo, back - CHUNK);
      if (hi < front) { fill(hi, false); hi += CHUNK; }
      if (lo > back) { lo -= CHUNK; fill(lo, false); }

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
          if (o.state === 'drive') { const q = track.pointAt(o.s, at); o.lat += mx * q.nx + mz * q.nz; o.s = (o.s + mx * q.tx + mz * q.tz + L) % L; }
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
    get mood() { return mood; },
  };
  return traffic;
}
