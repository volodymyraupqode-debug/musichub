// Test support: headless rendering with alphaTab's ScoreRenderer and its SVG engine in Node.
// This is Node evidence only that alphaTab lays out and draws the Render Score without an error
// event. It is not browser verification: no browser, render worker, fonts or visual check.
// Not part of the build.
import * as alphaTab from '@coderline/alphatab';

export type HeadlessRender = {
  /** SVG parts produced by the renderer, in order. */
  parts: string[];
  /** Error messages of the renderer's `error` event. */
  errors: string[];
  /** Distinct model objects that received bounds. */
  masterBars: number;
  beats: Set<alphaTab.model.Beat>;
  notes: Set<alphaTab.model.Note>;
};

export function renderHeadless(score: alphaTab.model.Score, width = 1300): HeadlessRender {
  const settings = new alphaTab.Settings();
  settings.core.engine = 'svg';
  settings.core.enableLazyLoading = false;
  settings.core.includeNoteBounds = true;
  settings.core.logLevel = alphaTab.LogLevel.None;
  const renderer = new alphaTab.rendering.ScoreRenderer(settings);
  renderer.width = width;
  const parts: string[] = [];
  const errors: string[] = [];
  renderer.partialRenderFinished.on((result) => {
    if (typeof result.renderResult === 'string') parts.push(result.renderResult);
  });
  renderer.error.on((error) => errors.push(error.message));
  renderer.renderScore(
    score,
    score.tracks.map((track) => track.index),
  );
  const masterBars = new Set<object>();
  const beats = new Set<alphaTab.model.Beat>();
  const notes = new Set<alphaTab.model.Note>();
  for (const system of renderer.boundsLookup?.staffSystems ?? []) {
    for (const masterBar of system.bars) {
      masterBars.add(masterBar);
      for (const bar of masterBar.bars) {
        for (const beat of bar.beats) {
          if (beat.beat.isEmpty) continue;
          beats.add(beat.beat);
          for (const note of beat.notes ?? []) notes.add(note.note);
        }
      }
    }
  }
  return { parts, errors, masterBars: masterBars.size, beats, notes };
}
