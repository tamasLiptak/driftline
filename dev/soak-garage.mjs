// Developer tool: hangs and memory in the garage. Opens the bonnet, changes the car and starts races at bad moments, over and over.
// Usage: node dev/play.mjs --script=dev/soak-garage.mjs   (about a minute). From round 2 on the counts must stay the same.
const CARS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];
export default async (page) => {
  await page.run(`window.__g = { max: 0, last: performance.now(), n: 0 }; const f = (t) => { const d = t - __g.last; __g.last = t; __g.n++; if (d > __g.max) __g.max = d; requestAnimationFrame(f); }; requestAnimationFrame(f);
    window.__btn = (row, k) => { const all = [...document.querySelectorAll('button')]; const r = [...document.querySelectorAll('*')].filter((e) => e.children.length && e.textContent.trim().startsWith(row) && e.querySelectorAll('button').length === 2).pop(); r?.querySelectorAll('button')[k]?.click(); return !!r; };
    window.__tab = (t) => { const b = [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === t); b.forEach((x) => x.click()); return b.length; };`);
  const gap = async () => page.run('const m = Math.round(__g.max); __g.max = 0; return m');
  const count = async () => { await page.send('HeapProfiler.collectGarbage'); return page.run(`const i = DRIFTLINE.renderer.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, heapMB: +(performance.memory.usedJSHeapSize / 1e6).toFixed(1), dom: document.querySelectorAll('*').length }`); };
  const t0 = Date.now();
  await page.run(`DRIFTLINE.menu.show('garage')`); await page.wait(2500);
  console.log('tabs', await page.run(`return __tab('Parts')`), 'turbo row', await page.run(`return __btn('Turbo', 1)`), 'focus', await page.run(`return DRIFTLINE.showroom.focused + ' screen ' + DRIFTLINE.menu.screen`));
  const waits = [0, 60, 200, 500, 1200];
  for (let round = 0; round < 6 && Date.now() - t0 < 60000; round++) {
    const g = { car: 0, leave: 0, start: 0, back: 0 };
    for (const w of waits) {
      const car = CARS[(round + w / 20 | 0) % 3];
      await page.run(`DRIFTLINE.menu.show('garage'); __tab('Parts'); __btn('Turbo', 1); DRIFTLINE.showroom.focus('engine')`); await page.wait(w); await gap();
      await page.run(`DRIFTLINE.showroom.show('${car}', 1)`); await page.wait(200); g.car = Math.max(g.car, await gap());
      await page.run(`DRIFTLINE.showroom.focus('overview')`); await page.wait(100); g.leave = Math.max(g.leave, await gap());
      await page.run(`DRIFTLINE.showroom.focus('engine')`); await page.wait(w);
      await gap(); const s = Date.now(); await page.start({ carId: car }); await page.wait(300); g.start = Math.max(g.start, await gap());
      const run = await page.run(`return DRIFTLINE.info().state`); if (run !== 'run' && run !== 'countdown') g.state = run;
      await page.run(`DRIFTLINE.menu.show('garage')`); await page.wait(150); g.back = Math.max(g.back, await gap());
    }
    await page.wait(800);
    console.log(`round ${round} ${Math.round((Date.now() - t0) / 1000)}s longest gap ms`, JSON.stringify(g), JSON.stringify(await count()));
  }
};
