// The chain of the traffic mode: drifts and close passes in a row, worth points times factor. A hard hit loses all of it, a while
// without either banks it. Reads the car, the drift and the vehicles of js/game/traffic.js, never changes them. Pure JS.
// Spec: docs/superpowers/specs/2026-12-25-akagane-expressway-design.md
import { HARD } from './traffic.js';

/** s without a drift or a close pass until the chain is banked. */
export const HOLD = 6;
/** m between the two bodies below which passing a vehicle counts. */
export const CLOSE = 1.3;
export const MAX_FACTOR = 10;

const STEP = 0.2;                // what a close pass adds to the factor, twice that in a drift
const PASS_POINTS = [60, 180];   // points of a pass at CLOSE and at no gap at all, twice that in a drift
const MIN_DIFFERENCE = 5;        // m/s between the two, else it is driving side by side
const REACH = 14;                // m between the middles within which a vehicle is watched
const MIN_BANK = 100;            // a chain of fewer points ends without a word

/** Distance (m) from a point to a box { x, z, fx, fz, hl, hw } on the ground, 0 inside. */
function toBox(px, pz, b) {
  const dx = px - b.x, dz = pz - b.z;
  const along = Math.max(0, Math.abs(dx * b.fx + dz * b.fz) - b.hl), across = Math.max(0, Math.abs(dx * b.fz - dz * b.fx) - b.hw);
  return Math.hypot(along, across);
}

function corners(p, q) {
  let min = Infinity;
  for (let k = 0; k < 4; k++) {
    const l = k & 1 ? p.hl : -p.hl, w = k & 2 ? p.hw : -p.hw;
    min = Math.min(min, toBox(p.x + p.fx * l + p.fz * w, p.z + p.fz * l - p.fx * w, q));
  }
  return min;
}

/** Free space (m) between two boxes that do not overlap: the nearest corner of either to the other. */
export function gapBetween(a, b) {
  return Math.min(corners(a, b), corners(b, a));
}

/**
 * @returns {object} chain: { active, points, factor, total, left 0..1 (time until it is banked), passes, best (of this run), update, finish, drop, reset }
 */
export function createChain() {
  const watched = new Map();     // id of a vehicle -> { min, fast, touched, done }
  const me = { x: 0, z: 0, fx: 0, fz: 1, hl: 0, hw: 0 }, it = { ...me };
  const pass = { type: 'pass', points: 0, gap: 0, drift: false };
  let kept = 0;                  // points of the chain without the drift that is running
  let time = 0;                  // s left

  const chain = {
    active: false, points: 0, factor: 1, total: 0, left: 0, passes: 0, best: 0,

    /**
     * One fixed step, after drift.update.
     * @param {object} car CarState
     * @param {object} drift the Drift of js/game/drift.js
     * @param {object|null} ended its event of this step
     * @param {object[]} vehicles the list of the traffic
     * @param {{ vehicle: object, hard: boolean }|null} hit of traffic.step
     * @param {object[]} events the CarEvents of this step
     * @returns {{type:'pass', points, gap, drift}|{type:'bank', total, best: boolean}|{type:'lost', total}|null} best: the best chain of this run
     */
    update(car, drift, ended, vehicles, hit, events, dt) {
      if (hit) { const w = watched.get(hit.vehicle?.id); if (w) w.touched = true; }
      if (hit?.hard || events.some((e) => e.type === 'wall' && e.impact >= HARD)) return chain.drop();
      if (ended?.type === 'end' && ended.reason === 'clean') kept += ended.score;
      const passed = watch(car, drift, vehicles);
      if (passed) {
        kept += passed.points;
        chain.factor = Math.min(MAX_FACTOR, Math.round((chain.factor + STEP * (passed.drift ? 2 : 1)) * 10) / 10);
        chain.passes++;
      }
      if (passed || drift.active) { chain.active = true; time = HOLD; } else time = Math.max(0, time - dt);
      if (!chain.active) return null;
      count(drift);
      return passed ?? (time > 0 ? null : chain.finish());
    },

    /** Bank the chain now (its time is up, or the run ends). */
    finish() {
      const total = chain.total, worth = chain.active && total >= MIN_BANK, best = worth && total > chain.best;
      if (best) chain.best = total;
      clear();
      return worth ? { type: 'bank', total, best } : null;
    },

    /** Lose the chain: a hard hit, or the car was put back on the road. */
    drop() {
      const total = chain.total, worth = chain.active && total >= MIN_BANK;
      clear();
      return worth ? { type: 'lost', total } : null;
    },

    /** A new run. */
    reset() { clear(); watched.clear(); chain.best = 0; },
  };

  function count(drift) {
    chain.points = Math.round(kept + (drift.active ? drift.score : 0));
    chain.total = Math.round(chain.points * chain.factor);
    chain.left = time / HOLD;
  }
  function clear() {
    kept = time = 0;
    chain.active = false;
    chain.points = chain.total = chain.left = chain.passes = 0;
    chain.factor = 1;
  }

  /** Follow the vehicles beside the car; one that falls back or gets away after a small gap was a close pass. */
  function watch(car, drift, vehicles) {
    let best = null;
    me.x = car.pos.x; me.z = car.pos.z; me.hl = car.spec.length / 2; me.hw = car.spec.width / 2;
    const flat = Math.hypot(car.forward.x, car.forward.z) || 1;
    me.fx = car.forward.x / flat; me.fz = car.forward.z / flat;
    for (let i = 0; i < vehicles.length; i++) {
      const o = vehicles[i], dx = o.x - me.x, dz = o.z - me.z;
      let w = watched.get(o.id);
      if (dx * dx + dz * dz > REACH * REACH) {
        if (w) watched.delete(o.id);
        continue;
      }
      if (!w) watched.set(o.id, w = { min: Infinity, fast: 0, side: 0, drift: false, touched: false, done: false });
      if (w.done || w.touched) continue;
      it.x = o.x; it.z = o.z; it.fx = Math.sin(o.yaw); it.fz = Math.cos(o.yaw); it.hl = o.spec.length / 2; it.hw = o.spec.width / 2;
      // How far ahead the vehicle is, along its own line, and how fast that changes.
      const along = dx * it.fx + dz * it.fz, beside = Math.abs(along) < it.hl + me.hl * 0.6, difference = Math.abs((car.vel.x - o.vel.x) * it.fx + (car.vel.z - o.vel.z) * it.fz);
      if (beside) {
        if (!w.side) w.side = Math.sign(along) || 1;
        w.min = Math.min(w.min, gapBetween(me, it));
        w.fast = Math.max(w.fast, difference);
        w.drift = w.drift || drift.active;
      } else if (w.side) {
        // Past it: out at the other end from where it came. Out at the same end it was no pass.
        if (Math.sign(along) !== w.side && w.min < CLOSE && w.min > 0 && w.fast >= MIN_DIFFERENCE && car.vel.x * it.fx + car.vel.z * it.fz > 0) {
          const near = 1 - w.min / CLOSE, points = Math.round((PASS_POINTS[0] + (PASS_POINTS[1] - PASS_POINTS[0]) * near) / 10) * 10 * (w.drift ? 2 : 1);
          if (!best) { best = pass; pass.points = 0; pass.gap = w.min; pass.drift = false; }
          pass.points += points; pass.gap = Math.min(pass.gap, w.min); pass.drift ||= w.drift;
          w.done = true;
        } else { w.side = 0; w.min = Infinity; w.fast = 0; w.drift = false; }
      }
    }
    if (watched.size > vehicles.length) for (const id of watched.keys()) if (!vehicles.some((o) => o.id === id)) watched.delete(id);
    return best;
  }

  return chain;
}
