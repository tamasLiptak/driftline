// Developer tool: what high traffic costs on the expressway: time per frame (two physics steps, drawing, waiting for the graphics card) at 1920x1080,
// medium against high traffic on a graphics tier, at night, at the same places.
// Usage: node dev/play.mjs --script=dev/traffic-cost.mjs [--tiers=low,high]   (dev server needed, about 40 s per tier, without --tiers Medium and Ultra; only the difference counts, the wait makes every frame longer; nothing else may use the graphics card)
const SPOTS = [900, 3400, 8800], FRAMES = 50, WARM = 15;
export default async (page) => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (const tier of (process.argv.find((a) => a.startsWith('--tiers='))?.slice(8) ?? 'medium,ultra').split(',')) {
    const sum = { medium: [], high: [] }, cars = { medium: [], high: [] };
    await page.run(`DRIFTLINE.graphics('${tier}'); return 1`); await page.start({ trackId: 'akagane-expressway', time: 'night' }); await page.run('DRIFTLINE.hold(); return 1');
    for (const round of [0, 1]) for (const traffic of round ? ['high', 'medium'] : ['medium', 'high']) {
      const out = await page.run(`const d = DRIFTLINE, t = d.track, c = d.cars[0], gl = d.renderer.getContext(), one = new Uint8Array(4), times = [], cars = [];
        const put = (s) => { const q = t.pointAt(t.over(s), {}), a = Math.atan2(q.tx, q.tz), l = -t.def.width / 2; c.pos.x = q.x + q.nx * l; c.pos.z = q.z + q.nz * l; c.pos.y = t.heightAt(c.pos.x, c.pos.z) + 0.5;
          c.vel.x = q.tx * 25; c.vel.z = q.tz * 25; c.vel.y = 0; Object.assign(c.quat, { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }); };
        for (const s of ${JSON.stringify(SPOTS)}) { put(s); d.traffic.setLevel('${traffic}'); d.traffic.reset(c.pos.x, c.pos.z);
          for (let k = 0; k < ${FRAMES}; k++) { put(s + k * 25 / 60); const a = performance.now(); d.sim(1 / 60); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); if (k >= ${WARM}) times.push(performance.now() - a); }
          cars.push(d.traffic.list.length); await new Promise((r) => setTimeout(r, 0)); }
        return { times, cars, size: d.renderer.domElement.width + 'x' + d.renderer.domElement.height }`);
      sum[traffic].push(...out.times); cars[traffic].push(...out.cars); sum.size = out.size;
    }
    const at = (list, q) => list.slice().sort((a, b) => a - b)[Math.floor(list.length * q)].toFixed(1), mean = (l) => (l.reduce((a, b) => a + b, 0) / l.length).toFixed(0);
    console.log(tier.padEnd(6), sum.size, ...['medium', 'high'].map((t) => `| ${t}: ${mean(cars[t])} vehicles, median ${at(sum[t], 0.5)} p95 ${at(sum[t], 0.95)} ms`));
  }
};
