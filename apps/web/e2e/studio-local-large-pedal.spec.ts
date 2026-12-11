import { expect, test } from '@playwright/test';
import { cursorX, expectPlaybackAdvances } from './support/playback-progress';

// Large-track regression for the sustain pedal (S3 audit F1; `docs/audits/
// 2026-12-10-s3-edit-loop-latency.md`): the `midiLoad` hook used to write its pedal result back
// with `splice(0, n, ...events)`, and Chromium refuses that many arguments above about 125 000, so
// the hook failed closed and the score could not be played. This opens a generated MusicXML piano
// score (1000 bars of four-note 16th chords, pedal down and up in every bar: about 196 000 MIDI
// events in the one track alphaTab writes) through `/studio/local`, which runs the production
// import, PlaybackController load and hook, and expects the load to succeed. Since ADR-0008 the
// load defers the Playback MIDI (the hook silences the Render MIDI) and the first Play builds it
// (Playback MIDI, pedal, player load through alphaTab's `loadMidiForScore`), so the test then
// presses Play and requires playback to advance, Pause and Play again (the prepared MIDI is
// reused). The times are recorded as annotations (browser evidence, one run, not a benchmark).
// The file is built here (own work, no fixture). Nothing is listened to. Playwright's Chromium,
// Firefox and WebKit builds, not Google Chrome, a Firefox release or Safari.

const BARS = 1000;

function pedalledPiano(bars: number): string {
  const steps = ['C', 'E', 'G', 'B'];
  const pedal = (type: 'start' | 'stop') =>
    `<direction placement="below"><direction-type><pedal type="${type}"/></direction-type></direction>`;
  const head =
    '<attributes><divisions>4</divisions><key><fifths>0</fifths></key>' +
    '<time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' +
    '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>' +
    '<per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction>';
  const measures: string[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const parts: string[] = [bar === 0 ? head : '', pedal('start')];
    for (let sixteenth = 0; sixteenth < 16; sixteenth++) {
      if (sixteenth === 15) parts.push(pedal('stop'));
      steps.forEach((step, index) =>
        parts.push(
          `<note>${index ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${4 + (sixteenth % 2)}</octave></pitch>` +
            '<duration>1</duration><type>16th</type></note>',
        ),
      );
    }
    measures.push(`<measure number="${bar + 1}">${parts.join('')}</measure>`);
  }
  return (
    '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>Large pedal</work-title></work>' +
    '<part-list><score-part id="P1"><part-name>Piano</part-name><score-instrument id="P1-I1">' +
    '<instrument-name>Piano</instrument-name></score-instrument><midi-instrument id="P1-I1">' +
    '<midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list>' +
    `<part id="P1">${measures.join('')}</part></score-partwise>`
  );
}

test('a pedalled piano score with about 196 000 MIDI events loads and plays', async ({ page }) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles({
    name: 'large-pedal.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: Buffer.from(pedalledPiano(BARS), 'utf8'),
  });
  const opened = Date.now();
  const status = page.getByTestId('viewer-status');
  await expect(status).not.toHaveAttribute('data-state', /idle|importing|loading/, {
    timeout: 200_000,
  });
  const loadMs = Date.now() - opened;
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(status).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('tracks').getByTestId('track-name')).toHaveText(['Piano']);

  // The first Play: the Playback MIDI (about 196 000 events, pedal) is built and loaded, then plays.
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const clock = page.getByTestId('clock-state');
  const startX = await cursorX(page);
  let pressed = Date.now();
  await play.click();
  await expect(clock).toHaveAttribute('data-state', 'playing', { timeout: 120_000 });
  const firstPlayMs = Date.now() - pressed;
  await expectPlaybackAdvances(page, startX);
  await expect(page.getByTestId('playback-alert')).toHaveCount(0);

  // A later Play reuses the prepared Playback MIDI.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(clock).toHaveAttribute('data-state', 'paused');
  pressed = Date.now();
  await play.click();
  await expect(clock).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  const laterPlayMs = Date.now() - pressed;
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(clock).toHaveAttribute('data-state', 'stopped');

  test
    .info()
    .annotations.push(
      { type: 'load-ms (file chosen → ready)', description: String(loadMs) },
      { type: 'first-play-ms (Play → clock playing)', description: String(firstPlayMs) },
      { type: 'later-play-ms (Play → clock playing)', description: String(laterPlayMs) },
    );
  console.log(
    `large-pedal ${test.info().project.name}: load ${loadMs} ms, first Play ${firstPlayMs} ms, later Play ${laterPlayMs} ms`,
  );
  expect(errors).toEqual([]);
});
