// Test support: small builders for hand-written MHD v1 documents with deterministic ids.
// Not part of the build.
import type {
  Bar,
  Beat,
  Duration,
  MasterBar,
  MhdDocument,
  Note,
  Staff,
  Track,
} from '@musichub/music-model';
import { DOCUMENT_ID, sequentialIds } from './fixtures.js';

type Fields<T, K extends keyof T> = Partial<Omit<T, K | 'id'>>;

export type Builder = ReturnType<typeof createBuilder>;

export function createBuilder(prefix = 'SY') {
  const id = sequentialIds(prefix);
  const duration = (value: Duration['value'] = 4, dots: Duration['dots'] = 0): Duration => ({
    value,
    dots,
  });
  const note = (fields: Omit<Note, 'id'>): Note => ({ id: id(), ...fields });
  const beat = (notes: Note[], fields: Fields<Beat, 'notes'> = {}): Beat => ({
    id: id(),
    duration: duration(),
    rest: notes.length === 0,
    notes,
    ...fields,
  });
  const rest = (value: Duration['value'] = 4): Beat => beat([], { duration: duration(value) });
  const pitched = (pitch: number, fields: Fields<Beat, 'notes'> = {}): Beat =>
    beat([note({ pitch })], fields);
  const bar = (voices: Beat[][], fields: Fields<Bar, 'voices'> = {}): Bar => ({
    id: id(),
    voices: voices.map((beats) => ({ id: id(), beats })),
    ...fields,
  });
  const staff = (bars: Bar[], fields: Fields<Staff, 'bars'> = {}): Staff => ({
    id: id(),
    display: { standard: true, tab: false, slash: false, numbered: false },
    bars,
    ...fields,
  });
  const track = (name: string, staves: Staff[], fields: Fields<Track, 'staves'> = {}): Track => ({
    id: id(),
    name,
    color: 'track.1',
    instrument: { family: 'piano', midiProgram: 0, percussion: false },
    mixer: { volume: 0.75, pan: 0, mute: false, solo: false },
    staves,
    ...fields,
  });
  const masterBar = (fields: Fields<MasterBar, never> = {}): MasterBar => ({ id: id(), ...fields });
  /** Bar 0 with 4/4, the given concert key and 120 bpm (invariant 8). */
  const firstBar = (fields: Fields<MasterBar, never> = {}): MasterBar =>
    masterBar({
      timeSignature: { numerator: 4, denominator: 4 },
      keySignature: { fifths: 0, mode: 'major' },
      tempoChanges: [{ position: [0, 1], bpm: 120 }],
      ...fields,
    });
  const document = (
    masterBars: MasterBar[],
    tracks: Track[],
    fields: Partial<Omit<MhdDocument, 'masterBars' | 'tracks'>> = {},
  ): MhdDocument => ({
    format: 'musichub',
    schemaVersion: 1,
    id: DOCUMENT_ID,
    meta: { title: 'Synthetic' },
    masterBars,
    tracks,
    ...fields,
  });
  /** Four quarter notes of one pitch. */
  const quarters = (pitch: number): Beat[] => [0, 1, 2, 3].map(() => pitched(pitch));
  return {
    id,
    duration,
    note,
    beat,
    rest,
    pitched,
    quarters,
    bar,
    staff,
    track,
    masterBar,
    firstBar,
    document,
  };
}
