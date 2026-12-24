// DRIFTLINE: every tuning number of the car physics that is not pure geometry of an algorithm.
// CAR_SPECS = what a car is. MODES = how much the game helps. SURFACES = what it drives on.

export const GRAVITY = 9.81;
const DEG = Math.PI / 180;

/** Fills in the values that follow from the others. */
function defineCar(s) {
  const frontStatic = s.mass * GRAVITY * s.frontWeight / 2;
  const rearStatic = s.mass * GRAVITY * (1 - s.frontWeight) / 2;
  const springK = (load, freq) => load / GRAVITY * (2 * Math.PI * freq) ** 2;
  const kF = springK(frontStatic, s.springFreq[0]), kR = springK(rearStatic, s.springFreq[1]);
  const critical = (load, k) => 2 * Math.sqrt(k * load / GRAVITY);

  // Engine: scale the normalized torque curve so that its power peak is `powerKw`.
  const redlineRad = s.redline * Math.PI / 30;
  let peak = 0;
  for (let i = 0; i <= 100; i++) peak = Math.max(peak, i / 100 * sampleCurve(s.torqueCurve, i / 100));
  const peakTorque = s.powerKw * 1000 / (redlineRad * peak);

  return Object.freeze({
    ...s,
    restHeight: s.cgHeight,
    axleFront: s.wheelbase * (1 - s.frontWeight), // center of mass to front axle
    axleRear: s.wheelbase * s.frontWeight,
    staticLoad: [frontStatic, frontStatic, rearStatic, rearStatic],
    springK: [kF, kF, kR, kR],
    damper: [critical(frontStatic, kF), critical(frontStatic, kF), critical(rearStatic, kR), critical(rearStatic, kR)]
      .map((c) => c * s.damping),
    // Height of the upper spring mount above the center of mass, so that the parked car sits at restHeight.
    mountY: [frontStatic / kF, frontStatic / kF, rearStatic / kR, rearStatic / kR]
      .map((sag) => s.wheelRadius - s.cgHeight + s.travel - sag),
    inertia: {
      x: s.mass * s.gyration.pitch ** 2,
      y: s.mass * s.gyration.yaw ** 2,
      z: s.mass * s.gyration.roll ** 2,
    },
    redlineRad,
    peakTorque,
  });
}

/** Evenly spaced curve over 0..1 of redline. */
export function sampleCurve(curve, x) {
  const f = Math.min(Math.max(x, 0), 1) * (curve.length - 1);
  const i = Math.min(Math.floor(f), curve.length - 2);
  return curve[i] + (curve[i + 1] - curve[i]) * (f - i);
}

/** Raw tables of all cars, by id: what defineCar() starts from. buildSpec() applies the parts to a copy. */
const RAW_SPECS = {
  kaido86: {
    id: 'kaido86', name: 'Kaido 86',
    mass: 980, powerKw: 125, redline: 7600,
    gears: [3.57, 2.18, 1.56, 1.17, 0.87], finalDrive: 4.3, reverseRatio: 3.4,
    torqueCurve: [0.4, 0.55, 0.68, 0.78, 0.86, 0.92, 0.97, 1, 0.98, 0.93, 0.84], // high-revving four
    engineInertia: 0.07, idle: 0.12, launchRpm: 0.55, engineFriction: 0.16,
    maxSteer: 52 * DEG, wheelbase: 2.4, trackWidth: 1.42, wheelRadius: 0.295, wheelInertia: 0.9,
    length: 4.2, width: 1.66, height: 1.3, clearance: 0.16,
    cgHeight: 0.46, frontWeight: 0.53, gyration: { pitch: 1.2, yaw: 1.3, roll: 0.52 },
    springFreq: [1.75, 1.8], damping: 0.42, travel: 0.2, antiRoll: [9000, 6000], rollCenter: 0.08,
    grip: [1.0, 1.0], peakSlip: [0.17, 0.13], driftEase: 0.9,
    brakeG: 1.35, brakeBias: 0.64, dragCoef: 0.53, boostFade: [38, 56], // m/s
  },
  brawlerV8: {
    id: 'brawlerV8', name: 'Brawler V8',
    mass: 1680, powerKw: 338, redline: 6500,
    gears: [3.1, 2.05, 1.48, 1.1, 0.8], finalDrive: 3.5, reverseRatio: 3.0,
    torqueCurve: [0.6, 0.78, 0.88, 0.95, 0.99, 1, 1, 0.98, 0.94, 0.88, 0.78], // fat low-end torque
    engineInertia: 0.16, idle: 0.12, launchRpm: 0.4, engineFriction: 0.14,
    maxSteer: 48 * DEG, wheelbase: 2.72, trackWidth: 1.6, wheelRadius: 0.34, wheelInertia: 1.6,
    length: 4.8, width: 1.92, height: 1.36, clearance: 0.17,
    cgHeight: 0.52, frontWeight: 0.53, gyration: { pitch: 1.4, yaw: 1.58, roll: 0.6 },
    springFreq: [1.5, 1.55], damping: 0.36, travel: 0.24, antiRoll: [13000, 8000], rollCenter: 0.08,
    grip: [1.0, 1.0], peakSlip: [0.18, 0.14], driftEase: 0.6,
    brakeG: 1.25, brakeBias: 0.63, dragCoef: 0.74, boostFade: [46, 70], // m/s
  },
  raijinGt: {
    id: 'raijinGt', name: 'Raijin GT',
    mass: 1380, powerKw: 180, redline: 7400,
    gears: [3.25, 2.02, 1.46, 1.11, 0.9], finalDrive: 4.0, reverseRatio: 3.2,
    torqueCurve: [0.5, 0.66, 0.78, 0.87, 0.94, 0.98, 1, 1, 0.97, 0.92, 0.83], // even pull of a straight six
    engineInertia: 0.11, idle: 0.12, launchRpm: 0.48, engineFriction: 0.15,
    maxSteer: 50 * DEG, wheelbase: 2.66, trackWidth: 1.51, wheelRadius: 0.32, wheelInertia: 1.2,
    length: 4.55, width: 1.78, height: 1.36, clearance: 0.165,
    cgHeight: 0.49, frontWeight: 0.53, gyration: { pitch: 1.31, yaw: 1.3, roll: 0.56 },
    springFreq: [1.65, 1.7], damping: 0.4, travel: 0.22, antiRoll: [11500, 7300], rollCenter: 0.08,
    grip: [1.0, 1.0], peakSlip: [0.175, 0.135], driftEase: 0.85,
    brakeG: 1.3, brakeBias: 0.635, dragCoef: 0.55, boostFade: [42, 63], // m/s
  },
  valkor: {
    id: 'valkor', name: 'Valkor',
    mass: 1620, powerKw: 320, redline: 7200,
    gears: [3.2, 2.08, 1.52, 1.16, 0.88], finalDrive: 3.54, reverseRatio: 3.1,
    torqueCurve: [0.46, 0.66, 0.88, 0.98, 1, 1, 1, 0.99, 0.95, 0.88, 0.78], // two turbos: a broad plateau from low revs
    engineInertia: 0.11, idle: 0.12, launchRpm: 0.42, engineFriction: 0.15,
    maxSteer: 50 * DEG, wheelbase: 2.86, trackWidth: 1.62, wheelRadius: 0.33, wheelInertia: 1.37,
    length: 4.8, width: 1.89, height: 1.41, clearance: 0.16,
    cgHeight: 0.49, frontWeight: 0.52, gyration: { pitch: 1.4, yaw: 1.42, roll: 0.58 },
    springFreq: [1.75, 1.8], damping: 0.42, travel: 0.21, antiRoll: [14500, 9300], rollCenter: 0.08,
    grip: [1.0, 1.0], peakSlip: [0.17, 0.135], driftEase: 0.75,
    brakeG: 1.35, brakeBias: 0.63, dragCoef: 0.68, boostFade: [46, 70], // m/s
  },
};

/** All cars, by id. */
export const CAR_SPECS = {
  kaido86: defineCar(RAW_SPECS.kaido86),
  brawlerV8: defineCar(RAW_SPECS.brawlerV8),
  raijinGt: defineCar(RAW_SPECS.raijinGt),
  valkor: defineCar(RAW_SPECS.valkor),
};

/**
 * Garage parts: what each one does to a car's raw table. Light, fixed stages, set with dev/balance.mjs
 * inside the bounds of docs/superpowers/specs/2026-12-17-garage-design.md section 2.
 */
export const PART_EFFECTS = deepFreeze({
  // Turbo: powerKw factor per car, and a factor per point of torqueCurve (0, 0.1 .. 1 of redline): lag below
  // 0.4, more from 0.5 up. defineCar() rescales the curve to the new power, so the absolute torque falls below
  // 0.4 of redline and rises by the power factor from 0.5 up.
  turbo: { power: { kaido86: 1.18, brawlerV8: 1.11, raijinGt: 1.16, valkor: 1.1 }, curve: [0.74, 0.76, 0.79, 0.82, 0.85, 1.05, 1.05, 1.05, 1.05, 1.05, 1.05] },
  intake: { power: 1.03 },
  coilover: { springFreq: 1.15, damping: 1.1, antiRoll: 1.15, cgHeight: -0.015 }, // factors; cgHeight in m
  grip: { grip: [1.045, 1.045] }, // [front, rear] factors
  drift: { grip: [1.03, 0.965] },
});

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return Object.freeze(o);
}

const tunedSpecs = new Map();

/**
 * The spec of a car with its garage parts (js/car/build.js). Look fields of the build are ignored.
 * A stock build (or none) returns CAR_SPECS[id] itself, so specs can be compared by identity.
 * Tuned specs are deep-frozen, memoized per (id, turbo, intake, suspension, tires), shaped like CAR_SPECS[id].
 * Unknown part values count as stock.
 * @param {string} id car id
 * @param {object} [build] { turbo, intake, suspension, tires }
 */
export function buildSpec(id, build) {
  const stock = CAR_SPECS[id];
  if (!stock || !build) return stock;
  const turbo = build.turbo === true, intake = build.intake === 'cold-air', coilover = build.suspension === 'coilover';
  const tires = build.tires === 'grip' || build.tires === 'drift' ? build.tires : 'street';
  if (!turbo && !intake && !coilover && tires === 'street') return stock;
  const key = `${id}|${turbo}|${intake}|${coilover}|${tires}`;
  let spec = tunedSpecs.get(key);
  if (spec) return spec;

  const s = structuredClone(RAW_SPECS[id]), P = PART_EFFECTS;
  let power = 1;
  if (turbo) {
    power *= P.turbo.power[id] ?? 1;
    s.torqueCurve = s.torqueCurve.map((v, i) => v * sampleCurve(P.turbo.curve, i / (s.torqueCurve.length - 1)));
  }
  if (intake) power *= P.intake.power;
  s.powerKw *= power;
  if (coilover) {
    s.springFreq = s.springFreq.map((f) => f * P.coilover.springFreq);
    s.damping *= P.coilover.damping;
    s.antiRoll = s.antiRoll.map((k) => k * P.coilover.antiRoll);
    s.cgHeight += P.coilover.cgHeight;
  }
  if (tires !== 'street') s.grip = s.grip.map((g, i) => g * P[tires].grip[i]);

  spec = deepFreeze(defineCar(s));
  tunedSpecs.set(key, spec);
  return spec;
}

/** Assist and grip table. Both modes run the same physics, only these numbers differ. */
export const MODES = {
  arcade: {
    grip: 1.2,              // peak friction on dry asphalt
    slideGrip: 0.93,        // share of the peak grip left when a tire slides completely
    slideSoftness: 5,       // how many peak slips past the peak until half of that loss has happened
    counterSteer: 0.9,      // share of the perfect counter-steer angle that is added automatically
    steerSlip: 0.22,        // rad, front tire slip that full steering input asks for at speed in a drift,
    gripSteer: 0.12,        // and while gripping: front slip minus rear slip at the grip limit
    gripAccel: 9.6,         // m/s^2, lateral acceleration the grip steering range is sized for
    counterRange: 0.25,     // 0..1, how much of maxSteer the player gets when counter-steering by hand
    steerRate: 9,           // rad/s at the wheels
    yawDamping: 4.5,        // 1/s, resists over-rotation at large angles
    neutralAngle: 28 * DEG, // a soft spring pushes back beyond this angle with straight steering input,
    intoAngle: 46 * DEG,    // and beyond this one while steering fully into the turn
    angleSpring: 10,        // 1/s^2
    returnDamping: 3,       // 1/s, calms the last part of the swing back to grip
    angleHold: 4,           // 1/s at full throttle, how much a drift resists losing its angle
    driftCarry: 2.2,        // m/s^2, momentum kept in a drift on full throttle, scaled by the car's driftEase
    tractionControl: 0.75,  // only while driving straight
    abs: true,
    surface: 'arcade',
  },
  sim: {
    grip: 1.1,
    slideGrip: 0.84,
    slideSoftness: 3,
    counterSteer: 0.55,
    steerSlip: 0.25,
    gripSteer: 0.11,
    gripAccel: 8.8,
    counterRange: 0.8,
    steerRate: 7,
    yawDamping: 0,
    neutralAngle: 10,       // rad: never reached, and finite so that blending them stays a number
    intoAngle: 10,
    angleSpring: 0,
    returnDamping: 0,
    angleHold: 0,
    driftCarry: 0,
    tractionControl: 0,
    abs: false,
    surface: 'sim',
  },
};

/** Grip relative to dry asphalt per mode, and rolling drag as a share of the wheel load: at a crawl, and added per m/s. */
export const SURFACES = {
  asphalt: { arcade: 1, sim: 1, drag: 0.012, dragPerSpeed: 0.0006 },
  curb: { arcade: 0.95, sim: 0.95, drag: 0.02, dragPerSpeed: 0.001 },
  wet: { arcade: 0.75, sim: 0.62, drag: 0.016, dragPerSpeed: 0.0008 },
  damp: { arcade: 0.88, sim: 0.8, drag: 0.014, dragPerSpeed: 0.0007 },     // drizzle (js/world/conditions.js)
  puddle: { arcade: 0.6, sim: 0.5, drag: 0.03, dragPerSpeed: 0.002 },     // standing water in heavy rain
  gravel: { arcade: 0.55, sim: 0.55, drag: 0.1, dragPerSpeed: 0.011 },
  grass: { arcade: 0.5, sim: 0.5, drag: 0.07, dragPerSpeed: 0.008 },
};
