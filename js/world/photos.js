// Photo surfaces (textures/, CC0, see textures/CREDITS.md). photo() hands out a texture at once: it shows a drawn
// stand-in until the picture has arrived, and keeps it if the picture never does. The textures are shared by every
// world and live as long as the page; disposing one only frees its GPU copy, the next frame uploads it again.
import * as THREE from 'three';

/** Files and metres covered by one repeat [along u, along v]. `foliage` is an atlas, see FOLIAGE. */
export const PHOTOS = {
  cedarBark: { url: 'cedar-bark.webp', normal: 'cedar-bark-n.webp', size: [1, 2] },
  bark: { url: 'bark.webp', normal: 'bark-n.webp', size: [1.8, 1.8] },
  bamboo: { url: 'bamboo.webp', size: [0.33, 1] }, // eight canes side by side, three joints high
  mossRock: { url: 'moss-rock.webp', normal: 'moss-rock-n.webp', size: [3, 3] },
  rock: { url: 'rock.webp', normal: 'rock-n.webp', size: [2, 2] },
  stoneWall: { url: 'stone-wall.webp', normal: 'stone-wall-n.webp', size: [1.9, 1.9] },
  litter: { url: 'litter.webp', size: [3, 3] },
  grass: { url: 'grass.webp', size: [2, 2] },
  roof: { url: 'roof.webp', normal: 'roof-n.webp', size: [1.5, 1.5] },
  asphalt: { url: 'asphalt.webp', normal: 'asphalt-n.webp', size: [4, 4] },        // normal: x, y and roughness in blue
  asphaltOld: { url: 'asphalt-old.webp', normal: 'asphalt-old-n.webp', size: [3, 3] },
  concrete: { url: 'concrete.webp', normal: 'concrete-n.webp', size: [3, 3] },
  concreteRough: { url: 'concrete-r.webp', size: [3, 3], data: true },
  plaster: { url: 'plaster.webp', normal: 'plaster-n.webp', size: [2, 2] },
  shutter: { url: 'shutter.webp', normal: 'shutter-n.webp', size: [2, 2] },
  // The port (js/world/port/surfaces.js); normal: x, y and roughness in blue.
  container: { url: 'container.webp', normal: 'container-n.webp', size: [1.94, 1.94] },
  corrugated: { url: 'corrugated.webp', normal: 'corrugated-n.webp', size: [1.8, 1.8] },
  paintedSteel: { url: 'painted-steel.webp', normal: 'painted-steel-n.webp', size: [2.2, 2.2] },
  brick: { url: 'brick.webp', normal: 'brick-n.webp', size: [1.5, 1.5] },
  // Cabin materials (js/car/interiorTextures.js): grey with a mean of 200/255, tinted by the material; normal: x, y and roughness in blue.
  leather: { url: 'leather.webp', normal: 'leather-n.webp', size: [0.3, 0.3] },
  suede: { url: 'suede.webp', normal: 'suede-n.webp', size: [0.28, 0.28] },
  cloth: { url: 'cloth.webp', normal: 'cloth-n.webp', size: [0.28, 0.28] },
  carpet: { url: 'carpet.webp', normal: 'carpet-n.webp', size: [0.6, 0.6] },
  // The driver's arms (js/car/arm.js), drawn by dev/hands/: which surface where, and the relief with how open a place is to the light in blue.
  glove: { url: 'glove-m.webp', normal: 'glove-n.webp', atlas: true, data: true },
  sleeve: { url: 'sleeve-m.webp', normal: 'sleeve-n.webp', atlas: true, data: true },
  foliage: { url: 'foliage.webp', atlas: true },
  foliageAlpha: { url: 'foliage-a.webp', atlas: true, data: true },
  // Plants of the mountains (dev/conifers.mjs): CONIFERS, and whole firs for the far forest (js/world/expressway/alps.js).
  conifers: { url: 'conifers.webp', atlas: true },
  conifersAlpha: { url: 'conifers-a.webp', atlas: true, data: true },
  firs: { url: 'firs.webp', atlas: true, data: true },
};

/** Cells of the foliage atlas, 4 x 2, first row at the top (dev/textures.js draws them in this order). */
export const FOLIAGE = ['broadleaf', 'maple', 'cedar', 'cherry', 'bamboo', 'fern', 'grass', 'bush'];
/** The same of the second atlas, `conifers`. */
export const CONIFERS = ['fir', 'firB', 'pine', 'sprig', 'frond', 'tuft', 'tuftDry', 'tuftB'];
/** Corner [u, v] of a cell (bottom left); a cell is 1/4 wide and 1/2 high. */
export function foliageCell(name) {
  const i = CONIFERS.includes(name) ? CONIFERS.indexOf(name) : FOLIAGE.indexOf(name);
  if (i < 0) throw new Error(`no foliage cell ${name}`);
  return [(i % 4) / 4, i < 4 ? 0.5 : 0];
}

/** @param {string} url file name in textures/ -> a decoded image */
export async function loadImage(url) {
  const img = new Image();
  img.src = new URL(`../../textures/${url}`, import.meta.url).href;
  await img.decode();
  return img;
}

/**
 * The page uses one store (the exports below); tests make their own.
 * @param {(url: string) => Promise<object>} load
 */
export function createPhotoStore(load = loadImage) {
  const textures = new Map(), pictures = new Map();
  let all = null, waited = 0;
  const put = (t, img) => {
    t.dispose(); // the size changes, so the GPU copy must be made anew
    t.image = img;
    t.needsUpdate = true;
  };
  return {
    /** Fetch every picture once. Resolves to the keys that arrived in full; never rejects. */
    loadPhotos() {
      all ??= Promise.all(Object.entries(PHOTOS).map(async ([key, p]) => {
        const got = await Promise.all([[key, p.url], [`${key}:n`, p.normal]].map(async ([id, url]) => {
          if (!url) return true;
          try {
            const img = await load(url);
            pictures.set(id, img);
            if (textures.has(id)) put(textures.get(id), img);
            return true;
          } catch { return false; } // the stand-in stays
        }));
        return got.every(Boolean) ? key : null;
      })).then((keys) => new Set(keys.filter(Boolean)));
      return all;
    },
    /**
     * @param {string} key of PHOTOS
     * @param {{ normal?: boolean, standIn: () => object }} o standIn draws the picture used until the photo is there
     * @returns {THREE.Texture}
     */
    photo(key, { normal = false, standIn }) {
      const p = PHOTOS[key], id = normal ? `${key}:n` : key;
      if (!p || (normal && !p.normal)) throw new Error(`no photo ${id}`);
      let t = textures.get(id);
      if (t) return t;
      t = new THREE.Texture(pictures.get(id) ?? standIn());
      t.wrapS = t.wrapT = p.atlas ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      t.colorSpace = normal || p.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.anisotropy = p.atlas ? 2 : 4;
      t.needsUpdate = true;
      textures.set(id, t);
      return t;
    },
    /** The decoded picture of a key (`key:n` its normal map), or undefined while it is not there. */
    picture: (id) => pictures.get(id),
    /** Resolves when all pictures are there or have failed, at the latest after maxMs. Waits in vain only once per length: a request that hangs does not hold up every start. */
    photosReady(maxMs) {
      if (maxMs <= waited) return Promise.resolve();
      let timer;
      return Promise.race([this.loadPhotos(), new Promise((r) => { timer = setTimeout(() => { waited = maxMs; r(); }, maxMs); })]).then(() => clearTimeout(timer));
    },
  };
}

const page = createPhotoStore();
export const loadPhotos = () => page.loadPhotos();
export const photo = (key, o) => page.photo(key, o);
export const picture = (id) => page.picture(id);
export const photosReady = (maxMs) => page.photosReady(maxMs);

/** Stand-in of one colour, 2 x 2 px. */
export function flatStandIn(css) {
  return () => {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    const g = c.getContext('2d');
    g.fillStyle = css; g.fillRect(0, 0, 2, 2);
    return c;
  };
}
/** Stand-in of the packed asphalt normal map: flat, rough. */
export const flatPacked = flatStandIn('#8080e6');
/** Stand-in of a normal map: flat. */
export const flatNormal = flatStandIn('#8080ff');

const TONE = { broadleaf: [80, 38, 26], maple: [12, 62, 30], cedar: [96, 28, 19], cherry: [342, 60, 84], bamboo: [78, 40, 34], fern: [92, 40, 24], grass: [70, 36, 32], bush: [84, 36, 20] };
/** Drawn foliage atlas, a rough version of the photo one; `alpha` gives the matching coverage. */
export function foliageStandIn(alpha) {
  return () => {
    const S = 128, c = document.createElement('canvas');
    c.width = S * 4; c.height = S * 2;
    const g = c.getContext('2d');
    FOLIAGE.forEach((name, i) => {
      const x = (i % 4) * S, y = Math.floor(i / 4) * S, [h, s, l] = TONE[name];
      g.fillStyle = alpha ? '#000' : `hsl(${h},${s}%,${l}%)`;
      g.fillRect(x, y, S, S);
      let r = 7 + i * 31;
      const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let k = 0; k < 150; k++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * S * 0.4;
        g.fillStyle = alpha ? '#fff' : `hsl(${h},${s}%,${l * (0.7 + rnd() * 0.6)}%)`;
        g.beginPath(); g.ellipse(x + S / 2 + Math.cos(a) * d, y + S * 0.55 + Math.sin(a) * d, 6, 3, rnd() * 6, 0, 7); g.fill();
      }
    });
    return c;
  };
}
