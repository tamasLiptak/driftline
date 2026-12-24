// Node has no WebP writer, Chrome has one: hands pixels to a headless, muted Chrome and writes what comes back.
// Needs Chrome (or CHROME=<path>), no packages, no server.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const remove = (dir) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears its temp folder */ } };

/**
 * @param {{ path: string, rgba: Uint8Array, width: number, height: number, quality: number }[]} pictures first row = top
 *   of the picture; alpha has to be 255 everywhere, otherwise Chrome changes the colours
 */
export function writeWebps(pictures) {
  const dir = mkdtempSync(join(tmpdir(), 'driftline-webp-'));
  try {
    const jobs = pictures.map(({ path, rgba, width, height, quality }, i) => {
      const raw = join(dir, `${i}.raw`);
      writeFileSync(raw, rgba);
      return { path, raw, width, height, quality };
    });
    const list = join(dir, 'jobs.json');
    writeFileSync(list, JSON.stringify(jobs));
    const run = spawnSync(process.execPath, [SELF, list], { encoding: 'utf8', timeout: 60000 });
    if (run.status !== 0) throw new Error(`no pictures from Chrome: ${run.stderr}`);
  } finally { remove(dir); }
}
export const writeWebp = (path, rgba, width, height, quality = 0.85) => writeWebps([{ path, rgba, width, height, quality }]);

/** The other process: `node webp.mjs <jobs.json>`. */
async function encode(list) {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  if (!exe) throw new Error('Chrome not found: set CHROME=<path>');
  const profile = mkdtempSync(join(tmpdir(), 'driftline-chrome-'));
  const chrome = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise((r) => { chrome.once('exit', r); });
  try {
    const port = await new Promise((res, rej) => {
      let text = '';
      chrome.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) res(m[1]); });
      chrome.once('exit', () => rej(new Error('Chrome ended early')));
      chrome.once('error', rej);
    });
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
    await new Promise((r) => { ws.addEventListener('open', r); });
    let id = 0;
    ws.addEventListener('message', ({ data }) => { const m = JSON.parse(data), w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result); } });
    const send = (method, params = {}) => new Promise((res, rej) => { waiting.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    for (const { path, raw, width, height, quality } of JSON.parse(readFileSync(list, 'utf8'))) {
      const b64 = readFileSync(raw).toString('base64');
      await run('window.parts = []; 1');
      for (let i = 0; i < b64.length; i += 1 << 20) await run(`parts.push("${b64.slice(i, i + (1 << 20))}"); 1`);
      const out = await run(`(async () => {
        const bytes = Uint8Array.from(atob(parts.join('')), (c) => c.charCodeAt(0));
        const c = new OffscreenCanvas(${width}, ${height});
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), ${width}, ${height}), 0, 0);
        const blob = await c.convertToBlob({ type: 'image/webp', quality: ${quality} });
        return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join(''));
      })()`);
      writeFileSync(path, Buffer.from(out, 'base64'));
    }
    await send('Browser.close').catch(() => {});
    ws.close();
  } finally {
    await Promise.race([gone, new Promise((r) => { setTimeout(r, 3000); })]);
    chrome.kill();
    remove(profile);
  }
}

if (process.argv[1] === SELF) encode(process.argv[2]).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
