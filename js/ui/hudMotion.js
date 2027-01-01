// DRIFTLINE HUD: the display rides along. Every part is a pane of its own, hung at its edge of the screen in its own springs: light
// ones answer at once, the gauge and the map are heavy, come late and swing longer. In a corner they slide outward and lean; when the
// car pulls, their free inner edges swing toward the eye, under braking away from it, left and right against each other like doors.
// What lasts fades: the display answers to a change and swings back when it ends. What lies on a pane (the speed over its bars, the
// best time under the time) follows a moment later. Written as translate and rotate, which the compositor does alone.

const FULL = { x: 9, y: 9, pull: 7.5, brake: 11, turn: 1.5, jolt: 0.0024 }; // what counts as a full push: m/s², rad/s, m of shake at the rim
const BY_FORCE = 0.6, BY_TURN = 0.55;   // how much of the way to the side comes from the force and from the turn of the car
const FADE = 0.9, FADED = 0.6;          // s, and the share of a lasting push that fades
const MOVE_X = 1.1, MOVE_Y = 0.45, JOLT = 0.35, FOLLOW = 0.6; // hundredths of the window height
const PRESSED = 0.4;                    // a part pushed against its edge of the screen gives less way, one pulled off it more
const LEAN = 0.5;                       // degrees in a corner
const DOOR = 3.5, TURNED = 1.8, TIP = 1.4;    // degrees around the outer edge: pull and brakes, corner; around the upper or lower edge
const STEP = 1 / 120, MOST = 0.1;       // s
const AXES = ['x', 'y', 'z'];

const num = (v) => (Number.isFinite(v) ? v : 0);
const soft = (v) => v / Math.sqrt(1 + v * v * 0.6); // a hard hit never throws it off the screen
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** What pushes the display, for all panes: to.x to the right, to.y down, to.z toward the eye, each about -1..1. */
export function createPush() {
  const to = { x: 0, y: 0, z: 0 }, slow = { x: 0, y: 0, z: 0 };
  let yaw = null, turn = 0;
  return {
    to,
    reset() { for (const k of AXES) to[k] = slow[k] = 0; yaw = null; turn = 0; },
    /** @param {{force: object, hand: object}|null} motion createDriverMotion()  @param {number} heading rad, yaw of the car  @param {number} dt s */
    update(motion, heading, dt) {
      if (!(dt > 0)) return;
      const { force, hand } = motion ?? {}, z = num(force?.z), fresh = yaw === null || !Number.isFinite(heading);
      const rate = fresh ? 0 : wrap(heading - yaw) / dt;
      yaw = Number.isFinite(heading) ? heading : null;
      turn += ((Math.abs(rate) < 12 ? rate : 0) - turn) * (1 - Math.exp(-dt / 0.06));
      // Body space, +x left, +y up, +z forward; the display stays behind: with the car going left it hangs to the right.
      const now = { x: motion ? BY_FORCE * num(force?.x) / FULL.x + BY_TURN * turn / FULL.turn : 0, y: num(force?.y) / FULL.y, z: z / (z > 0 ? FULL.pull : FULL.brake) };
      const k = 1 - Math.exp(-dt / FADE);
      for (const a of AXES) { const v = Math.max(-3, Math.min(3, now[a])); slow[a] += (v - slow[a]) * k; to[a] = v - FADED * slow[a]; }
      to.x -= JOLT * soft(num(hand?.x) / FULL.jolt); to.y -= JOLT * soft(num(hand?.y) / FULL.jolt); // the heavy panes hardly feel the fine shake
    },
  };
}

/** One pane in its springs. omega 1/s: the lower, the heavier; damping below 1: it swings past before it settles. */
export function createPane({ omega = 15, damping = 0.5 } = {}) {
  const at = { x: 0, y: 0, z: 0 }, speed = { x: 0, y: 0, z: 0 }, late = { x: 0, y: 0 }, lateSpeed = { x: 0, y: 0 };
  const out = { x: 0, y: 0, z: 0, lagX: 0, lagY: 0 }; // lag: how far what lies on the pane is behind it
  const pull = (p, v, k, goal, o, d, h) => { v[k] += ((goal - p[k]) * o * o - 2 * d * o * v[k]) * h; p[k] += v[k] * h; };
  return {
    out,
    reset() { for (const o of [at, speed, late, lateSpeed, out]) for (const k in o) o[k] = 0; },
    update(to, dt) {
      if (!(dt > 0)) return;
      for (let left = Math.min(dt, MOST); left > 1e-6; left -= STEP) {
        const h = Math.min(STEP, left);
        for (const k of AXES) pull(at, speed, k, to[k], omega, damping, h);
        pull(late, lateSpeed, 'x', at.x, omega * 1.5, 0.6, h); pull(late, lateSpeed, 'y', at.y + 0.5 * at.z, omega * 1.5, 0.6, h);
      }
      for (const k of AXES) out[k] = soft(at[k]);
      out.lagX = soft(late.x - at.x); out.lagY = soft(late.y - at.y - 0.5 * at.z);
    },
  };
}

/**
 * @param {HTMLElement} el the HUD; its perspective is in css/hud.css
 * @param {Array<{ of: () => HTMLElement, on?: () => HTMLElement, x: number, y: number, depth?: number, omega: number, damping: number }>} parts
 *   x, y: the edge of the screen a part hangs at, -1, 0 or 1; on: what lies on it; depth: how much of the motion it takes
 */
export function createHudMotion(el, parts) {
  const push = createPush(), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const panes = parts.map((p) => ({ ...p, pane: createPane(p), where: '', late: '' }));
  let v = 0; // px, a hundredth of the window height
  const observer = new ResizeObserver(() => { v = Math.min(el.clientHeight, el.clientWidth * 0.6) / 100; });
  observer.observe(el);

  function place() {
    for (const p of panes) {
      const { x, y, z, lagX, lagY } = p.pane.out, d = p.depth ?? 1;
      const dx = d * x * (1 - PRESSED * x * p.x) * MOVE_X * v, dy = d * (y * MOVE_Y + x * p.x * 0.25) * v; // the outer side of a corner goes down
      // Small turns around the three axes add up to one around their sum.
      const rx = -d * p.y * z * TIP, ry = d * (p.x * z * DOOR + x * TURNED), rz = d * x * LEAN, turned = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const still = Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 && turned < 0.01;
      const where = still ? '' : `${dx.toFixed(1)}px ${dy.toFixed(1)}px|${(rx / turned || 0).toFixed(3)} ${(ry / turned || 0).toFixed(3)} ${(rz / turned || 0).toFixed(3)} ${turned.toFixed(2)}deg`;
      if (where !== p.where) { p.where = where; const { style } = p.of(), [move, turn] = where.split('|'); style.translate = move; style.rotate = turn ?? ''; }
      if (!p.on) continue;
      const late = Math.abs(lagX) + Math.abs(lagY) < 0.005 ? '' : `${(d * lagX * FOLLOW * v).toFixed(1)}px ${(d * lagY * FOLLOW * v).toFixed(1)}px`;
      if (late !== p.late) { p.late = late; p.on().style.translate = late; }
    }
  }
  return {
    /** motion null: everything swings back to its place and stays there */
    update(motion, heading, dt) {
      if (calm.matches || !(dt > 0) || !v) return;
      push.update(motion, heading, dt);
      for (const p of panes) p.pane.update(push.to, dt);
      place();
    },
    /** The car was put somewhere else: the display hangs still. */
    reset() { push.reset(); for (const p of panes) { p.pane.reset(); p.where = p.late = null; } place(); },
    dispose() { observer.disconnect(); },
  };
}
