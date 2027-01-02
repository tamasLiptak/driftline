// Online rooms: the pure room relay logic with fake connections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRooms } from '../server/rooms.mjs';
import { SETUP_COUNTDOWN, MAX_PLAYERS, MAX_MSGS_PER_SEC, isCode } from '../js/net/protocol.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';
import { ARCHIVED_TRACKS } from '../js/track/trackDefs.js';

const J = JSON.stringify;
const look = defaultBuild('kaido86');
const frame = () => { const f = new Array(FRAME_SIZE).fill(0); f[6] = 1; return f; };

function setup() {
  let t = 1000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const rooms = createRooms({ now: clock.now });
  const client = () => {
    const c = { inbox: [], closed: 0 };
    c.handle = rooms.connect((text) => c.inbox.push(JSON.parse(text)), () => { c.closed++; });
    c.send = (obj) => c.handle.receive(typeof obj === 'string' ? obj : J(obj));
    c.last = () => c.inbox.at(-1);
    c.take = () => c.inbox.splice(0);
    return c;
  };
  const create = (name = 'Host', track = 'kurogane-pass', extra = {}) => {
    const c = client();
    c.send({ t: 'create', name, car: 'kaido86', look, track, ...extra });
    return c;
  };
  const join = (code, name = 'Guest') => {
    const c = client();
    c.send({ t: 'join', code, name, car: 'kaido86', look });
    return c;
  };
  return { rooms, clock, client, create, join };
}

test('create: welcome with code, track, host = self, self in players', () => {
  const { rooms, create } = setup();
  const a = create('Kai', 'kurogane-pass');
  const w = a.last();
  assert.equal(w.t, 'welcome');
  assert.ok(isCode(w.code));
  assert.equal(w.track, 'kurogane-pass');
  assert.equal(w.host, w.id);
  assert.deepEqual(w.players, [{ id: w.id, name: 'Kai', car: 'kaido86', look, score: 0 }]);
  assert.equal(rooms.stats().rooms, 1);
});

test('codes are unique even when random repeats', () => {
  let n = 0;
  const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5];
  const rooms = createRooms({ random: () => seq[n++ % seq.length] });
  const codes = [];
  for (let i = 0; i < 2; i++) {
    let w;
    rooms.connect((t) => { w = JSON.parse(t); }).receive(J({ t: 'create', name: 'A', car: 'kaido86', look, track: 'kurogane-pass' }));
    codes.push(w.code);
  }
  assert.notEqual(codes[0], codes[1]);
});

test('join: welcome lists everyone, others get joined', () => {
  const { create, join } = setup();
  const a = create();
  const code = a.last().code;
  const b = join(code.toLowerCase(), 'Bo');
  const w = b.last();
  assert.equal(w.t, 'welcome');
  assert.equal(w.code, code);
  assert.equal(w.host, a.inbox[0].id);
  assert.deepEqual(w.players.map((p) => p.name), ['Host', 'Bo']);
  assert.deepEqual(a.last(), { t: 'joined', player: { id: w.id, name: 'Bo', car: 'kaido86', look, score: 0 } });
});

test('join errors: no-room, full, bad-name, bad-message', () => {
  const { create, join, client, rooms } = setup();
  assert.deepEqual(join('ZZZZZ').last(), { t: 'error', code: 'no-room' });
  const a = create();
  const code = a.last().code;
  for (let i = 1; i < MAX_PLAYERS; i++) assert.equal(join(code, `P${i}`).last().t, 'welcome');
  assert.deepEqual(join(code, 'Late').last(), { t: 'error', code: 'full' });
  assert.equal(rooms.stats().players, MAX_PLAYERS);
  assert.deepEqual(join(code, '   ').last(), { t: 'error', code: 'bad-name' });
  assert.deepEqual(join(code, 'x'.repeat(17)).last(), { t: 'error', code: 'bad-name' });
  const c = client();
  c.send({ t: 'create', name: 'Ok', car: 'tank', look, track: 'kurogane-pass' });
  assert.deepEqual(c.last(), { t: 'error', code: 'bad-message' });
  // a failed join can be retried on the same connection
  const r = join('ZZZZZ', 'Retry');
  r.send({ t: 'create', name: 'Retry', car: 'kaido86', look, track: 'kurogane-pass' });
  assert.equal(r.last().t, 'welcome');
});

test('create on an archived track gets the bad-message error and makes no room', () => {
  const { rooms, create } = setup();
  for (const { id } of ARCHIVED_TRACKS) assert.deepEqual(create('Old', id).last(), { t: 'error', code: 'bad-message' });
  assert.equal(rooms.stats().rooms, 0);
});

test('state: relayed only to others, with id and server ts, score kept for welcome', () => {
  const { create, join, client, clock } = setup();
  const a = create();
  const code = a.last().code, aId = a.last().id;
  const b = join(code);
  const c = join(code, 'Cy');
  a.take(); b.take(); c.take();
  clock.advance(500);
  const f = frame(); f[0] = 12.34567;
  a.send({ t: 'state', f, d: 1, s: 42, junk: 'x' });
  assert.deepEqual(a.inbox, [{ t: 'drive', id: aId, on: 1 }], 'the first state says that the run began, nothing else comes back');
  for (const x of [b, c]) {
    assert.deepEqual(x.inbox.map((m) => m.t), ['drive', 'state']);
    const m = x.last();
    assert.deepEqual(Object.keys(m).sort(), ['d', 'f', 'id', 'p', 's', 't', 'ts']);
    assert.equal(m.id, aId);
    assert.equal(m.ts, 1500);
    assert.equal(m.f[0], 12.346);
    assert.equal(m.d, 1);
    assert.equal(m.s, 42);
  }
  const d = join(code, 'Dee');
  assert.equal(d.last().players.find((p) => p.id === aId).score, 42);
  // not in a room: dropped silently
  const lone = client();
  lone.send({ t: 'state', f, d: 0, s: 1 });
  assert.equal(lone.inbox.length, 0);
});

test('zone and car relay to others; ping answered with pong', () => {
  const { create, join, clock } = setup();
  const a = create();
  const code = a.last().code, aId = a.last().id;
  const b = join(code);
  a.take(); b.take();
  a.send({ t: 'zone', zone: 'Hairpin', grade: 'A', points: 321 });
  assert.deepEqual(b.take(), [{ t: 'zone', id: aId, zone: 'Hairpin', grade: 'A', points: 321 }]);
  const look2 = { ...defaultBuild('brawlerV8'), wheel: 'dish' };
  a.send({ t: 'car', car: 'brawlerV8', look: look2 });
  assert.deepEqual(b.take(), [{ t: 'car', id: aId, car: 'brawlerV8', look: look2 }]);
  assert.equal(a.inbox.length, 0);
  assert.equal(join(code, 'Cy').last().players.find((p) => p.id === aId).car, 'brawlerV8');
  clock.advance(10);
  a.send({ t: 'ping', c: 77.5 });
  assert.deepEqual(a.last(), { t: 'pong', c: 77.5, ts: 1010 });
});

test('another car does not start the run; drive does, once for everyone, and new players hear of it', () => {
  const { create, join } = setup();
  const a = create(), code = a.last().code, aId = a.last().id, b = join(code);
  a.take(); b.take();
  a.send({ t: 'car', car: 'valkor', look: defaultBuild('valkor') });
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(b.take().map((m) => m.t), ['car'], 'nobody drives: no race');
  a.send({ t: 'drive', on: 0 });
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(b.take(), [{ t: 'drive', id: aId, on: 1 }], 'still loading: not on the grid');
  a.send({ t: 'drive', on: 1 });
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(b.take().map((m) => m.t), ['grid']);
  const c = join(code, 'Cy');
  assert.deepEqual(c.inbox[0].players.map((p) => p.drives), [1, undefined, undefined]);
});

test('setup: the host changes the room for everyone while nobody drives', () => {
  const { create, join, clock } = setup();
  const a = create(), { code, seed } = a.last(), b = join(code);
  a.take(); b.take();
  clock.advance(500);
  const next = { t: 'setup', track: 'akagane-expressway', time: 'night', weather: 'storm', traffic: 0 };
  b.send(next);
  assert.equal(a.inbox.length, 0, 'not the host');
  assert.deepEqual(b.take().map((m) => [m.t, m.track, m.born]), [['setup', 'kurogane-pass', 1000]], 'hears what still is');
  a.send(next);
  const m = a.take()[0];
  assert.deepEqual(b.take(), [m]);
  assert.deepEqual({ ...m, seed: 0 }, { ...next, seed: 0, born: 1500, turn: 1, at: 1500 }, 'a new world with a clock of its own');
  assert.ok(Number.isInteger(m.seed) && Number.isInteger(seed));
  const w = join(code, 'Cy').inbox[0];
  assert.deepEqual([w.track, w.time, w.weather, w.traffic, w.born], ['akagane-expressway', 'night', 'storm', 0, 1500]);
});

test('setup while others drive: a countdown, then each one is seen again when its new world is ready', () => {
  const { create, join, clock } = setup();
  const a = create(), { code, id: aId } = a.last(), b = join(code), bId = b.last().id, c = join(code, 'Cy'), cId = c.last().id;
  const state = (who, s) => who.send({ t: 'state', f: frame(), d: 0, s, p: 0 }), from = (who) => who.take().filter((m) => m.t === 'state').map((m) => [m.id, m.s]);
  const next = { t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 1 };
  for (const p of [b, c]) { p.send({ t: 'drive', on: 0 }); p.send({ t: 'drive', on: 1 }); state(p, 1); }
  for (const p of [a, b, c]) p.take();
  a.send(next);
  const t0 = clock.now(), said = b.take()[0];
  assert.deepEqual([said.t, said.track, said.turn, said.at], ['setup', 'hagane-harbor', 1, t0 + SETUP_COUNTDOWN]);
  a.take(); a.send({ ...next, time: 'night' });
  assert.deepEqual(a.take().map((m) => m.time), ['noon'], 'not twice at once');
  a.send({ t: 'race', on: 1 });
  assert.equal(a.inbox.length, 0, 'no race on the way');
  a.send({ t: 'drive', on: 0 }); a.send({ t: 'drive', on: 1 }); c.take(); b.take(); // the host goes ahead
  state(a, 2); state(b, 3);
  assert.deepEqual([from(c), from(b)], [[[bId, 3]], []], 'until the change the old road goes on, without the host');
  clock.advance(SETUP_COUNTDOWN); a.take();
  state(a, 4); state(b, 5);
  assert.deepEqual([from(c), from(a)], [[[aId, 4]], []], 'from then on only the new road');
  b.send({ t: 'drive', on: 0 });
  assert.deepEqual(b.take().filter((m) => m.t === 'drive'), [{ t: 'drive', id: bId, on: 1 }], 'who changes gets an answer');
  b.send({ t: 'drive', on: 1 }); state(b, 6);
  assert.deepEqual(from(a), [[bId, 6]]);
  a.send({ t: 'race', on: 1 });
  assert.deepEqual(a.take().find((m) => m.t === 'grid').slots, [aId, bId], 'Cy is still loading');
  a.send({ ...next, time: 'night' });
  assert.deepEqual(a.take().map((m) => m.time), ['noon'], 'not in a race');
  assert.ok(cId);
});

test('back in the room: the others hear it, a race goes on without, the setup changes at once when nobody drives', () => {
  const { create, join, clock } = setup();
  const a = create(), { code, id: aId } = a.last(), b = join(code), bId = b.last().id;
  for (const p of [a, b]) p.send({ t: 'drive', on: 1 });
  a.send({ t: 'race', on: 1 }); a.take(); b.take();
  b.send({ t: 'drive', on: 2 }); b.send({ t: 'drive', on: 2 });
  assert.deepEqual(a.take(), [{ t: 'drive', id: bId, on: 0 }]);
  const late = join(code, 'Cy');
  assert.deepEqual([late.inbox[0].players.map((p) => p.drives), late.inbox[1].slots], [[1, undefined, undefined], [aId]]);
  a.send({ t: 'drive', on: 2 });
  assert.equal(a.take().at(-1).t, 'over', 'nobody is left racing');
  a.send({ t: 'setup', track: 'hagane-harbor', time: 'noon', weather: 'rain', traffic: 1 });
  assert.equal(a.take()[0].at, clock.now());
});

test('leave: others get left, host handover, empty room deleted', () => {
  const { rooms, create, join } = setup();
  const a = create();
  const code = a.last().code, aId = a.last().id;
  const b = join(code);
  const bId = b.last().id;
  const c = join(code, 'Cy');
  const cId = c.last().id;
  b.take(); c.take();
  a.handle.disconnect();
  a.handle.disconnect(); // twice is harmless
  assert.deepEqual(b.take(), [{ t: 'left', id: aId }, { t: 'host', id: bId }]);
  assert.deepEqual(c.take(), [{ t: 'left', id: aId }, { t: 'host', id: bId }]);
  c.handle.disconnect();
  assert.deepEqual(b.take(), [{ t: 'left', id: cId }]); // b already is the host
  assert.equal(rooms.stats().rooms, 1);
  b.handle.disconnect();
  assert.equal(rooms.stats().rooms, 0);
  assert.equal(rooms.stats().clients, 0);
  assert.deepEqual(join(code).last(), { t: 'error', code: 'no-room' });
});

test('a non-host leaving sends no host message', () => {
  const { create, join } = setup();
  const a = create();
  const b = join(a.last().code);
  const bId = b.last().id;
  a.take();
  b.handle.disconnect();
  assert.deepEqual(a.take(), [{ t: 'left', id: bId }]);
});

test('second create or join in a room is refused', () => {
  const { rooms, create, join } = setup();
  const a = create();
  const code = a.last().code;
  a.send({ t: 'create', name: 'Again', car: 'kaido86', look, track: 'kurogane-pass' });
  assert.deepEqual(a.last(), { t: 'error', code: 'bad-message' });
  const other = create('Other');
  a.send({ t: 'join', code: other.inbox[0].code, name: 'Hop', car: 'kaido86', look });
  assert.deepEqual(a.last(), { t: 'error', code: 'bad-message' });
  assert.equal(rooms.stats().rooms, 2);
  assert.equal(join(code).last().players.length, 2);
});

test('rate limit: more than 60 messages in a rolling second disconnects', () => {
  const { rooms, create, join, clock } = setup();
  const a = create();
  const code = a.last().code;
  const b = join(code);
  const bId = b.last().id;
  b.take();
  // 59 more in the same second (create counted as 1) are fine
  for (let i = 0; i < MAX_MSGS_PER_SEC - 1; i++) a.send({ t: 'state', f: frame(), d: 0, s: i });
  assert.equal(a.closed, 0);
  assert.equal(b.inbox.filter((m) => m.t === 'state').length, MAX_MSGS_PER_SEC - 1);
  // a second later the window has moved on
  clock.advance(1000);
  for (let i = 0; i < MAX_MSGS_PER_SEC; i++) a.send({ t: 'ping', c: i });
  assert.equal(a.closed, 0);
  b.take();
  a.send('garbage'); // invalid messages count too
  assert.equal(a.closed, 1);
  assert.deepEqual(b.take(), [{ t: 'left', id: a.inbox[0].id }, { t: 'host', id: bId }]);
  assert.equal(rooms.stats().players, 1);
  a.send({ t: 'ping', c: 1 }); // ignored after disconnect
  assert.equal(a.closed, 1);
});

test('invalid and oversized messages are ignored inside a room', () => {
  const { create, join } = setup();
  const a = create();
  const b = join(a.last().code);
  a.take(); b.take();
  for (const text of ['x', '{}', J({ t: 'state', f: [1, 2], d: 0, s: 0 }), J({ t: 'zone', zone: 'Z', grade: 'F', points: 1 }),
    J({ t: 'ping', c: 1, pad: 'x'.repeat(3000) }), J({ t: 'welcome' })]) a.send(text);
  assert.equal(a.inbox.length, 0);
  assert.equal(b.inbox.length, 0);
});

test('a throwing send does not break the room', () => {
  const rooms = createRooms();
  const host = rooms.connect(() => { throw new Error('socket gone'); });
  host.receive(J({ t: 'create', name: 'A', car: 'kaido86', look, track: 'kurogane-pass' }));
  assert.equal(rooms.stats().rooms, 1);
  const code = rooms.stats().codes[0];
  let w;
  rooms.connect((t) => { w = JSON.parse(t); }).receive(J({ t: 'join', code, name: 'B', car: 'kaido86', look }));
  assert.equal(w.t, 'welcome');
});

test('a room keeps the time and weather it was created with and welcomes joiners with them', () => {
  const { create, join } = setup();
  const a = create('Kai', 'kurogane-pass', { time: 'night', weather: 'rain' });
  const w = a.last();
  assert.equal(w.time, 'night');
  assert.equal(w.weather, 'rain');
  const b = join(w.code, 'Bo');
  const wb = b.take().find((m) => m.t === 'welcome');
  assert.equal(wb.time, 'night');
  assert.equal(wb.weather, 'rain');
  assert.ok(Number.isInteger(w.seed) && w.born === 1000, 'and with what its world is drawn from');
  assert.deepEqual([wb.seed, wb.born], [w.seed, w.born]);
  const old = create('Old', 'kurogane-pass');
  assert.equal(old.last().time, 'dusk');
  assert.equal(old.last().weather, 'clear');
});

test('the room keeps how much traffic its host chose, for who is there and who comes', () => {
  const { create, join } = setup(), a = create(), { code } = a.last(), b = join(code), next = { t: 'setup', track: 'akagane-expressway', time: 'night', weather: 'clear', traffic: 1 };
  for (const [level, name] of [['high', 'Cy'], ['low', 'Di'], [undefined, 'Ed']]) {
    b.take(); a.send({ ...next, level });
    assert.equal(b.take()[0].level, level);
    const w = join(code, name).inbox[0]; assert.deepEqual([w.traffic, w.level], [1, level]);
  }
});
