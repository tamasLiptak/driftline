// Recorded sounds (audio/*.wav, see audio/CREDITS.md). Loaded once per audio context; any that fail to
// load are simply missing, and the synthesized sound plays alone.

/** Recordings by key: file and what is known about them. */
export const SAMPLES = {
  /** Four-cylinder exhaust loop, 4 s. Harmonics every 87 Hz: half the firing rate, so about 5220 rpm. */
  engineFour: { url: 'audio/engine-four.wav', rpm: 5220 },
  /** Tire squeal, 3 s, squeal pitch about 474 Hz. Not seamless: play it in short overlapping grains. */
  tireSqueal: { url: 'audio/tire-squeal.wav', pitch: 474 },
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
