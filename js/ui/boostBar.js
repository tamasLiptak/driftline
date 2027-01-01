// DRIFTLINE HUD: the boost bar, in the colours of the nitro flame at the exhaust (js/car/flames.js): blue, and while it fires
// its end gets hot and turns into orange fire, what just burnt away glows a moment longer. Bar, heat and fire are one picture, so
// nothing has an edge against the other. Drawn only when something changes. Place and size: .g-fire in css/hud.css.
import { h } from './dom.js';

const MAX = 150;                     // dots of fire at a time
const LEFT = 4, WIDE = 52;           // in --u: the bar's left end in the canvas, its length
const TOP = 11, TALL = 1.3, HIGH = 14; // --u from the top of the canvas to the bar, its height, height of the canvas
const HOT = 15, SOFT = 1.6;          // --u: how far the heat reaches into the bar, and the length over which its end melts
const BLUE = ['#2743ff', '#5a7dff'], HEAT = ['120 168 255', '214 236 255']; // the bar from left to right; its hot end
const FIRE = [['#ffcf94', '#ff8722'], ['#ffa042', '#ff6611'], ['#ff8126', '#f04a08'], ['#e8480c', '#8a1f04']]; // young to old: middle, edge

function dot([middle, edge]) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), s = c.width = c.height = 48, r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, middle); r.addColorStop(0.4, `${edge}c0`); r.addColorStop(1, `${edge}00`);
  g.fillStyle = r; g.fillRect(0, 0, s, s);
  return c;
}

/** @returns {{ el: HTMLElement, update(share: number, firing: boolean): void, dispose(): void }} update once per frame; share: how full it is, 0..1 */
export function createBoostBar() {
  const el = h('canvas.g-fire', { 'aria-hidden': 'true' }), g = el.getContext('2d'), sprites = FIRE.map(dot);
  const dots = Array.from({ length: MAX }, () => ({ x: 0, y: 0, vx: 0, vy: 0, age: 1, life: 0, size: 0, spark: false })); // reused: no garbage
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let u = 0, next = 0, last = 0, due = 0, heat = 0, ash = 0, shown = -1, alive = false; // ash: where the glow of the burnt part ends, 0..1
  const observer = new ResizeObserver(() => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(el.clientWidth * ratio); el.height = Math.round(el.clientHeight * ratio);
    u = el.height / HIGH; shown = -1;
  });
  observer.observe(el);
  const between = (a, b) => a + Math.random() * (b - a);

  function light(tip, time) {
    const d = dots[next], back = Math.random() ** 2 * 3.4; // most of it at the very end
    next = (next + 1) % MAX;
    d.spark = Math.random() < 0.08; d.age = 0;
    d.x = Math.max(LEFT, tip - back) + 0.3; d.y = TOP + between(0.1, TALL - 0.1);
    const gust = Math.sin(time * 23) * 4 + Math.sin(time * 9.7) * 3; // the tongues sway together
    d.vx = between(5, 15) + gust - back * 1.5; d.vy = d.spark ? between(-34, -16) : between(-24, -4) * (1 - back * 0.16);
    d.life = d.spark ? between(0.3, 0.6) : between(0.14, 0.4); d.size = d.spark ? between(0.35, 0.6) : between(0.9, 1.9) * (1 - back * 0.12);
  }
  const strip = (from, to, stops) => {
    const f = g.createLinearGradient(from * u, 0, to * u, 0);
    for (const [at, color] of stops) f.addColorStop(at, color);
    g.fillStyle = f; g.fillRect(from * u, TOP * u, (to - from) * u, TALL * u);
  };

  return {
    el,
    update(share, firing) {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), full = Math.round(share * 1000) / 1000;
      last = now;
      if (!u) return;
      heat += ((firing ? 1 : 0) - heat) * (1 - Math.exp(-dt * (firing ? 9 : 5)));
      if (heat < 0.01) heat = 0;
      ash = firing || heat ? Math.max(share, ash + (share - ash) * (1 - Math.exp(-dt * 3))) : share;
      if (!heat && !alive && full === shown) return;
      shown = full;
      const tip = LEFT + WIDE * share, melt = SOFT * heat, from = Math.max(LEFT, tip - HOT);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, el.width, el.height);
      if (share > 0) {
        g.fillStyle = BLUE[0];
        const end = Math.max(LEFT, tip - melt);
        const f = g.createLinearGradient(LEFT * u, 0, (LEFT + WIDE) * u, 0); f.addColorStop(0, BLUE[0]); f.addColorStop(1, BLUE[1]);
        g.fillStyle = f; g.fillRect(LEFT * u, TOP * u, (end - LEFT) * u, TALL * u);
        if (heat) {
          strip(from, end + 0.02, [[0, `rgb(${HEAT[0]} / 0)`], [0.55, `rgb(${HEAT[0]} / ${0.75 * heat})`], [1, `rgb(${HEAT[1]} / ${heat})`]]);
          strip(end, tip + 1.2 * heat, [[0, `rgb(${HEAT[1]} / ${heat})`], [0.45, `rgb(255 196 120 / ${heat})`], [1, `rgb(255 128 32 / ${0.5 * heat})`]]);
        }
      }
      const cold = LEFT + WIDE * ash;
      if (heat && cold - tip > 0.05) strip(tip + 1.2 * heat, Math.max(cold, tip + 1.3), [[0, `rgb(255 128 32 / ${0.5 * heat})`], [0.35, `rgb(226 70 12 / ${0.36 * heat})`], [1, 'rgb(120 24 4 / 0)']]);
      if (calm.matches) return;
      if (firing) for (due += dt * 300; due >= 1; due--) light(tip, now / 1000); else due = 0;
      g.globalCompositeOperation = 'lighter';
      alive = false;
      for (const d of dots) {
        d.age += dt;
        const k = d.age / d.life; // 0 young .. 1 gone
        if (!(k < 1)) continue;
        alive = true;
        d.x += d.vx * dt; d.y += d.vy * dt;
        const r = d.size * (1 - k * 0.7) * u;
        g.globalAlpha = d.spark ? 1 - k : 0.5 * (1 - k) * Math.min(1, k * 6 + 0.3);
        g.drawImage(sprites[Math.min(3, (k * 4.2) | 0)], d.x * u - r, d.y * u - r, 2 * r, 2 * r);
      }
    },
    dispose() { observer.disconnect(); },
  };
}
