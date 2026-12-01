// The renderer boundary's alphaTab side (owner decision 1, ADR-0002 A30). Internal: the handle is
// a Render Score cast to an opaque type, and the Phase 1 renderer renders every track of it.
import type * as alphaTab from '@coderline/alphatab';
import type { RenderScore } from '../render/types.js';
import type { RenderScoreHandle, ScoreRenderer } from './controller-types.js';

export function renderScoreHandle(score: RenderScore): RenderScoreHandle {
  return score as unknown as RenderScoreHandle;
}

/** The alphaTab Score behind a handle made by `renderScoreHandle`. */
export function renderScoreOf(handle: RenderScoreHandle): alphaTab.model.Score {
  return handle as unknown as alphaTab.model.Score;
}

/** The part of `AlphaTabApi` the Phase 1 renderer uses. */
export type RenderTarget = {
  renderScore(score: alphaTab.model.Score, trackIndexes?: number[]): void;
};

/**
 * The Phase 1 renderer: renders every track of the Render Score (`trackIndexes` `[-1]`, alphaTab's
 * "all tracks"). Track visibility, layout and partial rendering belong to the later render
 * controller, which replaces this renderer behind the same `ScoreRenderer` boundary.
 */
export function allTracksRenderer(api: RenderTarget): ScoreRenderer {
  return {
    render: (request) => {
      api.renderScore(renderScoreOf(request.score), [-1]);
    },
  };
}
