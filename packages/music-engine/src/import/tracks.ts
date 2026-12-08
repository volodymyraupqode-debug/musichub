// alphaTab Track / Staff → MHD Track / Staff, and note slurs (MUSIC_ENGINE.md §4.1a).
import type * as alphaTab from '@coderline/alphatab';
import {
  TRACK_COLORS,
  type InstrumentFamily,
  type KeySignature,
  type MasterBar,
  type Slur,
  type Staff,
  type Track,
} from '@musichub/music-model';
import { convertBars, type StaffKind } from './bars.js';
import type { ImportContext } from './context.js';

type AtTrack = alphaTab.model.Track;
type AtStaff = alphaTab.model.Staff;
type AtNote = alphaTab.model.Note;

/** Lowest fret count of an imported stringed staff (K5). */
const DEFAULT_FRET_COUNT = 24;

/** General MIDI program (0-based) → MHD family (K4); programs not listed have no family. */
const FAMILY_RANGES: readonly [number, number, InstrumentFamily][] = [
  [0, 7, 'piano'],
  [24, 31, 'guitar'],
  [32, 39, 'bass'],
  [40, 45, 'strings'],
  [48, 51, 'strings'],
  [52, 53, 'vocals'],
  [56, 63, 'brass'],
  [64, 79, 'woodwinds'],
  [80, 95, 'synth'],
];

export function familyOf(program: number): InstrumentFamily | undefined {
  return FAMILY_RANGES.find(([low, high]) => program >= low && program <= high)?.[2];
}

function isBlank(text: string | null | undefined): boolean {
  return !text || text.trim().length === 0;
}

export function convertTracks(
  score: alphaTab.model.Score,
  masterBars: readonly MasterBar[],
  concertKeys: readonly KeySignature[],
  context: ImportContext,
): Track[] {
  return score.tracks.map((track, trackIndex) =>
    convertTrack(track, trackIndex, masterBars, concertKeys, context),
  );
}

function convertTrack(
  track: AtTrack,
  trackIndex: number,
  masterBars: readonly MasterBar[],
  concertKeys: readonly KeySignature[],
  context: ImportContext,
): Track {
  const id = context.id();
  const location = { track: trackIndex };
  const percussionStaves = track.staves.filter((staff) => staff.isPercussion).length;
  const percussion = percussionStaves > 0;
  if (percussion && percussionStaves < track.staves.length) {
    context.fatal(
      'track.instrument.percussion',
      'A track mixes percussion and pitched staves',
      location,
    );
  }

  const name = isBlank(track.name) ? `Track ${trackIndex + 1}` : track.name;
  if (isBlank(track.name)) {
    context.approximated('track.name', `The track has no name; "${name}" is used`, location, {
      mhdIds: [id],
      severity: 'info',
    });
  }

  const program = track.playbackInfo.program;
  let family: InstrumentFamily;
  if (percussion) family = 'drums';
  else {
    const mapped = familyOf(program);
    family = mapped ?? 'other';
    if (!mapped) {
      context.approximated(
        'track.instrument.family',
        `General MIDI program ${program} has no MHD family; "other" is used`,
        location,
        {
          mhdIds: [id],
          severity: 'info',
        },
      );
    }
  }

  const noteIds = new Map<AtNote, string>();
  const staves = track.staves.map((staff) =>
    convertStaff(staff, trackIndex, percussion, masterBars, concertKeys, noteIds, context),
  );

  const result: Track = {
    id,
    name,
    color: TRACK_COLORS[trackIndex % TRACK_COLORS.length] as Track['color'],
    instrument: {
      family,
      midiProgram: program,
      ...(track.playbackInfo.bank !== 0 ? { bank: track.playbackInfo.bank } : {}),
      percussion,
    },
    mixer: {
      volume: track.playbackInfo.volume / 16,
      pan: (track.playbackInfo.balance - 8) / 8,
      mute: track.playbackInfo.isMute,
      solo: track.playbackInfo.isSolo,
    },
    staves,
  };
  if (!isBlank(track.shortName)) result.shortName = track.shortName;
  const slurs = convertSlurs(track, noteIds, context);
  if (slurs.length > 0) result.slurs = slurs as NonNullable<Track['slurs']>;
  return result;
}

function staffKind(staff: AtStaff, percussion: boolean): StaffKind {
  if (percussion) return 'percussion';
  return staff.isStringed ? 'stringed' : 'pitched';
}

function convertStaff(
  staff: AtStaff,
  trackIndex: number,
  percussion: boolean,
  masterBars: readonly MasterBar[],
  concertKeys: readonly KeySignature[],
  noteIds: Map<AtNote, string>,
  context: ImportContext,
): Staff {
  const id = context.id();
  const location = { track: trackIndex, staff: staff.index };
  const kind = staffKind(staff, percussion);
  if (staff.transpositionPitch !== 0) {
    if (kind === 'stringed') {
      context.fatal(
        'staff.transpositionPitch',
        `A sounding transposition of ${staff.transpositionPitch} semitones on a stringed staff cannot be represented (pitch is derived from string and fret)`,
        location,
      );
    } else if (kind === 'pitched') {
      context.unsupported(
        'staff.transpositionPitch',
        `The sounding transposition of ${staff.transpositionPitch} semitones is applied to the imported pitches; MHD keeps no separate playback transposition`,
        location,
        { mhdIds: [id], aspect: 'playback' },
      );
    }
  }
  const { bars, highestFret } = convertBars(
    { staff, trackIndex, kind, masterBars, concertKeys, noteIds },
    context,
  );
  const result: Staff = {
    id,
    display: {
      standard: staff.showStandardNotation,
      tab: staff.showTablature,
      slash: staff.showSlash,
      numbered: staff.showNumbered,
    },
    bars,
  };
  if (kind === 'stringed') {
    result.stringed = {
      tuning: [...staff.tuning],
      capo: staff.capo,
      fretCount: Math.max(DEFAULT_FRET_COUNT, highestFret),
    };
  }
  const transposition = context.transpositionOf(staff);
  if (transposition !== 0 && !percussion) result.transpositionPitch = transposition;
  return result;
}

/** One MHD slur per alphaTab slur origin, in score order of the origins (A21). */
function convertSlurs(
  track: AtTrack,
  noteIds: ReadonlyMap<AtNote, string>,
  context: ImportContext,
): Slur[] {
  const slurs: Slur[] = [];
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          for (const note of beat.notes) {
            const destination = note.slurDestination;
            if (!destination) continue;
            const from = noteIds.get(note);
            const to = noteIds.get(destination);
            if (from && to) slurs.push({ id: context.id(), from, to });
            else if (from) {
              context.unsupported(
                'track.slurs',
                'The slur ends on a note of another track',
                {
                  track: track.index,
                  staff: staff.index,
                  bar: bar.index,
                  voice: voice.index,
                  beat: beat.index,
                  note: note.index,
                },
                { mhdIds: [from], aspect: 'notation' },
              );
            }
          }
        }
      }
    }
  }
  return slurs;
}
