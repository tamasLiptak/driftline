// Where the driver's head looks, seen from outside: to where the car goes, in a drift through the side window, and into the
// bend. It leans against the force. Pure: no three.js, no clock, no allocation per frame.
//
// As in driverMotion.js the only inputs are the velocity and the axes of the car, so the own car and the cars of other
// players (js/physics/frame.js) turn the head alike. Angles in body space, rad: yaw + = to the left, pitch + = down,
// roll + = the top of the head to the right (a turn about +z, forward).
//
// A driver looks first and the car follows: the head answers to how fast the slide builds up and to the front wheels, too.

const PAUSE = 0.25;          // s, a longer frame says nothing about forces
const JUMP = 1;              // m beyond what the speed explains: the car was put somewhere else
const SLOW = 1.5, SURE = 6;  // m/s, below the one the driver looks ahead, above the other all the way to where the car goes
const SIDE = 0.96;           // share of the angle of the slide that the head turns, the eyes do the rest
const MAX_YAW = 1.2, MAX_PITCH = 0.1, MAX_ROLL = 0.16; // rad, never reached
const LEAD = 0.16, MAX_LEAD = 0.35, TAU_LEAD = 0.05; // s, rad and s: the eyes are ahead of a car that begins to slide or comes back
const WISH = 0.3;            // share of the angle of the front wheels: they point where the driver wants to go, in a bend and in a drift
const LOST_FROM = 1.9, LOST_TO = 2.7; // rad: a car that slides backwards takes the eyes back to the front, there is no shorter side
const AHEAD = 0.4, GLANCE = 0.45; // s of the bend the driver looks ahead, and how much more in a glance down the road
const GLANCE_EVERY = 3.4, GLANCE_TIME = 1.1; // s
const MAX_BEND = 0.45;       // rad the head turns into a bend at most
const BACK = -1, BACK_FROM = 0.4, BACK_TO = 2; // rad over the right shoulder; m/s backwards in reverse gear
const LEAN = 0.012, NOD = 0.005; // rad per m/s²
const FAR = 0.025;           // rad the chin comes up at speed: the eyes are far down the road
const TAU_PUSH = 0.12;       // s, forces are felt this softly
const OMEGA = 10, OMEGA_TILT = 9; // 1/s, critically damped

const num = (x) => (Number.isFinite(x) ? x : 0);
const dot = (a, b) => num(num(a?.x) * num(b?.x) + num(a?.y) * num(b?.y) + num(a?.z) * num(b?.z));
const length = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Stays below the limit, and hardly touches what is well below it. */
const soft = (x, limit) => { const r = x / limit; return x / Math.sqrt(Math.sqrt(1 + r * r * r * r)); };

const spring = () => ({ x: 0, v: 0 });
/** Critically damped spring toward `to`, solved exactly: the same path at every frame rate. */
function pull(s, to, omega, dt) {
  const d = s.x - to, c = s.v + omega * d, e = Math.exp(-omega * dt);
  s.x = to + (d + c * dt) * e;
  s.v = (s.v - omega * c * dt) * e;
  return s.x;
}

/** @returns {{ update(car: object, dt: number): void, reset(): void, yaw: number, pitch: number, roll: number }} */
export function createDriverLook() {
  const vel = { x: 0, y: 0, z: 0 }, pos = { x: 0, y: 0, z: 0 }, push = { x: 0, y: 0, z: 0 };
  const now = { side: 0, ahead: 0, time: 0, angle: 0, rate: 0 }; // m/s² to the left and forward, smoothed; s; rad of the slide and rad/s, smoothed
  const yaw = spring(), pitch = spring(), roll = spring();
  let primed = false;

  const out = {
    yaw: 0, pitch: 0, roll: 0,

    /** The next update looks the right way at once. */
    reset() {
      primed = false;
      now.side = now.ahead = now.time = now.angle = now.rate = 0;
      yaw.x = yaw.v = pitch.x = pitch.v = roll.x = roll.v = 0;
      out.yaw = out.pitch = out.roll = 0;
    },

    /** @param {object} car CarState of js/physics or a drawn copy of one; missing fields count as 0  @param {number} dt s, 0 freezes, but the first frame after reset() always looks */
    update(car, dt) {
      if (!(dt > 0)) dt = 0;
      if (!car || (primed && !dt)) return;
      const v = car.vel, p = car.pos;
      const vx = soft(num(v?.x), 1e4), vy = soft(num(v?.y), 1e4), vz = soft(num(v?.z), 1e4);
      const dv = length(vx - vel.x, vy - vel.y, vz - vel.z);
      const way = p ? length(num(p.x) - pos.x, num(p.y) - pos.y, num(p.z) - pos.z) : 0;
      const jumped = !primed || dt > PAUSE || way > JUMP + 2 * dt * (length(vx, vy, vz) + dv);
      push.x = (vx - vel.x) / dt; push.y = (vy - vel.y) / dt; push.z = (vz - vel.z) / dt;
      vel.x = vx; vel.y = vy; vel.z = vz;
      if (p) { pos.x = num(p.x); pos.y = num(p.y); pos.z = num(p.z); }
      if (dt > PAUSE) dt = PAUSE;
      if (jumped) push.x = push.y = push.z = now.side = now.ahead = 0;
      const k = 1 - Math.exp(-dt / TAU_PUSH);
      now.side += (dot(push, car.left) - now.side) * k;
      now.ahead += (dot(push, car.forward) - now.ahead) * k;
      now.time = (now.time + dt) % GLANCE_EVERY;

      const ahead = dot(vel, car.forward), left = dot(vel, car.left), speed = Math.sqrt(ahead * ahead + left * left);
      const angle = speed > 0 ? Math.atan2(left, ahead) : 0, sure = ramp(speed, SLOW, SURE);
      const slid = Math.atan2(Math.sin(angle - now.angle), Math.cos(angle - now.angle));
      now.rate = jumped || !(dt > 0) ? 0 : now.rate + (sure * slid / dt - now.rate) * (1 - Math.exp(-dt / TAU_LEAD));
      now.angle = angle;
      // How fast the way itself turns to the left: the part of the force across it.
      const turn = speed > SLOW ? (now.side * ahead - now.ahead * left) / (speed * speed) : 0;
      const g = now.time - (GLANCE_EVERY - GLANCE_TIME), glance = g > 0 ? Math.sin(Math.PI * g / GLANCE_TIME) ** 2 : 0;
      const there = 1 - ramp(Math.abs(angle), LOST_FROM, LOST_TO);
      const back = car.gear < 0 ? ramp(-ahead, BACK_FROM, BACK_TO) : 0;
      const wish = soft(LEAD * now.rate, MAX_LEAD) - WISH * soft(num(car.steerAngle), 1);
      const look = sure * there * (SIDE * angle + wish + soft(turn * (AHEAD + GLANCE * glance), MAX_BEND)) * (1 - back) + BACK * back;
      const nod = soft(-NOD * now.ahead - FAR * ramp(speed, 10, 40), MAX_PITCH), lean = soft(-LEAN * now.side, MAX_ROLL);
      const toYaw = soft(look, MAX_YAW);
      if (!primed) { primed = true; yaw.x = toYaw; pitch.x = nod; roll.x = lean; }
      out.yaw = pull(yaw, toYaw, OMEGA, dt);
      out.pitch = pull(pitch, nod, OMEGA_TILT, dt);
      out.roll = pull(roll, lean, OMEGA_TILT, dt);
    },
  };
  return out;
}
