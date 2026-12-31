// DRIFTLINE online rooms: the room relay logic. Pure, no sockets: a transport calls connect() per
// connection and feeds it text. Hosts are thin adapters: server/index.cjs (npm start), cloudflare/worker.mjs.
// Rules: docs/superpowers/specs/2026-12-18-online-rooms-design.md (Server rules), races: 2026-12-19-online-race-design.md.
import { RACE_COUNTDOWN, RACE_GRACE, RACE_MAX, MAX_PLAYERS, MAX_MSGS_PER_SEC, MAX_MESSAGE_BYTES, MAX_SEED, makeCode, cleanName, parseClient } from '../js/net/protocol.js';

const RATE_WINDOW_MS = 1000;
const CODE_TRIES = 1000;
/** s a finish time may be below the server's own clock (the message was under way, the clocks differ a little). */
const TIME_SLACK = 5;

/**
 * @param {{ now?: () => number, random?: () => number, code?: string|null }} [opts] code: host only this one
 *   room (a Cloudflare Durable Object is one room) instead of picking codes
 */
export function createRooms({ now = Date.now, random = Math.random, code: only = null } = {}) {
  /** @type {Map<string, { code: string, track: string, time: string, weather: string, seed: number, born: number, traffic: 0|1, host: number, players: Map<number, object> }>} */
  const rooms = new Map();
  let clients = 0;
  let nextId = 1;

  function newCode() {
    if (only) return rooms.has(only) ? null : only;
    for (let i = 0; i < CODE_TRIES; i++) {
      const c = makeCode(random);
      if (!rooms.has(c)) return c;
    }
    return null;
  }

  const publicPlayer = (p) => ({ id: p.id, name: p.name, car: p.car, look: p.look, score: p.score });

  /** Send to every player of the room except `exceptId`. */
  function broadcast(room, text, exceptId) {
    for (const p of room.players.values()) if (p.id !== exceptId) p.out(text);
  }

  // --- race: room.race = { go, slots: [id], done: Map(id -> { id, name, time, score }), first } or null ---------------

  /** Everyone who drives goes on the grid: new players in the order they came, after the last result reversed. */
  function startRace(room) {
    const driving = [...room.players.values()].filter((p) => p.driving);
    if (!driving.length) return;
    const last = room.order; // best first
    const rank = (p) => { const i = last.indexOf(p.id); return i < 0 ? 1 : -i; }; // last of the result first, new ones at the back
    driving.sort((a, b) => rank(a) - rank(b));
    for (const p of driving) p.raced = 0;
    room.race = { go: now() + RACE_COUNTDOWN, slots: driving.map((p) => p.id), done: new Map(), first: 0 };
    broadcast(room, gridText(room));
  }
  const gridText = (room) => JSON.stringify({ t: 'grid', go: room.race.go, slots: room.race.slots });

  function endRace(room) {
    const r = room.race;
    room.race = null;
    const results = [...r.done.values()].sort((a, b) => a.time - b.time);
    const open = r.slots.filter((id) => !r.done.has(id) && room.players.has(id)).map((id) => room.players.get(id));
    open.sort((a, b) => b.raced - a.raced);
    for (const p of open) results.push({ id: p.id, name: p.name, time: null, score: 0 });
    room.order = results.map((e) => e.id);
    broadcast(room, JSON.stringify({ t: 'over', results }));
  }

  /** The race ends when nobody is left racing or its time is up. Called with every message: there are no timers here. */
  function checkRace(room) {
    const r = room.race;
    if (!r) return;
    const t = now();
    if (!r.slots.some((id) => !r.done.has(id) && room.players.has(id)) || t > r.go + RACE_MAX || (r.first && t > r.first + RACE_GRACE)) endRace(room);
  }

  function finishRace(room, p, msg) {
    const r = room.race;
    if (!r || !r.slots.includes(p.id) || r.done.has(p.id) || now() < r.go) return;
    const clock = Math.round(now() - r.go) / 1000;
    const time = msg.time <= clock && msg.time >= clock - TIME_SLACK ? msg.time : clock;
    r.done.set(p.id, { id: p.id, name: p.name, time, score: msg.score });
    r.first ||= now();
    broadcast(room, JSON.stringify({ t: 'result', id: p.id, time, score: msg.score }));
  }

  /**
   * One connection.
   * @param {(text: string) => void} send
   * @param {() => void} [close] ends the connection (flooding). The transport still calls disconnect()
   *   when the socket closes; calling it twice is harmless.
   */
  function connect(send, close = () => {}) {
    clients++;
    const out = (text) => { try { send(text); } catch { /* transport is gone */ } };
    const reply = (obj) => out(JSON.stringify(obj));
    const times = [];
    let me = null;      // player record once in a room
    let room = null;
    let gone = false;

    function enter(r, msg) {
      me = { id: nextId++, name: msg.name, car: msg.car, look: msg.look, score: 0, raced: 0, driving: false, out };
      room = r;
      r.players.set(me.id, me);
    }

    function welcome() {
      reply({ t: 'welcome', id: me.id, code: room.code, track: room.track, time: room.time, weather: room.weather, seed: room.seed, born: room.born, traffic: room.traffic, host: room.host,
        players: [...room.players.values()].map(publicPlayer) });
      if (!room.race) return;
      out(gridText(room)); // a race is on: the new player sees it from outside
      for (const e of room.race.done.values()) reply({ t: 'result', id: e.id, time: e.time, score: e.score });
    }

    /** Create/join that did not parse: tell the client why, so its menu does not wait forever. */
    function badEntry(text) {
      let raw = null;
      try { raw = JSON.parse(text); } catch { /* not JSON */ }
      if (raw && (raw.t === 'create' || raw.t === 'join')) {
        reply({ t: 'error', code: cleanName(raw.name) === null ? 'bad-name' : 'bad-message' });
      }
    }

    function handle(msg, text) {
      if (!msg) {
        if (!room && typeof text === 'string' && text.length <= MAX_MESSAGE_BYTES) badEntry(text);
        return;
      }
      switch (msg.t) {
        case 'ping':
          reply({ t: 'pong', c: msg.c, ts: now() });
          return;
        case 'create': {
          if (room) { reply({ t: 'error', code: 'bad-message' }); return; }
          const code = newCode();
          if (!code) { reply({ t: 'error', code: 'full' }); return; }
          const r = { code, track: msg.track, time: msg.time, weather: msg.weather, seed: Math.floor(random() * MAX_SEED), born: now(), traffic: msg.traffic, host: 0, players: new Map(), race: null, order: [] };
          rooms.set(code, r);
          enter(r, msg);
          r.host = me.id;
          welcome();
          return;
        }
        case 'join': {
          if (room) { reply({ t: 'error', code: 'bad-message' }); return; }
          const r = rooms.get(msg.code);
          if (!r) { reply({ t: 'error', code: 'no-room' }); return; }
          if (r.players.size >= MAX_PLAYERS) { reply({ t: 'error', code: 'full' }); return; }
          enter(r, msg);
          welcome();
          broadcast(r, JSON.stringify({ t: 'joined', player: publicPlayer(me) }), me.id);
          return;
        }
        default:
          break;
      }
      if (!room) return; // state, zone and car only count inside a room
      switch (msg.t) {
        case 'state':
          me.score = msg.s; me.raced = msg.p; me.driving = true;
          broadcast(room, JSON.stringify({ t: 'state', id: me.id, f: msg.f, d: msg.d, s: msg.s, p: msg.p, ts: now(), ...(msg.l ? { l: msg.l } : null), ...(room.traffic && msg.v ? { v: msg.v } : null), ...(room.traffic && msg.w?.length ? { w: msg.w } : null) }), me.id);
          break;
        case 'race':
          if (room.host !== me.id) break;
          if (msg.on && !room.race) startRace(room);
          else if (!msg.on && room.race) endRace(room);
          break;
        case 'finish':
          finishRace(room, me, msg);
          break;
        case 'zone':
          broadcast(room, JSON.stringify({ t: 'zone', id: me.id, zone: msg.zone, grade: msg.grade, points: msg.points }), me.id);
          break;
        case 'car':
          me.car = msg.car; me.look = msg.look;
          me.driving = true; // the page sends its car when the driving starts, even if it is paused right then
          broadcast(room, JSON.stringify({ t: 'car', id: me.id, car: msg.car, look: msg.look }), me.id);
          break;
        default:
          break;
      }
    }

    function leave() {
      if (!room) return;
      const r = room, id = me.id;
      r.players.delete(id);
      room = null; me = null;
      if (r.players.size === 0) { rooms.delete(r.code); return; }
      broadcast(r, JSON.stringify({ t: 'left', id }));
      if (r.host === id) {
        r.host = r.players.keys().next().value; // longest in the room
        broadcast(r, JSON.stringify({ t: 'host', id: r.host }));
      }
      checkRace(r);
    }

    function disconnect() {
      if (gone) return;
      gone = true;
      clients--;
      leave();
    }

    function receive(text) {
      if (gone) return;
      const t = now();
      times.push(t);
      while (times.length && times[0] <= t - RATE_WINDOW_MS) times.shift();
      if (times.length > MAX_MSGS_PER_SEC) {
        disconnect();
        try { close(); } catch { /* already closed */ }
        return;
      }
      handle(parseClient(text), text);
      if (room) checkRace(room);
    }

    return { receive, disconnect };
  }

  function stats() {
    let players = 0;
    for (const r of rooms.values()) players += r.players.size;
    return { rooms: rooms.size, clients, players, codes: [...rooms.keys()] };
  }

  return { connect, stats };
}
