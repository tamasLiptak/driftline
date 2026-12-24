// Developer tool: the tests, side by side in several processes, with a short report: failures and a count, nothing else.
// Usage: node dev/check.mjs            every test file, about a minute (before a push)
//        node dev/check.mjs cabin look only test files whose name contains one of the words (after a small change)
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), words = process.argv.slice(2);
const files = readdirSync(new URL('../tests', import.meta.url)).filter((f) => f.endsWith('.test.mjs') && (!words.length || words.some((w) => f.includes(w))));
if (!files.length) { console.error(`no test file matches ${words.join(', ')}`); process.exit(1); }

// Four at most: some tests hold a time limit and would fail on a crowded computer.
const parts = Math.min(4, availableParallelism(), files.length), start = Date.now();
const run = (list) => new Promise((done) => {
  const node = spawn(process.execPath, ['--test', '--test-reporter=spec', ...list.map((f) => `tests/${f}`)], { cwd: root });
  let text = '';
  node.stdout.on('data', (d) => { text += d; });
  node.stderr.on('data', (d) => { text += d; });
  node.on('close', (code) => done({ code, text }));
});
const results = await Promise.all(Array.from({ length: parts }, (_, i) => run(files.filter((_, k) => k % parts === i))));

const count = (what) => results.reduce((n, r) => n + Number(r.text.match(new RegExp(`^ℹ ${what} (\\d+)`, 'm'))?.[1] ?? 0), 0);
let bad = false;
for (const { code, text } of results) {
  if (code === 0) continue;
  bad = true;
  const at = text.indexOf('✖ failing tests:');
  console.log((at < 0 ? text.slice(-3000) : text.slice(at)).split('\n').slice(0, 80).join('\n'));
}
console.log(`${files.length} files: ${count('pass')} passed, ${count('fail')} failed, ${Math.round((Date.now() - start) / 1000)} s`);
process.exitCode = bad ? 1 : 0;
