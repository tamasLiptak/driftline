// DRIFTLINE input: keyboard with speed-dependent steering, plus a polled gamepad.
// See CONTRACT.md "Input". Held values come from a set of KeyboardEvent codes, edges live
// until the next read().

const HELD_KEYS = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake',
  ShiftLeft: 'boost', ShiftRight: 'boost', KeyF: 'boost',
  KeyC: 'lookBack', KeyH: 'flash'
};
const EDGE_KEYS = {
  KeyE: 'shiftUp', KeyQ: 'shiftDown', KeyV: 'camera', Backspace: 'reset',
  KeyT: 'restart', KeyR: 'radio', KeyN: 'song', KeyB: 'window', KeyJ: 'signalLeft', KeyL: 'signalRight', KeyK: 'signalBoth', Escape: ['pause', 'back'], KeyP: 'pause', Enter: 'use', NumpadEnter: 'use',
  // Also held keys: a press moves the choice at a pump.
  KeyA: 'prev', ArrowLeft: 'prev', KeyD: 'next', ArrowRight: 'next'
};
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace']);
const FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

// Standard gamepad mapping.
const PAD = { handbrake: 0, boost: 2, brake: 6, throttle: 7, lookBack: 11, flash: 13, left: 4, right: 5 };
/** s in which LB and RB count as pressed together. */
const BUMPER_WAIT = 0.12;
// LB and RB shift by hand and are the turn signals of an automatic; D-pad down is also the headlight flash.
// B is "reset car" while driving and "back" in menus, D-pad left and right are the radio or the choice at a pump; whoever reads the input picks one.
const PAD_EDGES = { 0: 'accept', 13: 'use', 14: ['prev', 'radio'], 15: ['next', 'song'], 5: ['shiftUp', 'bumperRight'], 4: ['shiftDown', 'bumperLeft'], 12: 'camera', 1: ['reset', 'back'], 3: 'restart', 9: 'pause' };
/** Add one edge name or a list of them. */
const addEdges = (edges, names) => { for (const n of [].concat(names)) edges.add(n); };
const STICK_DEADZONE = 0.12;
const TRIGGER_DEADZONE = 0.04;
const PAD_ACTIVITY = 0.12; // analog change that counts as "used"

// Digital steering, all as seconds for one unit of lock (center to full).
const BUILD_SLOW = 0.14;   // at a standstill
const BUILD_FAST = 0.42;   // at FULL_EFFECT_SPEED and above
const COUNTER_SLOW = 0.08; // crossing to the other side, whole way from lock to lock
const COUNTER_FAST = 0.15;
const RETURN_TIME = 0.15;
const FULL_EFFECT_SPEED = 45; // m/s

// Looking around: mouse movement adds up, the right stick points. Without input the view swings back.
const LOOK_PIXELS = 450;   // mouse way from the middle to the limit at lookSpeed 1
const LOOK_HOLD = 0.6;     // s the view stays after the last mouse movement
const LOOK_FOLLOW = 10;    // 1/s, how fast the view follows the stick at lookSpeed 1
const LOOK_RETURN = 4;     // 1/s, reached softly over LOOK_SOFT seconds
const LOOK_SOFT = 0.4;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const clamp1 = (v) => Math.min(1, Math.max(-1, v));
const finite = (v) => (Number.isFinite(v) ? v : 0);
const isFormControl = (el) => !!el && (FORM_TAGS.has(el.tagName) || el.isContentEditable === true);

function stickCurve(raw) {
  const a = clamp01((Math.abs(finite(raw)) - STICK_DEADZONE) / (1 - STICK_DEADZONE));
  return a === 0 ? 0 : Math.sign(raw) * (0.55 * a + 0.45 * a * a * a);
}

function buttonValue(pad, i) {
  const b = pad.buttons[i];
  if (b === undefined) return 0;
  if (typeof b === 'number') return b;
  return b.value || (b.pressed ? 1 : 0);
}

const triggerValue = (pad, i) => clamp01((buttonValue(pad, i) - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE));

/**
 * Create the input reader.
 * @param {EventTarget} [target] window, or a stand-in with addEventListener/removeEventListener
 *   (and optionally `navigator.getGamepads`) for tests
 */
export function createInput(target = window) {
  const held = new Set();
  const edges = new Set();
  const padStates = new Map(); // pad index -> { pressed: boolean[], analog: number[] }
  const padSeen = new Set();   // pollPads() scratch, kept so polling makes no garbage
  let steer = 0;
  let lastDir = 0;        // most recently pressed direction
  let countering = false; // moving from one side to the other without a stop in the center
  let bumper = null, bumperWait = 0; // a bumper that was pressed, s until it counts alone
  let activePad = -1;
  let device = 'keyboard';
  let lookX = 0, lookY = 0; // -1..1, + = right and up
  let lookIdle = 0;         // s since the last mouse movement
  let lookSpeed = 1;        // player setting

  function release() {
    held.clear();
    edges.clear();
    padStates.clear(); // buttons held right now will not count as fresh presses
    steer = 0;
    countering = false;
    bumper = null;
    lookX = lookY = lookIdle = 0;
  }

  // Windows drops one keyup when both Shift keys were down.
  function dropStaleShift(e) {
    if (e.shiftKey === false) {
      held.delete('ShiftLeft');
      held.delete('ShiftRight');
    }
  }

  function onKeyDown(e) {
    dropStaleShift(e);
    if (isFormControl(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PREVENT.has(e.code)) e.preventDefault();
    // Repeats never start anything: a key held across a menu or a focus change must be pressed again.
    if (e.repeat) return;
    const action = HELD_KEYS[e.code];
    const edge = EDGE_KEYS[e.code];
    if (!action && !edge) return;
    device = 'keyboard';
    if (edge) addEdges(edges, edge);
    if (action) {
      held.add(e.code);
      if (action === 'left') lastDir = -1;
      if (action === 'right') lastDir = 1;
    }
  }

  function onKeyUp(e) {
    held.delete(e.code);
    dropStaleShift(e);
  }

  function onMouseMove(e) {
    const dx = finite(e.movementX), dy = finite(e.movementY);
    if (dx === 0 && dy === 0) return;
    lookX = clamp1(lookX + dx * lookSpeed / LOOK_PIXELS);
    lookY = clamp1(lookY - dy * lookSpeed / LOOK_PIXELS);
    lookIdle = 0;
  }

  function updateLook(dt, stickX, stickY) {
    if (stickX !== 0 || stickY !== 0) {
      const k = 1 - Math.exp(-LOOK_FOLLOW * lookSpeed * dt);
      lookX += (stickX - lookX) * k;
      lookY += (stickY - lookY) * k;
      lookIdle = LOOK_HOLD; // let go: back at once, a held stick already holds the view
      return;
    }
    lookIdle += dt;
    const back = Math.exp(-LOOK_RETURN * clamp01((lookIdle - LOOK_HOLD) / LOOK_SOFT) * dt);
    lookX = Math.abs(lookX) < 1e-3 ? 0 : lookX * back;
    lookY = Math.abs(lookY) < 1e-3 ? 0 : lookY * back;
  }

  const listeners = { keydown: onKeyDown, keyup: onKeyUp, mousemove: onMouseMove, blur: release, visibilitychange: release };
  for (const [type, fn] of Object.entries(listeners)) target.addEventListener(type, fn);

  // Read a few times per frame: Set.forEach with one fixed callback makes no iterator garbage.
  let probe = '', probeHit = false;
  const probeCode = (code) => { if (HELD_KEYS[code] === probe) probeHit = true; };
  function isHeld(action) {
    probe = action;
    probeHit = false;
    held.forEach(probeCode);
    return probeHit;
  }

  function updateSteer(dt, speed) {
    const left = isHeld('left'), right = isHeld('right');
    const dir = left && right ? lastDir : (right ? 1 : 0) - (left ? 1 : 0);
    if (dir === 0) countering = false;
    else if (steer * dir < 0) countering = true;
    else if (steer === dir) countering = false;

    const k = clamp01(speed / FULL_EFFECT_SPEED);
    let time = RETURN_TIME;
    if (dir !== 0) {
      time = countering
        ? COUNTER_SLOW + (COUNTER_FAST - COUNTER_SLOW) * k
        : BUILD_SLOW + (BUILD_FAST - BUILD_SLOW) * k;
    }
    const step = dt / time;
    const gap = dir - steer;
    steer = Math.abs(gap) <= step ? dir : steer + Math.sign(gap) * step;
  }

  /** Poll all pads, collect edges, and return the one used last (or null). */
  function pollPads() {
    const nav = target.navigator ?? globalThis.navigator;
    let pads = [];
    try { pads = nav?.getGamepads?.() ?? []; } catch { /* blocked by a permissions policy */ }

    const seen = padSeen;
    seen.clear();
    let current = null;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      seen.add(pad.index);
      const pressed = Array.from(pad.buttons, (_, i) => buttonValue(pad, i) > 0.5);
      const analog = [stickCurve(pad.axes[0]), triggerValue(pad, PAD.brake), triggerValue(pad, PAD.throttle),
        // Other mappings may have a trigger here that rests at -1.
        pad.mapping === 'standard' ? stickCurve(pad.axes[2]) : 0, pad.mapping === 'standard' ? -stickCurve(pad.axes[3]) : 0];
      const prev = padStates.get(pad.index);
      if (!prev) {
        // First sight: a button that is already down is not a press.
        padStates.set(pad.index, { pressed, analog: [0, 0, 0, 0, 0] });
      } else {
        let used = false;
        for (let i = 0; i < pressed.length; i++) {
          if (!pressed[i] || prev.pressed[i]) continue;
          used = true;
          if (PAD_EDGES[i]) addEdges(edges, PAD_EDGES[i]);
        }
        prev.pressed = pressed;
        if (analog.some((v, i) => Math.abs(v - prev.analog[i]) > PAD_ACTIVITY)) {
          prev.analog = analog;
          used = used || analog.some((v) => v !== 0);
        }
        if (used) {
          activePad = pad.index;
          device = 'gamepad';
        }
      }
      if (activePad === -1 || pad.index === activePad) current = { pad, analog };
    }
    for (const index of padStates.keys()) if (!seen.has(index)) padStates.delete(index);
    if (activePad !== -1 && !seen.has(activePad)) {
      activePad = -1;
      device = 'keyboard';
    }
    return current;
  }

  return {
    /**
     * Current input. Call once per rendered frame: edges are reported by exactly one read.
     * @param {number} dt seconds since the last read
     * @param {number} speed m/s, slows down digital steering
     */
    read(dt, speed) {
      updateSteer(Math.max(0, finite(dt)), Math.abs(finite(speed)));
      const out = {
        throttle: isHeld('throttle') ? 1 : 0,
        brake: isHeld('brake') ? 1 : 0,
        steer,
        handbrake: isHeld('handbrake') ? 1 : 0,
        boost: isHeld('boost'),
        lookX: 0, lookY: 0, lookBack: isHeld('lookBack'),
        shift: 0, camera: false, reset: false, restart: false, pause: false, back: false,
        radio: false, song: false, window: false, flash: isHeld('flash'), signal: null, bumper: null,
        use: false, accept: false, choose: 0
      };
      const current = pollPads();
      updateLook(Math.max(0, finite(dt)), current ? current.analog[3] : 0, current ? current.analog[4] : 0);
      out.lookX = lookX;
      out.lookY = lookY;
      if (current) {
        const [padSteer, padBrake, padThrottle] = current.analog;
        out.throttle = Math.max(out.throttle, padThrottle);
        out.brake = Math.max(out.brake, padBrake);
        if (Math.abs(padSteer) > Math.abs(out.steer)) out.steer = padSteer;
        if (buttonValue(current.pad, PAD.handbrake) > 0.5) out.handbrake = 1;
        if (buttonValue(current.pad, PAD.boost) > 0.5) out.boost = true;
        if (buttonValue(current.pad, PAD.lookBack) > 0.5) out.lookBack = true;
        if (buttonValue(current.pad, PAD.flash) > 0.5) out.flash = true;
        // The first bumper waits a moment for the other one: two thumbs never come down in the same frame.
        const left = edges.has('bumperLeft'), right = edges.has('bumperRight');
        if ((left && right) || (left && bumper === 'right') || (right && bumper === 'left')) { out.bumper = 'hazard'; bumper = null; } else if (left || right) { bumper = left ? 'left' : 'right'; bumperWait = BUMPER_WAIT; }
        else if (bumper && (bumperWait -= dt) <= 0) { out.bumper = bumper; bumper = null; }
      }
      out.shift = (edges.has('shiftUp') ? 1 : 0) - (edges.has('shiftDown') ? 1 : 0);
      out.camera = edges.has('camera');
      out.reset = edges.has('reset');
      out.restart = edges.has('restart');
      out.pause = edges.has('pause');
      out.back = edges.has('back');
      out.radio = edges.has('radio');
      out.song = edges.has('song');
      out.window = edges.has('window');
      out.signal = edges.has('signalBoth') ? 'hazard' : edges.has('signalLeft') ? 'left' : edges.has('signalRight') ? 'right' : null;
      out.use = edges.has('use');
      out.accept = out.use || edges.has('accept');
      out.choose = (edges.has('next') ? 1 : 0) - (edges.has('prev') ? 1 : 0);
      edges.clear();
      return out;
    },
    /** 'keyboard' or 'gamepad', whichever was used last. */
    get device() { return device; },
    /** Sensitivity of looking around, 1 = normal (Settings): mouse way and how fast the view follows the stick. */
    get lookSpeed() { return lookSpeed; },
    set lookSpeed(v) { if (Number.isFinite(v) && v > 0) lookSpeed = v; },
    /** Let go of everything, e.g. when a menu opens or closes. */
    release,
    /** Remove all listeners. */
    dispose() {
      for (const [type, fn] of Object.entries(listeners)) target.removeEventListener(type, fn);
      release();
    }
  };
}
