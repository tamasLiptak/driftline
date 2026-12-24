// Records a real drive for tests of the view: the game's physics with the scripted driver on Kurogane Pass, no browser.
import { ALL_TRACKS } from '../../js/track/trackDefs.js';
import { buildTrack } from '../../js/track/buildTrack.js';
import { driveLaps } from './lapDriver.mjs';

const vec = (a) => ({ x: a.x, y: a.y, z: a.z });
let track = null;

/**
 * @param {{ carId?: string, drift?: boolean, maxTime?: number }} [o]
 * @returns {object[]} one state per physics step of 1/120 s, with the fields of a CarState that the driver's body reads
 */
export function recordDrive({ carId = 'kaido86', drift = true, maxTime = 90 } = {}) {
  track ??= buildTrack(ALL_TRACKS.find((t) => t.id === 'kurogane-pass'));
  const out = [];
  driveLaps(track, {
    carId, drift, boost: drift, laps: 1, maxTime, angle: 30, lateral: drift ? 10 : 11, braking: 6,
    trace(t, c) {
      out.push({
        t, pos: vec(c.pos), vel: vec(c.vel), angVel: vec(c.angVel), forward: vec(c.forward), left: vec(c.left), up: vec(c.up),
        speed: c.speed, forwardSpeed: c.forwardSpeed, slipAngle: c.slipAngle, steerAngle: c.steerAngle, rpm: c.rpm, gear: c.gear,
        throttle: c.throttle, brake: c.brake, handbrake: c.handbrake, boosting: c.boosting, groundedCount: c.groundedCount,
        wheels: c.wheels.map((w) => ({ compression: w.compression, slip: w.slip, surface: w.surface, grounded: w.grounded })),
      });
    },
  });
  return out;
}
