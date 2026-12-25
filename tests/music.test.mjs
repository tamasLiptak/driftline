// Menu music (js/audio/music.js): intro once, then the loop, volume, fades, missing files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createAudio } from '../js/audio/audio.js';
import { SONGS } from '../js/audio/music.js';
import { TestAudioContext } from './helpers/webaudio.mjs';

const SR = 8000;
const settle = () => new Promise((r) => setTimeout(r, 0));

/** An audio with a quiet tone instead of the song; `sources` are the song's sources started so far. */
function setup({ fail = false } = {}) {
  const ac = new TestAudioContext({ sampleRate: SR });
  const song = ac.createBuffer(1, SR * 80, SR), sources = [], state = { loads: 0, fail };
  song.getChannelData(0).forEach((_, i, d) => { d[i] = 0.3 * Math.sin(i * 0.3); });
  const make = ac.createBufferSource.bind(ac);
  ac.createBufferSource = () => {
    const src = make(), start = src.start.bind(src), stop = src.stop.bind(src);
    src.start = (...a) => { if (src.buffer === song) sources.push(src); start(...a); };
    src.stop = (t) => { src.stopAt = t; stop(t); };
    return src;
  };
  const load = async () => { state.loads++; if (state.fail) throw new Error('404'); return song; };
  const audio = createAudio({ context: ac, samples: {}, music: load });
  const loudness = (s = 0.5) => {
    const from = ac.output.length;
    ac.advance(s);
    const out = ac.output.slice(from + (ac.output.length - from >> 1));
    return Math.sqrt(out.reduce((q, x) => q + x * x, 0) / out.length);
  };
  return { ac, audio, sources, state, loudness };
}

test('music: asked for before the first click, it starts on unlock from the intro and loops', async () => {
  const { audio, sources, loudness } = setup();
  audio.playMusic('menu');
  assert.equal(sources.length, 0);
  audio.unlock();
  await settle();
  assert.equal(audio.debug.music, 'menu');
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
  assert.deepEqual([sources[0].loopStart, sources[0].loopEnd], SONGS.menu.loop);
  assert.ok(loudness() > 0.01);
  audio.playMusic('menu');
  audio.unlock();
  await settle();
  assert.equal(sources.length, 1, 'goes on, no second voice');
});

test('music: stops with a fade and starts again from the intro', async () => {
  const { ac, audio, sources, loudness } = setup();
  audio.unlock();
  audio.playMusic('menu');
  await settle();
  const loud = loudness();
  audio.stopMusic();
  assert.ok(sources[0].stopAt > ac.currentTime + 1, 'not cut off');
  ac.advance(2);
  assert.ok(loudness() < loud * 0.01);
  audio.playMusic('menu');
  await settle();
  assert.equal(sources.length, 2);
  assert.ok(loudness() > loud * 0.8);
});

test('music: a race that starts while the song still loads keeps it silent', async () => {
  const { audio, sources } = setup();
  audio.unlock();
  audio.playMusic('menu');
  audio.stopMusic();
  await settle();
  assert.equal(sources.length, 0);
});

test('music: volume 0 loads nothing, turning it up starts it, a hidden tab is silent', async () => {
  const { ac, audio, sources, state, loudness } = setup();
  audio.setMusicVolume(0);
  audio.playMusic('menu');
  audio.unlock();
  await settle();
  assert.equal(state.loads, 0);
  audio.setMusicVolume(0.7);
  await settle();
  assert.equal(sources.length, 1);
  const loud = loudness();
  audio.hushMusic(true);
  ac.advance(0.5);
  assert.ok(loudness() < loud * 0.01);
  audio.hushMusic(false);
  assert.ok(loudness(1) > loud * 0.8);
  audio.setMusicVolume(0);
  ac.advance(0.5);
  assert.ok(loudness() < loud * 0.01);
});

test('music: a file that fails to load leaves the rest running and is tried again', async () => {
  const { audio, sources, state } = setup({ fail: true });
  audio.unlock();
  audio.playMusic('menu');
  await settle();
  assert.equal(audio.debug.music, null);
  audio.sfx('click');
  state.fail = false;
  audio.stopMusic();
  audio.playMusic('menu');
  await settle();
  assert.equal(sources.length, 1);
});

test('music: every song file is there', () => {
  for (const { url, loop: [a, b] } of Object.values(SONGS)) {
    assert.ok(existsSync(new URL(`../${url}`, import.meta.url)), url);
    assert.ok(a > 0 && b > a);
  }
});
