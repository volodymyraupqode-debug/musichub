// MIDI of the Playback Score on the Render Score's time axis (ADR-0002 A7, A8.2). Internal.
import * as alphaTab from '@coderline/alphatab';
import type { PlaybackScore } from './types.js';

export type PlaybackMidi = {
  midi: alphaTab.midi.MidiFile;
  /** Tick shift the Playback Score needs on its own (before-beat grace notes). */
  naturalTickShift: number;
  /** Tick shift written into `midi`: the Render Score's, so both share one time axis. */
  tickShift: number;
  /** Channel → semitones, as the generator reports them (applied by the player, not the file). */
  transpositionPitches: Map<number, number>;
  /** Master bars and beats of the Playback MIDI, in playback order (unshifted ticks). */
  tickLookup: alphaTab.midi.MidiTickLookup;
};

/**
 * Generates the Playback Score's MIDI as `AlphaTabApiBase.loadMidiForScore` does for the rendered
 * Score (default handler, transposition pitches not applied to the file), but with the given tick
 * shift. alphaTab sets the player's `midiTickShift` from the Render Score after `midiLoad`, so the
 * Playback MIDI must use that shift (A8.2).
 */
export function generatePlaybackMidi(
  score: PlaybackScore,
  settings: alphaTab.Settings,
  tickShift?: number,
): PlaybackMidi {
  const midi = new alphaTab.midi.MidiFile();
  let natural = 0;
  class FixedShiftHandler extends alphaTab.midi.AlphaSynthMidiFileHandler {
    override addTickShift(shift: number): void {
      natural = shift;
      super.addTickShift(tickShift ?? shift);
    }
  }
  const generator = new alphaTab.midi.MidiFileGenerator(
    score,
    settings,
    new FixedShiftHandler(midi),
  );
  generator.applyTranspositionPitches = false;
  generator.generate();
  dropTempoAfterEnd(midi, endTick(generator.tickLookup, midi.tickShift));
  return {
    midi,
    naturalTickShift: natural,
    tickShift: midi.tickShift,
    transpositionPitches: new Map(generator.transpositionPitches),
    tickLookup: generator.tickLookup,
  };
}

/** The end of the score in MIDI ticks: the end of the last played master bar, shifted. */
export function endTick(lookup: alphaTab.midi.MidiTickLookup, tickShift: number): number {
  const last = lookup.masterBars[lookup.masterBars.length - 1];
  return (last?.end ?? 0) + tickShift;
}

/**
 * The score ends at `end` (MUSIC_ENGINE.md §3.5 *End of the score*). alphaTab 1.9.0 writes a tempo
 * change positioned past the real length of a pickup played last after the End of Track, and its
 * player then ends at that event: a silent tail. Such a change takes no effect, so it is removed;
 * every other event is kept.
 */
function dropTempoAfterEnd(midi: alphaTab.midi.MidiFile, end: number): void {
  for (const track of midi.tracks) {
    const kept = track.events.filter(
      (event) => !(event instanceof alphaTab.midi.TempoChangeEvent && event.tick >= end),
    );
    if (kept.length === track.events.length) continue;
    // Refill in place without spreading the events into arguments (a long track would exceed the
    // engine's argument limit; S3 audit F1).
    track.events.length = 0;
    for (const event of kept) track.events.push(event);
  }
}

/**
 * Turns a MIDI file into its silent placeholder (ADR-0008): only the tempo map, time signatures,
 * metronome ticks and the End of Track stay; every channel event (notes, controllers, programs,
 * bends, rests) goes. The placeholder keeps the player's time line — seeking, alphaTab's cursor
 * and the score end (`midiLoaded` `endTime`/`endTick`) work as with the full file — and sounds
 * nothing (A8.3: the Render Score's MIDI never plays). A tempo change at or after the End of Track
 * is dropped as `generatePlaybackMidi` drops it (MUSIC_ENGINE.md §3.5 *End of the score*).
 */
export function silenceMidiFile(midi: alphaTab.midi.MidiFile): void {
  let end = 0;
  for (const track of midi.tracks) {
    for (const event of track.events) {
      if (event instanceof alphaTab.midi.EndOfTrackEvent && event.tick > end) end = event.tick;
    }
  }
  let tempo = false; // the first tempo change always stays: the player needs one to seek
  for (const track of midi.tracks) {
    const kept = track.events.filter((event) => {
      if (event instanceof alphaTab.midi.TempoChangeEvent) {
        const keep = !tempo || event.tick < end;
        tempo = true;
        return keep;
      }
      return (
        event instanceof alphaTab.midi.EndOfTrackEvent ||
        event instanceof alphaTab.midi.TimeSignatureEvent ||
        event instanceof alphaTab.midi.AlphaTabMetronomeEvent
      );
    });
    // In place, without spreading the events into arguments (S3 audit F1).
    track.events.length = 0;
    for (const event of kept) track.events.push(event);
  }
}
