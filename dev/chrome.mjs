// Developer tool: one headless Chrome for the scripts in dev/ (photos.mjs, play.mjs). Always muted. No packages.
// Chrome is found in its usual places or through CHROME=<path>. Page errors are collected in `errors`.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Headless, muted Chrome over its debugging port. W x H: size of the pictures. */
export async function openChrome(W, H) {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  if (!exe) throw new Error('Chrome not found: set CHROME=<path>');
  const profile = mkdtempSync(join(tmpdir(), 'driftline-chrome-'));
  const chrome = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), ...(process.env.CHROME_ARGS?.split(' ') ?? []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise((r) => chrome.once('exit', r));
  const port = await new Promise((res, rej) => {
    let text = '';
    chrome.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) res(m[1]); });
    chrome.once('exit', () => rej(new Error('Chrome ended early')));
  });
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(), errors = [];
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0, loaded = null;
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result); }
    if (m.method === 'Page.loadEventFired') loaded?.();
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((res, rej) => { waiting.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (body) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data, 'base64');
  await send('Runtime.enable'); await send('Page.enable'); await size(W, H);
  return {
    errors, run, shot, send,
    async open(to) { await size(W, H); const done = new Promise((r) => { loaded = r; }); await send('Page.navigate', { url: to }); await done; },
    async until(test) {
      for (let k = 0; k < 600; k++) { if (await run(`return ${test}`)) return; await new Promise((r) => setTimeout(r, 100)); }
      throw new Error(`page not ready: ${test}\n${errors.join('\n')}`);
    },
    /** Rows of [caption, base64 jpeg or null] as one picture. */
    async sheet(rows) {
      const w = 800, h = 450;
      await size(rows[0].length * w, rows.length * h);
      await run(`document.body.style.cssText = 'margin:0;background:#222;font:600 20px sans-serif;color:#fff'; document.body.innerHTML = ${JSON.stringify(rows.map((row) => `<div style="display:flex">${row.map(([caption, p]) =>
        `<div style="position:relative;width:${w}px;height:${h}px">${p ? `<img width=${w} height=${h} src="data:image/jpeg;base64,${p}">` : ''}<span style="position:absolute;left:10px;top:8px;background:#000a;padding:2px 8px">${caption}</span></div>`).join('')}</div>`).join(''))};
        await Promise.all([...document.images].map((i) => i.decode()));`);
      return shot();
    },
    /** Share of pixels that differ visibly between two pictures, in percent. */
    changed: (a, b) => run(`const px = async (s) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + s; await i.decode(); const c = new OffscreenCanvas(${W}, ${H}), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, ${W}, ${H}).data; };
      const [p, q] = await Promise.all([px('${a}'), px('${b}')]); let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 30) n++; return (n / (p.length / 4) * 100).toFixed(2);`),
    /** Spread of the brightness of a picture (a Buffer), 0 to about 127: an empty or black one is near 0. */
    spread: (picture) => run(`const i = new Image(); i.src = 'data:image/jpeg;base64,${picture.toString('base64')}'; await i.decode(); const c = new OffscreenCanvas(64, 36), g = c.getContext('2d'); g.drawImage(i, 0, 0, 64, 36);
      const d = g.getImageData(0, 0, 64, 36).data, v = []; for (let k = 0; k < d.length; k += 4) v.push((d[k] + d[k + 1] + d[k + 2]) / 3); const m = v.reduce((s, x) => s + x) / v.length; return Math.round(Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length));`),
    async close() {
      await send('Browser.close').catch(() => {});
      ws.close();
      await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
      chrome.kill();
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears its temp folder */ }
    },
  };
}
