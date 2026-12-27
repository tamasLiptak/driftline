// A room without sockets: real clients (js/net/client.js) and the real room logic (server/rooms.mjs), with a delay on every way.
// Time is moved by hand, so a test of minutes takes no time and always goes the same way.
import { createRooms } from '../../server/rooms.mjs';
import { createNetClient } from '../../js/net/client.js';
import { defaultBuild } from '../../js/car/build.js';
import { seeded } from '../../js/world/noise.js';

const LOOK = defaultBuild('kaido86');

export function roomRig({ seed = 1 } = {}) {
  const random = seeded(seed), queue = [], EPOCH = 1_766_000_000_000;
  let t = 0, order = 0;
  const at = (when, run) => { const e = { when, run, order: order++, off: false }; queue.push(e); return e; };
  const rooms = createRooms({ now: () => EPOCH + Math.round(t), random });
  /** Everything up to `to` ms, in its order. */
  function until(to) {
    for (;;) {
      let next = null;
      for (const e of queue) if (e.when <= to && (!next || e.when < next.when || (e.when === next.when && e.order < next.order))) next = e;
      if (!next) break;
      queue.splice(queue.indexOf(next), 1); t = Math.max(t, next.when);
      if (!next.off) next.run();
    }
    t = to;
  }
  /** delay: ms one way, jitter: ms on top at most; skew: how far the clock of this computer is off, ms. */
  function client({ delay = 0, jitter = 0, skew = 0 } = {}) {
    const stats = { sent: 0, up: 0, down: 0 };
    class Socket {
      constructor() {
        this.readyState = 0; let up = t, down = t; // a WebSocket keeps the order
        const late = (last) => Math.max(last, t + delay + jitter * random());
        const conn = rooms.connect((text) => { stats.down += text.length; at(down = late(down), () => { if (this.readyState === 1) this.onmessage?.({ data: text }); }); }, () => { this.readyState = 3; this.onclose?.({ code: 1008 }); });
        this.send = (text) => { stats.sent++; stats.up += text.length; at(up = late(up), () => conn.receive(text)); };
        this.close = () => { this.readyState = 3; at(late(up), () => conn.disconnect()); };
        at(t + 2 * delay, () => { if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); } });
      }
    }
    const every = (fn, ms) => { const h = { off: false }, go = () => { if (h.off) return; fn(); at(t + ms, go); }; at(t + ms, go); return h; };
    const net = createNetClient({ url: 'ws://room', WebSocketImpl: Socket, now: () => t + skew, setInterval: every, clearInterval: (h) => { if (h) h.off = true; }, setTimeout: (fn, ms) => at(t + ms, fn), clearTimeout: (h) => { if (h) h.off = true; } });
    return Object.assign(net, { stats });
  }
  /** Let time pass while a promise of a client is under way. */
  async function settle(promise, ms = 3000) {
    let done = false, value, error; promise.then((v) => { done = true; value = v; }, (e) => { done = true; error = e; });
    for (const end = t + ms; !done && t < end;) { until(t + 5); for (let i = 0; i < 6; i++) await null; }
    if (error) throw error; if (!done) throw new Error('no answer'); return value;
  }
  const create = (net, o = {}) => settle(net.create({ name: 'Host', car: 'kaido86', look: LOOK, track: 'akagane-expressway', time: 'dusk', weather: 'clear', ...o }));
  const join = (net, code, name = 'Guest') => settle(net.join({ code, name, car: 'kaido86', look: LOOK }));
  return { rooms, client, create, join, until, pass: (ms) => until(t + ms), get t() { return t; } };
}
