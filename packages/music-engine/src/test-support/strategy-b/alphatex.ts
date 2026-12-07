// Strategy B oracle (ADR-0002 A1, A27): MHD v1 → alphaTex 1.9 text. Test support only, never a
// production dependency; not part of the build.
//
// Independence: this file derives every value from the MHD document and from MHD semantics as the
// specifications state them (ADR-0002 A3, A4, A12, A20–A23; MUSIC_ENGINE.md §3, §4.1b), written
// out again here. It imports no production code: no `src/render` or `src/import` module, and no
// music-model function (`validateDocument`, `writtenKeySignature`, `writtenSpelling`,
// `effectiveDynamics`). Only music-model *types* are imported. Values reach alphaTab through
// alphaTab's own alphaTex importer, never through the model API Strategy A uses.
//
// What alphaTex 1.9.0 cannot express is recorded as an `OracleGap` with the MHD ids involved and is
// not written. `oracle.ts` removes exactly those elements from a copy of the input, and both
// strategies are compared on that copy (see `reduce.ts`).
import type {
  Bar,
  Beat,
  KeySignature,
  MasterBar,
  MhdDocument,
  Note,
  Staff,
  TimeSignature,
  Track,
} from '@musichub/music-model';

/** A feature this oracle cannot express in alphaTex, so the comparison cannot check it. */
export type OracleGap = {
  /** Which A-vs-B difference this gap explains (see `compare.ts`). */
  kind: 'slur' | 'percussion-custom' | 'ending' | 'harmonic' | 'fingering';
  mhdIds: string[];
  detail: string;
};

/** alphaTex 1.9.0 `\\ae` accepts endings 1–31 (32 is out of its range although the mask holds it). */
export const MAX_TEX_ENDING = 31;

/** Ticks per quarter note (MUSIC_ENGINE.md §3.1; alphaTab uses the same resolution). */
const TICKS_PER_QUARTER = 960;

type Spelling = NonNullable<Note['spelling']>;
type Dynamic = NonNullable<Beat['dynamic']>;

// ---------------------------------------------------------------------------------------------
// alphaTex vocabulary (alphaTab 1.9.0 alphaTex parser, AlphaTex1EnumMappings). Written here from
// the alphaTex syntax, not from the production enum tables.

const CLEF_TEX: Readonly<Record<NonNullable<Bar['clef']>, string>> = {
  G2: 'g2',
  F4: 'f4',
  C3: 'c3',
  C4: 'c4',
  neutral: 'neutral',
};
const MAJOR_KEYS = [
  'cb',
  'gb',
  'db',
  'ab',
  'eb',
  'bb',
  'f',
  'c',
  'g',
  'd',
  'a',
  'e',
  'b',
  'f#',
  'c#',
];
const MINOR_KEYS = [
  'abminor',
  'ebminor',
  'bbminor',
  'fminor',
  'cminor',
  'gminor',
  'dminor',
  'aminor',
  'eminor',
  'bminor',
  'f#minor',
  'c#minor',
  'g#minor',
  'd#minor',
  'a#minor',
];
/** MHD `toCoda` is the "Da Coda" jump (MUSIC_ENGINE.md §3.2). */
const DIRECTION_TEX: Readonly<Record<NonNullable<MasterBar['direction']>, string>> = {
  segno: 'segno',
  segnoSegno: 'segnosegno',
  coda: 'coda',
  doubleCoda: 'doublecoda',
  fine: 'fine',
  daCapo: 'dacapo',
  daCapoAlFine: 'dacapoalfine',
  daCapoAlCoda: 'dacapoalcoda',
  dalSegno: 'dalsegno',
  dalSegnoAlFine: 'dalsegnoalfine',
  dalSegnoAlCoda: 'dalsegnoalcoda',
  toCoda: 'dacoda',
};
const TRIPLET_FEEL_TEX: Readonly<Record<NonNullable<MasterBar['tripletFeel']>, string>> = {
  none: 'none',
  '8th': 'triplet8th',
  '16th': 'triplet16th',
  dotted8th: 'dotted8th',
  dotted16th: 'dotted16th',
  scottish8th: 'scottish8th',
  scottish16th: 'scottish16th',
};
const HARMONIC_TEX = {
  natural: 'nh',
  artificial: 'ah',
  pinch: 'ph',
  tap: 'th',
  semi: 'sh',
  feedback: 'fh',
} as const;
const SLIDE_OUT_TEX = { shift: 'ss', legato: 'sl', outUp: 'sou', outDown: 'sod' } as const;
const SLIDE_IN_TEX = { intoFromBelow: 'sib', intoFromAbove: 'sia' } as const;
/** alphaTex `rf n`: thumb (p) 1 … little finger (c) 5. */
const RIGHT_FINGER_TEX = { p: 1, i: 2, m: 3, a: 4, c: 5 } as const;
/**
 * alphaTex `lf n` counts from the thumb (1 thumb, 2 index, 3 middle, 4 ring, 5 little). MHD counts
 * the fretting fingers (ADR-0002 A49): 1 index, 2 middle, 3 ring, 4 little, 5 thumb; 0 (open string
 * / no left-hand finger) has no alphaTex form and is an oracle gap.
 */
const LEFT_FINGER_TEX: Readonly<Record<number, number>> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 1 };
/** alphaTex `tp n`: number of tremolo marks; an eighth-note tremolo has one mark. */
const TREMOLO_MARKS_TEX = { 8: 1, 16: 2, 32: 3 } as const;
/** alphaTex accidental modes (`acc`) for a written alteration. */
const ACCIDENTAL_TEX: Readonly<Record<number, string>> = {
  [-2]: 'forcedoubleflat',
  [-1]: 'forceflat',
  0: 'forcenatural',
  1: 'forcesharp',
  2: 'forcedoublesharp',
};
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const STEP_FIFTHS: Readonly<Record<Spelling['step'], number>> = {
  F: -1,
  C: 0,
  G: 1,
  D: 2,
  A: 3,
  E: 4,
  B: 5,
};
const FIFTHS_STEP = ['F', 'C', 'G', 'D', 'A', 'E', 'B'] as const;
const STEP_SEMITONE: Readonly<Record<Spelling['step'], number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * alphaTab's percussion articulations by their alphaTab names (PercussionMapper names, used with
 * `\articulation defaults`). MHD semantics (schema `DRUM_TECHNIQUES`, ADR-0002 A12): the GM key
 * selects the instrument, a technique only adds what GM has no key for. GM 42 and 46 with
 * `halfOpen` share alphaTab's only half-open hi-hat (A12). The plain hit of ride 2 (GM 59) is
 * "Ride (middle) 2": alphaTab's articulation numbered 59 is its edge.
 */
const TECHNIQUE_ARTICULATION: Readonly<Record<string, string>> = {
  'halfOpen:42': 'Hi-Hat (half)',
  'halfOpen:46': 'Hi-Hat (half)',
  'rimshot:38': 'Snare (rim shot)',
  'edge:51': 'Ride (edge)',
  'edge:59': 'Ride (edge) 2',
  'choke:49': 'Crash high (choke)',
  'choke:52': 'China (choke)',
  'choke:55': 'Splash (choke)',
  'choke:57': 'Crash medium (choke)',
};
const PLAIN_ARTICULATION: Readonly<Record<number, string>> = { 59: 'Ride (middle) 2' };

// ---------------------------------------------------------------------------------------------
// Small helpers.

const mod = (value: number, divisor: number): number => ((value % divisor) + divisor) % divisor;

function quote(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Shortest round-trip decimal; alphaTex reads numbers with parseFloat and has no exponents. */
function num(value: number): string {
  const text = String(value);
  if (text.includes('e')) throw new Error(`alphaTex cannot write ${text}`);
  return text;
}

function pitchName(pitch: number): string {
  return `${NOTE_NAMES[mod(pitch, 12)] ?? 'C'}${Math.floor(pitch / 12) - 1}`;
}

/** Duration of a rhythmic value in ticks, as an exact fraction [numerator, denominator]. */
function durationTicks(duration: Beat['duration']): [number, number] {
  let numerator = (TICKS_PER_QUARTER * 4) / duration.value;
  let denominator = 1;
  if (duration.dots === 1) [numerator, denominator] = [numerator * 3, 2];
  if (duration.dots === 2) [numerator, denominator] = [numerator * 7, 4];
  if (duration.tuplet) {
    numerator *= duration.tuplet.normal;
    denominator *= duration.tuplet.actual;
  }
  return [numerator, denominator];
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

// ---------------------------------------------------------------------------------------------
// MHD semantics, derived again from the specifications.

/** Values in force at every master bar: MHD stores changes only (invariant 8: bar 0 sets them). */
function inForce<T>(doc: MhdDocument, read: (bar: MasterBar) => T | undefined, start: T): T[] {
  let current = start;
  return doc.masterBars.map((bar) => (current = read(bar) ?? current));
}

/**
 * A22 written key: shift by −transpositionPitch semitones (octaves do not count); the fifths step
 * is 7 × shift mod 12; of the two enharmonic candidates the one with fewer accidentals wins; at a
 * ±6 tie the concert key's sign decides, sharps for C. The mode is unchanged.
 */
export function writtenKey(concert: KeySignature, transpositionPitch: number): KeySignature {
  const shift = mod(-transpositionPitch, 12);
  const up = concert.fifths + mod(7 * shift, 12);
  const down = up - 12;
  let fifths: number;
  if (Math.abs(up) !== Math.abs(down)) fifths = Math.abs(up) < Math.abs(down) ? up : down;
  else fifths = concert.fifths < 0 ? -Math.abs(up) : Math.abs(up);
  return { fifths, mode: concert.mode };
}

/**
 * A22 (Q1) written spelling: moved along the line of fifths by the same step as the staff's written
 * key. When that needs more than a double accidental, the same pitch class closest to the written
 * key on the line of fifths is used.
 */
export function writtenAlter(
  spelling: Spelling,
  concert: KeySignature,
  transpositionPitch: number,
): number {
  const written = writtenKey(concert, transpositionPitch);
  const position =
    STEP_FIFTHS[spelling.step] + 7 * spelling.alter + written.fifths - concert.fifths;
  const alterOf = (p: number) => (p - (mod(p + 1, 7) - 1)) / 7;
  if (Math.abs(alterOf(position)) <= 2) return alterOf(position);
  let best = position;
  for (let k = -3; k <= 3; k++) {
    const candidate = position + 12 * k;
    if (Math.abs(alterOf(candidate)) > 2) continue;
    if (
      Math.abs(alterOf(best)) > 2 ||
      Math.abs(candidate - written.fifths) < Math.abs(best - written.fifths)
    ) {
      best = candidate;
    }
  }
  return alterOf(best);
}

/** The note name that `writtenAlter` gives (for messages only). */
export function stepOfPosition(position: number): string {
  return FIFTHS_STEP[mod(position + 1, 7)] ?? '?';
}

/**
 * A23 effective dynamic of every beat of a staff: f before the first mark; a mark applies from its
 * beat on for the same voice number on the same staff, across bars, in score order. Rests and
 * grace beats carry it; a voice missing from a bar keeps its state.
 */
export function staffDynamics(staff: Staff): Map<string, Dynamic> {
  const state: Dynamic[] = [];
  const result = new Map<string, Dynamic>();
  for (const bar of staff.bars) {
    bar.voices.forEach((voice, index) => {
      for (const beat of voice.beats) {
        if (beat.dynamic) state[index] = beat.dynamic;
        result.set(beat.id, state[index] ?? 'f');
      }
    });
  }
  return result;
}

/**
 * Bar-0 clef of a staff that sets none (MUSIC_ENGINE.md §4.1b *Adapter rules*): percussion
 * neutral, bass F4, the second staff of a piano or synth track F4, otherwise G2.
 */
function defaultClef(track: Track, staffIndex: number): NonNullable<Bar['clef']> {
  if (track.instrument.percussion) return 'neutral';
  if (track.instrument.family === 'bass') return 'F4';
  if (
    (track.instrument.family === 'piano' || track.instrument.family === 'synth') &&
    staffIndex === 1
  )
    return 'F4';
  return 'G2';
}

/**
 * A4: the tick of every fermata that a non-grace beat starts at exactly (onsets are exact MHD
 * fractions, not alphaTab's rounded ticks). A fermata that is not on a whole tick or on no beat
 * start is not written (Strategy A reports it).
 */
function fermataBeats(doc: MhdDocument, times: readonly TimeSignature[]): Map<string, string> {
  const result = new Map<string, string>();
  doc.masterBars.forEach((masterBar, barIndex) => {
    const time = times[barIndex] ?? { numerator: 4, denominator: 4 };
    for (const fermata of masterBar.fermatas ?? []) {
      const numerator = fermata.position[0] * TICKS_PER_QUARTER * 4 * time.numerator;
      const denominator = fermata.position[1] * time.denominator;
      if (numerator % denominator !== 0) continue;
      const tick = numerator / denominator;
      const beat = firstBeatAt(doc, barIndex, tick);
      if (beat && !result.has(beat)) result.set(beat, fermata.type ?? 'medium');
    }
  });
  return result;
}

function firstBeatAt(doc: MhdDocument, barIndex: number, tick: number): string | undefined {
  for (const track of doc.tracks) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[barIndex]?.voices ?? []) {
        let onset: [number, number] = [0, 1];
        for (const beat of voice.beats) {
          if (beat.grace) continue;
          if (onset[1] === 1 && onset[0] === tick) return beat.id;
          const [n, d] = durationTicks(beat.duration);
          const sum: [number, number] = [onset[0] * d + n * onset[1], onset[1] * d];
          const divisor = gcd(sum[0], sum[1]);
          onset = [sum[0] / divisor, sum[1] / divisor];
        }
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Generation.

type StaffContext = {
  doc: MhdDocument;
  track: Track;
  trackIndex: number;
  staff: Staff;
  staffIndex: number;
  concertKeys: readonly KeySignature[];
  times: readonly TimeSignature[];
  fermatas: ReadonlyMap<string, string>;
  dynamics: ReadonlyMap<string, Dynamic>;
  /** Slur id per note id: alphaTex links two notes that carry the same `slur` name. */
  slurs: ReadonlyMap<string, string[]>;
  firstBeatOfTrack: string | undefined;
  purpose: OraclePurpose;
  /** GM keys with an alphaTab articulation of the same number that sounds as that key. */
  plainKeys: ReadonlySet<number>;
};

export type OracleTex = { tex: string; gaps: OracleGap[] };

/**
 * MHD → alphaTex. `plainKeys`: GM keys alphaTab has an articulation of the same number for that
 * sounds as the key (read by `oracle.ts` from alphaTab itself). Throws for documents the oracle does not handle (reported by the caller). */
export type OraclePurpose = 'render' | 'playback';

export function mhdToAlphaTex(
  doc: MhdDocument,
  plainKeys: ReadonlySet<number>,
  purpose: OraclePurpose = 'render',
): OracleTex {
  const gaps: OracleGap[] = [];
  const out: string[] = [];
  const meta = doc.meta;
  const metaTags: [string, string | undefined][] = [
    ['title', meta.title],
    ['subtitle', meta.subtitle],
    ['artist', meta.artist],
    ['album', meta.album],
    ['music', meta.composer],
    ['words', meta.lyricist],
    ['tab', meta.transcriber],
    ['copyright', meta.copyright],
    ['notices', meta.notes],
  ];
  for (const [tag, value] of metaTags) if (value) out.push(`\\${tag} (${quote(value)})`);

  const times = inForce<TimeSignature>(doc, (bar) => bar.timeSignature, {
    numerator: 4,
    denominator: 4,
  });
  const concertKeys = inForce<KeySignature>(doc, (bar) => bar.keySignature, {
    fifths: 0,
    mode: 'major',
  });
  const fermatas = fermataBeats(doc, times);
  doc.masterBars.forEach((masterBar) => {
    const above = (masterBar.alternateEndings ?? []).filter((ending) => ending > MAX_TEX_ENDING);
    if (above.length > 0) {
      gaps.push({
        kind: 'ending',
        mhdIds: [masterBar.id],
        detail: `alphaTex \\ae accepts endings 1–${MAX_TEX_ENDING}; ending ${above.join(', ')} cannot be written`,
      });
    }
  });

  doc.tracks.forEach((track, trackIndex) => {
    const props = [
      `volume ${Math.round(track.mixer.volume * 16)}`,
      `balance ${Math.round((track.mixer.pan + 1) * 8)}`,
      track.instrument.percussion
        ? 'instrument percussion'
        : `instrument ${track.instrument.midiProgram}`,
    ];
    if (track.instrument.bank) props.push(`bank ${track.instrument.bank}`);
    if (track.mixer.mute) props.push('mute');
    if (track.mixer.solo) props.push('solo');
    const names = track.shortName
      ? `${quote(track.name)} ${quote(track.shortName)}`
      : quote(track.name);
    out.push(`\\track (${names}) { ${props.join(' ')} }`);
    const slurs = trackSlurs(track, gaps);
    track.staves.forEach((staff, staffIndex) => {
      writeStaff(out, gaps, {
        doc,
        track,
        trackIndex,
        staff,
        staffIndex,
        concertKeys,
        times,
        fermatas,
        dynamics: staffDynamics(staff),
        slurs,
        plainKeys,
        purpose,
        firstBeatOfTrack: track.staves[0]?.bars[0]?.voices[0]?.beats[0]?.id,
      });
    });
  });
  return { tex: out.join('\n'), gaps };
}

/** Text position of a note: staff, voice, bar, beat, note (alphaTex writes voice by voice). */
type TextPosition = { staff: number; order: number };

function notePositions(track: Track): Map<string, TextPosition> {
  const positions = new Map<string, TextPosition>();
  track.staves.forEach((staff, staffIndex) => {
    let order = 0;
    const voices = Math.max(1, ...staff.bars.map((bar) => bar.voices.length));
    for (let voice = 0; voice < voices; voice++) {
      for (const bar of staff.bars) {
        for (const beat of bar.voices[voice]?.beats ?? []) {
          for (const note of beat.notes)
            positions.set(note.id, { staff: staffIndex, order: order++ });
        }
      }
    }
  });
  return positions;
}

/**
 * A21: alphaTab holds one slur origin and one destination per note; slurs are taken in
 * `Track.slurs` order and one that shares a start or an end with an earlier one cannot be held.
 * alphaTex links the first note carrying a slur name to the second one in text order, per staff,
 * so a cross-staff slur, or one whose end is written before its start (another voice), cannot be
 * written: that is an oracle gap, not an expectation.
 */
function trackSlurs(track: Track, gaps: OracleGap[]): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const positions = notePositions(track);
  const starts = new Set<string>();
  const ends = new Set<string>();
  for (const slur of track.slurs ?? []) {
    if (starts.has(slur.from) || ends.has(slur.to)) continue;
    starts.add(slur.from);
    ends.add(slur.to);
    const from = positions.get(slur.from);
    const to = positions.get(slur.to);
    if (!from || !to || from.staff !== to.staff || from.order >= to.order) {
      gaps.push({
        kind: 'slur',
        mhdIds: [slur.id, slur.from, slur.to],
        detail:
          !from || !to || from.staff !== to.staff
            ? 'alphaTex links slurs within one staff only'
            : 'alphaTex links a slur from the note written first; this slur ends in an earlier-written voice',
      });
      continue;
    }
    const name = `s${result.size + 1}_${slur.id.replace(/[^A-Za-z0-9]/g, '')}`;
    for (const id of [slur.from, slur.to]) result.set(id, [...(result.get(id) ?? []), name]);
  }
  return result;
}

function writeStaff(out: string[], gaps: OracleGap[], context: StaffContext): void {
  const { doc, track, staff, staffIndex, trackIndex } = context;
  const percussion = track.instrument.percussion;
  const display = [
    staff.display.standard ? 'score' : '',
    staff.display.tab ? 'tabs' : '',
    staff.display.slash ? 'slash' : '',
    staff.display.numbered ? 'numbered' : '',
  ].filter(Boolean);
  out.push(`  \\staff { ${display.join(' ')} }`);
  if (!percussion && staff.stringed) {
    // alphaTex lists the strings from the highest, as MHD does (string 1 = highest).
    out.push(`    \\tuning (${staff.stringed.tuning.map(pitchName).join(' ')})`);
    if (staff.stringed.capo) out.push(`    \\capo (${staff.stringed.capo})`);
  }
  // MHD transposition is display-only (A22); alphaTex `\displaytranspose n` stores −n. Always
  // explicit, because the importer otherwise applies a default per MIDI program.
  out.push(`    \\displaytranspose (${percussion ? 0 : -(staff.transpositionPitch ?? 0)})`);
  if (percussion) out.push('    \\articulation defaults');

  const voiceCount = Math.max(1, ...staff.bars.map((bar) => bar.voices.length));
  const masterMeta = trackIndex === 0 && staffIndex === 0;
  for (let voiceIndex = 0; voiceIndex < voiceCount; voiceIndex++) {
    out.push('    \\voice');
    let clef: NonNullable<Bar['clef']> | undefined;
    let key: KeySignature | undefined;
    staff.bars.forEach((bar, barIndex) => {
      const metas: string[] = [];
      const masterBar = doc.masterBars[barIndex];
      if (masterMeta && voiceIndex === 0 && masterBar) metas.push(...masterBarMeta(doc, barIndex));
      if (voiceIndex === 0) {
        const nextClef = bar.clef ?? clef ?? defaultClef(track, staffIndex);
        if (nextClef !== clef) metas.push(`\\clef (${CLEF_TEX[nextClef]})`);
        clef = nextClef;
        const concert = context.concertKeys[barIndex] ?? { fifths: 0, mode: 'major' };
        const written: KeySignature = percussion
          ? { fifths: 0, mode: 'major' }
          : writtenKey(concert, staff.transpositionPitch ?? 0);
        if (!key || key.fifths !== written.fifths || key.mode !== written.mode) {
          const names = written.mode === 'major' ? MAJOR_KEYS : MINOR_KEYS;
          metas.push(`\\ks (${names[written.fifths + 7] ?? 'c'})`);
        }
        key = written;
        for (const pedal of bar.sustainPedal ?? []) {
          metas.push(
            `\\${pedal.type === 'down' ? 'spd' : 'spu'} (${num(pedal.position[0] / pedal.position[1])})`,
          );
        }
      }
      const voice = bar.voices[voiceIndex];
      const beats = (voice?.beats ?? []).map((beat) => beatTex(beat, bar, barIndex, context, gaps));
      const separator = barIndex < staff.bars.length - 1 ? ' |' : '';
      out.push(`      ${[...metas, ...beats].join(' ')}${separator}`);
    });
  }
}

function masterBarMeta(doc: MhdDocument, barIndex: number): string[] {
  const metas: string[] = [];
  const masterBar = doc.masterBars[barIndex];
  if (!masterBar) return metas;
  if (masterBar.timeSignature) {
    metas.push(
      `\\ts (${masterBar.timeSignature.numerator} ${masterBar.timeSignature.denominator})`,
    );
  }
  if (masterBar.isAnacrusis) metas.push('\\ac');
  if (masterBar.repeatStart) metas.push('\\ro');
  const endings = (masterBar.alternateEndings ?? []).filter((ending) => ending <= MAX_TEX_ENDING);
  if (endings.length > 0) metas.push(`\\ae (${endings.join(' ')})`);
  if (masterBar.repeatEnd) metas.push(`\\rc (${masterBar.repeatEnd.count})`);
  if (masterBar.tripletFeel) metas.push(`\\tf (${TRIPLET_FEEL_TEX[masterBar.tripletFeel]})`);
  if (masterBar.section) {
    metas.push(
      `\\section (${quote(masterBar.section.letter ?? '')} ${quote(masterBar.section.text)})`,
    );
  }
  if (masterBar.direction) metas.push(`\\jump (${DIRECTION_TEX[masterBar.direction]})`);
  for (const tempo of masterBar.tempoChanges ?? []) {
    const ratio = tempo.position[0] / tempo.position[1];
    const label = tempo.label === undefined ? '' : ` ${quote(tempo.label)}`;
    metas.push(`\\tempo (${num(tempo.bpm)}${label} ${num(ratio)})`);
  }
  return metas;
}

function beatTex(
  beat: Beat,
  bar: Bar,
  barIndex: number,
  context: StaffContext,
  gaps: OracleGap[],
): string {
  const percussion = context.track.instrument.percussion;
  const notes = beat.notes.map((note) => noteTex(note, barIndex, context, gaps));
  // A lone number is read as `fret.string`, so percussion notes are always written as a chord.
  const value =
    beat.rest || notes.length === 0
      ? 'r'
      : notes.length === 1 && !percussion
        ? (notes[0] ?? 'r')
        : `(${notes.join(' ')})`;
  const props: string[] = [];
  const duration = beat.duration;
  if (duration.dots === 1) props.push('d');
  if (duration.dots === 2) props.push('dd');
  if (duration.tuplet) props.push(`tu (${duration.tuplet.actual} ${duration.tuplet.normal})`);
  if (beat.grace) props.push(beat.grace === 'onBeat' ? 'gr ob' : 'gr bb');
  props.push(`dy ${context.dynamics.get(beat.id) ?? 'f'}`);
  if (beat.text !== undefined) props.push(`txt ${quote(beat.text)}`);
  beat.lyrics?.forEach((line, index) => props.push(`lyrics (${index} ${quote(line)})`));
  const effects = beat.effects;
  if (effects) {
    if (effects.vibrato) props.push(effects.vibrato === 'wide' ? 'vw' : 'v');
    if (effects.tremoloPicking) props.push(`tp ${TREMOLO_MARKS_TEX[effects.tremoloPicking]}`);
    if (effects.pickStroke) props.push(effects.pickStroke === 'up' ? 'su' : 'sd');
    if (effects.brush) {
      const tag = effects.brush.direction === 'up' ? 'bu' : 'bd';
      if (effects.brush.duration) {
        const ticks = durationTicks(effects.brush.duration);
        props.push(`${tag} ${num(ticks[0] / ticks[1])}`);
      } else if (context.purpose === 'playback') {
        // P1 (A28): in the Playback Score an absent span is alphaTex's own default, so `bu`/`bd`
        // is written without a value and alphaTab's importer computes it.
        props.push(tag);
      } else {
        // Render Score: an absent span is span 0 (MUSIC_ENGINE.md §4.1b adapter rule).
        props.push(`${tag} 0`);
      }
    }
    if (effects.tap) props.push('tt');
    if (effects.slap) props.push('s');
    if (effects.pop) props.push('p');
    if (effects.fadeIn) props.push('f');
    if (effects.whammy) {
      props.push(`tbe (custom ${effects.whammy.map((p) => `${p.offset} ${p.value}`).join(' ')})`);
    }
    if (effects.crescendo) props.push(effects.crescendo === 'crescendo' ? 'cre' : 'dec');
  }
  const fermata = context.fermatas.get(beat.id);
  if (fermata) props.push(`fermata (${fermata})`);
  // A3: the ottava is a display-only line on every beat of the bar, never the clef ottava.
  if (bar.ottava) props.push(`ot ${bar.ottava}`);
  // `instrument percussion` gives the first beat an instrument automation of program 25; the MHD
  // program of the track is written explicitly instead.
  if (context.track.instrument.percussion && beat.id === context.firstBeatOfTrack) {
    props.push(`instrument ${context.track.instrument.midiProgram}`);
  }
  return `${value}.${duration.value}${props.length > 0 ? ` {${props.join(' ')}}` : ''}`;
}

function noteTex(note: Note, barIndex: number, context: StaffContext, gaps: OracleGap[]): string {
  const { staff, track } = context;
  const props: string[] = [];
  let value: string;
  if (track.instrument.percussion) {
    value = percussionValue(note, context, gaps);
  } else if (staff.stringed && note.string !== undefined && note.fret !== undefined) {
    value = `${note.fret}.${note.string}`;
  } else {
    value = pitchName(note.pitch ?? 60);
  }
  if (note.tiedFromPrevious) props.push('t');
  const effects = note.effects;
  if (effects) {
    if (effects.bend)
      props.push(`be (custom ${effects.bend.map((p) => `${p.offset} ${p.value}`).join(' ')})`);
    if (effects.slideOut) props.push(SLIDE_OUT_TEX[effects.slideOut]);
    if (effects.slideIn) props.push(SLIDE_IN_TEX[effects.slideIn]);
    if (effects.hammerPullOrigin) props.push('h');
    if (effects.palmMute) props.push('pm');
    if (effects.letRing) props.push('lr');
    if (effects.deadNote) props.push('x');
    if (effects.ghost) props.push('g');
    if (effects.staccato) props.push('st');
    // A20: one accentuation per note; the accent wins over the tenuto.
    if (effects.accent) props.push(effects.accent === 'heavy' ? 'hac' : 'ac');
    else if (effects.tenuto) props.push('ten');
    if (effects.harmonic) {
      const tag = HARMONIC_TEX[effects.harmonic.type];
      const fret = effects.harmonic.fret;
      if (tag !== 'nh') {
        props.push(fret !== undefined ? `${tag} ${num(harmonicNode(fret))}` : tag);
      } else if (fret !== undefined && fret !== note.fret) {
        // alphaTex `nh` takes no value: alphaTab sets the node from the note's fret.
        gaps.push({
          kind: 'harmonic',
          mhdIds: [note.id],
          detail: `alphaTex nh has no value; harmonic fret ${fret} differs from the note fret ${String(note.fret)}`,
        });
      } else if (note.fret !== undefined) {
        // Owner decision D1: a natural harmonic without its own fret is at the note's fret; `nh`
        // lets alphaTab's importer derive the value from that fret. Without any fret no natural
        // harmonic is written (D1: no value is invented).
        props.push('nh');
      }
    }
    if (effects.vibrato) props.push(effects.vibrato === 'wide' ? 'vw' : 'v');
    // alphaTex `tr (fret speed)` is relative to the note's string, so it needs string and fret.
    if (effects.trill && staff.stringed && note.string !== undefined && note.fret !== undefined) {
      props.push(`tr (${effects.trill.fret} ${effects.trill.speed})`);
    }
    const left = effects.fingering?.left;
    if (left !== undefined) {
      const tex = LEFT_FINGER_TEX[left];
      if (tex !== undefined) props.push(`lf ${tex}`);
      else
        gaps.push({
          kind: 'fingering',
          mhdIds: [note.id],
          detail: `alphaTex lf has no value for left-hand finger ${left} (open string / no finger)`,
        });
    }
    if (effects.fingering?.right) props.push(`rf ${RIGHT_FINGER_TEX[effects.fingering.right]}`);
  }
  for (const name of context.slurs.get(note.id) ?? []) props.push(`slur ${name}`);
  if (!track.instrument.percussion) {
    // A22: a usable spelling is forced as its written alteration. Otherwise alphaTab decides
    // (mode default); written explicitly because a sharp in a generated name would force one.
    const alter = spellingAlter(note, barIndex, context);
    props.push(`acc ${alter === undefined ? 'default' : (ACCIDENTAL_TEX[alter] ?? 'default')}`);
  }
  return `${value}${props.length > 0 ? ` {${props.join(' ')}}` : ''}`;
}

/**
 * The fret position of a harmonic's node for an MHD harmonic fret. alphaTab gives the exact node
 * position for the frets where it differs from the fret (2.4, 3.2, 8.2, 9.6; alphaTab
 * `ModelUtils.deltaFretToHarmonicValue`); other frets are used as given.
 */
function harmonicNode(fret: number): number {
  const nodes: Readonly<Record<number, number>> = { 2: 2.4, 3: 3.2, 8: 8.2, 10: 9.6 };
  return nodes[fret] ?? fret;
}

/** The forced written alteration of a spelled note, or undefined when the spelling is unusable. */
function spellingAlter(note: Note, barIndex: number, context: StaffContext): number | undefined {
  const spelling = note.spelling;
  if (!spelling) return undefined;
  const { staff } = context;
  let sounding = note.pitch;
  if (staff.stringed && note.string !== undefined && note.fret !== undefined) {
    const open = staff.stringed.tuning[note.string - 1];
    sounding = open === undefined ? undefined : open + staff.stringed.capo + note.fret;
  }
  if (sounding === undefined) return undefined;
  if (mod(STEP_SEMITONE[spelling.step] + spelling.alter, 12) !== mod(sounding, 12))
    return undefined;
  const concert = context.concertKeys[barIndex] ?? { fifths: 0, mode: 'major' };
  return writtenAlter(spelling, concert, staff.transpositionPitch ?? 0);
}

function percussionValue(note: Note, context: StaffContext, gaps: OracleGap[]): string {
  const key = note.pitch ?? 0;
  const technique = note.drumTechnique
    ? TECHNIQUE_ARTICULATION[`${note.drumTechnique}:${key}`]
    : undefined;
  const name = technique ?? PLAIN_ARTICULATION[key];
  if (name) return quote(name);
  if (!context.plainKeys.has(key)) {
    gaps.push({
      kind: 'percussion-custom',
      mhdIds: [note.id],
      detail: `GM key ${key} has no alphaTab articulation; alphaTex can name built-in articulations only`,
    });
  }
  return String(key);
}
