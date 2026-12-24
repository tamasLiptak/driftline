// What a run does to a car's looks: brake heat, rubber dust, soil and water film, every value 0..1. Pure numbers, no three.js.
// It reads a CarState or a car filled by applyFrame (another player's), and never writes to it. The views turn the numbers into
// glow (js/car/wheels.js setGlow, setDirt) and dirt on the paint (js/car/carPaint.js setDirt).

const HEAT = 0.006;                // front disc per metre under full braking: one stop from 150 km/h gives a dull red
const REAR = 0.35 / 0.65;          // the rear brakes do about a third of the work
const HANDBRAKE = 0.45;            // of the front heat, on the rear discs only
const COOL = 0.026, COOL_AIR = 0.0038;  // 1/s standing, and more per m/s of air
const COOL_WATER = 0.9;            // a soaked disc cools this much faster
const DUST = 1 / 52, SOIL = 1 / 7; // 1/s at a full slide, at full speed off the road
const OVER = 1.15;                 // dirt aims past 1, so it gets there instead of creeping up to it
const WASH = 1 / 75;               // 1/s in the heaviest rain
const SOAK = 1 / 3, DRY = 0.012, DRY_AIR = 0.0014;

/** Rubber dust a slide leaves, soil and water a wheel throws up, by surface of track.surfaceAt. */
const GROUND = Object.freeze({
  asphalt: [1, 0, 0], curb: [1, 0, 0], damp: [0.4, 0, 0.45], wet: [0, 0, 0.95], puddle: [0, 0, 1], grass: [0, 0.75, 0], gravel: [0, 1, 0],
});
const NOTHING = Object.freeze([0, 0, 0]), NO_WHEELS = Object.freeze([]);

const unit = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);                      // NaN, null and undefined: 0
const smooth = (a, b, v) => { const t = unit((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** x after dt s of filling with `gain` and losing the share `loss` per second. Exact, so the frame rate does not matter. */
const settle = (x, gain, loss, dt) => { const k = Math.exp(-loss * dt); return unit(x * k + gain * (loss > 0 ? (1 - k) / loss : dt)); };

/**
 * @returns {{ update(car: object, dt: number, road?: { wet?: number, rain?: number }): void, reset(): void,
 *   brakes: Float32Array, dust: number, soil: number, wet: number }}
 *   brakes: heat of the four discs, front left and right first. road: wet and rain of the world's look; without it the
 *   surfaces under the wheels decide.
 */
export function createWear() {
  const wear = {
    brakes: new Float32Array(4), dust: 0, soil: 0, wet: 0,

    update(car, dt, road) {
      if (!car || !(dt > 0)) return;
      const speed = Number.isFinite(car.speed) ? Math.min(120, Math.max(0, car.speed)) : 0;
      const rain = unit(road?.rain);
      let slide = 0, rubber = 0, soil = 0, water = 0;
      const wheels = Array.isArray(car.wheels) ? car.wheels : NO_WHEELS;
      for (let i = 0; i < 4; i++) {
        const w = wheels[i], g = (w && w.grounded !== false && GROUND[w.surface]) || NOTHING, slip = unit(w?.slip);
        if (g[0] * slip > rubber) rubber = g[0] * slip; // one spinning wheel is enough for a cloud
        slide += slip / 4; soil += g[1] / 4; water += g[2] / 4;
      }
      water = Math.max(water, unit(road?.wet)) * smooth(1, 10, speed);

      // The brake key doubles as reverse: backwards it is the throttle.
      const pedal = car.gear < 0 && !(car.forwardSpeed > 0.3) ? 0 : unit(car.brake), work = HEAT * speed;
      const cool = (COOL + COOL_AIR * speed) * (1 + COOL_WATER * Math.max(rain, water));
      const front = work * pedal, rear = Math.max(front * REAR, work * HANDBRAKE * unit(car.handbrake));
      for (let i = 0; i < 4; i++) wear.brakes[i] = settle(wear.brakes[i], i < 2 ? front : rear, cool, dt);

      const wash = WASH * rain * rain, dusty = DUST * rubber * smooth(2, 12, speed), soily = SOIL * soil * smooth(1, 9, speed) * (0.6 + 0.4 * slide);
      wear.dust = settle(wear.dust, OVER * dusty, dusty + wash, dt);
      wear.soil = settle(wear.soil, OVER * soily, soily + wash, dt);
      // Spray from the road and rain from above soak the body; without either the air dries it.
      const soaked = Math.max(water, rain > 0 ? 0.35 + 0.65 * rain : 0), rate = soaked > wear.wet ? SOAK : DRY + DRY_AIR * speed;
      wear.wet = settle(wear.wet, soaked * rate, rate, dt);
    },

    /** Cold and clean: a new run, a respawn, another car. */
    reset() { wear.brakes.fill(0); wear.dust = wear.soil = wear.wet = 0; },
  };
  return wear;
}
