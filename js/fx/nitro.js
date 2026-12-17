// DRIFTLINE: nitro envelope and moments. One rule for the screen distortion and the nitro sounds.
// Ignition kicks the distortion to full and settles at a sustain level; feathering the throttle (nitro off for
// less than REIGNITE_GAP) resumes quietly without a new kick. Running dry while the key is held is 'empty'.

export const KICK_RISE = 0.08;    // s to full kick
export const KICK_FALL = 0.35;    // s from full kick down to the sustain level
export const SUSTAIN = 0.35;      // distortion while nitro burns
export const RELEASE = 0.25;      // s to fade out after the burn
export const REIGNITE_GAP = 0.6;  // s nitro must be off before the full ignition plays again

const RESUME_MAX = 0.4;           // a resumed burn never goes above this

/**
 * @returns {{ update(firing: boolean, held: boolean, bar: number, dt: number):
 *   { amount: number, moment: null | 'start' | 'resume' | 'end' | 'empty' }, reset(): void }}
 */
export function createNitro() {
  const out = { amount: 0, moment: null };
  let on = false, offTime = Infinity, kick = 0, phase = 'idle'; // phase: idle | rise | fall | hold | release

  return {
    update(firing, held, bar, dt) {
      out.moment = null;
      const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.25) : 0;
      firing = !!firing;
      if (firing && !on) {
        if (offTime >= REIGNITE_GAP) { out.moment = 'start'; phase = 'rise'; }
        else { out.moment = 'resume'; phase = 'hold'; }
      } else if (!firing && on) {
        out.moment = held && !(bar > 0) ? 'empty' : 'end';
        phase = 'release';
      }
      on = firing;
      offTime = on ? 0 : offTime + h;

      if (phase === 'rise') {
        kick = Math.min(1, kick + h / KICK_RISE);
        if (kick >= 1) phase = 'fall';
      } else if (phase === 'fall') {
        kick = Math.max(SUSTAIN, kick - h * (1 - SUSTAIN) / KICK_FALL);
        if (kick <= SUSTAIN) phase = 'hold';
      } else if (phase === 'hold') {
        // Resumed burns ease in toward the sustain level and never kick.
        kick += (SUSTAIN - kick) * Math.min(1, h / 0.12);
        kick = Math.min(kick, RESUME_MAX);
      } else if (phase === 'release') {
        kick = Math.max(0, kick - h / RELEASE);
        if (kick <= 0) phase = 'idle';
      }
      out.amount = kick > 1 ? 1 : kick > 0 ? kick : 0;
      return out;
    },

    reset() {
      on = false; offTime = Infinity; kick = 0; phase = 'idle';
      out.amount = 0; out.moment = null;
    },
  };
}
