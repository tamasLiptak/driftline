// Developer tool: lets water and falling stones work on the mountains of the expressway once, on a grid of 4 m, and writes what is left:
//   js/world/expressway/reliefData.js   m to add to the land, every 8 m (read by relief.js)
//   dev/photos/range/{normal,trace}.raw RGB of every 4 m: normal x, normal z, open to the sky | water, scree, rock. dev/surfaces.mjs makes
//                                       textures/range-n.webp and range-t.webp of them.
// Usage: node dev/range.mjs   (about a minute; needed again after a change of a mountain road or of range.js)
import { mkdirSync, writeFileSync } from 'node:fs';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createLand } from '../js/world/expressway/shore.js';
import { RELIEF, signOf } from '../js/world/expressway/relief.js';
import { lakeAt } from '../js/world/expressway/highland.js';
import { clearHamlet, railAt } from '../js/world/expressway/passVillage.js';
import { clearFalls } from '../js/world/expressway/passNature.js';
import { noise2, fbm2, seeded, smooth, clamp01 } from '../js/world/noise.js';

const D = 4, W = RELIEF.wide / D, H = RELIEF.deep / D, N = W * H, track = buildTrack(TRACK_DEFS.find((t) => t.id === 'akagane-expressway')), land = createLand(track), at = (i) => RELIEF.x + (i + 0.5) * D, az = (j) => RELIEF.z + (j + 0.5) * D;
const base = new Float32Array(N), free = new Float32Array(N), t0 = Date.now(), say = (s) => console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s', s), rail = land.hamlet?.rail, summit = track.routes.find((o) => o.place)?.place;
const railNear = (x, z) => { let b = Infinity; const q = {}; if (!rail || x < rail.box[0] - 60 || x > rail.box[1] + 60 || z < rail.box[2] - 60 || z > rail.box[3] + 60) return b; for (let s = -20; s < rail.length + 20; s += 10) { railAt(rail, s, q); b = Math.min(b, Math.hypot(q.x - x, q.z - z)); } return b; };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = at(i), z = az(j), k = j * W + i, share = land.alp(x, z), near = land.roadNear(x, z); base[k] = land.rawAt(x, z);
  let f = Math.max(smooth(0.1, 0.9, share), 0.75 * smooth(30, 85, near)) * smooth(26, 60, near) * smooth(30, 140, land.inland(x, z)) * smooth(-14, -44, lakeAt(x, z)) * smooth(1700, 1820, z);
  if (f > 0 && (clearHamlet(land.hamlet, x, z, 14) || clearFalls(land.falls, x, z, 12) || land.bare(x, z, 10))) f = 0; if (f > 0 && summit) f *= smooth(70, 130, Math.hypot(x - summit.x, z - summit.z)); if (f > 0) f *= smooth(16, 60, railNear(x, z)); if (i < 3 || j < 3 || i > W - 4 || j > H - 4) f = 0; free[k] = f;
}
say('land read');

// Rock breaks along joints: ribs and chimneys on steep ground, blocks on the crests, before the water comes.
const h = new Float32Array(N), hard = new Float32Array(N), grad = (a, k) => Math.hypot(a[k + 1] - a[k - 1], a[k + W] - a[k - W]) / (2 * D);
for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
  const k = j * W + i, x = at(i), z = az(j), y = base[k]; h[k] = y; if (free[k] <= 0) continue; const slope = grad(base, k), steep = smooth(0.55, 1.25, slope), gx = (base[k + 1] - base[k - 1]) / (2 * D * (slope || 1)), gz = (base[k + W] - base[k - W]) / (2 * D * (slope || 1));
  const wx = 30 * (noise2(x * 0.011, z * 0.011, 0, 811) - 0.5), wz = 30 * (noise2(x * 0.011, z * 0.011, 0, 813) - 0.5), across = (x + wx) * -gz + (z + wz) * gx, rib = (f, s) => 1 - Math.abs(2 * noise2((x + wx) * f, (z + wz) * f, 0, s) - 1);
  const ribs = 9 * (rib(0.021, 815) ** 2 - 0.4) + 4.6 * (rib(0.052, 817) ** 2 - 0.4) + 2 * (rib(0.12, 819) - 0.5), chimney = 3.2 * (rib(0.034, 821) - 0.55) * Math.sin(across * 0.09 + 5 * noise2(x * 0.02, z * 0.02, 0, 823));
  const layer = (y + x * 0.17 - z * 0.25) / 15 + 1.2 * noise2(x * 0.012, z * 0.012, 0, 825), step = 5.5 * (smooth(0.15, 0.85, layer - Math.floor(layer)) - (layer - Math.floor(layer))) * smooth(0.35, 0.7, noise2(Math.floor(layer) * 3.1, x * 0.004, 0, 827));
  h[k] = y + free[k] * (steep * (ribs + chimney + step) + (1 - steep) * 1.6 * (fbm2(x * 0.03, z * 0.03, 3, 0, 829) - 0.5) * 2); hard[k] = clamp01(0.25 + 0.75 * steep * noise2(x * 0.02, y * 0.05 + z * 0.02, 0, 831));
}
for (let i = 0; i < W; i++) for (const j of [0, H - 1]) h[j * W + i] = base[j * W + i]; for (let j = 0; j < H; j++) for (const i of [0, W - 1]) h[j * W + i] = base[j * W + i];
say('rock broken');

// Drops of water: each runs downhill, takes soil where it is fast and lays it down where it is slow.
const water = new Float32Array(N), laid = new Float32Array(N), rnd = seeded(20261226), DROPS = 1500000, R = 2, brush = []; { let sum = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const w = Math.max(0, R + 0.5 - Math.hypot(a, b)); if (w) { brush.push([b * W + a, w]); sum += w; } } for (const o of brush) o[1] /= sum; }
for (let d = 0; d < DROPS; d++) {
  let x = 3 + rnd() * (W - 7), y = 3 + rnd() * (H - 7), dx = 0, dy = 0, speed = 1, wet = 1, soil = 0; if (free[(y | 0) * W + (x | 0)] <= 0) continue;
  for (let life = 0; life < 64; life++) {
    const i = x | 0, j = y | 0, k = j * W + i, u = x - i, v = y - j, a = h[k], b = h[k + 1], c = h[k + W], e = h[k + W + 1], gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u, y0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
    dx = dx * 0.12 - gx * 0.88; dy = dy * 0.12 - gy * 0.88; const l = Math.hypot(dx, dy); if (l < 1e-5) break; dx /= l; dy /= l; x += dx; y += dy; if (x < 3 || y < 3 || x > W - 4 || y > H - 4) break;
    const I = x | 0, J = y | 0, K = J * W + I, p = x - I, q = y - J, y1 = (h[K] * (1 - p) + h[K + 1] * p) * (1 - q) + (h[K + W] * (1 - p) + h[K + W + 1] * p) * q, fall = y1 - y0, room = Math.max(-fall, 0.03) * speed * wet * 1.7; water[k] += wet;
    if (soil > room || fall > 0) { const lay = fall > 0 ? Math.min(fall, soil) : (soil - room) * 0.22; soil -= lay; const w = lay * free[k]; h[k] += w * (1 - u) * (1 - v); h[k + 1] += w * u * (1 - v); h[k + W] += w * (1 - u) * v; h[k + W + 1] += w * u * v; laid[k] += w; }
    else { const take = Math.min((room - soil) * 0.2, -fall) * (1 - 0.72 * hard[k]); for (const [o, w] of brush) h[k + o] -= take * w * free[k + o]; soil += take * free[k]; }
    speed = Math.sqrt(Math.max(0, speed * speed * 0.9 - fall * 0.6)) + 0.05; wet *= 0.975;
  }
}
say('water has run');
// What is too steep to lie slides down: scree gathers at the foot of the walls.
const slid = new Float32Array(N); for (let pass = 0; pass < 24; pass++) for (let k = W + 1; k < N - W - 1; k++) { if (free[k] <= 0) continue; const limit = D * (0.68 + 1.5 * hard[k]); for (const o of [1, -1, W, -W]) { const m = h[k] - h[k + o] - limit; if (m > 0 && free[k + o] > 0) { const q = m * 0.2 * Math.min(free[k], free[k + o]); h[k] -= q; h[k + o] += q; slid[k + o] += q; } } }
say('stones have fallen');

// Kept within bounds, and nothing changed where the mask is 0.
let most = 0; for (let k = 0; k < N; k++) { const d = Math.max(-24, Math.min(24, h[k] - base[k])); h[k] = base[k] + d; most = Math.max(most, Math.abs(d)); }
const nx = RELIEF.wide / RELIEF.step, nz = RELIEF.deep / RELIEF.step, out = []; let run = 0; const flush = () => { while (run > 0) { const n = Math.min(256, run); out.push(128, n - 1); run -= n; } };
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let d = 0; for (const o of [0, 1, W, W + 1]) d += (h[(2 * j * W + 2 * i) + o] - base[(2 * j * W + 2 * i) + o]) / 4; const v = Math.max(-120, Math.min(120, Math.round(d / RELIEF.unit))); if (v === 0) run++; else { flush(); out.push(v & 255); } } flush();
writeFileSync(new URL('../js/world/expressway/reliefData.js', import.meta.url), `// Written by dev/range.mjs, see there.\nexport const SIGN = ${signOf(land.rawAt)};\nexport const DATA = '${Buffer.from(out).toString('base64')}';\n`);

const box = (a, r) => { let src = a, dst = new Float32Array(N); for (const o of [1, W]) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let sum = 0, n = 0; for (let q = -r; q <= r; q++) { const I = o === 1 ? i + q : i, J = o === 1 ? j : j + q; if (I >= 0 && J >= 0 && I < W && J < H) { sum += src[J * W + I]; n++; } } dst[j * W + i] = sum / n; } src = dst; dst = new Float32Array(N); } return src; };
const near = box(h, 3), wide = box(h, 12), flowing = box(water, 1), scree = box(slid, 1), sand = box(laid, 1), A = Buffer.alloc(N * 3), B = Buffer.alloc(N * 3), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const k = j * W + i, I = Math.min(W - 2, Math.max(1, i)), J = Math.min(H - 2, Math.max(1, j)), q = J * W + I, gx = (h[q + 1] - h[q - 1]) / (2 * D), gz = (h[q + W] - h[q - W]) / (2 * D), l = 1 / Math.hypot(gx, gz, 1), slope = Math.hypot(gx, gz);
  const open = 0.5 + 0.055 * (h[k] - near[k]) + 0.014 * (h[k] - wide[k]); A.set([byte(0.5 - gx * l * 0.5), byte(0.5 - gz * l * 0.5), byte(open)], k * 3);
  B.set([byte(smooth(3.6, 7.6, Math.log(1 + flowing[k]))), byte(smooth(1.2, 9, scree[k] + 0.3 * sand[k]) * smooth(1.05, 0.7, slope)), byte(smooth(0.62, 1.05, slope + 0.12 * (noise2(at(i) * 0.05, az(j) * 0.05, 0, 833) - 0.5)))], k * 3);
}
const to = new URL('./photos/range/', import.meta.url); mkdirSync(to, { recursive: true }); writeFileSync(new URL('normal.raw', to), A); writeFileSync(new URL('trace.raw', to), B);
say(`done: ${W} x ${H}, at most ${most.toFixed(1)} m, data ${(out.length / 1024).toFixed(0)} KB`);
