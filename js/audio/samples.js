// Recorded sounds (audio/*.wav, see audio/CREDITS.md). Loaded once per audio context; any that fail to
// load are simply missing, and the synthesized stand-in plays instead.

/** Recordings by key: file and what is known about them. */
export const SAMPLES = {
  /** Four-cylinder exhaust loop, 4 s. Harmonics every 87 Hz: half the firing rate, so about 5220 rpm. */
  engineFour: { url: 'audio/engine-four.wav', rpm: 5220 },
  // Straight six at four engine speeds. Seamless between `loop` [start s, end s]: the files carry 20 ms more on both
  // sides, so resampling on load cannot put a click at the loop points. All start on the same firing phase.
  /** Idle, heard from the engine bay. */
  sixIdle: { url: 'audio/engine-six-idle.wav', rpm: 757, loop: [0.02, 2.39789] },
  /** Just above idle through an open exhaust. */
  sixLow: { url: 'audio/engine-six-low.wav', rpm: 1400, loop: [0.02, 1.47714] },
  /** Pulling on a dyno at middle speed. */
  sixMid: { url: 'audio/engine-six-mid.wav', rpm: 3549.3, loop: [0.02, 2.45429] },
  /** The same pull near the top, turbo whistle filtered out. */
  sixHigh: { url: 'audio/engine-six-high.wav', rpm: 6000, loop: [0.02, 1.78] },
  /** Tire squeal, 3 s, squeal pitch about 474 Hz. Not seamless: play it in short overlapping grains. */
  tireSqueal: { url: 'audio/tire-squeal.wav', pitch: 474 },
  /** Second tire squeal, 1 s, squeal pitch about 531 Hz, quieter by RMS than the first (gain evens it out). */
  tireSqueal2: { url: 'audio/tire-squeal-2.wav', pitch: 531, gain: 1.27 },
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
};

/**
 * Fetch and decode every recording.
 * @param {BaseAudioContext} ac
 * @param {(url: string) => Promise<ArrayBuffer>} [fetchBytes] override for tests
 * @returns {Promise<{[key: string]: AudioBuffer}>} only the ones that loaded
 */
export async function loadSamples(ac, fetchBytes = defaultFetch) {
  const out = {};
  await Promise.all(Object.entries(SAMPLES).map(async ([key, { url }]) => {
    try { out[key] = await ac.decodeAudioData(await fetchBytes(url)); } catch { /* stays synthesized */ }
  }));
  return out;
}

async function defaultFetch(url) {
  const r = await fetch(new URL(`../../${url}`, import.meta.url));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}
