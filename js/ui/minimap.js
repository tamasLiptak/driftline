// DRIFTLINE map: a slanted, heading-up window on the road around the car, about 420 m wide.
// The whole road is painted once per track and size into an offscreen canvas. Each frame costs one
// transform, one drawImage, the brighter road ahead as one short polyline and the next checkpoint
// tick. The window, its edge and the car arrow are static DOM (css/hud.css). Nothing here reads layout in the frame
// loop: the size comes from a ResizeObserver.
import { h } from './dom.js';

const SPAN = 471;          // m across the window, about 420 of them on the screen
const CAR_X = 0.519, CAR_Y = 0.66; // car position as shares of the window (below the centre: more road ahead); .map-car in css/hud.css
const OVER = 5 / 46;       // share of the width beyond the edge of the screen: the display swings (js/ui/hudMotion.js)
const SLANT = 0.1515;      // the right edge leans by this share of the width
const AHEAD = 140;         // m of road ahead drawn brighter
const AHEAD_STRIDE = 3;    // m between points of that polyline
const WIDEN = 1.35;        // road drawn this much wider than to scale, for reading
const MIN_ROAD_PX = 7;     // css px, narrowest drawn road
const MAX_IMAGE = 4096;    // px, largest side of the painted road
const YAW_EASE = 0.35;     // share of the heading change taken per frame: steadier in a slide

const ROAD = 'rgb(226 230 236)';
const WET = 'rgb(150 196 232)';
const PAD = 'rgb(200 205 212)';

const ZONE = 'rgb(255 61 139)'; // --accent; read again from the CSS on resize
const ZONE_WIDTH = 1.9;         // zone band under the road, as a share of the drawn road width

const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/**
 * Point index runs of drift zones on the map, in driving order. On a circuit a run may pass the end
 * of the point list (indices >= n), so `points[i % n]` walks it; on a pass it is clamped.
 * @param {{points: Array<{dist?: number}>, closed: boolean}} track
 * @param {Array<{start: number, end: number}>} [zones] track distances in m
 * @returns {Array<[number, number]>} [from, to] point indices, to > from
 */
export function zoneRuns(track, zones = []) {
  const { points, closed } = track;
  const n = points.length;
  if (n < 2) return [];
  const step = (points[1].dist ?? 1) - (points[0].dist ?? 0) || 1;
  const runs = [];
  for (const z of zones ?? []) {
    if (!Number.isFinite(z?.start) || !Number.isFinite(z?.end)) continue;
    let from = Math.round(z.start / step), to = Math.round(z.end / step);
    if (closed) {
      from = ((from % n) + n) % n;
      to = ((to % n) + n) % n;
      if (to <= from) to += n; // runs over the start line
    } else {
      from = Math.min(n - 1, Math.max(0, from));
      to = Math.min(n - 1, Math.max(0, to));
    }
    if (to > from) runs.push([from, to]);
  }
  return runs;
}

/**
 * @param {object} track needs `points` and `closed`; `checkpoints`, `pad`, `entrance`, `startDist` and `def` are optional
 * @param {{zones?: Array<{start: number, end: number}>}} [o] drift zones: painted once into the road
 *   image in the accent colour, a band under the road that shows along both edges (no cost per frame)
 * @returns {{ el: HTMLElement, update(car: object, race: object): void, dispose(): void }}
 */
export function createMinimap(track, { zones = [] } = {}) {
  const canvas = h('canvas.map-canvas', { 'aria-hidden': 'true' });
  const disc = h('div.map-disc', null, canvas, h('div.map-car'));
  const name = track.def?.name ?? track.name ?? '';
  const el = h('div.hud-map', { role: 'img', 'aria-label': name ? `Map, ${name}` : 'Map' },
    disc, h('div.map-name', null, name));

  const { points, closed } = track;
  const n = points.length;
  const step = n > 1 ? (points[1].dist ?? 1) - (points[0].dist ?? 0) || 1 : 1;
  const checkpoints = track.checkpoints ?? [], branches = track.routes ?? [];
  // The finish: the start line of a circuit, the end of a pass.
  const finishAt = closed ? points[0] : points[n - 1];
  const finishYaw = Math.atan2(finishAt.tx ?? 0, finishAt.tz ?? 1);
  let sumWidth = 0;
  for (const p of points) sumWidth += p.width ?? 12;
  const meanWidth = sumWidth / n;

  const g = canvas.getContext('2d');
  let image = null;           // painted road
  let imageX = 0, imageZ = 0, imageW = 0, imageH = 0; // world rectangle it covers, m
  let size = 0, tall = 0, dpr = 1, k = 1; // css px, device px per css px, device px per m
  let roadW = meanWidth;      // drawn road width, m
  let colors = { boost: '#19e6d4', alert: '#ff5a45', zone: ZONE };
  const runs = zoneRuns(track, zones);
  let yaw = null;             // eased heading
  const drawn = { valid: false, x: 0, z: 0, yaw: 0, next: 0, missed: false, progress: 0 }; // what the canvas shows

  function paintRoad() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const include = (x, z) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    };
    for (const list of [points, ...branches.map((o) => o.points)]) for (const p of list) include(p.x, p.z);
    for (const r of [track.pad, track.entrance]) if (r) { include(r.minX, r.minZ); include(r.maxX, r.maxZ); }
    const margin = roadW + 4;
    minX -= margin; minZ -= margin; maxX += margin; maxZ += margin;
    const kk = Math.min(k, MAX_IMAGE / Math.max(maxX - minX, maxZ - minZ));
    const c = document.createElement('canvas');
    c.width = Math.ceil((maxX - minX) * kk);
    c.height = Math.ceil((maxZ - minZ) * kk);
    const p2 = c.getContext('2d');
    p2.setTransform(kk, 0, 0, kk, -minX * kk, -minZ * kk);
    p2.fillStyle = PAD;
    for (const r of [track.pad, track.entrance]) if (r) p2.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    // Opaque strokes, so the overlapping round joins of the chunks never show; the map draws the
    // whole image translucent instead.
    p2.lineJoin = p2.lineCap = 'round';
    const scale = roadW / meanWidth;
    const chunk = (from, to, color, factor) => {
      let w = 0;
      for (let i = from; i <= to; i++) w += points[i % n].width ?? meanWidth;
      p2.strokeStyle = color;
      p2.lineWidth = w / (to - from + 1) * scale * factor;
      p2.beginPath();
      for (let i = from; i <= to; i++) p2.lineTo(points[i % n].x, points[i % n].z);
      p2.stroke();
    };
    const CHUNK = 24;
    const last = closed ? n : n - 1;
    // Drift zones: an accent band under the road, wider than it, so it shows as pink edges along the zone.
    for (const [from, to] of runs) {
      for (let i = from; i < to; i += CHUNK) chunk(i, Math.min(i + CHUNK, to), colors.zone, ZONE_WIDTH);
    }
    for (const { points: line, def, place } of branches) {
      p2.strokeStyle = ROAD; p2.lineWidth = Math.max(def.width, meanWidth * 0.62) * scale; p2.beginPath();
      for (let i = 0; i < line.length; i += 2) p2.lineTo(line[i].x, line[i].z);
      p2.lineTo(line.at(-1).x, line.at(-1).z); p2.stroke();
      if (place) { p2.fillStyle = ROAD; p2.beginPath(); p2.arc(place.x, place.z, place.r, 0, 7); p2.fill(); }
    }
    for (let i = 0; i < last; i += CHUNK) chunk(i, Math.min(i + CHUNK, last), ROAD, 1);
    // Wet stretches in a cool tint, a little narrower so the road edge stays one colour.
    for (let i = 0; i < n; i++) {
      if (points[i].surface !== 'wet') continue;
      let j = i;
      while (j + 1 < n && points[j + 1].surface === 'wet') j++;
      chunk(Math.max(0, i - 1), Math.min(last, j + 1), WET, 0.7);
      i = j;
    }
    // A pass: thin start line.
    if (!closed) {
      const s = points[Math.min(n - 1, Math.max(0, Math.round((track.startDist ?? 0) / step)))];
      const half = roadW / 2 + 1;
      p2.strokeStyle = 'rgb(255 255 255)';
      p2.lineCap = 'butt';
      p2.lineWidth = 1.6 / kk * dpr;
      p2.beginPath();
      p2.moveTo(s.x - s.nx * half, s.z - s.nz * half);
      p2.lineTo(s.x + s.nx * half, s.z + s.nz * half);
      p2.stroke();
    }
    image = c;
    imageX = minX; imageZ = minZ; imageW = maxX - minX; imageH = maxZ - minZ;
  }

  function resize() {
    const css = disc.clientWidth, high = disc.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (!css || (css === size && high === tall && ratio === dpr && image)) return;
    size = css; tall = high;
    dpr = ratio;
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(tall * dpr);
    k = canvas.width / SPAN;
    roadW = Math.max(meanWidth * WIDEN, MIN_ROAD_PX * dpr / k);
    const style = getComputedStyle(el);
    colors = {
      boost: style.getPropertyValue('--boost').trim() || colors.boost,
      alert: style.getPropertyValue('--alert').trim() || colors.alert,
      zone: style.getPropertyValue('--accent').trim() || colors.zone
    };
    paintRoad();
    drawn.valid = false;
  }

  const observer = new ResizeObserver(resize); // also fires once when first laid out
  observer.observe(disc);

  /** A line across the road at a point with heading `along`, in the current world transform. */
  function across(x, z, along, half) {
    const nx = Math.cos(along), nz = -Math.sin(along);
    g.beginPath();
    g.moveTo(x - nx * half, z - nz * half);
    g.lineTo(x + nx * half, z + nz * half);
    g.stroke();
  }

  function chequer(x, z, along) {
    const half = roadW / 2 + 1, cells = 6, cell = 2 * half / cells;
    g.save();
    g.translate(x, z);
    g.rotate(-along);
    g.fillStyle = 'rgb(255 255 255)';
    g.fillRect(-half, -cell, 2 * half, 2 * cell);
    g.fillStyle = 'rgb(16 18 24)';
    for (let i = 0; i < cells; i++) g.fillRect(-half + i * cell, i % 2 ? -cell : 0, cell, cell);
    g.restore();
  }

  return {
    el,
    update(car, race) {
      if (!image) return;
      const target = car.yaw;
      yaw = yaw === null ? target : yaw + wrapAngle(target - yaw) * YAW_EASE;
      const x = car.pos.x, z = car.pos.z;
      const progress = race?.place ?? race?.progress ?? null;
      const next = race?.nextCheckpoint ?? -1;
      const missed = !!race?.missed;
      if (drawn.valid && drawn.x === x && drawn.z === z && drawn.yaw === yaw && drawn.next === next
        && drawn.missed === missed && drawn.progress === progress) return;
      drawn.valid = true; drawn.x = x; drawn.z = z; drawn.yaw = yaw; drawn.next = next; drawn.missed = missed; drawn.progress = progress;

      const W = canvas.width, H = canvas.height, cx = W * CAR_X, cy = H * CAR_Y;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      // Heading up: the car's forward (sin yaw, cos yaw) in x/z maps to screen up.
      const phi = yaw - Math.PI;
      const a = Math.cos(phi) * k, b = Math.sin(phi) * k;
      g.setTransform(a, b, -b, a, cx - (a * x - b * z), cy - (b * x + a * z));
      const px = dpr / k; // one css px in m

      g.globalAlpha = 0.5;
      g.drawImage(image, imageX, imageZ, imageW, imageH);
      g.globalAlpha = 1;

      // The road ahead, brighter.
      if (progress !== null && Number.isFinite(progress)) {
        const branch = track.routeOf?.(progress) ?? null, line = branch?.points ?? points, m = line.length, open = branch || !closed;
        const i0 = Math.round((progress - (branch?.base ?? 0)) / (branch?.step ?? step)), stride = Math.max(1, Math.round(AHEAD_STRIDE / step));
        g.strokeStyle = 'rgb(255 255 255 / 0.85)';
        g.lineWidth = branch ? roadW * Math.max(branch.def.width / meanWidth, 0.62) : roadW;
        g.lineJoin = g.lineCap = 'round';
        g.beginPath();
        for (let j = 0; j <= AHEAD / step; j += stride) {
          const i = i0 + j;
          if (open && i >= m) { g.lineTo(line[m - 1].x, line[m - 1].z); break; }
          const p = line[((i % m) + m) % m];
          g.lineTo(p.x, p.z);
        }
        g.stroke();
      }

      const reach = SPAN * 0.75;
      if (Math.abs(finishAt.x - x) < reach && Math.abs(finishAt.z - z) < reach) chequer(finishAt.x, finishAt.z, finishYaw);

      // Next checkpoint: a teal tick across the road, red when one was missed. The finish needs none.
      const cp = checkpoints[next];
      if (cp && next !== checkpoints.length - 1) {
        const along = cp.yaw ?? Math.atan2(cp.tx ?? 0, cp.tz ?? 1);
        const color = missed ? colors.alert : colors.boost;
        // Outside of the window: a dot at its edge in that direction.
        const sx = a * (cp.x - x) - b * (cp.z - z), sy = b * (cp.x - x) + a * (cp.z - z), rim = 8 * dpr;
        const right = W * (1 - SLANT) - rim; // where the leaning edge is narrowest
        const out = Math.max(sx > 0 ? sx / (right - cx) : -sx / (cx - W * OVER - rim), sy > 0 ? sy / (H - rim - cy) : -sy / (cy - rim));
        if (out > 1) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.fillStyle = color;
          g.beginPath();
          g.arc(cx + sx / out, cy + sy / out, 3.6 * dpr, 0, 2 * Math.PI);
          g.fill();
        } else {
          g.lineCap = 'butt';
          g.strokeStyle = 'rgb(8 12 20 / 0.7)';
          g.lineWidth = 5 * px;
          across(cp.x, cp.z, along, roadW / 2 + 3);
          g.strokeStyle = color;
          g.lineWidth = 3 * px;
          across(cp.x, cp.z, along, roadW / 2 + 2.5);
        }
      }
    },
    dispose() {
      observer.disconnect();
      image = null;
      el.remove();
    }
  };
}
