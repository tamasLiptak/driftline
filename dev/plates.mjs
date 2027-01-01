// Developer tool: the pictures behind the menu, one per track, time and weather (js/menu/plate.js), into textures/menu/.
// Usage: node dev/play.mjs --script=dev/plates.mjs   (about ten minutes for all). Once a track, a mood or the weather looks different.
//   NEW=1   only those that are missing
//   ONLY=hagane-harbor TIMES=dusk,night WEATHERS=clear,rain   only some; the others stay as they are
// The car of the pictures is the Kaido (its shadow and its lamps are in them, the car itself is not).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { TIMES, WEATHERS } from '../js/world/conditions.js';

const list = (name, all) => (process.env[name] ? process.env[name].split(',') : all);
export default async (page) => {
  const out = new URL('../textures/menu/', import.meta.url), notes = new URL('plates.json', out);
  mkdirSync(out, { recursive: true });
  const all = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {};
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.run(`DRIFTLINE.graphics('ultra'); DRIFTLINE.save.set({ dayRuns: false })`);
  let sum = 0;
  for (const trackId of list('ONLY', ['kurogane-pass', 'hagane-harbor', 'akagane-expressway'])) for (const time of list('TIMES', TIMES)) for (const weather of list('WEATHERS', WEATHERS)) {
    if (process.env.NEW && all[`${trackId}_${time}_${weather}`]) continue;
    const t0 = Date.now(), at = () => Math.round((Date.now() - t0) / 1000), key = `${trackId}_${time}_${weather}`;
    await page.run(`DRIFTLINE.start({ trackId: '${trackId}', carId: 'kaido86', time: '${time}', weather: '${weather}' })`);
    const built = at(); await page.wait(2500); // photo surfaces, still shadows
    await page.run(`DRIFTLINE.menu.show('title'); DRIFTLINE.menu.show('home')`);
    await page.until(`DRIFTLINE.attract.parked`);
    await page.wait(1200);
    const { note, webp } = await page.run(`return (await import('/dev/plateShot.js')).shootPlate()`);
    const data = Buffer.from(webp, 'base64');
    all[key] = note; sum += data.length;
    writeFileSync(new URL(`${key}.webp`, out), data);
    writeFileSync(notes, `{\n${Object.keys(all).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(all[k])}`).join(',\n')}\n}\n`);
    console.log(key, `${Math.round(data.length / 1024)} KB`, `built ${built} s, done ${at()} s`);
  }
  console.log(`${(sum / 1e6).toFixed(1)} MB`);
};
