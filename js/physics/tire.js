// DRIFTLINE: combined-slip tire.
//
// The contact patch is a brush that is dragged along with the sliding velocity and unwinds while the
// wheel rolls. That gives static friction at a standstill (a parked car holds on a slope) and normal
// slip behaviour at speed with one formula. Longitudinal and lateral slip share one friction limit,
// so wheelspin eats side grip: that is what makes a drift steerable with the throttle.

/** Rolling distance in which the tire builds up its force. */
const RELAXATION = 0.3;
/** Grip lost per 100 % extra load. */
const LOAD_SENSITIVITY = 0.1;
/** Standstill damping, 1/s times load / g. */
const STICK_DAMPING = 14;

/** Result of the last tireForce call. */
export const tireOut = { fx: 0, fy: 0, slideSpeed: 0, excess: 0 };

/**
 * Advance the brush of one wheel and compute its ground force.
 * @param {{ux:number, uy:number}} brush wheel state: deflection forward and to the left
 * @param {number} vx ground speed of the contact along the wheel
 * @param {number} vy ground speed of the contact to the left
 * @param {number} rollSpeed wheel spin times radius
 * @param {number} load N
 * @param {number} staticLoad N, parked
 * @param {number} mu peak friction
 * @param {number} peakSlip slip (ratio or tangent of the slip angle) at the grip peak
 * @param {number} slideGrip share of grip left in a full slide
 * @param {number} slideSoftness see MODES
 * @param {number} h time step
 */
export function tireForce(brush, vx, vy, rollSpeed, load, staticLoad, mu, peakSlip, slideGrip, slideSoftness, h) {
  const sx = rollSpeed - vx, sy = -vy;
  const rolling = Math.max(Math.abs(rollSpeed), Math.abs(vx));
  const maxDeflection = RELAXATION * peakSlip;
  const unwind = 1 / (1 + h * rolling / RELAXATION);
  let ux = (brush.ux + h * sx) * unwind;
  let uy = (brush.uy + h * sy) * unwind;
  let x = Math.sqrt(ux * ux + uy * uy) / maxDeflection;
  if (x > 1) { ux /= x; uy /= x; x = 1; }
  brush.ux = ux; brush.uy = uy;

  const slideSpeed = Math.sqrt(sx * sx + sy * sy);
  const excess = Math.max(0, slideSpeed / ((rolling + 1) * peakSlip) - 1);
  const e = excess / slideSoftness;
  const tail = slideGrip + (1 - slideGrip) / (1 + e * e);

  let relLoad = load / staticLoad;
  relLoad = relLoad > 3 ? 3 : relLoad;
  const limit = mu * load * (1 - LOAD_SENSITIVITY * (relLoad - 1)) * tail;
  const k = limit * (3 - x * x) / 2 / maxDeflection;
  const c = STICK_DAMPING * load / 9.81 / (1 + rolling);
  let fx = k * ux + c * sx, fy = k * uy + c * sy;
  const f = Math.sqrt(fx * fx + fy * fy);
  if (f > limit) { fx *= limit / f; fy *= limit / f; }

  tireOut.fx = fx; tireOut.fy = fy;
  tireOut.slideSpeed = slideSpeed; tireOut.excess = excess;
  return tireOut;
}
