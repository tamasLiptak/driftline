// Tandem bonus of the online drift session: drifting close behind another car that is drifting itself, both
// driving forward along the track. Pure JS: no three.js, no DOM, no allocation per step (a partner's state is
// allocated once, when its id is first seen).
// Spec: docs/superpowers/specs/2026-12-18-online-rooms-design.md, sections "Scoring" and "Client".
//
// Anti-farming: as in js/game/zones.js only fresh forward ground counts. Each car keeps the furthest track
// distance it has reached (unwrapped, so laps go on); a step pays only while the own car covers new ground at
// TANDEM_MIN_SPEED or more, and the partner did the same over its last sample window. Donuts (circling over the
// same ground), reversing and a parked partner pay nothing.

/** Share of the own drift points gained in a step that the tandem adds on top (at the closest distance). */
export const TANDEM_SHARE = 0.5;
/** Along-track gap to the car ahead, m: closer is side by side, not a tandem; farther is no tandem. */
export const TANDEM_MIN_GAP = 2;
export const TANDEM_MAX_GAP = 10;
/** Largest lateral offset between the two cars, m (difference of their track laterals). */
export const TANDEM_LATERAL = 4;
/** Bonus scale at TANDEM_MAX_GAP; 1 at TANDEM_MIN_GAP, linear between. */
export const TANDEM_FAR_SCALE = 0.3;
/** Least forward speed along the track over fresh ground, m/s, for both cars. */
export const TANDEM_MIN_SPEED = 5;
/** Window over which a partner's along-track speed is measured, s (its positions change once per frame). */
export const TANDEM_SAMPLE = 0.1;
/** A jump along the track larger than this in one step (m) is a respawn: the fresh-ground record starts over. */
export const TANDEM_TELEPORT = 25;

/** Bonus scale for an along-track gap (m): 1 at TANDEM_MIN_GAP, TANDEM_FAR_SCALE at TANDEM_MAX_GAP, 0 outside. */
export function tandemScale(gap) {
  if (!(gap >= TANDEM_MIN_GAP && gap <= TANDEM_MAX_GAP)) return 0;
  const t = (gap - TANDEM_MIN_GAP) / (TANDEM_MAX_GAP - TANDEM_MIN_GAP);
  return 1 + (TANDEM_FAR_SCALE - 1) * t;
}

/**
 * @param {object} track contract Track (closed, length, project(x, z, hint, out))
 */
export function createTandem(track) {
  const closed = track.closed !== false, L = track.length;
  const self = { dist: 0, lateral: 0, index: 0, offRoad: false };
  const other = { dist: 0, lateral: 0, index: 0, offRoad: false };
  let prevScore = 0;
  let time = 0;           // s, sum of dt
  let gen = 0;            // update counter: partners not seen in the current update are dropped
  // Own car: last track distance (null = unknown), unwrapped distance and the furthest reached.
  let selfPrev = null, selfRel = 0, selfFar = 0;
  /** id → { dist, lateral, rel, far, acc, t, speed, gen }: one per remote car, allocated on first sight. */
  const states = new Map();
  const sweep = (s, id) => { if (s.gen !== gen) states.delete(id); };

  /** An along-track difference d, m, wrapped into (-L/2, L/2] on a circuit. */
  const ROUTE = 100000; // js/track/routes.js: cars on two roads are not beside each other
  const wrapped = (d) => {
    if (Math.abs(d) > ROUTE / 2) return Infinity;
    if (closed) {
      if (d > L / 2) d -= L;
      else if (d < -L / 2) d += L;
    }
    return d;
  };

  /** Track a remote car's fresh forward ground and its along-track speed; returns its state. */
  function observe(o) {
    track.project(o.pos.x, o.pos.z, undefined, other);
    let s = states.get(o.id);
    if (!s) {
      s = { dist: other.dist, lateral: other.lateral, rel: 0, far: 0, acc: 0, t: time, speed: 0, gen };
      states.set(o.id, s);
      return s;
    }
    s.gen = gen;
    const moved = wrapped(other.dist - s.dist);
    s.dist = other.dist;
    s.lateral = other.lateral;
    if (Math.abs(moved) > TANDEM_TELEPORT) {
      s.rel = s.far = s.acc = s.speed = 0;
      s.t = time;
      return s;
    }
    s.rel += moved;
    if (s.rel > s.far) { s.acc += s.rel - s.far; s.far = s.rel; }
    const span = time - s.t;
    if (span >= TANDEM_SAMPLE) { s.speed = s.acc / span; s.acc = 0; s.t = time; }
    return s;
  }

  const tandem = {
    /** True in the last step when a tandem partner counted (own drift active and a drifting car close ahead). */
    active: false,
    /** Id of that partner, or null. */
    partner: null,
    /** Along-track gap to the partner in the last step, m (0 without one). */
    gap: 0,

    /** Forget the drift score, the forward-progress records and the partner (new session, respawn). */
    reset() {
      prevScore = 0;
      selfPrev = null;
      selfRel = selfFar = 0;
      states.clear();
      tandem.active = false;
      tandem.partner = null;
      tandem.gap = 0;
    },

    /**
     * Once per fixed step, after drift.update.
     * @param {object} car own CarState (pos)
     * @param {object} drift own Drift (active, score)
     * @param {Array<{ id: any, pos: {x:number,y:number,z:number}, drifting: boolean }>} others the remote cars now
     *   (the caller may reuse the array and its objects; it may refresh them less often than once per step)
     * @param {number} dt fixed step, s
     * @returns {number} bonus points earned in this step
     */
    update(car, drift, others, dt) {
      const score = drift.score;
      // drift.score falls to 0 when a drift ends; as in js/game/zones.js.
      const gained = score >= prevScore ? score - prevScore : score;
      prevScore = score;
      tandem.active = false;
      tandem.partner = null;
      tandem.gap = 0;
      const step = dt > 0 ? dt : 0;
      time += step;
      gen++;

      // Own fresh forward ground in this step (tracked always, so it is warm when a drift starts).
      track.project(car.pos.x, car.pos.z, undefined, self);
      let fresh = 0;
      if (selfPrev !== null) {
        const moved = wrapped(self.dist - selfPrev);
        if (Math.abs(moved) > TANDEM_TELEPORT) { selfRel = selfFar = 0; }
        else {
          selfRel += moved;
          if (selfRel > selfFar) { fresh = selfRel - selfFar; selfFar = selfRel; }
        }
      }
      selfPrev = self.dist;

      // Partners: tracked always (warm speed estimates), entries of cars no longer present dropped.
      let best = Infinity, partner = null;
      const n = others ? others.length : 0;
      const forward = step > 0 && fresh / step >= TANDEM_MIN_SPEED;
      for (let i = 0; i < n; i++) {
        const o = others[i];
        if (!o || !o.pos) continue;
        const s = observe(o);
        if (!drift.active || !forward || !o.drifting || s.speed < TANDEM_MIN_SPEED) continue;
        const gap = wrapped(s.dist - self.dist);
        if (gap < TANDEM_MIN_GAP || gap > TANDEM_MAX_GAP) continue;
        if (Math.abs(s.lateral - self.lateral) > TANDEM_LATERAL) continue;
        if (gap < best) { best = gap; partner = o.id; }
      }
      if (states.size > 0) states.forEach(sweep);
      if (partner === null) return 0;
      tandem.active = true;
      tandem.partner = partner;
      tandem.gap = best;
      return gained > 0 ? TANDEM_SHARE * gained * tandemScale(best) : 0;
    },
  };
  return tandem;
}
