// Test support for the S3 edit-loop audit (ADR-0002 A9, A16): the benchmark documents. Not part of
// the build; benchmark inputs only, not evidence of musical correctness.
//
// `performanceDocument(bars)` is A9's reference document: a copy of the S2 spike's generator
// (`spikes/s2-mhd-to-alphatab/src/performance.ts` with the builders it uses from `builders.ts`),
// because a package must not import a spike. The copy is pinned to the spike's output: the
// SHA-256 of `JSON.stringify` of the spike's 50- and 300-bar documents (generated from the spike's
// own source on 2026-12-10) is asserted in `s3-edit-loop.test.ts`. Change neither side alone.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  Bar,
  Beat,
  Duration,
  MasterBar,
  MhdDocument,
  Note,
  Staff,
  Track,
  Voice,
} from '@musichub/music-model';

/** SHA-256 of `JSON.stringify(performanceDocument(n))` as the S2 spike generates it. */
export const SPIKE_PERFORMANCE_SHA256: Readonly<Record<number, string>> = {
  50: '10e7efbbd37bd31f4cdba46dd8b1c8734b4aa293d6d560130136ab945abdfff9',
  300: '4447dc2d892564ebc6d52253a916f3d495b58b3aa893e69409aac93d497b199b',
};

// --- Spike builders (copied unchanged in behaviour from `builders.ts`) ---------------------------

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

type Id = () => string;

/** Sequential 12-character base62 ids with a 2-character prefix. */
function idSource(prefix: string): Id {
  let n = 0;
  return () => {
    n++;
    let s = '';
    let v = n;
    while (v > 0) {
      s = `${BASE62[v % 62] ?? ''}${s}`;
      v = Math.floor(v / 62);
    }
    return prefix + s.padStart(10, '0');
  };
}

const d = (
  value: Duration['value'],
  dots: Duration['dots'] = 0,
  tuplet?: [number, number],
): Duration =>
  tuplet ? { value, dots, tuplet: { actual: tuplet[0], normal: tuplet[1] } } : { value, dots };

function rest(id: Id, duration: Duration, extra: Partial<Beat> = {}): Beat {
  return { id: id(), duration, rest: true, notes: [], ...extra };
}

function beat(
  id: Id,
  duration: Duration,
  notes: Omit<Note, 'id'>[],
  extra: Partial<Beat> = {},
): Beat {
  return {
    id: id(),
    duration,
    rest: false,
    notes: notes.map((n) => ({ id: id(), ...n })),
    ...extra,
  };
}

const voice = (id: Id, beats: Beat[]): Voice => ({ id: id(), beats });
const bar = (id: Id, voices: Voice[], extra: Partial<Bar> = {}): Bar => ({
  id: id(),
  ...extra,
  voices,
});

function staff(id: Id, bars: Bar[], extra: Partial<Omit<Staff, 'id' | 'bars'>> = {}): Staff {
  return {
    id: id(),
    display: { standard: true, tab: false, slash: false, numbered: false },
    ...extra,
    bars,
  };
}

const GUITAR_TUNING = [64, 59, 55, 50, 45, 40];
const BASS_TUNING = [43, 38, 33, 28];

function track(
  id: Id,
  name: string,
  instrument: Track['instrument'],
  staves: Staff[],
  extra: Partial<Omit<Track, 'id' | 'staves' | 'instrument'>> = {},
): Track {
  return {
    id: id(),
    name,
    color: 'track.1',
    instrument,
    mixer: { volume: 0.8, pan: 0, mute: false, solo: false },
    ...extra,
    staves,
  };
}

function documentOf(
  uuid: string,
  title: string,
  masterBars: Omit<MasterBar, 'id'>[],
  tracks: Track[],
  id: Id,
): MhdDocument {
  return {
    format: 'musichub',
    schemaVersion: 1,
    id: uuid,
    meta: { title, copyright: 'MusicHub test fixture' },
    masterBars: masterBars.map((m) => ({ id: id(), ...m })),
    tracks,
  };
}

const FIRST_BAR: Omit<MasterBar, 'id'> = {
  timeSignature: { numerator: 4, denominator: 4 },
  keySignature: { fifths: 0, mode: 'major' },
  tempoChanges: [{ position: [0, 1], bpm: 120 }],
};

// --- performanceDocument (copied from the spike's `performance.ts`) ------------------------------

export const PERF_BARS = 300;

/** A9's reference document: `bars` master bars × 8 tracks (S2 spike `performanceDocument`). */
export function performanceDocument(bars = PERF_BARS): MhdDocument {
  const id = idSource('PF');
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  const tab = { standard: true, tab: true, slash: false, numbered: false };
  const masterBars = range(bars).map((i) => {
    if (i === 0) return FIRST_BAR;
    const m: Record<string, unknown> = {};
    if (i % 16 === 0) m.repeatStart = true;
    if (i % 16 === 7) m.repeatEnd = { count: 2 };
    if (i % 32 === 0) m.section = { text: `Part ${i / 32 + 1}` };
    if (i % 50 === 25) m.tempoChanges = [{ position: [0, 1], bpm: 110 + (i % 20) }];
    return m;
  });
  const leadGuitar = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(
          id,
          range(8).map((i) =>
            i === 7 && b % 4 === 3
              ? rest(id, d(8))
              : beat(
                  id,
                  d(8),
                  [{ string: 1 + ((b + i) % 3), fret: 5 + ((b * 7 + i * 3) % 10) }],
                  i % 4 === 0 ? { effects: { vibrato: 'slight' } } : {},
                ),
          ),
        ),
      ]),
    ),
    {
      display: tab,
      stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
      transpositionPitch: -12,
    },
  );
  const rhythmGuitar = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(
          id,
          range(4).map((i) =>
            beat(
              id,
              d(4),
              [
                { string: 6, fret: (b % 5) + 3 },
                { string: 5, fret: (b % 5) + 5 },
                { string: 4, fret: (b % 5) + 5 },
              ],
              { effects: { pickStroke: i % 2 === 0 ? 'down' : 'up' } },
            ),
          ),
        ),
      ]),
    ),
    {
      display: tab,
      stringed: { tuning: GUITAR_TUNING, capo: 0, fretCount: 24 },
      transpositionPitch: -12,
    },
  );
  const bass = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(
          id,
          range(8).map((i) => beat(id, d(8), [{ string: 4 - (i % 2), fret: (b + i) % 7 }])),
        ),
      ]),
    ),
    {
      display: { standard: false, tab: true, slash: false, numbered: false },
      stringed: { tuning: BASS_TUNING, capo: 0, fretCount: 20 },
      transpositionPitch: -12,
    },
  );
  const drums = staff(
    id,
    range(bars).map(() =>
      bar(id, [
        voice(
          id,
          range(8).map((i) =>
            beat(
              id,
              d(8),
              i % 4 === 0
                ? [{ pitch: 36 }, { pitch: 42 }]
                : i % 4 === 2
                  ? [{ pitch: 38 }, { pitch: 42 }]
                  : [{ pitch: 42, ...(i === 7 ? { drumTechnique: 'halfOpen' as const } : {}) }],
            ),
          ),
        ),
      ]),
    ),
  );
  const pianoRh = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(
          id,
          range(8).map((i) => beat(id, d(8), [{ pitch: 72 + ((b + i * 2) % 12) }])),
        ),
        voice(id, [
          beat(id, d(2), [{ pitch: 64 }, { pitch: 67 }]),
          beat(id, d(2), [{ pitch: 65 }, { pitch: 69 }]),
        ]),
      ]),
    ),
    { hand: 'right' },
  );
  const pianoLh = staff(
    id,
    range(bars).map((b) =>
      bar(
        id,
        [
          voice(id, [
            beat(id, d(2), [{ pitch: 36 + (b % 12) }, { pitch: 43 + (b % 12) }]),
            beat(id, d(2), [{ pitch: 41 + (b % 7) }]),
          ]),
        ],
        {
          ...(b === 0 ? { clef: 'F4' as const } : {}),
          sustainPedal: [
            { position: [0, 1], type: 'down' },
            { position: [7, 8], type: 'up' },
          ],
        },
      ),
    ),
    { hand: 'left' },
  );
  const strings = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(id, [
          beat(id, d(1), [
            { pitch: 55 + (b % 12) },
            { pitch: 62 + (b % 12) },
            ...(b % 2 ? [] : [{ pitch: 67 + (b % 12) }]),
          ]),
        ]),
      ]),
    ),
  );
  const lead = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(id, [
          beat(id, d(4, 1), [{ pitch: 76 + (b % 5) }]),
          beat(id, d(8), [{ pitch: 74 }]),
          beat(id, d(8, 0, [3, 2]), [{ pitch: 72 }]),
          beat(id, d(8, 0, [3, 2]), [{ pitch: 74 }]),
          beat(id, d(8, 0, [3, 2]), [{ pitch: 76 }]),
          b % 2 ? rest(id, d(4)) : beat(id, d(4), [{ pitch: 79 }]),
        ]),
      ]),
    ),
  );
  const tracks = [
    track(
      id,
      'Lead guitar',
      { family: 'guitar', midiProgram: 29, percussion: false },
      [leadGuitar],
      { color: 'track.1' },
    ),
    track(
      id,
      'Rhythm guitar',
      { family: 'guitar', midiProgram: 30, percussion: false },
      [rhythmGuitar],
      { color: 'track.2' },
    ),
    track(id, 'Bass', { family: 'bass', midiProgram: 33, percussion: false }, [bass], {
      color: 'track.3',
    }),
    track(id, 'Drums', { family: 'drums', midiProgram: 0, percussion: true }, [drums], {
      color: 'track.4',
    }),
    track(id, 'Piano', { family: 'piano', midiProgram: 0, percussion: false }, [pianoRh, pianoLh], {
      color: 'track.5',
    }),
    track(id, 'Strings', { family: 'strings', midiProgram: 48, percussion: false }, [strings], {
      color: 'track.6',
    }),
    track(id, 'Lead synth', { family: 'synth', midiProgram: 81, percussion: false }, [lead], {
      color: 'track.7',
    }),
    track(
      id,
      'Pad',
      { family: 'synth', midiProgram: 89, percussion: false },
      [
        staff(
          id,
          range(bars).map((b) =>
            bar(id, [
              voice(id, [beat(id, d(1), [{ pitch: 60 + (b % 7) }, { pitch: 64 + (b % 7) }])]),
            ]),
          ),
        ),
      ],
      { color: 'track.8' },
    ),
  ];
  return documentOf(
    '01900000-0000-7000-8000-000000000300',
    'Synthetic — performance 300 × 8',
    masterBars as never,
    tracks,
    id,
  );
}

// --- Further audit workloads (new; not A9 reference documents) -----------------------------------

/** The first `count` tracks of a document (track scaling at a fixed bar count). */
export function firstTracks(doc: MhdDocument, count: number): MhdDocument {
  return { ...doc, tracks: doc.tracks.slice(0, count) };
}

/** The canonical `band-repeats` fixture (8 bars × 4 tracks), the spike's "small" document. */
export function smallDocument(): MhdDocument {
  const file = path.resolve(
    import.meta.dirname,
    '../../../music-model/fixtures/v1/band-repeats.mhd.json',
  );
  return JSON.parse(readFileSync(file, 'utf8')) as MhdDocument;
}

/**
 * Complex rhythm: `bars` × 4 tracks with dotted values, triplets and quintuplets, grace groups of
 * one to three notes before the beat, ties across bars and four voices on one staff. 4/4 at 96 bpm
 * with a tempo change every 20 bars; repeats every 8 bars.
 */
export function rhythmicDocument(bars = 100): MhdDocument {
  const id = idSource('RH');
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  const masterBars = range(bars).map((i) => {
    if (i === 0) return { ...FIRST_BAR, tempoChanges: [{ position: [0, 1], bpm: 96 }] };
    const m: Record<string, unknown> = {};
    if (i % 8 === 0) m.repeatStart = true;
    if (i % 8 === 3) m.repeatEnd = { count: 2 };
    if (i % 20 === 10) m.tempoChanges = [{ position: [1, 2], bpm: 84 + (i % 30) }];
    return m;
  });
  const graces = (n: number): Beat[] =>
    range(n).map(() => beat(id, d(16), [{ pitch: 74 }], { grace: 'beforeBeat' }));
  const melody = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(id, [
          ...graces(1 + (b % 3)),
          beat(id, d(4, 1), [{ pitch: 72 + (b % 5) }]),
          beat(id, d(8), [{ pitch: 71 }]),
          ...range(5).map((i) => beat(id, d(16, 0, [5, 4]), [{ pitch: 67 + i }])),
          ...range(3).map((i) => beat(id, d(8, 0, [3, 2]), [{ pitch: 64 + i }])),
        ]),
      ]),
    ),
  );
  const fourVoices = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(
          id,
          range(4).map((i) => beat(id, d(4), [{ pitch: 60 + ((b + i) % 7) }])),
        ),
        voice(id, [beat(id, d(2, 1), [{ pitch: 55 }]), beat(id, d(4), [{ pitch: 57 }])]),
        voice(
          id,
          range(8).map((i) => beat(id, d(8), [{ pitch: 48 + (i % 5) }])),
        ),
        voice(id, [beat(id, d(1), [{ pitch: 43 + (b % 5) }])]),
      ]),
    ),
  );
  const tiedBass = staff(
    id,
    range(bars).map((b) =>
      bar(id, [
        voice(id, [
          // Tied from the previous bar's last eighth (same key 45).
          beat(id, d(2), [{ pitch: 45, ...(b > 0 ? { tiedFromPrevious: true } : {}) }]),
          beat(id, d(4, 1), [{ pitch: 40 + (b % 4) }]),
          beat(id, d(8), [{ pitch: 45 }]),
        ]),
      ]),
    ),
    { display: { standard: true, tab: false, slash: false, numbered: false } },
  );
  const sixteenths = staff(
    id,
    range(bars).map(() =>
      bar(id, [
        voice(
          id,
          range(16).map((i) => beat(id, d(16), [{ pitch: i % 4 ? 42 : 36 }])),
        ),
      ]),
    ),
  );
  const tracks = [
    track(id, 'Melody', { family: 'woodwinds', midiProgram: 73, percussion: false }, [melody]),
    track(id, 'Voices', { family: 'piano', midiProgram: 0, percussion: false }, [fourVoices]),
    track(id, 'Bass', { family: 'bass', midiProgram: 32, percussion: false }, [tiedBass]),
    track(id, 'Drums', { family: 'drums', midiProgram: 0, percussion: true }, [sixteenths]),
  ];
  return documentOf(
    '01900000-0000-7000-8000-000000000301',
    `Synthetic — rhythm ${bars} × 4`,
    masterBars as never,
    tracks,
    id,
  );
}
