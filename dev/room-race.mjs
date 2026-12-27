// Developer tool: a race on the expressway in the running game, with traffic, against players in Node: free grid, GO, finish, table; then hangs and
// memory while seven others drive in the same traffic, leave and come back.
// Usage: node dev/play.mjs --script=dev/room-race.mjs   (local room server, about a minute and a half). The counts of 'all gone' must stay about the same.
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const root = pathToFileURL(process.cwd() + '/').href, load = (f) => import(root + f);
const { createNetClient } = await load('js/net/client.js'), { defaultBuild } = await load('js/car/build.js'), { gridSpot, GRID_FREE } = await load('js/game/grid.js');
const { buildTrack } = await load('js/track/buildTrack.js'), { TRACK_DEFS } = await load('js/track/trackDefs.js'), { driver, weave } = await load('tests/helpers/roomDrive.mjs');
export default async (page) => {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), players = new Set(); let last = performance.now(), acc = 0;
  const timer = setInterval(() => { const n = performance.now(); acc = Math.min(200, acc + n - last); last = n; for (; acc >= 1000 / 60; acc -= 1000 / 60) for (const p of players) p.frame(n / 1000); }, 8);
  await page.run('window.__g = []; let l = performance.now(); const f = (t) => { __g.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); return 1');
  const gap = () => page.run('const g = __g.splice(0).sort((a, b) => a - b); return g.length < 9 ? "-" : `median ${g[g.length >> 1].toFixed(1)} p95 ${g[g.length * 0.95 | 0].toFixed(1)} max ${Math.round(g.at(-1))} ms`');
  const count = async () => { await page.send('HeapProfiler.collectGarbage'); return page.run(`const i = DRIFTLINE.renderer.info; return [DRIFTLINE.info().state, 'cars', DRIFTLINE.traffic.list.length, 'geo', i.memory.geometries, 'tex', i.memory.textures, 'prog', i.programs.length, 'heapMB', (performance.memory.usedJSHeapSize / 1e6).toFixed(1)].join(' ')`); };
  const { code } = await page.run(`return DRIFTLINE.onlineHooks.create({ name: 'Host', trackId: 'akagane-expressway' })`); await page.run('await DRIFTLINE.onlineHooks.drive()'); await page.wait(1500);
  const enter = async (i, s, lat, v) => { const net = createNetClient({ url: 'ws://localhost:5174/net?room=' + code }); await net.join({ code, name: 'Node' + i, car: 'kaido86', look: defaultBuild('kaido86') }); const p = driver(track, net, { events: true, s, lat, v, drive: weave(v) }); p.enter(); players.add(p); return p; };
  const p = await enter(0, 9000, 1.75, 30); await page.wait(1000);
  // --- the race
  await page.run('DRIFTLINE.onlineHooks.toggleRace(); return 1'); await page.wait(400);
  const { slots } = p.net.race, spot = gridSpot(track, slots.indexOf(p.net.id), slots.length).pos, q = track.project(spot.x, spot.z); p.sim.room.hold({ at: track.project(...Object.values(gridSpot(track, 0, slots.length).pos).filter((_, i) => i !== 1)).dist, ...GRID_FREE, until: (p.net.race.go - p.net.born) / 1000 + GRID_FREE.after }); p.drive = null; p.v = 0; p.lat = q.lateral; p.jump(q.dist); p.hits.length = 0;
  const near = () => page.run('return DRIFTLINE.traffic.list.filter((o) => Math.abs(o.rel) < 200).length'); let most = 0; await page.wait(600); await gap();
  for (let k = 0; k < 7; k++) { most = Math.max(most, await near()); await page.wait(500); }
  console.log('on the grid', JSON.stringify(await page.run('const c = DRIFTLINE.cars[0].pos, t = DRIFTLINE.track, at = (o) => { const p = t.project(o.x, o.z); return [+p.dist.toFixed(1), +p.lateral.toFixed(1)]; }; const f = DRIFTLINE.online().cars ?? null; return { own: at(c), others: f, crowd: DRIFTLINE.traffic.room.crowd.map((o) => [o.id, +o.s.toFixed(1), +o.lat.toFixed(1), o.live]) }')), 'there', p.s.toFixed(1), p.lat.toFixed(1), JSON.stringify(slots), 'own id', p.net.id);
  const grid = await page.shot(); writeFileSync((process.env.TEMP ?? '.') + '/race-grid.png', Buffer.isBuffer(grid) ? grid : Buffer.from(String(grid).replace(/^data:[^,]*,/, ''), 'base64'));
  while (p.net.race.go - p.net.serverNow() > -300) await page.wait(100);
  p.drive = weave(40); await page.wait(6000); const info = await page.run('return DRIFTLINE.online().race');
  console.log('grid: vehicles within 200 m', most, '; after GO', JSON.stringify({ on: info.on, launched: info.launched }), 'vehicles', await page.run('return DRIFTLINE.traffic.list.length'));
  // The page is put before the line as if it had driven the lap.
  await page.run(`const r = DRIFTLINE.race, t = DRIFTLINE.track, put = (s) => { const o = t.pointAt(s, {}), c = DRIFTLINE.cars[0], a = Math.atan2(o.tx, o.tz); c.pos.x = o.x + o.nx * 1.75; c.pos.z = o.z + o.nz * 1.75; c.pos.y = o.y + 0.5; c.vel.x = o.tx * 30; c.vel.z = o.tz * 30; Object.assign(c.quat, { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }); };
    put(t.length - 30); await new Promise((ok) => setTimeout(ok, 2500)); r.nextCheckpoint = t.checkpoints.length - 1; put(t.length - 30); return 1`); await page.wait(2500);
  p.net.sendFinish(250.5, 1234); await page.wait(1200);
  console.log('table:', await page.run('return document.body.innerText.split("\\n").filter((s) => /Host|Node0|Race over|Next race/.test(s)).join(" | ")'), 'race', JSON.stringify(await page.run('return DRIFTLINE.online().race')));
  console.log('frames of the race', await gap()); p.net.leave(); players.clear(); await page.wait(1200);
  // --- hangs and memory
  console.log('alone    ', await count()); await gap();
  for (let r = 0; r < 1; r++) {
    const s = await page.run('return DRIFTLINE.track.ringDist(DRIFTLINE.track.project(DRIFTLINE.cars[0].pos.x, DRIFTLINE.cars[0].pos.z).dist)');
    const all = await Promise.all(Array.from({ length: 7 }, (_, i) => enter(i, track.over(s + 30 + i * 25), i % 2 ? 1.75 : -1.75, 12))); await page.wait(3000); const joining = await gap(); await page.wait(5000);
    console.log(`round ${r}: 7 others`, await count(), 'joining', joining, 'then', await gap()); for (const x of all) x.net.leave(); players.clear(); await page.wait(1500); console.log(`round ${r}: all gone`, await count()); await gap();
  }
  clearInterval(timer);
};
