// DRIFTLINE garage motifs: small pictures of cars, rims and parts, cut out of a few sheets (textures/menu/motif-*.webp, made by
// dev/motifs.mjs). Painted things lie there in the lightest and the darkest colour; every other one is worked out from both, so
// the pictures wear the player's own paint.
import { CAR_IDS, PAINTS, WHEELS, WHEEL_COLORS, BODY_SLOTS, INTAKES, SUSPENSIONS, TIRES, FINISHES, bodyParts } from '../../car/build.js';

export const CELL = Object.freeze({ w: 256, h: 160 }), COLUMNS = 6;
export const LIGHT = PAINTS.findIndex((p) => p.id === 'pearl'), DARK = PAINTS.findIndex((p) => p.id === 'midnight');
const both = (name) => [`${name}:light`, `${name}:dark`];
/** What lies on the sheet of a car, in order. */
export const carCells = (id) => ['car:plain', 'car:livery', ...BODY_SLOTS.flatMap((slot) => bodyParts(slot, id).map((v) => `${slot}:${v}`))].flatMap(both).concat('rim:stock');
/** What lies on the sheet all cars share. */
export const partCells = () => [...WHEELS.filter((w) => w !== 'stock').flatMap((w) => WHEEL_COLORS.map((_, i) => `rim:${w}:${i}`)), ...FINISHES.flatMap((f) => both(`finish:${f}`)),
  'turbo', ...INTAKES.map((v) => `intake:${v}`), ...SUSPENSIONS.map((v) => `suspension:${v}`), ...TIRES.map((v) => `tires:${v}`)];

/** 0..255 as stored -> light, and back. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const STORED = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const c = i / 4096; return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); });
const channels = (hex) => [1, 3, 5].map((i) => LINEAR[parseInt(hex.slice(i, i + 2), 16)]);
/** Colour the picture in `light` (pixels, changed in place) as if it wore `hex`. */
export function tint(light, dark, hex) {
  const a = channels(PAINTS[DARK].hex), b = channels(PAINTS[LIGHT].hex), share = channels(hex).map((c, k) => (c - a[k]) / (b[k] - a[k]));
  for (let i = 0; i < light.length; i += 4) for (let k = 0; k < 3; k++) {
    const d = LINEAR[dark[i + k]], v = d + (LINEAR[light[i + k]] - d) * share[k];
    light[i + k] = STORED[Math.round(Math.min(1, Math.max(0, v)) * 4096)];
  }
  return light;
}

const sheets = new Map();
/** A sheet, fetched once; null when there is none. */
function sheetOf(id) {
  if (!sheets.has(id)) sheets.set(id, (async () => { const r = await fetch(`textures/menu/motif-${id}.webp`); return r.ok ? createImageBitmap(await r.blob()) : null; })().catch((e) => { console.warn('motif', id, e); return null; }));
  return sheets.get(id);
}
/** Fetch what the garage of a car needs, before it is opened. */
export const prepareMotifs = () => { for (const id of [...CAR_IDS, 'parts']) sheetOf(id); };

/** Draw a cut-out with a thin light edge, so that dark things stand out from a dark page. */
export function lift(g, source, x, y, w, h, edge) {
  g.save();
  g.shadowColor = 'rgb(226 232 255 / 0.9)'; g.shadowBlur = edge;
  g.drawImage(source, x, y, w, h);
  g.restore();
  g.drawImage(source, x, y, w, h);
}
const ROOM = 8; // around a cell, for the edge
/** A piece of a car: it ends softly where the picture ends. */
const PIECE = /^(wing|front|bonnet|exhaust):/;
function soften(g, w, h) {
  g.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[w, 0], [0, h]]) {
    const f = g.createLinearGradient(0, 0, x, y); f.addColorStop(0, 'transparent'); f.addColorStop(0.16, '#000'); f.addColorStop(0.84, '#000'); f.addColorStop(1, 'transparent');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
  }
  g.globalCompositeOperation = 'source-over';
}

/** A pool of light on the ground, behind the picture of a car. */
function shineUnder(g, hex, w, h) {
  g.save();
  g.translate(w / 2, h * 0.74); g.scale(1, 0.3);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.5); f.addColorStop(0, hex); f.addColorStop(0.55, `${hex}cc`); f.addColorStop(1, `${hex}00`);
  g.fillStyle = f; g.fillRect(-w / 2, -w / 2, w, w);
  g.restore();
}

let pad = null;
/**
 * Draw a motif on a canvas (it gets the size of a cell and a little room around it). Nothing happens when it shows that one already.
 * @param {HTMLCanvasElement} canvas
 * @param {{ car?: string, name: string, hex?: string, under?: string, lit?: boolean }} m car: from the sheet of this car, else from the shared one; hex: paint of a
 *   painted thing; under: colour of the light under the car, lit: it is on
 */
export async function drawMotif(canvas, { car = null, name, hex = null, under = null, lit = false }) {
  const key = `${car}|${name}|${hex}|${lit && under}`;
  if (canvas._motif === key) return;
  canvas._motif = key;
  const sheet = await sheetOf(car ?? 'parts');
  if (!sheet || canvas._motif !== key) return;
  const names = car ? carCells(car) : partCells(), { w, h } = CELL;
  const cut = (g, n) => { const i = names.indexOf(n); g.clearRect(0, 0, w, h); g.drawImage(sheet, i % COLUMNS * w, Math.floor(i / COLUMNS) * h, w, h, 0, 0, w, h); };
  pad ??= new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (hex) {
    cut(pad, `${name}:dark`); const dark = pad.getImageData(0, 0, w, h).data;
    cut(pad, `${name}:light`); const light = pad.getImageData(0, 0, w, h);
    tint(light.data, dark, hex);
    pad.putImageData(light, 0, 0);
  } else cut(pad, name);
  if (PIECE.test(name)) soften(pad, w, h);
  canvas.width = w + 2 * ROOM; canvas.height = h + 2 * ROOM;
  if (lit) shineUnder(canvas.getContext('2d'), under, canvas.width, canvas.height);
  lift(canvas.getContext('2d'), pad.canvas, ROOM, ROOM, w, h, 5);
}
