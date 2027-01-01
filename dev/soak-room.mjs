// Developer tool: hangs and memory in a room. Seven made-up players join, drive beside the car and leave, four times.
// Usage: node dev/play.mjs --script=dev/soak-room.mjs   (about a minute, local room server). The counts of 'all gone' must stay the same.
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(process.cwd() + '/').href;
const { createNetClient } = await import(root + 'js/net/client.js');
const B = await import(root + 'js/car/build.js');
const make = B.defaultBuild ?? B.stockBuild ?? (() => null);
const CARS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'], AT = [8, 14, 22, 35, 55, 100, 170];
export default async (page) => {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.run(`window.__g = { gaps: [], last: performance.now() }; const f = (t) => { __g.gaps.push(t - __g.last); __g.last = t; requestAnimationFrame(f); }; requestAnimationFrame(f)`);
  const gap = () => page.run('const g = __g.gaps.sort((a, b) => a - b); __g.gaps = []; return g.length < 2 ? null : { median: +g[g.length >> 1].toFixed(1), p95: +g[g.length * 0.95 | 0].toFixed(1), max: Math.round(g.at(-1)) }');
  const count = async () => { await page.send('HeapProfiler.collectGarbage'); return page.run(`const i = DRIFTLINE.renderer.info; return [DRIFTLINE.info().state, 'remotes', DRIFTLINE.online().remotes, 'geo', i.memory.geometries, 'tex', i.memory.textures, 'prog', i.programs.length, 'heapMB', (performance.memory.usedJSHeapSize / 1e6).toFixed(1)].join(' ')`); };
  const { code } = await page.run(`return DRIFTLINE.onlineHooks.create({ name: 'Host', trackId: 'kurogane-pass' })`);
  // The room page first: seven others come with cars of their own, twice; every car gets its photo.
  await page.run(`DRIFTLINE.menu.show('home'); DRIFTLINE.menu.show('room')`); await page.wait(2500); await gap();
  for (let r = 0; r < 3; r++) {
    const bots = AT.map(() => createNetClient({ url: 'ws://localhost:5174/net?room=' + code }));
    await Promise.all(bots.map((b, i) => { const car = CARS[(i + r) % 4]; return b.join({ code, name: 'Bot' + i, car, look: { ...make(car), paint: (i * 3 + r) % 14 } }); }));
    await page.wait(4000);
    console.log(`page, round ${r}     `, await count(), JSON.stringify(await gap()), 'photos', await page.run(`return document.querySelectorAll('.page-room .people canvas').length + ' of which taken ' + [...document.querySelectorAll('.page-room .people canvas')].filter((c) => c.width === 1200).length`));
    bots.forEach((b) => b.leave()); await page.wait(700); await gap();
  }
  await page.run('await DRIFTLINE.onlineHooks.drive()'); await page.wait(1500);
  if (await page.run('return DRIFTLINE.info().state') === 'paused') { console.log('paused after drive, screen', await page.run('return DRIFTLINE.menu.screen + " focus " + document.hasFocus()')); }
  const base = await page.run(`const { packFrame } = await import('/js/physics/frame.js'); return Array.from(packFrame(DRIFTLINE.cars[0]))`);
  const [x, y, z, w] = base.slice(3, 7), fx = 2 * (x * z + w * y), fz = 1 - 2 * (x * x + y * y);
  console.log('room, alone       :', await count(), JSON.stringify(await gap()));
  for (let r = 0; r < 4; r++) {
    await page.wait(100);
    await gap();
    const bots = AT.map(() => createNetClient({ url: 'ws://localhost:5174/net?room=' + code }));
    const said = await Promise.allSettled(bots.map((b, i) => { const car = CARS[(i + r) % 3]; return b.join({ code, name: 'Bot' + i, car, look: make(car) }); }));
    const bad = said.filter((s) => s.status === 'rejected').map((s) => s.reason.code ?? s.reason.message);
    const send = setInterval(() => bots.forEach((b, i) => { const f = base.slice(); f[0] += fx * AT[i]; f[2] += fz * AT[i]; b.sendState(f, i % 2 === 0, 0); }), 20);
    await page.wait(3000); const join = await gap(); await page.wait(3000);
    console.log(`round ${r}, 7 others `, await count(), 'while joining', JSON.stringify(join), 'then', JSON.stringify(await gap()), bad.length ? 'refused ' + bad : '');
    clearInterval(send); bots.forEach((b) => b.leave()); await page.wait(1500);
    console.log(`round ${r}, all gone `, await count(), JSON.stringify(await gap()));
  }
};
