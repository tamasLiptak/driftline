// Input: key state, edges, steering smoothing and gamepad merging, tested with a fake event target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../js/input.js';

const DT = 1 / 60;
const kmh = (v) => v / 3.6;

/** Minimal stand-in for `window`. */
function fakeTarget() {
  const listeners = new Map();
  const pads = [];
  return {
    pads,
    navigator: { getGamepads: () => pads },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    count() { let n = 0; for (const s of listeners.values()) n += s.size; return n; },
    emit(type, props = {}) {
      const e = { type, target: { tagName: 'BODY' }, repeat: false, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }, ...props };
      for (const fn of [...(listeners.get(type) ?? [])]) fn(e);
      return e;
    },
    down(code, props) { return this.emit('keydown', { code, ...props }); },
    up(code, props) { return this.emit('keyup', { code, ...props }); }
  };
}

function fakePad(over = {}) {
  return { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...over };
}
const press = (pad, i, value = 1) => { pad.buttons[i] = { pressed: value > 0.5, value }; };

/** Seconds until `done(steer)` holds. */
function timeUntil(input, speed, done) {
  for (let t = DT; t < 5; t += DT) if (done(input.read(DT, speed).steer)) return t;
  return Infinity;
}

test('keyboard full lock takes longer at 150 km/h than at 30 km/h', () => {
  const at = (v) => {
    const t = fakeTarget();
    const input = createInput(t);
    t.down('KeyD');
    return timeUntil(input, kmh(v), (s) => s >= 1);
  };
  const slow = at(30), fast = at(150);
  assert.ok(slow <= 0.25, `30 km/h: ${slow}`);
  assert.ok(fast >= slow * 1.5, `150 km/h ${fast} vs 30 km/h ${slow}`);
  assert.ok(fast <= 0.6, `still usable at speed: ${fast}`);
});

test('steering sign: A and left arrow are negative, D and right arrow positive', () => {
  for (const [code, sign] of [['KeyA', -1], ['ArrowLeft', -1], ['KeyD', 1], ['ArrowRight', 1]]) {
    const t = fakeTarget();
    const input = createInput(t);
    t.down(code);
    assert.equal(Math.sign(input.read(DT, 10).steer), sign, code);
  }
});

test('counter-steering moves clearly faster than building up', () => {
  for (const v of [30, 150]) {
    const t = fakeTarget();
    const input = createInput(t);
    t.down('KeyA');
    const build = 1 / timeUntil(input, kmh(v), (s) => s <= -1);
    t.up('KeyA');
    t.down('KeyD');
    const counter = 2 / timeUntil(input, kmh(v), (s) => s >= 1);
    assert.ok(counter >= build * 1.5, `${v} km/h: ${counter} vs ${build} per second`);
  }
});

test('releasing returns to exact center quickly', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyD');
  timeUntil(input, 40, (s) => s >= 1);
  t.up('KeyD');
  assert.ok(timeUntil(input, 40, (s) => s === 0) <= 0.25);
  assert.equal(input.read(DT, 40).steer, 0);
});

test('with both directions held the last pressed wins, releasing it falls back', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyA');
  t.down('KeyD');
  assert.ok(timeUntil(input, 20, (s) => s >= 1) < 1);
  t.up('KeyD');
  assert.ok(timeUntil(input, 20, (s) => s <= -1) < 1);
});

test('steering does not depend on the frame rate', () => {
  const run = (dt) => {
    const t = fakeTarget();
    const input = createInput(t);
    t.down('KeyD');
    let s = 0;
    for (let i = 0; i < Math.round(0.2 / dt); i++) s = input.read(dt, 40).steer;
    return s;
  };
  assert.ok(Math.abs(run(1 / 30) - run(1 / 120)) < 0.02);
});

test('steer stays finite and in range for odd dt and speed', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyD');
  for (const [dt, v] of [[0, 0], [NaN, 10], [0.016, NaN], [10, 300], [-1, -20], [0.016, undefined]]) {
    const { steer } = input.read(dt, v);
    assert.ok(Number.isFinite(steer) && Math.abs(steer) <= 1, `${dt} ${v} -> ${steer}`);
  }
});

for (const type of ['blur', 'visibilitychange']) {
  test(`${type} releases every key and drops pending edges`, () => {
    const t = fakeTarget();
    const input = createInput(t);
    for (const c of ['KeyW', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyF', 'KeyT']) t.down(c);
    t.emit(type);
    const r = input.read(DT, 20);
    assert.deepEqual([r.throttle, r.brake, r.steer, r.handbrake, r.boost, r.restart], [0, 0, 0, 0, false, false]);
    t.down('KeyW', { repeat: true }); // auto-repeat of a key that was held across the focus change
    assert.equal(input.read(DT, 20).throttle, 0);
  });
}

test('edge keys fire exactly once, key repeat does not fire them again', () => {
  const keys = { KeyV: 'camera', Backspace: 'reset', KeyT: 'restart', Escape: 'pause', KeyP: 'pause' };
  for (const [code, name] of Object.entries(keys)) {
    const t = fakeTarget();
    const input = createInput(t);
    assert.equal(input.read(DT, 0)[name], false);
    t.down(code);
    assert.equal(input.read(DT, 0)[name], true, code);
    assert.equal(input.read(DT, 0)[name], false, code);
    t.down(code, { repeat: true });
    assert.equal(input.read(DT, 0)[name], false, `${code} repeat`);
    t.up(code);
    t.down(code);
    assert.equal(input.read(DT, 0)[name], true, `${code} second press`);
  }
});

test('shift is +1 for E, -1 for Q, for one read', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyE');
  assert.deepEqual([input.read(DT, 0).shift, input.read(DT, 0).shift], [1, 0]);
  t.down('KeyQ');
  assert.deepEqual([input.read(DT, 0).shift, input.read(DT, 0).shift], [-1, 0]);
});

test('a short tap between two reads still counts as an edge', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyE');
  t.up('KeyE');
  assert.equal(input.read(DT, 0).shift, 1);
});

test('both Shift keys and F give boost', () => {
  for (const code of ['ShiftLeft', 'ShiftRight', 'KeyF']) {
    const t = fakeTarget();
    const input = createInput(t);
    t.down(code);
    assert.equal(input.read(DT, 20).boost, true, code);
    t.up(code);
    assert.equal(input.read(DT, 20).boost, false, code);
  }
});

test('boost does not stick when Windows swallows the keyup of one of two Shift keys', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('ShiftLeft', { shiftKey: true });
  t.down('ShiftRight', { shiftKey: true });
  t.up('ShiftRight', { shiftKey: false }); // no keyup for ShiftLeft
  assert.equal(input.read(DT, 20).boost, false);
});

test('preventDefault only for scrolling keys outside form controls', () => {
  const t = fakeTarget();
  createInput(t);
  for (const c of ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace']) {
    assert.equal(t.down(c).defaultPrevented, true, c);
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']) {
      assert.equal(t.down(c, { target: { tagName } }).defaultPrevented, false, `${c} in ${tagName}`);
    }
  }
  for (const c of ['KeyW', 'Tab', 'F5', 'Escape', 'ShiftLeft']) assert.equal(t.down(c).defaultPrevented, false, c);
});

test('typing in a form control and browser shortcuts do not drive the car', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.down('KeyW', { target: { tagName: 'INPUT' } });
  t.down('KeyT', { ctrlKey: true });
  t.down('KeyF', { metaKey: true });
  const r = input.read(DT, 0);
  assert.deepEqual([r.throttle, r.restart, r.boost], [0, false, false]);
});

test('gamepad: triggers, deadzone, response curve and buttons', () => {
  const t = fakeTarget();
  const pad = fakePad();
  t.pads.push(pad);
  const input = createInput(t);
  pad.axes[0] = 0.08;
  assert.equal(input.read(DT, 20).steer, 0, 'deadzone');
  pad.axes[0] = 0.5;
  const half = input.read(DT, 20).steer;
  assert.ok(half > 0.15 && half < 0.45, `gentle around center: ${half}`);
  pad.axes[0] = -1;
  assert.equal(input.read(DT, 20).steer, -1);
  press(pad, 7, 0.6); press(pad, 6, 0.3); press(pad, 0); press(pad, 2);
  const r = input.read(DT, 20);
  assert.ok(r.throttle > 0.5 && r.throttle < 0.7 && r.brake > 0.2 && r.brake < 0.4);
  assert.deepEqual([r.handbrake, r.boost], [1, true]);
  for (const [i, name, want] of [[5, 'shift', 1], [4, 'shift', -1], [12, 'camera', true], [1, 'reset', true], [3, 'restart', true], [9, 'pause', true]]) {
    press(pad, i);
    assert.equal(input.read(DT, 20)[name], want, name);
    assert.ok(!input.read(DT, 20)[name], `${name} only once`);
    press(pad, i, 0);
    input.read(DT, 20);
  }
});

test('radio: R and N, D-pad left and right, once per press', () => {
  const t = fakeTarget(), pad = fakePad();
  t.pads.push(pad);
  const input = createInput(t);
  input.read(DT, 20);
  for (const [name, start] of [['radio', () => t.down('KeyR')], ['song', () => t.down('KeyN')], ['radio', () => press(pad, 14)], ['song', () => press(pad, 15)]]) {
    start();
    const r = input.read(DT, 20), other = name === 'radio' ? 'song' : 'radio';
    assert.deepEqual([r[name], r[other], input.read(DT, 20)[name]], [true, false, false]);
  }
});

test('side windows: B, once per press; no gamepad button yet (the left stick press is kept for the horn)', () => {
  const t = fakeTarget(), pad = fakePad();
  t.pads.push(pad);
  const input = createInput(t);
  input.read(DT, 20);
  t.down('KeyB');
  assert.deepEqual([input.read(DT, 20).window, input.read(DT, 20).window], [true, false]);
  press(pad, 10);
  assert.equal(input.read(DT, 20).window, false);
});

test('device follows the last used one and survives a disconnect', () => {
  const t = fakeTarget();
  const input = createInput(t);
  assert.equal(input.device, 'keyboard');
  const pad = fakePad();
  t.pads[0] = pad;
  input.read(DT, 0);
  assert.equal(input.device, 'keyboard', 'an idle pad changes nothing');
  press(pad, 7, 1);
  assert.equal(input.read(DT, 0).throttle, 1);
  assert.equal(input.device, 'gamepad');
  t.down('KeyW');
  input.read(DT, 0);
  assert.equal(input.device, 'keyboard', 'a steadily held trigger does not take it back');
  t.up('KeyW');
  press(pad, 0);
  input.read(DT, 0);
  assert.equal(input.device, 'gamepad');
  t.pads[0] = null;
  const r = input.read(DT, 0);
  assert.deepEqual([r.throttle, r.handbrake, input.device], [0, 0, 'keyboard']);
});

test('a button already held when the pad appears is not an edge', () => {
  const t = fakeTarget();
  const pad = fakePad();
  press(pad, 9);
  t.pads.push(pad);
  const input = createInput(t);
  assert.equal(input.read(DT, 0).pause, false);
});

test('dispose removes every listener', () => {
  const t = fakeTarget();
  const input = createInput(t);
  assert.ok(t.count() > 0);
  input.dispose();
  assert.equal(t.count(), 0);
});

test('back is an edge on Escape and on pad button 1', () => {
  const t = fakeTarget();
  const input = createInput(t);
  assert.equal(input.read(DT, 0).back, false);
  t.down('Escape');
  assert.equal(input.read(DT, 0).back, true);
  assert.equal(input.read(DT, 0).back, false, 'only once');
  t.down('Escape', { repeat: true });
  assert.equal(input.read(DT, 0).back, false, 'repeat');
  t.up('Escape');
  const pad = fakePad();
  t.pads.push(pad);
  input.read(DT, 0);
  press(pad, 1);
  const r = input.read(DT, 0);
  assert.deepEqual([r.back, r.reset], [true, true], 'B is back in menus and reset while driving');
  assert.equal(input.read(DT, 0).back, false, 'pad only once');
  press(pad, 1, 0);
  input.read(DT, 0);
  for (const code of ['KeyW', 'KeyP', 'Backspace']) {
    t.down(code);
    assert.equal(input.read(DT, 0).back, false, code);
    t.up(code);
  }
});

/** Read for `seconds`; returns the last result. */
const wait = (input, seconds) => { let r; for (let t = 0; t < seconds; t += DT) r = input.read(DT, 20); return r; };

test('mouse movement looks around, holds for a moment and swings back softly without touching the driving', () => {
  const t = fakeTarget();
  const input = createInput(t);
  t.emit('mousemove', { movementX: 200, movementY: -100 });
  const r = input.read(DT, 20);
  assert.ok(r.lookX > 0.3 && r.lookY > 0.1, `right and up: ${r.lookX}, ${r.lookY}`);
  assert.deepEqual([r.steer, r.throttle, r.brake, input.device], [0, 0, 0, 'keyboard']);
  assert.equal(wait(input, 0.4).lookX, r.lookX, 'held for a moment');
  let last = r.lookX, step = 0;
  for (let k = 0; k < 180; k++) { const x = input.read(DT, 20).lookX; assert.ok(x <= last && x >= 0, 'no overshoot'); step = Math.max(step, last - x); last = x; }
  assert.equal(last, 0);
  assert.ok(step < 0.03, `no jump on the way back: ${step}`);
  t.emit('mousemove', { movementX: -9999, movementY: 9999 });
  const far = input.read(DT, 20);
  assert.deepEqual([far.lookX, far.lookY], [-1, -1], 'limited');
  input.release();
  assert.deepEqual([input.read(DT, 20).lookX, input.read(DT, 20).lookY], [0, 0], 'a menu drops it');
});

test('the right stick looks around while it is held, on standard pads only', () => {
  const t = fakeTarget();
  const input = createInput(t);
  const pad = fakePad();
  t.pads.push(pad);
  input.read(DT, 20);
  pad.axes[2] = 1; pad.axes[3] = -1;
  assert.ok(input.read(DT, 20).lookX < 0.3, 'eases in');
  const r = wait(input, 2);
  assert.ok(r.lookX > 0.95 && r.lookY > 0.95, `right and up: ${r.lookX}, ${r.lookY}`);
  assert.deepEqual([r.steer, r.throttle, r.brake], [0, 0, 0]);
  pad.axes[2] = pad.axes[3] = 0.05;
  assert.ok(input.read(DT, 20).lookX > 0.85, 'swings back softly');
  assert.equal(wait(input, 3).lookX, 0);

  const other = fakeTarget(), odd = createInput(other);
  other.pads.push(fakePad({ mapping: '', axes: [0, 0, -1, -1] }));
  assert.equal(wait(odd, 1).lookX, 0, 'a trigger resting on axis 2 does not turn the view');
});

test('C and the pressed right stick look back while held; the camera changes with V only', () => {
  const t = fakeTarget();
  const input = createInput(t);
  const pad = fakePad();
  t.pads.push(pad);
  assert.equal(input.read(DT, 20).lookBack, false);
  t.down('KeyC');
  for (let k = 0; k < 3; k++) { const r = input.read(DT, 20); assert.deepEqual([r.lookBack, r.camera, r.throttle, r.steer], [true, false, 0, 0]); }
  t.up('KeyC');
  assert.equal(input.read(DT, 20).lookBack, false);
  press(pad, 11);
  assert.equal(input.read(DT, 20).lookBack, true);
  press(pad, 11, 0);
  assert.equal(input.read(DT, 20).lookBack, false);
  t.down('KeyC');
  input.release();
  assert.equal(input.read(DT, 20).lookBack, false, 'a menu drops it');
});

test('the sensitivity scales the mouse and the stick, bad values are ignored', () => {
  const turn = (speed, move) => {
    const t = fakeTarget(), input = createInput(t), pad = fakePad();
    if (speed !== undefined) input.lookSpeed = speed;
    t.pads.push(pad);
    input.read(DT, 20);
    move(t, pad);
    return input.read(DT, 20).lookX;
  };
  const mouse = (t) => t.emit('mousemove', { movementX: 50, movementY: 0 }), stick = (t, pad) => { pad.axes[2] = 1; };
  assert.ok(Math.abs(turn(2, mouse) - 2 * turn(1, mouse)) < 1e-9);
  assert.ok(turn(3, stick) > 1.5 * turn(1, stick) && turn(0.2, stick) < 0.5 * turn(1, stick));
  for (const bad of [NaN, 0, -1, 'fast', undefined]) assert.equal(turn(bad, mouse), turn(1, mouse));
});

test('at a pump: Enter opens and accepts, A and D choose while they still steer', () => {
  const target = new EventTarget(), input = createInput(target), key = (type, code) => { const e = new Event(type); e.code = code; target.dispatchEvent(e); };
  key('keydown', 'Enter'); let r = input.read(1 / 60, 0); assert.deepEqual([r.use, r.accept, r.choose], [true, true, 0]);
  key('keydown', 'KeyD'); r = input.read(1 / 60, 0); assert.deepEqual([r.use, r.choose, r.steer > 0], [false, 1, true]);
  r = input.read(1 / 60, 0); assert.equal(r.choose, 0, 'once per press'); key('keyup', 'KeyD');
  key('keydown', 'ArrowLeft'); assert.equal(input.read(1 / 60, 0).choose, -1); input.dispose();
});

test('signals: J, L and K, LB and RB, both together are the hazard lights; H and D-pad down flash while held', () => {
  const t = fakeTarget(), pad = fakePad();
  t.pads.push(pad);
  const input = createInput(t);
  input.read(DT, 20);
  for (const [code, want] of [['KeyJ', 'left'], ['KeyL', 'right'], ['KeyK', 'hazard']]) {
    t.down(code);
    assert.deepEqual([input.read(DT, 20).signal, input.read(DT, 20).signal ?? null], [want, null]);
    t.up(code);
  }
  t.down('KeyH');
  assert.deepEqual([input.read(DT, 20).flash, input.read(DT, 20).flash], [true, true]);
  t.up('KeyH');
  assert.equal(!!input.read(DT, 20).flash, false);
  press(pad, 13);
  assert.equal(input.read(DT, 20).flash, true);
  press(pad, 13, 0);
  assert.equal(!!input.read(DT, 20).flash, false);
  const tap = (...buttons) => { const got = []; got.add = (v) => got.push(v); for (const b of buttons) { press(pad, b); for (let i = 0; i < 3; i++) got.add(input.read(DT, 20).bumper); } for (let i = 0; i < 20; i++) got.add(input.read(DT, 20).bumper); for (const b of buttons) press(pad, b, 0); for (let i = 0; i < 20; i++) got.add(input.read(DT, 20).bumper); return got.filter(Boolean); };
  assert.deepEqual([tap(4), tap(5), tap(4, 5)], [['left'], ['right'], ['hazard']]);
});
