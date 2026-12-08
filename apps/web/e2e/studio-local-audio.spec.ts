import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { allowAudio, blockAudio } from './support/audio-control';
import { cursorX, expectPlaybackAdvances } from './support/playback-progress';
import { waitForScoreSettled } from './support/score-settled';

// Playback that cannot produce sound, and recovery (MUSIC_ENGINE.md §5 *Audio start*; the
// engine's `audio` state and its stable diagnostics). The failures are controlled in the page:
// `blockAudio` holds every AudioContext suspended with a `resume()` that never settles (what
// Playwright's Firefox does on Linux without a sound server); a 404 for the SoundFont; a browser
// without AudioContext. Playwright's Chromium, Firefox and WebKit only (not Google Chrome, a
// Firefox release or Safari); the working-audio parts use the machine's audio output, or the CI
// job's PulseAudio null sink.
const LONG = path.resolve(import.meta.dirname, 'fixtures/attribution-12-bars.musicxml');
const LONG_FILE = 'attribution-12-bars.musicxml';
/** The engine's start deadline (AUDIO_START_TIMEOUT_MS, 5 s) plus a margin for the UI update. */
const AFTER_START_DEADLINE = { timeout: 10_000 };

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

async function open(page: Page) {
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(LONG);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  });
  await waitForScoreSettled(page);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('no sound after Play: no "Playing", a warning after the start deadline; allowing audio and Play again recovers', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await blockAudio(page);
  await open(page);
  const clock = page.getByTestId('clock-state');
  const line = page.getByTestId('viewer-status');
  const alert = page.getByTestId('playback-alert');

  await button(page, 'Play').click();
  await expect(clock).toHaveAttribute('data-state', 'waiting');
  await expect(alert).toHaveCount(0); // still within the start deadline
  await expect(alert).toBeVisible(AFTER_START_DEADLINE);
  await expect(alert).toHaveAttribute('data-code', 'audio-not-started');
  await expect(alert).toHaveAttribute('role', 'status');
  await expect(alert).toContainText('No sound yet');
  await expect(line).toHaveText(`No sound from ${LONG_FILE}.`);
  // Nothing pretends to play: the clock waits at 0 and never reported `playing`.
  await expect(clock).toHaveAttribute('data-state', 'waiting');
  await expect(clock).toHaveAttribute('data-ms', '0');

  // The person fixes the audio output, then presses Play again (the warning says so).
  await allowAudio(page);
  const start = await cursorX(page);
  await button(page, 'Play').click();
  await expectPlaybackAdvances(page, start);
  await expect(alert).toHaveCount(0);
  await expect(line).toHaveText(`Playing ${LONG_FILE}.`);

  await button(page, 'Pause').click();
  await expect(clock).toHaveAttribute('data-state', 'paused');
  await expect(line).toHaveText(`Paused ${LONG_FILE}.`);
  await button(page, 'Play').click();
  await expect(clock).toHaveAttribute('data-state', 'playing');
  await button(page, 'Stop').click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');
  await expect(line).toHaveText(`Stopped ${LONG_FILE}.`);
  expect(errors()).toEqual([]);
});

test('Stop while no sound has come clears the warning; the next Play starts a new attempt', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await blockAudio(page);
  await open(page);
  const alert = page.getByTestId('playback-alert');
  await button(page, 'Play').click();
  await expect(alert).toBeVisible(AFTER_START_DEADLINE);
  await button(page, 'Stop').click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByTestId('clock-state')).toHaveAttribute('data-state', 'stopped');
  // Nothing ever played, so the line goes back to the ready sentence (not "Stopped").
  await expect(page.getByTestId('viewer-status')).toHaveText(
    `${LONG_FILE} is ready to play: 1 track.`,
  );

  await allowAudio(page);
  const start = await cursorX(page);
  await button(page, 'Play').click();
  await expectPlaybackAdvances(page, start);
  await expect(alert).toHaveCount(0);
  await button(page, 'Stop').click();
  expect(errors()).toEqual([]);
});

test('the player cannot be prepared (its SoundFont does not load): a danger Alert, Play stays disabled', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.route('**/alphatab/1.9.0/soundfont/sonivox.sf2', (route) =>
    route.fulfill({ status: 404, body: 'not found' }),
  );
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(LONG);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed', {
    timeout: 30_000,
  });
  const error = page.getByTestId('viewer-error');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(error).toHaveText(
    'Playback is not available: the player could not be prepared (its sound bank or the score’s MIDI did not load). Reload the page to try again.',
  );
  await expect(button(page, 'Play')).toBeDisabled();
  // Only the failed request and alphaTab's own logging of the SoundFont failure.
  expect(
    errors().filter(
      (line) =>
        !line.includes('404') &&
        !line.includes('[AlphaTab][AlphaSynth] Could not load soundfont') &&
        !line.includes('[AlphaTab][API] An unexpected error occurred'),
    ),
  ).toEqual([]);
});

test('a browser without Web Audio: playback is reported as not available, without engine text', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const scope = window as unknown as Record<string, unknown>;
    delete scope['AudioContext'];
    delete scope['webkitAudioContext'];
  });
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles(LONG);
  await expect(page.getByTestId('viewer-status')).toHaveAttribute('data-state', 'failed');
  await expect(page.getByTestId('viewer-error')).toHaveText(
    'Playback is not available in this browser: its audio engine could not be created.',
  );
  await expect(button(page, 'Play')).toBeDisabled();
  expect(errors()).toEqual([]);
});
