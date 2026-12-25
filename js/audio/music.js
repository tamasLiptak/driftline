// Music (audio/music-*.mp3, see audio/CREDITS.md). A song plays its intro once and then repeats the part between
// `loop`. Loaded only when it is wanted and not turned off; a song that fails to load is simply silent.

/**
 * Songs by name. `loop` [start s, end s]: from 80 ms before to 300 ms after both points the file
 * carries the same music, so the jump stays clean although browsers cut the start of an MP3 differently.
 */
export const SONGS = {
  /** 172 bpm: bars 1-16 once, then bars 17-56 (56 s) over and over. */
  menu: { url: 'audio/music-menu.mp3', loop: [22.40558, 78.21952], gain: 0.84 },
};

const FADE_IN = 0.08, FADE_OUT = 0.3, LEVEL = 0.05; // time constants, s

/**
 * @param {BaseAudioContext} ac
 * @param {AudioNode} out
 * @param {(url: string) => Promise<AudioBuffer>} [load] override for tests
 */
export function createMusic(ac, out, load = (url) => fetchSong(ac, url)) {
  const level = ac.createGain(); // the player's setting, 0 while hushed
  level.gain.value = 0;
  level.connect(out);
  const songs = new Map();       // name -> Promise<AudioBuffer|null>
  let volume = 0, hushed = false;
  let wanted = null;             // name of the song that should play
  let voice = null;              // { name, src, gain }

  const setLevel = () => level.gain.setTargetAtTime(hushed ? 0 : volume, ac.currentTime, LEVEL);

  function drop() {
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(0, ac.currentTime, FADE_OUT);
    voice.src.stop(ac.currentTime + FADE_OUT * 8);
    voice = null;
  }

  async function ensure() {
    const name = wanted;
    if (!name || volume === 0 || voice?.name === name) return;
    if (!songs.has(name)) songs.set(name, load(SONGS[name].url).catch(() => null));
    const buffer = await songs.get(name);
    if (!buffer) { songs.delete(name); return; }          // the next play() tries again
    if (wanted !== name || voice?.name === name) return;  // changed while it was loading
    drop();
    const { loop, gain: loudness } = SONGS[name];
    const gain = ac.createGain(), src = ac.createBufferSource();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(loudness, ac.currentTime, FADE_IN);
    gain.connect(level);
    src.buffer = buffer;
    src.loop = true;
    [src.loopStart, src.loopEnd] = loop;
    src.connect(gain);
    src.start();
    voice = { name, src, gain };
  }

  return {
    /** Start a song from its intro; nothing happens while it already plays. Resolves once it plays or cannot. */
    play(name) {
      if (!Object.hasOwn(SONGS, name)) return Promise.resolve();
      wanted = name;
      return ensure();
    },
    /** Fade out within about a second. */
    stop() { wanted = null; drop(); },
    /** 0..1; 0 is off and loads nothing. */
    setVolume(v) { volume = v; setLevel(); return ensure(); },
    /** Silent while the tab is hidden; the song runs on. */
    hush(on) { hushed = on; setLevel(); },
    get playing() { return voice?.name ?? null; },
  };
}

async function fetchSong(ac, url) {
  const r = await fetch(new URL(`../../${url}`, import.meta.url));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return ac.decodeAudioData(await r.arrayBuffer());
}
