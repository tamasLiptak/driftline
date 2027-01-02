// Developer tool: what the light under the cars costs, on every graphics tier: time of the graphics card for its one draw call at 1920x1080 on a
// wet road at night, eight cars with it close before the camera, beside the time for the whole frame. Also whether switching it on holds up a frame.
// Usage: node dev/play.mjs --script=dev/underglow-cost.mjs [--tiers=low,high]   (dev server needed, about a minute; nothing else may use the
// graphics card)
const FRAMES = 90, WARM = 15;
export default async (page) => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await page.run(`DRIFTLINE.build('kaido86', { underglow: 0 }); return 1`);
  for (const tier of (process.argv.find((a) => a.startsWith('--tiers='))?.slice(8) ?? 'low,medium,high,ultra').split(',')) {
    await page.run(`DRIFTLINE.graphics('${tier}'); return 1`); await page.start({ carId: 'kaido86', time: 'night', weather: 'rain' });
    const out = await page.run(`const d = DRIFTLINE, u = d.carGlow.under, c = d.cars[0], gl = d.renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), put = u.put, one = new Uint8Array(4);
      if (!timer) throw new Error('no timer of the graphics card');
      d.hold(); d.sim(0.5); d.camera('chase');
      const cars = Array.from({ length: 8 }, (_, i) => { const a = (i % 2 ? -1 : 1) * 1.6, b = (i >> 1) * 5.5, pos = {}; for (const k of ['x', 'y', 'z']) pos[k] = c.pos[k] + c.left[k] * a + c.forward[k] * b; return { pos, left: c.left, up: c.up, forward: c.forward }; });
      const rest = () => new Promise((r) => setTimeout(r, 0)), watch = () => { const a = performance.now(); d.sim(0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return performance.now() - a; };
      const light = (on) => { u.put = on ? (car, place) => { for (const o of cars) put(o, { ...place, under: 3 }); } : () => {}; };
      // Switching: the frame before, with a pause before each as in the game.
      light(false); for (let i = 0; i < 20; i++) { watch(); await rest(); }
      const before = []; for (let i = 0; i < 5; i++) { before.push(watch()); await rest(); }
      light(true); const first = watch(), seen = u.count, queries = { light: [], frame: [] };
      // One draw call, then whole frames; asked for when the graphics card has long finished them.
      const time = (list) => { const q = gl.createQuery(); list.push(q); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); };
      u.mesh.onBeforeRender = () => time(queries.light); u.mesh.onAfterRender = () => gl.endQuery(timer.TIME_ELAPSED_EXT);
      for (let i = 0; i < ${FRAMES}; i++) { d.sim(0); await rest(); }
      u.mesh.onBeforeRender = u.mesh.onAfterRender = () => {};
      for (let i = 0; i < ${FRAMES}; i++) { time(queries.frame); d.sim(0); gl.endQuery(timer.TIME_ELAPSED_EXT); await rest(); }
      watch(); await new Promise((r) => setTimeout(r, 200));
      const ms = (list) => list.slice(${WARM}).filter((q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)).map((q) => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      u.put = put;
      return { light: ms(queries.light), frame: ms(queries.frame), before, first, seen, size: d.renderer.domElement.width + 'x' + d.renderer.domElement.height }`);
    const at = (list, q) => list.slice().sort((a, b) => a - b)[Math.floor(list.length * q)] ?? NaN, f = (v) => v.toFixed(2);
    console.log(tier.padEnd(6), out.size, `| light of ${out.seen} cars: ${f(at(out.light, 0.5))} ms median, ${f(at(out.light, 0.95))} p95 (${out.light.length} frames) | whole frame ${f(at(out.frame, 0.5))} | switched on: ${f(out.first)} ms, frames before: ${out.before.map(f).join(' ')}`);
  }
};
