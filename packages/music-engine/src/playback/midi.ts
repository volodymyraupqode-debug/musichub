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
  return {
    midi,
    naturalTickShift: natural,
    tickShift: midi.tickShift,
    transpositionPitches: new Map(generator.transpositionPitches),
    tickLookup: generator.tickLookup,
  };
}
