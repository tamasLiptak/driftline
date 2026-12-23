// Import this first (before any dynamic import of game modules): `three` and `three/addons/` resolve to the vendored copies,
// as in index.html.
import { registerHooks } from 'node:module';

const VENDOR = new URL('../../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    if (specifier.startsWith('three/addons/')) return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
