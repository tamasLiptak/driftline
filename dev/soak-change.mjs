// Developer tool: hangs and memory when the host changes the track of a room while others drive, five rounds over three tracks.
// Usage: node dev/play.mjs --script=dev/soak-change.mjs   (about a minute and a half, local room server). The counts of a track must stay the same.
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(process.cwd() + '/').href;
const { createNetClient } = await import(root + 'js/net/client.js');
const { defaultBuild } = await import(root + 'js/car/build.js');
const WAY = ['hagane-harbor', 'akagane-expressway', 'kurogane-pass'];
export default async (page) => {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const host = createNetClient({ url: 'ws://localhost:5174/net' });
  const { code } = await host.create({ name: 'Mika', car: 'raijinGt', look: defaultBuild('raijinGt'), track: 'kurogane-pass', time: 'dusk', weather: 'clear' });
  await page.run(`await DRIFTLINE.onlineHooks.join({ name: 'Guest', code: '${code}' }); await DRIFTLINE.onlineHooks.drive(); window.__g = []; let l = performance.now(); const f = (t) => { __g.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); return 1`);
  for (let r = 0; r < 5; r++) for (const track of WAY) {
    host.sendSetup({ track, time: 'dusk', weather: 'clear', traffic: 'medium' }); await page.wait(4600);
    for (let i = 0; i < 300 && !(await page.run(`const o = DRIFTLINE.online(); return o.active && DRIFTLINE.track.def.id === '${track}' && DRIFTLINE.info().state === 'run'`)); i++) await page.wait(50);
    await page.wait(400); await page.send('HeapProfiler.collectGarbage');
    console.log(`round ${r}`, track, await page.run(`const i = DRIFTLINE.renderer.info, g = Math.max(...__g.splice(0)); return ['geo', i.memory.geometries, 'tex', i.memory.textures, 'prog', i.programs.length, 'heapMB', (performance.memory.usedJSHeapSize / 1e6).toFixed(1), 'longest gap', Math.round(g)].join(' ')`));
  }
  host.leave();
};
