// Developer tool: does the game in a room show the same world as another player? The page makes a room on the expressway, a player in Node joins
// late, works out the same day for itself and drives beside the car among the shared traffic; then clocks, weather and vehicles are compared.
// Usage: node dev/play.mjs --script=dev/room-world.mjs   (local room server, about a minute)
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(process.cwd() + '/').href, load = (f) => import(root + f);
const { createNetClient } = await load('js/net/client.js'), { createDay } = await load('js/world/expressway/day.js'), { defaultBuild } = await load('js/car/build.js');
const { buildTrack } = await load('js/track/buildTrack.js'), { TRACK_DEFS } = await load('js/track/trackDefs.js'), { driver, share, weave } = await load('tests/helpers/roomDrive.mjs');
export default async (page) => {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const track = buildTrack(TRACK_DEFS.find((d) => d.lanes));
  await page.run(`window.__g = []; let l = 0; const f = (t) => { __g.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f)`);
  const gap = () => page.run('const g = __g.slice(1).sort((a, b) => a - b); __g.length = 0; return g.length < 9 ? null : { frames: g.length, median: +g[g.length >> 1].toFixed(1), p95: +g[g.length * 0.95 | 0].toFixed(1), max: Math.round(g.at(-1)) }');
  const { code } = await page.run(`return DRIFTLINE.onlineHooks.create({ name: 'Host', trackId: 'akagane-expressway' })`);
  await page.run('await DRIFTLINE.onlineHooks.drive()'); await page.wait(4000); await gap();
  const look = () => page.run(`const d = DRIFTLINE.world.day, c = DRIFTLINE.cars[0], tr = DRIFTLINE.traffic; return { state: DRIFTLINE.info().state, hour: d.hour, to: d.weather.to, sky: d.weather.sky, x: c.pos.x, z: c.pos.z, list: tr.list.map((o) => [o.id, o.owner, o.x, o.z, o.vel.x, o.vel.z, o.rel, o.state]), at: Date.now() }`);
  let there = await look(); await page.wait(3000); console.log('alone', there.state, there.list.length, 'vehicles', JSON.stringify(await gap()));
  const net = createNetClient({ url: 'ws://localhost:5174/net?room=' + code }); await net.join({ code, name: 'Late', car: 'kaido86', look: defaultBuild('kaido86') }); await page.wait(1200);
  const day = createDay({ time: net.time, weather: net.weather }); day.clock = { seed: net.seed, age: () => net.age() }; day.start();
  const s = track.project(there.x, there.z).dist, p = driver(track, net, { s: track.over(s + 40), lat: 1.75, v: 0 }); p.enter();
  let last = performance.now(), acc = 0; const timer = setInterval(() => { const n = performance.now(); acc += n - last; last = n; for (; acc >= 1000 / 60; acc -= 1000 / 60) p.frame(n / 1000); }, 8);
  const apart = []; let only = 0, both = 0;
  for (let k = 0; k < 24; k++) {
    await page.wait(500); if (k === 12) p.drive = weave(12);
    there = await look(); const now = Date.now(), here = new Map(p.sim.list.map((o) => [o.id, o]));
    for (const [id, , x, z, vx, vz, rel] of there.list) { if (rel < -90 || rel > 440) continue; const o = here.get(id); if (!o) { only++; continue; } both++; const dt = (now - there.at) / 1000; apart.push(Math.hypot(x + vx * dt - o.x, z + vz * dt - o.z)); }
  }
  clearInterval(timer); day.step(0.016);
  console.log('two  ', there.list.length, 'vehicles,', there.list.filter((o) => o[1] === net.id).length, 'of them driven by the other', JSON.stringify(await gap()));
  console.log('seen by both', both, 'by one', only, 'apart median', share(apart, 0.5).toFixed(2), 'p95', share(apart, 0.95).toFixed(2), 'm; day apart', (Math.abs(day.hour - there.hour) * 150).toFixed(1), 's of play, weather', day.weather.to, there.to);
  net.leave(); await page.wait(1500); there = await look(); console.log('left ', there.list.length, 'vehicles, not its own', there.list.filter((o) => o[1] === net.id).length);
  await page.run('DRIFTLINE.onlineHooks.leave?.(); return 1');
  if (page.errors.length) console.log('errors', page.errors);
};
