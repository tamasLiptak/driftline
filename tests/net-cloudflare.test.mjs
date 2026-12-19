// Online rooms on Cloudflare: cloudflare/worker.mjs with stand-ins for the Workers runtime (no wrangler here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { createNetClient } from '../js/net/client.js';
import { roomUrl } from '../js/net/server.js';
import { isCode, MAX_PLAYERS, MAX_MSGS_PER_SEC } from '../js/net/protocol.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec !== 'cloudflare:workers') return next(spec, ctx);
    return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  },
});

class Socket extends EventTarget {
  constructor() { super(); this.open = true; this.peer = null; }
  accept() {}
  send(data) {
    if (!this.open) throw new Error('closed');
    queueMicrotask(() => { if (this.peer.open) this.peer.dispatchEvent(Object.assign(new Event('message'), { data })); });
  }
  close(code = 1000) {
    if (!this.open) return;
    this.open = this.peer.open = false;
    this.closeCode = this.peer.closeCode = code;
    queueMicrotask(() => { this.peer.dispatchEvent(Object.assign(new Event('close'), { code })); });
  }
}
globalThis.WebSocketPair = class { constructor() { const a = new Socket(), b = new Socket(); a.peer = b; b.peer = a; this[0] = a; this[1] = b; } };
const NodeResponse = globalThis.Response;
globalThis.Response = class extends NodeResponse { // Node refuses status 101
  constructor(body, init = {}) {
    super(body, init.status === 101 ? { ...init, status: 200 } : init);
    if (init.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = init.webSocket; }
  }
};

const { default: worker, Room, MAX_SOCKETS, IDLE_MS, AWAY_MS } = await import('../cloudflare/worker.mjs');
const ORIGIN = 'https://tamasliptak.github.io';
const look = defaultBuild('kaido86');
const tick = () => new Promise((r) => setTimeout(r, 5));

function setup(t, { limit } = {}) {
  const objects = new Map();
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    ROOMS: { idFromName: (n) => n, get(n) { if (!objects.has(n)) objects.set(n, new Room({}, env)); return objects.get(n); } },
    ...(limit && { CONNECTS: { limit } }),
  };
  t.after(() => { for (const o of objects.values()) for (const s of [...o.sockets.keys()]) o.drop(s, 1000); });
  const open = (query, headers = {}) => worker.fetch(new Request(`https://rooms.test/net${query}`, { headers: { Upgrade: 'websocket', Origin: ORIGIN, ...headers } }), env);
  /** Browser WebSocket over the Worker, for the game's own client. */
  class WS {
    constructor(url) {
      this.readyState = 0;
      open(new URL(url).search).then((res) => {
        if (res.status !== 101) { this.readyState = 3; this.onclose?.({ code: 1006 }); return; }
        this.sock = res.webSocket;
        this.sock.addEventListener('message', (e) => this.onmessage?.({ data: e.data }));
        this.sock.addEventListener('close', (e) => { this.readyState = 3; this.onclose?.({ code: e.code }); });
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(d) { this.sock.send(d); }
    close(c) { this.readyState = 3; this.sock.close(c); }
  }
  const page = { protocol: 'https:', host: 'tamasliptak.github.io', hostname: 'tamasliptak.github.io' };
  const client = (code) => {
    const c = createNetClient({ url: roomUrl(page, code, 'wss://rooms.test'), WebSocketImpl: WS });
    t.after(() => c.leave());
    return c;
  };
  return { env, objects, open, client };
}

test('worker: two players through the real client: create, join, state, zone, leave, room gone', async (t) => {
  const { objects, client } = setup(t);
  const a = client(null);
  const w = await a.create({ name: 'Kai', car: 'kaido86', look, track: 'kurogane-pass' });
  assert.ok(isCode(w.code));
  assert.deepEqual([...objects.keys()], [w.code]);
  const b = client(w.code);
  const w2 = await b.join({ code: w.code, name: 'Ana', car: 'brawlerV8', look });
  assert.equal(w2.track, 'kurogane-pass');
  assert.equal(w2.players.length, 2);
  await tick();
  assert.equal(a.players.size, 2);
  const zones = [];
  a.on('zone', (z) => zones.push(z.grade));
  const frame = new Array(FRAME_SIZE).fill(0); frame[0] = 12; frame[6] = 1;
  b.sendState(frame, true, 77);
  b.sendZone({ zone: 'Hairpin 1', grade: 'A', points: 500 });
  await tick();
  assert.equal(a.players.get(b.id).score, 77);
  assert.deepEqual(zones, ['A']);
  const room = objects.get(w.code);
  b.leave(); await tick();
  assert.equal(a.players.size, 1);
  a.leave(); await tick();
  assert.equal(room.sockets.size, 0);
  assert.equal(room.sweeper, null, 'no timer keeps an empty room awake');
  await assert.rejects(client(w.code).join({ code: w.code, name: 'Late', car: 'kaido86', look }), (e) => e.code === 'no-room');
});

test('worker: separate rooms do not hear each other', async (t) => {
  const { client } = setup(t);
  const a = client(null), b = client(null);
  const wa = await a.create({ name: 'A', car: 'kaido86', look, track: 'redline-circuit' });
  const wb = await b.create({ name: 'B', car: 'kaido86', look, track: 'redline-circuit' });
  assert.notEqual(wa.code, wb.code);
  assert.equal(a.players.size, 1);
  assert.equal(b.players.size, 1);
});

test('worker: refuses wrong paths, plain requests, foreign origins, bad codes and too many connections', async (t) => {
  const { env, open } = setup(t);
  const get = (path) => worker.fetch(new Request(`https://rooms.test${path}`), env);
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/other')).status, 404);
  assert.equal((await get('/net?create=1')).status, 426);
  assert.equal((await open('?create=1', { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await open('?create=1', { Origin: '' })).status, 403);
  for (const q of ['', '?room=', '?room=abcde', '?room=ABCDEF', '?room=AB1DE']) assert.equal((await open(q)).status, 400, q);
  const limited = setup(t, { limit: async () => ({ success: false }) });
  assert.equal((await limited.open('?create=1')).status, 429);
  assert.equal(limited.objects.size, 0, 'a limited request never reaches a room');
});

test('worker: a taken code is not handed out twice, and a room has a socket cap', async (t) => {
  const { env, open, client } = setup(t);
  const w = await client(null).create({ name: 'Kai', car: 'kaido86', look, track: 'redline-circuit' });
  const room = env.ROOMS.get(w.code);
  assert.equal((await room.fetch(new Request(`https://rooms.test/net?room=${w.code}&create=1`))).status, 409);
  let ok = room.sockets.size;
  while ((await open(`?room=${w.code}`)).status === 101) ok++;
  assert.equal(ok, MAX_SOCKETS);
});

test('worker: ninth player is told the room is full', async (t) => {
  const { client } = setup(t);
  const w = await client(null).create({ name: 'P1', car: 'kaido86', look, track: 'redline-circuit' });
  for (let i = 2; i <= MAX_PLAYERS; i++) await client(w.code).join({ code: w.code, name: `P${i}`, car: 'kaido86', look });
  await assert.rejects(client(w.code).join({ code: w.code, name: 'P9', car: 'kaido86', look }), (e) => e.code === 'full');
});

test('worker: flooding and binary data end the connection', async (t) => {
  const { open } = setup(t);
  const flood = (await open('?create=1')).webSocket;
  for (let i = 0; i <= MAX_MSGS_PER_SEC; i++) flood.send('{"t":"ping","c":1}');
  await tick();
  assert.equal(flood.closeCode, 1008);
  const bin = (await open('?create=1')).webSocket;
  bin.send(new ArrayBuffer(4));
  await tick();
  assert.equal(bin.closeCode, 1003);
});

test('worker: silent sockets and forgotten tabs (only pings) are closed', async (t) => {
  const { env, open } = setup(t);
  await open('?room=ABCDE');
  const room = env.ROOMS.get('ABCDE'), entry = [...room.sockets.values()][0], now = Date.now();
  room.sweep(now + IDLE_MS - 1000);
  assert.equal(room.sockets.size, 1);
  entry.seen = now + AWAY_MS; // still pinging
  room.sweep(now + AWAY_MS + 1000);
  assert.equal(room.sockets.size, 0);
  await open('?room=ABCDE');
  room.sweep(Date.now() + IDLE_MS + 1000);
  assert.equal(room.sockets.size, 0);
});

test('roomUrl: own server on localhost and Wi-Fi, the Worker on GitHub Pages, null while it has no address', () => {
  const local = { protocol: 'http:', host: '192.168.0.5:5174', hostname: '192.168.0.5' };
  const pages = { protocol: 'https:', host: 'x.github.io', hostname: 'x.github.io' };
  assert.equal(roomUrl(local, 'ABCDE', 'wss://w.test'), 'ws://192.168.0.5:5174/net?room=ABCDE');
  assert.equal(roomUrl(local, null, ''), 'ws://192.168.0.5:5174/net?create=1');
  assert.equal(roomUrl(pages, null, 'wss://w.test'), 'wss://w.test/net?create=1');
  assert.equal(roomUrl(pages, 'ABCDE', ''), null);
});

test('wrangler.jsonc fits the Worker, and its modules use no Node built-ins', () => {
  const root = new URL('../', import.meta.url);
  const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
  const cfg = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(cfg.name, 'driftline-rooms');
  assert.ok(fs.existsSync(new URL(cfg.main, root)));
  assert.deepEqual(cfg.migrations[0].new_sqlite_classes, [cfg.durable_objects.bindings[0].class_name]);
  assert.equal(cfg.durable_objects.bindings[0].name, 'ROOMS');
  assert.equal(cfg.ratelimits[0].name, 'CONNECTS');
  assert.equal(cfg.vars.ALLOWED_ORIGINS, ORIGIN);
  const seen = new Set();
  (function walk(url) {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    for (const [, spec] of fs.readFileSync(url, 'utf8').matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
      if (spec === 'cloudflare:workers') continue;
      assert.ok(spec.startsWith('.'), `${url.pathname} imports ${spec}`);
      walk(new URL(spec, url));
    }
  })(new URL(cfg.main, root));
  assert.ok(seen.size >= 5);
});
