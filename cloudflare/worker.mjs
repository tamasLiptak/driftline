// DRIFTLINE online rooms on Cloudflare: the same room logic as the dev server (server/rooms.mjs), with one
// Durable Object per room. Config: wrangler.jsonc. Spec: docs/superpowers/specs/2026-12-19-cloudflare-rooms-design.md.
//   wss://<worker>/net?create=1   a new room; the Worker picks a free code
//   wss://<worker>/net?room=CODE  the room with that code
// After that the messages are those of js/net/protocol.js.
import { DurableObject } from 'cloudflare:workers';
import { createRooms } from '../server/rooms.mjs';
import { NET_PATH, MAX_PLAYERS, isCode, makeCode } from '../js/net/protocol.js';

/** Sockets per room: the players plus a few that are just being told "Room is full". */
export const MAX_SOCKETS = MAX_PLAYERS + 4;
/** ms without any message before a socket is closed (clients ping every 2 s; hidden tabs about once a minute). */
export const IDLE_MS = 90_000;
/** ms with nothing but pings before a socket is closed: a forgotten tab must not use up the daily free quota. */
export const AWAY_MS = 15 * 60_000;
const SWEEP_MS = 15_000;
const CODE_TRIES = 5;

const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const text = (status, body) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return text(200, 'DRIFTLINE room server is running.');
    if (url.pathname !== NET_PATH) return text(404, 'Not found');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return text(426, 'WebSocket only');
    const allowed = String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
    const origin = request.headers.get('Origin');
    if (!origin || !allowed.includes(origin)) return text(403, 'Forbidden');
    const create = url.searchParams.get('create') === '1';
    const wanted = url.searchParams.get('room');
    if (!create && !isCode(wanted)) return text(400, 'Bad room code');
    if (env.CONNECTS) {
      const { success } = await env.CONNECTS.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
      if (!success) return text(429, 'Too many connections');
    }
    if (!create) return enter(request, env, wanted, false);
    for (let i = 0; i < CODE_TRIES; i++) {
      const res = await enter(request, env, makeCode(random), true);
      if (res.status !== 409) return res; // 409: a room with this code is open
    }
    return text(503, 'No free room code');
  },
};

function enter(request, env, code, create) {
  const url = new URL(request.url);
  url.search = `?room=${code}${create ? '&create=1' : ''}`;
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(url, request));
}

/** One room. Lives in memory only: when the last socket closes, the room is gone. */
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = null;
    /** socket -> { client, seen, active } */
    this.sockets = new Map();
    this.sweeper = null;
  }

  async fetch(request) {
    const params = new URL(request.url).searchParams;
    if (params.get('create') === '1' && this.sockets.size > 0) return text(409, 'Taken');
    if (this.sockets.size >= MAX_SOCKETS) return text(503, 'Room is busy');
    this.rooms ??= createRooms({ code: params.get('room') });
    const [theirs, socket] = Object.values(new WebSocketPair());
    socket.accept();
    const now = Date.now();
    const entry = { client: null, seen: now, active: now };
    entry.client = this.rooms.connect((msg) => socket.send(msg), () => this.drop(socket, 1008));
    this.sockets.set(socket, entry);
    socket.addEventListener('message', (e) => {
      if (!this.sockets.has(socket)) return;
      if (typeof e.data !== 'string') { this.drop(socket, 1003); return; }
      entry.seen = Date.now();
      if (!e.data.startsWith('{"t":"ping"')) entry.active = entry.seen;
      entry.client.receive(e.data);
    });
    socket.addEventListener('close', () => this.drop(socket, 1000));
    socket.addEventListener('error', () => this.drop(socket, 1011));
    this.sweeper ??= setInterval(() => this.sweep(), SWEEP_MS);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** End one connection; safe to call twice. */
  drop(socket, code) {
    const entry = this.sockets.get(socket);
    if (!entry) return;
    this.sockets.delete(socket);
    entry.client?.disconnect();
    try { socket.close(code); } catch { /* already closed */ }
    if (this.sockets.size === 0) {
      clearInterval(this.sweeper); // a running timer would keep the empty object in memory
      this.sweeper = null;
      this.rooms = null;
    }
  }

  sweep(now = Date.now()) {
    for (const [socket, e] of [...this.sockets]) {
      if (now - e.seen > IDLE_MS || now - e.active > AWAY_MS) this.drop(socket, 1001);
    }
  }
}
