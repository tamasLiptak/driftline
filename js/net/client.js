// DRIFTLINE online rooms: the browser side of the room protocol (js/net/protocol.js).
// One WebSocket, ping/pong clock offset, a snapshot ring per remote player and frameAt(), which renders every
// remote car INTERP_DELAY ms behind the server clock (lerpFrame between the bracketing snapshots, short
// extrapolation by velocity when the next snapshot is late, then hold).
// No automatic reconnect: a lost socket emits 'close' and the game shows a message.
// Spec: docs/superpowers/specs/2026-12-18-online-rooms-design.md.
import { parseServer, packTraffic, readTraffic, NET_PATH, STATE_HZ } from './protocol.js';
import { FRAME_SIZE, lerpFrame } from '../physics/frame.js';
import { GRID_FRONT, GRID_PITCH } from '../game/grid.js';

/** ms behind the server clock at which remote cars are drawn. */
export const INTERP_DELAY = 100;
/** ms a remote car may be extrapolated past its newest snapshot; later it holds there. */
export const EXTRAPOLATE_MAX = 150;
/** The same limit for predictAt(), which draws the present and so runs ahead of the newest snapshot all the time. */
export const PREDICT_MAX = 250;
/** Largest acceleration (m/s²) predictAt() carries on; a hit shows up as far more and must not. */
export const PREDICT_ACCEL = 14;
/** Most ms the own position is sent ahead: the server stamps it on arrival, so it is sent as it will be then. */
export const SEND_AHEAD_MAX = 100;
/** Snapshots kept per remote player (at STATE_HZ = 20 this is 1.6 s). */
export const RING_SIZE = 32;
/** ms between clock pings once the first few have settled the offset. */
export const PING_EVERY = 2000;
/** A remote car with no snapshot for this long (ms of server time) is hidden: frameAt returns false. */
export const STALE_AFTER = 3000;
/** A jump this large between two snapshots (m) is a respawn: no blending across it. */
export const TELEPORT = 25;
/** ms create/join may take, connect included; then they reject with code 'closed' and the socket closes. */
export const REQUEST_TIMEOUT = 10000;
/** A remote car whose newest snapshot is older than this (ms of server time) does not count as drifting. */
export const DRIFT_STALE = 500;

const WS_OPEN = 1;
const SETUP = ['track', 'time', 'weather', 'traffic'];
const FAST_PINGS = 3;          // pings right after the socket opens, FAST_PING_GAP apart, to settle the clock
const FAST_PING_GAP = 250;
const round3 = (v) => Math.round(v * 1000) / 1000 + 0;

function defaultUrl() {
  const loc = globalThis.location;
  if (!loc) throw new Error('net: no url and no location');
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${NET_PATH}`;
}

/** Snapshot ring of one remote player. Allocated once per player. */
function createRing() {
  const frames = [];
  for (let i = 0; i < RING_SIZE; i++) frames.push(new Array(FRAME_SIZE).fill(0));
  return { frames, ts: new Float64Array(RING_SIZE), d: new Uint8Array(RING_SIZE), head: -1, count: 0 };
}

/** Ring slot of the k-th oldest snapshot (k = 0 the oldest). */
const slot = (r, k) => (r.head - r.count + 1 + k + RING_SIZE * 2) % RING_SIZE;

/**
 * @param {{ url?: string, WebSocketImpl?: typeof WebSocket, now?: () => number,
 *   setInterval?: typeof setInterval, clearInterval?: typeof clearInterval,
 *   setTimeout?: typeof setTimeout, clearTimeout?: typeof clearTimeout }} [opts] timers are injectable for tests
 */
export function createNetClient({
  url, WebSocketImpl = globalThis.WebSocket, now = () => performance.now(),
  setInterval: setIv = globalThis.setInterval, clearInterval: clearIv = globalThis.clearInterval,
  setTimeout: setTo = globalThis.setTimeout, clearTimeout: clearTo = globalThis.clearTimeout,
} = {}) {
  /** @type {WebSocket|null} */
  let ws = null;
  let connecting = null;           // Promise of connect() while it runs
  let connectReject = null;        // its reject, so leave() can settle it
  let pingTimer = null;
  const fastTimers = [];
  const listeners = new Map();     // type → Set of handlers
  const players = new Map();       // id → { id, name, car, look, score, lastGrade, lastZone, zoneAt }
  const rings = new Map();         // id → snapshot ring (remote players only)
  let pending = null;              // { resolve, reject } of create/join until welcome or error

  // Clock: offset = server time − local time, smoothed. bestRtt picks out the clean samples.
  let offset = 0, haveOffset = false, bestRtt = Infinity;

  // State throttle and its reused message.
  const interval = 1000 / STATE_HZ;
  let nextStateAt = -Infinity;
  let floor = -Infinity; // what was driven before this server time belongs to the setup before (settle())
  const stateMsg = { t: 'state', f: new Array(FRAME_SIZE).fill(0), d: 0, s: 0, p: 0, l: undefined };

  const client = {
    id: null, code: null, track: null, host: null,
    /** Time and weather of the room (welcome). */
    time: null, weather: null,
    /** What its world is drawn from, and the server time it was made (welcome); null: a server from before them. */
    seed: null, born: null,
    /** Which setup of the room this is, and the server time from which on everyone drives it. */
    turn: 0, at: 0,
    /** What the server knows of track, time, weather and traffic; the host's own choice may be ahead of it. */
    settled: null,
    /** Has the host chosen something the server does not know yet? */
    get draft() { const s = client.settled; return !!s && SETUP.some((k) => s[k] !== client[k]); },
    /** ms until everyone changes to the newest setup; 0 or less: it is driven already. */
    get toChange() { return client.at - client.serverNow(); },
    /** How much traffic the room has (TRAFFICS of js/world/conditions.js). */
    traffic: 'none',
    /** The running race: { go: server time of GO, slots: [id] in grid order, done: Map(id -> { time, score }) }, or null. */
    race: null,
    players,
    get connected() { return !!ws && ws.readyState === WS_OPEN; },

    /** Open the socket. Resolves when it is open; rejects when it fails or closes first. */
    connect() {
      if (client.connected) return Promise.resolve();
      if (connecting) return connecting;
      connecting = new Promise((resolve, reject) => {
        let sock;
        try { sock = new WebSocketImpl(url ?? defaultUrl()); } catch (e) { connecting = null; reject(e); return; }
        ws = sock;
        connectReject = reject;
        let opened = false;
        sock.onopen = () => {
          if (ws !== sock) return;
          opened = true;
          connecting = null;
          connectReject = null;
          startClock();
          resolve();
        };
        sock.onmessage = (e) => { if (ws === sock) receive(e.data); };
        sock.onerror = () => {}; // a close follows every error
        sock.onclose = (e) => {
          if (ws !== sock) return;
          if (!opened) { connecting = null; connectReject = null; ws = null; reject(new Error('net: could not connect')); return; }
          lost(e?.code ?? 0);
        };
      });
      return connecting;
    },

    /**
     * Make a room. Resolves with the welcome message; rejects with an Error whose `code` is the server's, or
     * 'closed' when the socket fails, leave() runs meanwhile, or no answer comes within REQUEST_TIMEOUT.
     */
    create({ name, car, look, track, time, weather, traffic = 'medium' }) {
      return timed(async () => {
        await client.connect();
        return request({ t: 'create', name, car, look, track, time, weather, ...packTraffic(traffic) });
      });
    },

    /** Join a room by its code. Resolves with the welcome message; rejects like create. */
    join({ code, name, car, look }) {
      return timed(async () => {
        await client.connect();
        return request({ t: 'join', code: typeof code === 'string' ? code.trim().toUpperCase() : code, name, car, look });
      });
    },

    /**
     * Send the own car state. Call every frame: only STATE_HZ messages a second leave, the rest return false.
     * @param {ArrayLike<number>} frame packFrame() output
     * @param {boolean} drifting
     * @param {number} score session score
     * @param {number} [raced] metres raced, in a race
     * @param {((ahead: number) => number[][])|null} [vehicles] the traffic for this message (js/game/trafficShare.js pack); asked only when one leaves. ahead: s until the server has it
     * @param {(() => number[][])|null} [works] the road events for this message (js/game/eventShare.js pack)
     * @param {number} [lamps] turn signals and headlight flash, bits of js/car/signals.js
     */
    sendState(frame, drifting, score, raced = 0, vehicles = null, works = null, lamps = 0) {
      if (!client.connected || client.id === null) return false;
      const t = now();
      if (t < nextStateAt) return false;
      nextStateAt = t - nextStateAt < interval ? nextStateAt + interval : t + interval;
      const f = stateMsg.f;
      for (let i = 0; i < FRAME_SIZE; i++) f[i] = round3(frame[i]);
      const ahead = bestRtt < Infinity ? Math.min(bestRtt / 2, SEND_AHEAD_MAX) / 1000 : 0;
      for (let i = 0; i < 3; i++) f[i] = round3(frame[i] + frame[7 + i] * ahead);
      stateMsg.d = drifting ? 1 : 0;
      stateMsg.s = round3(score);
      stateMsg.p = Math.round(raced * 10) / 10;
      stateMsg.l = lamps || undefined; // left out of the text while all is off
      const self = players.get(client.id);
      if (self) self.score = stateMsg.s;
      if (!vehicles) return send(stateMsg);
      const msg = { ...stateMsg, v: vehicles(ahead) }, w = works?.(); if (w?.length) msg.w = w;
      return send(msg);
    },

    /** Host only (the server checks): start a race with everyone driving, or end the running one. */
    sendRace(on) { return send({ t: 'race', on: on ? 1 : 0 }); },

    /** The own race is done: time since GO in s, drift points of the race. */
    sendFinish(time, score) { return send({ t: 'finish', time: round3(time), score: Math.max(0, round3(score)) }); },

    /** A zone was left with a grade (null = no drift: not sent). */
    sendZone({ zone, grade, points }) {
      if (!grade) return false;
      const self = players.get(client.id);
      if (self) { self.lastGrade = grade; self.lastZone = zone; self.zoneAt = now(); }
      return send({ t: 'zone', zone, grade, points: Math.max(0, round3(points)) });
    },

    /** The own car or look changed. */
    sendCar(car, look) {
      const self = players.get(client.id);
      if (self) { self.car = car; self.look = look; }
      return send({ t: 'car', car, look });
    },

    /** The own run begins: its track is loading, or (ready) the car stands on it. */
    sendDrive(ready) { const self = players.get(client.id); if (self) self.drives = true; return send({ t: 'drive', on: ready ? 1 : 0 }); },

    /** Back from the run to the room page. */
    sendPark() { const self = players.get(client.id); if (self) self.drives = false; return send({ t: 'drive', on: 2 }); },

    /** The own run begins with the newest setup: what the others drove before it is forgotten. */
    settle() { floor = client.at; for (const r of rings.values()) { r.count = 0; r.head = -1; } },

    /** Host only, not in a race (the server checks and answers with 'setup'): what the room is for. */
    sendSetup({ track, time, weather, traffic }) {
      Object.assign(client, { track, time, weather, traffic });
      return send({ t: 'setup', track, time, weather, ...packTraffic(traffic) });
    },

    /**
     * Leave the room and close the socket. Emits 'close' with { left: true }. A connect() still running and a
     * create/join waiting for its answer reject with an Error whose code is 'closed'.
     */
    leave() {
      const sock = ws;
      if (!sock) return;
      ws = null;
      connecting = null;
      const cr = connectReject;
      connectReject = null;
      if (cr) cr(Object.assign(new Error('net: left'), { code: 'closed' }));
      stopClock();
      try { sock.close(1000, 'leave'); } catch { /* already closed */ }
      reset();
      fail(new Error('net: left'), 'closed');
      emit('close', { left: true, code: 1000 });
    },

    /** Subscribe to 'traffic' (vehicles of a player: { id, rows, late s }) | 'works' (road events, the same) | 'welcome' | 'joined' | 'left' | 'host' | 'zone' | 'car' | 'drive' (a player's run begins) | 'park' (one is back in the room) | 'setup' (the room is for something else now) | 'error' | 'close'. Returns off(). */
    on(type, fn) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      set.add(fn);
      return () => set.delete(fn);
    },

    /** Server time now (ms), from the local clock and the ping offset. */
    serverNow() { return now() + offset; },

    /** Age of the room, or of an older setup of it born then, in s by the server's clock, or null. */
    age(born = client.born) { return born === null || !haveOffset ? null : Math.max(0, (client.serverNow() - born) / 1000); },

    /** Smoothed clock offset, server − local (ms). */
    get offset() { return offset; },

    /**
     * Frame of remote player `id` at serverNow() − INTERP_DELAY, written into `out` (FRAME_SIZE numbers).
     * @returns {boolean} false when there is no (fresh) data for that player
     */
    frameAt(id, out) {
      const r = rings.get(id);
      if (!r || r.count === 0) return false;
      const t = client.serverNow() - INTERP_DELAY;
      const newest = r.head, tNew = r.ts[newest];
      if (t - tNew > STALE_AFTER) return false;
      const oldest = slot(r, 0);
      if (t <= r.ts[oldest]) { copy(r.frames[oldest], out); return true; }
      if (t >= tNew) { extrapolate(r, t - tNew, out); return true; }
      // Newest snapshot at or before t, walking back from the newest (t is usually near the front).
      for (let k = r.count - 2; k >= 0; k--) {
        const i = slot(r, k);
        if (r.ts[i] > t) continue;
        const j = (i + 1) % RING_SIZE, a = r.frames[i], b = r.frames[j];
        const span = r.ts[j] - r.ts[i];
        if (jump(a, b)) copy(b, out);
        else lerpFrame(a, b, span > 0 ? (t - r.ts[i]) / span : 1, out);
        return true;
      }
      copy(r.frames[oldest], out);
      return true;
    },

    /**
     * Where remote player `id` is now: the newest snapshot moved on to serverNow(), at most PREDICT_MAX.
     * @returns {number} age of that snapshot in ms, or -1 when there is no (fresh) data
     */
    predictAt(id, out) {
      const r = rings.get(id);
      if (!r || r.count === 0) return -1;
      const age = Math.max(0, client.serverNow() - r.ts[r.head]);
      if (age > STALE_AFTER) return -1;
      extrapolate(r, age, out, PREDICT_MAX, PREDICT_ACCEL);
      return age;
    },

    /** ms since the newest word of remote player `id`, Infinity without any. */
    lateOf(id) { const r = rings.get(id); return r && r.count ? Math.max(0, client.serverNow() - r.ts[r.head]) : Infinity; },

    /**
     * Drifting flag of remote player `id` at the same render time as frameAt. False when its newest snapshot is
     * older than DRIFT_STALE: a frozen car must not count for the tandem.
     */
    drifting(id) {
      const r = rings.get(id);
      if (!r || r.count === 0) return false;
      const now = client.serverNow();
      if (now - r.ts[r.head] > DRIFT_STALE) return false;
      const t = now - INTERP_DELAY;
      for (let k = r.count - 1; k >= 0; k--) {
        const i = slot(r, k);
        if (r.ts[i] <= t) return r.d[i] === 1;
      }
      return r.d[slot(r, 0)] === 1;
    },
  };

  // ---------------------------------------------------------------------------------------------------------------

  function emit(type, data) {
    const set = listeners.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(data); } catch (e) { console.error(e); }
    }
  }

  function send(o) {
    if (!client.connected) return false;
    try { ws.send(JSON.stringify(o)); } catch { return false; }
    return true;
  }

  /** run() under REQUEST_TIMEOUT: on time-out reject with code 'closed' and close the socket. */
  function timed(run) {
    return new Promise((resolve, reject) => {
      const timer = setTo(() => {
        reject(Object.assign(new Error('net: no answer'), { code: 'closed' }));
        client.leave(); // settles the running connect or request; their rejection lands in run()
      }, REQUEST_TIMEOUT);
      run().then((v) => { clearTo(timer); resolve(v); }, (e) => { clearTo(timer); reject(e); });
    });
  }

  function request(o) {
    if (pending) return Promise.reject(Object.assign(new Error('net: a request is already running'), { code: 'busy' }));
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      if (!send(o)) fail(new Error('net: not connected'), 'closed');
    });
  }

  function fail(err, code) {
    if (!pending) return;
    const p = pending;
    pending = null;
    err.code = code;
    p.reject(err);
  }

  function startClock() {
    stopClock();
    ping();
    for (let k = 1; k <= FAST_PINGS; k++) fastTimers.push(setTo(ping, k * FAST_PING_GAP));
    pingTimer = setIv(ping, PING_EVERY);
  }

  function stopClock() {
    if (pingTimer !== null) clearIv(pingTimer);
    pingTimer = null;
    for (const t of fastTimers) clearTo(t);
    fastTimers.length = 0;
  }

  function ping() { send({ t: 'ping', c: now() }); }

  function pong(m) {
    const recv = now(), rtt = recv - m.c;
    if (!(rtt >= 0) || rtt > 10000) return; // not one of ours, or a clock jump
    const sample = m.ts - (m.c + recv) / 2;
    bestRtt = Math.min(bestRtt * 1.02 + 0.5, rtt); // the best slowly forgets, so a changed route is learned again
    if (!haveOffset) { offset = sample; haveOffset = true; return; }
    // Samples with a short round trip are the trustworthy ones.
    const k = rtt <= bestRtt * 1.5 + 4 ? 0.25 : 0.04;
    offset += (sample - offset) * k;
  }

  function addPlayer(p) {
    const old = players.get(p.id);
    players.set(p.id, {
      id: p.id, name: p.name, car: p.car, look: p.look, score: p.score ?? 0, raced: old?.raced ?? 0, drives: !!p.drives,
      lastGrade: old?.lastGrade ?? null, lastZone: old?.lastZone ?? null, zoneAt: old?.zoneAt ?? 0,
    });
    if (p.id !== client.id && !rings.has(p.id)) rings.set(p.id, createRing());
  }

  function takeSetup(m) {
    client.track = m.track; client.time = m.time; client.weather = m.weather; client.traffic = readTraffic(m);
    client.seed = m.seed ?? null; client.born = m.born ?? null; client.turn = m.turn ?? 0; client.at = m.at ?? 0;
    client.settled = Object.fromEntries(SETUP.map((k) => [k, client[k]]));
  }

  function reset() {
    players.clear();
    rings.clear();
    client.id = client.code = client.track = client.host = client.race = client.time = client.weather = client.seed = client.born = client.settled = null; client.traffic = 'none'; client.turn = client.at = 0;
    floor = -Infinity;
    nextStateAt = -Infinity;
  }

  function lost(code) {
    ws = null;
    connecting = null;
    connectReject = null;
    stopClock();
    reset();
    fail(new Error('net: connection closed'), 'closed');
    emit('close', { left: false, code });
  }

  function receive(data) {
    const m = typeof data === 'string' ? parseServer(data) : null;
    if (!m) return;
    switch (m.t) {
      case 'welcome': {
        players.clear();
        rings.clear();
        client.race = null;
        client.id = m.id; client.code = m.code; client.host = m.host;
        takeSetup(m); floor = -Infinity;
        for (const p of m.players) addPlayer(p);
        if (!players.has(m.id)) players.set(m.id, { id: m.id, name: '', car: null, look: null, score: 0, drives: false, lastGrade: null, lastZone: null, zoneAt: 0 });
        emit('welcome', m);
        if (pending) { const p = pending; pending = null; p.resolve(m); }
        break;
      }
      case 'joined':
        if (client.id === null) return;
        addPlayer(m.player);
        emit('joined', players.get(m.player.id));
        break;
      case 'left': {
        const p = players.get(m.id);
        if (!p || m.id === client.id) return;
        players.delete(m.id);
        rings.delete(m.id);
        emit('left', p);
        break;
      }
      case 'host':
        if (client.id === null) return;
        client.host = m.id;
        emit('host', m.id);
        break;
      case 'state': {
        const r = rings.get(m.id);
        if (!r) return; // own echo or an unknown player
        if (m.ts < floor) return; // still on the road before the change
        if (r.count > 0 && m.ts < r.ts[r.head]) return; // out of order
        const i = r.count > 0 && m.ts === r.ts[r.head] ? r.head : (r.head + 1) % RING_SIZE;
        if (i !== r.head) { r.head = i; if (r.count < RING_SIZE) r.count++; }
        copy(m.f, r.frames[i]);
        r.ts[i] = m.ts;
        r.d[i] = m.d;
        const p = players.get(m.id);
        if (p) { p.score = m.s; p.raced = m.p; p.carries = !!m.v; p.lamps = m.l ?? 0; }
        if (p && !p.drives) { p.drives = true; emit('drive', p); } // from a server without that word
        if (m.v) emit('traffic', { id: m.id, rows: m.v, late: Math.max(0, client.serverNow() - m.ts) / 1000 });
        if (m.w?.length) emit('works', { id: m.id, rows: m.w, late: Math.max(0, client.serverNow() - m.ts) / 1000 });
        break;
      }
      case 'grid':
        if (client.id === null) return;
        for (const p of players.values()) p.raced = -GRID_FRONT - GRID_PITCH * m.slots.indexOf(p.id); // until its next state
        client.race = { go: m.go, slots: m.slots, done: new Map() };
        emit('grid', client.race);
        break;
      case 'result':
        if (!client.race) return;
        client.race.done.set(m.id, { time: m.time, score: m.score });
        emit('result', m);
        break;
      case 'over':
        if (client.id === null) return;
        client.race = null;
        emit('over', m.results);
        break;
      case 'zone': {
        const p = players.get(m.id);
        if (!p) return;
        p.lastGrade = m.grade; p.lastZone = m.zone; p.zoneAt = now();
        emit('zone', m);
        break;
      }
      case 'car': {
        const p = players.get(m.id);
        if (!p) return;
        p.car = m.car; p.look = m.look; // a new look object: remote.sync() sees the change by identity
        emit('car', m);
        break;
      }
      case 'drive': {
        const p = players.get(m.id);
        if (!p) return;
        if (!m.on) { // back in the room, and out of a race
          p.drives = false; p.raced = 0;
          const r = rings.get(m.id), race = client.race;
          if (r) { r.count = 0; r.head = -1; }
          if (race && !race.done.has(m.id)) race.slots = race.slots.filter((id) => id !== m.id);
          emit('park', p);
          return;
        }
        if (p.drives && m.id !== client.id) return; // the own one: the server has it, the run begins with the setup of now
        p.drives = true;
        emit('drive', p);
        break;
      }
      case 'setup':
        if (client.id === null) return;
        takeSetup(m);
        emit('setup', m);
        break;
      case 'pong': pong(m); break;
      case 'error':
        emit('error', m);
        fail(new Error(`net: ${m.code}`), m.code);
        break;
      default: break;
    }
  }

  return client;
}

function copy(src, dst) {
  for (let i = 0; i < FRAME_SIZE; i++) dst[i] = src[i];
}

function jump(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  return dx * dx + dy * dy + dz * dz > TELEPORT * TELEPORT;
}

/**
 * Newest snapshot moved on by `late` ms (capped at `most`): position by its velocity, rotation on by the turn
 * between the last two snapshots. With `accel` (m/s²) the change of velocity goes on too, up to that much.
 * Everything else holds.
 */
function extrapolate(r, late, out, most = EXTRAPOLATE_MAX, accel = 0) {
  const n = r.head, a = r.frames[n];
  copy(a, out);
  const dt = Math.min(late, most);
  if (dt <= 0) return;
  const s = dt / 1000;
  out[0] = a[0] + a[7] * s; out[1] = a[1] + a[8] * s; out[2] = a[2] + a[9] * s;
  if (r.count < 2) return;
  const p = (n - 1 + RING_SIZE) % RING_SIZE, b = r.frames[p], span = r.ts[n] - r.ts[p];
  if (!(span > 0) || jump(b, a)) return;
  if (accel > 0) {
    const ax = (a[7] - b[7]) / span * 1000, az = (a[9] - b[9]) / span * 1000, size = Math.hypot(ax, az);
    const f = size > accel ? accel / size : 1;
    out[0] += 0.5 * ax * f * s * s; out[2] += 0.5 * az * f * s * s;
    out[7] += ax * f * s; out[9] += az * f * s;
  }
  const k = dt / span, sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
  let l = 0;
  for (let i = 3; i <= 6; i++) { out[i] = a[i] + (a[i] - b[i] * sign) * k; l += out[i] * out[i]; }
  l = Math.sqrt(l) || 1;
  for (let i = 3; i <= 6; i++) out[i] /= l;
}
