// The committed Guitar Pro 3–5 import fixtures (`fixtures/import/guitar-pro/`, SOURCES.md): one
// original two-track piece written in each format by `writeGp3To5`. Regenerate after an intended
// change with `UPDATE_GP_FIXTURES=1 pnpm --filter @musichub/music-engine exec vitest run src/import/gp3to5.test.ts`.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { writeGp3To5, type Gp3To5Song, type Gp3To5Version } from './gp3to5-file.js';

export const GUITAR_PRO_FIXTURES = path.resolve(
  import.meta.dirname,
  '../../fixtures/import/guitar-pro',
);

const FILES: { file: string; version: Gp3To5Version }[] = [
  { file: 'two-tracks.gp3', version: '3.00' },
  { file: 'two-tracks.gp4', version: '4.06' },
  { file: 'two-tracks.gp5', version: '5.10' },
];

function piece(version: Gp3To5Version): Gp3To5Song {
  const bar = (string: number, frets: number[], tempo?: number) =>
    frets.map((fret, i) => ({ string, fret, ...(i === 0 && tempo ? { tempo } : {}) }));
  return {
    version,
    title: `MusicHub two tracks (Guitar Pro ${version.slice(0, 1)})`,
    tempo: 100,
    ...(version.startsWith('5') ? { tempoName: 'Andante' } : {}),
    tracks: [
      {
        name: 'Guitar',
        program: 25,
        tuning: [64, 59, 55, 50, 45, 40],
        bars: [
          bar(2, [1, 3, 5, 3]),
          bar(1, [0, 3, 1, 0]),
          bar(2, [5, 3, 1, 3], 140),
          bar(2, [1, 1, 3, 1]),
        ],
      },
      {
        name: 'Bass',
        program: 33,
        tuning: [43, 38, 33, 28],
        bars: [
          bar(3, [3, 3, 3, 3]),
          bar(4, [1, 1, 3, 3]),
          bar(3, [0, 0, 3, 3]),
          bar(3, [3, 3, 3, 3]),
        ],
      },
    ],
  };
}

export function gp3To5Fixtures(): { file: string; bytes: Uint8Array }[] {
  const fixtures = FILES.map(({ file, version }) => ({
    file,
    bytes: writeGp3To5(piece(version)),
  }));
  if (process.env.UPDATE_GP_FIXTURES === '1') {
    mkdirSync(GUITAR_PRO_FIXTURES, { recursive: true });
    for (const { file, bytes } of fixtures) {
      writeFileSync(path.join(GUITAR_PRO_FIXTURES, file), bytes);
    }
  }
  return fixtures;
}
