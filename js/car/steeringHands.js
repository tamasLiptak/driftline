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
// A wheel that spins faster than 3 rev/s slips through open hands; they catch it once it calms down,
// or after MAX_FREE seconds at the latest.
// The handbrake takes the right hand to the lever, even in the middle of its own regrip; if the left hand
// is regripping, the right one waits until the left one holds, so the wheel is never let go.

/** Steering wheel angle per road wheel angle. */
export const WHEEL_RATIO = 7.5;

const HALF = Math.PI / 2;
const TOP = 0.05;            // rad past 12 o'clock where the top hand lets go
const B1 = HALF + TOP;       // wheel angle of the first regrip
const GAP = 0.7;             // wheel angle between the top hand's regrip and the bottom hand's
const STEP = 2.3;            // rad a hand jumps back on the rim; also the wheel angle of one full cycle
const HYST = 0.25;           // rad, the way back regrips this much later
const SOFT_TOP = TOP + 0.1;  // a hand gripped off the pattern regrips once it passes these
const SOFT_BOTTOM = Math.PI + TOP + GAP + 0.1;
const HARD_TOP = 0.45;       // rad past 12 o'clock a held hand never goes: the rim slides through it
const HARD_BOTTOM = Math.PI + 1.0; // and the same past 12 o'clock the long way round
const COMFY = 2.3;           // rad from 12 o'clock on its own side: farther than this, a still hand goes home
const COMFY_TOP = 0.05;      // and this far past the top
const STILL = 1.0, STILL_TIME = 0.12; // rad/s and s: the wheel counts as held still
const REGRIP = 0.12, REGRIP_MAX = 0.19, REGRIP_PER_RAD = 0.03; // s, one regrip: longer for a longer way
const CATCH = 0.12;          // s, catching a spinning wheel
const SETTLE = 0.04;         // s a hand holds before the other one may let go
const SPIN_ON = 6 * Math.PI; // rad/s, faster than this the wheel spins through open hands
const SPIN_OFF = 3 * Math.PI; // rad/s, and slower than this for CALM seconds it is caught again
const CALM = 0.1;
const MAX_FREE = 0.4;        // s, a driver grabs a busy wheel again after this even if it still turns fast
const REARM = 0.3;           // s after a catch before the wheel can spin free again
const TAU_SLOW = 0.04, TAU_FAST = 0.012; // s, rate filters: start a spin on the slow one, end it on the fast one
const LEVER_ON = 0.05;       // handbrake input that sends the right hand to the lever
const REACH = 16, LET_GO = 9; // 1/s, how fast the hand goes to the lever and back
const BACK = 0.05;           // lever progress below which the hand is back on the rim
const OPEN_RATE = 40, HOVER_RATE = 25, LEVER_EASE = 20; // 1/s
const EPS = 1e-6;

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

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
// One regrip over t = 0..1: the fingers open first, the hand lifts off the rim, travels on a high arc, comes
// down and closes on contact.
const travel = (t) => smooth(clamp01((t - 0.08) / 0.84));
const arc = (t) => smooth(clamp01(t / 0.3)) * smooth(clamp01((1 - t) / 0.32));
const release = (t) => smooth(clamp01(t / 0.12)) * smooth(clamp01((0.94 - t) / 0.22));
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

function makeHand(side) {
  return {
    side,                   // -1 = left, +1 = right: the side of the wheel the hand lives on
    grip: side * HALF, attached: true, open: 0, moving: 0, onLever: false,
    lift: 0,                // 0..1, how far the hand is off the rim toward the driver
    lever: 0,               // right hand only: 0 = on the wheel, 1 = lever fully pulled
    mode: 'held',           // 'held' | 'move' | 'free' | 'lever'
    offset: side * HALF,    // on the rim, while held
    pattern: side * HALF,   // the pattern's offset when the hand last gripped
    home: false,            // the current move goes to 9 or 3 o'clock instead of the pattern
    from: 0, t: 0, dur: REGRIP, hover: 0, since: 1,
    aim: side * HALF,       // while moving: the pattern offset it is going to, fixed when the move starts
  };
}

/**
 * @returns {{update(wheel: number, handbrake: number, dt: number): void, left: object, right: object}}
 *   left/right are HandState: { grip, attached, open, moving, onLever } plus lift and lever for the view.
 */
export function createSteeringHands() {
  const left = makeHand(-1), right = makeHand(1);
  const both = [left, right];
  const want = { left: 0, right: 0 };
  let ready = false, last = 0, k = 0, slow = 0, fast = 0, spinning = false, calm = 0, still = 0, freeTime = 0, held = REARM;

  const patternOf = (h) => (h === left ? want.left : want.right);
  // Own side measured from 12 o'clock: + = toward the far side (past the top), for both hands alike.
  const past = (h, g) => -h.side * g;
  const target = (h, w) => (h.home ? h.side * HALF : w + patternOf(h));
  // A move keeps the pattern it started with, so a regrip point passed in the middle of it cannot make the hand
  // jump; if the pattern moved on meanwhile, the hand simply regrips again afterwards.
  const moveTarget = (h, w) => (h.home ? h.side * HALF : w + h.aim);
  // Where a held hand at rim angle g ends up: the rim slides through it past the hard limits.
  const clampGrip = (h, g) => -h.side * Math.min(HARD_TOP, Math.max(-HARD_BOTTOM, past(h, g)));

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

  function hold(h, w, moved = false) {
    h.mode = 'held';
    h.since = 0;
    h.offset = (moved ? moveTarget(h, w) : target(h, w)) - w;
    h.grip = w + h.offset;
    h.pattern = moved && !h.home ? h.aim : patternOf(h);
    h.home = false;
  }

  function startMove(h, w, dur, home = false) {
    h.mode = 'move';
    h.home = home;
    h.aim = patternOf(h);
    h.t = 0;
    // Go the short way round from wherever the hand is; a longer way takes a little longer.
    const to = moveTarget(h, w);
    h.from = to - wrap(to - h.grip);
    h.dur = dur ?? Math.min(REGRIP_MAX, Math.max(REGRIP, REGRIP + REGRIP_PER_RAD * (Math.abs(to - h.from) - 0.6)));
  }

  /** Why a held hand wants to let go: 'pattern', 'home' or ''. */
  function asks(h) {
    if (h.mode !== 'held') return '';
    const off = Math.abs(h.offset - patternOf(h)) > EPS;
    if (off && Math.abs(patternOf(h) - h.pattern) > EPS) return 'pattern';     // its own regrip point passed
    const p = past(h, h.grip);
    if (off && (p > SOFT_TOP || p < -SOFT_BOTTOM)) return 'pattern';         // gripped off the pattern, now too far
    if (still >= STILL_TIME && (p > COMFY_TOP || p < -COMFY)) return 'home';
    return '';
  }

  /** Which hand goes first when both want to: the one nearer to crossing the top. */
  function first(w, rate) {
    const l = past(left, left.grip), r = past(right, right.grip);
    if (l !== r) return l > r ? left : right;
    const s = w !== 0 ? w : rate;
    return s < 0 ? right : left;
  }

  return {
    left, right,

    /**
     * @param {number} wheel steering wheel angle, rad, + = clockwise as seen by the driver
     * @param {number} handbrake 0..1
     * @param {number} dt seconds; 0 only re-places the hands
     */
    update(wheel, handbrake, dt) {
      const w = Number.isFinite(wheel) ? wheel : 0;
      if (!ready) {
        ready = true;
        last = w;
        segment(w);
        hold(left, w); hold(right, w);
      }
      if (dt > 0) {
        const raw = (w - last) / dt;
        slow += (raw - slow) * ease(1 / TAU_SLOW, dt);
        fast += (raw - fast) * ease(1 / TAU_FAST, dt);
        still = Math.abs(fast) < STILL ? still + dt : 0;
      }
      last = w;
      segment(w);

      // Free spin: the rim slips through open hands, which stay where they are.
      if (!spinning) held += dt;
      if (!spinning && held >= REARM && Math.abs(slow) > SPIN_ON) {
        spinning = true;
        calm = 0;
        freeTime = 0;
        for (const h of both) if (h.mode === 'held' || h.mode === 'move') h.mode = 'free';
      }
      if (spinning) {
        calm = Math.abs(fast) < SPIN_OFF ? calm + dt : 0;
        freeTime += dt;
        if (calm >= CALM || freeTime >= MAX_FREE) {
          spinning = false;
          held = 0;
          for (const h of both) if (h.mode === 'free') startMove(h, w, CATCH);
        }
      }

      // Handbrake: the right hand leaves everything else.
      const pull = (handbrake || 0) > LEVER_ON;
      // While the left hand is in the air the right one keeps the wheel and goes a moment later.
      const reach = pull && (right.mode === 'lever' || left.mode !== 'move');
      if (dt > 0) right.lever += ((reach ? 1 : 0) - right.lever) * ease(reach ? REACH : LET_GO, dt);
      if (reach && right.mode !== 'lever') { right.mode = 'lever'; right.home = false; }
      if (!reach && right.mode === 'lever' && right.lever < BACK) {
        if (spinning) right.mode = 'free';
        else hold(right, w);
      }

      // Start a regrip, while the other hand holds the wheel.
      if (!spinning) {
        const holds = (h) => h.mode === 'held' && h.since >= SETTLE;
        const a = holds(right) ? asks(left) : '', b = holds(left) ? asks(right) : '';
        const go = a && b ? first(w, slow) : a ? left : b ? right : null;
        if (go) startMove(go, w, undefined, (go === left ? a : b) === 'home');
      }

      for (const h of both) {
        if (h.mode === 'move') {
          if (dt > 0) h.t += dt / h.dur;
          if (h.t >= 1) hold(h, w, true);
          else h.grip = h.from + (moveTarget(h, w) - h.from) * travel(h.t);
        }
        if (h.mode === 'held') {
          h.since += dt;
          // Past the hard limits the rim slides through the hand instead of dragging the arm along.
          h.grip = clampGrip(h, w + h.offset);
          h.offset = h.grip - w;
        } else if (h.mode === 'lever') {
          h.grip += (clampGrip(h, target(h, w)) - h.grip) * (dt > 0 ? ease(LEVER_EASE, dt) : 0);
        }
        h.attached = h.mode === 'held';
        h.onLever = h.mode === 'lever';
        h.moving = h.mode === 'move' ? Math.max(h.t, 1e-3) : 0;
        const open = h.mode === 'free' ? 1 : h.mode === 'move' ? release(h.t) : h.mode === 'lever' ? (h.lever < 0.8 ? 0.6 : 0.05) : 0;
        if (dt > 0) {
          h.open += (open - h.open) * ease(OPEN_RATE, dt);
          h.hover += ((h.mode === 'free' ? 1 : 0) - h.hover) * ease(HOVER_RATE, dt);
        }
        h.lift = Math.max(h.mode === 'move' ? arc(h.t) : 0, h.hover * 0.6);
      }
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
