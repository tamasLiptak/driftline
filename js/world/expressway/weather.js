// The weather over the expressway: it goes from one state only to a neighbouring one (clear, cloudy, drizzle, rain, storm), by chance, but the hour
// says which way is likely. Fair days, clouds in the evening, storms in the night and the early morning, then it clears up.
// A change takes its time: clouds and wind come first, then the rain, then the wet road; the road dries last, in patches (js/track/water.js).
// Spec: docs/superpowers/specs/2026-12-25-living-expressway-design.md
import { WEATHERS } from '../conditions.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, k) => a + (b - a) * k;
const smooth = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** Seconds a state lasts, without the change to the next one. */
const STAY = { clear: [90, 200], cloudy: [45, 110], drizzle: [45, 95], rain: [60, 130], storm: [80, 150] };
/** Seconds without rain after which clouds always bring some: in the evening and at night, and by day; drawn anew for every dry spell. */
const DRY = { late: [60, 280], day: [420, 900] };
/** Seconds it stays dry at least after a rain (the times of DRY begin after them), and seconds of rain after which it only eases off. */
const REST = [480, 900], ENOUGH = 420;
/** Seconds a change takes. */
const TURN = [55, 95];
/** Chance to get worse (else it gets better) by the time of day, for cloudy, drizzle and rain. Clear can only cloud over, a storm only ease off. */
const WORSE = [
  { from: 4.8, cloudy: 0.12, drizzle: 0.1, rain: 0.08 },   // morning: it clears up
  { from: 9, cloudy: 0.2, drizzle: 0.12, rain: 0.04 },     // day
  { from: 15, cloudy: 0.45, drizzle: 0.35, rain: 0.15 },   // evening
  { from: 19.5, cloudy: 0.6, drizzle: 0.85, rain: 0.9 }, // night: rain is rare, but then often a storm
];
export function worse(weather, hour) {
  if (weather === 'clear') return 1;
  if (weather === 'storm') return 0;
  let row = WORSE[WORSE.length - 1];
  for (const r of WORSE) if (hour >= r.from) row = r;
  return row[weather];
}

/** Film on the road under steady rain: the wet of the approved looks (moods.js). The first drops already leave dark patches. */
const FILM = (rain) => (!(rain > 0) ? 0 : rain <= 0.35 ? 0.45 + rain / 0.35 * 0.15 : Math.min(1, 0.6 + (rain - 0.35) / 0.45 * 0.4));
/** Seconds: a dry road under rain, a full film running off, the last patches drying, puddles filling and emptying. */
const WETS = 32, RUNS_OFF = 100, COVERS = 28, DRIES = 100, FILLS = 60, EMPTIES = 130;
/** Film that is left when the road begins to dry in patches. */
const THIN = 0.5;

/**
 * @param {{ weather?: string, rainOf: (weather: string) => number, windOf: (weather: string) => number, random?: () => number }} o rain and wind of a steady weather, 0..1
 * @returns {{ from: string, to: string, sky: number, rain: number, wind: number, storm: number, water: { film: number, cover: number, pools: number },
 *   start(): void, turn(to: string, seconds?: number): void, step(dt: number, hour: number): void }}
 *   sky: 0..1 on the way from `from` to `to`; storm: share of a full storm; water: js/track/water.js, pools 0..1: how full the puddles are; the object stays the same
 */
export function createWeather({ weather = 'clear', rainOf, windOf, random = Math.random }) {
  const overdue = (hour) => { const [a, b] = hour >= 15 || hour < 4.8 ? DRY.late : DRY.day; return rest + a + (b - a) * patience; };
  const between = ([a, b]) => a + (b - a) * random();
  let left = 0, t = 0, long = 0, dry = 0, wet = 0, rest = 0, patience = 0;
  const w = {
    from: weather, to: weather, sky: 0, rain: 0, wind: 0, storm: 0, water: { film: 0, cover: 0, pools: 0 },
    /** Back to the chosen weather, as if it had been like that for long. The first change does not keep one waiting. */
    start() {
      w.from = w.to = weather; t = long = dry = wet = rest = 0; patience = random(); left = 25 + 30 * random(); show();
      const { water } = w; water.film = FILM(w.rain); water.cover = water.film > 0 ? 1 : 0; water.pools = w.rain > 0.55 ? 1 : 0;
    },
    /** Begin a change now. */
    turn(to, seconds = between(TURN)) { w.from = w.to; w.to = to; t = 0; long = Math.max(0.01, seconds); show(); },
    step(dt, hour) {
      if (!(dt > 0)) return;
      if (w.rain > 0) { if (dry > 0) { patience = random(); rest = between(REST); } dry = 0; wet += dt; } else { dry += dt; wet = 0; }
      if (w.to === 'clear' && dry > overdue(hour)) left = Math.min(left, 20); // then a clear sky does not last either
      if (long > 0) { t += dt; if (t >= long) { w.from = w.to; long = t = 0; left = between(STAY[w.to]); } } else if ((left -= dt) <= 0) {
        const i = WEATHERS.indexOf(w.to), cloudy = w.to === 'cloudy', eases = cloudy ? dry < rest : wet > ENOUGH && w.to !== 'clear', chance = random();
        w.turn(WEATHERS[i + (!eases && (chance < worse(w.to, hour) || (cloudy && dry > overdue(hour))) ? 1 : -1)]);
      }
      show(); flow(dt);
    },
  };
  function show() {
    const k = long > 0 ? t / long : 0, a = rainOf(w.from), b = rainOf(w.to);
    w.sky = Math.min(1, k / 0.9); w.wind = mix(windOf(w.from), windOf(w.to), smooth(k, 0, 0.6));
    w.rain = mix(a, b, b > a ? smooth(k, 0.4, 1) : smooth(k, 0, 0.6));
    w.storm = mix(w.from === 'storm' ? 1 : 0, w.to === 'storm' ? 1 : 0, w.sky);
  }
  function flow(dt) {
    const { water } = w, full = FILM(w.rain);
    if (full > water.film) water.film = Math.min(full, water.film + dt / WETS);
    else water.film = Math.max(full, Math.min(water.film, Math.max(THIN, water.film - dt / RUNS_OFF)));
    if (w.rain > 0) water.cover = Math.min(1, water.cover + dt / COVERS);
    else if (water.film <= THIN) { water.cover = Math.max(0, water.cover - dt / DRIES); water.film = Math.min(water.film, THIN * Math.min(1, water.cover * 5)); }
    water.pools = w.rain > 0.55 ? Math.min(1, water.pools + dt / FILLS) : Math.max(0, water.pools - dt / EMPTIES);
  }
  w.start();
  return w;
}
