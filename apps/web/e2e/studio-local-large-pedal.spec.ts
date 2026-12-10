import { expect, test } from '@playwright/test';

// Large-track regression for the sustain pedal (S3 audit F1; `docs/audits/
// 2026-12-10-s3-edit-loop-latency.md`): the `midiLoad` hook used to write its pedal result back
// with `splice(0, n, ...events)`, and Chromium refuses that many arguments above about 125 000, so
// the hook failed closed and the score could not be played. This opens a generated MusicXML piano
// score (1000 bars of four-note 16th chords, pedal down and up in every bar: about 196 000 MIDI
// events in the one track alphaTab writes) through `/studio/local`, which runs the production
// import, PlaybackController load and hook, and expects the load to succeed. The file is built
// here (own work, no fixture). It checks loading only: nothing is played or listened to.
// Playwright's Chromium, Firefox and WebKit builds, not Google Chrome, a Firefox release or Safari.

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

test('a pedalled piano score with about 196 000 MIDI events loads for playback', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/studio/local');
  await page.getByTestId('file-input').setInputFiles({
    name: 'large-pedal.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: Buffer.from(pedalledPiano(BARS), 'utf8'),
  });
  const status = page.getByTestId('viewer-status');
  await expect(status).not.toHaveAttribute('data-state', /idle|importing|loading/, {
    timeout: 200_000,
  });
  await expect(page.getByTestId('viewer-error')).toHaveCount(0);
  await expect(status).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('tracks').getByRole('listitem')).toHaveText(['Piano']);
  expect(errors).toEqual([]);
});
