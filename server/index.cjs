// DRIFTLINE: static file server for the game folder. Usage: node server/index.cjs [port]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT) || 5174;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.wav': 'audio/wav',
};

const server = http.createServer((req, res) => {
  const fail = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(String(code)); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  let rel;
  try { rel = decodeURIComponent(req.url.split('?')[0]); } catch { return fail(400); }
  if (rel.includes('\0')) return fail(400);
  let file = path.resolve(ROOT, '.' + path.sep + rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return fail(403);
  if (file === ROOT) file = path.join(ROOT, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) return fail(404);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});
server.listen(PORT, () => console.log(`DRIFTLINE running at http://localhost:${PORT}`));
