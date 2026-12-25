// What sounds in the port, and where (js/audio/harbour.js plays it): `places` sound all the time, `shots` once. The clocks are those of the
// drawn things: a box is heard when it lands, a train where it rolls. Pure logic, no three.js and no audio.
import { seeded } from '../noise.js';
import { QUAY, SEA_LEVEL, SHIP, PASSING, LIFT, CRANES, CRANE, RAIL, BRIDGE, FLARE, GOLIATH, LIGHTHOUSE, FIREWORKS, WAY, DECK, liftAt, trainAt, railcarAt } from './plan.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Seconds between two horns of the ship offshore, and of the fog horn in the rain. */
const HORN = 84, FOG = 47;
/** Points a train is heard from: it is long, the nearest one counts. */
const TRAIN = 14;

/** The edge of the quay as points, only where the lap comes near it. */
function shore(bounds, step = 12, reach = 90) {
  const out = [];
  for (let i = 1; i < QUAY.length; i++) {
    const [ax, az] = QUAY[i - 1], [bx, bz] = QUAY[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / step);
    for (let k = 0; k < n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      if (x > bounds.minX - reach && x < bounds.maxX + reach && z > bounds.minZ - reach && z < bounds.maxZ + reach) out.push({ x, y: SEA_LEVEL, z });
    }
  }
  return out;
}

/**
 * @param {object} plan planPort(track)
 * @param {object} bounds of the track
 * @param {{ night: boolean, rain: number, wind: number, rider?: {x,y,z}, slams?: Array<{x,y,z}>, welds?: Array<{x,y,z}>, weldOn?: (k: number, time: number) => boolean, heli?: {x,y,z}, inside?: (x: number, z: number) => number }} o
 *   heli, rider: the live position of the helicopter and of the crane over the road; inside: 1 in the hall, 0 outside
 * @returns {{ places: Array<{ kind: string, points: Array<{x,y,z}>, on: number }>, shots: Array<{ kind, x, y, z, power }>, update(time, focus) }}
 *   shots are those of the last update only
 */
export function createSounds(plan, bounds, { night, rain, wind, welds = [], weldOn = () => false, heli = null, rider = null, slams = [], inside = () => 0 }) {
  const rnd = seeded(808), places = [], shots = [], sea = shore(bounds), rough = clamp(0.24 + 0.25 * rain + 0.6 * wind, 0, 1);
  const place = (kind, points, on = 1) => { const p = { kind, points, on }; if (points.length) places.push(p); return p; };
  const shot = (kind, p, power = 1) => shots.push({ kind, x: p.x, y: p.y ?? 2, z: p.z, power });
  const works = CRANES.find((c) => c.works), hook = { x: works.x, y: LIFT.high, z: 0 }, wagons = Array.from({ length: TRAIN }, () => ({ x: 0, y: 1.5, z: RAIL.z })), car = { x: 0, y: BRIDGE.y + 1, z: 0 };

  place('surf', sea, rough);
  place('lap', sea, 1 - 0.8 * rough);
  place('generator', [{ x: SHIP.x1 - 40, y: 9, z: SHIP.z0 }]);
  place('stacker', [...plan.rtgs.map((o) => ({ x: o.x, y: 14, z: o.z })), ...(rider ? [rider] : [])]);
  place('beat', [{ x: plan.meet.x - 16.6 * Math.cos(plan.meet.yaw) + 5 * Math.sin(plan.meet.yaw), y: 1.5, z: plan.meet.z + 16.6 * Math.sin(plan.meet.yaw) + 5 * Math.cos(plan.meet.yaw) }], night ? 1 : 0.6);
  place('city', WAY.slice(1).flatMap(([x, z], i) => [0.25, 0.5, 0.75, 1].map((k) => ({ x: WAY[i][0] + (x - WAY[i][0]) * k, y: DECK, z: WAY[i][1] + (z - WAY[i][1]) * k }))), night ? 0.8 : 1);
  const crane = place('crane', [hook], 0), train = place('freight', wagons, 0), railcar = place('railcar', [car], 0);
  if (heli) place('heli', [heli]);
  place('flare', [{ x: FLARE.x, y: FLARE.h * 0.6, z: FLARE.z }]);
  place('steam', plan.columns.map((c) => ({ x: c.x, y: 6, z: c.z })));
  place('vents', plan.houses.filter((h) => h.shop).map((h) => ({ x: h.x, y: 4, z: h.z })), night ? 1 : 0.6);
  const hc = Math.cos(plan.hall.yaw), hs = Math.sin(plan.hall.yaw), dock = (x, y, z) => ({ x: plan.hall.x + x * hc + z * hs, y, z: plan.hall.z - x * hs + z * hc });
  place('works', [dock(-20, 4, 12), dock(20, 4, 12)]); const grinder = place('grind', [dock(28, 7, 7)], 0), bench = [dock(6, 5, 8), dock(-18, 1, 3), dock(24, 6, 8)];
  const arcs = welds.map((p) => place('weld', [p], 0)), roof = rain > 0 ? place('roof', [{ x: plan.hall.x, y: plan.hall.high, z: plan.hall.z }], 0) : null;
  /** Where boxes are moved about in the yards. */
  const yards = [...plan.rtgs, { x: GOLIATH.x, z: (GOLIATH.z0 + GOLIATH.z1) / 2 }], show = night && rain === 0 && wind < 0.5;
  const a = {}, b = {}, near = (p, f, r) => Math.hypot(p.x - f.x, p.z - f.z) < r;
  let last = null, bang = 6, gull = 4;

  function update(time, focus) {
    shots.length = 0;
    const t = time + 6, was = last === null || time < last || time - last > 1 ? null : last;
    last = time;
    // The working crane whines while it moves, the box bangs into the grip and onto the trailer.
    liftAt(t, a); liftAt(t + 0.1, b);
    hook.z = a.z; hook.y = (a.y + CRANE.girder) / 2; crane.on = clamp(Math.hypot(b.z - a.z, b.y - a.y) / 0.1 / 2.5, 0, 1);
    const front = trainAt(t), tail = Math.min(RAIL.shed, front + RAIL.wagons * RAIL.pitch), head = clamp(front, RAIL.end, RAIL.shed);
    train.on = tail > head + 5 ? 1 : 0;
    for (let i = 0; i < TRAIN; i++) wagons[i].x = head + (tail - head) * i / (TRAIN - 1);
    const v = railcarAt(t); car.x = BRIDGE.x + BRIDGE.dx * v; car.z = BRIDGE.z + BRIDGE.dz * v; railcar.on = clamp(Math.abs(railcarAt(t + 0.1) - v) / 0.1 / 16, 0, 1);
    for (let k = 0; k < arcs.length; k++) arcs[k].on = weldOn(k, time) ? 1 : 0;
    grinder.on = Math.sin(t * 0.7) + 0.7 * Math.sin(t * 1.9 + 1) > 0.35 ? 1 : 0;
    if (roof) roof.on = inside(focus.x, focus.z) * clamp(0.35 + 0.65 * rain, 0, 1);
    if (was === null) return;
    for (const p of slams) shot('breaker', p);

    const w = was + 6, passed = (every, at) => Math.floor((t - at) / every) !== Math.floor((w - at) / every);
    if (passed(LIFT.round, 1.5)) shot('clang', { x: works.x, y: LIFT.ship, z: LIFT.take }, 0.6);
    if (passed(LIFT.round, 35.5)) shot('land', { x: works.x, y: LIFT.low, z: LIFT.leave });
    if (passed(5.3, 1.1) && near(plan.hall, focus, 80)) shot('clang', bench[Math.floor(t / 5.3) % 3], 0.35);
    const from = trainAt(w), gate = RAIL.shed - 45;
    if (from > gate && front <= gate) shot('trainhorn', { x: front, y: 4, z: RAIL.z });
    if (passed(HORN, 20)) shot('horn', { x: PASSING.from + (t * PASSING.speed + 560) % (PASSING.to - PASSING.from), y: 25, z: PASSING.z });
    if (rain > 0 && passed(FOG, 9)) shot('foghorn', { x: LIGHTHOUSE.x, y: LIGHTHOUSE.h, z: LIGHTHOUSE.z });
    if (show) for (let i = 0; i < FIREWORKS.rockets; i++) {
      const at = FIREWORKS.first + i * FIREWORKS.gap + FIREWORKS.rise + 0.4;
      if (time > at && Math.floor((time - at) / FIREWORKS.every) !== Math.floor((was - at) / FIREWORKS.every)) {
        const bay = Math.floor((time - at) / FIREWORKS.every) % 2 > 0, wide = () => (rnd() - 0.5) * 220;
        shot('burst', bay ? { x: -120 + wide(), y: 165, z: 560 } : { x: -60 + wide(), y: 190, z: -780 }, 0.7 + 0.3 * rnd());
      }
    }
    // Work goes on in the yards, somewhere near.
    if ((bang -= time - was) <= 0) {
      bang = 7 + 12 * rnd();
      const close = yards.filter((p) => near(p, focus, 240));
      if (close.length) { const p = close[Math.floor(rnd() * close.length)]; shot('clang', { x: p.x + 8 * (rnd() - 0.5), y: 5, z: p.z + 8 * (rnd() - 0.5) }, 0.35 + 0.4 * rnd()); }
    }
    // Gulls over the water; at night only one now and then, none in the storm.
    if (wind < 0.6 && (gull -= time - was) <= 0) {
      gull = (night ? 26 : 6) * (0.6 + 0.8 * rnd()) * (1 + rain);
      const close = sea.filter((p) => near(p, focus, 110));
      if (close.length) { const p = close[Math.floor(rnd() * close.length)]; shot('gull', { x: p.x + 30 * (rnd() - 0.5), y: 12 + 14 * rnd(), z: p.z + 25 * rnd() }, 0.6 + 0.4 * rnd()); }
    }
  }
  return { places, shots, update };
}
