import { describe, expect, it } from 'vitest';
import { formatPosition, statusMessage, type StatusInput } from './studio-status';

const input = (overrides: Partial<StatusInput>): StatusInput => ({
  status: 'idle',
  fileName: 'song.gp',
  trackCount: 2,
  playback: null,
  ...overrides,
});

describe('statusMessage', () => {
  it('invites the user to choose a file when nothing is open', () => {
    expect(statusMessage(input({ fileName: null }))).toBe(
      'No score open. Choose a score file or start a new composition.',
    );
  });

  it('uses one sentence for importing and loading, so opening is announced once', () => {
    const importing = statusMessage(input({ status: 'importing' }));
    expect(importing).toBe('Opening song.gp…');
    expect(statusMessage(input({ status: 'loading' }))).toBe(importing);
  });

  it('names the file and counts the tracks when ready', () => {
    expect(statusMessage(input({ status: 'ready' }))).toBe('song.gp is ready to play: 2 tracks.');
    expect(statusMessage(input({ status: 'ready', trackCount: 1 }))).toBe(
      'song.gp is ready to play: 1 track.',
    );
  });

  it('reports each settled playback state', () => {
    expect(statusMessage(input({ status: 'ready', playback: 'playing' }))).toBe('Playing song.gp.');
    expect(statusMessage(input({ status: 'ready', playback: 'paused' }))).toBe('Paused song.gp.');
    expect(statusMessage(input({ status: 'ready', playback: 'stopped' }))).toBe('Stopped song.gp.');
  });

  it('never says "Playing" while no sound comes; says it plainly instead', () => {
    expect(statusMessage(input({ status: 'ready', playback: 'playing', audio: 'stalled' }))).toBe(
      'No sound from song.gp.',
    );
    expect(statusMessage(input({ status: 'ready', playback: null, audio: 'stalled' }))).toBe(
      'No sound from song.gp.',
    );
    expect(statusMessage(input({ status: 'ready', audio: 'failed' }))).toBe(
      'song.gp could not start playing.',
    );
    // Starting is transient: the line keeps the last settled state until sound comes.
    expect(statusMessage(input({ status: 'ready', playback: 'paused', audio: 'starting' }))).toBe(
      'Paused song.gp.',
    );
    expect(statusMessage(input({ status: 'ready', playback: 'playing', audio: 'running' }))).toBe(
      'Playing song.gp.',
    );
  });

  it('does not repeat the error on failure (the Alert carries it)', () => {
    const text = statusMessage(input({ status: 'failed' }));
    expect(text).toBe('No score is ready to play.');
    expect(text).not.toMatch(/could not|error|fail/i);
  });

  it('never exposes the internal state names', () => {
    for (const status of ['idle', 'importing', 'loading', 'ready', 'failed'] as const) {
      expect(statusMessage(input({ status }))).not.toMatch(
        /^(idle|importing|loading|ready|failed)$/,
      );
    }
  });
});

describe('formatPosition', () => {
  it('formats whole seconds as m:ss', () => {
    expect(formatPosition(0)).toBe('0:00');
    expect(formatPosition(999)).toBe('0:00');
    expect(formatPosition(1000)).toBe('0:01');
    expect(formatPosition(61_500)).toBe('1:01');
    expect(formatPosition(600_000)).toBe('10:00');
  });

  it('never shows a negative position', () => {
    expect(formatPosition(-250)).toBe('0:00');
  });
});
