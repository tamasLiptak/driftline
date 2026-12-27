// DRIFTLINE title background: the autopilot drifts the car around the track and a slow, filmic
// camera cuts between a few shots. Without an autopilot the camera circles the parked car.
// The car, race and drift are the game's own; this module only steers and films them.

const SHOT_TIME = [6.5, 8.5];     // s per shot, min and max
const STUCK_TIME = 3;             // s below 1.5 m/s before the car goes back to the start
const FLIP_TIME = 1.5;
const VFOV = 38;                  // vertical degrees, a long lens for the outside shots
const NARROW = 13;                // m: on a road below this width the camera stays between the rails
const SHOULDER = 0.55;            // m it may stand beside the asphalt there (rail and rock are 1 m away)

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Where the drive begins on a narrow mountain road: slides only in the tight bends, or it scrapes along the rail. */
const CALM = { lateral: 7, braking: 6, angle: 25, wide: 45 };

/**
 * @param {THREE.PerspectiveCamera} camera
 */
export function createAttract(camera) {
  let factory = null;      // createAutopilot, once its module has loaded
  let pilot = null;
  let track = null;
  let stuck = 0, shotTime = 0, shotLength = 7, shotIndex = 0, clock = 0, cooling = false, coolTime = 0;
  let orbit = 0;
  const shot = { kind: 'orbit', x: 0, y: 0, z: 0, side: 1, ready: false };
  const look = { x: 0, y: 0, z: 0 };
  // Reused lookups, so the camera allocates nothing per frame.
  const spot = { dist: 0, lateral: 0, index: 0, offRoad: false }, shotSpot = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const aheadPoint = {}, bendPoint = {}, roadPoint = {};
  const out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  let hint;

  /** Deterministic shot order: no Math.random needed for a nice mix. */
  const ORDER = ['trackside', 'heli', 'tracking', 'trackside', 'low', 'heli'];

  function nextShot(car) {
    shotIndex = (shotIndex + 1) % ORDER.length;
    shotTime = 0;
    shotLength = SHOT_TIME[0] + ((shotIndex * 0.37) % 1) * (SHOT_TIME[1] - SHOT_TIME[0]);
    shot.kind = pilot ? ORDER[shotIndex] : 'orbit';
    shot.side = shotIndex % 2 ? 1 : -1;
    shot.ready = false;
    if (shot.kind === 'trackside' && track) {
      // A fixed camera beside the road ahead; the car drives past it.
      const p = track.project(car.pos.x, car.pos.z, hint, shotSpot);
      const ahead = track.pointAt(p.dist + 32 + car.speed * 1.4, aheadPoint);
      const k = track.pointAt(p.dist + 32 + car.speed * 1.4 + 10, bendPoint).curvature ?? 0;
      const side = k > 0 ? -1 : k < 0 ? 1 : shot.side;        // outside of the next bend sees the drift
      const off = ahead.width / 2 + (ahead.width < NARROW ? SHOULDER : 3.5);
      const x = ahead.x + ahead.nx * off * side, z = ahead.z + ahead.nz * off * side;
      shot.x = x; shot.z = z;
      shot.y = Math.max(ahead.y, track.heightAt(x, z)) + 1.25;
    }
  }

  function aimAt(car, dt, rate) {
    const k = shot.ready ? ease(rate, dt) : 1;
    look.x += (car.pos.x - look.x) * k;
    look.y += (car.pos.y + 0.1 - look.y) * k;
    look.z += (car.pos.z - look.z) * k;
  }

  function follow(x, y, z, dt, rate) {
    const k = shot.ready ? ease(rate, dt) : 1;
    shot.x += (x - shot.x) * k;
    shot.y += (y - shot.y) * k;
    shot.z += (z - shot.z) * k;
  }

  /** On a narrow road: move the camera sideways onto the road, out of the trees and the rock. */
  function keepOnRoad() {
    const at = track.project(shot.x, shot.z, hint, shotSpot);
    const p = track.pointAt(at.dist, roadPoint);
    if (p.width >= NARROW) return;
    const room = p.width / 2 + SHOULDER;
    if (Math.abs(at.lateral) <= room) return;
    const lateral = Math.sign(at.lateral) * room;
    shot.x = p.x + p.nx * lateral;
    shot.z = p.z + p.nz * lateral;
  }

  return {
    /** Hand over createAutopilot once it is available. */
    setFactory(fn) { factory = typeof fn === 'function' ? fn : null; },
    get driving() { return !!pilot; },
    /** Boost button held this step (the autopilot's wish), for drift.update. */
    get boostHeld() { return !!pilot && !cooling && (typeof pilot.wantBoost === 'boolean' ? pilot.wantBoost : (out.boost ?? 0) > 0); },

    /**
     * Start filming `car` on `track`. Builds a fresh autopilot.
     * @param {{carId: string, mode: string}} config
     * @param {{cool?: boolean}} [o] cool: let the car roll out after a finish
     */
    setup(newTrack, car, config, { cool = false } = {}) {
      track = newTrack;
      pilot = null;
      if (factory) {
        try { pilot = factory(track, { carId: config.carId, mode: config.mode, drift: true, boost: true, ...(track.def?.spawn ? CALM : null) }); } catch (e) { console.warn('autopilot', e); pilot = null; }
      }
      cooling = cool;
      coolTime = 0;
      stuck = 0;
      hint = undefined;
      shotIndex = -1;
      nextShot(car);
    },

    /**
     * Input for the next fixed step, or null when nothing drives (parked).
     * @returns {{throttle, brake, steer, handbrake, boost, shift, manual}|null}
     */
    control(car, drift, race, dt) {
      if (!pilot) {
        out.throttle = 0; out.brake = cooling ? 0.5 : 0; out.steer = 0; out.handbrake = cooling ? 0 : 1;
        out.boost = 0; out.shift = 0;
        return out;
      }
      const c = pilot.control(car, drift, race, out) ?? out;
      if (cooling) {
        // After the finish the autopilot keeps steering but lets the car roll out.
        coolTime += dt;
        c.throttle = coolTime < 1.2 ? c.throttle * 0.4 : 0;
        c.brake = coolTime < 1.2 ? 0 : Math.max(c.brake ?? 0, 0.35);
        c.handbrake = 0;
        c.boost = 0;
      }
      return c;
    },

    /** Should the car go back to the start? (finished, stuck or on its roof) */
    needsReset(car, race, dt) {
      if (cooling || !pilot) return false;
      stuck = car.speed < 1.5 ? stuck + dt : 0;
      return race.finished === true || stuck > STUCK_TIME || car.flippedTime > FLIP_TIME;
    },

    /** Called after the car was put back to the start. */
    restarted(car) { stuck = 0; pilot?.reset?.(); hint = undefined; shotIndex = -1; nextShot(car); },

    /** Place the camera. dt = 0 keeps it still. */
    update(car, dt) {
      if (!track) return;
      clock += dt;
      shotTime += dt;
      const p = track.project(car.pos.x, car.pos.z, hint, spot);
      hint = p.index;
      if (camera.fov !== VFOV) { camera.fov = VFOV; camera.updateProjectionMatrix(); }
      camera.up.set(0, 1, 0);
      const flat = Math.hypot(car.vel.x, car.vel.z);
      const travel = flat > 2 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw;
      const fx = Math.sin(travel), fz = Math.cos(travel);
      const narrow = track.pointAt(p.dist, roadPoint).width < NARROW;
      switch (shot.kind) {
        case 'trackside': {
          aimAt(car, dt, 6);
          const d = Math.hypot(car.pos.x - shot.x, car.pos.z - shot.z);
          // Cut once the car is well past, or the shot ran long.
          const behind = (shot.x - car.pos.x) * fx + (shot.z - car.pos.z) * fz < -18;
          if ((behind && d > 22) || shotTime > shotLength + 4) nextShot(car);
          break;
        }
        case 'heli': {
          // High and wide, slowly sliding around the car.
          const a = travel + Math.PI * 0.72 * shot.side + shotTime * 0.06 * shot.side;
          follow(car.pos.x + Math.sin(a) * 13, car.pos.y + (narrow ? 2.8 : 5.5), car.pos.z + Math.cos(a) * 13, dt, 1.4);
          aimAt(car, dt, 5);
          if (shotTime > shotLength) nextShot(car);
          break;
        }
        case 'tracking': {
          // Alongside the car, the way a camera car would film it.
          const sx = fz * shot.side, sz = -fx * shot.side, back = narrow ? 6.5 : 3; // no room beside the car: from behind
          follow(car.pos.x + sx * 8.5 - fx * back, car.pos.y + 1.1, car.pos.z + sz * 8.5 - fz * back, dt, 1.8);
          aimAt(car, dt, 7);
          if (shotTime > shotLength) nextShot(car);
          break;
        }
        case 'low': {
          // Low in front, looking back at the car as it comes sideways.
          follow(car.pos.x + fx * 9 + fz * 2.5 * shot.side, car.pos.y + 0.15, car.pos.z + fz * 9 - fx * 2.5 * shot.side, dt, 2.2);
          aimAt(car, dt, 8);
          if (shotTime > shotLength * 0.8) nextShot(car);
          break;
        }
        default: {
          // Parked car: a slow circle.
          orbit += dt * 0.16;
          const a = car.yaw + 2.4 + orbit;
          shot.x = car.pos.x + Math.sin(a) * 7.8;
          shot.z = car.pos.z + Math.cos(a) * 7.8;
          shot.y = car.pos.y + 1.6 + Math.sin(clock * 0.21) * 0.25;
          look.x = car.pos.x; look.y = car.pos.y; look.z = car.pos.z;
        }
      }
      shot.ready = true;
      if (shot.kind !== 'trackside') keepOnRoad();
      // A moving shot that ends up on top of the car (a spin toward it) cuts away.
      if (shot.kind !== 'orbit' && shot.kind !== 'trackside' && Math.hypot(shot.x - car.pos.x, shot.z - car.pos.z) < 4) nextShot(car);
      const floor = track.heightAt(shot.x, shot.z) + 0.45;
      camera.position.set(shot.x, Math.max(shot.y, floor), shot.z);
      camera.lookAt(look.x, look.y, look.z);
      camera.updateMatrixWorld();
    },

    /** Start a new shot at once, e.g. after a teleport. */
    cut(car) { shotIndex = Math.max(-1, shotIndex - 1); nextShot(car); },
  };
}

