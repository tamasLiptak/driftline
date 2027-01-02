// Developer tool: ten minutes of a full room on the expressway in simulated time: players drive, crash, pause, jump, leave and come back, races start.
// Usage: node dev/soak-traffic.mjs [seed] [minutes] [low|medium|high]   (no server, under a minute). Prints what must stay small; stops with an error when something breaks.
import { roomRig } from '../tests/helpers/room.mjs';
import { driver, drive, weave, compare, overlaps } from '../tests/helpers/roomDrive.mjs';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { MAX_MESSAGE_BYTES } from '../js/net/protocol.js';
import { seeded } from '../js/world/noise.js';

const seed = Number(process.argv[2] ?? 1), minutes = Number(process.argv[3] ?? 10), traffic = process.argv[4] ?? 'medium', track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), rnd = seeded(seed * 977 + 5);
const rig = roomRig({ seed }), host = rig.client({ delay: 30, jitter: 20 }), { code } = await rig.create(host, { traffic }), began = Date.now();
const check = (p) => { for (const o of p.sim.list) if (![o.x, o.y, o.z, o.s, o.v, o.yaw].every(Number.isFinite)) throw new Error('a vehicle is nowhere'); for (const o of p.works.bodies) if (![o.x, o.z, o.yaw].every(Number.isFinite)) throw new Error('a body is nowhere'); for (const e of p.works.list) for (const o of e.things) if (![o.x, o.y, o.z].every(Number.isFinite)) throw new Error('a thing is nowhere'); return p.sim.list.length; };
const start = (net, s) => { const v = 30 + rnd() * 25, p = driver(track, net, { events: true, s: track.over(s), lat: rnd() < 0.5 ? 1.75 : -1.75, v, drive: weave(v) }); p.enter(); return p; };
let ps = [start(host, 300)], names = 0, joined = 0, longest = 0, most = 0, only = 0, both = 0, pairs = 0, looks = 0, crash = 0, events = 0, differ = 0;
host.on('traffic', (m) => { longest = Math.max(longest, JSON.stringify(m.rows).length); });
let settled = 0, apart = 0;
for (let sec = 0; sec < minutes * 60; sec++) {
  const r = rnd();
  if (ps.length < 8 && r < 0.12) { const net = rig.client({ delay: 20 + rnd() * 90, jitter: rnd() * 40, skew: rnd() * 1e6 }); await rig.join(net, code, 'P' + names++); ps.push(start(net, ps[0].s + (rnd() - 0.3) * 600)); ps.at(-1).new = sec; joined++; }
  else if (ps.length > 3 && r < 0.17) { const p = ps.splice(1 + Math.floor(rnd() * (ps.length - 1)), 1)[0]; p.net.leave(); p.off = true; }
  else if (r < 0.2) { const p = ps[Math.floor(rnd() * ps.length)]; p.paused = !p.paused; p.new = sec; }
  else if (r < 0.23) { const p = ps[Math.floor(rnd() * ps.length)]; p.new = sec; p.jump(track.over(ps[0].s + (rnd() - 0.5) * 900)); }
  else if (r < 0.26) { const p = ps[Math.floor(rnd() * ps.length)]; p.drive = null; p.v = 45; p.crash = 3; crash++; }
  for (const p of ps) { if (p.crash && --p.crash === 0) p.drive = weave(30 + rnd() * 25); if (p.v < 1 && !p.paused && !p.crash) { p.stuck = (p.stuck ?? 0) + 1; if (p.stuck > 5) { p.stuck = 0; p.new = sec; p.jump(track.over(p.s + 60)); } } else p.stuck = 0; }
  drive(rig, ps, 1);
  for (const p of ps) if (!p.paused) { most = Math.max(most, check(p)); events = Math.max(events, p.works.list.length); }
  const on = ps.filter((p) => !p.paused); looks++;
  for (let i = 1; i < on.length; i++) { const c = compare(track, on[0], on[i]); only += c.only; both += c.both; if ([on[0], on[i]].every((p) => sec - (p.new ?? -9) > 3)) { settled += c.both; apart += c.only; } for (const e of on[0].works.list) if ([on[0], on[i]].every((p) => Math.abs(track.gap(p.s, e.s1)) < 300) && !on[i].works.list.some((x) => x.id === e.id)) differ++; }
  for (const p of on) pairs += overlaps(track, p);
}
if (longest > MAX_MESSAGE_BYTES - 400) throw new Error('messages too long'); if (rig.rooms.stats().players !== ps.length) throw new Error('somebody was thrown out');
global.gc?.();
console.log(`seed ${seed}, ${traffic}: ${minutes} min, ${joined} came in, ${crash} crashes | seen by both ${both}, by one ${only} (${(100 * only / (both + only)).toFixed(1)} %), 3 s after an arrival ${(100 * apart / (settled + apart)).toFixed(1)} %, events missing ${differ} | vehicles at most ${most}, events ${events}, in each other ${(pairs / looks).toFixed(2)} a look | longest rows ${longest} B | ${((Date.now() - began) / 1000).toFixed(0)} s, heap ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB`);
