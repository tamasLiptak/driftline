// DRIFTLINE: turn signals and headlight flash. Pure: the own car's switches, and the blinking of any car from its lamp bits.
// Over the network only the switches travel (state { l }, js/net/protocol.js); every client blinks by itself, as real cars do.

/** Lamp bits: LEFT and RIGHT together are the hazard lights. */
export const LEFT = 1, RIGHT = 2, FLASH = 4;
export const ALL_LAMPS = LEFT | RIGHT | FLASH;

/** s of one blink (88 a minute) and the share of it that is lit. */
export const BLINK_TIME = 0.68, BLINK_LIT = 0.52;
/** s a flash lasts at least: a tap has to be seen, and has to be in at least two of the 20 states a second. */
export const FLASH_MIN = 0.2;
/**
 * The switch goes back by itself after a turn: the car has turned `angle` rad to that side in a real bend (faster than `bend` rad/s; the
 * long curves of an expressway do not count) and has then gone straight (slower than `straight`) for `rest` s.
 */
export const SELF_OFF = { angle: 0.6, bend: 0.15, straight: 0.1, rest: 0.35 };

const TAU = Math.PI * 2;

/**
 * Lamps from bits.
 * @returns {{ left: number, right: number, flash: number, tick: -1|0|1, update(bits: number, dt: number): void, reset(): void }}
 *   left, right, flash: brightness 0..1; tick: the relay closed (1) or opened (-1) in this update
 */
export function createBlinker() {
  let was = 0, phase = 0, lit = false;
  const ease = (v, to, h, up, down) => to + (v - to) * Math.exp(-h / (to > v ? up : down));
  const o = {
    left: 0, right: 0, flash: 0, tick: 0,
    update(bits, dt) {
      o.tick = 0;
      if (!(dt > 0)) return;
      const turn = bits & (LEFT | RIGHT);
      if (turn !== was) { was = turn; phase = 0; } else phase = (phase + dt / BLINK_TIME) % 1; // a new signal starts lit
      const on = turn !== 0 && phase < BLINK_LIT;
      if (on !== lit) { lit = on; o.tick = on ? 1 : -1; }
      o.left = ease(o.left, on && turn & LEFT ? 1 : 0, dt, 0.02, 0.045);
      o.right = ease(o.right, on && turn & RIGHT ? 1 : 0, dt, 0.02, 0.045);
      o.flash = ease(o.flash, bits & FLASH ? 1 : 0, dt, 0.02, 0.05);
    },
    reset() { was = 0; phase = 0; lit = false; o.left = o.right = o.flash = o.tick = 0; },
  };
  return o;
}

/** The own car: what is switched on, and its lamps. */
export function createSignals() {
  const lamps = createBlinker();
  let turn = 0, turned = 0, straight = 0, yaw = null, since = Infinity, flash = false;
  return {
    /** Brightness and relay tick, see createBlinker(). */
    lamps,
    /** What the others get. */
    get bits() { return turn | (flash ? FLASH : 0); },

    /** A key: 'left' | 'right' | 'hazard'. The same one again switches off, another one takes over. */
    press(side) {
      const next = side === 'left' ? LEFT : side === 'right' ? RIGHT : side === 'hazard' ? LEFT | RIGHT : 0;
      turn = next === turn ? 0 : next;
      turned = straight = 0;
    },

    /**
     * Once per frame while driving.
     * @param {number} heading rad, positive turns go to the left (CarState.yaw)
     * @param {boolean} held the flash is pulled
     */
    update(heading, held, dt) {
      if (!(dt > 0)) return;
      since = held && !flash ? 0 : since + dt;
      flash = !!held || since < FLASH_MIN;
      let d = yaw === null ? 0 : heading - yaw;
      d -= TAU * Math.round(d / TAU);
      yaw = heading;
      if (Math.abs(d) > 0.5) d = 0; // put somewhere else
      if (turn === LEFT || turn === RIGHT) {
        const rate = (turn === LEFT ? d : -d) / dt;
        if (Math.abs(rate) > SELF_OFF.bend) turned = Math.max(0, turned + rate * dt);
        straight = Math.abs(rate) < SELF_OFF.straight ? straight + dt : 0;
        if (turned > SELF_OFF.angle && straight > SELF_OFF.rest) turn = 0;
      }
      lamps.update(turn | (flash ? FLASH : 0), dt);
    },

    /** All off at once (restart, another car, menus). */
    reset() { turn = 0; turned = straight = 0; yaw = null; since = Infinity; flash = false; lamps.reset(); },
  };
}
