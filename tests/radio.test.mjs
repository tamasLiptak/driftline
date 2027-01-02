// Car radio (js/audio/radio.js): order of the songs, switch, menus and pause, cockpit speakers per car, missing files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { createAudio } from '../js/audio/audio.js';
import { createRadio, createCabin, RADIO_SONGS, RADIOS, STATION } from '../js/audio/radio.js';
import { CAR_IDS } from '../js/car/build.js';
import { CAR_SPECS } from '../js/physics/specs.js';
import { TestAudioContext } from './helpers/webaudio.mjs';

const SR = 22050;
const wait = (ms = 130) => new Promise((r) => setTimeout(r, ms));

/** A stand-in for the media element that plays a steady tone; `log` holds what it was told. */
function fakeOpen(ac, state) {
  return () => {
    const listeners = {}, node = ac.createOscillator(), log = [];
    node.frequency.value = 1000; node.start();
    const el = {
      paused: true, currentTime: 0, log,
      play() { el.paused = false; log.push('play'); return Promise.resolve(); },
      pause() { el.paused = true; log.push('pause'); },
      addEventListener(type, fn) { listeners[type] = fn; },
      fire: (type) => listeners[type](),
      set src(url) { el.url = url; el.currentTime = 0; log.push(url.split('/').pop()); },
    };
    state.opened = (state.opened ?? 0) + 1;
    state.el = el;
    return { el, node };
  };
}

function radio(onSong) {
  const ac = new TestAudioContext({ sampleRate: SR }), state = {}, r = createRadio(ac, ac.destination, { open: fakeOpen(ac, state), onSong });
  const loud = (s = 0.4) => { const x = ac.advance(s), tail = x.slice(x.length >> 1); return Math.sqrt(tail.reduce((q, v) => q + v * v, 0) / tail.length); };
  return { ac, r, state, loud };
}
const file = (i) => RADIO_SONGS[i].url.split('/').pop();

test('radio: nothing is loaded until it is on, allowed and the volume is up', () => {
  const { r, state } = radio();
  r.power(true); r.setActive(true);
  assert.equal(state.opened, undefined, 'volume 0');
  r.setVolume(0.7);
  assert.deepEqual([state.opened, state.el.log, r.playing], [1, [file(0), 'play'], true]);
});

test('radio: off holds the song, on goes on from the same place', async () => {
  const { r, state, loud } = radio();
  r.setVolume(0.7); r.setActive(true); r.power(true);
  assert.ok(loud() > 0.1);
  state.el.currentTime = 42;
  r.power(false);
  assert.ok(r.audible && !state.el.paused, 'fades out first');
  assert.ok(loud() < 1e-3);
  await wait();
  assert.deepEqual([r.audible, state.el.paused], [false, true]);
  r.power(true);
  assert.deepEqual([state.el.currentTime, state.el.paused, state.el.log.filter((x) => x === file(0)).length], [42, false, 1]);
});

test('radio: songs follow each other and start over; next song leaves out the rest', async () => {
  const titles = [], { r, state } = radio((t) => titles.push(t));
  r.setVolume(0.7); r.setActive(true); r.power(true);
  for (let i = 0; i < RADIO_SONGS.length; i++) state.el.fire('ended');
  assert.deepEqual(titles, [...RADIO_SONGS.slice(1), RADIO_SONGS[0]].map((s) => s.title));
  assert.deepEqual(state.el.log.filter((x) => x.endsWith('.mp3')), [0, 1, 2, 0].map(file));
  r.next();
  assert.equal(r.title, RADIO_SONGS[1].title);
  assert.ok(state.el.url.endsWith(file(0)), 'the old song fades out before the element changes');
  await wait();
  assert.ok(state.el.url.endsWith(file(1)) && r.playing);
  assert.equal(titles.length, RADIO_SONGS.length, 'the player knows about an own press');
});

test('radio: pause, hidden tab and menu hold it', async () => {
  const { r, state } = radio();
  r.setVolume(0.7); r.setActive(true); r.power(true);
  for (const [stop, go] of [[() => r.hold(true), () => r.hold(false)], [() => r.hush(true), () => r.hush(false)], [() => r.setActive(false), () => r.setActive(true)], [() => r.setVolume(0), () => r.setVolume(0.7)]]) {
    stop(); await wait();
    assert.ok(state.el.paused);
    go();
    assert.ok(!state.el.paused);
  }
});

test('radio: a song that does not load is left out, after all of them it is quiet until the next press', () => {
  const titles = [], { r, state } = radio((t) => titles.push(t));
  r.setVolume(0.7); r.setActive(true); r.power(true);
  for (let i = 0; i < RADIO_SONGS.length; i++) state.el.fire('error');
  assert.deepEqual(titles, [RADIO_SONGS[1].title, RADIO_SONGS[2].title, null]);
  assert.equal(r.playing, false);
  r.power(true);
  assert.equal(r.playing, true);
});

test('radio: the rest of the game steps back only while it plays', async () => {
  const ac = new TestAudioContext({ sampleRate: SR }), audio = createAudio({ context: ac, samples: {}, radio: fakeOpen(ac, {}) });
  audio.unlock(); audio.startEngine(CAR_SPECS.kaido86); audio.stopMusic();
  const under = () => { ac.advance(2); return Math.round(audio.debug.graph.under.gain.value * 100) / 100; };
  assert.equal(under(), 1);
  audio.setRadio(true); assert.equal(under(), 0.4);
  audio.nextSong(); await wait(); assert.equal(under(), 0.4);
  audio.setMusicVolume(0.175); assert.equal(under(), 0.7, 'less under quiet music');
  audio.setMusicVolume(0); assert.equal(under(), 1);
  audio.setMusicVolume(1); assert.equal(under(), 0.4);
  audio.setRadio(false); assert.equal(under(), 1);
});

test('radio: camera and car change the way of the sound, the song runs on', async () => {
  const { r, state } = radio();
  r.setCar('kaido86'); r.setVolume(0.7); r.setActive(true); r.power(true);
  const before = [...state.el.log], { graph } = r.debug;
  r.setInside(true); r.setCar('valkor');
  graph.level.context.advance(0.6);
  assert.deepEqual([r.debug.car, r.debug.inside], ['valkor', true]);
  assert.ok(graph.clean.gain.value < 0.001 && graph.cabin.gain.value > 0.999);
  await wait(450);
  assert.equal(graph.cabin._inputs.length, 1, 'the speakers of the old car are gone');
  r.setInside(false);
  graph.level.context.advance(0.6);
  assert.ok(graph.clean.gain.value > 0.999 && graph.cabin.gain.value < 0.001);
  assert.deepEqual(state.el.log, before);
});

/** Level in dB of each frequency behind the speakers of a car. */
function response(id, freqs) {
  return freqs.map((f) => {
    const ac = new TestAudioContext({ sampleRate: 44100 }), osc = ac.createOscillator(), g = ac.createGain(), c = createCabin(ac, RADIOS[id]);
    osc.frequency.value = f; g.gain.value = 0.1;
    osc.connect(g); g.connect(c.input); c.output.connect(ac.destination); osc.start();
    ac.advance(0.15);
    const x = ac.advance(0.2);
    return 10 * Math.log10(x.reduce((q, v) => q + v * v, 0) / x.length);
  });
}

test('radio: every car has its own speakers, from tinny to full', () => {
  assert.deepEqual(Object.keys(RADIOS).sort(), [...CAR_IDS].sort());
  const [low, mid, high] = [0, 1, 2], at = Object.fromEntries(CAR_IDS.map((id) => [id, response(id, [60, 1000, 9000])]));
  assert.ok(at.kaido86[low] < at.kaido86[mid] - 30 && at.kaido86[high] < at.kaido86[mid] - 20, `tinny: ${at.kaido86}`);
  assert.ok(at.brawlerV8[low] > at.brawlerV8[mid] - 8 && at.brawlerV8[high] < at.brawlerV8[mid] - 10, `dull: ${at.brawlerV8}`);
  assert.ok(at.raijinGt[high] > at.brawlerV8[high] + 6 && at.raijinGt[low] < at.valkor[low] - 6, `sharp: ${at.raijinGt}`);
  assert.ok(Math.abs(at.valkor[low] - at.valkor[mid]) < 12 && Math.abs(at.valkor[high] - at.valkor[mid]) < 8, `full: ${at.valkor}`);
  assert.equal(RADIOS.kaido86.width, 0);
  assert.ok(RADIOS.valkor.width > RADIOS.raijinGt.width && RADIOS.raijinGt.width > RADIOS.brawlerV8.width);
});

test('radio in the game: never together with the menu music, held in the pause, remembered before the first click', async () => {
  const ac = new TestAudioContext({ sampleRate: SR }), state = {}, song = ac.createBuffer(1, SR * 80, SR);
  const audio = createAudio({ context: ac, samples: {}, music: async () => song, radio: fakeOpen(ac, state) });
  audio.setRadio(true); audio.setView('cockpit');
  audio.playMusic('menu');
  audio.unlock();
  await wait(5);
  assert.deepEqual([audio.debug.music, audio.radio.playing, state.opened], ['menu', false, undefined]);
  audio.startEngine(CAR_SPECS.raijinGt);
  audio.stopMusic();
  assert.equal(audio.radio.playing, false, 'the menu music fades out first');
  await wait(1700);
  assert.deepEqual([audio.debug.music, audio.radio.playing, audio.debug.radio.car, audio.debug.radio.inside], [null, true, 'raijinGt', true]);
  audio.suspend(); await wait();
  assert.ok(state.el.paused);
  audio.resume();
  assert.ok(!state.el.paused);
  audio.playMusic('menu');
  assert.equal(audio.debug.music, null, 'the radio fades out first');
  await wait(200);
  assert.deepEqual([audio.debug.music, state.el.paused], ['menu', true]);
  assert.deepEqual([audio.radio.on, audio.radio.station], [true, STATION]);
  audio.stopMusic(); audio.playMusic('menu'); // a run that ends at once
  await wait(1700);
  assert.deepEqual([audio.debug.music, audio.radio.playing], ['menu', false]);
});

test('radio waits for the end of the intro, also after a run with radio', async () => {
  const ac = new TestAudioContext({ sampleRate: SR }), state = {}, song = ac.createBuffer(1, SR * 80, SR);
  const audio = createAudio({ context: ac, samples: { intro: ac.createBuffer(2, SR, SR) }, music: async () => song, radio: fakeOpen(ac, state) });
  audio.setRadio(true); audio.playMusic('menu'); audio.unlock(); await wait(5);
  audio.startEngine(CAR_SPECS.raijinGt);
  audio.stopMusic(true); audio.playIntro();
  await wait(1700);
  assert.deepEqual([audio.debug.music, audio.radio.playing], [null, false]);
  audio.stopMusic(); assert.equal(audio.radio.playing, true);
  audio.stopMusic(true); await wait(200); // a new track of the room
  assert.equal(audio.radio.playing, false);
  audio.stopIntro(); audio.stopMusic();
  assert.equal(audio.radio.playing, true);
});

test('radio: every song file is there and small enough for the page', () => {
  for (const { url } of RADIO_SONGS) { const { size } = statSync(new URL(`../${url}`, import.meta.url)); assert.ok(size > 1e6 && size < 8e6, url); }
});
