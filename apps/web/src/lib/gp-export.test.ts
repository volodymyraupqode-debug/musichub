import type { Diagnostic } from '@musichub/music-engine';
import { describe, expect, it } from 'vitest';
import { exportFileName, exportSummary, gpFileName } from './gp-export';

const diagnostic = (severity: Diagnostic['severity'], detail: string): Diagnostic => ({
  code: 'unsupported',
  severity,
  aspect: 'export',
  feature: 'track.slurs',
  mhdIds: [],
  detail,
});

describe('gpFileName', () => {
  it('uses the document title with a .gp extension', () => {
    expect(gpFileName('Guitar and piano', 'x.musicxml')).toBe('Guitar and piano.gp');
  });

  it('replaces characters that are unsafe in file names and collapses whitespace', () => {
    expect(gpFileName('AC/DC: "Live"  at <Home>?', null)).toBe('AC-DC- -Live- at -Home--.gp');
    expect(gpFileName('a\u0000b\tc', null)).toBe('a-b-c.gp');
    expect(gpFileName('../../etc/passwd', null)).toBe('etc-passwd.gp');
  });

  it('falls back to the opened file name without its extension, then to "score"', () => {
    expect(gpFileName('   ', 'my song.musicxml')).toBe('my song.gp');
    expect(gpFileName(undefined, null)).toBe('score.gp');
    expect(gpFileName('...', '.hidden')).toBe('score.gp');
  });

  it('keeps names short', () => {
    expect(gpFileName('x'.repeat(300), null)).toBe(`${'x'.repeat(100)}.gp`);
  });
});

describe('exportSummary', () => {
  it('success without warnings: a success message, info diagnostics not listed', () => {
    expect(
      exportSummary({ ok: true, diagnostics: [diagnostic('info', 'colour')] }, 'a.gp'),
    ).toEqual({ variant: 'success', title: 'Downloaded a.gp.', reasons: [] });
  });

  it('success with warnings: counts them and lists each distinct reason once', () => {
    const summary = exportSummary(
      {
        ok: true,
        diagnostics: [
          diagnostic('warning', 'Track "Piano" is left out'),
          diagnostic('warning', 'The slur is left out'),
          diagnostic('warning', 'The slur is left out'),
        ],
      },
      'a.gp',
    );
    expect(summary).toEqual({
      variant: 'warning',
      title: 'Downloaded a.gp with 3 warnings: some content is not in the file.',
      reasons: ['Track "Piano" is left out', 'The slur is left out (2 times)'],
    });
  });

  it('failure: danger, errors first, then the warnings that explain them', () => {
    const summary = exportSummary(
      {
        ok: false,
        diagnostics: [
          diagnostic('warning', 'Track "Flute" is left out'),
          diagnostic('error', 'No track'),
        ],
      },
      'a.gp',
    );
    expect(summary).toEqual({
      variant: 'danger',
      title: 'The Guitar Pro file could not be written.',
      reasons: ['No track', 'Track "Flute" is left out'],
    });
  });
});

describe('alphaTex download', () => {
  it('names the file with the .atex extension, by the same rules', () => {
    expect(exportFileName('Guitar and piano', 'x.gp', 'atex')).toBe('Guitar and piano.atex');
    expect(exportFileName('AC/DC', null, 'atex')).toBe('AC-DC.atex');
    expect(exportFileName(undefined, 'song.musicxml', 'atex')).toBe('song.atex');
    expect(exportFileName(undefined, null, 'atex')).toBe('score.atex');
    expect(exportFileName('x'.repeat(300), null, 'atex')).toBe(`${'x'.repeat(100)}.atex`);
  });

  it('names the alphaTex format in a failure', () => {
    expect(
      exportSummary(
        { ok: false, diagnostics: [diagnostic('error', 'Bar 2 has ending 9')] },
        'a.atex',
        'atex',
      ),
    ).toEqual({
      variant: 'danger',
      title: 'The alphaTex file could not be written.',
      reasons: ['Bar 2 has ending 9'],
    });
  });

  it('lists the warnings of a written alphaTex file', () => {
    expect(
      exportSummary(
        { ok: true, diagnostics: [diagnostic('warning', 'spelling')] },
        'a.atex',
        'atex',
      ),
    ).toEqual({
      variant: 'warning',
      title: 'Downloaded a.atex with 1 warning: some content is not in the file.',
      reasons: ['spelling'],
    });
  });
});
