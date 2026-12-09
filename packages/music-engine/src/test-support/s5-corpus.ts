// Test support: the S5 parity corpus (MUSIC_ENGINE.md §10 S5; the spike's golden scenarios ported
// with their musical content, plus the timing surface of Phase 1). Small original MHD v1 documents
// (own work). Each names the behaviour it covers and the documented differences it is allowed to
// show against alphaTab 1.9.0; the oracle is always the MIDI the player loads (`s5-parity.ts`).
// Not part of the build.
import type { Beat, MasterBar, MhdDocument, Note, Track } from '@musichub/music-model';
import { createBuilder } from './mhd-builder.js';
import type { Intentional } from './s5-parity.js';

type Builder = ReturnType<typeof createBuilder>;

export type S5Scenario = {
  name: string;
  category: 'timing' | 'notes' | 'structure' | 'boundaries' | 'percussion';
  /** The musical behaviour covered. */
  covers: string;
  doc: MhdDocument;
  /** Documented differences allowed for NoteEvents (subject 1) and the export (subject 2). */
  intentional?: {
    noteEvents?: Intentional[];
    export?: Intentional[];
    order?: string;
    /** The MIDI export fails by decision (A53: no track left out of a written file). */
    exportFails?: string;
  };
};

const GUITAR = [64, 59, 55, 50, 45, 40];
const tab = { standard: true, tab: true, slash: false, numbered: false };

function piece(
  prefix: string,
  master: Partial<MasterBar>[],
  tracks: (b: Builder) => Track[],
  title = prefix,
): MhdDocument {
  const b = createBuilder(prefix);
  const masterBars = master.map((fields, index) =>
    index === 0 ? b.firstBar(fields) : b.masterBar(fields),
  );
  return b.document(masterBars, tracks(b), { meta: { title } });
}

const piano = (b: Builder, bars: Beat[][][], name = 'Piano', fields: Partial<Track> = {}) =>
  b.track(name, [b.staff(bars.map((voices) => b.bar(voices)))], fields);
const n = (b: Builder, value: 1 | 2 | 4 | 8 | 16 | 32, pitch: number, extra: Partial<Beat> = {}) =>
  b.pitched(pitch, { duration: b.duration(value), ...extra });
const tied = (b: Builder, value: 1 | 2 | 4 | 8, pitches: number[]) =>
  b.beat(
    pitches.map((pitch) => b.note({ pitch, tiedFromPrevious: true })),
    { duration: b.duration(value) },
  );
const chord = (b: Builder, value: 1 | 2 | 4 | 8, pitches: number[]) =>
  b.beat(
    pitches.map((pitch) => b.note({ pitch })),
    { duration: b.duration(value) },
  );
const grace = (
  b: Builder,
  value: 8 | 16 | 32,
  pitch: number,
  kind: 'beforeBeat' | 'onBeat' = 'beforeBeat',
) => b.pitched(pitch, { grace: kind, duration: b.duration(value) });
const fret = (b: Builder, string: number, value: number, extra: Partial<Note> = {}) =>
  b.note({ string, fret: value, ...extra });
const guitarTrack = (b: Builder, bars: Beat[][][]) =>
  b.track(
    'Guitar',
    [
      b.staff(
        bars.map((voices) => b.bar(voices)),
        { display: tab, stringed: { tuning: GUITAR, capo: 0, fretCount: 24 } },
      ),
    ],
    { instrument: { family: 'guitar', midiProgram: 25, percussion: false } },
  );
const drums = (b: Builder, bars: Beat[][][]) =>
  b.track('Drums', [b.staff(bars.map((voices) => b.bar(voices)))], {
    instrument: { family: 'drums', midiProgram: 0, percussion: true },
  });
const hit = (b: Builder, pitches: [number, Note['drumTechnique']?][], value: 4 | 8 = 4) =>
  b.beat(
    pitches.map(([pitch, technique]) =>
      b.note(technique ? { pitch, drumTechnique: technique } : { pitch }),
    ),
    { duration: b.duration(value) },
  );

/** A12: a half-open hi-hat on GM 42 sounds as 46 in alphaTab; the timeline keeps 42. */
const halfOpenHiHat: Intentional = {
  kind: 'pitch',
  decision: 'A12 (MHD GM key 42 + halfOpen; alphaTab plays its single half-open articulation, 46)',
  covers: (d) => d.reference?.key === 46 && d.subject?.key === 42,
};
/** A52: on one channel, a key struck again ends the sounding note (a file cannot hold both). */
const retrigger: Intentional = {
  kind: 'duration',
  decision:
    'A52 (MIDI export: a key struck again on its channel ends the sounding note; reported as approximated note.duration)',
  covers: (d) => (d.reference?.off ?? 0) > (d.subject?.off ?? 0),
};
/** P5: the pedal lengthens only the Playback MIDI's note-offs (A42: not NoteEvents). */
const pedalNoteOffs: Intentional = {
  kind: 'duration',
  decision:
    'A28 P5 / A42 (the sustain pedal is a Playback MIDI note-off extension; NoteEvents and the export (CC 64) keep the note length)',
  covers: (d) => (d.reference?.off ?? 0) > (d.subject?.off ?? 0),
};

export function s5Corpus(): S5Scenario[] {
  return [
    // ── Basic musical timing ────────────────────────────────────────────────────────────────
    {
      name: 'time signatures 4/4, 3/4, 6/8, 5/4, 7/8 and 2/2',
      category: 'timing',
      covers: 'bar lengths from time signatures; notes on and across the beats of each',
      doc: piece(
        'TS',
        [
          {},
          { timeSignature: { numerator: 3, denominator: 4 } },
          { timeSignature: { numerator: 6, denominator: 8 } },
          { timeSignature: { numerator: 5, denominator: 4 } },
          { timeSignature: { numerator: 7, denominator: 8 } },
          { timeSignature: { numerator: 2, denominator: 2 } },
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [[n(b, 2, 62, { duration: b.duration(2, 1) })]],
            [[n(b, 4, 64, { duration: b.duration(4, 1) }), n(b, 8, 65), n(b, 8, 67), n(b, 8, 69)]],
            [[n(b, 1, 71), n(b, 4, 72)]],
            [[n(b, 4, 74), n(b, 4, 76, { duration: b.duration(4, 1) }), n(b, 8, 77)]],
            [[n(b, 2, 79), n(b, 2, 81)]],
          ]),
        ],
      ),
    },
    {
      name: 'tempo changes at a bar start, on a beat, at 1/7 and twice in one bar',
      category: 'timing',
      covers: 'tempo events per played bar at their positions; ms after the tempo map',
      doc: piece(
        'TC',
        [
          {},
          { tempoChanges: [{ position: [0, 1], bpm: 90 }] },
          {
            tempoChanges: [
              { position: [1, 4], bpm: 140 },
              { position: [3, 4], bpm: 70 },
            ],
          },
          { tempoChanges: [{ position: [1, 7], bpm: 100 }] },
        ],
        (b) => [piano(b, [[b.quarters(60)], [b.quarters(62)], [b.quarters(64)], [b.quarters(65)]])],
      ),
    },
    {
      name: 'a pickup at the start, leading and trailing rests, an empty bar',
      category: 'timing',
      covers:
        'pickup length (A33), rests before and after notes, a rest-only bar, a complete final bar',
      doc: piece('PR', [{ isAnacrusis: true }, {}, {}, {}], (b) => [
        piano(b, [
          [[b.rest(8), n(b, 8, 59)]],
          [[b.rest(4), n(b, 4, 60), n(b, 4, 62), b.rest(4)]],
          [[b.rest(1)]],
          [[n(b, 2, 64), b.rest(2)]],
        ]),
      ]),
    },
    {
      name: 'three tracks, two staves, voices of different lengths and an empty voice',
      category: 'timing',
      covers: 'multiple tracks and voices; under-full voices; an empty second voice',
      doc: piece('MT', [{}, {}], (b) => [
        b.track('Piano', [
          b.staff([
            b.bar([
              [n(b, 2, 72), n(b, 2, 74)],
              [n(b, 4, 64), n(b, 4, 65)],
            ]),
            b.bar([[n(b, 1, 76)], []]),
          ]),
          b.staff([b.bar([[n(b, 1, 48)]]), b.bar([[n(b, 2, 43)]])]),
        ]),
        guitarTrack(b, [
          [[b.beat([fret(b, 3, 0)]), b.beat([fret(b, 2, 1)]), b.beat([fret(b, 1, 0)])]],
          [[b.beat([fret(b, 1, 3)], { duration: b.duration(1) })]],
        ]),
        b.track('Bass', [b.staff([b.bar([b.quarters(36)]), b.bar([[n(b, 2, 31), n(b, 2, 33)]])])], {
          instrument: { family: 'bass', midiProgram: 33, percussion: false },
        }),
      ]),
    },
    // ── Notes and durations ─────────────────────────────────────────────────────────────────
    {
      name: 'written durations, dots, double dots, triplets and a 5:4 tuplet',
      category: 'notes',
      covers: 'integer beat ticks with alphaTab truncation (A40)',
      doc: piece('DU', [{}, {}, {}], (b) => [
        piano(b, [
          [
            [
              n(b, 8, 60),
              n(b, 16, 62),
              n(b, 32, 64),
              n(b, 32, 65),
              n(b, 4, 67, { duration: b.duration(4, 2) }),
              n(b, 16, 69),
              n(b, 4, 71),
            ],
          ],
          [
            [
              ...[60, 62, 64].map((p) =>
                b.pitched(p, { duration: { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } } }),
              ),
              ...[65, 67, 69, 71, 72].map((p) =>
                b.pitched(p, {
                  duration: { value: 16, dots: 0, tuplet: { actual: 5, normal: 4 } },
                }),
              ),
              n(b, 2, 74),
            ],
          ],
          [[n(b, 1, 76)]],
        ]),
      ]),
    },
    {
      name: 'ties within a bar, across a bar line, a chord tie and a tie into a repeated bar (spike)',
      category: 'notes',
      covers: 'ties merged in written order (A42); the spike scenario `ties`',
      doc: piece('TI', [{}, { repeatStart: true }, { repeatEnd: { count: 2 } }, {}], (b) => [
        piano(b, [
          [[n(b, 2, 60), tied(b, 4, [60]), chord(b, 4, [64, 67])]],
          [[tied(b, 2, [64, 67]), n(b, 2, 62)]],
          [[tied(b, 1, [62])]],
          [[n(b, 1, 72)]],
        ]),
      ]),
    },
    {
      name: 'staccato, let ring, palm mute, dead and ghost notes, accents, hammer-on',
      category: 'notes',
      covers: 'playback length and velocity changes alphaTab applies (A42)',
      doc: piece('AR', [{}, {}], (b) => [
        guitarTrack(b, [
          [
            [
              b.beat([fret(b, 2, 1, { effects: { staccato: true } })]),
              b.beat([fret(b, 1, 0, { effects: { letRing: true } })]),
              b.beat([fret(b, 6, 3, { effects: { palmMute: true } })]),
              b.beat([fret(b, 5, 0, { effects: { deadNote: true } })]),
            ],
          ],
          [
            [
              b.beat([fret(b, 3, 2, { effects: { ghost: true } })]),
              b.beat([fret(b, 3, 2, { effects: { accent: 'normal' } })]),
              b.beat([fret(b, 3, 2, { effects: { accent: 'heavy' } })]),
              b.beat([fret(b, 2, 0, { effects: { hammerPullOrigin: true } })]),
              b.beat([fret(b, 2, 2)], { duration: b.duration(4) }),
            ].slice(0, 4),
          ],
        ]),
      ]),
    },
    {
      name: 'graces: a leading 16th, groups of 2 and 3, on-beat, in a repeat (spike)',
      category: 'notes',
      covers: 'grace timing (A40, group-size lengths), lead-in; the spike scenario `grace`',
      doc: piece('GR', [{}, { repeatStart: true }, { repeatEnd: { count: 2 } }, {}], (b) => [
        piano(b, [
          [[grace(b, 16, 59), ...b.quarters(60)]],
          [
            [
              grace(b, 16, 66),
              grace(b, 16, 67),
              n(b, 2, 69),
              grace(b, 16, 71, 'onBeat'),
              n(b, 2, 72),
            ],
          ],
          [[grace(b, 32, 70), grace(b, 32, 71), grace(b, 32, 73), n(b, 1, 74)]],
          [[b.rest(1)]],
        ]),
      ]),
    },
    {
      name: 'graces with dotted and tuplet main notes, in two voices',
      category: 'notes',
      covers: 'graces before a dotted note and inside a triplet; a grace in the second voice',
      doc: piece('GV', [{}], (b) => [
        piano(b, [
          [
            [
              grace(b, 8, 62),
              n(b, 4, 64, { duration: b.duration(4, 1) }),
              n(b, 8, 65),
              grace(b, 16, 66),
              ...[67, 69, 71].map((p) =>
                b.pitched(p, { duration: { value: 8, dots: 0, tuplet: { actual: 3, normal: 2 } } }),
              ),
              n(b, 4, 72),
            ],
            [n(b, 2, 48), grace(b, 16, 50), grace(b, 16, 52), n(b, 2, 53)],
          ],
        ]),
      ]),
    },
    // ── Structure ───────────────────────────────────────────────────────────────────────────
    {
      name: 'repeat with two endings, then D.C. al Fine',
      category: 'structure',
      covers: 'A36/A38 passes, [CONV] 1 (a repeat after the jump plays its final pass), Fine',
      doc: piece(
        'RE',
        [
          { repeatStart: true },
          { alternateEndings: [1], repeatEnd: { count: 2 } },
          { alternateEndings: [2], direction: 'fine' },
          { direction: 'daCapoAlFine' },
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [[n(b, 2, 62), n(b, 2, 63)]],
            [[n(b, 1, 64)]],
            [b.quarters(65)],
          ]),
        ],
      ),
    },
    {
      name: 'D.S. al Coda with To Coda, a segno inside a repeat',
      category: 'structure',
      covers: '[CONV] 1–3: final pass after the jump, To Coda ignored before it',
      doc: piece(
        'DS',
        [
          {},
          { direction: 'segno', repeatStart: true },
          { repeatEnd: { count: 2 }, direction: 'toCoda' },
          { direction: 'dalSegnoAlCoda' },
          { direction: 'coda' },
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [b.quarters(62)],
            [b.quarters(64)],
            [b.quarters(65)],
            [[n(b, 1, 67)]],
          ]),
        ],
      ),
    },
    {
      name: 'a jump inside a repeated section (taken on the last pass)',
      category: 'structure',
      covers: '[CONV] 2',
      doc: piece(
        'JR',
        [
          { direction: 'fine' },
          { repeatStart: true },
          { repeatEnd: { count: 2 }, direction: 'daCapoAlFine' },
          {},
        ],
        (b) => [piano(b, [[b.quarters(60)], [b.quarters(62)], [b.quarters(64)], [b.quarters(65)]])],
      ),
    },
    {
      name: 'combined: pickup, repeat with endings, tempo change, tie, grace, D.S. al Coda, fermata, ottava, drums (spike)',
      category: 'structure',
      covers: 'the spike scenario `combined`',
      doc: piece(
        'CO',
        [
          { isAnacrusis: true },
          { repeatStart: true, direction: 'segno' },
          {
            alternateEndings: [1],
            repeatEnd: { count: 2 },
            tempoChanges: [{ position: [1, 2], bpm: 100 }],
          },
          { alternateEndings: [2], direction: 'toCoda' },
          { direction: 'dalSegnoAlCoda', fermatas: [{ position: [0, 1] }] },
          { direction: 'coda' },
        ],
        (b) => [
          b.track('Piano', [
            b.staff([
              b.bar([[n(b, 4, 55)]]),
              b.bar([[n(b, 2, 61), grace(b, 16, 63), n(b, 2, 64)]]),
              b.bar([[tied(b, 1, [64])]]),
              b.bar([[n(b, 1, 63)]], { ottava: '8va' }),
              b.bar([[n(b, 1, 64)]]),
              b.bar([[n(b, 1, 65)]]),
            ]),
          ]),
          drums(b, [
            [[hit(b, [[36]])]],
            ...Array.from({ length: 5 }, () => [
              [hit(b, [[36]]), hit(b, [[42]]), hit(b, [[38]]), hit(b, [[42]])],
            ]),
          ]),
        ],
      ),
    },
    {
      name: 'a repeat end without its own start after an earlier repeat (D1)',
      category: 'structure',
      covers:
        'A10 deferred by A29: alphaTab plays another order; the timeline keeps MHD invariant 7',
      doc: piece(
        'D1',
        [
          {},
          { repeatStart: true },
          { repeatEnd: { count: 2 } },
          {},
          { repeatEnd: { count: 2 } },
          {},
        ],
        (b) => [
          piano(
            b,
            [0, 1, 2, 3, 4, 5].map((i) => [b.quarters(60 + i)]),
          ),
        ],
      ),
      intentional: {
        order:
          'A29 (A10 deferred): alphaTab plays 0 1 2 1 2 3 4 1 2 1 2 3 4 5, MHD 0 1 2 1 2 3 4 3 4 5; the Playback Score reports it',
      },
    },
    // ── Timeline boundaries ─────────────────────────────────────────────────────────────────
    {
      name: 'lead-in: graces before the first beat in two tracks',
      category: 'boundaries',
      covers:
        'negative score ticks, the lead-in from the earliest group, the first playable event at 0 ms',
      doc: piece('LI', [{}, {}], (b) => [
        piano(b, [[[grace(b, 8, 59), grace(b, 8, 57), ...b.quarters(60)]], [b.quarters(62)]]),
        b.track(
          'Flute',
          [b.staff([b.bar([[grace(b, 16, 83), n(b, 1, 84)]]), b.bar([[n(b, 1, 86)]])])],
          {
            instrument: { family: 'woodwinds', midiProgram: 73, percussion: false },
          },
        ),
      ]),
    },
    {
      name: 'a final pickup with a tempo change and pedal marks after its end',
      category: 'boundaries',
      covers: 'the end of the score (no silent tail); D.C. al Fine ending in the pickup',
      doc: piece(
        'FP',
        [
          {
            isAnacrusis: true,
            direction: 'fine',
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 80 },
            ],
          },
          {},
          { direction: 'daCapoAlFine' },
        ],
        (b) => [piano(b, [[[n(b, 4, 60)]], [b.quarters(62)], [[n(b, 1, 64)]]])],
      ),
    },
    {
      name: 'an under-full last bar: its rest is notated silence',
      category: 'boundaries',
      covers: 'intentional trailing silence (invariant 3): the score ends at the nominal bar end',
      doc: piece('UF', [{}, {}], (b) => [piano(b, [[b.quarters(60)], [[n(b, 8, 62)]]])]),
    },
    {
      name: 'a sustain pedal on a two-staff piano across a repeat',
      category: 'boundaries',
      covers: 'P5 pedal in the Playback MIDI (intentional duration difference with NoteEvents)',
      doc: piece('PE', [{ repeatStart: true }, { repeatEnd: { count: 2 } }], (b) => [
        b.track('Piano', [
          b.staff([
            b.bar([[64, 65, 67, 69].map((p) => n(b, 4, p))], {
              sustainPedal: [
                { position: [0, 1], type: 'down' },
                { position: [1, 2], type: 'up' },
              ],
            }),
            b.bar([b.quarters(65)]),
          ]),
          b.staff([b.bar([[n(b, 2, 48), n(b, 2, 43)]]), b.bar([[n(b, 1, 41)]])]),
        ]),
      ]),
      intentional: { noteEvents: [pedalNoteOffs] },
    },
    // ── Percussion ──────────────────────────────────────────────────────────────────────────
    {
      name: 'drum kit: kick, snare, open and closed hi-hat, half-open on 42 and 46, crash',
      category: 'percussion',
      covers: 'GM keys on channel 10; A12 half-open exception',
      doc: piece('PC', [{}, {}], (b) => [
        drums(b, [
          [
            [
              hit(b, [[36], [42]]),
              hit(b, [[38], [42]]),
              hit(b, [[36], [46]]),
              hit(b, [[38], [49]]),
            ],
          ],
          [
            [
              hit(b, [[42, 'halfOpen']]),
              hit(b, [[46, 'halfOpen']]),
              hit(b, [[51]]),
              hit(b, [[57]]),
            ],
          ],
        ]),
      ]),
      intentional: { noteEvents: [halfOpenHiHat], export: [halfOpenHiHat] },
    },
  ];
}

/** The spike's order scenarios (S5 report §4): bar i plays a whole note of pitch 60 + i. */
function wholes(
  prefix: string,
  master: Partial<MasterBar>[],
  extra: (b: Builder) => Track[] = () => [],
) {
  return piece(prefix, master, (b) => [
    piano(
      b,
      master.map((_, i) => [[n(b, 1, 60 + i)]]),
    ),
    ...extra(b),
  ]);
}

export function s5OrderScenarios(): S5Scenario[] {
  const order = (name: string, covers: string, doc: MhdDocument): S5Scenario => ({
    name: `spike ${name}`,
    category: 'structure',
    covers,
    doc,
  });
  return [
    order(
      'sequential (with a transposing bass)',
      'played order 0 1 2 3; a bass with strings and transposition −12',
      wholes('SQ', [{}, {}, {}, {}], (b) => [
        b.track(
          'Bass',
          [
            b.staff(
              [0, 1, 2, 3].map((i) =>
                b.bar([
                  [
                    b.beat([fret(b, 4, i)], { duration: b.duration(2) }),
                    b.beat([fret(b, 3, i)], { duration: b.duration(2) }),
                  ],
                ]),
              ),
              {
                display: { standard: false, tab: true, slash: false, numbered: false },
                stringed: { tuning: [43, 38, 33, 28], capo: 0, fretCount: 20 },
                transpositionPitch: -12,
              },
            ),
          ],
          { instrument: { family: 'bass', midiProgram: 33, percussion: false } },
        ),
      ]),
    ),
    order(
      'repeat',
      'repeat ×2 and a one-bar repeat ×3',
      wholes('RP', [
        {},
        { repeatStart: true },
        { repeatEnd: { count: 2 } },
        {},
        { repeatStart: true, repeatEnd: { count: 3 } },
        {},
      ]),
    ),
    order(
      'repeat-without-start',
      'a repeat end without a start repeats from the beginning',
      wholes('RW', [{}, { repeatEnd: { count: 2 } }, {}]),
    ),
    order(
      'volta',
      'endings [1, 2] and [3] of a repeat ×3',
      wholes('VO', [
        {},
        { repeatStart: true },
        { alternateEndings: [1, 2], repeatEnd: { count: 3 } },
        { alternateEndings: [3] },
        {},
      ]),
    ),
    order(
      'volta-multibar',
      'a two-bar first ending',
      wholes('VM', [
        {},
        { repeatStart: true },
        { alternateEndings: [1] },
        { alternateEndings: [1], repeatEnd: { count: 2 } },
        { alternateEndings: [2] },
        {},
      ]),
    ),
    order(
      'dal-segno',
      'D.S. to the segno',
      wholes('DSG', [{}, { direction: 'segno' }, {}, { direction: 'dalSegno' }, {}]),
    ),
    order(
      'da-capo-al-fine',
      'D.C. al Fine',
      wholes('DCF', [{}, { direction: 'fine' }, {}, { direction: 'daCapoAlFine' }]),
    ),
    order('da-capo', 'D.C.', wholes('DC', [{}, {}, { direction: 'daCapo' }, {}])),
    order(
      'coda',
      'D.S. al Coda with To Coda',
      wholes('CD', [
        {},
        { direction: 'segno' },
        { direction: 'toCoda' },
        { direction: 'dalSegnoAlCoda' },
        { direction: 'coda' },
        {},
      ]),
    ),
    order(
      'da-capo-al-coda',
      'D.C. al Coda',
      wholes('DCC', [
        {},
        { direction: 'toCoda' },
        { direction: 'daCapoAlCoda' },
        { direction: 'coda' },
      ]),
    ),
    order(
      'segno-with-repeat',
      'D.S. back into a repeat ([CONV] 1), Fine',
      wholes('SR', [
        {},
        { direction: 'segno', repeatStart: true },
        { repeatEnd: { count: 2 }, direction: 'fine' },
        { direction: 'dalSegnoAlFine' },
      ]),
    ),
    order(
      'jump-inside-repeat',
      '[CONV] 2',
      wholes('JI', [
        {},
        { repeatStart: true },
        { repeatEnd: { count: 2 }, direction: 'daCapo' },
        {},
      ]),
    ),
    order(
      'segno-segno-double-coda',
      'unreachable markers play in order',
      wholes('SS', [{}, { direction: 'segnoSegno' }, {}, { direction: 'doubleCoda' }, {}]),
    ),
  ];
}

/** Timing surface beyond the spike: performance features and boundary cases. */
export function s5SurfaceScenarios(): S5Scenario[] {
  return [
    {
      name: 'triplet feel (8th) and a straight bar',
      category: 'timing',
      covers: 'alphaTab swings the onsets; the bar grid is unchanged',
      doc: piece('TF', [{ tripletFeel: '8th' }, { tripletFeel: 'none' }], (b) => [
        piano(b, [
          [[60, 62, 64, 65, 67, 69, 71, 72].map((p) => n(b, 8, p))],
          [[60, 62, 64, 65, 67, 69, 71, 72].map((p) => n(b, 8, p))],
        ]),
      ]),
    },
    {
      name: 'trill, tremolo picking and a brushed chord',
      category: 'notes',
      covers: 'several note-ons per note; the Playback brush default (P1)',
      doc: piece('TR', [{}], (b) => [
        guitarTrack(b, [
          [
            [
              b.beat([fret(b, 3, 2, { effects: { trill: { fret: 4, speed: 16 } } })]),
              b.beat([fret(b, 2, 1)], { effects: { tremoloPicking: 16 } }),
              b.beat([fret(b, 3, 0), fret(b, 2, 1), fret(b, 1, 0)], {
                effects: { brush: { direction: 'down' } },
              }),
              b.beat([fret(b, 1, 3)]),
            ],
          ],
        ]),
      ]),
    },
    {
      name: 'tempo in a repeated bar, carried over a D.C., two changes in bar 0',
      category: 'timing',
      covers:
        'A34: changes re-applied per occurrence; the last tempo played continues after a jump',
      doc: piece(
        'TJ',
        [
          {
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 100 },
              { position: [3, 4], bpm: 80 },
            ],
          },
          { repeatStart: true, tempoChanges: [{ position: [1, 4], bpm: 150 }] },
          { repeatEnd: { count: 2 } },
          { direction: 'daCapo' },
          {},
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [b.quarters(62)],
            [b.quarters(64)],
            [b.quarters(65)],
            [[n(b, 1, 67)]],
          ]),
        ],
      ),
    },
    {
      name: 'three passes with endings [1, 2] and [3]; a tempo change in the last ending',
      category: 'structure',
      covers: 'A36/A38 passes; tempo inside an ending',
      doc: piece(
        'EN',
        [
          {},
          { repeatStart: true },
          { alternateEndings: [1, 2], repeatEnd: { count: 3 } },
          { alternateEndings: [3], tempoChanges: [{ position: [1, 2], bpm: 90 }] },
          {},
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [b.quarters(62)],
            [[n(b, 2, 64), n(b, 2, 65)]],
            [b.quarters(67)],
            [[n(b, 1, 69)]],
          ]),
        ],
      ),
    },
    {
      name: 'let ring across a bar line; a tie across a D.C. jump',
      category: 'notes',
      covers:
        'let ring until the next note on the string; ties in written order across a jump (A42)',
      doc: piece('LR', [{}, {}, { direction: 'daCapo' }, {}], (b) => [
        guitarTrack(b, [
          [
            [
              b.beat([fret(b, 1, 0, { effects: { letRing: true } })], { duration: b.duration(2) }),
              b.beat([fret(b, 2, 1, { effects: { letRing: true } })], { duration: b.duration(2) }),
            ],
          ],
          [[b.beat([fret(b, 3, 2)], { duration: b.duration(1) })]],
          [
            [
              b.beat([fret(b, 3, 4)], { duration: b.duration(2) }),
              b.beat([fret(b, 2, 5)], { duration: b.duration(2) }),
            ],
          ],
          [[b.beat([fret(b, 2, 5, { tiedFromPrevious: true })], { duration: b.duration(1) })]],
        ]),
      ]),
      intentional: { export: [retrigger] },
    },
    {
      name: 'a grace before a tied note, four voices, a tempo change inside bar 0 with a lead-in',
      category: 'boundaries',
      covers: 'A40 lead-in with bar 0 tempo events (written lead-in ticks earlier); voices 1–4',
      doc: piece(
        'GT',
        [
          {
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 96 },
            ],
          },
          {},
        ],
        (b) => [
          piano(b, [
            [
              [grace(b, 16, 71), n(b, 2, 72), grace(b, 16, 73), n(b, 2, 74)],
              [n(b, 1, 64)],
              [n(b, 2, 55), n(b, 2, 57)],
              [b.rest(4), n(b, 4, 48), n(b, 2, 50)],
            ],
            [[tied(b, 2, [74]), n(b, 2, 76)], [n(b, 1, 65)], [n(b, 1, 59)], [n(b, 1, 52)]],
          ]),
        ],
      ),
    },
    {
      name: '17 melodic tracks of 17 programs: the A5 plan leaves two out of playback',
      category: 'timing',
      covers: 'A42: NoteEvents for every track, also those the Playback Score leaves out (A5)',
      doc: piece('XT', [{}], (b) =>
        Array.from({ length: 17 }, (_, i) =>
          b.track(`Synth ${i + 1}`, [b.staff([b.bar([b.quarters(48 + i)])])], {
            instrument: { family: 'synth', midiProgram: i, percussion: false },
          }),
        ),
      ),
      intentional: {
        noteEvents: [
          {
            kind: 'extra',
            decision:
              'A42 / A5 (NoteEvents cover every track; the Playback Score leaves out tracks 16 and 17)',
            covers: (d) => d.subject?.key === 48 + 15 || d.subject?.key === 48 + 16,
          },
        ],
        exportFails: 'A53 (limit-exceeded: tracks 16 and 17 have no compatible channel)',
      },
    },
    {
      name: 'drum techniques: rim shots on 38 and 40, choke, ride edge',
      category: 'percussion',
      covers: 'articulations and the GM key the timeline reports (A12; rim shot on 40 is open, A6)',
      doc: piece('DT', [{}], (b) => [
        drums(b, [
          [
            [
              hit(b, [[38, 'rimshot']]),
              hit(b, [[40, 'rimshot']]),
              hit(b, [[49, 'choke']]),
              hit(b, [[51, 'edge'], [53]]),
            ],
          ],
        ]),
      ]),
    },
  ];
}

/** Combinations with a higher risk of divergence (pickups, lead-in and navigation together). */
export function s5CombinationScenarios(): S5Scenario[] {
  return [
    {
      name: 'a repeat starting at a pickup that has a leading grace',
      category: 'boundaries',
      covers: 'lead-in + pickup + repeat of bar 0 (the grace replayed before the second pass)',
      doc: piece(
        'CP',
        [{ isAnacrusis: true, repeatStart: true }, { repeatEnd: { count: 2 } }, {}],
        (b) => [piano(b, [[[grace(b, 16, 59), n(b, 4, 60)]], [b.quarters(62)], [[n(b, 1, 64)]]])],
      ),
    },
    {
      name: 'D.S. al Fine back to a segno on the pickup',
      category: 'structure',
      covers: 'a jump target in the pickup; Fine in bar 1',
      doc: piece(
        'SP',
        [
          { isAnacrusis: true, direction: 'segno' },
          { direction: 'fine' },
          { direction: 'dalSegnoAlFine' },
        ],
        (b) => [piano(b, [[[n(b, 4, 55)]], [b.quarters(60)], [b.quarters(62)]])],
      ),
    },
    {
      name: 'triplet feel with graces and a dotted rhythm',
      category: 'notes',
      covers: 'swing applied by alphaTab together with grace stealing',
      doc: piece('SW', [{ tripletFeel: '8th' }], (b) => [
        piano(b, [
          [
            [
              n(b, 8, 60),
              grace(b, 16, 61),
              n(b, 8, 62),
              n(b, 4, 64, { duration: b.duration(4, 1) }),
              n(b, 8, 65),
              n(b, 4, 67),
            ],
          ],
        ]),
      ]),
    },
    {
      name: 'a pickup (not last) with a change past its end, inside a repeat',
      category: 'timing',
      covers: 'A33: the change falls inside the next bar, on every pass',
      doc: piece(
        'PT',
        [
          {
            isAnacrusis: true,
            repeatStart: true,
            tempoChanges: [
              { position: [0, 1], bpm: 120 },
              { position: [1, 2], bpm: 80 },
            ],
          },
          { repeatEnd: { count: 2 } },
          {},
        ],
        (b) => [piano(b, [[[n(b, 4, 59)]], [b.quarters(60)], [[n(b, 1, 62)]]])],
      ),
    },
    {
      name: 'four 16th graces at the start of a repeated bar and of its ending',
      category: 'notes',
      covers:
        'groups above three (30 ticks each) taking time from the written previous bar, per pass',
      doc: piece(
        'RG',
        [
          {},
          { repeatStart: true },
          { alternateEndings: [1], repeatEnd: { count: 2 } },
          { alternateEndings: [2] },
        ],
        (b) => [
          piano(b, [
            [b.quarters(60)],
            [[grace(b, 16, 70), grace(b, 16, 71), grace(b, 16, 72), grace(b, 16, 73), n(b, 1, 74)]],
            [b.quarters(62)],
            [[grace(b, 16, 75), grace(b, 16, 76), grace(b, 16, 77), grace(b, 16, 78), n(b, 1, 79)]],
          ]),
        ],
      ),
    },
  ];
}
