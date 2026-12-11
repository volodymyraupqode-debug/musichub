import { Button } from '@musichub/ui';
import { SPEEDS, speedLabel } from '@/lib/studio/view-state';

type Props = {
  ready: boolean;
  hintId: string;
  speed: number;
  masterVolume: number;
  metronome: boolean;
  countIn: boolean;
  onPlay(): void;
  onPause(): void;
  onStop(): void;
  onSpeed(speed: number): void;
  onMasterVolume(volume: number): void;
  onMetronome(on: boolean): void;
  onCountIn(on: boolean): void;
};

/**
 * Transport and session playback options (Studio view mode). Every control calls the
 * PlaybackController; nothing here keeps its own playback state. Speed, metronome and count-in are
 * alphaTab's own features (the controller passes them to the player); count-in is one bar of the
 * current time signature at the current tempo and does not move the score position.
 */
export function StudioTransport(props: Props) {
  const disabled = !props.ready;
  const describedBy = props.ready ? undefined : props.hintId;
  return (
    <section className="studio-panel studio-transport" aria-label="Playback">
      {/* The shared Button (@musichub/ui): Play is the primary action. Native buttons in a labelled
          group: Tab reaches each enabled one, Enter and Space activate it. */}
      <div
        role="group"
        aria-label="Playback controls"
        aria-describedby={describedBy}
        className="studio-transport-controls"
      >
        <Button size="sm" disabled={disabled} onClick={props.onPlay}>
          Play
        </Button>
        <Button variant="secondary" size="sm" disabled={disabled} onClick={props.onPause}>
          Pause
        </Button>
        <Button variant="secondary" size="sm" disabled={disabled} onClick={props.onStop}>
          Stop
        </Button>
      </div>
      <div
        className="studio-row"
        role="group"
        aria-label="Playback options"
        aria-describedby={describedBy}
      >
        <label className="studio-select">
          <span>Speed</span>
          <select
            data-testid="speed"
            value={String(props.speed)}
            disabled={disabled}
            onChange={(event) => props.onSpeed(Number(event.target.value))}
          >
            {SPEEDS.map((speed) => (
              <option key={speed} value={String(speed)}>
                {speedLabel(speed)}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-range">
          <span>Volume</span>
          <input
            type="range"
            data-testid="master-volume"
            min={0}
            max={100}
            step={1}
            value={Math.round(props.masterVolume * 100)}
            disabled={disabled}
            aria-valuetext={`${Math.round(props.masterVolume * 100)} %`}
            onChange={(event) => props.onMasterVolume(Number(event.target.value) / 100)}
          />
        </label>
        <label className="studio-check">
          <input
            type="checkbox"
            data-testid="metronome"
            checked={props.metronome}
            disabled={disabled}
            onChange={(event) => props.onMetronome(event.target.checked)}
          />
          <span>Metronome</span>
        </label>
        <label className="studio-check">
          <input
            type="checkbox"
            data-testid="count-in"
            checked={props.countIn}
            disabled={disabled}
            onChange={(event) => props.onCountIn(event.target.checked)}
          />
          <span>Count-in (one bar)</span>
        </label>
      </div>
    </section>
  );
}
