// DRIFTLINE: static file server for the game folder, plus the online room relay (WebSocket at /net).
// Usage: node server/index.cjs [port]. Listens on all interfaces so friends on the same Wi-Fi can join.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { attachWebSocket } = require('./ws.cjs');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

// The server is reachable from the LAN, so it serves only what the game and its dev pages load. Everything
// else in the folder (.git, .claude, package.json, docs, CONTRACT.md, audio-sources ...) is never served.
const ALLOWED_FILES = new Set(['index.html']);
const ALLOWED_DIRS = new Set(['js', 'css', 'vendor', 'audio', 'fonts', 'textures', 'models', 'dev']);

/**
 * Path segments of a decoded request path, or null when it must be refused: dot segments ('.', '..', .git),
 * Windows 8.3 short names (GIT~1), NTFS streams (index.html::$DATA), drive letters, and names that Windows
 * would silently trim (trailing dot or space). Empty segments ('//') are dropped.
 * @param {string} rel
 * @returns {string[]|null}
 */
function safeSegments(rel) {
  const segs = rel.split(/[\\/]/).filter((seg) => seg !== '');
  for (const seg of segs) {
    if (seg.startsWith('.') || seg.includes('~') || seg.includes(':') || seg.endsWith('.') || seg.endsWith(' ')) return null;
  }
  return segs;
}

/** Whether the first segment names an entry the game needs (index.html, js/, css/ ...). */
function allowedEntry(segs) {
  return segs.length === 1 ? ALLOWED_FILES.has(segs[0]) : ALLOWED_DIRS.has(segs[0]);
}

/**
 * Absolute file path for the segments, or null when the real file is not exactly that path: a symlink or
 * junction anywhere on the way, a short name or a case mismatch all fail (realpath gives the long, true name).
 * @param {string} realRoot the served folder, already through fs.realpath
 * @param {string[]} segs
 * @returns {Promise<string|null>}
 */
async function realFile(realRoot, segs) {
  const want = path.join(realRoot, ...segs);
  let real;
  try { real = await fs.promises.realpath(want); } catch { return null; }
  if (real !== want || !real.startsWith(realRoot + path.sep)) return null;
  return real;
}

/** Non-internal IPv4 addresses of this machine as game URLs, e.g. http://192.168.1.20:5174. */
function lanUrls(port) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(`http://${a.address}:${port}`);
    }
  }
  return out;
}

/**
 * Start the server.
 * @param {number} [port] 0 picks a free port
 * @param {{ host?: string, root?: string }} [opts] root: the folder to serve (default the game folder; tests use others)
 * @returns {Promise<{ server: import('node:http').Server, port: number, lan: string[], rooms: object,
 *   ws: { sockets: Set<import('node:net').Socket> }, stop(): Promise<void> }>}
 */
async function startServer(port = 5174, { host, root = ROOT } = {}) {
  const realRoot = await fs.promises.realpath(root);
  const { createRooms } = await import('./rooms.mjs');
  const { NET_PATH } = await import('../js/net/protocol.js');
  const rooms = createRooms();
  let actualPort = port;

  const server = http.createServer((req, res) => {
    const fail = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(String(code)); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    let rel;
    try { rel = decodeURIComponent(req.url.split('?')[0]); } catch { return fail(400); }
    if (rel.includes('\0')) return fail(400);
    if (rel === NET_PATH + '/info') {
      const body = JSON.stringify({ lan: lanUrls(actualPort) });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    // Only the game: no dot-folders or dot-files (.git, .claude, .env ...), no '..', no short names or streams.
    let segs = safeSegments(rel);
    if (!segs) return fail(403);
    if (segs.length === 0) segs = ['index.html'];
    if (!allowedEntry(segs)) return fail(404);
    realFile(realRoot, segs).then((file) => {
      if (!file) return fail(404);
      fs.readFile(file, (err, data) => {
        if (err) return fail(404);
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(req.method === 'HEAD' ? undefined : data);
      });
    }, () => fail(500));
  });

  const ws = attachWebSocket(server, NET_PATH, (sock) => {
    const client = rooms.connect((text) => sock.send(text), () => sock.close(1008));
    sock.onMessage((text) => client.receive(text));
    sock.onClose(() => client.disconnect());
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => { server.off('error', reject); resolve(); });
  });
  actualPort = server.address().port;

  return {
    server, port: actualPort, lan: lanUrls(actualPort), rooms, ws,
    stop: () => new Promise((resolve) => {
      ws.closeAll();
      server.close(() => resolve());
      server.closeAllConnections?.();
    }),
  };
}

module.exports = { startServer, lanUrls, safeSegments };

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.PORT) || 5174;
  startServer(port).then(({ port: p, lan }) => {
    console.log(`DRIFTLINE running at http://localhost:${p}`);
    for (const url of lan) console.log(`Same Wi-Fi: ${url}`);
  }, (err) => {
    console.error(err);
    process.exit(1);
  });
}
