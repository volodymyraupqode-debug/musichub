import type { Diagnostic, PlaybackAudioStatus } from '@musichub/music-engine';
import { describe, expect, it } from 'vitest';
import { loadFailureMessage, playbackProblem } from './playback-problem';

const diagnostic = (code: Diagnostic['code']): Diagnostic => ({
  code,
  severity: 'error',
  aspect: 'playback',
  feature: 'player.audio',
  mhdIds: [],
  detail: 'engine detail text that must not reach the user',
});
const status = (
  state: PlaybackAudioStatus['state'],
  code: Diagnostic['code'] | null = null,
): PlaybackAudioStatus => ({ state, attempt: 1, diagnostic: code ? diagnostic(code) : null });

describe('playbackProblem', () => {
  it('reports nothing while idle, starting or running', () => {
    for (const state of ['idle', 'starting', 'running'] as const) {
      expect(playbackProblem(status(state))).toBeNull();
    }
  });

  it('no sound after Play: a polite warning that names both causes and the next step', () => {
    const problem = playbackProblem(status('stalled', 'audio-not-started'));
    expect(problem).toMatchObject({ variant: 'warning', title: 'No sound yet' });
    expect(problem?.message).toContain('working audio output');
    expect(problem?.message).toContain('may play sound');
    expect(problem?.message).toContain('press Play to try again');
    // It never claims that a device is missing: the engine cannot know that.
    expect(problem?.message).not.toMatch(/no (audio )?device|missing/i);
  });

  it('sound stopped during playback: a warning with the next step', () => {
    expect(playbackProblem(status('stalled', 'audio-interrupted'))).toMatchObject({
      variant: 'warning',
      title: 'The sound stopped',
    });
  });

  it('the player refused: a danger Alert', () => {
    expect(playbackProblem(status('failed', 'player-failed'))).toMatchObject({
      variant: 'danger',
      title: 'Playback could not start',
    });
  });

  it('the Playback MIDI could not be built at Play (ADR-0008): a danger Alert asking to press Play again', () => {
    expect(playbackProblem(status('failed', 'playback-failed'))).toMatchObject({
      variant: 'danger',
      title: 'Playback could not start',
      message: expect.stringContaining('Press Play to try again') as unknown,
    });
  });

  it('never shows the engine detail text', () => {
    for (const [state, code] of [
      ['stalled', 'audio-not-started'],
      ['stalled', 'audio-interrupted'],
      ['failed', 'player-failed'],
    ] as const) {
      expect(JSON.stringify(playbackProblem(status(state, code)))).not.toContain('engine detail');
    }
  });
});

describe('loadFailureMessage', () => {
  it('explains a player that could not be prepared, with the next step', () => {
    expect(loadFailureMessage('player-failed')).toContain('Reload the page');
  });

  it('keeps the reason code for the other failures', () => {
    expect(loadFailureMessage('invalid-document')).toBe(
      'The score could not be loaded (invalid-document).',
    );
  });
});
