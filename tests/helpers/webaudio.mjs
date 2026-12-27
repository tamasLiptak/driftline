// Minimal Web Audio renderer for offline tests in Node (which has no OfflineAudioContext). Test tool only.
// It covers what js/audio/* uses: Gain, BiquadFilter, WaveShaper, AudioBufferSource, Oscillator, Convolver,
// DynamicsCompressor, ConstantSource, AudioParam automation (set, linear and exponential ramps, setTarget,
// value curves, cancel) with audio-rate modulation, and decodeAudioData for 16-bit PCM wav.
// Simplifications: everything is mono (a stereo buffer plays as the mean of its channels), filter
// coefficients follow their parameters once per 128-frame block, oscillators are not band-limited.
//
// Use: const ac = new TestAudioContext({ sampleRate: 44100 }); ...build a graph...; ac.advance(seconds);
// ac.output is everything that reached ac.destination so far. ac.currentTime moves in 128-frame steps.

const Q = 128;

export class AudioBuffer {
  constructor({ numberOfChannels = 1, length, sampleRate }) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this._ch = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(c) { return this._ch[c]; }
  copyToChannel(src, c, start = 0) { this._ch[c].set(src.subarray ? src.subarray(0, this.length - start) : src, start); }
  copyFromChannel(dst, c, start = 0) { dst.set(this._ch[c].subarray(start, start + dst.length)); }
  /** Mean of all channels (cached). */
  _mono() {
    if (!this._m || this._mLen !== this.length) {
      if (this.numberOfChannels === 1) this._m = this._ch[0];
      else {
        this._m = new Float32Array(this.length);
        for (const ch of this._ch) for (let i = 0; i < this.length; i++) this._m[i] += ch[i] / this.numberOfChannels;
      }
      this._mLen = this.length;
    }
    return this._m;
  }
}

export class AudioParam {
  constructor(ctx, value, min = -3.4028235e38, max = 3.4028235e38) {
    this.ctx = ctx;
    this.defaultValue = value;
    this.minValue = min;
    this.maxValue = max;
    this._v = value;      // intrinsic value before any event, then the last computed one
    this._cur = null;     // active automation event { e, start, v0 }
    this._events = [];    // pending events, sorted by time
    this._inputs = [];    // nodes connected to this param
    this._buf = new Float32Array(Q);
    this._block = -1;
  }
  get value() { return this._v; }
  set value(v) {
    if (!this._cur && !this._events.length) this._v = v;
    else this.setValueAtTime(v, this.ctx.currentTime);
  }
  _insert(e) {
    e.inserted = this.ctx.currentTime;
    let i = this._events.length;
    while (i > 0 && this._events[i - 1].time > e.time) i--;
    this._events.splice(i, 0, e);
    return this;
  }
  setValueAtTime(value, time) { return this._insert({ type: 'set', value, time }); }
  linearRampToValueAtTime(value, time) { return this._insert({ type: 'linear', value, time }); }
  exponentialRampToValueAtTime(value, time) { return this._insert({ type: 'exp', value, time }); }
  setTargetAtTime(value, time, tau) { return this._insert({ type: 'target', value, time, tau }); }
  setValueCurveAtTime(curve, time, duration) {
    return this._insert({ type: 'curve', curve: Float32Array.from(curve), time, dur: duration, value: curve[curve.length - 1] });
  }
  cancelScheduledValues(time) {
    this._events = this._events.filter((e) => e.time < time);
    if (this._cur && this._cur.e.time >= time && this._cur.e.type !== 'set') this._hold();
    return this;
  }
  cancelAndHoldAtTime(time) {
    this._events = this._events.filter((e) => e.time < time);
    this._hold();
    return this;
  }
  _hold() { this._cur = { e: { type: 'set', value: this._v, time: this.ctx.currentTime }, start: this.ctx.currentTime, v0: this._v }; }

  /** End time of the active event, where a following ramp starts. */
  _endOf(c) { return c.e.type === 'curve' ? c.e.time + c.e.dur : c.e.time; }
  _startOf(e) {
    if (e.type !== 'linear' && e.type !== 'exp') return e.time;
    return Math.max(this._cur ? this._endOf(this._cur) : e.inserted, e.inserted);
  }
  _at(t) {
    const c = this._cur;
    if (!c) return this._v;
    const e = c.e;
    switch (e.type) {
      case 'set': return e.value;
      case 'linear': return t >= e.time || e.time <= c.start ? e.value : c.v0 + (e.value - c.v0) * (t - c.start) / (e.time - c.start);
      case 'exp':
        if (t >= e.time || e.time <= c.start) return e.value;
        if (c.v0 * e.value <= 0) return c.v0;
        return c.v0 * Math.pow(e.value / c.v0, (t - c.start) / (e.time - c.start));
      case 'target': return e.tau > 0 ? e.value + (c.v0 - e.value) * Math.exp(-(t - c.start) / e.tau) : e.value;
      case 'curve': {
        if (t >= e.time + e.dur) return e.value;
        const n = e.curve.length, p = Math.max(0, (t - e.time) / e.dur * (n - 1)), k = Math.min(n - 2, Math.floor(p));
        return n < 2 ? e.curve[0] : e.curve[k] + (e.curve[k + 1] - e.curve[k]) * (p - k);
      }
    }
    return this._v;
  }
  _step(t) {
    while (this._events.length) {
      const e = this._events[0], start = this._startOf(e);
      if (t < start) break;
      const v0 = this._at(start);
      this._cur = { e, start, v0 };
      this._events.shift();
    }
    return this._at(t);
  }
  /** Values for one block (intrinsic plus connected inputs), clamped to the nominal range. */
  _compute(b) {
    if (this._block === b) return this._buf;
    this._block = b;
    const buf = this._buf, sr = this.ctx.sampleRate, f0 = b * Q;
    const still = !this._events.length && (!this._cur || this._cur.e.type === 'set'
      || ((this._cur.e.type === 'linear' || this._cur.e.type === 'exp') && f0 / sr >= this._cur.e.time));
    if (still) buf.fill(this._step(f0 / sr));
    else for (let i = 0; i < Q; i++) buf[i] = this._step((f0 + i) / sr);
    this._v = buf[Q - 1];
    for (const n of this._inputs) {
      const x = n._pull(b);
      for (let i = 0; i < Q; i++) buf[i] += x[i];
    }
    for (let i = 0; i < Q; i++) {
      const v = buf[i];
      buf[i] = v < this.minValue ? this.minValue : v > this.maxValue ? this.maxValue : v;
    }
    return buf;
  }
}

class AudioNode {
  constructor(ctx) {
    this.context = ctx;
    this._inputs = [];
    this._outs = new Set();
    this._out = new Float32Array(Q);
    this._in = new Float32Array(Q);
    this._block = -1;
    this.channelCount = 2;
  }
  connect(dest) {
    dest._inputs.push(this);
    this._outs.add(dest);
    return dest instanceof AudioParam ? undefined : dest;
  }
  disconnect(dest) {
    const list = dest ? [dest] : [...this._outs];
    for (const d of list) {
      d._inputs = d._inputs.filter((n) => n !== this);
      this._outs.delete(d);
    }
  }
  _pull(b) {
    if (this._block !== b) { this._block = b; this._process(b); }
    return this._out;
  }
  _sumInputs(b) {
    const x = this._in;
    x.fill(0);
    for (const n of this._inputs) {
      const y = n._pull(b);
      for (let i = 0; i < Q; i++) x[i] += y[i];
    }
    return x;
  }
  _process(b) { this._out.set(this._sumInputs(b)); }
}

class GainNode extends AudioNode {
  constructor(ctx) { super(ctx); this.gain = new AudioParam(ctx, 1); }
  _process(b) {
    const x = this._sumInputs(b), g = this.gain._compute(b), o = this._out;
    for (let i = 0; i < Q; i++) o[i] = x[i] * g[i];
  }
}

class BiquadFilterNode extends AudioNode {
  constructor(ctx) {
    super(ctx);
    this.type = 'lowpass';
    const ny = ctx.sampleRate / 2;
    this.frequency = new AudioParam(ctx, 350, 0, ny);
    this.Q = new AudioParam(ctx, 1);
    this.gain = new AudioParam(ctx, 0);
    this.detune = new AudioParam(ctx, 0);
    this._s = [0, 0, 0, 0]; // x1 x2 y1 y2
  }
  _coef(f, q, g) {
    const sr = this.context.sampleRate;
    const f0 = Math.min(Math.max(f, 1), sr / 2 * 0.9999);
    const w0 = 2 * Math.PI * f0 / sr, cos = Math.cos(w0), sin = Math.sin(w0);
    const A = Math.pow(10, g / 40);
    const aQ = sin / (2 * Math.max(q, 1e-4));
    const aQdB = sin / (2 * Math.pow(10, q / 20));
    const aS = sin / 2 * Math.SQRT2;
    let b0, b1, b2, a0, a1, a2;
    switch (this.type) {
      case 'highpass': b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + aQdB; a1 = -2 * cos; a2 = 1 - aQdB; break;
      case 'bandpass': b0 = aQ; b1 = 0; b2 = -aQ; a0 = 1 + aQ; a1 = -2 * cos; a2 = 1 - aQ; break;
      case 'notch': b0 = 1; b1 = -2 * cos; b2 = 1; a0 = 1 + aQ; a1 = -2 * cos; a2 = 1 - aQ; break;
      case 'allpass': b0 = 1 - aQ; b1 = -2 * cos; b2 = 1 + aQ; a0 = 1 + aQ; a1 = -2 * cos; a2 = 1 - aQ; break;
      case 'peaking': b0 = 1 + aQ * A; b1 = -2 * cos; b2 = 1 - aQ * A; a0 = 1 + aQ / A; a1 = -2 * cos; a2 = 1 - aQ / A; break;
      case 'lowshelf': {
        const r = 2 * aS * Math.sqrt(A);
        b0 = A * ((A + 1) - (A - 1) * cos + r); b1 = 2 * A * ((A - 1) - (A + 1) * cos); b2 = A * ((A + 1) - (A - 1) * cos - r);
        a0 = (A + 1) + (A - 1) * cos + r; a1 = -2 * ((A - 1) + (A + 1) * cos); a2 = (A + 1) + (A - 1) * cos - r; break;
      }
      case 'highshelf': {
        const r = 2 * aS * Math.sqrt(A);
        b0 = A * ((A + 1) + (A - 1) * cos + r); b1 = -2 * A * ((A - 1) + (A + 1) * cos); b2 = A * ((A + 1) + (A - 1) * cos - r);
        a0 = (A + 1) - (A - 1) * cos + r; a1 = 2 * ((A - 1) - (A + 1) * cos); a2 = (A + 1) - (A - 1) * cos - r; break;
      }
      default: b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; a0 = 1 + aQdB; a1 = -2 * cos; a2 = 1 - aQdB; // lowpass
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  getFrequencyResponse(freqs, mag, phase) {
    const [b0, b1, b2, a1, a2] = this._coef(this.frequency.value * 2 ** (this.detune.value / 1200), this.Q.value, this.gain.value);
    for (let k = 0; k < freqs.length; k++) {
      const w = 2 * Math.PI * freqs[k] / this.context.sampleRate;
      const re = (c0, c1, c2) => c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w);
      const im = (c1, c2) => -(c1 * Math.sin(w) + c2 * Math.sin(2 * w));
      const nr = re(b0, b1, b2), ni = im(b1, b2), dr = re(1, a1, a2), di = im(a1, a2);
      mag[k] = Math.hypot(nr, ni) / Math.hypot(dr, di);
      if (phase) phase[k] = Math.atan2(ni, nr) - Math.atan2(di, dr);
    }
  }
  _process(b) {
    const x = this._sumInputs(b);
    const f = this.frequency._compute(b)[0] * 2 ** (this.detune._compute(b)[0] / 1200);
    const [b0, b1, b2, a1, a2] = this._coef(f, this.Q._compute(b)[0], this.gain._compute(b)[0]);
    let [x1, x2, y1, y2] = this._s;
    const o = this._out;
    for (let i = 0; i < Q; i++) {
      const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = Math.abs(y) < 1e-25 ? 0 : y;
      o[i] = y;
    }
    this._s = [x1, x2, y1, y2];
  }
}

class WaveShaperNode extends AudioNode {
  constructor(ctx) { super(ctx); this.curve = null; this.oversample = 'none'; }
  _process(b) {
    const x = this._sumInputs(b), o = this._out, c = this.curve;
    if (!c) { o.set(x); return; }
    const n = c.length;
    for (let i = 0; i < Q; i++) {
      const v = (n - 1) * (Math.min(1, Math.max(-1, x[i])) + 1) / 2;
      const k = Math.min(n - 2, Math.floor(v));
      o[i] = c[k] + (c[k + 1] - c[k]) * (v - k);
    }
  }
}

class ScheduledSource extends AudioNode {
  constructor(ctx) {
    super(ctx);
    this._startAt = Infinity;
    this._stopAt = Infinity;
    this._ended = false;
    this.onended = null;
  }
  start(when = 0) {
    if (this._startAt !== Infinity) throw new Error('start() called twice');
    this._startAt = Math.max(when, 0);
    this.context._sources.add(this);
  }
  stop(when = 0) { this._stopAt = Math.max(when, 0); }
  _end() {
    if (this._ended) return;
    this._ended = true;
    this.context._endedQueue.push(this);
  }
}

class AudioBufferSourceNode extends ScheduledSource {
  constructor(ctx) {
    super(ctx);
    this.buffer = null;
    this.loop = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.playbackRate = new AudioParam(ctx, 1);
    this.detune = new AudioParam(ctx, 0);
    this._pos = null;
    this._limit = Infinity;
  }
  start(when = 0, offset = 0, duration) {
    super.start(when);
    this._offset = offset;
    if (duration !== undefined) this._limit = duration;
  }
  _process(b) {
    const o = this._out, sr = this.context.sampleRate, f0 = b * Q;
    o.fill(0);
    const rate = this.playbackRate._compute(b), det = this.detune._compute(b);
    if (this._ended || !this.buffer) return;
    const data = this.buffer._mono(), n = data.length, k = this.buffer.sampleRate / sr;
    const ls = this.loop && this.loopEnd > this.loopStart ? this.loopStart * this.buffer.sampleRate : 0;
    const le = this.loop && this.loopEnd > this.loopStart ? Math.min(n, this.loopEnd * this.buffer.sampleRate) : n;
    for (let i = 0; i < Q; i++) {
      const t = (f0 + i) / sr;
      if (t < this._startAt) continue;
      if (t >= this._stopAt) { this._end(); break; }
      if (this._pos === null) { this._pos = this._offset * this.buffer.sampleRate; this._played = 0; }
      if (this.loop) { while (this._pos >= le) this._pos -= le - ls; }
      else if (this._pos >= n || this._played >= this._limit * this.buffer.sampleRate) { this._end(); break; }
      const p = this._pos, j = Math.floor(p), fr = p - j;
      const a = data[j] ?? 0;
      const nb = j + 1 < le ? data[j + 1] : this.loop ? data[ls | 0] : 0;
      o[i] = a + (nb - a) * fr;
      const step = rate[i] * 2 ** (det[i] / 1200) * k;
      this._pos += step;
      this._played += Math.abs(step);
    }
  }
}

class OscillatorNode extends ScheduledSource {
  constructor(ctx) {
    super(ctx);
    this.type = 'sine';
    this.frequency = new AudioParam(ctx, 440, -ctx.sampleRate / 2, ctx.sampleRate / 2);
    this.detune = new AudioParam(ctx, 0);
    this._phase = 0;
  }
  setPeriodicWave() { this.type = 'sine'; }
  _process(b) {
    const o = this._out, sr = this.context.sampleRate, f0 = b * Q;
    o.fill(0);
    const fr = this.frequency._compute(b), det = this.detune._compute(b);
    if (this._ended) return;
    for (let i = 0; i < Q; i++) {
      const t = (f0 + i) / sr;
      if (t < this._startAt) continue;
      if (t >= this._stopAt) { this._end(); break; }
      const p = this._phase;
      switch (this.type) {
        case 'square': o[i] = p < 0.5 ? 1 : -1; break;
        case 'sawtooth': o[i] = 2 * p - 1; break;
        case 'triangle': o[i] = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4; break;
        default: o[i] = Math.sin(2 * Math.PI * p);
      }
      this._phase = (p + fr[i] * 2 ** (det[i] / 1200) / sr) % 1;
      if (this._phase < 0) this._phase += 1;
    }
  }
}

class ConstantSourceNode extends ScheduledSource {
  constructor(ctx) { super(ctx); this.offset = new AudioParam(ctx, 1); }
  _process(b) {
    const o = this._out, sr = this.context.sampleRate, f0 = b * Q, v = this.offset._compute(b);
    o.fill(0);
    if (this._ended) return;
    for (let i = 0; i < Q; i++) {
      const t = (f0 + i) / sr;
      if (t < this._startAt) continue;
      if (t >= this._stopAt) { this._end(); break; }
      o[i] = v[i];
    }
  }
}

/** Radix-2 complex FFT, in place. */
function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, c = a + len / 2;
        const tr = re[c] * cr - im[c] * ci, ti = re[c] * ci + im[c] * cr;
        re[c] = re[a] - tr; im[c] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export { fft };

/** Uniformly partitioned FFT convolution (block 128), mono: the impulse is the mean of its channels. */
class ConvolverNode extends AudioNode {
  constructor(ctx) { super(ctx); this.normalize = true; this._buffer = null; this._parts = []; }
  get buffer() { return this._buffer; }
  set buffer(buf) {
    this._buffer = buf;
    this._parts = [];
    if (!buf) return;
    const h = buf._mono();
    let scale = 1;
    if (this.normalize) {
      let p = 0;
      for (const c of buf._ch) for (const v of c) p += v * v;
      p = Math.sqrt(p / (buf.numberOfChannels * buf.length));
      scale = 0.00125 / Math.max(p || 0, 0.000125);
    }
    for (let at = 0; at < h.length; at += Q) {
      const re = new Float64Array(2 * Q), im = new Float64Array(2 * Q);
      for (let i = 0; i < Q && at + i < h.length; i++) re[i] = h[at + i] * scale;
      fft(re, im);
      this._parts.push([re, im]);
    }
    this._fdl = this._parts.map(() => [new Float64Array(2 * Q), new Float64Array(2 * Q)]);
    this._head = 0;
    this._prev = new Float64Array(Q);
    this._live = 0;
  }
  _process(b) {
    const x = this._sumInputs(b), o = this._out;
    o.fill(0);
    const P = this._parts.length;
    if (!P) return;
    let any = false;
    for (let i = 0; i < Q; i++) if (x[i] !== 0) { any = true; break; }
    this._live = any ? P : Math.max(0, this._live - 1);
    this._head = (this._head + P - 1) % P;
    const [fr, fi] = this._fdl[this._head];
    if (any) {
      fr.set(this._prev); fi.fill(0);
      for (let i = 0; i < Q; i++) { fr[Q + i] = x[i]; this._prev[i] = x[i]; }
      fft(fr, fi);
    } else { fr.fill(0); fi.fill(0); this._prev.fill(0); }
    if (!this._live) return;
    const ar = new Float64Array(2 * Q), ai = new Float64Array(2 * Q);
    for (let j = 0; j < P; j++) {
      const [xr, xi] = this._fdl[(this._head + j) % P], [hr, hi] = this._parts[j];
      for (let k = 0; k < 2 * Q; k++) { ar[k] += xr[k] * hr[k] - xi[k] * hi[k]; ai[k] += xr[k] * hi[k] + xi[k] * hr[k]; }
    }
    fft(ar, ai, true);
    for (let i = 0; i < Q; i++) o[i] = ar[Q + i];
  }
}

/** Feed-forward compressor with a soft knee and the make-up gain of the browsers ((1 / gain at 0 dB) ^ 0.6). */
class DynamicsCompressorNode extends AudioNode {
  constructor(ctx) {
    super(ctx);
    this.threshold = new AudioParam(ctx, -24);
    this.knee = new AudioParam(ctx, 30);
    this.ratio = new AudioParam(ctx, 12);
    this.attack = new AudioParam(ctx, 0.003);
    this.release = new AudioParam(ctx, 0.25);
    this.reduction = 0;
    this._env = 0;
  }
  _process(b) {
    const x = this._sumInputs(b), o = this._out, sr = this.context.sampleRate;
    const T = this.threshold._compute(b)[0], W = Math.max(0, this.knee._compute(b)[0]), R = Math.max(1, this.ratio._compute(b)[0]);
    const curve = (d) => {
      if (2 * (d - T) < -W) return d;
      if (W > 0 && Math.abs(2 * (d - T)) <= W) return d + (1 / R - 1) * (d - T + W / 2) ** 2 / (2 * W);
      return T + (d - T) / R;
    };
    const makeup = Math.pow(1 / Math.pow(10, curve(0) / 20), 0.6);
    const ka = 1 - Math.exp(-1 / (Math.max(1e-4, this.attack._compute(b)[0]) * sr));
    const kr = 1 - Math.exp(-1 / (Math.max(1e-3, this.release._compute(b)[0]) * sr));
    let env = this._env;
    for (let i = 0; i < Q; i++) {
      const d = 20 * Math.log10(Math.abs(x[i]) + 1e-12);
      const gr = Math.min(0, curve(d) - d);
      env += (gr - env) * (gr < env ? ka : kr);
      o[i] = x[i] * Math.pow(10, env / 20) * makeup;
    }
    this._env = env;
    this.reduction = env;
  }
}

/** Mono stand-in: both halves of a split carry the same, a merge is their mean. */
class ChannelMergerNode extends AudioNode {
  _process(b) { const x = this._sumInputs(b), o = this._out; for (let i = 0; i < Q; i++) o[i] = x[i] / 2; }
}

class AudioDestinationNode extends AudioNode {}

export class TestAudioContext {
  constructor({ sampleRate = 44100 } = {}) {
    this.sampleRate = sampleRate;
    this.state = 'running';
    this._block = 0;
    this._sources = new Set();
    this._endedQueue = [];
    this.destination = new AudioDestinationNode(this);
    this._chunks = [];
    this._length = 0;
    this._output = null;
  }
  get currentTime() { return this._block * Q / this.sampleRate; }
  createGain() { return new GainNode(this); }
  createBiquadFilter() { return new BiquadFilterNode(this); }
  createWaveShaper() { return new WaveShaperNode(this); }
  createBufferSource() { return new AudioBufferSourceNode(this); }
  createOscillator() { return new OscillatorNode(this); }
  createConstantSource() { return new ConstantSourceNode(this); }
  createChannelSplitter() { return new AudioNode(this); }
  createChannelMerger() { return new ChannelMergerNode(this); }
  createConvolver() { return new ConvolverNode(this); }
  createDynamicsCompressor() { return new DynamicsCompressorNode(this); }
  createBuffer(numberOfChannels, length, sampleRate) { return new AudioBuffer({ numberOfChannels, length, sampleRate }); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }

  /** Decode 16-bit, 24-bit or float PCM wav. */
  decodeAudioData(bytes) {
    try { return Promise.resolve(decodeWav(bytes, this)); } catch (e) { return Promise.reject(e); }
  }

  /** Render `seconds` more audio (whole 128-frame blocks, at least one). */
  advance(seconds) {
    const blocks = Math.max(1, Math.round(seconds * this.sampleRate / Q));
    const chunk = new Float32Array(blocks * Q);
    for (let k = 0; k < blocks; k++) {
      const b = this._block;
      for (const s of this._sources) s._pull(b);
      chunk.set(this.destination._pull(b), k * Q);
      this._block++;
      for (const s of this._sources) if (s._ended) this._sources.delete(s);
      const ended = this._endedQueue.splice(0);
      for (const s of ended) s.onended?.({ target: s });
    }
    this._chunks.push(chunk);
    this._length += chunk.length;
    this._output = null;
    return chunk;
  }

  /** Everything rendered so far. */
  get output() {
    if (!this._output) {
      this._output = new Float32Array(this._length);
      let at = 0;
      for (const c of this._chunks) { this._output.set(c, at); at += c.length; }
    }
    return this._output;
  }
}

function decodeWav(bytes, ctx) {
  const b = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a wav file');
  let o = 12, fmt, data;
  while (o < b.length - 8) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + n);
    o += 8 + n + (n & 1);
  }
  if (!fmt || !data) throw new Error('broken wav');
  const bps = fmt.bits / 8, frames = Math.floor(data.length / (bps * fmt.ch));
  const buf = ctx.createBuffer(fmt.ch, frames, fmt.rate);
  for (let c = 0; c < fmt.ch; c++) {
    const out = buf.getChannelData(c);
    for (let i = 0; i < frames; i++) {
      const p = (i * fmt.ch + c) * bps;
      out[i] = fmt.bits === 16 ? data.readInt16LE(p) / 32768 : fmt.bits === 24 ? data.readIntLE(p, 3) / 8388608 : data.readFloatLE(p);
    }
  }
  return buf;
}

// ---- measuring --------------------------------------------------------------------------------

/** Seeded 0..1 generator (mulberry32). */
export function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Run `fn` with Math.random replaced by `random` (restored afterwards, also on throw). */
export function withRandom(random, fn) {
  const keep = Math.random;
  Math.random = random;
  try { return fn(); } finally { Math.random = keep; }
}

export const rms = (a, from = 0, to = a.length) => {
  from = Math.max(0, Math.round(from)); to = Math.min(a.length, Math.round(to));
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, to - from));
};
export const peak = (a, from = 0, to = a.length) => {
  from = Math.max(0, Math.round(from)); to = Math.min(a.length, Math.round(to));
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(a[i]));
  return p;
};
export const nanCount = (a) => { let n = 0; for (const v of a) if (!Number.isFinite(v)) n++; return n; };
export const db = (x) => 20 * Math.log10(Math.max(x, 1e-12));
export const diff = (a, b) => { const n = Math.min(a.length, b.length), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] - b[i]; return o; };

/** Power per band from an FFT of `a[from, from + 2^k)` with a Hann window: [[lo, hi], ...] -> power. */
export function bandPower(a, sampleRate, bands, from = 0, size = 32768) {
  const n = Math.min(size, 1 << Math.floor(Math.log2(a.length - from)));
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = a[from + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fft(re, im);
  return bands.map(([lo, hi]) => {
    let p = 0;
    for (let k = Math.max(1, Math.ceil(lo * n / sampleRate)); k <= Math.min(n / 2, Math.floor(hi * n / sampleRate)); k++) p += re[k] ** 2 + im[k] ** 2;
    return p;
  });
}

/** Strongest frequency between lo and hi Hz in a[from, from + 2^k). */
export function peakFrequency(a, sampleRate, lo, hi, from = 0, size = 16384) {
  const n = Math.min(size, 1 << Math.floor(Math.log2(a.length - from)));
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = a[from + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fft(re, im);
  let best = 0, at = 0;
  for (let k = Math.ceil(lo * n / sampleRate); k <= Math.min(n / 2 - 1, Math.floor(hi * n / sampleRate)); k++) {
    const p = re[k] ** 2 + im[k] ** 2;
    if (p > best) { best = p; at = k; }
  }
  // Parabolic interpolation on the log magnitude.
  const m = (k) => Math.log(re[k] ** 2 + im[k] ** 2 + 1e-30);
  const d = at > 0 ? (m(at - 1) - m(at + 1)) / (2 * (m(at - 1) - 2 * m(at) + m(at + 1)) || 1) : 0;
  return (at + (Number.isFinite(d) ? d : 0)) * sampleRate / n;
}

/**
 * Onsets: times (s) where a fast envelope (1 ms attack, `decay` s release) crosses `threshold`
 * upwards, at least `gap` s after the previous onset.
 */
export function onsets(a, sampleRate, threshold, { gap = 0.03, decay = 0.01 } = {}) {
  const out = [], kd = Math.exp(-1 / (decay * sampleRate));
  let env = 0, above = false, last = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = Math.abs(a[i]);
    env = v > env ? v : env * kd;
    if (!above && env > threshold) {
      above = true;
      if (i / sampleRate - last >= gap) { out.push(i / sampleRate); last = i / sampleRate; }
    } else if (above && env < threshold * 0.5) above = false;
  }
  return out;
}

/** RMS level in dB per window of `win` s. */
export function levels(a, sampleRate, win = 0.01, from = 0, to = a.length) {
  const w = Math.round(win * sampleRate), out = [];
  for (let i = from; i + w <= to; i += w) out.push(db(rms(a, i, i + w)));
  return out;
}
