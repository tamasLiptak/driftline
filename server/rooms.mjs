// DRIFTLINE online rooms: the room relay logic. Pure, no sockets: a transport calls connect() per
// connection and feeds it text. Hosts are thin adapters: server/index.cjs (npm start), cloudflare/worker.mjs.
// Rules: docs/superpowers/specs/2026-12-18-online-rooms-design.md (Server rules).
import { MAX_PLAYERS, MAX_MSGS_PER_SEC, MAX_MESSAGE_BYTES, makeCode, cleanName, parseClient } from '../js/net/protocol.js';

const RATE_WINDOW_MS = 1000;
const CODE_TRIES = 1000;

/**
 * @param {{ now?: () => number, random?: () => number, code?: string|null }} [opts] code: host only this one
 *   room (a Cloudflare Durable Object is one room) instead of picking codes
 */
export function createRooms({ now = Date.now, random = Math.random, code: only = null } = {}) {
  /** @type {Map<string, { code: string, track: string, host: number, players: Map<number, object> }>} */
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
      me = { id: nextId++, name: msg.name, car: msg.car, look: msg.look, score: 0, out };
      room = r;
      r.players.set(me.id, me);
    }

    function welcome() {
      reply({ t: 'welcome', id: me.id, code: room.code, track: room.track, host: room.host,
        players: [...room.players.values()].map(publicPlayer) });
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
          const r = { code, track: msg.track, host: 0, players: new Map() };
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
          me.score = msg.s;
          broadcast(room, JSON.stringify({ t: 'state', id: me.id, f: msg.f, d: msg.d, s: msg.s, ts: now() }), me.id);
          break;
        case 'zone':
          broadcast(room, JSON.stringify({ t: 'zone', id: me.id, zone: msg.zone, grade: msg.grade, points: msg.points }), me.id);
          break;
        case 'car':
          me.car = msg.car; me.look = msg.look;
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
