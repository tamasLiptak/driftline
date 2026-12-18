// DRIFTLINE ghost car: records the player's run 20 times a second of race time, encodes it compactly for
// localStorage and plays it back as full physics frames (js/physics/frame.js) for a second car view.
// Pure JS: no THREE, no DOM.
//
// Ghost object: { v: 1, hz, time, carId, build, splits, samples }
//   samples: Float32Array, STRIDE numbers per sample (x, y, z, qx, qy, qz, qw, steer).
//   Sample i lies at race time i / hz, except the last one, which lies at `time` (the finish).
//
// Text format (encodeGhost): one line of JSON header, '\n', then base64 of the sample stream.
//   Header: { v: 1, hz, time, carId, build, splits, n, o: [x, y, z] } with o = position of the first sample.
//   Stream, little endian, per sample: dx, dy, dz as int16 (centimetres, delta to the previous sample's
//   centimetre position), or the escape -32768 followed by x, y, z as int32 (centimetres relative to o) when a
//   delta does not fit; then qx, qy, qz, qw as int16 (x 32767) and steer as int16 (radians x 10000).
//   16 bytes per normal sample: a 180 s run is about 77 KB of text.
import { FRAME_SIZE } from '../physics/frame.js';

export const GHOST_HZ = 20;

const VERSION = 1;
const STRIDE = 8;
const TAU = Math.PI * 2;
const EPS = 1e-6;
const ESCAPE = -32768;
const Q_SCALE = 32767;
const STEER_SCALE = 10000;
/** Longest run a ghost may hold (s), so a broken header cannot make decode allocate without end. */
const MAX_TIME = 3600;
const MAX_SPLITS = 10000;
const GROUNDED_ASPHALT = 8; // frame wheel flags: surface 0 (asphalt) + 8 grounded
const GEAR = 3;
/** Suspension compression of a parked car (staticLoad / springK / travel is about 0.38..0.46 for both cars). */
const REST_COMPRESSION = 0.4;

const WHEELS = 16;          // frame.js: first wheel slot
const DISCRETE = WHEELS + 12; // frame.js: gear, then wheel flags

/** Samples a run of `time` seconds holds: one per 1/hz boundary before the finish, plus the finish. */
const countFor = (time, hz) => Math.ceil(time * hz - EPS) + 1;
const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/** Is this a well-formed ghost object? */
function validGhost(g) {
  if (g === null || typeof g !== 'object' || g.v !== VERSION) return false;
  const { hz, time, splits, samples } = g;
  if (!Number.isInteger(hz) || hz < 1 || hz > 120) return false;
  if (!finite(time) || time <= 0 || time > MAX_TIME) return false;
  if (g.carId !== null && typeof g.carId !== 'string') return false;
  if (!Array.isArray(splits) || splits.length > MAX_SPLITS) return false;
  let last = 0;
  for (const s of splits) {
    if (!finite(s) || s < last || s > time + 1e-3) return false;
    last = s;
  }
  if (!(samples instanceof Float32Array) || samples.length !== countFor(time, hz) * STRIDE) return false;
  for (let i = 0; i < samples.length; i++) if (!Number.isFinite(samples[i])) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------------------
// Recording

/**
 * Records the car pose at every 1/GHOST_HZ boundary of race time. Call `sample` every physics step with the
 * race time; a boundary that falls between two steps is interpolated between them.
 */
export function createRecorder() {
  const hz = GHOST_HZ;
  let buf = new Float32Array(STRIDE * 64 * hz); // one minute, grows by doubling
  let count = 0;     // samples stored
  let nextK = 0;     // index of the next boundary to store
  let started = false;
  let prevT = 0;
  const prev = new Float64Array(STRIDE);
  const cur = new Float64Array(STRIDE);
  let splits = [];

  function ensure(n) {
    if (n * STRIDE <= buf.length) return;
    let size = buf.length;
    while (size < n * STRIDE) size *= 2;
    const next = new Float32Array(size);
    next.set(buf.subarray(0, count * STRIDE));
    buf = next;
  }

  /** Store a + (b - a) * f, quaternion by normalized lerp on the shorter way. */
  function push(a, b, f) {
    ensure(count + 1);
    const o = count * STRIDE;
    for (let i = 0; i < 3; i++) buf[o + i] = a[i] + (b[i] - a[i]) * f;
    const sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
    let l = 0;
    for (let i = 3; i < 7; i++) { const q = a[i] + (b[i] * sign - a[i]) * f; buf[o + i] = q; l += q * q; }
    l = Math.sqrt(l) || 1;
    for (let i = 3; i < 7; i++) buf[o + i] /= l;
    buf[o + 7] = a[7] + (b[7] - a[7]) * f;
    count++;
  }

  /** Read the car into `cur`. False if its pose is broken (then the last good one is kept). */
  function read(car) {
    const { pos: p, quat: q } = car;
    cur[0] = p.x; cur[1] = p.y; cur[2] = p.z;
    cur[3] = q.x; cur[4] = q.y; cur[5] = q.z; cur[6] = q.w;
    cur[7] = finite(car.steerAngle) ? car.steerAngle : 0;
    for (let i = 0; i < 7; i++) if (!Number.isFinite(cur[i])) return false;
    return true;
  }

  return {
    /** Forget everything, for a new run. */
    reset() {
      count = 0; nextK = 0; started = false; prevT = 0; splits = [];
    },

    /** Called every physics step with the race time. */
    sample(car, t) {
      if (!finite(t)) return;
      if (!read(car)) {
        if (!started) return;
        cur.set(prev); // hold the last good pose
      }
      if (!started) {
        started = true;
        // The run starts at race time 0: boundaries up to now get the first pose.
        const last = Math.max(0, Math.floor(t * hz + EPS));
        for (let k = 0; k <= last; k++) push(cur, cur, 0);
        nextK = last + 1;
        prev.set(cur); prevT = t;
        return;
      }
      if (t < prevT) return; // time went back without reset(): ignore
      while (nextK / hz <= t + EPS) {
        const span = t - prevT;
        let f = span > 0 ? (nextK / hz - prevT) / span : 1;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        push(prev, cur, f);
        nextK++;
      }
      prev.set(cur); prevT = t;
    },

    /** Record the race time of a checkpoint, lap or finish event. */
    event(t) {
      if (finite(t)) splits.push(t);
    },

    /**
     * End the run: one last sample at `totalTime` (the latest pose). Null when nothing was recorded or the
     * time is not a finite positive number within an hour.
     * @returns {{ v: 1, hz: number, time: number, carId: string|null, build: any, splits: number[], samples: Float32Array } | null}
     */
    finish(totalTime, meta = {}) {
      if (!started || !finite(totalTime) || totalTime <= 0 || totalTime > MAX_TIME) return null;
      const n = countFor(totalTime, hz);
      if (count > n - 1) count = n - 1;            // samples past the finish are dropped
      while (count < n - 1) push(prev, prev, 0);   // a gap before the finish holds the last pose
      push(prev, prev, 0);                         // the finish itself
      const samples = buf.slice(0, n * STRIDE);
      // Back to the boundary state, so finish() may be called again.
      count = n - 1;
      return {
        v: VERSION, hz, time: totalTime,
        carId: meta?.carId == null ? null : String(meta.carId),
        build: meta?.build ?? null,
        splits: splits.filter((s) => s <= totalTime + 1e-3).sort((a, b) => a - b),
        samples,
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Encoding

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text) {
  const s = atob(text);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

const clamp16 = (x) => (x > 32767 ? 32767 : x < -32767 ? -32767 : x);

/** Ghost to text for localStorage. Null for a broken ghost or positions beyond the int32 range. */
export function encodeGhost(ghost) {
  try {
    if (!validGhost(ghost)) return null;
    const { samples: s } = ghost;
    const n = s.length / STRIDE;
    const ox = s[0], oy = s[1], oz = s[2];
    const view = new DataView(new ArrayBuffer(n * 22)); // worst case: every sample escaped
    let at = 0, px = 0, py = 0, pz = 0;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const x = Math.round((s[o] - ox) * 100), y = Math.round((s[o + 1] - oy) * 100), z = Math.round((s[o + 2] - oz) * 100);
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 0x7fffffff) return null;
      const dx = x - px, dy = y - py, dz = z - pz;
      if (Math.abs(dx) <= 32767 && Math.abs(dy) <= 32767 && Math.abs(dz) <= 32767) {
        view.setInt16(at, dx, true); view.setInt16(at + 2, dy, true); view.setInt16(at + 4, dz, true);
        at += 6;
      } else {
        view.setInt16(at, ESCAPE, true);
        view.setInt32(at + 2, x, true); view.setInt32(at + 6, y, true); view.setInt32(at + 10, z, true);
        at += 14;
      }
      px = x; py = y; pz = z;
      for (let k = 3; k < 7; k++) { view.setInt16(at, clamp16(Math.round(s[o + k] * Q_SCALE)), true); at += 2; }
      view.setInt16(at, clamp16(Math.round(s[o + 7] * STEER_SCALE)), true); at += 2;
    }
    const header = {
      v: VERSION, hz: ghost.hz, time: ghost.time, carId: ghost.carId, build: ghost.build ?? null,
      splits: ghost.splits, n, o: [ox, oy, oz],
    };
    return `${JSON.stringify(header)}\n${toBase64(new Uint8Array(view.buffer, 0, at))}`;
  } catch {
    return null;
  }
}

/** Text from encodeGhost back to a ghost. Null for anything broken; never throws. */
export function decodeGhost(text) {
  try {
    if (typeof text !== 'string') return null;
    const cut = text.indexOf('\n');
    if (cut < 0) return null;
    const h = JSON.parse(text.slice(0, cut));
    if (h === null || typeof h !== 'object' || Array.isArray(h) || h.v !== VERSION) return null;
    const { hz, time, n, o } = h;
    if (!Number.isInteger(hz) || hz < 1 || hz > 120 || !finite(time) || time <= 0 || time > MAX_TIME) return null;
    if (n !== countFor(time, hz)) return null;
    if (!Array.isArray(o) || o.length !== 3 || !o.every(finite)) return null;
    const build = h.build === undefined ? null : h.build;
    if (build !== null && typeof build !== 'object') return null;
    const bytes = fromBase64(text.slice(cut + 1));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const samples = new Float32Array(n * STRIDE);
    let at = 0, x = 0, y = 0, z = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STRIDE;
      const dx = view.getInt16(at, true);
      if (dx === ESCAPE) {
        x = view.getInt32(at + 2, true); y = view.getInt32(at + 6, true); z = view.getInt32(at + 10, true);
        at += 14;
      } else {
        x += dx; y += view.getInt16(at + 2, true); z += view.getInt16(at + 4, true);
        at += 6;
      }
      samples[s] = o[0] + x / 100; samples[s + 1] = o[1] + y / 100; samples[s + 2] = o[2] + z / 100;
      let l = 0;
      for (let k = 3; k < 7; k++) { const q = view.getInt16(at, true) / Q_SCALE; samples[s + k] = q; l += q * q; at += 2; }
      if (l < 0.25) return null; // not a rotation
      l = Math.sqrt(l);
      for (let k = 3; k < 7; k++) samples[s + k] /= l;
      samples[s + 7] = view.getInt16(at, true) / STEER_SCALE; at += 2;
    }
    if (at !== bytes.length) return null;
    const ghost = {
      v: VERSION, hz, time, carId: h.carId === undefined ? null : h.carId, build,
      splits: Array.isArray(h.splits) ? h.splits.slice() : null, samples,
    };
    return validGhost(ghost) ? ghost : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Playback

/**
 * Plays a ghost by race time as full physics frames for applyFrame on a dummy car.
 * @param {object} ghost from createRecorder().finish or decodeGhost
 * @param {{ wheelRadius: number, compression?: number|number[] }} opts compression: per wheel or one value,
 *   suspension compression 0..1 the wheels are drawn at (default 0.4, about a parked car)
 */
export function createGhostPlayer(ghost, { wheelRadius, compression = REST_COMPRESSION } = {}) {
  const { hz, time, samples: s } = ghost;
  const n = s.length / STRIDE;
  const r = finite(wheelRadius) && wheelRadius > 0 ? wheelRadius : 0.3;
  const comp = [0, 1, 2, 3].map((i) => {
    const c = Array.isArray(compression) ? compression[i] : compression;
    return finite(c) ? Math.min(1, Math.max(0, c)) : REST_COMPRESSION;
  });
  // Distance driven up to each sample, for the wheel spin.
  const dist = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const a = (i - 1) * STRIDE, b = i * STRIDE;
    dist[i] = dist[i - 1] + Math.hypot(s[b] - s[a], s[b + 1] - s[a + 1], s[b + 2] - s[a + 2]);
  }
  const timeOf = (i) => (i >= n - 1 ? time : i / hz);
  const vel = [0, 0, 0];
  /** Velocity at sample i by central difference (one-sided at the ends), into vel scaled by w, added. */
  function addVel(i, w) {
    const a = i > 0 ? i - 1 : i, b = i < n - 1 ? i + 1 : i;
    const dt = timeOf(b) - timeOf(a);
    if (!(dt > 0)) return;
    const pa = a * STRIDE, pb = b * STRIDE;
    for (let k = 0; k < 3; k++) vel[k] += (s[pb + k] - s[pa + k]) / dt * w;
  }

  return {
    time,
    splits: ghost.splits,
    carId: ghost.carId,
    build: ghost.build,

    /** Frame at race time t (clamped to 0..time). No allocation when `out` is passed. */
    frame(t, out = new Array(FRAME_SIZE)) {
      t = finite(t) ? (t < 0 ? 0 : t > time ? time : t) : 0;
      let i = Math.floor(t * hz);
      if (i > n - 2) i = n - 2;
      if (i < 0) i = 0;
      const j = n > 1 ? i + 1 : 0;
      const t0 = timeOf(i), t1 = timeOf(j);
      let f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const a = i * STRIDE, b = j * STRIDE;
      for (let k = 0; k < 3; k++) out[k] = s[a + k] + (s[b + k] - s[a + k]) * f;
      const sign = s[a + 3] * s[b + 3] + s[a + 4] * s[b + 4] + s[a + 5] * s[b + 5] + s[a + 6] * s[b + 6] < 0 ? -1 : 1;
      let l = 0;
      for (let k = 3; k < 7; k++) { const q = s[a + k] + (s[b + k] * sign - s[a + k]) * f; out[k] = q; l += q * q; }
      l = Math.sqrt(l) || 1;
      for (let k = 3; k < 7; k++) out[k] /= l;
      vel[0] = vel[1] = vel[2] = 0;
      if (t > 0 && t < time && n > 1) { addVel(i, 1 - f); addVel(j, f); }
      out[7] = vel[0]; out[8] = vel[1]; out[9] = vel[2];
      out[10] = s[a + 7] + (s[b + 7] - s[a + 7]) * f;
      out[11] = 0; out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 0;
      const spin = wrap((dist[i] + (dist[j] - dist[i]) * f) / r);
      for (let w = 0; w < 4; w++) {
        out[WHEELS + w * 3] = comp[w];
        out[WHEELS + w * 3 + 1] = spin;
        out[WHEELS + w * 3 + 2] = 0;
        out[DISCRETE + 1 + w] = GROUNDED_ASPHALT;
      }
      out[DISCRETE] = GEAR;
      return out;
    },
  };
}
