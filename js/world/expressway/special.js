// Weather that happens only now and then on the expressway: a bank of fog over the bay in the morning, a sea of clouds around the mountains, a heavy sea at the bridge in a storm, a
// strike of lightning that takes the power from a quarter of the city. Pure logic with its own clocks, moved by day.js; what it looks like:
// js/world/haze.js (fog), breakers.js (sea), power.js and bolt.js (power). Spec: docs/superpowers/specs/2026-12-25-living-expressway-design.md

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** Where the fog lies: middle and half width in m, thickest in the middle (1/m), from the sea up to `top`. The towers of the bridge end at 138 m. */
export const BANK = Object.freeze({ x: 1780, z: -260, rx: 900, rz: 640, density: 0.0165, top: 50, low: -9 });
/** Chance of fog in a morning: after rain in the night, after a dry one, while it rains. */
const FOG = { wet: 0.9, dry: 0.6, rain: 0.25 };
/** Hours: decided, comes up, goes with the sun. */
const HOURS = { ask: 3.4, up: [4.1, 5.3], gone: [7.5, 9] };
/** Seconds: the fog moves, the sea gets up, the swell dies down, spray wets the bridge and the bridge dries. */
const FOG_MOVES = 32, SEA_RISES = 24, SEA_FALLS = 80, WETS = 35, DRIES = 90;

/** The sea of clouds: between these heights (m), density (1/m). Below it one drives under a grey roof, the pass and the summit look out. */
export const CLOUDS = Object.freeze({ low: 168, top: 226, density: 0.03 });
/** Storm clouds that swallow the peaks around the summit. */
export const THUNDER = Object.freeze({ low: 508, top: 660, density: 0.011 });
/** Its chance in a morning, hours, seconds it takes. */
const CLOUDY = { chance: 0.6, up: [3.8, 5], gone: [8.6, 10], moves: 40 };

/** m: how much of the city goes dark at a strike. */
export const QUARTER = 560;
/** Seconds: flicker, darkness, between two parts that come back. m of each part. */
/** In a room: s from the beginning of a storm to its first strike into the city, s between two; how strong the storm is by then. */
const BOLTS = { first: [25, 90], next: [150, 300], storm: 0.55 };
const FLICKER = 0.85, DARK = [17, 25], NEXT = [1.8, 4.4], PART = [40, 95], LAST = -90;

/** @param {{ random?: () => number, chance?: () => number }} [o] chance: what the way of a dark quarter is drawn from (in a room apart from the weather, which is the same for everyone) */
export function createSpecial({ random = Math.random, chance = random } = {}) {
  const between = ([a, b]) => a + (b - a) * chance();
  let asked = false, morning = false, sea = false, forced = null, hold = 0, t = 0, next = 0, wantRadius = 0, quiet = null;
  const s = {
    /** False in a room without a clock of its own: nothing of this happens there. */
    on: true,
    /** In a room the strikes into the city belong to its clock, not to the flashes of one player: how many there have been; aim(u, v): the place for two numbers 0..1. */
    shared: false, hits: 0, aim: (u, v) => ({ x: u, z: v }),
    /** 0..1: fog over the bay; the sea at the bridge; how wet its spray keeps the road there. */
    fog: 0, waves: 0, spray: 0, /** 0..1: a sea of clouds lies around the mountains; storm clouds hang over the summit (never both). */ clouds: 0, thunder: 0,
    /** The dark quarter: middle, m around it that are dark (0: none), what is left of the power there 0..1. */
    out: { x: 0, z: 0, r: 0, left: 1 },
    /** A run begins. */
    start(now) { asked = false; forced = null; hold = 0; quiet = null; s.fog = s.waves = s.spray = s.clouds = s.thunder = 0; end(); if (!s.on) return; ask(now); s.fog = fogAt(now); s.clouds = cloudsAt(now); s.thunder = s.clouds > 0 ? 0 : now.weather.storm; s.waves = now.weather.storm >= 1 ? 1 : 0; s.spray = s.waves; },
    /** @param {{ hour: number, weather: object, running: boolean }} now weather: weather.js; running: the clock goes on @returns {boolean} whether something has changed */
    step(dt, now) {
      if (!s.on || !(dt > 0)) return false;
      const { fog, waves, spray, clouds, thunder } = s, { r, left } = s.out;
      if (now.running) ask(now);
      if (forced && (hold -= dt) <= 0) forced = null;
      const toward = (x, to, up, down) => (to > x ? Math.min(to, x + dt / up) : Math.max(to, x - dt / down));
      s.fog = toward(s.fog, fogAt(now), FOG_MOVES, FOG_MOVES);
      s.clouds = toward(s.clouds, cloudsAt(now), CLOUDY.moves, CLOUDY.moves); s.thunder = toward(s.thunder, s.clouds > 0 ? 0 : now.weather.storm, 20, 20);
      s.waves = toward(s.waves, forced === 'waves' ? 1 : smooth(now.weather.storm, 0.45, 1), SEA_RISES, SEA_FALLS);
      s.spray = toward(s.spray, s.waves > 0.55 ? 1 : 0, WETS, DRIES);
      if (s.shared) bolts(dt, now.weather.storm);
      power(dt);
      return s.fog !== fog || s.clouds !== clouds || s.thunder !== thunder || s.waves !== waves || s.spray !== spray || s.out.r !== r || s.out.left !== left;
    },
    /** s since the last strike into the city. */
    get since() { return s.out.r ? t : Infinity; },
    /** Lightning has hit the city at x, z. */
    strike(x, z, r = QUARTER) { Object.assign(s.out, { x, z, r, left: 1 }); wantRadius = r; t = 0; next = FLICKER + between(DARK); },
    /** Fog, waves or the sea of clouds now, for so many seconds (to look at them). */
    force(what, seconds = 120) { forced = what; hold = seconds; },
  };
  const end = () => { s.out.r = 0; s.out.left = 1; };
  /** Once every morning it is decided whether there will be fog. */
  function ask({ hour, weather }) {
    const early = hour >= HOURS.ask && hour < 10;
    if (!early) asked = false;
    else if (!asked) { asked = true; const { film, cover } = weather.water; morning = random() < (weather.rain > 0.1 ? FOG.rain : film * cover > 0.08 ? FOG.wet : FOG.dry); sea = random() < CLOUDY.chance; }
    if (!early) morning = false;
    if (hour >= 10.2 && hour < 24) sea = false;
  }
  function cloudsAt({ hour, weather, running }) {
    if (forced === 'clouds') return 1;
    if (!sea || !running) return 0;
    return smooth(hour, ...CLOUDY.up) * (1 - smooth(hour, ...CLOUDY.gone)) * (1 - smooth(weather.wind, 0.4, 0.75)) * (1 - smooth(weather.rain, 0.1, 0.5));
  }
  function fogAt({ hour, weather, running }) {
    if (forced === 'fog') return 1;
    if (!morning || !running) return 0;
    return smooth(hour, ...HOURS.up) * (1 - smooth(hour, ...HOURS.gone)) * (1 - smooth(weather.wind, 0.35, 0.7)) * (1 - 0.8 * smooth(weather.rain, 0.2, 0.7));
  }
  function bolts(dt, storm) {
    if (storm <= BOLTS.storm) { quiet = null; return; }
    quiet = (quiet ?? between(BOLTS.first)) - dt;
    if (quiet > 0 || s.out.r) return;
    quiet = between(BOLTS.next); const u = chance(), p = s.aim(u, chance()); s.strike(p.x, p.z); s.hits++;
  }
  function power(dt) {
    const { out } = s;
    if (out.r === 0) return;
    t += dt;
    // The lamps fight for a moment, then they are out.
    out.left = t < 0.12 ? 0.08 : t < 0.3 ? 0.75 : t < 0.42 ? 0.1 : t < 0.7 ? 0.45 : t < FLICKER ? 0.12 : 0;
    if (t < next) return;
    // Block after block, from the edge to the place of the strike.
    next = t + between(NEXT); wantRadius -= between(PART); out.r = wantRadius;
    if (out.r <= LAST) end();
    else if (out.r === 0) out.r = -1e-3;
  }
  return s;
}

/** The layer of cloud for haze.js: the sea of clouds, or in a storm the clouds over the summit for an eye that is up there (0..1). */
export function deckOf(clouds, thunder, out = {}) {
  const o = thunder > 0 ? THUNDER : CLOUDS; out.low = o.low; out.top = o.top; out.density = o.density * (thunder > 0 ? thunder : smooth(clouds, 0, 0.7));
  return out;
}

/** Density and top of the fog for haze.js. It rises out of the sea and sinks back into it: for a while the road runs above it. */
export function bankOf(fog, out = {}) {
  out.x = BANK.x; out.z = BANK.z; out.rx = BANK.rx; out.rz = BANK.rz;
  out.density = BANK.density * smooth(fog, 0, 0.45); out.top = BANK.low + (BANK.top - BANK.low) * smooth(fog, 0.05, 0.95);
  return out;
}
