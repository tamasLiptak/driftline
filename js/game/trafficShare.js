// The traffic of an online room: every vehicle belongs to one player, who moves it with traffic.js as if alone; the others get it with the
// state messages and move it on in between. Who hits one takes it over, who leaves one behind hands it to a player who still sees it, and the
// vehicles of a player who pauses or is gone go to the next one. New vehicles come from the seed and the clock of the room, so two players at
// the same edge of the traffic make the same ones. Pure JS: no three.js, no DOM, no network.
// Spec: docs/superpowers/specs/2026-12-27-shared-expressway-design.md
import { seeded } from '../world/noise.js';

/** Vehicles in one message at most; ms without a word after which a player counts as away; s after which a vehicle nobody speaks of is gone. */
export const PER_MESSAGE = 12, AWAY = 1000, UNHEARD = 2.5;
/** Vehicles in the list at most, those of others included. */
export const CROWD = 110;
/** m inside the edge of another player's traffic from which it is that player's to fill. */
const EDGE = 60;
/** s after a jump during which a player has no traffic of its own around it yet. */
const FRESH = 2;
/** s after which everybody knows the vehicles around a player who came or jumped. */
const SETTLED = 5;
/** s: the seed of the stream changes, so a place met again has other cars; removed ones are remembered; a mistake in the place is made up for. */
const ERA = 240, BURIED = 4, EASE = 0.13;
/** s that a newcomer waits for the first word of the others; s for which a vehicle counts as just made; s between two looks for vehicles in one place; m behind and ahead of a driver where nothing vanishes. */
const HEAR = 1, NEW = 3, TIDY = 0.5, SIGHT = [90, 200];
/** So much later than what is known here can a turn be; more comes from no honest page, and at the limit of the protocol nobody could take the vehicle over any more. */
export const TURNS = 1e4;
/** m of mistake that is not made up for but jumped. */
const JUMP = 14;
const DRIVE = 0, LOOSE = 1, WRECK = 2, GONE = 3, STATES = ['drive', 'loose', 'wreck'];
const TAU = Math.PI * 2;
const int = Math.round, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = (x, n) => ((x % n) + n) % n, turnOf = (a) => a - TAU * Math.round(a / TAU);

/**
 * @param {object} kit what traffic.js lends: { track, list, roads, names, specs, chunk, ahead, behind, rubble, clear: [back, ahead], fillOf, me(), player, past, over, roadOf, placeOf, pose, share, slide, add, make, remove, spring }
 * @param {{ me: number, seed: number, age: () => number|null }} room me: the own player id; age: s by the clock of the room
 */
export function createShare(kit, { me, seed, age }) {
  const { track, list, roads, names, past, over } = kit;
  /** The other drivers: id -> { id, s, lat, v, half, road, live, carries, since } */
  const drivers = new Map(), crowd = [], urgent = [], buried = new Map(), moods = new Map();
  let t = age() ?? 0, still = null, since = t, own = 0, last = t, woke = false, tidied = 0, expected = 0;
  const came = t;

  /** The grid of a race waits there: no traffic until GO. */
  const quiet = (s) => { if (!still || t >= still.until) return false; const d = past(s, still.at); return d > -still.back && d < still.ahead; };

  // ---- who sees what
  const seenFrom = (o, s, place) => { if (place !== place) return false; const rel = past(o.s, s); return rel < kit.ahead + kit.chunk && rel > (o.state === 'drive' ? -kit.behind - kit.chunk : -kit.rubble); };
  const wants = (c, o) => c.live && c.carries && seenFrom(o, c.s, kit.placeOf(o.road, c));
  function taker(o) { let best = null; for (let i = 0; i < crowd.length; i++) if (wants(crowd[i], o) && (!best || crowd[i].id < best.id)) best = crowd[i]; return best; }

  function claim(o) { if (o.owner === me) return; o.owner = me; o.turn++; o.since = t; o.due = true; o.offS = o.offL = o.offX = o.offZ = o.offYaw = o.acc = 0; }
  function hand(o, c) { o.owner = c.id; o.turn++; urgent.push(entry(o, 0)); }
  function end(o) { if (o.owner !== me) claim(o); o.turn++; bury(o.id, o.turn); if (taker(o)) urgent.push(entry(o, 0, GONE)); }
  function kill(i) { end(list[i]); kit.remove(i); }
  function bury(id, turn) { buried.set(id, { turn, until: t + BURIED }); if (buried.size > 200) for (const [k, b] of buried) if (b.until < t) buried.delete(k); }
  const rename = (o) => { o.id = 1e8 + (me % 8000) * 1e5 + (own = (own + 1) % 1e5); };

  // ---- one vehicle as a row of whole numbers: [id, owner, turn, bits, cm along, cm across, cm/s, cm/s across] or, off its line, [.., cm along, x, z, mrad, vx, vz, mrad/s]
  function entry(o, ahead, code = o.state === 'drive' ? DRIVE : o.state === 'loose' ? LOOSE : WRECK) {
    const aim = o.join ?? o.exit, bits = names.indexOf(o.kind) + code * 8 + (o.braking ? 32 : 0) + (o.hazard ? 64 : 0) + clamp(o.lane + 1, 0, 7) * 128 + clamp(o.merging + 1, 0, 7) * 1024
      + clamp(int((o.want - 16) * 4), 0, 63) * 8192 + clamp(int(o.paint * 255), 0, 255) * 524288 + (aim ? roads.indexOf(aim) : 0) * 134217728 + (o.join ? 1073741824 : 0);
    const row = [o.id, o.owner, o.turn, bits, int((code === DRIVE ? over(o.s + o.v * ahead) : o.s) * 100)];
    if (code === DRIVE) row.push(int((o.lat + o.latV * ahead) * 100), int(o.v * 100), int(o.latV * 100));
    else row.push(int((o.x + o.vel.x * ahead) * 100), int((o.z + o.vel.z * ahead) * 100), int(turnOf(o.yaw + o.yawRate * ahead) * 1000), int(o.vel.x * 100), int(o.vel.z * 100), int(o.yawRate * 1000));
    return row;
  }

  /** Put what a row says into a vehicle. @returns {boolean} false: it makes no sense on this track */
  function read(o, row, late) {
    const bits = row[3], code = (bits >> 3) & 3, kind = names[bits & 7], lane = ((bits >> 7) & 7) - 1, s0 = row[4] / 100, road = kit.roadOf(s0);
    if (!kind || lane >= road.lanes || (road.route ? false : s0 >= track.length + 1) || (code !== DRIVE) !== (row.length === 11)) return false;
    const aim = (bits >> 27) & 7 ? roads[(bits >> 27) & 7] : null, join = (bits & 1073741824) !== 0;
    if (((bits >> 27) & 7) && aim?.parent !== road) return false;
    if (lane < 0 && !aim) return false;
    const fresh = o.kind === '', was = { s: o.s, lat: o.lat, x: o.x, z: o.z, yaw: o.yaw, v: o.netV, road: o.road, drive: o.state === 'drive' };
    o.kind = kind; o.spec = o.car.spec = kit.specs[kind]; o.road = road; o.lane = lane; o.exit = aim && !join ? aim : null; o.join = aim && join ? aim : null;
    o.braking = (bits & 32) !== 0; o.hazard = (bits & 64) !== 0; o.merging = ((bits >> 10) & 7) - 1; o.want = 16 + ((bits >> 13) & 63) / 4; o.paint = ((bits >> 19) & 255) / 255;
    o.state = STATES[code] ?? 'wreck'; o.offS = o.offL = o.offX = o.offZ = o.offYaw = 0;
    if (code === DRIVE) {
      const v = row[6] / 100, gap = t - o.heard;
      o.acc = !fresh && was.drive && gap > 0.03 && gap < 1 ? clamp((v - was.v) / gap, -8, 1.6) : 0; o.netV = v;
      o.v = v; o.latV = row[7] / 100; o.s = over(s0 + v * late); o.lat = row[5] / 100 + o.latV * late;
      if (!fresh && was.drive && was.road === road) { o.offS = past(was.s, o.s); o.offL = was.lat - o.lat; if (Math.abs(o.offS) > JUMP) o.offS = o.offL = 0; o.s = over(o.s + o.offS); o.lat += o.offL; }
      kit.pose(o);
    } else {
      settle(o, s0, row[5] / 100, row[6] / 100, row[7] / 1000, row[8] / 100, row[9] / 100, row[10] / 1000, late, fresh);
    }
    o.rel = past(o.s, kit.me()); o.heard = t;
    return true;
  }
  const at = {};
  /** Put one that has left its line where somebody else has it. fresh: it was not there before. */
  function settle(o, s, x, z, yaw, vx, vz, w, late, fresh) {
    const wasX = o.x, wasZ = o.z, wasYaw = o.yaw;
    o.s = over(s); o.road = kit.roadOf(o.s); o.vel.x = vx; o.vel.z = vz; o.yawRate = w; o.x = x + vx * late; o.z = z + vz * late; o.yaw = yaw + w * late; o.latV = o.acc = o.v = 0; o.offX = o.offZ = o.offYaw = 0;
    const p = track.pointAt(o.s, at); o.lat = (o.x - p.x) * p.nx + (o.z - p.z) * p.nz;
    if (!fresh) { o.offX = wasX - o.x; o.offZ = wasZ - o.z; o.offYaw = turnOf(wasYaw - o.yaw); if (Math.hypot(o.offX, o.offZ) > JUMP) o.offX = o.offZ = o.offYaw = 0; o.x += o.offX; o.z += o.offZ; o.yaw += o.offYaw; }
    kit.share(o);
  }

  function takeOne(row, late) {
    const [id, owner, turn] = row, grave = buried.get(id);
    if (grave && turn <= grave.turn && grave.until > t) return;
    let i = -1; for (let k = 0; k < list.length; k++) if (list[k].id === id) { i = k; break; }
    if (turn > (i >= 0 ? list[i].turn : 0) + TURNS) return;
    const gone = ((row[3] >> 3) & 3) === GONE;
    if (i >= 0) {
      const o = list[i];
      if (o.owner === me && owner !== me && o.turn === 0 && turn === 0 && Math.abs(past(row[4] / 100, o.s)) > 30) { // the same one made twice, far apart: two vehicles
        if (me < owner) return;
        rename(o); o.due = true; i = -1;
      } else if (turn < o.turn || (turn === o.turn && (owner > o.owner || owner === me))) return;
    }
    if (gone) { bury(id, turn); if (i >= 0) kit.remove(i); return; }
    if (i >= 0) { const o = list[i]; if (read(o, row, late)) { if (o.owner !== owner) o.since = t; o.owner = owner; o.turn = turn; if (owner === me) o.due = true; } return; }
    if (list.length >= CROWD) { for (let k = list.length - 1; k >= 0; k--) if (list[k].owner !== me && t - list[k].heard > UNHEARD) kit.remove(k); if (list.length >= CROWD) return; }
    const o = kit.make(); o.kind = ''; o.id = id; o.owner = owner; o.turn = turn; o.since = t; o.due = owner === me; o.heard = -99; o.netV = 0;
    o.push.x = o.push.z = 0; o.solid = true; o.clear = false; // it may have come out of nowhere inside the own car (after a pause)
    o.yieldTo = -1; o.latV = o.yawRate = 0;
    if (!read(o, row, late) || (owner !== me && !seenFrom(o, kit.me(), kit.placeOf(o.road, kit.player)))) return;
    list.push(o);
    // One just made where another player already has one, or two made in one place: the new one goes, or that of the player with the higher number.
    for (let k = list.length - 2; k >= 0; k--) { const p = list[k]; if (p.owner === me && p.turn === 0 && t - p.since < NEW && (owner < me || turn > 0) && within(p, o, 1)) kill(k); }
  }

  /** Do two stand in one place? */
  const within = (p, o, more) => p.state !== 'loose' && o.state !== 'loose' && p.road === o.road && Math.abs(p.lat - o.lat) < 1.4 && Math.abs(past(p.s, o.s)) < (p.spec.length + o.spec.length) / 2 + more;
  const seenNow = (o) => { const near = (d) => d > -SIGHT[0] && d < SIGHT[1]; if (near(o.rel)) return true; for (let i = 0; i < crowd.length; i++) if (crowd[i].live && near(past(o.s, crowd[i].s))) return true; return false; };
  /** Two in one place, because two players did not know of each other's yet: far from everybody one of them goes. */
  function tidy() {
    for (let i = list.length - 1; i > 0; i--) for (let k = i - 1; k >= 0; k--) {
      const a = list[i], b = list[k]; if (!within(a, b, -0.4)) continue;
      const first = a.state !== b.state ? a.state === 'drive' : a.owner !== b.owner ? a.owner > b.owner : a.id > b.id, gone = first ? a : b;
      if (gone.owner === me && !seenNow(gone)) { kill(first ? i : k); break; }
    }
  }

  // ---- new vehicles: a stream of pieces that rolls along the road by the clock of the room
  function moodAt(index, era, k) {
    const key = index * 1e6 + era; let row = moods.get(key);
    if (!row) {
      if (moods.size > 12) moods.clear();
      const rnd = seeded(seed ^ Math.imul(key + 1, 0x9e3779b1)); let mood = 'mixed', left = 0; row = [];
      for (let i = 0; i < 512; i++) { if (left <= 0) [mood, left] = kit.moodAfter(mood, rnd); left--; row.push(mood); }
      moods.set(key, row);
    }
    return row[wrap(k, 512)];
  }
  const make = (o) => { o.owner = me; o.turn = 0; o.since = t; o.due = false; o.sent = -99; o.paint = Math.round(o.paint * 255) / 255; o.offS = o.offL = o.offX = o.offZ = o.offYaw = o.acc = 0; };
  function fill(road, k, keepClear) {
    const index = roads.indexOf(road), count = road.route ? 4096 : Math.round(track.length / kit.chunk), size = road.route ? kit.chunk : track.length / count, piece = wrap(k, count), flow = road.stream * t, u = k * size + flow, era = Math.floor(t / ERA) % 512;
    // Somebody else drives in the middle of it, and has been there: that traffic comes from there.
    const mid = u + size / 2, on = road.route ? clamp(mid, road.base, road.base + road.length) : over(mid);
    if (road.route && (mid < road.base || mid > road.base + road.length)) return;
    for (let i = 0; i < crowd.length; i++) {
      const c = crowd[i]; if (!c.live || !c.carries) continue;
      const place = kit.placeOf(road, c); if (place !== place) continue;
      const rel = past(on, place); if (rel < -kit.behind + EDGE || rel > kit.ahead - EDGE) continue;
      if (!keepClear || t - c.since >= FRESH || c.id < me) return;
    }
    const mood = road.mood = moodAt(index, era, piece), rnd = seeded(seed ^ Math.imul((era * 8 + index) * 4096 + piece + 1, 0x85ebca6b)), first = Math.floor(rnd() * road.lanes), turn = rnd() < 0.5 ? 1 : road.lanes - 1; let came = 0;
    for (let n = 0; n < road.lanes; n++) {
      const lane = (first + n * turn) % road.lanes, go = rnd(), spot = rnd(), its = seeded(Math.floor(rnd() * 0x7fffffff)), id = ((era * 8 + index) * 4096 + piece) * 4 + lane + 1;
      const s = u + kit.spotIn(spot, piece + seed % 512) * size, rel = s - road.way, grave = buried.get(id);
      if (go >= kit.fillOf(mood, road, s, came) * kit.shareIn(piece + seed % 512, lane)) continue;
      came++;
      if (road.route && (s < road.base + road.clear || s > road.base + road.length - road.line)) continue;
      if (keepClear && rel > -kit.clear[0] && rel < kit.clear[1]) continue;
      if (still && quiet(over(s))) continue;
      if ((grave && grave.until > t) || list.some((o) => o.id === id)) continue;
      const o = kit.add(road, s, lane, its, id);
      if (o) make(o);
    }
  }

  const room = {
    /** The other drivers near and far, for traffic.js: they are braked for. */
    crowd,
    get me() { return me; },
    claim, kill, settle,
    /** May this player put a new vehicle at s, besides the stream? Not in sight of somebody else, and of those who have it ahead only the nearest, who knows best what is there; not while one of them has just come and does not know it all yet. */
    mayAdd(s) { if ((still && quiet(s)) || (crowd.length && t - since < SETTLED)) return false; for (let i = 0; i < crowd.length; i++) { const c = crowd[i], d = past(s, c.s); if (c.live && ((t - c.since < SETTLED && Math.abs(d) < kit.ahead + kit.behind) || Math.abs(d) < kit.far || (c.carries && d > -kit.behind && d < kit.ahead + EDGE && d < past(s, kit.me())))) return false; } return true; },
    /** A vehicle made that way: it is this player's, with a number of its own. */
    own(o) { make(o); rename(o); o.due = true; },

    /**
     * Once per frame, before the fixed steps: where the others are.
     * @param {{ id: number, car: object, spec: object, late: number, carries: boolean }[]} others late: ms since the last word; carries: knows of the traffic
     * @param {number} [count] how many others the room has, also those nothing was heard of yet
     */
    meet(others, count = others.length) {
      expected = count;
      t = age() ?? t; crowd.length = 0;
      if (t - last > AWAY / 1000) { since = t; woke = true; for (let i = list.length - 1; i >= 0; i--) if (list[i].owner === me && drivers.size && taker2(list[i], others)) kit.remove(i); else list[i].clear = false; } // back from a pause: the others have them now
      last = t;
      for (const c of others) {
        const p = track.project(c.car.pos.x, c.car.pos.z, undefined, spot), here = track.through(p.dist), was = drivers.get(c.id), d = was ?? { id: c.id, s: here, since: t };
        if (was && !(Math.abs(past(here, d.s)) < 600)) d.since = t;
        d.s = here; d.road = kit.roadOf(here); d.lat = here === p.dist ? p.lateral : 60; d.live = c.late < AWAY; d.carries = !!c.carries;
        const q = track.pointAt(here, at), side = Math.abs(c.car.forward.x * q.nx + c.car.forward.z * q.nz);
        d.v = c.car.vel.x * q.tx + c.car.vel.z * q.tz; d.half = c.spec.width / 2 + side * (c.spec.length - c.spec.width) / 2 + 0.15;
        drivers.set(c.id, d); crowd.push(d);
      }
      if (drivers.size > crowd.length) for (const id of drivers.keys()) if (!crowd.some((d) => d.id === id)) drivers.delete(id);
    },

    /** Vehicles from another player's message. late: s since they were written down. */
    take(rows, late) { t = Math.max(t, age() ?? t); const l = clamp(late, 0, 0.5); for (const row of rows) takeOne(row, l); },

    /** The own vehicles that others see, the most pressing ones, for the next message. ahead: s until the server has it. */
    pack(ahead) {
      const out = urgent.splice(0, PER_MESSAGE), due = [];
      for (const o of list) {
        if (o.owner !== me) continue;
        let near = Infinity; for (const c of crowd) if (wants(c, o)) near = Math.min(near, Math.abs(past(o.s, c.s)));
        if (near === Infinity) continue;
        o.need = o.due ? 1e6 : (t - o.sent) * (o.state === 'loose' ? 5 : near < 140 ? 3 : o.state === 'wreck' ? 0.6 : 1);
        due.push(o);
      }
      if (due.length > PER_MESSAGE - out.length) due.sort((a, b) => b.need - a.need);
      for (let i = 0; i < due.length && out.length < PER_MESSAGE; i++) { due[i].due = false; due[i].sent = t; out.push(entry(due[i], ahead)); }
      return out;
    },

    /** Keep a stretch free: m around `at`, until so many s of the room's clock. The vehicles there go, whoever drives them. */
    hold(o) { t = age() ?? t; still = o; if (o) for (let i = list.length - 1; i >= 0; i--) if (quiet(list[i].s)) kill(i); },

    /** Before a step: does this vehicle stay in the list? */
    keep(o) {
      if (still && o.owner === me && quiet(o.s)) { end(o); return false; }
      const here = o.road.on && seenFrom(o, kit.me(), 0);
      if (o.owner === me) { if (here) return true; const c = taker(o); if (c) hand(o, c); return false; }
      if (!here) return false;
      const c = drivers.get(o.owner);
      if (!c?.live || !c.carries) { const other = taker(o); if (!other || me < other.id) claim(o); else if (t - o.heard > UNHEARD) return false; return true; }
      return t - o.heard < UNHEARD;
    },

    /** One step of a vehicle of somebody else. */
    follow(o, dt) {
      const k = Math.exp(-dt / EASE);
      if (o.state === 'drive') {
        const s = o.s - o.offS, lat = o.lat - o.offL;
        if (t - o.heard < 0.4) o.v = Math.max(0, o.v + o.acc * dt);
        o.latV += kit.spring(o, lat) * dt; if (o.v < 1) o.latV *= Math.exp(-6 * dt);
        o.offS *= k; o.offL *= k; o.s = over(s + o.v * dt + o.offS); o.lat = lat + o.latV * dt + o.offL;
        kit.pose(o); return;
      }
      if (o.state === 'wreck' && !o.offX && !o.offZ) return;
      o.x -= o.offX; o.z -= o.offZ; o.yaw -= o.offYaw;
      if (o.state === 'loose') kit.slide(o, dt);
      o.offX *= k; o.offZ *= k; o.offYaw *= k; if (Math.abs(o.offX) + Math.abs(o.offZ) < 1e-3) o.offX = o.offZ = o.offYaw = 0;
      o.x += o.offX; o.z += o.offZ; o.yaw += o.offYaw; kit.share(o);
    },

    /** May this push change a vehicle here? A soft touch leaves one alone that somebody else has just taken. */
    push(o, dv) { if (o.owner === me) return true; if (dv < 0.4 && t - o.since < 0.5) return false; claim(o); return true; },

    /** After a step: the others roll on, new vehicles come in at the edges. */
    flow(dt) {
      t += dt; last = t;
      for (let i = 0; i < crowd.length; i++) crowd[i].s = over(crowd[i].s + crowd[i].v * dt);
      if (t - came < HEAR && crowd.length < expected) return; // who has just come in hears first what is there already
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i], place = kit.placeOf(r, kit.player), was = r.on, size = r.route ? kit.chunk : track.length / Math.round(track.length / kit.chunk);
        r.on = place === place; if (!r.on) continue;
        const anew = !was || (r.route && Math.abs(place - r.way) > 600);
        r.way = anew ? place : r.way + (r.route ? place - r.way : past(place, over(r.way)));
        const hi = Math.floor((r.way + kit.ahead - r.stream * t) / size), lo = Math.floor((r.way - kit.behind - r.stream * t) / size);
        if (woke && !anew) { r.hi = hi; r.lo = lo; continue; } // what rolled by meanwhile is not made up for: nothing appears out of nowhere
        if (anew) { for (let k = lo; k <= hi; k++) fill(r, k, true); r.hi = hi; r.lo = lo; continue; }
        r.hi = Math.min(r.hi, hi); r.lo = Math.max(r.lo, lo);
        if (r.hi < hi) fill(r, ++r.hi, false);
        if (r.lo > lo) fill(r, --r.lo, false);
      }
      woke = false; if (t - tidied > TIDY && crowd.length) { tidied = t; tidy(); }
    },

    /** The own car is put somewhere else: who still sees the vehicles gets them. */
    scatter() { for (const o of list) if (o.owner === me) { const c = taker(o); if (c) hand(o, c); } since = t; },
    get since() { return since; },
  };
  const spot = { dist: 0, lateral: 0, index: 0, offRoad: false };
  /** Does one of the others see this vehicle, going by where they were last? */
  function taker2(o, others) { for (const c of drivers.values()) { const now = others.find((x) => x.id === c.id); if (now && now.late < AWAY && now.carries && seenFrom(o, c.s, kit.placeOf(o.road, c))) return c; } return null; }
  return room;
}
