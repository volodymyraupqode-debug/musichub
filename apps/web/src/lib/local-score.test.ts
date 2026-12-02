import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DocumentIdSchema } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { describeDiagnostic, describeIssue, importLocalScore } from './local-score';

const FIXTURES = path.resolve(
  import.meta.dirname,
  '../../../../packages/music-engine/fixtures/import/musicxml',
);
const fixture = (file: string) => new Uint8Array(readFileSync(path.join(FIXTURES, file)));

describe('importLocalScore', () => {
  it('imports a MusicXML fixture as a new document with a UUIDv7 id', () => {
    const result = importLocalScore(fixture('mx09-multiple-parts.musicxml'));
    if (!result.ok) throw new Error(result.messages.join('\n'));
    expect(DocumentIdSchema.safeParse(result.document.id).success).toBe(true);
    expect(result.document.tracks.map((track) => track.name)).toEqual(['Flute', 'Cello']);
  });

  it('uses the injected document id source', () => {
    const id = '0195f2a4-7c3e-7a10-9b2d-00000000000a';
    const result = importLocalScore(fixture('mx09-multiple-parts.musicxml'), () => id);
    expect(result.ok && result.document.id).toBe(id);
  });

  it('gives each import a new document id', () => {
    const first = importLocalScore(fixture('mx09-multiple-parts.musicxml'));
    const second = importLocalScore(fixture('mx09-multiple-parts.musicxml'));
    expect(first.ok && second.ok && first.document.id !== second.document.id).toBe(true);
  });

  it('fails with readable messages for bytes that are no score', () => {
    const result = importLocalScore(new TextEncoder().encode('not a score'));
    expect(result.ok).toBe(false);
    expect(result.messages.length).toBeGreaterThan(0);
    expect(result.messages[0]).toMatch(/^error (unsupported-format|load-failed) /);
  });
});

describe('describeDiagnostic and describeIssue', () => {
  it('names severity, code, feature, a one-based bar and the detail', () => {
    expect(
      describeDiagnostic({
        code: 'playback-ignored',
        severity: 'warning',
        aspect: 'playback',
        feature: 'note.velocity',
        mhdIds: [],
        location: { bar: 2 },
        detail: 'velocity 90',
      }),
    ).toBe('warning playback-ignored note.velocity (bar 3): velocity 90');
    expect(
      describeDiagnostic({
        code: 'approximated',
        severity: 'info',
        aspect: 'all',
        feature: 'meta.title',
        mhdIds: [],
        detail: '',
      }),
    ).toBe('info approximated meta.title');
  });

  it('describes a validation issue by its path', () => {
    expect(
      describeIssue({
        code: 'timeline-unsupported',
        severity: 'error',
        path: ['masterBars', 4],
        message: 'Bar 5 opens the next repeat',
      }),
    ).toBe('error timeline-unsupported masterBars.4: Bar 5 opens the next repeat');
  });
});
