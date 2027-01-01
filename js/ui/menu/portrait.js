// DRIFTLINE menu portrait: a car without anything around it, in its own paint and parts. The photo comes from the hall a moment
// later (js/main.js photo()); until then the small ready-made picture stands in.
import { h } from '../dom.js';
import { drawMotif } from './motif.js';
import { PAINTS, cleanBuild } from '../../car/build.js';

/** @param {(p: { car: string, look: object }, canvas: HTMLCanvasElement) => boolean} [photo] draws it now (true) or when it is taken */
export function createPortrait(photo) {
  const el = h('canvas.portrait', { width: 1, height: 1, 'aria-hidden': 'true' });
  let shown = null;
  return {
    el,
    set(car, look) {
      const build = cleanBuild(car, look), key = `${car}${JSON.stringify(build)}`;
      if (key === shown) return;
      shown = key;
      if (!photo?.({ car, look: build }, el)) drawMotif(el, { car, name: build.livery ? 'car:livery' : 'car:plain', hex: PAINTS[build.paint].hex });
    },
  };
}
