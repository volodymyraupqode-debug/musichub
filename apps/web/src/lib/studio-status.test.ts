import { describe, expect, it } from 'vitest';
import type { PlaybackClockState } from '@musichub/music-model';
import {
  formatPosition,
  statusMessage,
  trackerCommitted,
  trackerPlayRequested,
  trackerPoll,
  trackerReplaced,
  type SettledPlayback,
  type StatusInput,
  type TransportTracker,
} from './studio-status';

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

describe('the transport state the status line shows (F-2)', () => {
  /** Feeds clock readings through the tracker; returns what the line shows after each. */
  function run(
    start: TransportTracker,
    steps: (
      | { clock: PlaybackClockState; ready?: boolean }
      | { play: true }
      | { commit: PlaybackClockState }
      | { replace: true }
    )[],
  ) {
    let tracker = start;
    let shown: SettledPlayback | null = null;
    const seen: (SettledPlayback | null)[] = [];
    for (const step of steps) {
      if ('play' in step) tracker = trackerPlayRequested(tracker);
      else if ('replace' in step) {
        tracker = trackerReplaced(tracker);
        shown = null; // resetView clears the settled state
      } else if ('commit' in step) {
        tracker = trackerCommitted(step.commit);
        shown = null; // the viewer clears the settled state when it shows a new score
      } else {
        const result = trackerPoll(tracker, step.clock, step.ready ?? true);
        tracker = result.tracker;
        if (result.show !== undefined) shown = result.show;
      }
      seen.push(shown);
    }
    return seen;
  }

  it('initial load: ready to play until Play; then playing, paused, stopped', () => {
    expect(
      run(trackerCommitted('stopped'), [
        { clock: 'stopped' },
        { play: true },
        { clock: 'waiting' },
        { clock: 'playing' },
        { clock: 'paused' },
        { clock: 'stopped' },
      ]),
    ).toEqual([null, null, null, 'playing', 'paused', 'stopped']);
  });

  it("a replacement right after Stop: the previous score's late stop does not reach the new score", () => {
    // The trace of F-2: committed while the clock still read the old `playing`, then `stopped`.
    expect(run(trackerCommitted('playing'), [{ clock: 'playing' }, { clock: 'stopped' }])).toEqual([
      null,
      null,
    ]);
  });

  it('the end of the score after Play is shown (the player stopped by itself)', () => {
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'playing' },
        { clock: 'stopped' },
      ]),
    ).toEqual([null, 'playing', 'stopped']);
  });

  it('Play while the clock still reads a stale `playing`: the next reading is taken as a change', () => {
    expect(run(trackerCommitted('playing'), [{ play: true }, { clock: 'playing' }])).toEqual([
      null,
      'playing',
    ]);
  });

  it('repeated opens: every commit starts over, whatever the previous score showed', () => {
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'playing' },
        { commit: 'playing' }, // replacement while playing
        { clock: 'stopped' }, // the load stopped the player
        { play: true },
        { clock: 'playing' },
        { clock: 'stopped' },
        { commit: 'stopped' }, // another replacement after Stop
        { clock: 'stopped' },
      ]),
    ).toEqual([null, 'playing', null, null, null, 'playing', 'stopped', null, null]);
  });

  it('a restored score (failed replacement) is ready to play, not "Stopped"', () => {
    // The restore reloads the committed score and stops its transport; it is a commit.
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'playing' },
        { commit: 'paused' },
        { clock: 'stopped' },
      ]),
    ).toEqual([null, 'playing', null, null]);
  });

  it('not ready: a change is remembered but not shown', () => {
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'playing', ready: false },
        { clock: 'playing' },
      ]),
    ).toEqual([null, null, null]);
  });

  it('the F-2 window: Stop, then a replacement; a poll before React commits the new status shows nothing', () => {
    // Firefox: the Stop reaches the clock after the view was reset for the new file but while
    // `ready` still read true (the effect that clears it runs after React's commit).
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'playing' },
        { replace: true }, // resetView for the new file
        { clock: 'stopped', ready: true }, // the old score's Stop, polled in the window
        { commit: 'stopped' },
        { clock: 'stopped' },
      ]),
    ).toEqual([null, 'playing', null, null, null, null]);
  });

  it('Play that never sounds, then Stop: the line stays "ready to play" (nothing played)', () => {
    // studio-local-audio.spec.ts: audio blocked, the clock only goes `waiting`, then Stop.
    expect(
      run(trackerCommitted('stopped'), [
        { play: true },
        { clock: 'stopped' },
        { clock: 'waiting' },
        { clock: 'stopped' },
      ]),
    ).toEqual([null, null, null, null]);
  });

  it('Play announces "Playing" with no "Stopped" before it (each settled state once)', () => {
    // studio-local-a11y.spec.ts: the announced sequence is exactly Playing, Paused, Stopped.
    const shown = run(trackerCommitted('stopped'), [
      { play: true },
      { clock: 'stopped' },
      { clock: 'waiting' },
      { clock: 'playing' },
      { clock: 'paused' },
      { clock: 'stopped' },
    ]);
    const announced = shown.filter((s, i) => s !== null && s !== shown[i - 1]);
    expect(announced).toEqual(['playing', 'paused', 'stopped']);
  });

  it("the load's own stop arriving just after Play is not announced; Playing comes first", () => {
    // Firefox: the new score's clock reads a post-load `paused` at the commit; the player's
    // `stopped` for the load reaches it only after the user pressed Play.
    const shown = run(trackerCommitted('paused'), [
      { play: true },
      { clock: 'stopped' }, // the load's stop, polled after Play
      { clock: 'waiting' }, // this Play's attempt starts
      { clock: 'playing' },
      { clock: 'paused' },
    ]);
    expect(shown).toEqual([null, null, null, 'playing', 'paused']);
  });

  it('Play whose first position comes before the next poll (no `waiting` read) is still shown', () => {
    expect(run(trackerCommitted('stopped'), [{ play: true }, { clock: 'playing' }])).toEqual([
      null,
      'playing',
    ]);
  });

  it('Pause pressed before the attempt started (startup window): nothing is announced', () => {
    // The controller cancels the start; the clock keeps its previous state.
    expect(run(trackerCommitted('stopped'), [{ play: true }, { clock: 'stopped' }])).toEqual([
      null,
      null,
    ]);
  });
});
