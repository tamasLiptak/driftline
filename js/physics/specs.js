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

/** All cars, by id. */
export const CAR_SPECS = {
  kaido86: defineCar({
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
  }),
  brawlerV8: defineCar({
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
  }),
};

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
  gravel: { arcade: 0.55, sim: 0.55, drag: 0.1, dragPerSpeed: 0.011 },
  grass: { arcade: 0.5, sim: 0.5, drag: 0.07, dragPerSpeed: 0.008 },
};
