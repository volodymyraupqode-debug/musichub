// Checks whether the Next.js build in `.next` contains the Studio test hooks (MUSIC_ENGINE.md §3.4b
// *Studio*): the player-load failure seam and the S3 benchmark bridge. They are compiled in only
// when the app is built with NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1.
//
//   node scripts/check-test-hooks.mjs absent    # a production build: none of the names may appear
//   node scripts/check-test-hooks.mjs present   # the Playwright build: every name must appear
//
// Scans the client and server output (`.next/static`, `.next/server`), not the build cache.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const NAMES = ['__MUSICHUB_TEST_LOADS__', '__MUSICHUB_PERF__', '__musichubPerf'];
const ROOTS = ['.next/static', '.next/server'];
const expect = process.argv[2];
if (expect !== 'absent' && expect !== 'present') {
  console.error('usage: check-test-hooks.mjs absent|present');
  process.exit(2);
}

async function* files(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (/\.(js|mjs|cjs|html|json)$/.test(entry.name)) yield full;
  }
}

const found = new Map(NAMES.map((name) => [name, []]));
let scanned = 0;
for (const root of ROOTS) {
  for await (const file of files(path.resolve(root))) {
    scanned++;
    const text = await readFile(file, 'utf8');
    for (const name of NAMES) if (text.includes(name)) found.get(name).push(file);
  }
}
if (scanned === 0) {
  console.error('No build output in .next: run `next build` first.');
  process.exit(2);
}

const present = NAMES.filter((name) => found.get(name).length > 0);
if (expect === 'absent' && present.length > 0) {
  console.error('Test hooks found in a build that must not contain them:');
  for (const name of present) console.error(`  ${name}: ${found.get(name).slice(0, 3).join(', ')}`);
  console.error('Build without NEXT_PUBLIC_MUSICHUB_TEST_HOOKS for production.');
  process.exit(1);
}
if (expect === 'present' && present.length !== NAMES.length) {
  const missing = NAMES.filter((name) => !present.includes(name));
  console.error(`The build lacks the Studio test hooks (${missing.join(', ')}).`);
  console.error(
    'The Playwright suite needs a test build: NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1 pnpm test:e2e',
  );
  process.exit(1);
}
console.log(`test hooks ${expect} (${scanned} files scanned)`);
