// Developer tool: the fixed photo round for car models. Same six views every time, by day and at dusk with the lamps on.
// Usage: node dev/photos.mjs [carId ...] [--label=now] [--before=<label>] [--paint=<index>] [--no-livery] [--driver]
//   [--time=<morning|noon|afternoon|dusk|night>] [--weather=<clear|cloudy|drizzle|rain|storm>] one time of day (default: day and
//   dusk) and the weather; the pictures are named <car>_<time>[-<weather>]_<view>.jpg then
//   [--parts=wing:race,front:splitter,...] body parts (js/car/build.js BODY_PARTS); a value a car does not offer is stock
//   --driver  somebody at the wheel (default: an empty car, as in the reference pictures)
//   --label   folder the pictures go to: dev/photos/<label>/ (ignored by git)
//   --before  an earlier label: also writes before | after sheets and says how much of each picture changed
// Needs the dev server (npm start, or URL=http://host:port) and Chrome (or CHROME=<path>). No packages.
// Writes <car>_<mood>_<view>.jpg, the sheets <car>_<mood>_whole.jpg and _close.jpg, and with --before
// <car>_<mood>_whole_vs_<before>.jpg and _close_vs_<before>.jpg.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODY_SLOTS, CAR_IDS, PAINTS } from '../js/car/build.js';
import { DESIGNS } from '../js/car/designs.js';
import { TIMES, WEATHERS } from '../js/world/conditions.js';

const W = 1280, H = 720, MOODS = ['day', 'dusk'];
const SHEETS = { whole: ['front', 'side', 'rear'], close: ['face', 'tail', 'flank'] };

/** The six views of a car: camera and target in car space (metres, y = 0 ground, +x left, +z forward), field of view. */
function views({ size, axle }) {
  const nose = size.length / 2, flank = size.width / 2;
  return {
    front: [[2.9, 1.2, nose + 2.9], [0, 0.55, 0.15], 34],
    side: [[7.2, 1.0, 0], [0, 0.6, 0], 38],
    rear: [[-2.9, 1.25, -nose - 2.9], [0, 0.6, -0.15], 34],
    face: [[1.05, 0.85, nose + 1.75], [0.3, 0.5, nose - 0.2], 40],
    tail: [[-1.05, 0.95, -nose - 1.75], [-0.3, 0.6, -nose + 0.2], 40],
    flank: [[flank + 2.1, 0.85, axle + 0.35], [flank, 0.5, axle - 0.6], 44],
  };
}

const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const here = dirname(fileURLToPath(import.meta.url)), url = process.env.URL ?? 'http://localhost:5174';
const folder = (label) => {
  if (!/^[\w.-]+$/.test(label)) throw new Error(`label "${label}": letters, digits, . _ - only`);
  return join(here, 'photos', label);
};

async function main() {
  const cars = args.filter((a) => !a.startsWith('--'));
  for (const id of cars) if (!CAR_IDS.includes(id)) throw new Error(`unknown car ${id}, use ${CAR_IDS.join(', ')}`);
  if (!cars.length) cars.push(...CAR_IDS);
  const label = option('label') ?? 'now', before = option('before'), out = folder(label);
  if (before === label) throw new Error('--before must be another label, otherwise the old pictures are overwritten');
  if (before && !existsSync(folder(before))) throw new Error(`no pictures in ${folder(before)}`);
  const look = { livery: !args.includes('--no-livery') };
  for (const pair of option('parts')?.split(',') ?? []) {
    const [slot, value] = pair.split(':');
    if (!BODY_SLOTS.includes(slot) || !value) throw new Error(`--parts: slot:value pairs, slots ${BODY_SLOTS.join(', ')}`);
    look[slot] = value;
  }
  if (option('paint') !== undefined) {
    look.paint = Number(option('paint'));
    if (!PAINTS[look.paint]) throw new Error(`--paint is 0 to ${PAINTS.length - 1}`);
  }
  const time = option('time'), weather = option('weather');
  if (time !== undefined && !TIMES.includes(time)) throw new Error(`--time is one of ${TIMES.join(', ')}`);
  if (weather !== undefined && !WEATHERS.includes(weather)) throw new Error(`--weather is one of ${WEATHERS.join(', ')}`);
  // [picture name, view.html query, lamps on]
  const moods = time || weather
    ? [[`${time ?? 'day'}${weather ? `-${weather}` : ''}`, `${time ? `&time=${time}` : '&mood=day'}${weather ? `&weather=${weather}` : ''}`, time === 'dusk' || time === 'night']]
    : MOODS.map((m) => [m, `&mood=${m}`, m === 'dusk']);
  if (!await fetch(`${url}/dev/view.html`).then((r) => r.ok, () => false)) throw new Error(`no dev server at ${url}: run npm start`);
  mkdirSync(out, { recursive: true });

  const page = await openChrome();
  try {
    for (const [mood, query, lamps] of moods) {
      await page.open(`${url}/dev/view.html?track=proving-ground${query}${args.includes('--driver') ? '&driver=1' : ''}&car=${cars[0]}`);
      await page.until('!!window.VIEW');
      // Nothing moves and nothing but the picture is on the page, so two rounds of the same code match.
      await page.run(`VIEW.state.hold = true; document.querySelectorAll('body > *').forEach((e) => { if (!e.matches('canvas') && !e.querySelector('canvas')) e.style.display = 'none'; });`);
      for (const id of cars) {
        const stats = await page.run(`VIEW.state.build = null; VIEW.setCar('${id}'); VIEW.setScene('park', { yaw: 0.4 }); VIEW.setCam('orbit'); VIEW.setLook(${JSON.stringify(look)}); VIEW.state.view.setHeadlights(${lamps});
          const s = { meshes: 0, triangles: 0 }; VIEW.state.view.group.traverseVisible((o) => { if (o.isMesh) { s.meshes++; s.triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3; } }); return s;`);
        for (const [name, [from, to, fov]] of Object.entries(views(DESIGNS[id]))) {
          await page.run(`const c = VIEW.state.car, at = (p) => new VIEW.THREE.Vector3(p[0], p[1] - c.spec.restHeight, p[2]).applyQuaternion(c.quat).add(c.pos).toArray();
            VIEW.look(at(${JSON.stringify(from)}), at(${JSON.stringify(to)}), ${fov}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));`);
          writeFileSync(join(out, `${id}_${mood}_${name}.jpg`), await page.shot());
        }
        if (mood === moods[0][0]) console.log(`${id}: ${stats.meshes} meshes, ${Math.round(stats.triangles / 1000)}k triangles`);
      }
    }
    await page.open('about:blank');
    for (const id of cars) for (const [mood] of moods) for (const [sheet, names] of Object.entries(SHEETS)) {
      const read = (from) => names.map((n) => { const f = join(folder(from), `${id}_${mood}_${n}.jpg`); return existsSync(f) ? readFileSync(f).toString('base64') : null; });
      const now = read(label);
      writeFileSync(join(out, `${id}_${mood}_${sheet}.jpg`), await page.sheet(now.map((p, i) => [[names[i], p]])));
      if (!before) continue;
      const old = read(before), changed = [];
      for (let i = 0; i < names.length; i++) changed.push(`${names[i]} ${old[i] ? `${await page.changed(old[i], now[i])} %` : 'no old picture'}`);
      writeFileSync(join(out, `${id}_${mood}_${sheet}_vs_${before}.jpg`), await page.sheet(now.map((p, i) => [[`${names[i]}: ${before}`, old[i]], [`${names[i]}: ${label}`, p]])));
      console.log(`${id} ${mood} changed: ${changed.join(', ')}`);
    }
    console.log(`pictures in ${out}`);
    if (page.errors.length) { console.error(`page errors:\n${[...new Set(page.errors)].join('\n')}`); process.exitCode = 1; }
  } finally { await page.close(); }
}

/** Headless Chrome over its debugging port. */
async function openChrome() {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  if (!exe) throw new Error('Chrome not found: set CHROME=<path>');
  const profile = mkdtempSync(join(tmpdir(), 'driftline-photos-'));
  const chrome = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
    errors, run, shot,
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
    async close() {
      await send('Browser.close').catch(() => {});
      ws.close();
      await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
      chrome.kill();
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears its temp folder */ }
    },
  };
}

main().catch((e) => { console.error(e.message); process.exit(1); });
