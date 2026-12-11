import type { TrackMixState } from '@musichub/music-engine';
import { useState, type DragEvent } from 'react';

/** One track of the loaded document as the panel shows it. */
export type TrackRow = {
  id: string;
  name: string;
  /** e.g. "Keyboard, program 1" or "Percussion". */
  instrument: string;
  /** The controller's effective mix (`trackMix`); undefined before a document is ready. */
  mix: TrackMixState | undefined;
  /** Names of the other tracks on the same MIDI channels (P3, P4). */
  sharesWith: string[];
};

type Props = {
  rows: TrackRow[];
  hidden: readonly string[];
  selected: string | null;
  disabled: boolean;
  notice: string | null;
  onSelect(id: string): void;
  onToggleHidden(id: string): void;
  onShowAll(): void;
  onMove(id: string, target: number): void;
  onResetOrder(): void;
  onMute(id: string, mute: boolean): void;
  onSolo(id: string, solo: boolean): void;
  onVolume(id: string, volume: number): void;
};

/**
 * The track panel (Studio view mode). Display order and visibility change only what the score
 * shows (music-engine `setTrackView`); mute, solo and volume act on the track's playback channels
 * through the PlaybackController (`setTrackMix`), which reports the tracks that share them. States
 * are shown in words and with `aria-pressed`/`checked`, never by colour alone.
 */
export function StudioTracks(props: Props) {
  const { rows, hidden } = props;
  const [dragged, setDragged] = useState<string | null>(null);
  const shown = rows.filter((row) => !hidden.includes(row.id)).length;
  const drop = (event: DragEvent, target: number) => {
    if (!dragged) return;
    event.preventDefault();
    props.onMove(dragged, target);
    setDragged(null);
  };
  return (
    <section className="studio-panel studio-tracks" aria-labelledby="studio-tracks-heading">
      <div className="studio-panel-head">
        <h2 id="studio-tracks-heading" className="studio-panel-title">
          Tracks
        </h2>
        <p className="studio-hint" data-testid="tracks-summary">
          {shown} of {rows.length} shown
        </p>
      </div>
      <div className="studio-row">
        <button
          type="button"
          className="studio-text-button"
          disabled={props.disabled || shown === rows.length}
          onClick={props.onShowAll}
        >
          Show all tracks
        </button>
        <button
          type="button"
          className="studio-text-button"
          disabled={props.disabled}
          onClick={props.onResetOrder}
        >
          Score order
        </button>
      </div>
      {props.notice ? (
        <p className="studio-hint" role="status" data-testid="tracks-notice">
          {props.notice}
        </p>
      ) : null}
      <ol data-testid="tracks" aria-label="Tracks" className="studio-track-list">
        {rows.map((row, index) => {
          const isHidden = hidden.includes(row.id);
          const mix = row.mix;
          const playable = mix?.playable ?? false;
          const isSelected = props.selected === row.id;
          return (
            <li
              key={row.id}
              className="studio-track"
              data-track-id={row.id}
              data-hidden={isHidden ? 'true' : 'false'}
              data-selected={isSelected ? 'true' : 'false'}
              aria-current={isSelected ? 'true' : undefined}
              draggable={!props.disabled}
              onDragStart={(event) => {
                setDragged(row.id);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', row.id);
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (dragged) event.preventDefault();
              }}
              onDrop={(event) => drop(event, index)}
            >
              <div className="studio-track-head">
                <button
                  type="button"
                  className="studio-track-name"
                  data-testid="track-name"
                  aria-pressed={isSelected}
                  onClick={() => props.onSelect(row.id)}
                >
                  {row.name}
                </button>
                <span className="studio-hint studio-track-instrument">{row.instrument}</span>
              </div>
              <div className="studio-row">
                <label className="studio-check">
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    disabled={props.disabled}
                    onChange={() => props.onToggleHidden(row.id)}
                  />
                  <span>Show {row.name}</span>
                </label>
                <span className="studio-move">
                  <button
                    type="button"
                    className="studio-icon-button"
                    aria-label={`Move ${row.name} up`}
                    title={`Move ${row.name} up`}
                    disabled={props.disabled || index === 0}
                    onClick={() => props.onMove(row.id, index - 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="studio-icon-button"
                    aria-label={`Move ${row.name} down`}
                    title={`Move ${row.name} down`}
                    disabled={props.disabled || index === rows.length - 1}
                    onClick={() => props.onMove(row.id, index + 1)}
                  >
                    ↓
                  </button>
                </span>
              </div>
              {playable && mix ? (
                <div className="studio-row" role="group" aria-label={`${row.name} mixer`}>
                  <button
                    type="button"
                    className="studio-toggle"
                    aria-pressed={mix.mute}
                    disabled={props.disabled}
                    onClick={() => props.onMute(row.id, !mix.mute)}
                  >
                    {mix.mute ? 'Muted' : 'Mute'}
                  </button>
                  <button
                    type="button"
                    className="studio-toggle"
                    aria-pressed={mix.solo}
                    disabled={props.disabled}
                    onClick={() => props.onSolo(row.id, !mix.solo)}
                  >
                    {mix.solo ? 'Solo on' : 'Solo'}
                  </button>
                  <label className="studio-range">
                    <span>Volume</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(mix.volume * 100)}
                      disabled={props.disabled}
                      aria-label={`${row.name} volume`}
                      aria-valuetext={`${Math.round(mix.volume * 100)} %`}
                      onChange={(event) => props.onVolume(row.id, Number(event.target.value) / 100)}
                    />
                  </label>
                </div>
              ) : (
                <p className="studio-hint">
                  {mix ? 'Not played: no playback channel is left for it.' : null}
                </p>
              )}
              {row.sharesWith.length > 0 ? (
                <p className="studio-hint">
                  Shares its sound channel with {row.sharesWith.join(', ')}: mute, solo and volume
                  change them together.
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
