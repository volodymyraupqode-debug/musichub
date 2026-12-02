// The NoteEvent hand rule (ADR-0002 A42): Note → Staff → two-staff keyboard default → null.
import { describe, expect, it } from 'vitest';
import { bar, note, pitchStaff, rest, track } from '../test-support/builders.js';
import { resolveHand } from './note-event.js';

const quarter = (fields: Parameters<typeof note>[0]) => note(fields);

describe('resolveHand', () => {
  const grand = track('piano', [pitchStaff([bar([rest(1)])]), pitchStaff([bar([rest(1)])])]);

  it('a two-staff keyboard track: upper right, lower left', () => {
    expect(resolveHand(grand, 0, quarter({ pitch: 72 }))).toBe('right');
    expect(resolveHand(grand, 1, quarter({ pitch: 48 }))).toBe('left');
  });

  it('Note.hand wins, then Staff.hand', () => {
    expect(resolveHand(grand, 0, quarter({ pitch: 60, hand: 'left' }))).toBe('left');
    const staffHand = track('piano', [
      pitchStaff([bar([rest(1)])], { hand: 'left' }),
      pitchStaff([bar([rest(1)])]),
    ]);
    expect(resolveHand(staffHand, 0, quarter({ pitch: 60 }))).toBe('left');
  });

  it('no inference for a one-staff keyboard track or a non-keyboard track', () => {
    const single = track('synth', [pitchStaff([bar([rest(1)])])]);
    expect(resolveHand(single, 0, quarter({ pitch: 60 }))).toBeNull();
    const guitar = track('guitar', [pitchStaff([bar([rest(1)])]), pitchStaff([bar([rest(1)])])]);
    expect(resolveHand(guitar, 1, quarter({ pitch: 40 }))).toBeNull();
  });
});
