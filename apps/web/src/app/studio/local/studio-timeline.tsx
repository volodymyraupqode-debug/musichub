import { useState, type RefObject } from 'react';
import type { Navigation } from '@/lib/studio/navigation';
import { formatTime } from '@/lib/studio/navigation';
import type { LoopDraft } from '@/lib/studio/view-state';

type Props = {
  ready: boolean;
  navigation: Navigation | null;
  /** Live position nodes, written by the viewer's clock reader (never through React state). */
  clockRef: RefObject<HTMLSpanElement | null>;
  barRef: RefObject<HTMLSpanElement | null>;
  seekRef: RefObject<HTMLInputElement | null>;
  positionLabelId: string;
  loop: LoopDraft;
  onSeekPreview(ms: number): void;
  onSeekCommit(ms: number): void;
  onGoToBar(index: number): void;
  onStart(): void;
};

/**
 * Position and navigation (Studio view mode); the loop markers are drawn on the seek track. Bars, times and the duration are
 * music-model's timeline (no second timing engine); the position comes from the PlaybackClock.
 * When the timeline cannot describe what plays (`navigation.available` false), only the position
 * and Back to start are offered, with the reason.
 */
export function StudioTimeline({ clockRef, barRef, seekRef, ...props }: Props) {
  const nav = props.navigation?.available ? props.navigation : null;
  const bars = nav?.bars ?? [];
  const disabled = !props.ready || !nav;
  const markerAt = (index: number | null, edge: 'start' | 'end') => {
    const bar = index === null ? undefined : bars[index];
    if (!bar || !nav || nav.durationMs <= 0) return null;
    const ms = edge === 'start' ? bar.startMs : (bars[bar.index + 1]?.startMs ?? nav.durationMs);
    return `${Math.min(100, (ms / nav.durationMs) * 100)}%`;
  };
  const a = markerAt(props.loop.start, 'start');
  const b = markerAt(props.loop.end, 'end');
  const commit = (input: HTMLInputElement) => props.onSeekCommit(Number(input.value));
  const [goTo, setGoTo] = useState(1);
  return (
    <section className="studio-panel studio-timeline" aria-label="Position">
      <p className="studio-position">
        <span id={props.positionLabelId}>Playback position</span>{' '}
        {/* role="timer": off by default as a live region, so the updates are not announced. */}
        <span
          ref={clockRef}
          role="timer"
          aria-labelledby={props.positionLabelId}
          data-testid="clock-state"
          data-state="stopped"
          className="studio-position-value"
        >
          0:00
        </span>
        {' / '}
        <span data-testid="duration" className="studio-position-value">
          {nav ? formatTime(nav.durationMs) : '–'}
        </span>
        {' · '}
        <span ref={barRef} data-testid="current-bar">
          {nav ? bars[0]?.label : ''}
        </span>
      </p>
      {props.navigation && !props.navigation.available ? (
        <p className="studio-hint" data-testid="navigation-unavailable">
          {props.navigation.reason}
        </p>
      ) : null}
      <div className="studio-seek">
        <input
          ref={seekRef}
          type="range"
          data-testid="seek"
          aria-label="Seek"
          min={0}
          max={Math.max(1, Math.round(nav?.durationMs ?? 1))}
          step={100}
          defaultValue={0}
          disabled={disabled}
          onChange={(event) => props.onSeekPreview(Number(event.target.value))}
          onPointerUp={(event) => commit(event.currentTarget)}
          onKeyUp={(event) => commit(event.currentTarget)}
        />
        {/* Loop markers on the seek track (decorative: the selects below carry the values). */}
        {a ? (
          <span
            className="studio-marker"
            data-testid="loop-marker-a"
            style={{ left: a }}
            aria-hidden="true"
          >
            A
          </span>
        ) : null}
        {b ? (
          <span
            className="studio-marker"
            data-testid="loop-marker-b"
            style={{ left: b }}
            aria-hidden="true"
          >
            B
          </span>
        ) : null}
      </div>
      <div className="studio-row">
        <button
          type="button"
          className="studio-text-button"
          data-testid="back-to-start"
          disabled={!props.ready}
          onClick={props.onStart}
        >
          Back to start
        </button>
        {/* A number in playing order, not a list: a long score would need thousands of options
            (rendering them delayed the ready state; S3 browser benchmark). */}
        <form
          className="studio-row"
          onSubmit={(event) => {
            event.preventDefault();
            const target = bars[goTo - 1];
            if (target) props.onGoToBar(target.index);
          }}
        >
          <label className="studio-select">
            <span>Go to bar (playing order)</span>
            <input
              type="number"
              data-testid="go-to-bar"
              min={1}
              max={Math.max(1, bars.length)}
              value={goTo}
              disabled={disabled}
              onChange={(event) =>
                setGoTo(Math.max(1, Math.round(Number(event.target.value) || 1)))
              }
            />
          </label>
          <span className="studio-hint" data-testid="go-to-bar-target">
            {bars[goTo - 1]
              ? `${bars[goTo - 1]?.label} at ${formatTime(bars[goTo - 1]?.startMs ?? 0)}`
              : nav
                ? `Bars 1–${bars.length}`
                : ''}
          </span>
          <button
            type="submit"
            className="studio-text-button"
            data-testid="go-to-bar-go"
            disabled={disabled || !bars[goTo - 1]}
          >
            Go
          </button>
        </form>
      </div>
    </section>
  );
}

type LoopProps = {
  ready: boolean;
  navigation: Navigation | null;
  loop: LoopDraft;
  loopMessage: string | null;
  onLoopPoint(point: 'start' | 'end', index: number | null): void;
  onLoopHere(point: 'start' | 'end'): void;
  onLoopEnabled(enabled: boolean): void;
  onLoopClear(): void;
};

/**
 * The A-B loop (Studio view mode): A at the start of a played bar, B at the end of one; the
 * controller validates and plays it (alphaTab's playback range with looping). Invalid or
 * incomplete ranges are explained and never leave an earlier loop playing.
 */
export function StudioLoop(props: LoopProps) {
  const nav = props.navigation?.available ? props.navigation : null;
  const bars = nav?.bars ?? [];
  const disabled = !props.ready || !nav;
  return (
    <section className="studio-panel" aria-label="A-B loop">
      <p className="studio-hint">Bars are counted in playing order (repeats count again).</p>
      <fieldset className="studio-loop" disabled={disabled}>
        <legend>A-B loop</legend>
        <div className="studio-row">
          {(['start', 'end'] as const).map((point) => (
            <span key={point} className="studio-row">
              <label className="studio-select">
                <span>
                  {point === 'start' ? 'A: from the start of bar' : 'B: to the end of bar'}
                </span>
                <input
                  type="number"
                  data-testid={point === 'start' ? 'loop-a' : 'loop-b'}
                  min={1}
                  max={Math.max(1, bars.length)}
                  placeholder="–"
                  value={props.loop[point] === null ? '' : String((props.loop[point] ?? 0) + 1)}
                  onChange={(event) =>
                    props.onLoopPoint(
                      point,
                      event.target.value === '' ? null : Math.round(Number(event.target.value)) - 1,
                    )
                  }
                />
              </label>
              <span
                className="studio-hint"
                data-testid={`${point === 'start' ? 'loop-a' : 'loop-b'}-label`}
              >
                {props.loop[point] === null
                  ? 'not set'
                  : (bars[props.loop[point] ?? -1]?.label ?? 'outside the score')}
              </span>
              <button
                type="button"
                className="studio-text-button"
                onClick={() => props.onLoopHere(point)}
              >
                {point === 'start' ? 'A at current bar' : 'B at current bar'}
              </button>
            </span>
          ))}
        </div>
        <div className="studio-row">
          <label className="studio-check">
            <input
              type="checkbox"
              data-testid="loop-enabled"
              checked={props.loop.enabled}
              onChange={(event) => props.onLoopEnabled(event.target.checked)}
            />
            <span>Loop {props.loop.enabled ? 'on' : 'off'}</span>
          </label>
          <button
            type="button"
            className="studio-text-button"
            data-testid="loop-clear"
            onClick={props.onLoopClear}
          >
            Clear loop
          </button>
        </div>
        {props.loopMessage ? (
          <p className="studio-hint" role="status" data-testid="loop-message">
            {props.loopMessage}
          </p>
        ) : null}
      </fieldset>
    </section>
  );
}
