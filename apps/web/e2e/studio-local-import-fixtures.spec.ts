import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { loopWholeScore } from './support/endless-playback';
import { waitForScoreSettled } from './support/score-settled';

// E1 fixture coverage (owner decision 2026-12-17, ADR-0002 A58): the E1 list — the 14 legally usable
// MusicXML import fixtures (`packages/music-engine/fixtures/import/musicxml`, SOURCES.md) and the 4
// MHD v1 fixtures (`packages/music-model/fixtures/v1`) — opens through the Studio's file input,
// renders and plays in Playwright Chromium, Firefox and WebKit. Import correctness itself (the MHD
// each MusicXML file becomes) is pinned by the Node golden tests (`fixtures/import/expected/*.json`);
// the expected track names come from those goldens and from the MHD fixtures themselves.
// Bar 1 is looped before Play so that a short score cannot end before Pause (support helper).
// Playwright engines only: not Google Chrome, a Firefox release or Safari, and nothing is listened
// to — the external E1 runs remain a separate gate.
const IMPORT = path.resolve(import.meta.dirname, '../../../packages/music-engine/fixtures/import');
const MHD = path.resolve(import.meta.dirname, '../../../packages/music-model/fixtures/v1');
const FIXTURES = [
  'mx01-notes-rests.musicxml',
  'mx02-meter-key.musicxml',
  'mx03-ties-tuplets.musicxml',
  'mx04-voices-staves.musicxml',
  'mx05-tempo-dynamics.musicxml',
  'mx06-articulations.musicxml',
  'mx07-repeats-navigation.musicxml',
  'mx08-guitar-tab.musicxml',
  'mx09-multiple-parts.musicxml',
  'mx10-grace-notes.musicxml',
  'mx11-percussion.musicxml',
  'mx12-transposing.musicxml',
  'mx13-lyrics-slur.musicxml',
  'mx14-compressed.mxl',
];

type Expected = { document: { tracks: { name: string }[] } };
const MHD_FIXTURES = [
  'band-repeats.mhd.json',
  'guitar-basic.mhd.json',
  'notation-semantics.mhd.json',
  'piano-grand-staff.mhd.json',
];

/** The fixture's path and the track names it must show. */
function fixture(file: string): { file: string; tracks: string[] } {
  if (file.endsWith('.mhd.json')) {
    const doc = JSON.parse(readFileSync(path.join(MHD, file), 'utf8')) as Expected['document'];
    return { file: path.join(MHD, file), tracks: doc.tracks.map((track) => track.name) };
  }
  const name = file.replace(/\.(musicxml|mxl)$/, '');
  const golden = JSON.parse(
    readFileSync(path.join(IMPORT, 'expected', `${name}.json`), 'utf8'),
  ) as Expected;
  return {
    file: path.join(IMPORT, 'musicxml', file),
    tracks: golden.document.tracks.map((track) => track.name),
  };
}

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

for (const file of [...FIXTURES, ...MHD_FIXTURES]) {
  test(`${file}: opens, renders and plays`, async ({ page }) => {
    // Known defect D-2 (docs/audits/2026-12-16-phase1-closure-decision-package.md §15): alphaTab
    // 1.9.0's browser render worker throws on a slur whose end it links before its start (cross-
    // staff and cross-voice slurs of this fixture), so nothing is drawn — while the Studio still
    // reports "ready" (D-3). Expected to fail until the owner decides the fix; Playwright then
    // reports this marker as an unexpected pass, so the fix cannot go unnoticed.
    test.fail(
      file === 'notation-semantics.mhd.json',
      'D-2: alphaTab render worker fails on backward-order slurs',
    );
    const errors = collectErrors(page);
    const { file: source, tracks } = fixture(file);
    await page.goto('/studio/local');
    await page.getByLabel('Score file').setInputFiles(source);
    const status = page.getByTestId('viewer-status');
    await expect(status).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect(status).toHaveText(
      `${file} is ready to play: ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}.`,
    );
    await expect(page.getByTestId('viewer-error')).toHaveCount(0);
    await expect(page.getByTestId('track-name')).toHaveText(tracks);
    // Rendered: notation drawn in the score container.
    const score = page.getByTestId('score');
    // Shorter than the test's own timeout, so a missing render fails as an assertion (D-2's marker).
    await expect(score.locator('svg').first()).toBeVisible({ timeout: 20_000 });
    // alphaTab adds the rendered parts in steps: wait until notation is drawn, not just started.
    await expect
      .poll(async () => score.locator('svg path, svg text').count(), { timeout: 15_000 })
      .toBeGreaterThan(10);
    await waitForScoreSettled(page);

    // Played: the audio clock moves; Pause holds; Stop returns to the start.
    await loopWholeScore(page, 1);
    const clock = page.getByTestId('clock-state');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(clock).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
    await expect
      .poll(async () => Number(await clock.getAttribute('data-ms')), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(clock).toHaveAttribute('data-state', 'paused');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(clock).toHaveAttribute('data-state', 'stopped');
    expect(errors()).toEqual([]);
  });
}
