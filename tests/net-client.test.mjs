// Net client (js/net/client.js) against a fake WebSocket: create/join, state throttle, clock offset,
// interpolation and extrapolation of remote cars, roster events, malformed messages, close.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createNetClient, INTERP_DELAY, EXTRAPOLATE_MAX, RING_SIZE, STALE_AFTER, REQUEST_TIMEOUT, DRIFT_STALE,
} from '../js/net/client.js';
import { STATE_HZ } from '../js/net/protocol.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';
import { TRACK_DEFS, ARCHIVED_TRACKS } from '../js/track/trackDefs.js';

const TRACK = TRACK_DEFS[0].id;
const LOOK = defaultBuild('kaido86');

class FakeWS {
  static last = null;
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.closed = false; FakeWS.last = this; }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.closed = true; }
  open() { this.readyState = 1; this.onopen?.(); }
  recv(o) { this.onmessage?.({ data: typeof o === 'string' ? o : JSON.stringify(o) }); }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
  of(t) { return this.sent.filter((m) => m.t === t); }
}

/** A client on a fake socket and a hand-moved clock. Timeouts are kept in `timeouts` (fire them by hand). */
function rig() {
  const clock = { t: 10000 };
  const timeouts = new Map();
  let nextId = 1;
  const timers = {
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: (fn, ms) => { const id = ++nextId; timeouts.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timeouts.delete(id); },
  };
  const net = createNetClient({ url: 'ws://test/net', WebSocketImpl: FakeWS, now: () => clock.t, ...timers });
  /** Run every pending timeout of `ms` milliseconds. */
  const fire = (ms) => { for (const [id, t] of [...timeouts]) if (t.ms === ms) { timeouts.delete(id); t.fn(); } };
  return { net, clock, timeouts, fire };
}

const player = (id, name = `P${id}`) => ({ id, name, car: 'kaido86', look: LOOK, score: 0 });
const welcome = (id = 1, others = []) => ({ t: 'welcome', id, code: 'ABCDE', track: TRACK, host: 1, players: [player(id, 'Me'), ...others] });

/** A valid packed frame at x with velocity vx along x. */
function frame(x, vx = 0, extra = {}) {
  const f = new Array(FRAME_SIZE).fill(0);
  f[0] = x; f[6] = 1; f[7] = vx;
  f[28] = 1; // gear
  for (let i = 29; i < FRAME_SIZE; i++) f[i] = 8; // grounded on asphalt
  for (const k in extra) f[k] = extra[k];
  return f;
}

async function inRoom(others = [player(2)]) {
  const r = rig();
  const p = r.net.connect();
  FakeWS.last.open();
  await p;
  const ws = FakeWS.last;
  const c = r.net.create({ name: 'Me', car: 'kaido86', look: LOOK, track: TRACK });
  await new Promise((res) => setTimeout(res, 0));
  ws.recv(welcome(1, others));
  await c;
  return { ...r, ws };
}

test('create sends the room request and resolves with the welcome', async () => {
  const { net } = rig();
  const created = net.create({ name: 'Me', car: 'kaido86', look: LOOK, track: TRACK });
  const ws = FakeWS.last;
  assert.equal(ws.url, 'ws://test/net');
  ws.open();
  await new Promise((r) => setTimeout(r, 0));
  const req = ws.of('create')[0];
  assert.deepEqual({ ...req, look: undefined }, { t: 'create', name: 'Me', car: 'kaido86', look: undefined, track: TRACK, traffic: 1 });
  assert.ok(ws.of('ping').length >= 1, 'a clock ping goes out when the socket opens');
  ws.recv(welcome(1, [player(2, 'Friend')]));
  const w = await created;
  assert.equal(w.code, 'ABCDE');
  assert.equal(net.id, 1);
  assert.equal(net.code, 'ABCDE');
  assert.equal(net.host, 1);
  assert.equal(net.track, TRACK);
  assert.equal(net.connected, true);
  assert.equal(net.players.size, 2);
  assert.equal(net.players.get(2).name, 'Friend');
  assert.equal(net.players.get(2).lastGrade, null);
});

test('join uppercases the code; a server error rejects with its code', async () => {
  const { net } = rig();
  const joined = net.join({ code: ' abcde ', name: 'Me', car: 'kaido86', look: LOOK });
  const ws = FakeWS.last;
  ws.open();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(ws.of('join')[0].code, 'ABCDE');
  const errors = [];
  net.on('error', (e) => errors.push(e.code));
  ws.recv({ t: 'error', code: 'no-room' });
  await assert.rejects(joined, (e) => e.code === 'no-room');
  assert.deepEqual(errors, ['no-room']);
});

test('connect rejects when the socket closes before it opens', async () => {
  const { net } = rig();
  const p = net.connect();
  FakeWS.last.drop();
  await assert.rejects(p);
  assert.equal(net.connected, false);
});

test('sendState leaves at most STATE_HZ times a second, rounded to 3 decimals', async () => {
  const { net, clock, ws } = await inRoom();
  const f = frame(1.234567, 0.0004);
  let sent = 0;
  for (let k = 0; k < 120; k++) { // 2 s at 60 fps
    if (net.sendState(f, true, 12.34567)) sent++;
    clock.t += 1000 / 60;
  }
  assert.ok(sent >= STATE_HZ * 2 - 1 && sent <= STATE_HZ * 2 + 1, `sent ${sent}`);
  const m = ws.of('state').at(-1);
  assert.equal(m.f.length, FRAME_SIZE);
  assert.equal(m.f[0], 1.235);
  assert.equal(m.f[7], 0);
  assert.equal(m.d, 1);
  assert.equal(m.s, 12.346);
  assert.equal(net.players.get(1).score, 12.346, 'own score kept for the scoreboard');
  // A burst inside one interval sends once.
  clock.t += 1000;
  assert.equal(net.sendState(f, false, 0), true);
  assert.equal(net.sendState(f, false, 0), false);
});

test('clock offset from ping/pong, smoothed', async () => {
  const { net, clock, ws } = await inRoom();
  // First pong: sent at 10000 (the connect ping), back at 10040, server stamped 50020 → offset 40000.
  clock.t = 10040;
  ws.recv({ t: 'pong', c: 10000, ts: 50020 });
  assert.equal(net.offset, 40000);
  assert.equal(net.serverNow(), 50040);
  // A clean later sample moves it part of the way.
  clock.t = 12020;
  ws.recv({ t: 'pong', c: 12000, ts: 52050 }); // sample 40040
  assert.ok(net.offset > 40000 && net.offset < 40040, `offset ${net.offset}`);
  // A pong with a slow round trip barely counts.
  const before = net.offset;
  clock.t = 15000;
  ws.recv({ t: 'pong', c: 14000, ts: 55500 + 500 }); // sample 41500, rtt 1000
  assert.ok(net.offset - before < 0.06 * (41500 - before), `slow sample moved ${net.offset - before}`);
});

test('frameAt interpolates INTERP_DELAY behind between the bracketing snapshots', async () => {
  const { net, clock, ws } = await inRoom();
  const out = new Array(FRAME_SIZE).fill(0);
  assert.equal(net.frameAt(2, out), false, 'no data yet');
  for (let k = 0; k <= 4; k++) ws.recv({ t: 'state', id: 2, f: frame(k * 5, 100), d: k >= 2 ? 1 : 0, s: k, ts: 1000 + k * 50 });
  assert.equal(net.players.get(2).score, 4);
  clock.t = 1025 + INTERP_DELAY; // offset 0: render time 1025
  assert.equal(net.frameAt(2, out), true);
  assert.ok(Math.abs(out[0] - 2.5) < 1e-9, `x ${out[0]}`);
  assert.equal(net.drifting(2), false);
  clock.t = 1100 + INTERP_DELAY; // exactly on a snapshot
  net.frameAt(2, out);
  assert.ok(Math.abs(out[0] - 10) < 1e-9);
  assert.equal(net.drifting(2), true);
  clock.t = 900 + INTERP_DELAY; // before the oldest: hold it
  net.frameAt(2, out);
  assert.equal(out[0], 0);
  assert.equal(net.frameAt(3, out), false, 'unknown player');
});

test('frameAt extrapolates by velocity up to EXTRAPOLATE_MAX, then holds; stale data hides', async () => {
  const { net, clock, ws } = await inRoom();
  const out = new Array(FRAME_SIZE).fill(0);
  ws.recv({ t: 'state', id: 2, f: frame(0, 100), d: 1, s: 0, ts: 1000 });
  ws.recv({ t: 'state', id: 2, f: frame(5, 100), d: 1, s: 0, ts: 1050 });
  clock.t = 1100 + INTERP_DELAY; // 50 ms past the newest
  net.frameAt(2, out);
  assert.ok(Math.abs(out[0] - 10) < 1e-9, `x ${out[0]}`);
  clock.t = 1050 + 400 + INTERP_DELAY; // 400 ms late: capped
  net.frameAt(2, out);
  assert.ok(Math.abs(out[0] - (5 + 100 * EXTRAPOLATE_MAX / 1000)) < 1e-9, `x ${out[0]}`);
  const l = Math.hypot(out[3], out[4], out[5], out[6]);
  assert.ok(Math.abs(l - 1) < 1e-9, 'quaternion stays normalized');
  clock.t = 1050 + STALE_AFTER + 1 + INTERP_DELAY;
  assert.equal(net.frameAt(2, out), false);
});

test('a respawn jump is not blended; the ring never grows past RING_SIZE', async () => {
  const { net, clock, ws } = await inRoom();
  const out = new Array(FRAME_SIZE).fill(0);
  ws.recv({ t: 'state', id: 2, f: frame(0), d: 0, s: 0, ts: 1000 });
  ws.recv({ t: 'state', id: 2, f: frame(500), d: 0, s: 0, ts: 1050 });
  clock.t = 1010 + INTERP_DELAY;
  net.frameAt(2, out);
  assert.equal(out[0], 500);
  // Many snapshots later the newest ones are still right.
  for (let k = 0; k < RING_SIZE * 3; k++) ws.recv({ t: 'state', id: 2, f: frame(600 + k), d: 0, s: 0, ts: 2000 + k * 50 });
  const last = 2000 + (RING_SIZE * 3 - 1) * 50;
  clock.t = last - 25 + INTERP_DELAY;
  net.frameAt(2, out);
  assert.ok(Math.abs(out[0] - (600 + RING_SIZE * 3 - 1.5)) < 1e-9, `x ${out[0]}`);
  // Out-of-order snapshots are dropped.
  ws.recv({ t: 'state', id: 2, f: frame(-1000), d: 0, s: 0, ts: 1500 });
  net.frameAt(2, out);
  assert.ok(out[0] > 0);
});

test('joined, left, host, zone and car events keep the roster', async () => {
  const { net, ws } = await inRoom([]);
  const seen = [];
  for (const t of ['joined', 'left', 'host', 'zone', 'car']) net.on(t, (d) => seen.push([t, d]));
  ws.recv({ t: 'joined', player: player(3, 'Third') });
  assert.equal(net.players.get(3).name, 'Third');
  ws.recv({ t: 'zone', id: 3, zone: 'Hairpin', grade: 'A', points: 812.5 });
  assert.equal(net.players.get(3).lastGrade, 'A');
  assert.equal(net.players.get(3).lastZone, 'Hairpin');
  const look = { ...LOOK, paint: 5 };
  ws.recv({ t: 'car', id: 3, car: 'brawlerV8', look });
  assert.equal(net.players.get(3).car, 'brawlerV8');
  assert.equal(net.players.get(3).look.paint, 5);
  ws.recv({ t: 'host', id: 3 });
  assert.equal(net.host, 3);
  ws.recv({ t: 'left', id: 3 });
  assert.equal(net.players.has(3), false);
  const out = new Array(FRAME_SIZE);
  assert.equal(net.frameAt(3, out), false);
  assert.deepEqual(seen.map(([t]) => t), ['joined', 'zone', 'car', 'host', 'left']);
  assert.equal(seen[4][1].name, 'Third', "'left' hands over the player that left");
  // off() unsubscribes.
  const off = net.on('host', () => assert.fail('unsubscribed'));
  off();
  ws.recv({ t: 'host', id: 1 });
});

test('sendZone and sendCar go out and update the own entry', async () => {
  const { net, ws } = await inRoom();
  net.sendZone({ zone: 'Hairpin', grade: 'S', points: 1500.12345 });
  assert.deepEqual(ws.of('zone')[0], { t: 'zone', zone: 'Hairpin', grade: 'S', points: 1500.123 });
  assert.equal(net.players.get(1).lastGrade, 'S');
  assert.equal(net.sendZone({ zone: 'Hairpin', grade: null, points: 0 }), false, 'no grade, nothing sent');
  net.sendCar('brawlerV8', LOOK);
  assert.equal(ws.of('car')[0].car, 'brawlerV8');
  assert.equal(net.players.get(1).car, 'brawlerV8');
});

test('the own run is told and answered; a setup of the host changes the room', async () => {
  const { net, ws } = await inRoom();
  const seen = [];
  for (const t of ['drive', 'setup']) net.on(t, (e) => seen.push([t, e.id ?? e.track]));
  net.sendDrive(false);
  assert.equal(net.players.get(1).drives, true);
  ws.recv({ t: 'drive', id: 1 });
  ws.recv({ t: 'drive', id: 2 }); ws.recv({ t: 'drive', id: 2 });
  assert.equal(net.players.get(2).drives, true);
  net.sendSetup({ track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 'none' });
  assert.deepEqual(ws.of('setup')[0], { t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 0 });
  assert.equal(net.track, 'hagane-harbor', 'shown at once');
  ws.recv({ t: 'setup', track: 'kurogane-pass', time: 'dusk', weather: 'clear', seed: 9, born: 5, traffic: 1 });
  assert.deepEqual([net.track, net.time, net.weather, net.seed, net.born, net.traffic], ['kurogane-pass', 'dusk', 'clear', 9, 5, 'medium'], 'the server has the last word');
  assert.deepEqual(seen, [['drive', 1], ['drive', 2], ['setup', 'kurogane-pass']]);
  assert.equal(net.draft, false);
  net.time = 'night';
  assert.equal(net.draft, true, 'the host chose something the server does not know');
});

test('after a change the old road is forgotten; who goes back to the room is out of sight and out of the race', async () => {
  const { net, ws } = await inRoom(), out = new Array(FRAME_SIZE), f = new Array(FRAME_SIZE).fill(0);
  f[6] = 1;
  const at = net.serverNow(), state = (ts) => ws.recv({ t: 'state', id: 2, f, d: 0, s: 1, p: 0, ts });
  ws.recv({ t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', seed: 9, born: 5, traffic: 1, turn: 1, at });
  assert.equal(net.turn, 1);
  state(at - 20);
  assert.equal(net.frameAt(2, out), true);
  net.settle();
  assert.equal(net.frameAt(2, out), false);
  state(at - 10);
  assert.equal(net.frameAt(2, out), false, 'sent before the change');
  state(at + 1);
  assert.equal(net.frameAt(2, out), true);
  ws.recv({ t: 'grid', go: at, slots: [1, 2] });
  ws.recv({ t: 'drive', id: 2, on: 0 });
  assert.deepEqual([net.frameAt(2, out), net.players.get(2).drives, net.race.slots], [false, false, [1]]);
});

test('malformed server messages are ignored', async () => {
  const { net, ws } = await inRoom();
  const before = net.players.size;
  for (const bad of [
    'not json', '{}', '[]', 'null', '{"t":"nope"}', { t: 'state', id: 2, f: [1, 2, 3], d: 0, s: 0, ts: 1 },
    { t: 'state', id: 2, f: frame(Infinity), d: 0, s: 0, ts: 1 }, { t: 'joined', player: { id: 'x' } },
    { t: 'left', id: -1 }, { t: 'host' }, { t: 'zone', id: 2, zone: 'x', grade: 'Z', points: 1 }, { t: 'pong', c: 'x', ts: 1 },
    'x'.repeat(20000),
  ]) ws.recv(bad);
  ws.onmessage({ data: new ArrayBuffer(8) });
  assert.equal(net.players.size, before);
  assert.equal(net.frameAt(2, new Array(FRAME_SIZE)), false);
  assert.equal(net.host, 1);
  assert.equal(net.offset, 0);
});

test('a lost socket emits close and rejects a running request; leave closes cleanly', async () => {
  const { net, ws } = await inRoom();
  const closes = [];
  net.on('close', (e) => closes.push(e));
  ws.drop(1006);
  assert.deepEqual(closes, [{ left: false, code: 1006 }]);
  assert.equal(net.connected, false);
  assert.equal(net.players.size, 0);
  assert.equal(net.id, null);
  assert.equal(net.sendState(frame(0), false, 0), false);

  const r = rig();
  const p = r.net.join({ code: 'ABCDE', name: 'Me', car: 'kaido86', look: LOOK });
  FakeWS.last.open();
  await new Promise((res) => setTimeout(res, 0));
  FakeWS.last.drop();
  await assert.rejects(p, (e) => e.code === 'closed');

  const { net: n2, ws: w2 } = await inRoom();
  const c2 = [];
  n2.on('close', (e) => c2.push(e));
  n2.leave();
  assert.equal(w2.closed, true);
  assert.deepEqual(c2, [{ left: true, code: 1000 }]);
  w2.drop(1000); // the late close event of the old socket changes nothing
  assert.equal(c2.length, 1);
});

test('leave() during connect rejects the connect and the waiting create', async () => {
  const { net } = rig();
  const created = net.create({ name: 'Me', car: 'kaido86', look: LOOK, track: TRACK });
  const ws = FakeWS.last;
  const connecting = net.connect(); // the same running connect
  net.leave();
  await assert.rejects(created, (e) => e.code === 'closed');
  await assert.rejects(connecting, (e) => e.code === 'closed');
  assert.equal(ws.closed, true);
  ws.open(); // a late open of the old socket changes nothing
  assert.equal(net.connected, false);
});

test('leave() while create waits for the welcome rejects it with code closed', async () => {
  const { net } = rig();
  const joined = net.join({ code: 'ABCDE', name: 'Me', car: 'kaido86', look: LOOK });
  FakeWS.last.open();
  await new Promise((r) => setTimeout(r, 0));
  net.leave();
  await assert.rejects(joined, (e) => e.code === 'closed');
});

test('create and join give up after REQUEST_TIMEOUT and close the socket', async () => {
  const { net, fire } = rig();
  const closes = [];
  net.on('close', (e) => closes.push(e));
  const created = net.create({ name: 'Me', car: 'kaido86', look: LOOK, track: TRACK });
  const ws = FakeWS.last;
  ws.open();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(ws.of('create').length, 1);
  fire(REQUEST_TIMEOUT); // no welcome came
  await assert.rejects(created, (e) => e.code === 'closed');
  assert.equal(ws.closed, true);
  assert.equal(net.connected, false);
  assert.deepEqual(closes, [{ left: true, code: 1000 }]);
  ws.recv(welcome(1)); // a late welcome of the old socket changes nothing
  assert.equal(net.id, null);

  // A socket that never opens times out the same way.
  const r2 = rig();
  const joined = r2.net.join({ code: 'ABCDE', name: 'Me', car: 'kaido86', look: LOOK });
  r2.fire(REQUEST_TIMEOUT);
  await assert.rejects(joined, (e) => e.code === 'closed');
  assert.equal(FakeWS.last.closed, true);

  // An answered request clears its timer.
  const r3 = rig();
  const c3 = r3.net.create({ name: 'Me', car: 'kaido86', look: LOOK, track: TRACK });
  FakeWS.last.open();
  await new Promise((res) => setTimeout(res, 0));
  FakeWS.last.recv(welcome(1));
  await c3;
  assert.equal([...r3.timeouts.values()].some((t) => t.ms === REQUEST_TIMEOUT), false);
  assert.equal(r3.net.connected, true);
});

test('a room on an archived track (old server) is never entered: the join ends with closed', async () => {
  for (const { id: track } of ARCHIVED_TRACKS) {
    const { net, fire } = rig();
    const seen = [];
    for (const type of ['welcome', 'joined', 'grid', 'result', 'over', 'zone', 'car']) net.on(type, () => seen.push(type));
    const joined = net.join({ code: 'ABCDE', name: 'Me', car: 'kaido86', look: LOOK });
    const ws = FakeWS.last;
    ws.open();
    await new Promise((r) => setTimeout(r, 0));
    ws.recv({ ...welcome(1, [player(2)]), track });
    // The server took the player in, so it sends the room's messages too.
    ws.recv({ t: 'joined', player: player(3) });
    ws.recv({ t: 'state', id: 2, f: frame(1), d: 0, s: 0, p: 0, ts: 1000 });
    ws.recv({ t: 'grid', go: 5000, slots: [1, 2] });
    ws.recv({ t: 'result', id: 2, time: 60, score: 5 });
    ws.recv({ t: 'over', results: [] });
    ws.recv({ t: 'zone', id: 2, zone: 'Hairpin', grade: 'A', points: 5 });
    assert.deepEqual(seen, []);
    assert.equal(net.id, null);
    assert.equal(net.track, null);
    fire(REQUEST_TIMEOUT);
    await assert.rejects(joined, (e) => e.code === 'closed');
    assert.equal(ws.closed, true);
  }
});

test('a remote car with no snapshot for more than DRIFT_STALE ms is not drifting', async () => {
  const { net, clock, ws } = await inRoom();
  for (let k = 0; k <= 4; k++) ws.recv({ t: 'state', id: 2, f: frame(k * 5, 100), d: 1, s: 0, ts: 1000 + k * 50 });
  clock.t = 1200 + DRIFT_STALE - 1; // offset 0: newest snapshot DRIFT_STALE - 1 ms old
  assert.equal(net.drifting(2), true);
  clock.t = 1200 + DRIFT_STALE + 1;
  assert.equal(net.drifting(2), false, 'a frozen partner does not count');
  assert.equal(net.frameAt(2, new Array(FRAME_SIZE).fill(0)), true, 'it is still drawn (held)');
  ws.recv({ t: 'state', id: 2, f: frame(30, 100), d: 1, s: 0, ts: clock.t });
  assert.equal(net.drifting(2), true, 'fresh data counts again');
});
