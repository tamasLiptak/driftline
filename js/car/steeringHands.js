// Hand-over-hand steering for the driver's two hands: a pure state machine, no three.js, no clock.
//
// Angles are on the steering wheel rim, seen by the driver: 0 = 12 o'clock, + = clockwise. `wheel` is the
// steering wheel angle (+ = turned clockwise, to the right). A hand that holds the rim rides along with it:
// grip = wheel + offset. Regrips follow a fixed pattern over the wheel angle, so the hands end up in the same
// places for the same wheel angle, whichever way the wheel got there:
// - up to about 90 degrees both hands ride along from 9 and 3 o'clock;
// - past that, the hand that would cross the top lets go first and grips again lower on its own side, then the
//   other hand, which has been pulled past the bottom, lets go and grips again higher up on its side; and so on;
// - the way back runs the same pattern in reverse, with some hysteresis, until both are home again.
// While the wheel is held still, a hand left in an awkward place moves back toward 9 or 3 o'clock.
// A wheel that spins faster than 3 rev/s runs through loosely closed hands that stay at the rim, near 9 and 3
// o'clock; they close round it once it calms down, or after MAX_FREE seconds at the latest.
//
// On top of the steering, in this order:
// - Handbrake: the right hand goes to the lever, even in the middle of its own regrip or a gear change; if the left
//   hand is regripping, the right one waits until the left one holds, so the wheel is never let go.
// - Gear change: the right hand goes to the knob, then the stick moves, and the hand waits there a moment for the next
//   change. Not while the wheel is turned far or turns fast: then the stick moves alone.
// - Nitro: the thumb of one hand presses the button on its spoke, if the hand holds the rim beside it.
// - Idle: after seconds of calm the hands loosen their fingers, take a new grip or rest a little lower.
//
// A hand leaves what it holds in this order: the fingers open far enough to clear the bar, then the hand goes. When it is
// there, they close.
//
// Everything that travels runs on curves whose place, speed and acceleration have no step, also when it is turned
// round halfway. The time runs in steps of at most STEP_MAX, so the frame rate hardly changes the path.

/** Steering wheel angle per road wheel angle. */
export const WHEEL_RATIO = 7.5;
/** right.lever from here on: the closed hand is at the grip of the handbrake, and the handbrake turns with it. */
export const LEVER_AT = 0.5;

const HALF = Math.PI / 2;
const STEP_MAX = 1 / 240;    // s
const PAUSE = 0.25;          // s, a longer frame (pause, hitch) puts the holding hands straight into place
const TOP = 0.05;            // rad past 12 o'clock where the top hand lets go
const B1 = HALF + TOP;       // wheel angle of the first regrip
const GAP = 0.7;             // wheel angle between the top hand's regrip and the bottom hand's
const STEP = 2.3;            // rad a hand jumps back on the rim; also the wheel angle of one full cycle
const HYST = 0.25;           // rad, the way back regrips this much later
const SOFT_TOP = TOP + 0.1;  // a hand gripped off the pattern regrips once it passes these
const SOFT_BOTTOM = Math.PI + TOP + GAP + 0.1;
const HARD_TOP = 0.45;       // rad past 12 o'clock a held hand never goes: the rim slides through it
const HARD_BOTTOM = Math.PI + 1.0; // and the same past 12 o'clock the long way round
const LAND_BOTTOM = 3;       // rad from 12 o'clock on its own side: lower than this no regrip lands, however far the wheel has run on
const LONE_FROM = 1.8, LONE_TO = 2.4; // rad from 12 o'clock on its own side: how low the wheel takes a hand that steers alone
const COMFY = 2.3;           // rad from 12 o'clock on its own side: farther than this, a still hand goes home
const COMFY_TOP = 0.05;      // and this far past the top
const STILL = 1.0, STILL_TIME = 0.12; // rad/s and s: the wheel counts as held still
const TIDY = 0.15, TIDY_TIME = 0.5, STRAIGHT = 0.6; // rad off the pattern, s of still wheel, rad of wheel: a hand left there goes back
const REGRIP = 0.14, REGRIP_MAX = 0.19, REGRIP_PER_RAD = 0.03; // s, one regrip until the hand is there: longer for a longer way
const LIFT_TIME = 0.058, DROP_TIME = 0.1; // s off the rim or back on it; back on it when a regrip is broken off
const SETTLE = 0.04;         // s a hand holds before the other one may let go
const SPIN_ON = 6 * Math.PI; // rad/s, faster than this the wheel spins through loose hands
const SPIN_OFF = 3 * Math.PI; // rad/s, and slower than this for CALM seconds it is caught again
const CALM = 0.1;
const MAX_FREE = 0.4;        // s, a driver grabs a busy wheel again after this even if it still turns fast
const REARM = 0.3;           // s a busy wheel is held then before it can spin free again
const FREE_REST = 0.5, FREE_TIME = 0.18; // rad from 9 or 3 o'clock and s: where and how soon a loose hand comes to rest
const TAU_SLOW = 0.04, TAU_FAST = 0.012; // s, rate filters: spins, reaches and rest go by the fast one
const TAU_SLIP = 0.03;       // s, a hand takes up the speed of what it grabs, or loses that of what it lets go
const TAU_BEYOND = 0.06;     // s, a regrip broken off beyond the hard limits comes back inside them
const LEVER_ON = 0.05;       // handbrake input that sends the right hand to the lever
const LEVER_GO = 0.2, LEVER_BACK = 0.24; // s to the handbrake and back; the fingers open for about 0.02 s before it
const HAUL = 0.12;           // s to pull it, and to let it back
const COMMIT = 0.5;          // of the way: a hand that has come this far pulls, even if the handbrake was only tapped
const AWAY_EASE = 12, AWAY_RATE = 40; // 1/s, how fast the place on the rim an absent hand comes back to follows the pattern; rad/s, at most
const AWAY_GAIN = 900;       // rad/s², how soon such a hand takes up the speed of the wheel
const KNOB_GO = 0.22, KNOB_BACK = 0.24;   // s from the wheel to the gear knob and back, and the same for the fingers before
const WAIT_UP = 0.35, WAIT_DOWN = 0.6;    // s the hand stays on the knob after a change; downshifts come in series
const STICK_TIME = 0.1, STICK_CROSS = 0.04; // s for a change within a gate, and more per gate across
const REACH_TURN = 1.0, REACH_RATE = 6.5, REACH_QUIET = 0.2; // rad, rad/s and s: how quiet the wheel is before a reach
const REACH_AHEAD = 0.3;     // s, and how far ahead it must look quiet: as long as the way there, and a bit
const LEAVE_TURN = 1.3, LEAVE_RATE = 9;   // rad, rad/s: past these the hand comes back from the knob to steer
const OPEN = 0.6;            // `open` of a hand in the air; from 0.5 on the fingers clear the bar, at 0.7 they would lie in it again
const LOOSE = 0.5 / OPEN, OPEN_IDLE = 0.4; // share of it round a spinning rim; `open` for a new grip in the idle time, at most
const UNCURL = 0.035, CURL = 0.07, GRAB = 0.045; // s the fingers take to open, to close, and to close round the handbrake
const CLEAR = 0.4;           // share of OPEN at which the hand starts to leave; it is still slow then, the fingers stay ahead of it
const LAND = 0.02;           // s before the hand is there the fingers start to close
const LIFTED = 0.05;         // of lift: below it the hand counts as on the rim
const LOOSEN = 0.25;         // of the pull: here the fingers open when the lever goes back
const BESIDE = 0.2;          // rad off 9 or 3 o'clock on the wheel: farther away the thumb does not reach the button
const PRESS = 0.08, UNPRESS = 0.12; // s
const IDLE_AFTER = 2.2, IDLE_TURN = 0.35, IDLE_RATE = 1.5; // s of calm; rad and rad/s the wheel may still move
const IDLE_LOW = 0.45, IDLE_SHIFT = 0.1; // rad, the lower resting place and the way of a new grip
const PLAY_TIME = 1.1, GRIP_TIME = 0.55, LOW_TIME = 0.8, IDLE_END = 0.18, LOW_END = 0.3; // s
const EPS = 1e-6;
const NONE = Object.freeze({});

/** Wheel angle of the k-th regrip (k >= 1) on the way to the right. */
function boundary(k) {
  const m = Math.floor((k - 1) / 2);
  return B1 + (k % 2 === 1 ? 0 : GAP) + m * STEP;
}

/** Rim offsets of both hands for pattern segment k (signed: + = right of centre). */
function offsets(k, out) {
  const n = Math.abs(k), top = Math.ceil(n / 2), bottom = Math.floor(n / 2);
  if (k >= 0) { out.left = -HALF - STEP * top; out.right = HALF - STEP * bottom; }
  else { out.right = HALF + STEP * top; out.left = -HALF + STEP * bottom; }
  return out;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const travel = (t) => smooth((t - 0.08) / 0.84); // way along the rim over one regrip
const wave = (x) => Math.sin(Math.PI * x) ** 2;
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const finite = (x, or) => (Number.isFinite(x) ? x : or);

/** A value that travels to a target in a fixed time (fifth order curve). It can be sent elsewhere at any moment without a step. */
const glide = (x = 0) => ({ x, v: 0, a: 0, to: x, t: 0, T: 0, x0: x, v0: 0, a0: 0, c3: 0, c4: 0, c5: 0 });

function put(g, x) { g.x = g.to = x; g.v = g.a = g.T = 0; }

function send(g, to, T) {
  const d = to - g.x, v = g.v * T, a = g.a * T * T;
  g.x0 = g.x; g.v0 = v; g.a0 = a;
  g.c3 = 10 * d - 6 * v - 1.5 * a;
  g.c4 = -15 * d + 8 * v + 1.5 * a;
  g.c5 = 6 * d - 3 * v - 0.5 * a;
  g.to = to; g.t = 0; g.T = T;
}

function run(g, dt) {
  if (g.T === 0) return;
  g.t += dt;
  if (g.t >= g.T - EPS) { put(g, g.to); return; }
  const s = g.t / g.T;
  g.x = g.x0 + s * (g.v0 + s * (g.a0 / 2 + s * (g.c3 + s * (g.c4 + s * g.c5))));
  g.v = (g.v0 + s * (g.a0 + s * (3 * g.c3 + s * (4 * g.c4 + s * 5 * g.c5)))) / g.T;
  g.a = (g.a0 + s * (6 * g.c3 + s * (12 * g.c4 + s * 20 * g.c5))) / (g.T * g.T);
}

/** Send `g` to `to` unless it is already on the way; a short rest of the way takes at least half the time. */
function aimAt(g, to, T) {
  if (g.to === to) return;
  if (g.x === to && g.v === 0) put(g, to);
  else send(g, to, T * (0.5 + 0.5 * Math.min(1, Math.abs(to - g.x))));
}

/** On its way, and not nearly there. */
const underway = (g) => g.T > 0 && g.T - g.t > LAND;

/** Let a phase 0..1 that is the same at both ends run on to the nearer end. */
function finishPhase(g) {
  if (g.x > 0 && (g.T === 0 || g.T - g.t > IDLE_END)) send(g, g.x > 0.5 ? 1 : 0, IDLE_END);
}

/** Gates of the gear lever. */
const gateX = (gear) => (gear < 0 || gear > 4 ? 1 : gear > 2 ? 0 : gear > 0 ? -1 : 0);
const gateY = (gear) => (gear === 0 ? 0 : gear > 0 && gear % 2 === 1 ? 1 : -1);

function makeHand(side) {
  return {
    side,                   // -1 = left, +1 = right: the side of the wheel the hand lives on
    grip: side * HALF, attached: true, open: 0, moving: 0, onLever: false,
    lift: 0,                // 0..1, how far the hand is off the rim toward the driver
    lever: 0,               // right hand only: 0 = on the wheel, LEVER_AT = at the handbrake, 1 = fully pulled
    knob: 0,                // right hand only: 0 = on the wheel, 1 = on the gear knob
    button: 0,              // 0..1, the thumb presses the nitro button on the upper spoke of its side
    rest: 0,                // 0..1, phase of one idle finger play; 1 is 0 again
    mode: 'held',           // 'held' | 'move' | 'free' | 'lever' | 'shift'
    offset: side * HALF,    // on the rim, seen from the wheel
    base: side * HALF,      // the same without the idle resting place
    pattern: side * HALF,   // the pattern's offset when the hand last gripped
    home: false,            // the current move goes to 9 or 3 o'clock instead of the pattern
    from: 0, t: 0, dur: REGRIP, since: 1,
    aim: side * HALF,       // while moving: the pattern offset it is going to, fixed when the move starts
    speed: 0,               // rad/s of the grip
    slip: 0,                // rad/s: held = along the rim, dying out; moving = what is left of the speed it had
    slide: glide(side * HALF), // place of a loose hand
    beyond: 0,              // rad past the hard limits it was let go in the air, dying out
    air: glide(),           // lift
    fingers: glide(),       // 0 = closed, 1 = OPEN
    press: glide(),
    play: glide(), regrip: glide(), low: glide(), // idle: finger play, new grip, lower resting place
  };
}

/** What the hands start with: wheel angle and its speeds (rad, rad/s), times (s) and the seed of the idle habits. */
const START = () => ({ last: 0, slow: 0, fast: 0, calm: 0, still: 0, freeTime: 0, held: REARM, wait: 0, quiet: REACH_QUIET, idle: 0, pause: 0, seed: 7 });
const STAY = () => ({ sx: 0, sy: 0, ex: 0, ey: 0, t: 0, T: 0 });

/**
 * @returns {{update(wheel: number, handbrake: number, dt: number, more?: object): void, reset(wheel?: number, gear?: number): void, left: object, right: object, stick: {x: number, y: number}}}
 *   left/right are HandState: { grip, attached, open, moving, onLever, lift, lever, knob, button, rest, mode } for the view.
 *   stick: the gear lever, x across the gates (-1 = 1 and 2, 0 = 3 and 4, 1 = 5 and R), y along them (+1 = forward: 1, 3, 5).
 */
export function createSteeringHands() {
  const left = makeHand(-1), right = makeHand(1);
  const both = [left, right];
  const want = { left: 0, right: 0 };
  const stick = { x: 0, y: 0 };
  const knob = glide(), reach = glide(), haul = glide(); // the right hand: to the gear knob, to the handbrake, and the pull there
  // Numbers that change in every step live in one object: a closure variable would get a new box on the heap for each write.
  const now = START(), way = STAY(); // way: the stick from, to, time
  let ready = false, k = 0, spinning = false, pulling = false, presser = null, gear = NaN, gearX = 0, gearY = 0, waitFor = WAIT_UP;

  const patternOf = (h) => (h === left ? want.left : want.right);
  // Own side measured from 12 o'clock: + = toward the far side (past the top), for both hands alike.
  const past = (h, g) => -h.side * g;
  // A move keeps the pattern it started with, so a regrip point passed in the middle of it cannot make the hand
  // jump; if the pattern moved on meanwhile, the hand simply regrips again afterwards.
  const moveTarget = (h, w) => (h.home ? h.side * HALF : -h.side * clamp(past(h, w + h.aim), -LAND_BOTTOM, HARD_TOP));
  // Where a held hand at rim angle g ends up: the rim slides through it past the hard limits.
  const clampGrip = (h, g, beyond = 0) => -h.side * clamp(past(h, g), -HARD_BOTTOM - beyond, HARD_TOP + beyond);
  const holds = (h) => h.mode === 'held' && h.since >= SETTLE;
  const random = () => (now.seed = now.seed * 16807 % 2147483647) / 2147483647;

  function segment(w) {
    for (;;) {
      if (k >= 0 && w >= boundary(k + 1)) k++;
      else if (k > 0 && w < boundary(k) - HYST) k--;
      else if (k <= 0 && w <= -boundary(1 - k)) k--;
      else if (k < 0 && w > -boundary(-k) + HYST) k++;
      else break;
    }
    offsets(k, want);
  }

  /** Grab the rim where the hand is. `rate`: speed of the wheel, which the hand takes up. */
  function hold(h, w, rate) {
    h.pattern = h.mode === 'move' && !h.home ? h.aim : patternOf(h);
    h.slip = h.mode === 'move' ? 0 : h.speed - rate; // rad/s along the rim, dies out
    h.mode = 'held';
    h.since = 0;
    h.base = h.grip - w;
    h.home = false;
  }

  /** Leave the rim: what belongs to a holding hand becomes part of its place. */
  function leave(h, mode) {
    // A hand just off the rim may still run on past where a holding hand stops.
    h.beyond = Math.abs(h.grip - clampGrip(h, h.grip));
    h.base = h.grip - now.last;
    put(h.low, 0);
    h.home = false;
    h.slip = h.speed;
    h.mode = mode;
  }

  function startMove(h, w, home) {
    leave(h, 'move');
    h.home = home;
    h.aim = patternOf(h);
    h.t = 0;
    // Always along its own side: the short way across the middle turns into the long one when the wheel comes back meanwhile.
    h.from = h.grip;
    h.dur = clamp(REGRIP + REGRIP_PER_RAD * (Math.abs(moveTarget(h, w) - h.from) - 0.6), REGRIP, REGRIP_MAX);
  }

  /** Why a held hand wants to let go: 'pattern', 'home' or ''. */
  function asks(h, w) {
    if (!holds(h)) return '';
    const off = Math.abs(h.base - patternOf(h));
    if (off > EPS && Math.abs(patternOf(h) - h.pattern) > EPS) return 'pattern'; // its own regrip point passed
    const p = past(h, h.grip);
    if (off > EPS && (p > SOFT_TOP || p < -SOFT_BOTTOM)) return 'pattern';       // gripped off the pattern, now too far
    if (now.still >= STILL_TIME && (p > COMFY_TOP || p < -COMFY)) return 'home';
    if (now.still >= TIDY_TIME && off > TIDY && Math.abs(w) < STRAIGHT) return 'pattern'; // left behind by a wild moment
    return '';
  }

  /** Which hand goes first when both want to: the one nearer to crossing the top. */
  function first(w, rate) {
    const l = past(left, left.grip), r = past(right, right.grip);
    if (l !== r) return l > r ? left : right;
    const s = w !== 0 ? w : rate;
    return s < 0 ? right : left;
  }

  /** The rim runs through loose hands. They come to rest near 9 and 3 o'clock, at the rim. */
  function spin(w, rate, dt) {
    if (!spinning) now.held += dt;
    if (!spinning && now.held >= REARM && Math.abs(now.fast) > SPIN_ON) {
      spinning = true;
      now.calm = now.freeTime = 0;
      for (const h of both) if (h.mode === 'held' || h.mode === 'move') {
        const home = h.side * HALF;
        leave(h, 'free');
        h.slide.x = h.grip; h.slide.v = h.speed; h.slide.a = 0;
        send(h.slide, home + clamp(h.slide.x + h.speed * TAU_SLIP - home, -FREE_REST, FREE_REST), FREE_TIME);
      }
    }
    if (!spinning) return;
    now.calm = Math.abs(now.fast) < SPIN_OFF ? now.calm + dt : 0;
    now.freeTime += dt;
    if (now.calm < CALM && now.freeTime < MAX_FREE) return;
    spinning = false;
    now.held = now.calm >= CALM ? REARM : 0;
    for (const h of both) if (h.mode === 'free') hold(h, w, rate);
  }

  /** A hand that holds the rim, the knob or the handbrake goes only with open fingers. */
  function go(g, dt) {
    const gripping = right.fingers.x < CLEAR && (reach.x === 0 || reach.x === 1) && (knob.x === 0 || knob.x === 1);
    if (!gripping) run(g, dt);
  }

  /** The right hand between wheel, gear knob and handbrake. */
  function errands(w, rate, pull, dt) {
    // While the left hand is in the air the right one keeps the wheel and goes a moment later.
    // A tap ends in a full pull if the hand is far enough on its way, else the hand turns round.
    pulling = pull ? right.mode === 'lever' || left.mode !== 'move' : pulling && reach.x >= COMMIT && haul.x < 1;
    if (pulling && right.mode !== 'lever') leave(right, 'lever');
    aimAt(haul, pulling && reach.x === 1 ? 1 : 0, HAUL);
    const there = pulling || haul.x > 0;
    aimAt(reach, there ? 1 : 0, there ? LEVER_GO : LEVER_BACK);

    now.quiet = Math.abs(now.fast) < REACH_RATE ? now.quiet + dt : 0;
    const shifting = gearX !== way.ex || gearY !== way.ey;
    const leftHolds = holds(left) && !asks(left, w) && !spinning && !pull;
    if (right.mode === 'shift') {
      if (!leftHolds || Math.abs(w) > LEAVE_TURN || Math.abs(now.slow) > LEAVE_RATE) aimAt(knob, 0, KNOB_BACK);
      else if (shifting) aimAt(knob, 1, KNOB_GO);
      else if (knob.x === 1 && way.T === 0 && (now.wait += dt) >= waitFor) aimAt(knob, 0, KNOB_BACK);
    } else if (shifting && leftHolds && holds(right) && !asks(right, w) && now.quiet >= REACH_QUIET
      && Math.max(Math.abs(w), Math.abs(w + now.fast * REACH_AHEAD)) <= REACH_TURN) {
      leave(right, 'shift');
      aimAt(knob, 1, KNOB_GO);
    } else aimAt(knob, 0, LEVER_GO);
    run(haul, dt);
    go(reach, dt);
    go(knob, dt);

    // The stick waits for a hand that is on its way, else it moves at once.
    if (way.T === 0 && shifting && !(right.mode === 'shift' && knob.to === 1 && knob.x < 1)) {
      way.sx = stick.x; way.sy = stick.y; way.ex = gearX; way.ey = gearY;
      way.t = now.wait = 0;
      way.T = STICK_TIME + STICK_CROSS * Math.abs(way.ex - way.sx);
    }
    if (way.T > 0) {
      way.t += dt;
      const q = way.t / way.T;
      if (q >= 1 - EPS) { stick.x = way.ex; stick.y = way.ey; way.T = 0; }
      else if (way.sx === way.ex) stick.y = way.sy + (way.ey - way.sy) * smooth(q);
      else { // out of the gate, across in neutral, into the other one
        stick.x = way.sx + (way.ex - way.sx) * smooth((q - 0.32) / 0.36);
        stick.y = q < 0.5 ? way.sy * (1 - smooth(q * 2)) : way.ey * smooth(q * 2 - 1);
      }
    }

    if ((right.mode === 'lever' || right.mode === 'shift') && reach.to === 0 && knob.to === 0 && reach.x === 0 && knob.x === 0) {
      if (!spinning) hold(right, w, rate);
      else { leave(right, 'free'); put(right.slide, right.grip); }
    }
  }

  /** One thumb presses, the left one if it can: the right hand may be needed for the gears. */
  function nitro(w, on, dt) {
    const beside = (h) => holds(h) && Math.abs(h.offset - h.side * HALF) < BESIDE;
    if (presser && !(on && beside(presser) && Math.abs(w) < STRAIGHT + 0.1)) {
      aimAt(presser.press, 0, UNPRESS);
      if (presser.press.x === 0) presser = null;
    }
    if (!presser && on && Math.abs(w) < STRAIGHT) presser = beside(left) ? left : beside(right) ? right : null;
    if (presser && on && beside(presser) && Math.abs(w) < STRAIGHT + 0.1) aimAt(presser.press, 1, PRESS);
    for (const h of both) run(h.press, dt);
  }

  /** Small habits of a driver with nothing to do. Every one is flat at its start and end; any input runs it to its nearer end. */
  function habits(w, relaxed, dt) {
    const ok = relaxed && Math.abs(w) < IDLE_TURN && Math.abs(now.fast) < IDLE_RATE && holds(left) && holds(right);
    now.idle = ok ? now.idle + dt : 0;
    if (now.idle < IDLE_AFTER) {
      now.pause = 0;
      for (const h of both) {
        finishPhase(h.play); finishPhase(h.regrip);
        aimAt(h.low, 0, LOW_END);
      }
    } else if ((now.pause -= dt) <= 0) {
      const h = random() < 0.5 ? left : right, what = random();
      now.pause = 1.5 + 2.5 * random();
      if (what < 0.4) send(h.play, 1, PLAY_TIME);
      else {
        const low = h.low.to > IDLE_LOW / 2, far = what > 0.65;
        send(h.regrip, 1, far ? LOW_TIME : GRIP_TIME);
        send(h.low, (low !== far ? IDLE_LOW : 0) + (far ? 0 : IDLE_SHIFT * (random() - 0.5) * 2), far ? LOW_TIME : GRIP_TIME);
      }
    }
    for (const h of both) {
      run(h.play, dt); run(h.regrip, dt); run(h.low, dt);
      if (h.play.x === 1) put(h.play, 0);
      if (h.regrip.x === 1) put(h.regrip, 0);
    }
  }

  /** Place one hand after everything is decided. */
  function place(h, w, dt) {
    const before = h.grip, gone = h === right ? knob.x + reach.x : 0; // gone: how far on its way to the knob or the handbrake
    h.beyond *= Math.exp(-dt / TAU_BEYOND);
    if ((knob.to === 1 || reach.to === 1) && gone > 0 && gone < 1) {
      // On its way out the hand lets the rim go on turning without it.
      h.grip = clampGrip(h, h.grip + h.slip * dt, h.beyond);
      h.slip *= Math.exp(-dt / TAU_SLIP);
      h.base = h.grip - w;
    } else if (h.mode === 'move') {
      h.t += dt / h.dur;
      h.from += h.slip * dt;
      h.slip *= Math.exp(-dt / TAU_SLIP);
      const to = moveTarget(h, w), rest = (1 - h.t) * h.dur;
      if (rest <= LIFT_TIME) { if (h.air.to === 1) send(h.air, 0, Math.max(rest, dt)); }
      else if (h.fingers.x >= CLEAR) aimAt(h.air, 1, LIFT_TIME);
      if (h.t < 1) h.grip = h.from + (to - h.from) * travel(h.t);
      else {
        h.grip = to;
        hold(h, w, 0);
      }
    } else if (h.mode === 'free') {
      run(h.slide, dt);
      h.grip = clampGrip(h, h.slide.x, h.beyond);
    } else {
      if (h.mode === 'held') {
        h.since += dt;
        h.base += h.slip * dt;
        h.slip *= Math.exp(-dt / TAU_SLIP);
      } else if (gone > 0) h.base += (patternOf(h) - h.base) * ease(AWAY_EASE, dt);
      else h.slip = h.speed; // still on the rim, the fingers are opening
      // Past the hard limits the rim slides through the hand instead of dragging the arm along.
      let to = w + h.base + h.side * h.low.x;
      // A hand that steers alone cannot regrip: the lower it gets, the more the rim slides through it.
      if (h === left && (right.mode === 'lever' || right.mode === 'shift') && h.side * (to - before) > 0) {
        to = before + (to - before) * (1 - smooth((h.side * before - LONE_FROM) / (LONE_TO - LONE_FROM)));
      }
      if (gone > 0) to = before + dt * clamp((to - before) / dt, Math.max(-AWAY_RATE, h.speed - AWAY_GAIN * dt), Math.min(AWAY_RATE, h.speed + AWAY_GAIN * dt));
      h.grip = clampGrip(h, to, h.beyond);
      h.base = h.grip - w - h.side * h.low.x;
    }
    h.speed = wrap(h.grip - before) / dt;
    if (h.mode !== 'move') aimAt(h.air, 0, DROP_TIME);
    run(h.air, dt);
    const open = inTheAir(h) ? 1 : h.mode === 'free' ? LOOSE : 0;
    aimAt(h.fingers, open, open > h.fingers.x ? UNCURL : h === right && reach.to === 1 ? GRAB : CURL);
    run(h.fingers, dt);
  }

  /** On its way or about to leave: the fingers are open, or open now. */
  function inTheAir(h) {
    if (h.mode === 'move') return (1 - h.t) * h.dur > LAND;
    if (h.air.x > LIFTED) return true;
    return h === right && (underway(knob) || underway(reach) || (reach.x === 1 && !pulling && haul.x < LOOSEN));
  }

  /** What the view reads. */
  function show(h, w) {
    h.offset = h.grip - w;
    h.attached = h.mode === 'held';
    h.onLever = h.mode === 'lever';
    h.moving = h.mode === 'move' ? Math.max(h.t, 1e-3) : 0;
    h.lift = clamp(h.air.x, 0, 1);
    h.open = clamp(Math.max(OPEN * h.fingers.x, OPEN_IDLE * wave(h.regrip.x)), 0, 1);
    if (h === right) {
      h.lever = clamp(LEVER_AT * reach.x + (1 - LEVER_AT) * haul.x, 0, 1);
      h.knob = clamp(knob.x, 0, 1);
    }
    h.button = clamp(h.press.x, 0, 1);
    h.rest = clamp(h.play.x, 0, 1);
  }

  function step(w, pull, boost, relaxed, dt) {
    const rate = (w - now.last) / dt;
    now.slow += (rate - now.slow) * ease(1 / TAU_SLOW, dt);
    now.fast += (rate - now.fast) * ease(1 / TAU_FAST, dt);
    now.still = Math.abs(now.fast) < STILL ? now.still + dt : 0;
    now.last = w;
    segment(w);
    spin(w, rate, dt);
    errands(w, rate, pull, dt);
    nitro(w, boost, dt);
    habits(w, relaxed && !pull && !boost && gearX === stick.x && gearY === stick.y, dt);
    // Start a regrip, while the other hand holds the wheel.
    if (!spinning) {
      const a = holds(right) ? asks(left, w) : '', b = holds(left) ? asks(right, w) : '';
      const go = a && b ? first(w, now.slow) : a ? left : b ? right : null;
      if (go) startMove(go, w, (go === left ? a : b) === 'home');
    }
    place(left, w, dt);
    place(right, w, dt);
  }

  return {
    left, right, stick,

    /** A new run: both hands on the rim, the stick in its gate, nothing goes on moving.  @param {number} [wheel] rad  @param {number} [newGear] */
    reset(wheel = 0, newGear) {
      for (const h of both) Object.assign(h, makeHand(h.side));
      Object.assign(now, START());
      Object.assign(way, STAY());
      put(knob, 0); put(reach, 0); put(haul, 0);
      ready = spinning = pulling = false;
      k = stick.x = stick.y = gearX = gearY = 0;
      presser = null;
      gear = NaN;
      waitFor = WAIT_UP;
      this.update(wheel, 0, 0, { gear: newGear });
    },

    /**
     * @param {number} wheel steering wheel angle, rad, + = clockwise as seen by the driver
     * @param {number} handbrake 0..1
     * @param {number} dt seconds; 0 only re-places the hands
     * @param {{gear?: number, boost?: number, calm?: number}} [more] gear -1 | 1.. ; boost 0..1; calm 0..1, see driverMotion.js.
     *   All optional. Pass the same object every frame.
     */
    update(wheel, handbrake, dt, more) {
      const m = more ?? NONE, w = finite(wheel, now.last);
      let time = dt > 0 && dt < Infinity ? dt : 0;
      const next = finite(m.gear, gear);
      if (next !== gear && next === next) {
        const known = gear === gear;
        waitFor = next < gear ? WAIT_DOWN : WAIT_UP;
        gear = next;
        gearX = gateX(gear); gearY = gateY(gear);
        // The first gear only places the stick.
        if (!known) { stick.x = way.ex = gearX; stick.y = way.ey = gearY; }
      }
      if (!ready || time > PAUSE) {
        ready = true;
        now.last = w;
        now.slow = now.fast = 0;
        time = Math.min(time, PAUSE);
        segment(w);
        for (const h of both) if (h.mode === 'held') { h.base = h.pattern = patternOf(h); h.slip = 0; }
      }
      if (time > 0) {
        const n = Math.max(1, Math.ceil(time / STEP_MAX - 1e-6)), from = now.last;
        const pull = handbrake > LEVER_ON, boost = m.boost > 0.1, relaxed = m.calm > 0.99;
        for (let i = 1; i <= n; i++) step(i < n ? from + (w - from) * i / n : w, pull, boost, relaxed, time / n);
      } else {
        now.last = w;
        for (const h of both) if (h.mode === 'held') h.grip = clampGrip(h, w + h.base + h.side * h.low.x);
      }
      show(left, w);
      show(right, w);
    },
  };
}

/** rad/s at the wheel: the drawn wheel never turns faster than 5 rev/s. */
export const WHEEL_MAX_RATE = 5 * 2 * Math.PI;
const WHEEL_OMEGA = 35;      // 1/s, how stiffly the drawn wheel follows (critically damped)
const WHEEL_SUB = 1 / 240;   // s, sub-step so the result hardly depends on the frame rate
const WHEEL_SNAP = 0.25;     // s, a longer gap (pause, reset) jumps straight to the target

/**
 * The steering wheel as drawn. The physics angle includes the steering assist, which can jump tens of degrees in
 * one step during a drift; a real wheel has mass and cannot. This follows the angle like a critically damped
 * spring that also matches the target's speed, so plain steering is followed closely and jumps become quick turns.
 * Pure: no three.js, no clock.
 * @returns {{update(target: number, dt: number): number, reset(angle?: number): void, readonly angle: number, readonly rate: number}}
 */
export function createWheelMotion() {
  let angle = 0, rate = 0, lastTarget = 0, targetRate = 0;
  return {
    get angle() { return angle; },
    get rate() { return rate; },
    reset(to = 0) { angle = lastTarget = to; rate = targetRate = 0; },
    /** @param {number} target wheel angle from the physics, rad  @param {number} dt frame time, s  @returns {number} drawn angle */
    update(target, dt) {
      if (!(dt > 0)) return angle;
      if (dt > WHEEL_SNAP) { this.reset(target); return angle; }
      // Speed of the target, smoothed and limited, so a one-step jump does not kick the wheel.
      const raw = Math.max(-WHEEL_MAX_RATE, Math.min(WHEEL_MAX_RATE, (target - lastTarget) / dt));
      targetRate += (raw - targetRate) * (1 - Math.exp(-dt * 20));
      lastTarget = target;
      for (let left = dt; left > 1e-9;) {
        const h = Math.min(WHEEL_SUB, left);
        left -= h;
        // Far behind (after a jump) the spring alone pulls; close by the wheel also matches the target's speed.
        const err = target - angle, follow = 1 / (1 + (err / 0.3) ** 2);
        const accel = WHEEL_OMEGA * WHEEL_OMEGA * err + 2 * WHEEL_OMEGA * (targetRate * follow - rate);
        rate = Math.max(-WHEEL_MAX_RATE, Math.min(WHEEL_MAX_RATE, rate + accel * h));
        angle += rate * h;
      }
      return angle;
    },
  };
}
