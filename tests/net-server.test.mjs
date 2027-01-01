// Online rooms: the dev server end to end (static files, dot-folder refusal, /net/info, WebSocket relay).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { defaultBuild } from '../js/car/build.js';
import { parseServer } from '../js/net/protocol.js';

const require = createRequire(import.meta.url);
const { startServer } = require('../server/index.cjs');
const { acceptKey } = require('../server/ws.cjs');

const look = defaultBuild('kaido86');
let app, base, wsUrl;
const open = [];

before(async () => {
  app = await startServer(0, { host: '127.0.0.1' });
  base = `http://127.0.0.1:${app.port}`;
  wsUrl = `ws://127.0.0.1:${app.port}/net`;
});

after(async () => {
  for (const ws of open) try { ws.close(); } catch { /* closed */ }
  await app.stop();
});

/** A WebSocket client that queues parsed server messages. */
function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    open.push(ws);
    const inbox = [], waiters = [];
    ws.onmessage = (e) => {
      const m = parseServer(e.data);
      assert.ok(m, `server sent a valid message: ${e.data}`);
      const w = waiters.shift();
      if (w) w(m); else inbox.push(m);
    };
    ws.onerror = () => reject(new Error('ws error'));
    ws.onopen = () => resolve({
      ws,
      send: (obj) => ws.send(JSON.stringify(obj)),
      next: () => (inbox.length ? Promise.resolve(inbox.shift()) : new Promise((r) => waiters.push(r))),
      closed: new Promise((r) => { ws.onclose = (e) => r(e.code); }),
    });
  });
}

test('static files: index served, dot-folders and traversal refused', async () => {
  let r = await fetch(`${base}/index.html`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  for (const p of ['/.git/config', '/.claude/settings.json', '/js/.hidden', '/%2Egit/config', '/js/..%2F..%2Fsecret', '/.env']) {
    r = await fetch(base + p);
    assert.equal(r.status, 403, p);
  }
  r = await fetch(`${base}/no-such-file.js`);
  assert.equal(r.status, 404);
});

test('GET /net/info lists LAN URLs with the real port', async () => {
  const r = await fetch(`${base}/net/info`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const body = await r.json();
  assert.ok(Array.isArray(body.lan));
  for (const url of body.lan) assert.match(url, new RegExp(`^http://\\d+\\.\\d+\\.\\d+\\.\\d+:${app.port}$`));
});

test('two clients: create, join, state relay, ping, leave', async () => {
  const a = await connect();
  a.send({ t: 'create', name: 'Kai', car: 'kaido86', look, track: 'kurogane-pass' });
  const wa = await a.next();
  assert.equal(wa.t, 'welcome');

  const b = await connect();
  b.send({ t: 'join', code: wa.code, name: 'Bo', car: 'kaido86', look });
  const wb = await b.next();
  assert.equal(wb.t, 'welcome');
  assert.equal(wb.players.length, 2);
  assert.deepEqual(await a.next(), { t: 'joined', player: { id: wb.id, name: 'Bo', car: 'kaido86', look, score: 0 } });

  const f = new Array(FRAME_SIZE).fill(0); f[0] = 5.5; f[6] = 1;
  const t0 = Date.now();
  a.send({ t: 'state', f, d: 1, s: 7 });
  assert.deepEqual(await b.next(), { t: 'drive', id: wa.id, on: 1 });
  const s = await b.next();
  assert.equal(s.t, 'state');
  assert.equal(s.id, wa.id);
  assert.equal(s.f[0], 5.5);
  assert.ok(s.ts >= t0 - 5 && s.ts <= Date.now() + 5);

  b.send({ t: 'ping', c: 123 });
  const p = await b.next();
  assert.equal(p.t, 'pong');
  assert.equal(p.c, 123);

  a.ws.close();
  assert.deepEqual(await b.next(), { t: 'left', id: wa.id });
  assert.deepEqual(await b.next(), { t: 'host', id: wb.id });
  b.ws.close();
  await b.closed;
});

test('flooding client is disconnected', async () => {
  const c = await connect();
  for (let i = 0; i < 80; i++) c.send({ t: 'ping', c: i });
  assert.equal(await c.closed, 1008);
});

test('websocket upgrade: wrong path refused; binary, unmasked and oversized frames close', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}/other`);
  await new Promise((r) => { ws.onerror = r; ws.onclose = r; });

  const c = await connect();
  c.ws.send(new Uint8Array([1, 2, 3]));
  assert.equal(await c.closed, 1003);

  const d = await connect();
  d.ws.send('x'.repeat(5000));
  assert.equal(await d.closed, 1009);

  // raw socket: handshake, then one unmasked frame → 1002
  const code = await rawSession((sock) => sock.write(Buffer.from([0x81, 0x02, 0x68, 0x69])));
  assert.equal(code, 1002);
});

test('raw frames: fragmented text is reassembled, ping gets pong', async () => {
  const replies = [];
  await rawSession((sock) => {
    const msg = Buffer.from(JSON.stringify({ t: 'ping', c: 9 }));
    const half = Math.floor(msg.length / 2);
    sock.write(Buffer.concat([masked(0x01, msg.subarray(0, half)), masked(0x80, msg.subarray(half))]));
    sock.write(masked(0x89, Buffer.from('hb')));
  }, (op, payload) => { replies.push([op, payload.toString()]); return replies.length === 2; });
  assert.deepEqual(replies[0][0], 0x1);
  assert.equal(JSON.parse(replies[0][1]).c, 9);
  assert.deepEqual(replies[1], [0xa, 'hb']);
});

/** A masked client frame. `b0` = FIN bit | opcode. */
function masked(b0, payload) {
  const mask = crypto.randomBytes(4);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([Buffer.from([b0, 0x80 | body.length]), mask, body]);
}

/**
 * Open a raw TCP WebSocket session, run `act`, collect server frames.
 * Resolves with the close code (or when `onFrame` returns true).
 */
function rawSession(act, onFrame = () => false) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const sock = net.connect(app.port, '127.0.0.1');
    let buf = Buffer.alloc(0), upgraded = false;
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('raw session timeout')); }, 3000);
    const done = (v) => { clearTimeout(timer); sock.destroy(); resolve(v); };
    sock.on('connect', () => sock.write(`GET /net HTTP/1.1\r\nHost: 127.0.0.1:${app.port}\r\nUpgrade: websocket\r\n`
      + `Connection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buf.subarray(0, end).toString();
        assert.match(head, /^HTTP\/1\.1 101/);
        assert.ok(head.includes(`Sec-WebSocket-Accept: ${acceptKey(key)}`));
        buf = buf.subarray(end + 4);
        upgraded = true;
        act(sock);
      }
      while (buf.length >= 2) {
        const len = buf[1] & 0x7f;
        if (len > 125 || buf.length < 2 + len) return;
        const op = buf[0] & 0x0f, payload = buf.subarray(2, 2 + len);
        buf = buf.subarray(2 + len);
        if (op === 0x8) return done(payload.readUInt16BE(0));
        if (onFrame(op, payload)) return done(null);
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => done(null));
  });
}

test('websocket upgrade from another site (Origin mismatch) is refused', async () => {
  const status = await new Promise((resolve, reject) => {
    const sock = net.connect(app.port, '127.0.0.1');
    let text = '';
    sock.on('connect', () => sock.write(`GET /net HTTP/1.1\r\nHost: 127.0.0.1:${app.port}\r\nOrigin: http://evil.example\r\n`
      + `Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\n`
      + 'Sec-WebSocket-Version: 13\r\n\r\n'));
    sock.on('data', (c) => { text += c; });
    sock.on('error', reject);
    sock.on('close', () => resolve(text.split(' ')[1]));
  });
  assert.equal(status, '403');
});
