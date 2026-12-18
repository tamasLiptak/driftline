// Online rooms: the dev server is reachable from the LAN, so it serves only the game (allowlist, no Windows
// short names or streams, no links out) and its WebSocket relay holds up against floods and idle sockets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startServer, safeSegments } = require('../server/index.cjs');
const { attachWebSocket } = require('../server/ws.cjs');

let app;

before(async () => { app = await startServer(0, { host: '127.0.0.1' }); });
after(async () => { await app.stop(); });

/** Raw GET (no URL normalisation by a client library). Resolves with the status code. */
function get(port, p) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let d = '';
    s.on('data', (c) => { d += c; });
    s.on('end', () => resolve(Number(d.split(' ')[1])));
    s.on('error', reject);
  });
}

/** Resolves when `cond()` holds, or fails after `ms`. */
async function until(cond, ms = 3000, what = 'condition') {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** A masked client frame (payload < 126 bytes). */
function masked(op, payload = Buffer.alloc(0), fin = true) {
  const mask = crypto.randomBytes(4);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | op, 0x80 | body.length]), mask, body]);
}

/**
 * Raw WebSocket handshake on /net. Resolves with { sock, status, frames } once the response head is in;
 * `frames` collects server frames ([opcode, payload]) and `closed` resolves on socket close.
 */
function upgrade(port) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const sock = net.connect(port, '127.0.0.1');
    const frames = [];
    let buf = Buffer.alloc(0), head = null;
    const closed = new Promise((r) => sock.on('close', r));
    sock.on('error', () => {});
    sock.on('connect', () => sock.write(`GET /net HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\n`
      + `Connection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!head) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        head = buf.subarray(0, end).toString();
        buf = buf.subarray(end + 4);
        resolve({ sock, status: Number(head.split(' ')[1]), frames, closed });
      }
      while (buf.length >= 2 && (buf[1] & 0x7f) < 126 && buf.length >= 2 + (buf[1] & 0x7f)) {
        const len = buf[1] & 0x7f;
        frames.push([buf[0] & 0x0f, buf.subarray(2, 2 + len)]);
        buf = buf.subarray(2 + len);
      }
    });
    sock.on('close', () => { if (!head) reject(new Error('closed before response')); });
  });
}

const closeCode = (frames) => {
  const f = frames.find(([op]) => op === 0x8);
  return f ? f[1].readUInt16BE(0) : null;
};

test('safeSegments: dot segments, short names, streams, drive letters and trimmed names are refused', () => {
  assert.deepEqual(safeSegments('/js/main.js'), ['js', 'main.js']);
  assert.deepEqual(safeSegments('/'), []);
  assert.deepEqual(safeSegments('//js//main.js'), ['js', 'main.js']);
  for (const p of ['/GIT~1/config', '/CLAUDE~1/settings.json', '/GITIGN~1', '/js/MAIN~1.JS', '/index.html::$DATA',
    '/index.html:x', '/C:/Windows/win.ini', '/index.html.', '/index.html ', '/js./main.js', '/js /main.js', '/js\\..\\x',
    '/.git/config', '/js/.hidden', '/..', '/.']) {
    assert.equal(safeSegments(p), null, p);
  }
});

test('static files: short names, streams, trailing dot/space and drive paths are never served', async () => {
  for (const p of ['/GIT~1/config', '/GIT~1/HEAD', '/GITIGN~1', '/CLAUDE~1/settings.local.json', '/CLAUDE~1/settings.json',
    '/index.html::$DATA', '/js/main.js::$DATA', '/index.html:$DATA', '/index.html.', '/index.html%20', '/js./main.js',
    '/js%20/main.js', '/C:/Windows/win.ini', '/%2e%2e/package.json', '/..%5cpackage.json', '/js/..%5c..%5cpackage.json']) {
    const status = await get(app.port, p);
    assert.ok(status === 403 || status === 404, `${p} -> ${status}`);
  }
});

test('static files: only the allowlisted top-level entries are served', async () => {
  for (const p of ['/package.json', '/CLAUDE.md', '/CONTRACT.md', '/README.md', '/.gitignore', '/server/index.cjs',
    '/tests/net-server.test.mjs', '/docs/', '/audio-sources/thud2.wav', '/INDEX.HTML', '/Js/main.js', '/js']) {
    const status = await get(app.port, p);
    assert.ok(status === 403 || status === 404, `${p} -> ${status}`);
  }
  const base = `http://127.0.0.1:${app.port}`;
  const ok = {
    '/': /text\/html/, '/index.html': /text\/html/, '/js/main.js': /javascript/, '/js/net/protocol.js': /javascript/,
    '/vendor/three.module.js': /javascript/, '/vendor/addons/postprocessing/Pass.js': /javascript/,
    '/css/base.css': /text\/css/, '/fonts/barlow-latin-400-normal.woff2': /font\/woff2/, '/audio/thud.wav': /audio\/wav/,
    '/dev/ui.html': /text\/html/, '/dev/ui.js': /javascript/,
  };
  for (const [p, type] of Object.entries(ok)) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), type, p);
    await r.arrayBuffer();
  }
});

test('static files: a junction or symlink inside an allowed folder is not followed', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftline-root-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'driftline-outside-'));
  t.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(outside, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(tmp, 'index.html'), '<!doctype html>');
  fs.mkdirSync(path.join(tmp, 'js'));
  fs.writeFileSync(path.join(tmp, 'js', 'a.js'), 'export {};');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
  fs.symlinkSync(outside, path.join(tmp, 'js', 'out'), 'junction');
  fs.mkdirSync(path.join(tmp, 'private'));                     // inside the root, but not an allowed entry
  fs.writeFileSync(path.join(tmp, 'private', 'key.txt'), 'key');
  fs.symlinkSync(path.join(tmp, 'private'), path.join(tmp, 'js', 'priv'), 'junction');
  let fileLink = true;
  try { fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(tmp, 'js', 'b.js')); } catch { fileLink = false; }

  const srv = await startServer(0, { host: '127.0.0.1', root: tmp });
  try {
    assert.equal(await get(srv.port, '/index.html'), 200);
    assert.equal(await get(srv.port, '/js/a.js'), 200);
    assert.equal(await get(srv.port, '/js/out/secret.txt'), 404);
    assert.equal(await get(srv.port, '/js/priv/key.txt'), 404);
    if (fileLink) assert.equal(await get(srv.port, '/js/b.js'), 404);
  } finally {
    await srv.stop();
  }
});

test('websocket: a flood of empty continuation frames closes with 1009', async () => {
  const c = await upgrade(app.port);
  assert.equal(c.status, 101);
  const frames = [masked(0x1, Buffer.from('{'), false)];
  for (let i = 0; i < 5000; i++) frames.push(masked(0x0, Buffer.alloc(0), false));
  c.sock.write(Buffer.concat(frames));
  await c.closed;
  assert.equal(closeCode(c.frames), 1009);
});

test('websocket: more than 64 fragments of one message close with 1009, 64 are fine', async () => {
  const msg = JSON.stringify({ t: 'ping', c: 1 }).padEnd(64, ' ');
  const good = await upgrade(app.port);
  const parts = [...msg].map((ch, i) => masked(i === 0 ? 0x1 : 0x0, Buffer.from(ch), i === msg.length - 1));
  good.sock.write(Buffer.concat(parts));
  await until(() => good.frames.length > 0, 3000, 'pong to a 64-fragment message');
  assert.equal(good.frames[0][0], 0x1);
  assert.equal(JSON.parse(good.frames[0][1].toString()).t, 'pong');
  good.sock.destroy();

  const bad = await upgrade(app.port);
  const many = [masked(0x1, Buffer.from('{'), false)];
  for (let i = 0; i < 70; i++) many.push(masked(0x0, Buffer.from(' '), false));
  bad.sock.write(Buffer.concat(many));
  await bad.closed;
  assert.equal(closeCode(bad.frames), 1009);
});

test('websocket: a ping flood from a client that never reads is dropped (pongs are bounded)', async () => {
  const c = await upgrade(app.port);
  c.sock.pause();
  const before = app.ws.sockets.size;
  assert.ok(before >= 1);
  const chunk = Buffer.concat(Array.from({ length: 2000 }, () => masked(0x9, Buffer.alloc(125))));
  for (let i = 0; i < 200 && !c.sock.destroyed && app.ws.sockets.size >= before; i++) {
    c.sock.write(chunk);
    await new Promise((r) => setImmediate(r));
  }
  await until(() => app.ws.sockets.size < before, 5000, 'server to drop the flooding socket');
  c.sock.destroy();
});

test('websocket: FIN without a close frame (half-open) drops the connection at once', async () => {
  const c = await upgrade(app.port);
  assert.equal(c.status, 101);
  await until(() => app.ws.sockets.size === 1, 1000, 'one open socket');
  const t0 = Date.now();
  c.sock.end();
  await until(() => app.ws.sockets.size === 0, 1000, 'server to drop the half-open socket');
  assert.ok(Date.now() - t0 < 1000);
  c.sock.destroy();
});

test('websocket: at most 8 open sockets per address (429), then room again after one closes', async () => {
  await until(() => app.ws.sockets.size === 0, 3000, 'no open sockets');
  const socks = [];
  for (let i = 0; i < 8; i++) {
    const c = await upgrade(app.port);
    assert.equal(c.status, 101, `socket ${i}`);
    socks.push(c);
  }
  const ninth = await upgrade(app.port);
  assert.equal(ninth.status, 429);
  await ninth.closed;

  socks[0].sock.destroy();
  await until(() => app.ws.sockets.size === 7, 1000, 'one socket closed');
  const again = await upgrade(app.port);
  assert.equal(again.status, 101);
  for (const c of [...socks, again]) c.sock.destroy();
  await until(() => app.ws.sockets.size === 0, 1000, 'all sockets closed');
});

test('websocket: overall connection cap answers 503', async (t) => {
  const server = http.createServer();
  const ws = attachWebSocket(server, '/net', () => {}, { maxConnections: 2, maxPerAddress: 10 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { ws.closeAll(); server.close(r); server.closeAllConnections?.(); }));
  const port = server.address().port;
  const a = await upgrade(port), b = await upgrade(port), c = await upgrade(port);
  assert.deepEqual([a.status, b.status, c.status], [101, 101, 503]);
  a.sock.destroy(); b.sock.destroy();
});
