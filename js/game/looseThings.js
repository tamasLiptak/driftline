// Light things on the road that a car knocks about: cones, posts, sign boards, a warning triangle, broken parts. They cost the car
// nothing. Each is a point with a direction "up" that tumbles, falls and comes to rest. Pure JS, no allocation per step.

/** r: half its width, m; high; lie: how high its middle line rests once it lies; heavy: share of the car's speed it takes; foot: it can stand up again by chance. */
export const LOOSE = Object.freeze({
  cone: { r: 0.2, high: 0.72, lie: 0.13, heavy: 0.95 }, post: { r: 0.17, high: 1, lie: 0.09, heavy: 0.9 }, bar: { r: 0.6, high: 0.85, lie: 0.06, heavy: 0.75 },
  sign: { r: 0.88, high: 3.1, lie: 0.11, heavy: 0.6 }, triangle: { r: 0.26, high: 0.5, lie: 0.03, heavy: 0.95 }, flare: { r: 0.1, high: 0.12, lie: 0.03, heavy: 0.9 },
  part: { r: 0.4, high: 0.2, lie: 0.05, heavy: 0.8 }, tyre: { r: 0.3, high: 0.22, lie: 0.11, heavy: 0.6 },
});
const G = 9.81, REST = 0.35, HARDEST = 34;

/** @param {string} kind LOOSE @param {string} model what the view draws */
export function makeLoose(kind, model, x, y, z, yaw) {
  return { kind, model, spec: LOOSE[kind], x, y, z, yaw, ux: 0, uy: 1, uz: 0, vx: 0, vy: 0, vz: 0, ax: 1, az: 0, spin: 0, turn: 0, state: 'rest', phase: 0 };
}

/**
 * One fixed step of one thing.
 * @param {object} o makeLoose() @param {object[]} movers bodies that may hit it: { x, z, y, fx, fz, hl, hw, vx, vz, w } (w: turning, rad/s)
 * @param {object} track contract Track @param {() => number} random
 * @returns {number} m/s of a hit in this step, else 0
 */
export function stepLoose(o, movers, track, dt, random) {
  let hit = 0;
  const { r } = o.spec;
  for (let i = 0; i < movers.length; i++) {
    const b = movers[i], dx = o.x - b.x, dz = o.z - b.z, along = dx * b.fx + dz * b.fz, across = dx * b.fz - dz * b.fx;
    if (Math.abs(along) > b.hl + r || Math.abs(across) > b.hw + r || o.y - b.y > 1.1 || b.y - o.y > 1.6) continue;
    const vx = b.vx + b.w * dz, vz = b.vz - b.w * dx, v = Math.hypot(vx, vz);
    if (v < 0.4 || (o.state === 'fly' && o.vx * vx + o.vz * vz > v * v * 0.8)) continue; // it is already faster than the car
    hit = Math.max(hit, v);
    const k = Math.min(1, HARDEST / v) * o.spec.heavy * (0.85 + 0.35 * random()), out = (across > 0 ? 1 : -1) * v * (0.08 + 0.2 * random());
    o.vx = vx * k + b.fz * out; o.vz = vz * k - b.fx * out; o.vy = Math.min(7, 0.9 + v * (0.05 + 0.13 * random()));
    // It topples the way it is pushed: around the level axis across that way.
    o.ax = vz / v; o.az = -vx / v; o.spin = Math.min(16, 2 + v * 0.45) * (0.6 + 0.8 * random()); o.turn = (random() - 0.5) * 12; o.state = 'fly';
  }
  if (o.state === 'rest') return hit;
  o.vy -= G * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.yaw += o.turn * dt;
  tip(o, o.spin * dt);
  const p = track.project(o.x, o.z, undefined, spot), q = track.pointAt(p.dist, at), wall = q.width / 2 + (track.def.runoff ?? 0) - 0.25;
  if (Math.abs(p.lateral) > wall && o.y - q.y < 1.2) {
    const s = Math.sign(p.lateral), v = (o.vx * q.nx + o.vz * q.nz) * s, back = Math.abs(p.lateral) - wall;
    o.x -= q.nx * s * back; o.z -= q.nz * s * back;
    if (v > 0) { o.vx -= q.nx * s * v * 1.4; o.vz -= q.nz * s * v * 1.4; }
  }
  const lying = 1 - Math.abs(o.uy), floor = track.heightAt(o.x, o.z) + o.spec.lie * lying;
  if (o.y > floor) return hit;
  o.y = floor;
  const drop = -o.vy; o.vy = drop > 1.2 ? drop * REST : 0;
  const slow = Math.exp(-(drop > 1.2 ? 12 : 3.2) * dt); // it scrapes over the ground
  o.vx *= slow; o.vz *= slow; o.spin *= Math.exp(-9 * dt); o.turn *= Math.exp(-4 * dt);
  const v = Math.hypot(o.vx, o.vz);
  // Near the ground it falls over to its side, or stays on its foot when it is almost upright.
  if (v < 6) {
    if (o.uy > 0.93) level(o, 0, 1, 0, dt * 6);
    else { const l = Math.hypot(o.ux, o.uz) || 1; level(o, o.ux / l, 0, o.uz / l, dt * 6); }
  }
  if (v < 0.15 && o.vy === 0 && (o.uy > 0.999 || Math.abs(o.uy) < 0.02)) { o.state = 'rest'; o.vx = o.vz = o.spin = o.turn = 0; }
  return hit;
}
const spot = { dist: 0, lateral: 0, index: 0, offRoad: false }, at = {};

/** Turn "up" by an angle around the level axis (ax, az). */
function tip(o, a) {
  const c = Math.cos(a), s = Math.sin(a), { ux, uy, uz, ax, az } = o, d = (ax * ux + az * uz) * (1 - c);
  o.ux = ux * c - az * uy * s + ax * d; o.uy = uy * c + (az * ux - ax * uz) * s; o.uz = uz * c + ax * uy * s + az * d;
  norm(o);
}
function level(o, x, y, z, k) { k = Math.min(1, k); o.ux += (x - o.ux) * k; o.uy += (y - o.uy) * k; o.uz += (z - o.uz) * k; norm(o); }
function norm(o) { const l = Math.hypot(o.ux, o.uy, o.uz) || 1; o.ux /= l; o.uy /= l; o.uz /= l; }
