// DRIFTLINE minimap: the track is drawn once to a canvas, the car and the next checkpoint are
// small elements moved by transform. Top-down, north up: world +x is right, +z is down.
import { h, onChange, classSetter } from './dom.js';

const MARGIN = 10; // css px around the track, room for line width and arrow

/**
 * @param {object} track needs `points` and `closed`; `pad`, `checkpoints` and `def` are optional
 * @returns {{ el: HTMLElement, update(car: object, race: object): void, dispose(): void }}
 */
export function createMinimap(track) {
  const canvas = h('canvas.map-track', { 'aria-hidden': 'true' });
  const arrow = h('div.map-car');
  const target = h('div.map-target');
  const el = h('div.hud-map', { role: 'img', 'aria-label': 'Track map' }, canvas, target, arrow);

  const { points, pad } = track;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const include = (x, z) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  };
  for (const p of points) include(p.x, p.z);
  if (pad) { include(pad.minX, pad.minZ); include(pad.maxX, pad.maxZ); }

  let scale = 1, offX = 0, offZ = 0, width = 0, height = 0;
  const toX = (x) => offX + (x - minX) * scale;
  const toY = (z) => offZ + (z - minZ) * scale;

  function draw() {
    width = el.clientWidth;
    height = el.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    scale = Math.min((width - 2 * MARGIN) / (maxX - minX || 1), (height - 2 * MARGIN) / (maxZ - minZ || 1));
    // Sits in the bottom left corner of its box, so it lines up with the screen edge.
    offX = MARGIN;
    offZ = height - MARGIN - (maxZ - minZ) * scale;

    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineJoin = g.lineCap = 'round';
    if (pad) {
      g.fillStyle = 'rgba(13, 16, 19, 0.5)';
      g.strokeStyle = 'rgba(243, 241, 234, 0.6)';
      g.lineWidth = 1;
      const box = [toX(pad.minX), toY(pad.minZ), (pad.maxX - pad.minX) * scale, (pad.maxZ - pad.minZ) * scale];
      g.fillRect(...box);
      g.strokeRect(...box);
    }
    const line = (color, lineWidth, only) => {
      g.strokeStyle = color;
      g.lineWidth = lineWidth;
      g.beginPath();
      let pen = false;
      const n = points.length;
      for (let i = 0; i <= n; i += 2) {
        if (i >= n && !track.closed) break;
        const p = points[i % n];
        const show = !only || p.surface === only;
        if (show && pen) g.lineTo(toX(p.x), toY(p.z));
        else if (show) g.moveTo(toX(p.x), toY(p.z));
        pen = show;
      }
      if (!only && track.closed) g.closePath();
      g.stroke();
    };
    line('rgba(13, 16, 19, 0.8)', 8);
    line('#f3f1ea', 3.5);
    line('#6fb7de', 3.5, 'wet');
    // Start line across the road; an open pass also marks its finish.
    const marks = [points[Math.min(points.length - 1, Math.max(0, Math.round(track.startDist ?? 0)))]];
    if (track.closed === false) marks.push(points[points.length - 1]);
    for (const s of marks) {
      if (!s || !Number.isFinite(s.nx)) continue;
      const x = toX(s.x), y = toY(s.z);
      for (const [color, lineWidth] of [['#0d1013', 5], ['#f3f1ea', 2.5]]) {
        g.strokeStyle = color;
        g.lineWidth = lineWidth;
        g.lineCap = 'butt';
        g.beginPath();
        g.moveTo(x - s.nx * 7, y - s.nz * 7);
        g.lineTo(x + s.nx * 7, y + s.nz * 7);
        g.stroke();
      }
    }
  }

  const move = (node) => onChange((value) => { node.style.transform = value; });
  const moveArrow = move(arrow), moveTarget = move(target);
  const showTarget = classSetter(target, 'is-on');
  const setMissed = classSetter(target, 'is-missed');
  const half = (v) => Math.round(v * 2) / 2;
  const place = (x, z) => `translate(${half(Math.min(width, Math.max(0, toX(x))))}px, ${half(Math.min(height, Math.max(0, toY(z))))}px)`;

  const observer = new ResizeObserver(draw); // also fires once when first laid out
  observer.observe(el);

  return {
    el,
    update(car, race) {
      if (!width) return;
      // Forward (sin yaw, cos yaw) in x/z, the arrow graphic points up (-z).
      const turn = Math.round((Math.PI - car.yaw) * 180 / Math.PI / 2) * 2;
      moveArrow(`${place(car.pos.x, car.pos.z)} rotate(${turn}deg)`);
      const next = track.checkpoints?.[race?.nextCheckpoint];
      showTarget(!!next);
      if (next) moveTarget(place(next.x, next.z));
      setMissed(!!race?.missed);
    },
    dispose() {
      observer.disconnect();
      el.remove();
    }
  };
}
