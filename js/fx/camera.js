// Car cameras. The outside views follow a blend of nose and direction of travel: 'chase' stays mostly behind the
// nose, 'drift' looks purely along the travel direction and leads into the curve, so a drift is seen from the side.
// 'hood' and 'cockpit' ride on the car; the cockpit turns the driver's head toward where the car is going.

const MODES = ['chase', 'drift', 'far', 'hood', 'cockpit'];
// nose: share of the slip angle the camera follows (0 = pure travel direction). lead: seconds of curve to look into.
// All fov values are horizontal degrees. fov: added to the player's setting. gain, boostGain: extra at top speed
// and on boost.
const VIEW = {
  chase: { dist: 5.2, height: 1.75, aim: 0.85, ahead: 2.6, fov: 0, nose: 0.45, lead: 0, gain: 16, boostGain: 10 },
  drift: { dist: 5.9, height: 1.55, aim: 0.75, ahead: 3.4, fov: 4, nose: 0, lead: 0.32, gain: 15, boostGain: 10 },
  far: { dist: 7.8, height: 2.65, aim: 0.85, ahead: 3.0, fov: -6, nose: 0.16, lead: 0, gain: 16, boostGain: 10 },
  hood: { dist: 5.2, height: 1.75, aim: 0, ahead: 0, fov: 4, nose: 0, lead: 0, gain: 10, boostGain: 8 },
  cockpit: { dist: 5.2, height: 1.75, aim: 0, ahead: 0, fov: 0, nose: 0, lead: 0, gain: 6, boostGain: 6 },
};
/** Player setting: horizontal field of view in degrees. */
export const FOV_MIN = 80, FOV_MAX = 120, FOV_DEFAULT = 90, FOV_STEP = 10;
const DEG = Math.PI / 180;
/** Vertical fov (what three.js wants) that gives `h` degrees across a screen of this aspect. */
const vertical = (h, aspect) => Math.min(110, 2 * Math.atan(Math.tan(Math.min(h, 160) * DEG / 2) / (aspect || 16 / 9)) / DEG);
const MAX_LEAD = 0.4;          // rad, how far the drift camera looks into a curve
const HEAD_TURN = 0.75;        // share of the drift angle the driver's head turns toward the travel direction
const DEFAULT_EYE = { x: 0.34, y: 0.62, z: -0.3 };
const CLEARANCE = 0.75;        // minimum height above the ground

const wrap = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const groundOf = (car) => car.pos.y - (car.spec.restHeight ?? 0.5);

/**
 * @param {THREE.PerspectiveCamera} camera
 * @returns {{update: Function, snap: Function, cycle: () => string, cycleFov: () => number,
 *   shake: (amount: number) => void, mode: string, fov: number, eye: {x, y, z}}}
 */
export function createChaseCamera(camera) {
  let mode = 'chase';
  let yaw = 0, yawRate = 0;        // smoothed viewing direction
  let dist = 5, height = 1.6, focusY = 0, climb = 0, fov = FOV_DEFAULT, boost = 0; // fov: horizontal, smoothed
  let reverse = 0;                 // 0..1, 1 = deliberately driving backwards
  let trauma = 0, clock = 0;
  let lastX = 0, lastZ = 0, ready = false;
  let setting = FOV_DEFAULT, eye = DEFAULT_EYE;
  let lastTravel = 0, travelRate = 0, headYaw = 0;

  /** Direction the camera should look in, from travel and nose. */
  function wantedYaw(car) {
    const flat = Math.hypot(car.vel.x, car.vel.z);
    const nose = car.yaw;
    const travel = flat > 0.3 ? Math.atan2(car.vel.x, car.vel.z) : nose;
    const off = wrap(nose - travel), v = VIEW[mode];
    // Standing and crawling: look along the nose. Driving: along the travel direction.
    const w = ramp(1.5, 7, flat) * (1 - reverse);
    // Past 90° the nose share fades out, so a spin does not whip the camera around.
    const lead = clamp(travelRate * v.lead, -MAX_LEAD, MAX_LEAD) * ramp(6, 14, flat);
    const look = travel + off * v.nose * Math.max(0, Math.cos(off)) + lead;
    return nose + wrap(look - nose) * w;
  }

  function placeHood(car, track) {
    const s = car.spec, f = car.forward, u = car.up, l = car.left;
    const up = (s.height ?? 1.3) * 0.88 - (s.restHeight ?? 0.5), fwd = (s.length ?? 4.4) * 0.17;
    const px = car.pos.x + u.x * up + f.x * fwd, pz = car.pos.z + u.z * up + f.z * fwd;
    const py = Math.max(car.pos.y + u.y * up + f.y * fwd, track.heightAt(px, pz) + 0.3);
    // Keep a quarter of the world's up, so body roll is felt but does not tilt the horizon fully.
    camera.up.set(u.x * 0.75, 0.25 + u.y * 0.75, u.z * 0.75).normalize();
    camera.position.set(px, py, pz);
    // Look slightly into the direction of travel, so the exit of a drift stays visible. + = left.
    const off = car.speed > 4 && car.forwardSpeed > 0 ? clamp(wrap(Math.atan2(car.vel.x, car.vel.z) - car.yaw), -0.6, 0.6) : 0;
    const look = off * 0.35 * ramp(4, 12, car.speed), c = Math.cos(look) * 10, n = Math.sin(look) * 10;
    camera.lookAt(px + f.x * c + l.x * n - u.x * 0.8, py + f.y * c + l.y * n - u.y * 0.8, pz + f.z * c + l.z * n - u.z * 0.8);
  }

  /** Driver's eye, fixed to the car; the head turns toward the direction of travel. */
  function placeCockpit(car, track) {
    const f = car.forward, u = car.up, l = car.left;
    const px = car.pos.x + l.x * eye.x + u.x * eye.y + f.x * eye.z;
    const pz = car.pos.z + l.z * eye.x + u.z * eye.y + f.z * eye.z;
    const py = Math.max(car.pos.y + l.y * eye.x + u.y * eye.y + f.y * eye.z, track.heightAt(px, pz) + 0.3);
    camera.up.set(u.x * 0.85, 0.15 + u.y * 0.85, u.z * 0.85).normalize();
    camera.position.set(px, py, pz);
    const c = Math.cos(headYaw) * 10, n = Math.sin(headYaw) * 10;
    camera.lookAt(px + f.x * c + l.x * n - u.x * 0.55, py + f.y * c + l.y * n - u.y * 0.55, pz + f.z * c + l.z * n - u.z * 0.55);
  }

  function place(car, track) {
    if (mode === 'hood') { placeHood(car, track); return; }
    if (mode === 'cockpit') { placeCockpit(car, track); return; }
    const v = VIEW[mode], sx = Math.sin(yaw), cz = Math.cos(yaw);
    const x = car.pos.x - sx * dist, z = car.pos.z - cz * dist;
    const floor = Math.max(track.heightAt(x, z), track.heightAt(x + sx * 0.8, z + cz * 0.8)) + CLEARANCE;
    const y = Math.max(focusY - climb * dist * 0.8 + height, floor);
    camera.up.set(0, 1, 0);
    camera.position.set(x, y, z);
    camera.lookAt(car.pos.x + sx * v.ahead, focusY + v.aim + climb * v.ahead, car.pos.z + cz * v.ahead);
  }

  const wave = (f, p) => Math.sin(clock * f + p) * 0.6 + Math.sin(clock * f * 1.71 + p * 2.3) * 0.4;
  function shakeView(dt) {
    if (trauma <= 0) return;
    trauma = Math.max(0, trauma - dt * 1.9);
    clock += dt;
    const a = trauma * trauma;
    camera.rotateX(a * 0.022 * wave(41, 1));
    camera.rotateY(a * 0.018 * wave(37, 4));
    camera.rotateZ(a * 0.026 * wave(33, 2));
    camera.position.y += Math.abs(a * 0.05 * wave(45, 5));
  }

  function applyFov() {
    const v = vertical(fov, camera.aspect);
    if (Math.abs(camera.fov - v) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  const api = {
    get mode() { return mode; },
    set mode(m) { if (MODES.includes(m)) mode = m; },

    /** Next view: chase → drift → far → hood → cockpit. Returns the new mode. */
    cycle() {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      return mode;
    },

    /** Horizontal field of view setting, FOV_MIN..FOV_MAX degrees. Takes effect smoothly, or at once on snap. */
    get fov() { return setting; },
    set fov(deg) { setting = Number.isFinite(deg) ? clamp(Math.round(deg), FOV_MIN, FOV_MAX) : FOV_DEFAULT; },

    /** Next step of the setting: 80, 90 … 120, then back to 80. Returns the new setting. */
    cycleFov() {
      setting = setting >= FOV_MAX ? FOV_MIN : Math.min(FOV_MAX, (Math.floor(setting / FOV_STEP) + 1) * FOV_STEP);
      return setting;
    },

    /** Driver's eye in car space (+x left, +y up, +z forward), for the cockpit view. */
    get eye() { return eye; },
    set eye(e) { eye = e && Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.z) ? e : DEFAULT_EYE; },

    /** Add an impact, 0..1. */
    shake(amount) { trauma = Math.min(1, trauma + Math.max(0, amount || 0) * 0.9); },

    /** Jump behind the car without any swing. */
    snap(car, track) {
      const v = VIEW[mode];
      reverse = 0;
      yaw = wrap(wantedYaw(car));
      yawRate = climb = trauma = boost = travelRate = headYaw = 0;
      lastTravel = Math.atan2(car.vel.x, car.vel.z);
      dist = v.dist; height = v.height; fov = setting + v.fov;
      focusY = groundOf(car);
      lastX = car.pos.x; lastZ = car.pos.z;
      ready = true;
      place(car, track);
      applyFov();
    },

    /** Follow the car. Safe with dt = 0. */
    update(car, dt, track) {
      const jump = Math.hypot(car.pos.x - lastX, car.pos.z - lastZ);
      if (!ready || jump > 4 + car.speed * dt * 4) { api.snap(car, track); return; }
      lastX = car.pos.x; lastZ = car.pos.z;
      const v = VIEW[mode], flat = Math.hypot(car.vel.x, car.vel.z);

      // Rolling straight backwards in reverse gear or slowly means the driver is reversing: stay behind the car.
      // A fast half-spin also moves backwards, but there the camera keeps the travel direction.
      const back = flat > 0.5 && (car.gear < 0 || flat < 11) && car.forwardSpeed < -0.85 * flat;
      reverse += ((back ? 1 : 0) - reverse) * ease(back ? 2.2 : 3.5, dt);

      // How fast the direction of travel turns, for the drift camera's lead and the driver's head.
      const travel = Math.atan2(car.vel.x, car.vel.z);
      if (dt > 0) {
        const rate = flat > 3 ? wrap(travel - lastTravel) / dt : 0;
        travelRate += (clamp(rate, -3, 3) - travelRate) * ease(5, dt);
        const drift = car.forwardSpeed > 0 ? clamp(wrap(travel - car.yaw), -1.1, 1.1) * ramp(4, 12, flat) : 0;
        headYaw += (drift * HEAD_TURN - headYaw) * ease(4, dt);
      }
      lastTravel = travel;

      // Critically damped spring on the angle: no overshoot, no jerk. It turns in quicker with speed.
      // The error is capped, so even a 180° change swings around at a calm, limited rate.
      if (dt > 0) {
        const stiff = 4.2 + 4.2 * ramp(3, 25, flat), target = wantedYaw(car);
        const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
        for (let k = 0; k < n; k++) {
          yawRate += (stiff * stiff * clamp(wrap(target - yaw), -1.1, 1.1) - 2 * stiff * yawRate) * h;
          yaw += yawRate * h;
        }
        yaw = wrap(yaw);
      }

      const burn = car.boosting || 0, fast = ramp(6, 62, flat);
      boost += (burn - boost) * ease(burn > boost ? 5 : 2.5, dt);
      dist += (v.dist + fast * 0.7 + boost * 0.55 - dist) * ease(3.2, dt);
      height += (v.height + fast * 0.12 - height) * ease(3.2, dt);
      // Filter suspension bumps, but never lag far behind a drop or crest.
      const gy = groundOf(car);
      focusY = clamp(focusY + (gy - focusY) * ease(11, dt), gy - 0.35, gy + 0.35);
      const slope = flat > 3 ? clamp(car.vel.y / flat, -0.35, 0.35) : 0;
      climb += (slope - climb) * ease(2.6, dt);
      fov += (setting + v.fov + v.gain * fast + v.boostGain * boost - fov) * ease(3.5, dt);

      place(car, track);
      shakeView(dt);
      applyFov();
    },
  };
  return api;
}
