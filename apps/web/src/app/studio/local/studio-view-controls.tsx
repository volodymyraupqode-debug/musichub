import type { ScoreLayout } from '@musichub/music-engine';
import { zoomIn, zoomLabel, zoomOut, ZOOM_STEPS } from '@/lib/studio/view-state';

type Props = {
  disabled: boolean;
  layout: ScoreLayout;
  scale: number;
  onLayout(layout: ScoreLayout): void;
  onScale(scale: number): void;
  onFit(): void;
};

/**
 * Layout and zoom (Studio view mode): alphaTab 1.9.0's two layouts (page: systems wrapped to the
 * width; horizontal: one continuous line) and its display scale. Display only: no reload, no MIDI,
 * the position is kept.
 */
export function StudioViewControls(props: Props) {
  const min = Math.min(...ZOOM_STEPS);
  const max = Math.max(...ZOOM_STEPS);
  return (
    <section className="studio-panel studio-view" aria-label="View">
      <fieldset className="studio-row studio-fieldset" disabled={props.disabled}>
        <legend className="studio-label">Layout</legend>
        {(['page', 'horizontal'] as const).map((layout) => (
          <label key={layout} className="studio-check">
            <input
              type="radio"
              name="studio-layout"
              value={layout}
              data-testid={`layout-${layout}`}
              checked={props.layout === layout}
              onChange={() => props.onLayout(layout)}
            />
            <span>{layout === 'page' ? 'Page (fit to width)' : 'Horizontal (one line)'}</span>
          </label>
        ))}
      </fieldset>
      <div
        className="studio-row"
        role="group"
        aria-label="Zoom (current level shown between the buttons)"
      >
        <button
          type="button"
          className="studio-icon-button"
          aria-label="Zoom out"
          title="Zoom out"
          data-testid="zoom-out"
          disabled={props.disabled || props.scale <= min}
          onClick={() => props.onScale(zoomOut(props.scale))}
        >
          −
        </button>
        <span data-testid="zoom-level" className="studio-position-value">
          {zoomLabel(props.scale)}
        </span>
        <button
          type="button"
          className="studio-icon-button"
          aria-label="Zoom in"
          title="Zoom in"
          data-testid="zoom-in"
          disabled={props.disabled || props.scale >= max}
          onClick={() => props.onScale(zoomIn(props.scale))}
        >
          +
        </button>
        <button
          type="button"
          className="studio-text-button"
          data-testid="zoom-fit"
          disabled={props.disabled || (props.scale === 1 && props.layout === 'page')}
          onClick={props.onFit}
        >
          Fit to width
        </button>
      </div>
    </section>
  );
}
