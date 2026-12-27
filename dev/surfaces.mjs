// Developer tool: makes the surfaces of the mountains. node dev/play.mjs --script=dev/surfaces.mjs
//   textures/alps-<k>.webp, alps-<k>-n.webp   LAYERS of js/world/expressway/alpsSurfaces.js: colour | normal x, y and height
//   textures/range-n.webp, range-t.webp       what dev/range.mjs left in dev/photos/range/
// The photos (Poly Haven and ambientCG, CC0, 1K: <id>_d.jpg, _n.jpg, _h.jpg) lie in dev/photos/reference/alps/ (ignored by git). ONLY=range makes the last two alone.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const IN = new URL('./photos/reference/alps/', import.meta.url), RAW = new URL('./photos/range/', import.meta.url), OUT = new URL('../textures/', import.meta.url);
/** id, mean colour it gets (sRGB 0..255), how much of its own saturation stays, how much of orange stays. */
const PHOTOS = [
  ['rock023', [150, 148, 142], 0.8, 0.8], ['marble_cliff_03', [140, 136, 128], 0.36, 0.5], ['rocky_terrain_02', [92, 96, 56], 0.78, 0.25], ['forrest_ground_01', [104, 106, 62], 0.85, 0.7],
  ['forest_leaves_02', [92, 76, 50], 0.75, 0.75], ['gray_rocks', [138, 134, 126], 0.45, 0.4], ['aerial_rocks_02', [104, 100, 78], 0.62, 0.5], ['rocks_ground_02', [104, 94, 78], 0.7, 0.8],
];
export default async (page) => {
  const save = async (name, expr, q) => { const url = await page.run(expr.replace('$URL', `X.toDataURL('image/webp', ${q})`)); const b = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(new URL(name, OUT), b); console.log(name, (b.length / 1024).toFixed(0), 'KB'); };
  const load = async (key, f) => page.run(`const m = new Image(); m.src = 'data:image/jpeg;base64,${readFileSync(new URL(f, IN)).toString('base64')}'; await m.decode(); const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, 1024, 1024); window.${key} = g.getImageData(0, 0, 1024, 1024); return 1`);
  await page.run(`window.X = document.createElement('canvas'); return 1`);
  if (process.env.ONLY !== 'range') for (const [k, [id, mean, sat, warm]] of PHOTOS.entries()) { if (process.env.ONLY && +process.env.ONLY !== k && process.env.ONLY !== 'rock') continue; if (process.env.ONLY === 'rock' && k > 1) continue;
    await load('C', `${id}_d.jpg`); await load('N', `${id}_n.jpg`); await load('T', `${id}_h.jpg`);
    await save(`alps-${k}.webp`, `const a = C.data, want = ${JSON.stringify(mean)}, sum = [0, 0, 0]; for (let i = 0; i < a.length; i += 4) { let [r, g, b] = [a[i], a[i + 1], a[i + 2]]; const l = 0.3 * r + 0.6 * g + 0.1 * b, s = r > g * 1.04 ? ${sat} * ${warm} : ${sat}; a[i] = l + (r - l) * s; a[i + 1] = l + (g - l) * s; a[i + 2] = l + (b - l) * s; sum[0] += a[i]; sum[1] += a[i + 1]; sum[2] += a[i + 2]; }
      const n = a.length / 4, k = want.map((w, j) => w / (sum[j] / n)); for (let i = 0; i < a.length; i += 4) for (let j = 0; j < 3; j++) { const v = a[i + j] * k[j]; a[i + j] = v > 200 ? 200 + (v - 200) * 0.6 : v; } X.width = X.height = 1024; X.getContext('2d').putImageData(C, 0, 0); return $URL`, 0.82);
    await save(`alps-${k}-n.webp`, `const a = N.data, t = T.data; let lo = 255, hi = 0; const hist = new Uint32Array(256); for (let i = 0; i < t.length; i += 4) hist[t[i]]++; let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c < 20000) lo = v; if (c < 1028000) hi = v; } for (let i = 0; i < a.length; i += 4) a[i + 2] = Math.max(0, Math.min(255, (t[i] - lo) / Math.max(1, hi - lo) * 255)); X.width = X.height = 1024; X.getContext('2d').putImageData(N, 0, 0); return $URL`, 0.84);
  }
  for (const [name, out] of [['normal', 'range-n'], ['trace', 'range-t']]) if (existsSync(new URL(`${name}.raw`, RAW))) {
    const raw = readFileSync(new URL(`${name}.raw`, RAW)), W = 1600, H = raw.length / 3 / W; await page.run(`window.R = ''; return 1`); const b = raw.toString('base64'); for (let i = 0; i < b.length; i += 900000) await page.run(`window.R += '${b.slice(i, i + 900000)}'; return 1`);
    await save(`${out}.webp`, `const s = atob(R), m = new ImageData(${W}, ${H}); for (let i = 0, j = 0; i < s.length; i += 3, j += 4) { m.data[j] = s.charCodeAt(i); m.data[j + 1] = s.charCodeAt(i + 1); m.data[j + 2] = s.charCodeAt(i + 2); m.data[j + 3] = 255; } X.width = ${W}; X.height = ${H}; X.getContext('2d').putImageData(m, 0, 0); return $URL`, 0.9);
  }
};
