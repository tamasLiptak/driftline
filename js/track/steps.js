// Long builds in steps: a build is a generator that yields wherever it may be interrupted. Run in one go it is an ordinary function;
// behind a loading note the page gets its turn in between, so that it never hangs. A yielded text says what comes next.

/** @template T @param {Generator<string|undefined, T>} build @returns {T} */
export function atOnce(build) {
  for (;;) { const step = build.next(); if (step.done) return step.value; }
}

const turn = () => globalThis.scheduler?.yield?.() ?? new Promise((done) => setTimeout(done, 0));

/**
 * @template T @param {Generator<string|undefined, T>} build
 * @param {{ ms?: number, say?: (text: string) => void }} [o] ms: work at one stretch; say: gets the texts
 * @returns {Promise<T>}
 */
export async function inSteps(build, { ms = 40, say } = {}) {
  let since = performance.now();
  for (;;) {
    const step = build.next(); if (step.done) return step.value;
    if (step.value) say?.(step.value);
    if (performance.now() - since > ms) { await turn(); since = performance.now(); }
  }
}
