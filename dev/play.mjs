// Developer tool: does the game start and draw? Every car on every graphics tier, seen from behind and from the seat, in a muted Chrome.
// Usage: node dev/play.mjs [carId ...] [--tiers=low,high] [--views=chase,cockpit] [--time=dusk] [--weather=clear] [--shots]
//   --shots   keep the pictures in dev/photos/play/ (ignored by git)
//   --script=<file.mjs>  instead of the round: run `export default async (page) => {}` on the title screen, page as in chrome.mjs
//                        (run, until, shot, errors); page.wait(ms) pauses, page.start(options) starts a run (README.md, Debugging)
// Says what went wrong and ends with code 1: page errors, a lost graphics context, a picture without content.
// Needs the dev server (npm start, or URL=http://host:port) and Chrome (or CHROME=<path>).
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CAR_IDS } from '../js/car/build.js';
import { TIERS } from '../js/world/quality.js';
import { openChrome } from './chrome.mjs';

const args = process.argv.slice(2), option = (name, or) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or;
const FLAT = 6; // spread of the brightness (0 to 255) below which a picture counts as empty

async function main() {
  const cars = args.filter((a) => !a.startsWith('--')), tiers = option('tiers', TIERS.join(',')).split(','), views = option('views', 'chase,cockpit').split(',');
  for (const id of cars) if (!CAR_IDS.includes(id)) throw new Error(`unknown car ${id}, use ${CAR_IDS.join(', ')}`);
  for (const t of tiers) if (!TIERS.includes(t)) throw new Error(`unknown tier ${t}, use ${TIERS.join(', ')}`);
  if (!cars.length) cars.push(...CAR_IDS);
  const page = await openChrome(1280, 720), problems = [];
  page.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  page.start = (o) => page.run(`DRIFTLINE.start(${JSON.stringify({ trackId: 'kurogane-pass', mode: 'arcade', time: option('time', 'dusk'), weather: option('weather', 'clear'), ...o })})`);
  try {
    await page.open(process.env.URL ?? 'http://localhost:5174/');
    await page.until(`!!window.DRIFTLINE && DRIFTLINE.info().screen === 'title'`);
    if (option('script')) await (await import(pathToFileURL(resolve(option('script'))))).default(page);
    else for (const tier of tiers) for (const carId of cars) {
      await page.run(`DRIFTLINE.graphics('${tier}')`);
      await page.start({ carId });
      const seen = [];
      for (const view of views) {
        await page.run(`DRIFTLINE.camera('${view}')`);
        await page.wait(900);
        const picture = await page.shot(), spread = await page.spread(picture);
        seen.push(`${view} ${spread}`);
        if (spread < FLAT) problems.push(`${tier} ${carId} ${view}: empty picture`);
        if (args.includes('--shots')) {
          const out = new URL('./photos/play/', import.meta.url);
          mkdirSync(out, { recursive: true });
          writeFileSync(new URL(`${tier}_${carId}_${view}.jpg`, out), picture);
        }
      }
      console.log(`${tier} ${carId}: ${seen.join(', ')}`);
    }
    if (await page.run('return DRIFTLINE.renderer.getContext().isContextLost()')) problems.push('graphics context lost');
  } finally { await page.close(); }
  problems.push(...new Set(page.errors));
  console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'ok: no page errors');
  process.exitCode = problems.length ? 1 : 0;
}

main().catch((e) => { console.error(e.message); process.exit(1); });
