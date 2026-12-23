// Import this first (before any dynamic import of game modules): `three` resolves to the vendored copy, as in index.html.
import { registerHooks } from 'node:module';

const VENDOR = new URL('../../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
