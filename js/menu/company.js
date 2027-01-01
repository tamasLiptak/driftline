// DRIFTLINE main menu, "Online": the other cars come drifting up the road, one behind the other in the same swings, straighten up and
// line up beside the parked one, so that each is seen whole. Then they stand still; now and then one flashes its headlights.
// They are drawn as the cars of other players are (js/net/remote.js), so they bring no light and compile nothing.
import { createRemoteCars } from '../net/remote.js';
import { cleanBuild } from '../car/build.js';
import { CAR_SPECS, buildSpec } from '../physics/specs.js';
import { DT, createCar, stepCars, packFrame, FRAME_SIZE } from '../physics/car.js';

/** The line-up seen from ahead: place across the road (in gaps from the middle, + = seen on the right) and m along it. The own car is first, a little ahead. */
export const PLACES = [{ n: 0.5, s: 0 }, { n: -1.5, s: -0.9 }, { n: 1.5, s: -0.9 }, { n: -0.5, s: -1.5 }];
const CAR = 1.9, GAP_MAX = 2.6;   // m: a car's width, and from one middle to the next where the road is wide
const FAN = 0.05;                 // rad per m from the middle: the noses point a little outward where there is room
const WAVE = 2 * Math.PI / 40;    // the swings of the drift, per m of road: the last one ends at the place
const SETTLED = 4;                // m before its place a car is in its lane and straight: beside it stands another one
const SPEED = 22, BRAKE = 9;      // m/s and m/s² of the way there
export const WAY = [44, 54, 64];  // m to go when the picture opens: all are on the road from the first moment
const DIP = 0.02;                 // rad the nose goes down under braking
const YARD_AHEAD = 30;            // m past the pumps, where the station yard is free: they come through between the islands and line up behind
const G = 9.81;
const FLASH = [0, 0.2];           // s into a greeting: two short flashes of the headlights
const GREET = 1, EVERY = 7;       // s from the last stop to the first greeting, and from one to the next
const BANG = [{ kind: 'pop', intensity: 0.8, first: true, cause: 'lift' }];
const PAINTS_SHOWN = [8, 9, 1, 7]; // bright ones: the outer left car stands in the shade of the menu

/** On the way to a place `way` m off: m left and speed at `t` s, and s since the stop (negative before it). */
export function rollIn(t, way) {
  const stop = SPEED * SPEED / (2 * BRAKE), cruise = Math.max(0, way - stop) / SPEED, v = Math.min(SPEED, Math.sqrt(2 * BRAKE * way)), end = cruise + v / BRAKE;
  if (t >= end) return { left: 0, speed: 0, since: t - end, braking: false };
  if (t < cruise) return { left: way - Math.max(0, t) * SPEED, speed: SPEED, since: t - end, braking: false };
  const u = end - t;
  return { left: BRAKE * u * u / 2, speed: BRAKE * u, since: -u, braking: true };
}

const ramp = (x, a, b) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

/** Which car flashes its headlights once all stand, 1..3, or 0. t: s since the last stop. */
export function flashAt(t) {
  const u = t - GREET, n = Math.floor(u / EVERY), since = u - n * EVERY;
  return u > 0 && FLASH.some((at) => since > at && since < at + 0.09) ? 1 + n % 3 : 0;
}

/** m of road they need behind the player's car. */
export const COMPANY_ROOM = 68;

/**
 * The player's own place among them, and from where to look at all of them.
 * @param {object} track  @param {{ pos, yaw }} start  @param {boolean} onRoad false: in a yard
 * @returns {{ pos: { x, y, z }, yaw: number, view: { angle: number, far: number } }} view: for js/menu/attract.js, angle from the car's nose
 */
export function ownPlace(track, start, onRoad) {
  const lane = laneOf(track, start, onRoad), out = placeAt(track, lane, PLACES[0], 0, {}), across = PLACES[0].n * lane.gap, ahead = 1.36 * (3 * lane.gap + CAR);
  return { pos: out.pos, yaw: out.yaw, view: { angle: -Math.atan(across / ahead) - across * lane.fan, far: Math.hypot(across, ahead) } };
}

/** The road the cars stand on: where it is and how far they stand apart; `start` for a straight line through a yard. */
export function laneOf(track, start, onRoad) {
  if (!onRoad) {
    const { pos, yaw } = start;
    return { start: { yaw, pos: { x: pos.x + Math.sin(yaw) * YARD_AHEAD, z: pos.z + Math.cos(yaw) * YARD_AHEAD } }, gap: 2.1, fan: 0, swing: 0.5, drift: 0.45 };
  }
  const at = track.project(start.pos.x, start.pos.z), dist = track.closed === false ? Math.max(COMPANY_ROOM, at.dist) : at.dist;
  const { width } = track.pointAt(dist, {}), gap = Math.min(GAP_MAX, (width - CAR - 0.8) / 3);
  return { dist, gap, fan: gap > 2.4 ? FAN : 0, swing: Math.max(0, Math.min(1.4, width / 2 - 3)), drift: 0.65 }; // swing: m to each side, drift: rad
}
/** Where a car is `left` m before its place. out.drift: rad its nose is turned from where it goes. */
export function placeAt(track, lane, { n, s }, left, out) {
  const end = n * lane.gap, turn = end * lane.fan;
  // One behind the other through the same swings; over the last metres everyone moves over to a lane of its own.
  const across = (d) => end * (1 - ramp(d, SETTLED, 20)) - lane.swing * Math.sin(WAVE * d) * ramp(d, SETTLED + 2, 20);
  const l = across(left), drift = lane.drift * Math.max(-1, Math.min(1, 1.7 * Math.sin(WAVE * left))) * ramp(left, SETTLED, 10); // the nose into the turn
  const bend = Math.atan((across(left) - across(left + 0.2)) / 0.2) + turn * (1 - ramp(left, 0, 6)) + drift;
  out.drift = drift;
  let x, z, nx, nz;
  if (lane.start) {
    const { pos, yaw } = lane.start;
    x = pos.x + Math.sin(yaw) * (s - left); z = pos.z + Math.cos(yaw) * (s - left); nx = Math.cos(yaw); nz = -Math.sin(yaw); out.yaw = yaw + bend;
  } else {
    const p = track.pointAt(lane.dist + s - left, out);
    ({ x, z, nx, nz } = p); out.yaw = Math.atan2(p.tx, p.tz) + bend;
  }
  x += nx * l; z += nz * l;
  out.x = x; out.z = z; out.pos = { x, y: track.heightAt(x, z), z };
  return out;
}

/**
 * @param {THREE.Scene} scene
 * @param {{ glow: object }} o js/car/carGlow.js
 */
export function createCompany(scene, { glow }) {
  const remotes = createRemoteCars(scene, null, { glow });
  const players = new Map(), list = [], none = [];
  let shown = false, clock = 0, last = 0, track = null, lane = null;
  Object.values(CAR_SPECS).forEach((stock, i) => {
    const look = cleanBuild(stock.id, { paint: PAINTS_SHOWN[i % PAINTS_SHOWN.length] });
    const player = { id: stock.id, name: '', car: stock.id, look };
    list.push({ id: stock.id, carId: stock.id, player, car: null, shown: true, rest: new Array(FRAME_SIZE).fill(0), rank: 0, on: false, way: 0, radius: 0.32, spec: stock, engine: { rpm: 0, throttle: 0, gear: 1, boosting: 0 }, pops: none, moment: null,
      state: { pops: none, lamps: { left: 0, right: 0, flash: 0 } } });
  });
  const byId = new Map(list.map((b) => [b.id, b]));

  const spot = {}, end = {};

  /** Let a car sink into its springs where it will stand. */
  function settle(b) {
    const spec = buildSpec(b.id, b.player.look);
    placeAt(track, lane, PLACES[b.rank], 0, end);
    const car = createCar(spec, 'arcade', { pos: end.pos, yaw: end.yaw });
    const still = [{ throttle: 0, brake: 1, steer: 0, handbrake: 1, boost: 0, shift: 0, manual: false }];
    for (let i = Math.round(0.8 / DT); i > 0; i--) stepCars([car], still, track, DT);
    packFrame(car, b.rest);
    for (let i = 7; i < 10; i++) b.rest[i] = 0;
    b.radius = spec.wheelRadius ?? 0.32;
    b.way = WAY[b.rank - 1];
    for (const w of b.car.wheels) w.load = spec.mass * G / 4; // for the smoke; a frame does not carry it
  }

  const net = {
    id: null, players,
    of: (id) => byId.get(id).state,
    /** Where a car is now: at rest, or on its way. */
    frameAt(id, out) {
      const b = byId.get(id);
      if (!shown || !b.on) return false;
      for (let i = 0; i < FRAME_SIZE; i++) out[i] = b.rest[i];
      const { left, speed: v, since, braking } = rollIn(clock, b.way);
      b.state.lamps.flash = flashAt(clock - last) === b.rank ? 1 : 0;
      let dip = 0, more = 0;
      if (since < 1.2) {
        dip = DIP * (braking ? Math.min(1, (SPEED - v) / 3) : since > 0 ? Math.exp(-5 * since) * Math.cos(9 * since) : 0);
        placeAt(track, lane, PLACES[b.rank], 0, end); placeAt(track, lane, PLACES[b.rank], left, spot);
        out[0] += spot.x - end.x; out[2] += spot.z - end.z;
        out[1] += spot.pos.y - end.pos.y;
        more = spot.yaw - end.yaw;
        const slide = Math.abs(spot.drift), way = spot.yaw - spot.drift;
        out[7] = Math.sin(way) * v; out[9] = Math.cos(way) * v;
        out[10] = Math.max(-0.6, Math.min(0.6, spot.drift)); // the front wheels stay on the way it goes
        for (let i = 0; i < 4; i++) out[16 + i * 3 + 2] = v > 2 ? Math.min(0.85, slide * (i > 1 ? 1.3 : 0.5)) : 0;
      }
      const s = Math.sin(more / 2), c = Math.cos(more / 2), x = out[3], y = out[4], z = out[5], w = out[6]; // a turn about the world's up, before the car's own
      const qx = c * x + s * z, qy = c * y + s * w, qz = c * z - s * x, qw = c * w - s * y, p = Math.sin(dip / 2), q = Math.cos(dip / 2); // then the nose down
      out[3] = qx * q + qw * p; out[4] = qy * q + qz * p; out[5] = qz * q - qy * p; out[6] = qw * q - qx * p;
      const e = b.engine, idle = b.spec.idle ?? 0.12, driving = since < 0;
      e.throttle = driving && !braking ? 1 : 0;
      e.rpm = driving ? Math.max(idle, (0.3 + 0.5 * v / SPEED) * (1 + 0.06 * Math.sin(clock * 7 + b.rank))) : idle;
      e.gear = driving ? 2 : 1;
      out[11] = e.rpm; out[12] = driving ? 0.7 : 0; out[13] = braking || !driving ? 1 : 0; out[14] = 0;
      for (let i = 0; i < 4; i++) out[16 + i * 3 + 1] = (out[16 + i * 3 + 1] - left / b.radius) % (Math.PI * 2);
      return true;
    },
  };

  /** Bangs from the exhaust since `was`: at the lift before the brakes. */
  function bangs(b, was) {
    const lift = (b.way - SPEED * SPEED / (2 * BRAKE)) / SPEED;
    return [lift, lift + 0.35].some((at) => at > was && at <= clock) ? BANG : none;
  }

  return {
    /** Build every car but `carId`, where a pause does not matter; the rest is built when it is first needed. */
    knows(carId) { return list.every((b) => b.id === carId || players.has(b.id)); }, // can stand there without building one
    prepare(carId) {
      let more = false;
      for (const b of list) if (b.id !== carId && !players.has(b.id)) { players.set(b.id, b.player); more = true; }
      if (!more) return;
      remotes.sync(players);
      for (const b of list) b.car = remotes.cars.get(b.id)?.car ?? null;
    },
    /**
     * They come up from behind the own car.
     * @param {{ track: object, start: { pos, yaw }, onRoad: boolean, carId: string, lights: boolean }} o start: of the track;
     *   carId: the own car, which nobody else drives;
     *   still: they stand there already
     */
    enter(o) {
      this.prepare(o.carId);
      track = o.track;
      lane = laneOf(track, o.start, o.onRoad);
      remotes.setHeadlights(o.lights);
      let rank = 0;
      for (const b of list) {
        b.on = b.id !== o.carId;
        if (!b.on) continue;
        b.rank = ++rank;
        settle(b);
      }
      last = Math.max(...WAY.map((way) => rollIn(0, way).since * -1));
      clock = o.still ? last + GREET - 0.5 : 0; shown = true; // who stands there already greets the new car
    },
    leave() { shown = false; for (const rec of remotes.cars.values()) rec.group.visible = rec.shown = false; },
    get shown() { return shown; },
    /** Cars for the smoke (js/fx/fx.js) and for the ear (audio.updateOthers). */
    get cars() { return shown ? list.filter((b) => b.car && b.on) : none; },
    /** Between carGlow.begin() and end(). */
    update(camera, dt, look) {
      const was = clock;
      if (shown) {
        clock += dt;
        for (const b of list) { b.state.pops = b.pops = b.on && dt > 0 ? bangs(b, was) : none; }
      }
      remotes.update(net, camera, dt, look);
    },
    dispose() { remotes.dispose(); },
  };
}
