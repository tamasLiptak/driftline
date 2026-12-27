// Stopping at a pump of a fuel station: when the car can be switched, and the choice itself. Pure JS; the picture is js/ui/pumpPanel.js.
import { pumpAt } from '../track/stations.js';

export const STILL = 0.8;        // m/s below which the car stands
const WAIT = 0.35;               // s it has to stand
const SLOW = 14;                 // m/s below which the pump is offered while rolling up
const ALONG = 0.8;               // cosine between car and pump: it stands beside it, not across

/** @param {object[]} ids ids of the cars in the order they are shown */
export function createPumpStop(ids) {
  let still = 0;
  const at = { dist: 0, lateral: 0, index: 0, offRoad: false }, on = {};
  const stop = {
    /** The pump the car is beside ({ number, u, l, station }), or null; ready: it stands there; open: the choice is shown; index: the chosen car. */
    spot: null, ready: false, open: false, index: 0,

    /** Once per frame while driving. */
    update(track, car, dt) {
      const p = track.stationNear ? track.project(car.pos.x, car.pos.z, undefined, at) : null, station = p && track.stationNear(p.dist, p.lateral), flat = Math.hypot(car.forward.x, car.forward.z) || 1;
      const road = station ? track.pointAt(p.dist, on) : null, along = road ? (car.forward.x * road.tx + car.forward.z * road.tz) / flat : 0;
      const spot = station && Math.abs(car.speed) < SLOW && Math.abs(along) > ALONG ? pumpAt(station.u, p.lateral + (station.shift ?? 0)) : null;
      still = spot && Math.abs(car.speed) < STILL ? still + dt : 0;
      stop.spot = spot && { ...spot, station, back: along < 0 };
      stop.ready = still >= WAIT;
      if (stop.open && !stop.spot) stop.open = false;
      return stop;
    },
    /** Show the choice, starting at the car after the one that is driven. @returns {boolean} */
    show(current) {
      if (!stop.ready || stop.open) return false;
      stop.open = true; stop.index = (ids.indexOf(current) + 1) % ids.length;
      return true;
    },
    move(way) { if (stop.open) stop.index = (stop.index + way + ids.length) % ids.length; },
    get chosen() { return ids[stop.index]; },
    close() { stop.open = false; },
    reset() { still = 0; stop.spot = null; stop.ready = stop.open = false; },
  };
  return stop;
}
