// Recorded sounds (audio/*.wav, see audio/CREDITS.md). Loaded once per audio context; any that fail to
// load are simply missing, and the synthesized stand-in plays instead.

/** Recordings by key: file and what is known about them. */
export const SAMPLES = {
  // Engines at four speeds. Seamless between `loop` [start s, end s]: the files carry 20 ms more on both sides, so
  // resampling on load cannot put a click at the loop points. All loops of an engine start on the same firing phase.
  /** Four-cylinder, idling fast; heard from the engine bay. */
  fourIdle: { url: 'audio/engine-four-idle.wav', rpm: 1518.1, loop: [0.02, 1.12667] },
  /** The same engine held at a low speed. */
  fourLow: { url: 'audio/engine-four-low.wav', rpm: 2438.7, loop: [0.02, 1.88984] },
  /** A four with a double carburettor, microphone under the bonnet, pulling hard: intake and engine. */
  fourMid: { url: 'audio/engine-four-mid.wav', rpm: 4334.2, loop: [0.02, 1.15517] },
  /** The same pull further up. */
  fourHigh: { url: 'audio/engine-four-high.wav', rpm: 5623.8, loop: [0.02, 1.00154] },
  /** The same engine with a closed throttle, coasting down. */
  fourCoast: { url: 'audio/engine-four-coast.wav', rpm: 3774.6, loop: [0.02, 2.69048] },
  /** Modern cross-plane V8 at idle, close to the mufflers. */
  v8Idle: { url: 'audio/engine-v8-idle.wav', rpm: 818.9, loop: [0.02, 2.65755] },
  /** The same V8 pulling just above idle. */
  v8Low: { url: 'audio/engine-v8-low.wav', rpm: 1507.3, loop: [0.02, 0.97537] },
  /** A tuned V8 at full load on a dyno, middle speed. */
  v8Mid: { url: 'audio/engine-v8-mid.wav', rpm: 2789.7, loop: [0.02, 1.00937] },
  /** The same run further up. */
  v8High: { url: 'audio/engine-v8-high.wav', rpm: 4391.7, loop: [0.02, 1.08565] },
  /** Idle, heard from the engine bay. */
  sixIdle: { url: 'audio/engine-six-idle.wav', rpm: 757, loop: [0.02, 2.39789] },
  /** Just above idle through an open exhaust. */
  sixLow: { url: 'audio/engine-six-low.wav', rpm: 1400, loop: [0.02, 1.47714] },
  /** Pulling on a dyno at middle speed. */
  sixMid: { url: 'audio/engine-six-mid.wav', rpm: 3549.3, loop: [0.02, 2.45429] },
  /** The same pull near the top, turbo whistle filtered out. */
  sixHigh: { url: 'audio/engine-six-high.wav', rpm: 6000, loop: [0.02, 1.78] },
  /** Sporty straight six pulling hard on an airfield, microphone on the car: middle speed, and the same car further up. */
  twinMid: { url: 'audio/engine-twin-mid.wav', rpm: 3874.1, loop: [0.02, 1.10413] },
  twinHigh: { url: 'audio/engine-twin-high.wav', rpm: 5993.2, loop: [0.02, 1.40156] },
  /** Tire squeal, 3 s, squeal pitch about 474 Hz. Not seamless: play it in short overlapping grains. */
  tireSqueal: { url: 'audio/tire-squeal.wav', pitch: 474 },
  /** Second tire squeal, 1 s, squeal pitch about 531 Hz, quieter by RMS than the first (gain evens it out). */
  tireSqueal2: { url: 'audio/tire-squeal-2.wav', pitch: 531, gain: 1.27 },
  /** Wheels spinning hard on dry tarmac, 1.1 s, higher (its strongest tone is 1.45 times that of the first). */
  tireSqueal3: { url: 'audio/tire-squeal-3.wav', pitch: 688, gain: 1.03 },
  /** Tires letting go: six short chirps from corners and a start, `cuts` as below. */
  tireChirp: { url: 'audio/tire-chirp.wav', cuts: [[0, 0.4], [0.412, 0.5], [0.924, 0.4], [1.336, 0.5], [1.848, 0.4], [2.26, 0.45]] },
  /** The start of a run (js/fx/intro.js), stereo, 4.7 s: swells, a hit at `hit` s, dies away. */
  intro: { url: 'audio/intro.wav', hit: 0.918 },
  /** Nitro ignition: steam valve "pssht", 0.87 s, almost all energy above 4 kHz. */
  nitroIgnite: { url: 'audio/nitro-ignite.wav' },
  /** Nitrous oxide rushing out of a valve, 0.8 s, almost all energy above 3 kHz. */
  nitroGas: { url: 'audio/nitro-gas.wav' },
  /** Gas catching fire: a "whoomph" that swells and ends, 0.16 s; loudest `peak` s after its start. */
  nitroFlame: { url: 'audio/nitro-flame.wav', peak: 0.068 },
  /** Propane blast, 0.9 s, energy mostly below 600 Hz. */
  nitroBang: { url: 'audio/nitro-bang.wav' },
  /** Nitro end: shorter steam release "pfff", 0.6 s. Pitched down and darker it is the turbo blow-off. */
  nitroEnd: { url: 'audio/nitro-end.wav' },
  // Exhaust and turbo: several takes in one file, `cuts` = [start s, length s] of each, 12 ms of silence between them.
  /** Hard single backfires of a car on the overrun, all about equally loud over their first 30 ms. */
  exhaustBang: { url: 'audio/exhaust-bang.wav', cuts: [[0, 0.13], [0.142, 0.1], [0.254, 0.08], [0.346, 0.07], [0.428, 0.08], [0.52, 0.1], [0.632, 0.1], [0.744, 0.11]] },
  /** Short dry cracks of the same exhaust. */
  exhaustCrack: { url: 'audio/exhaust-crack.wav', cuts: [[0, 0.055], [0.067, 0.055], [0.134, 0.048], [0.194, 0.06], [0.266, 0.06], [0.338, 0.037], [0.387, 0.05], [0.449, 0.045]] },
  /** Trains of cracks of the same exhaust, to play quietly behind a bang. */
  exhaustCrackle: { url: 'audio/exhaust-crackle.wav', cuts: [[0, 0.19], [0.202, 0.25], [0.464, 0.2], [0.676, 0.12], [0.808, 0.13]] },
  /** Shots of two cars with anti-lag: sharp ones from close by with the street answering, and fat dull ones. */
  twinBang: { url: 'audio/exhaust-twin-bang.wav', cuts: [[0, 0.13], [0.142, 0.12], [0.274, 0.18], [0.466, 0.13], [0.608, 0.16], [0.78, 0.1], [0.892, 0.18], [1.084, 0.12]] },
  /** Trains of the same two, two or three shots each. */
  twinCrackle: { url: 'audio/exhaust-twin-crackle.wav', cuts: [[0, 0.3], [0.312, 0.24], [0.564, 0.26], [0.836, 0.28]] },
  /** Air chopped by single wing beats of a bird, high-passed. Played slower they are the soft body of the Raijin's flutter. */
  turboBeat: { url: 'audio/turbo-beat.wav', cuts: [[0, 0.075], [0.087, 0.075], [0.174, 0.075], [0.261, 0.075], [0.348, 0.075], [0.435, 0.075]] },
  /** Hard single beats out of a passing car, on top of the wing beats. */
  turboBeatBig: { url: 'audio/turbo-beat-big.wav', cuts: [[0, 0.031], [0.043, 0.031], [0.086, 0.031], [0.129, 0.031], [0.1721, 0.031], [0.2151, 0.031], [0.2581, 0.031], [0.3011, 0.031]] },
  /** Bright, thin beats of a turbo letting go, from another passing car: the Kaido's flutter. */
  turboBeatSmall: { url: 'audio/turbo-beat-small.wav', cuts: [[0, 0.026], [0.038, 0.026], [0.0761, 0.026], [0.1141, 0.026], [0.1521, 0.026], [0.1901, 0.026], [0.2282, 0.026], [0.2662, 0.026]] },
  /** Compressed air let out of a line, 0.33 s, even and bright: the Valkor's valve. */
  turboPhew: { url: 'audio/turbo-phew.wav' },
  /** Air brakes of a truck, 1.15 s, dying away: the Brawler's valve. */
  turboDump: { url: 'audio/turbo-dump.wav' },
  /** Handbrake recorded inside a car: ratchet pull in [start s, length s], then a softer release click. */
  handbrake: { url: 'audio/handbrake.wav', pull: [0, 0.34], release: [0.36, 0.24] },
  /** Gear lever clunk recorded inside a car, 0.39 s, low (centroid about 250 Hz). */
  shifter: { url: 'audio/shifter.wav' },
  /** Metal thud, 0.4 s, mid-heavy (400-2500 Hz); a synthesized low thump goes under it. */
  thud: { url: 'audio/thud.wav' },
  /** Low flame roar, seamless 2.5 s loop, almost all energy below 150 Hz. Optional layer under the nitro hiss. */
  fireRoar: { url: 'audio/fire-roar.wav' },
  /** Light rain, seamless 5.7 s loop; the gain brings it to the RMS of the heavy one. */
  rainLight: { url: 'audio/rain-light.wav', gain: 1.88 },
  /** Heavy rain, seamless 5 s loop. */
  rainHeavy: { url: 'audio/rain-heavy.wav' },
  /** Thunder, 3.95 s: loud in the first 1.3 s, rolls on, a second swell at 3 s. Almost nothing above 2 kHz. */
  thunder: { url: 'audio/thunder.wav' },
  /** Water splashes, 0.4-0.7 s. A car pushes more water than these: play them slower. */
  splash1: { url: 'audio/splash-1.wav' },
  splash2: { url: 'audio/splash-2.wav', gain: 1.25 },
  splash3: { url: 'audio/splash-3.wav' },
  // Nature of the pass (js/audio/nature.js). Water at 32 kHz, seamless between `loop` like the engines; birds at 22 kHz, `cuts` as above.
  /** Small waterfall from close by, 5 s; the gains bring both waters to the same RMS. */
  waterfall: { url: 'audio/waterfall.wav', gain: 1.16, loop: [0.02, 5.02] },
  /** Large waterfall in the mountains, 8 s: deep and wide (Akagane Expressway). */
  cascade: { url: 'audio/cascade.wav', gain: 0.95, loop: [0.02, 8.02], place: 'expressway' },
  /** Small quiet brook, 5 s. */
  creek: { url: 'audio/creek.wav', gain: 0.87, loop: [0.02, 5.02] },
  /** Japanese bush warbler: a long whistle and a quick turn, three songs. The gains bring all birds to the same loudness. */
  birdWarbler: { url: 'audio/bird-warbler.wav', gain: 1.19, cuts: [[0, 1.45], [1.462, 1.2], [2.674, 1.5]] },
  /** Wren: one whole song and the trill of another. */
  birdWren: { url: 'audio/bird-wren.wav', gain: 0.91, cuts: [[0, 3.95], [3.962, 1.4]] },
  /** Great tit, three double notes. */
  birdTit: { url: 'audio/bird-tit.wav', gain: 0.5, cuts: [[0, 1.48]] },
  /** Crow, one hoarse call, and four of the big ravens and crows of Sapporo. */
  birdCrow: { url: 'audio/bird-crow.wav', gain: 0.8, cuts: [[0, 0.8446], [0.8566, 0.97], [1.8386, 0.87], [2.7206, 0.6], [3.3326, 0.68]] },
  /** Black kite, two thin falling whistles. */
  birdKite: { url: 'audio/bird-kite.wav', gain: 1.16, cuts: [[0, 1.48], [1.492, 1.2]] },
  // The harbour (js/audio/harbour.js), 22 kHz, `loop` and `cuts` as above. `place`: fetched only when that place is loaded.
  /** Waves against a breakwater, 18 s with five swells. */
  harborSurf: { url: 'audio/harbor-surf.wav', place: 'harbour', also: 'expressway', loop: [0.02, 18.02] },
  /** Water lapping at a dock. */
  harborLap: { url: 'audio/harbor-lap.wav', place: 'harbour', loop: [0.02, 7.02] },
  /** Giant harbour crane: motors, and the warning beep every 1.68 s; the loop is five beeps long. */
  harborCrane: { url: 'audio/harbor-crane.wav', place: 'harbour', gain: 1.35, loop: [0.02, 8.432834467120182] },
  /** Freight train passing close by. */
  harborFreight: { url: 'audio/harbor-freight.wav', place: 'harbour', loop: [0.02, 7.22] },
  /** Helicopter overhead. */
  harborHeli: { url: 'audio/harbor-heli.wav', place: 'harbour', loop: [0.02, 4.02] },
  /** Ship's horn, a long and a shorter blast. */
  harborHorn: { url: 'audio/harbor-horn.wav', place: 'harbour', cuts: [[0, 1.75], [1.762, 1.4]] },
  /** Horn of a freight locomotive, short and long. */
  harborTrainHorn: { url: 'audio/harbor-train-horn.wav', place: 'harbour', cuts: [[0, 0.8], [0.812, 1.15]] },
  /** Steel hit hard, twice, and two wagons running together. */
  harborClang: { url: 'audio/harbor-clang.wav', place: 'harbour', cuts: [[0, 1.7], [1.712, 1.7], [3.424, 1.5]] },
  /** Gull, two phrases. */
  harborGull: { url: 'audio/harbor-gull.wav', place: 'harbour', gain: 1.4, cuts: [[0, 1.75], [1.762, 2.6]] },
  /** Shells of a big firework over water, heard from some way off, 22 kHz. The last two (from `crackle` on) crackle for seconds. */
  firework: { url: 'audio/firework.wav', place: 'expressway', crackle: 5, cuts: [[0, 3.6], [3.612, 2.55], [6.174, 2.2], [8.386, 2.1], [10.498, 2.6], [13.1101, 3.65], [16.7721, 4.25]] },
};

/**
 * Fetch and decode every recording.
 * @param {BaseAudioContext} ac
 * @param {(url: string) => Promise<ArrayBuffer>} [fetchBytes] override for tests
 * @param {(sample: object) => boolean} [want] which of them
 * @returns {Promise<{[key: string]: AudioBuffer}>} only the ones that loaded
 */
export async function loadSamples(ac, fetchBytes = defaultFetch, want = () => true) {
  const out = {};
  await Promise.all(Object.entries(SAMPLES).filter(([, s]) => want(s)).map(async ([key, { url }]) => {
    try { out[key] = await ac.decodeAudioData(await fetchBytes(url)); } catch { /* stays synthesized */ }
  }));
  return out;
}

async function defaultFetch(url) {
  const r = await fetch(new URL(`../../${url}`, import.meta.url));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}
