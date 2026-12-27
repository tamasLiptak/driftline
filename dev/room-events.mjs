// Developer tool: road events, things knocked over, a blackout and a change of cars at a pump, in the running game against another player.
// A player in Node opens a stormy room on the expressway, the page joins it; then both are compared.
// Usage: node dev/play.mjs --script=dev/room-events.mjs   (local room server, about a minute)
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(process.cwd() + '/').href, load = (f) => import(root + f);
const { createNetClient } = await load('js/net/client.js'), { createDay } = await load('js/world/expressway/day.js'), { defaultBuild } = await load('js/car/build.js');
const { buildTrack } = await load('js/track/buildTrack.js'), { TRACK_DEFS } = await load('js/track/trackDefs.js'), { driver } = await load('tests/helpers/roomDrive.mjs');
export default async (page) => {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), net = createNetClient({ url: 'ws://localhost:5174/net' });
  await net.connect?.(); const { code } = await net.create({ name: 'Node', car: 'kaido86', look: defaultBuild('kaido86'), track: track.def.id, time: 'night', weather: 'storm' });
  const p = driver(track, net, { events: true, s: 300, lat: 1.75, v: 0 }); p.enter();
  let last = performance.now(), acc = 0; const timer = setInterval(() => { const n = performance.now(); acc = Math.min(500, acc + n - last); last = n; for (; acc >= 1000 / 60; acc -= 1000 / 60) p.frame(n / 1000); }, 8);
  const day = createDay({ time: net.time, weather: net.weather }); day.clock = { seed: net.seed, age: () => net.age() }; day.start();
  await page.run(`await DRIFTLINE.onlineHooks.join({ code: '${code}', name: 'Page' }); await DRIFTLINE.onlineHooks.drive()`); await page.wait(2000);
  await page.run('window.__g = []; let l = performance.now(); const f = (t) => { __g.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); return 1');
  const put = (s, lat, v) => page.run(`const t = DRIFTLINE.track, q = t.pointAt(t.over(${s}), {}), c = DRIFTLINE.cars[0], a = Math.atan2(q.tx, q.tz); c.pos.x = q.x + q.nx * ${lat}; c.pos.z = q.z + q.nz * ${lat}; c.pos.y = t.heightAt(c.pos.x, c.pos.z) + 0.5; c.vel.x = q.tx * ${v}; c.vel.y = 0; c.vel.z = q.tz * ${v}; Object.assign(c.quat, { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }); return 1`);
  const works = () => page.run('return DRIFTLINE.works.list.map((e) => ({ id: e.id, kind: e.kind, job: e.job, s0: e.s0, s2: e.s2, things: e.things.map((o) => [o.x, o.z, o.uy, o.turns ?? 0, o.state]) }))');
  const list = p.works.room.planOf(Math.floor(net.age() / 300)).filter((e) => e.spot.s < track.length); let shown = 0;
  for (const { id, spot } of list) {
    p.jump(track.over(spot.s - 140)); await put(spot.s - 45, 0, 5); await page.wait(900);
    const e = p.works.list.find((x) => x.id === id); if (!e) { console.log('missing in Node', id); continue; }
    const there = (await works()).find((x) => x.id === id); shown++;
    console.log(e.kind, e.job, 'the same:', !!there && there.job === e.job && there.s2 === e.s2 && there.things.length === e.things.length);
    await put(spot.s - 40, e.side * 6.9, 22); await page.wait(5500);
    const now = (await works()).find((x) => x.id === id), far = now ? Math.max(...now.things.map(([x, z], i) => Math.hypot(x - e.things[i].x, z - e.things[i].z))) : NaN;
    console.log('  knocked over', now?.things.filter((o) => o[3] > 0).length, 'here', e.things.filter((o) => o.turns > 0).length, 'there, apart at most', far.toFixed(3), 'm');
  }
  for (let k = 0; k < 50 && !day.special.hits; k++) { await page.wait(1000); day.step(1); }
  await page.wait(500); day.step(0.5); const out = await page.run('const { special: s } = DRIFTLINE.world.day; return { hits: s.hits, x: s.out.x, z: s.out.z, r: s.out.r, left: s.out.left }'); console.log('blackout page', JSON.stringify(out), 'other', JSON.stringify({ hits: day.special.hits, r: day.special.out.r, left: day.special.out.left }));
  const { stationAt } = await load('js/track/stations.js'), { pumpAt } = await load('js/track/stations.js').then((m) => (m.pumpAt ? m : load('js/game/pumpStop.js'))), st = track.stations.find((s) => s.at < track.length);
  let spot = null; for (let u = -30; u < 30 && !spot; u += 0.5) for (let l = 8; l < 30 && !spot; l += 0.5) spot = pumpAt(u, l);
  const q = stationAt(track, st, spot.u, spot.l), before = await page.run('return DRIFTLINE.cars[0].spec.id');
  await page.run(`const c = DRIFTLINE.cars[0], t = DRIFTLINE.track; c.pos.x = ${q.x}; c.pos.z = ${q.z}; c.pos.y = t.heightAt(${q.x}, ${q.z}) + 0.5; c.vel.x = c.vel.y = c.vel.z = 0; Object.assign(c.quat, { x: 0, y: Math.sin(${q.yaw} / 2), z: 0, w: Math.cos(${q.yaw} / 2) }); return 1`); await page.wait(2500);
  const ready = await page.run('return { spot: !!DRIFTLINE.pump.spot, ready: DRIFTLINE.pump.ready }'); await page.run('DRIFTLINE.pump.show(DRIFTLINE.cars[0].spec.id); await DRIFTLINE.switchCar(DRIFTLINE.pump.chosen); return 1'); await page.wait(1500);
  const after = await page.run('return DRIFTLINE.cars[0].spec.id + " " + DRIFTLINE.info().state'), other = [...net.players.values()].find((x) => x.id !== net.id);
  console.log('pump', JSON.stringify(ready), before, '->', after, ', the other sees', other?.car);
  const g = await page.run('const g = __g.slice(2).sort((a, b) => a - b); return { frames: g.length, median: +g[g.length >> 1].toFixed(1), p95: +g[g.length * 0.95 | 0].toFixed(1), max: Math.round(g.at(-1)) }'); console.log('frames', JSON.stringify(g), 'events seen', shown);
  clearInterval(timer); net.leave(); await page.wait(500);
};
