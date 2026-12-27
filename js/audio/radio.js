// Car radio: one station, the songs one after the other, then from the start. Outside the car the clean stereo song;
// in the cockpit it comes from the speakers of that car (RADIOS). Streamed through one media element, so a song never
// lies decoded in memory; nothing is loaded before the radio plays for the first time.

export const STATION = 'Kurogane FM 88.6';

/** `gain` brings the songs to the same loudness (about -16 LUFS). */
export const RADIO_SONGS = [
  { title: 'Driftline', url: 'audio/radio-driftline.mp3', gain: 0.556 },
  { title: 'Driftline Eurobeat', url: 'audio/radio-eurobeat.mp3', gain: 0.484 },
  { title: 'Driftline House', url: 'audio/radio-house.mp3', gain: 0.84 },
];

/**
 * Speakers and cabin per car id. `low`, `high`: ends of the band in Hz, `steep`: fall there in poles (2 or 4);
 * `peaks` [Hz, Q, dB]: resonances of box and cone; `drive`: how hard the amplifier is pushed (0 = clean);
 * `width` 0 mono .. 1 full stereo; `room` [s, share]: ring of the cabin; `level`: equal loudness for all four, measured.
 */
export const RADIOS = {
  /** One small paper speaker in the dash: mono, no bass, no treble, tinny, soon distorted. */
  kaido86: { low: 340, high: 3300, steep: 4, peaks: [[950, 2, 4], [1900, 3.5, 8], [2900, 4, 4]], drive: 4, width: 0, room: [0.04, 0.35], level: 3.14 },
  /** Big old cones in doors and rear shelf: warm, booming and dull, a little saturated, nearly mono. */
  brawlerV8: { low: 70, high: 3600, steep: 2, peaks: [[130, 1.6, 8], [380, 1, 2], [2400, 1.2, -4]], drive: 2.2, width: 0.3, room: [0.09, 0.45], level: 2.23 },
  /** Loudness button of the nineties: boxy lower middle, hollow voice, sharp treble, some stereo. */
  raijinGt: { low: 95, high: 8000, steep: 4, peaks: [[115, 1.4, 4], [480, 1.6, 6], [1300, 0.9, -7], [5600, 1.6, 7]], drive: 2.6, width: 0.6, room: [0.06, 0.35], level: 1.97 },
  /** Subwoofer and tweeters: deep, clear and wide, only the soft small room gives it away. */
  valkor: { low: 32, high: 12500, steep: 2, peaks: [[58, 0.9, 6], [320, 0.9, -3], [8500, 0.8, 2]], drive: 0, width: 0.95, room: [0.05, 0.28], level: 1.07 },
};

const FADE = 0.02, STOP_MS = 90;    // on, off, next song: time constant in s, and when the song is silent and held
const VIEW_FADE = 0.05;             // time constant between outside, cockpit and another car, s
const LEVEL = 0.05;

/** Ring of a small cabin: a few hard reflections, then a short tail. Left and right differ. Repeatable. */
export function cabinImpulse(seconds, sampleRate) {
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  return [0, 1].map((side) => {
    const out = new Float32Array(Math.ceil(seconds * 1.6 * sampleRate));
    for (let i = 0; i < out.length; i++) out[i] = 0.25 * random() * Math.exp(-6.9 * i / (seconds * sampleRate));
    for (const [ms, level] of [[1.3, 1], [2.9, -0.8], [4.6, 0.65], [7.1, -0.45]]) out[Math.round((ms + side * 0.37) / 1000 * sampleRate)] += level;
    return out;
  });
}

/** The speakers of one car as a chain of nodes: { input, output }. */
export function createCabin(ac, spec) {
  const gain = (v) => { const n = ac.createGain(); n.gain.value = v; return n; };
  const filter = (type, freq, q, db = 0) => {
    const n = ac.createBiquadFilter();
    n.type = type; n.frequency.value = Math.min(freq, ac.sampleRate * 0.45); n.Q.value = q; n.gain.value = db;
    return n;
  };
  const edge = (type, freq) => (spec.steep === 4 ? [-5.3, 2.3] : [-3]).map((q) => filter(type, freq, q)); // Q in dB: flat up to the edge
  const input = gain(1), output = gain(spec.level);
  let end = input;
  const add = (...nodes) => { for (const n of nodes) { end.connect(n); end = n; } };
  add(...edge('highpass', spec.low), ...spec.peaks.map(([freq, q, db]) => filter('peaking', freq, q, db)));
  if (spec.drive > 0) {
    const shaper = ac.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(spec.drive * (x + 0.06 * x * x)) / spec.drive; }
    shaper.curve = curve;
    shaper.oversample = '2x';
    add(shaper);
  }
  add(...edge('lowpass', spec.high)); // after the distortion: the cone does not play its treble
  const split = ac.createChannelSplitter(2), merge = ac.createChannelMerger(2);
  end.connect(split);
  for (const from of [0, 1]) for (const to of [0, 1]) {
    const part = gain((1 + (from === to ? spec.width : -spec.width)) / 2);
    split.connect(part, from);
    part.connect(merge, 0, to);
  }
  const [seconds, share] = spec.room, ring = ac.createConvolver(), dry = gain(1 - share), wet = gain(share * 2.5);
  const sides = cabinImpulse(seconds, ac.sampleRate), buffer = ac.createBuffer(2, sides[0].length, ac.sampleRate);
  sides.forEach((data, c) => buffer.copyToChannel(data, c));
  ring.buffer = buffer;
  merge.connect(dry); dry.connect(output);
  merge.connect(ring); ring.connect(wet); wet.connect(output);
  return { input, output };
}

/**
 * @param {BaseAudioContext} ac
 * @param {AudioNode} out
 * @param {{ open?: () => { el: HTMLMediaElement, node: AudioNode }, onSong?: (title: string|null) => void, onLevel?: (volume: number) => void }} [opts]
 *   open: override for tests; onSong: the station went on to another song by itself, null: no song can be loaded;
 *   onLevel: how loud it plays now (its volume, 0 while silent), so that the rest can step back
 */
export function createRadio(ac, out, { open = () => openElement(ac), onSong, onLevel } = {}) {
  let on = false, active = false, held = false, hushed = false, volume = 0; // it plays when all of them allow it
  let inside = false, carId = null;
  let index = 0, loaded = -1, playing = false, timer = 0, fails = 0;
  let g = null; // built when it plays for the first time

  const to = (param, value, tau) => param.setTargetAtTime(value, ac.currentTime, tau);
  let told = 0;
  const tell = () => { const v = playing ? volume : 0; if (v !== told) onLevel?.(told = v); };
  const wanted = () => on && active && !held && !hushed && volume > 0 && fails < RADIO_SONGS.length;

  function build() {
    const { el, node } = open(), gain = (v, dest) => { const n = ac.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; };
    const level = gain(volume, out), key = gain(0, level), clean = gain(inside ? 0 : 1, key), cabin = gain(inside ? 1 : 0, key), song = gain(1, clean);
    node.connect(song);
    g = { el, node, level, key, clean, cabin, song, voice: null };
    fitSpeakers();
    el.addEventListener('ended', () => { playing = false; change(1); onSong?.(RADIO_SONGS[index].title); });
    el.addEventListener('playing', () => { fails = 0; });
    el.addEventListener('error', () => {
      if (loaded < 0) return;
      playing = false; loaded = -1; fails++;
      change(1);
      onSong?.(fails < RADIO_SONGS.length ? RADIO_SONGS[index].title : null);
    });
  }

  /** The speakers of the current car fade in, those of the last one out. */
  function fitSpeakers() {
    const old = g.voice, { input, output } = createCabin(ac, RADIOS[carId] ?? RADIOS.kaido86), fade = ac.createGain();
    fade.gain.value = old ? 0 : 1;
    g.song.connect(input); output.connect(fade); fade.connect(g.cabin);
    g.voice = { input, fade, carId };
    if (!old) return;
    to(fade.gain, 1, VIEW_FADE); to(old.fade.gain, 0, VIEW_FADE);
    setTimeout(() => { g.song.disconnect(old.input); old.fade.disconnect(); }, VIEW_FADE * 8000);
  }

  /** Bring the element in line with what is wanted. A running song first fades out, then is held or changed. */
  function sync() {
    const play = wanted();
    if (play && !g) build();
    if (!g) return;
    if (playing && !(play && loaded === index)) {
      playing = false;
      if (!wanted()) tell(); // not between two songs
      to(g.key.gain, 0, FADE);
      timer = setTimeout(() => { timer = 0; g.el.pause(); sync(); }, STOP_MS);
      return;
    }
    if (!play || playing) { tell(); return; }
    if (loaded !== index) {
      if (timer) return; // the last song still fades out
      loaded = index;
      g.song.gain.value = RADIO_SONGS[index].gain;
      g.el.src = new URL(`../../${RADIO_SONGS[index].url}`, import.meta.url).href;
    }
    clearTimeout(timer); timer = 0;
    playing = true;
    tell();
    to(g.key.gain, 1, FADE);
    g.el.play()?.catch?.((e) => { if (e?.name === 'NotAllowedError') playing = false; }); // the next click or key tries again
  }

  function change(step) {
    index = (index + step) % RADIO_SONGS.length;
    sync();
  }

  return {
    /** The player's switch. Off holds the song, on goes on from there. */
    power(v) { on = !!v; fails = 0; sync(); },
    next() { fails = 0; change(1); },
    /** Allowed to play at all: while driving, not in the menus. */
    setActive(v) { active = !!v; sync(); },
    /** Pause of the game: the song is held and goes on from the same place. */
    hold(v) { held = !!v; sync(); },
    /** The tab is hidden. */
    hush(v) { hushed = !!v; sync(); },
    /** 0..1, 0 plays and loads nothing. */
    setVolume(v) { volume = v; if (g) to(g.level.gain, v, LEVEL); sync(); },
    setInside(v) {
      inside = !!v;
      if (g) { to(g.clean.gain, inside ? 0 : 1, VIEW_FADE); to(g.cabin.gain, inside ? 1 : 0, VIEW_FADE); }
    },
    setCar(id) { carId = id; if (g && g.voice.carId !== id) fitSpeakers(); },
    get on() { return on; },
    get title() { return RADIO_SONGS[index].title; },
    get playing() { return playing; },
    /** Still to be heard: it plays or is fading out. */
    get audible() { return playing || timer !== 0; },
    get debug() { return { car: g?.voice.carId ?? null, inside, time: g?.el.currentTime ?? 0, graph: g }; },
  };
}

function openElement(ac) {
  const el = new Audio();
  el.preload = 'auto';
  return { el, node: ac.createMediaElementSource(el) };
}
