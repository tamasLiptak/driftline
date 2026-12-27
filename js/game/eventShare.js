// The road events of an online room: roadworks, breakdowns and accidents stand in the same places for everyone, and what a car knocks over lies
// in the same place for everyone. Which events there are comes from the seed and the clock of the room, in a new selection every few minutes.
// Nothing changes before anybody's eyes: who still sees an old event keeps it, who already looks at the place of a new one does without it, and
// says so to the others. A thing or vehicle that is hit goes to the others with its speed. Pure JS: no three.js, no DOM, no network.
// Spec: docs/superpowers/specs/2026-12-27-shared-expressway-design.md
import { seeded } from '../world/noise.js';
import { stepLoose } from './looseThings.js';
import { TURNS } from './trafficShare.js';

/** s for which a selection stands; events of one at most; rows in one message at most. */
export const EVENTS_ERA = 300, PER_ERA = 32, ROWS_MOST = 6; // with a full load of vehicles a message stays below MAX_MESSAGE_BYTES
/** s between two looks at what has to stand; between two notices; a notice counts; after a jump the others are still listened to. */
const LOOK = 0.2, TELL = 0.4, COUNTS = 1.3, FRESH = 2;
/** m: nobody sees an event come or go beyond that; m along the road between an old and a new one; m from which the others hear of a thing. */
const UNSEEN = 700, CLASH = 1200, NEAR = 1600;
/** m around the line and around the place where one comes in that stay free; m that a thing may be thrown. */
/** Old events that are believed at once: more than players can see at a time come from no honest page. */
const HELD = 8;
const START = [-560, 160], THROWN = 700;
/** Number of the first vehicle of an event among its things. */
const BODY = 200;
const int = Math.round, turnOf = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2)), NOBODY = Object.freeze([]);

/**
 * @param {object} kit what roadEvents.js lends: { track, works, spots, routes, apart, hills, reach, gone, past, ahead(s), me(), build(spot, id, random), drop(i), slide }
 * @param {{ me: number, seed: number, age: () => number|null, share: object }} room me: the own player id; age: s by the clock of the room; share: createShare() of trafficShare.js
 */
export function createEventShare(kit, { me, seed, age, share }) {
  const { track, works, past } = kit, come = track.through(track.project(track.spawn.pos.x, track.spawn.pos.z).dist);
  const spots = kit.spots.filter((p) => [0, come].every((s) => { const d = past(p.s, s); return d < START[0] || d > START[1]; }));
  const heard = new Map(), without = new Set(), plans = new Map();
  let t = age() ?? 0, looked = -99, told = -99, arrived = t, fresh = true, round = 0;

  /** The events of a selection: [{ id, spot }]. The same for everyone. */
  function planOf(era) {
    let plan = plans.get(era); if (plan) return plan;
    const rnd = seeded(seed ^ Math.imul(era + 1, 0x6c8e9cf5)), between = ([a, b]) => a + (b - a) * rnd(), L = track.length; plan = [];
    const put = (s, from, to) => { // a place near s
      for (let grow = 150; grow <= 1200; grow += 150) {
        const list = spots.filter((p) => p.s >= from && p.s < to && p.s >= s && p.s <= s + grow);
        if (list.length) { const spot = list[Math.floor(rnd() * list.length)]; if (plan.length < PER_ERA) plan.push({ id: era * PER_ERA + plan.length + 1, spot }); return spot.s; }
      }
      return s + 300;
    };
    const first = rnd() * kit.apart[0]; for (let s = first; s < Math.min(L, first + L - kit.apart[0]);) s = put(s, 0, L) + between(kit.apart);
    for (const o of kit.routes) for (let s = o.base + rnd() * kit.hills.apart[0]; s < o.base + o.length;) s = put(s, o.base, o.base + o.length) + between(kit.hills.apart);
    if (plans.size > 8) plans.clear(); plans.set(era, plan); return plan;
  }
  const eraOf = (id) => Math.floor((id - 1) / PER_ERA), eventOf = (id) => planOf(eraOf(id)).find((e) => e.id === id) ?? null;
  const said = (id) => { const h = heard.get(id); return h && h.until > t ? h.on : null; };
  const near = (s) => { for (let i = 0; i < share.crowd.length; i++) { const c = share.crowd[i]; if (c.live && c.carries && Math.abs(past(s, c.s)) < NEAR) return true; } return false; };

  /** What has to stand now, and what not? */
  function look() {
    const era = Math.floor(t / EVENTS_ERA), here = kit.me(), list = works.list;
    if (t - looked > 1.5) { // back from a pause: the others go on with what they see
      if (looked > 0 && share.crowd.some((c) => c.live && c.carries)) for (let i = list.length - 1; i >= 0; i--) if (eraOf(list[i].id) < era && said(list[i].id) !== true) kit.drop(i);
      fresh = true; arrived = t;
    }
    looked = t;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], away = e.rel >= UNSEEN;
      if (eraOf(e.id) < era ? away && said(e.id) !== true : said(e.id) === false && (away || t - arrived < FRESH)) { if (eraOf(e.id) === era) without.add(e.id); kit.drop(i); }
    }
    for (const id of heard.keys()) if (heard.get(id).until <= t) heard.delete(id);
    const wanted = planOf(era).filter((e) => said(e.id) !== true); for (const [id, h] of heard) if (h.on) { const e = eventOf(id); if (e) wanted.unshift(e); }
    for (const { id, spot } of wanted) {
      const rel = past(spot.s, here), ahead = Math.min(kit.ahead(spot.s), rel >= 0 ? rel : Infinity), close = rel > -kit.gone && rel < UNSEEN, old = eraOf(id) < era;
      if (!close && ahead > kit.reach) { without.delete(id); continue; }
      if (without.has(id) || list.some((e) => e.id === id)) continue;
      if (old && list.some((e) => eraOf(e.id) < era && Math.abs(past(e.s0, spot.s)) < CLASH / 2)) continue; // never one in the other
      if (said(id) !== true && (old || said(id) === false || (close && !fresh) || list.some((e) => eraOf(e.id) < eraOf(id) && Math.abs(past(e.s0, spot.s)) < CLASH))) { without.add(id); continue; }
      kit.build(spot, id, seeded(seed ^ Math.imul(id, 0x9e3779b1)));
    }
    for (const id of without) if (eraOf(id) < era) without.delete(id);
    fresh = false;
  }

  // ---- things and vehicles as rows of whole numbers: [event, number, turn, whose, cm x, y, z, mrad, up x, y, z / 1000] and, while it flies, [.., cm/s x, y, z, mrad of its axis, spin, turning];
  // a vehicle: [event, BODY + number, turn, whose, slides, cm along, x, z, mrad, cm/s x, z, mrad/s]
  function thingRow(e, k) {
    const o = e.things[k], row = [e.id, k, o.turns, o.owner, int(o.x * 100), int(o.y * 100), int(o.z * 100), int(turnOf(o.yaw) * 1000), int(o.ux * 1000), int(o.uy * 1000), int(o.uz * 1000)];
    if (o.state !== 'rest') row.push(int(o.vx * 100), int(o.vy * 100), int(o.vz * 100), int(Math.atan2(o.ax, o.az) * 1000), int(o.spin * 1000), int(o.turn * 1000));
    return row;
  }
  const bodyRow = (e, o) => [e.id, BODY + o.nr, o.turn, o.owner, o.state === 'loose' ? 1 : 0, int(o.s * 100), int(o.x * 100), int(o.z * 100), int(turnOf(o.yaw) * 1000), int(o.vel.x * 100), int(o.vel.z * 100), int(o.yawRate * 1000)];
  const bodyOf = (e, nr) => works.bodies.find((o) => o.event === e.id && o.nr === nr && !o.fixed);
  /** Is this news? The later hit counts, then the lower player; who has hit it knows best where it ends. */
  const newer = (turn, owner, from, was, his) => (turn > was && turn <= was + TURNS) || (turn === was && (owner < his || (owner === his && owner === from && from !== me)));

  function takeThing(e, row, late, from) {
    const o = e.things[row[1]]; if (!o || !newer(row[2], row[3], from, o.turns ?? 0, o.owner ?? 1e9)) return;
    const x = row[4] / 100, y = row[5] / 100, z = row[6] / 100, up = Math.hypot(row[8], row[9], row[10]);
    if (!(up > 500) || Math.hypot(x - o.x, z - o.z) > THROWN || Math.abs(y - o.y) > 200) return;
    o.turns = row[2]; o.owner = row[3]; o.due = false; o.x = x; o.y = y; o.z = z; o.yaw = row[7] / 1000; o.ux = row[8] / up; o.uy = row[9] / up; o.uz = row[10] / up;
    if (row.length === 11) { o.state = 'rest'; o.vx = o.vy = o.vz = o.spin = o.turn = 0; return; }
    const a = row[14] / 1000; o.vx = row[11] / 100; o.vy = row[12] / 100; o.vz = row[13] / 100; o.ax = Math.sin(a); o.az = Math.cos(a); o.spin = row[15] / 1000; o.turn = row[16] / 1000; o.state = 'fly';
    for (let k = int(late * 60); k > 0 && o.state === 'fly'; k--) stepLoose(o, NOBODY, track, 1 / 60, Math.random);
  }
  function takeBody(e, row, late, from) {
    const o = bodyOf(e, row[1] - BODY); if (!o || !newer(row[2], row[3], from, o.turn, o.owner || 1e9)) return;
    if (Math.hypot(row[6] / 100 - o.x, row[7] / 100 - o.z) > THROWN || Math.abs(past(row[5] / 100, o.s)) > THROWN) return;
    if (o.owner !== row[3]) o.since = t; o.turn = row[2]; o.owner = row[3]; o.due = false; o.state = row[4] ? 'loose' : 'wreck';
    share.settle(o, row[5] / 100, row[6] / 100, row[7] / 100, row[8] / 1000, row[9] / 100, row[10] / 100, row[11] / 1000, late, false);
  }

  return {
    planOf,
    get me() { return me; },
    /** The car stands somewhere else, or everything begins. */
    arrive() { t = age() ?? t; fresh = true; arrived = looked = t; without.clear(); look(); },
    step(dt) { t = Math.max(t + dt, age() ?? 0); if (t - looked >= LOOK) look(); },
    /** The own car or a vehicle of the own traffic has hit a thing. */
    hit(o) { o.turns = (o.turns ?? 0) + 1; o.owner = me; o.due = true; },
    /** It has come to rest: the others hear where. */
    rest(o) { if (o.owner === me) o.due = true; },

    /** Rows of a player's message. late: s since they were written down. */
    take(rows, late, from) {
      t = Math.max(t, age() ?? 0); const l = Math.min(0.5, Math.max(0, late)), now = Math.floor(t / EVENTS_ERA);
      for (const row of rows) {
        const era = eraOf(row[0]); if (era > now || era < 0) continue;
        if (row.length === 2) { if ((row[1] ? era < now : era === now) && eventOf(row[0]) && (heard.has(row[0]) || !row[1] || [...heard.values()].filter((h) => h.on).length < HELD)) heard.set(row[0], { on: row[1] === 1, until: t + COUNTS }); continue; }
        const e = works.list.find((x) => x.id === row[0]); if (!e) continue;
        if (row.length === 12) takeBody(e, row, l, from); else if (row[1] < BODY) takeThing(e, row, l, from);
      }
    },

    /** For the next message: what stands or is missing against the plan, what was hit, and one thing after the other that no longer stands in its place. */
    pack() {
      const out = []; if (!share.crowd.some((c) => c.live && c.carries)) return out;
      if (t - told > TELL) {
        told = t; const era = Math.floor(t / EVENTS_ERA);
        for (const e of works.list) if (eraOf(e.id) < era) out.push([e.id, 1]);
        for (const id of without) out.push([id, 0]);
        out.length = Math.min(out.length, ROWS_MOST);
      }
      let moved = 0;
      for (const e of works.list) {
        if (!near(e.s1)) continue;
        for (const o of works.bodies) if (o.event === e.id && o.turn > 0) { moved++; if (o.owner === me && (o.due || o.state === 'loose' || o.slid) && out.length < ROWS_MOST) { o.due = false; o.slid = o.state === 'loose'; out.push(bodyRow(e, o)); } }
        for (let k = 0; k < e.things.length; k++) { const o = e.things[k]; if (o.turns > 0) { moved++; if (o.due && out.length < ROWS_MOST) { o.due = false; out.push(thingRow(e, k)); } } }
      }
      if (moved && out.length < ROWS_MOST) { // for who comes later
        let n = round++ % moved;
        for (const e of works.list) {
          if (!near(e.s1)) continue;
          for (const o of works.bodies) if (o.event === e.id && o.turn > 0 && n-- === 0) out.push(bodyRow(e, o));
          for (let k = 0; k < e.things.length; k++) if (e.things[k].turns > 0 && n-- === 0) out.push(thingRow(e, k));
        }
      }
      return out;
    },
  };
}
