// Headless rendering smoke test: alphaTab's ScoreRenderer with its SVG engine, in Node.
// NODE/HEADLESS EVIDENCE ONLY. It shows that alphaTab 1.9.0 lays out and draws every Render Score
// without an error event and gives bounds to every beat and note. It is not browser verification:
// no browser, no render worker, no fonts, no visual comparison (MUSIC_ENGINE.md §4.2,
// COVERAGE.md "Render Score").
import { describe, expect, it } from 'vitest';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { renderHeadless } from '../test-support/render-svg.js';
import { toAlphaTab } from './to-alphatab.js';

describe.each(RENDER_INPUTS)('headless SVG render (Node, not a browser): $name', ({ load }) => {
  it('renders without errors and draws every master bar, beat and note', () => {
    const result = toAlphaTab(load());
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const rendered = renderHeadless(result.score);
    expect(rendered.errors).toEqual([]);
    expect(rendered.parts.length).toBeGreaterThan(0);
    expect(rendered.parts.every((part) => part.includes('<svg'))).toBe(true);
    expect(rendered.masterBars).toBe(result.score.masterBars.length);
    let beats = 0;
    let notes = 0;
    for (const track of result.score.tracks) {
      for (const staff of track.staves) {
        for (const bar of staff.bars) {
          for (const voice of bar.voices) {
            for (const beat of voice.beats) {
              if (beat.isEmpty) continue;
              beats++;
              notes += beat.notes.length;
            }
          }
        }
      }
    }
    expect(rendered.beats.size).toBe(beats);
    expect(rendered.notes.size).toBe(notes);
  });
});
