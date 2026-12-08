// alphaTab Bar / Voice / Beat / Note of one staff → MHD (MUSIC_ENGINE.md §4.1a).
import * as alphaTab from '@coderline/alphatab';
import type {
  Bar,
  Beat,
  BendPoint,
  KeySignature,
  MasterBar,
  Note,
  Voice,
} from '@musichub/music-model';
import type { DiagnosticLocation } from '../diagnostics/diagnostic.js';
import type { ImportContext } from './context.js';
import {
  ACCENT_HEAVY,
  ACCENT_NORMAL,
  ACCENT_TENUTO,
  ACCIDENTAL_FORCE_NONE,
  BRUSHES,
  CLEFS,
  CRESCENDOS,
  DURATION_VALUES,
  DYNAMICS,
  DYNAMIC_NAMES,
  FADE_IN,
  FINGER_UNKNOWN,
  FORCED_ALTER,
  GRACE_BEFORE_BEAT,
  GRACE_BEND,
  GRACE_ON_BEAT,
  HARMONICS,
  LEFT_FINGERS,
  OTTAVAS,
  OTTAVA_REGULAR,
  PEDAL_DOWN,
  PEDAL_UP,
  PICK_STROKES,
  RIGHT_FINGERS,
  SLIDES_IN,
  SLIDES_OUT,
  TREMOLO_MARKS,
  VIBRATOS,
} from './enums.js';
import { soundingSpelling, spellingWithAlter } from './keys.js';
import { nominalTicks } from './master-bars.js';
import { percussionNote } from './percussion.js';
import { durationForTicks, positionOf } from './positions.js';

type AtStaff = alphaTab.model.Staff;
type AtBar = alphaTab.model.Bar;
type AtBeat = alphaTab.model.Beat;
type AtNote = alphaTab.model.Note;

export type StaffKind = 'stringed' | 'pitched' | 'percussion';

/** MHD voices per bar (MUSIC_ENGINE.md §3.2). */
const MAX_VOICES = 4;

const BEAT_DEFAULTS = new alphaTab.model.Beat();
const BAR_DEFAULTS = new alphaTab.model.Bar();

/** alphaTab `BarLineStyle` values that MHD repeats and the final bar imply. */
const BAR_LINE_AUTOMATIC = 0;
const BAR_LINE_HEAVY_LIGHT = 5;
const BAR_LINE_LIGHT_HEAVY = 6;
/** alphaTab `AutomationType.Instrument`. */
const AUTOMATION_INSTRUMENT = 2;
/** alphaTab `AutomationType.Bank`. */
const AUTOMATION_BANK = 5;

/** Beat fields MHD has no form for, with the feature they are reported under. */
const UNSUPPORTED_BEAT_FIELDS: readonly [keyof AtBeat, string][] = [
  ['golpe', 'golpe'],
  ['wahPedal', 'wah pedal'],
  ['rasgueado', 'rasgueado'],
  ['slashed', 'slashed notation'],
  ['showTimer', 'timer'],
  ['barreFret', 'barre'],
];

export type StaffInput = {
  staff: AtStaff;
  trackIndex: number;
  kind: StaffKind;
  masterBars: readonly MasterBar[];
  /** Concert key per master bar (K3). */
  concertKeys: readonly KeySignature[];
  /** alphaTab note → MHD id, filled for the slur pass. */
  noteIds: Map<AtNote, string>;
};

export type StaffBars = { bars: Bar[]; highestFret: number };

/** Per staff and voice number, in score order (A23). */
type DynamicState = NonNullable<Beat['dynamic']>[];

export function convertBars(input: StaffInput, context: ImportContext): StaffBars {
  const { staff } = input;
  const dynamics: DynamicState = [];
  let highestFret = 0;
  let previousClef: number | undefined;
  const bars = staff.bars.map((bar, barIndex) => {
    const location: DiagnosticLocation = {
      track: input.trackIndex,
      staff: staff.index,
      bar: barIndex,
    };
    const result: Bar = { id: context.id(), voices: [] };
    const clef = CLEFS[bar.clef as number];
    if (clef && (barIndex === 0 || bar.clef !== previousClef)) result.clef = clef;
    previousClef = bar.clef as number;

    checkBarFields(bar, result.id, location, context);
    const ottava = uniformOttava(bar);
    if (ottava === 'mixed') {
      context.unsupported(
        'bar.ottava',
        'The ottava changes inside the bar; MHD holds one ottava per bar, so none is imported',
        location,
        { mhdIds: [result.id], aspect: 'notation' },
      );
    } else if (ottava) result.ottava = ottava;

    const pedals = convertPedals(bar, result.id, location, context);
    if (pedals.length > 0) result.sustainPedal = pedals as NonNullable<Bar['sustainPedal']>;

    const lastFilled = lastNonEmptyVoice(bar);
    bar.voices.forEach((voice, voiceIndex) => {
      if (voiceIndex > lastFilled && voiceIndex > 0) return;
      const voiceLocation = { ...location, voice: voiceIndex };
      if (voiceIndex >= MAX_VOICES) {
        context.fatal(
          'bar.voices',
          `Voice ${voiceIndex + 1} is not empty; MHD holds at most ${MAX_VOICES} voices`,
          voiceLocation,
        );
        return;
      }
      const converted: Voice = { id: context.id(), beats: [] };
      if (!voice.isEmpty) {
        voice.beats.forEach((beat, beatIndex) => {
          const converted_ = convertBeat(
            beat,
            input,
            { ...voiceLocation, beat: beatIndex },
            dynamics,
            voiceIndex,
            context,
          );
          if (converted_) {
            converted.beats.push(converted_.beat);
            highestFret = Math.max(highestFret, converted_.highestFret);
          }
        });
      }
      result.voices.push(converted);
    });
    return result;
  });
  return { bars, highestFret };
}

function lastNonEmptyVoice(bar: AtBar): number {
  let last = 0;
  bar.voices.forEach((voice, index) => {
    if (!voice.isEmpty) last = index;
  });
  return last;
}

function checkBarFields(
  bar: AtBar,
  id: string,
  location: DiagnosticLocation,
  context: ImportContext,
): void {
  const report = (detail: string, severity: 'info' | 'warning' = 'warning') => {
    context.unsupported('bar', detail, location, { mhdIds: [id], aspect: 'notation', severity });
  };
  if ((bar.clefOttava as number) !== OTTAVA_REGULAR) report('Clef ottava has no MHD form');
  if (bar.simileMark !== BAR_DEFAULTS.simileMark) report('Simile mark has no MHD form');
  const left = bar.barLineLeft as number;
  const right = bar.barLineRight as number;
  const master = bar.masterBar;
  // Repeat signs and the final bar line follow from MHD repeats and the bar's position.
  const impliedLeft =
    left === BAR_LINE_AUTOMATIC || (left === BAR_LINE_HEAVY_LIGHT && master.isRepeatStart);
  const impliedRight =
    right === BAR_LINE_AUTOMATIC ||
    (right === BAR_LINE_LIGHT_HEAVY && (master.isRepeatEnd || master.nextMasterBar === null));
  if (!impliedLeft || !impliedRight) report('Bar line style has no MHD form', 'info');
}

/** The ottava shared by every beat of every voice, `undefined` for none, `mixed` otherwise. */
function uniformOttava(bar: AtBar): Bar['ottava'] | 'mixed' {
  const values = new Set<number>();
  for (const voice of bar.voices) {
    if (voice.isEmpty) continue;
    for (const beat of voice.beats) values.add(beat.ottava as number);
  }
  if (values.size > 1) return 'mixed';
  const [only] = [...values];
  return only === undefined || only === OTTAVA_REGULAR ? undefined : OTTAVAS[only];
}

function convertPedals(
  bar: AtBar,
  id: string,
  location: DiagnosticLocation,
  context: ImportContext,
): { position: [number, number]; type: 'down' | 'up' }[] {
  const length = nominalTicks(bar.masterBar);
  const result: { position: [number, number]; type: 'down' | 'up' }[] = [];
  for (const marker of bar.sustainPedals) {
    const type = marker.pedalType as number;
    if (type !== PEDAL_DOWN && type !== PEDAL_UP) {
      context.unsupported(
        'bar.sustainPedal',
        'Sustain-pedal hold markers have no MHD form',
        location,
        {
          mhdIds: [id],
          aspect: 'notation',
        },
      );
      continue;
    }
    const placed = positionOf(marker.ratioPosition * length, length);
    if (!placed.exact) {
      context.approximated(
        'bar.sustainPedal',
        'Pedal position is not on a whole tick; placed on the nearest tick',
        location,
        {
          mhdIds: [id],
          aspect: 'playback',
        },
      );
    }
    result.push({ position: placed.position, type: type === PEDAL_DOWN ? 'down' : 'up' });
  }
  return result;
}

function convertBeat(
  beat: AtBeat,
  input: StaffInput,
  location: DiagnosticLocation,
  dynamics: DynamicState,
  voiceIndex: number,
  context: ImportContext,
): { beat: Beat; highestFret: number } | undefined {
  const id = context.id();
  const ids = [id];
  const duration = beat.duration as number;
  if (!DURATION_VALUES.has(duration)) {
    context.fatal('beat.duration', `Duration ${duration} has no MHD form`, location);
    return undefined;
  }
  if (beat.dots > 2) {
    context.fatal('beat.duration', `${beat.dots} dots have no MHD form`, location);
    return undefined;
  }
  const grace = beat.graceType as number;
  if (grace === GRACE_BEND) {
    context.fatal('beat.grace', 'Bend grace beats have no MHD form', location);
    return undefined;
  }
  const result: Beat = {
    id,
    duration: {
      value: duration as Beat['duration']['value'],
      dots: beat.dots as Beat['duration']['dots'],
      ...(beat.hasTuplet
        ? { tuplet: { actual: beat.tupletNumerator, normal: beat.tupletDenominator } }
        : {}),
    },
    rest: beat.isRest,
    notes: [],
  };
  if (beat.isEmpty) {
    context.approximated('beat.rest', 'An invisible (empty) beat is imported as a rest', location, {
      mhdIds: ids,
      aspect: 'notation',
    });
  } else if (!beat.isRest && beat.notes.length === 0) {
    context.fatal(
      'beat.notes',
      'A beat without notes that is not a rest has no MHD form',
      location,
    );
    return undefined;
  }
  if (grace === GRACE_ON_BEAT) result.grace = 'onBeat';
  else if (grace === GRACE_BEFORE_BEAT) result.grace = 'beforeBeat';

  // Dynamics: marks only where the per-voice state in score order changes (A23).
  const state = dynamics[voiceIndex] ?? 'f';
  const value = beat.dynamics as number;
  const dynamic = DYNAMICS[value];
  if (dynamic === undefined) {
    context.unsupported(
      'beat.dynamic',
      `Dynamic ${DYNAMIC_NAMES[value] ?? String(value)} has no MHD form`,
      location,
      {
        mhdIds: ids,
      },
    );
  } else if (dynamic !== state) {
    result.dynamic = dynamic;
    dynamics[voiceIndex] = dynamic;
  }

  if (beat.text) result.text = beat.text;
  if (beat.lyrics && beat.lyrics.length > 0)
    result.lyrics = [...beat.lyrics] as [string, ...string[]];
  const effects = convertBeatEffects(beat, location, ids, context);
  if (effects) result.effects = effects;

  let highestFret = 0;
  if (!beat.isEmpty) {
    beat.notes.forEach((note, noteIndex) => {
      const converted = convertNote(note, input, { ...location, note: noteIndex }, context);
      if (converted) {
        result.notes.push(converted);
        highestFret = Math.max(highestFret, converted.fret ?? 0);
      }
    });
  }
  return { beat: result, highestFret };
}

function convertBeatEffects(
  beat: AtBeat,
  location: DiagnosticLocation,
  mhdIds: string[],
  context: ImportContext,
): Beat['effects'] {
  const effects: NonNullable<Beat['effects']> = {};
  const unsupported = (detail: string, aspect: 'notation' | 'playback' | 'all' = 'all') => {
    context.unsupported('beat.effects', detail, location, { mhdIds, aspect });
  };
  const vibrato = VIBRATOS[beat.vibrato as number];
  if (vibrato) effects.vibrato = vibrato;
  if (beat.tremoloPicking) {
    const speed = TREMOLO_MARKS[beat.tremoloPicking.marks];
    if (speed) effects.tremoloPicking = speed;
    else unsupported(`Tremolo picking with ${beat.tremoloPicking.marks} marks has no MHD form`);
  }
  const stroke = PICK_STROKES[beat.pickStroke as number];
  if (stroke) effects.pickStroke = stroke;
  const brushType = beat.brushType as number;
  if (brushType !== 0) {
    const direction = BRUSHES[brushType];
    if (!direction) unsupported('Arpeggio brushes have no MHD form');
    else if (beat.brushDuration > 0) {
      const span = durationForTicks(beat.brushDuration);
      if (!span.exact) {
        context.approximated(
          'beat.effects.brush.duration',
          `Brush span of ${beat.brushDuration} ticks rounded to the nearest MHD duration`,
          location,
          {
            mhdIds,
            aspect: 'playback',
          },
        );
      }
      effects.brush = { direction, duration: span.duration };
    } else effects.brush = { direction };
  }
  if (beat.tap) effects.tap = true;
  if (beat.slap) effects.slap = true;
  if (beat.pop) effects.pop = true;
  const fade = beat.fade as number;
  if (fade === FADE_IN) effects.fadeIn = true;
  else if (fade !== 0) unsupported('Fade-out and volume swell have no MHD form', 'playback');
  if (beat.hasWhammyBar && beat.whammyBarPoints) {
    effects.whammy = bendPoints(beat.whammyBarPoints) as NonNullable<typeof effects.whammy>;
  }
  const crescendo = CRESCENDOS[beat.crescendo as number];
  if (crescendo) effects.crescendo = crescendo;

  if (beat.chordId) unsupported('Chord diagrams are not imported', 'notation');
  if (beat.isLegatoOrigin)
    unsupported('Beat legato has no MHD form; it is not converted to slurs (K10)', 'notation');
  if (beat.deadSlapped) unsupported('Dead slap has no MHD form');
  // An instrument or bank automation that repeats the track's own program or bank changes
  // nothing. (alphaTab's GPIF reader turns a track's own sound into both, e.g. for a bank other
  // than 0; reporting them would claim a loss where nothing is lost.)
  const { program, bank } = beat.voice.bar.staff.track.playbackInfo;
  const changes = beat.automations.filter(
    (automation) =>
      !(
        ((automation.type as number) === AUTOMATION_INSTRUMENT && automation.value === program) ||
        ((automation.type as number) === AUTOMATION_BANK && automation.value === bank)
      ),
  );
  if (changes.length > 0) {
    unsupported('Beat automations (instrument, volume, balance) are not imported', 'playback');
  }
  for (const [field, name] of UNSUPPORTED_BEAT_FIELDS) {
    if (beat[field] !== BEAT_DEFAULTS[field])
      unsupported(`${name[0]?.toUpperCase() ?? ''}${name.slice(1)} has no MHD form`);
  }
  return Object.keys(effects).length > 0 ? effects : undefined;
}

function bendPoints(points: readonly alphaTab.model.BendPoint[]): BendPoint[] {
  return points.map((point) => ({ offset: point.offset, value: point.value }));
}

/** Copy of alphaTab's fret → natural-harmonic value table, inverted where it is one-to-one. */
const HARMONIC_FRETS: ReadonlyMap<number, number> = new Map([
  [2.4, 2],
  [3.2, 3],
  [8.2, 8],
  [9.6, 10],
]);

function harmonicFret(value: number): number | undefined {
  if (Number.isInteger(value)) return value;
  return HARMONIC_FRETS.get(value);
}

function convertNote(
  note: AtNote,
  input: StaffInput,
  location: DiagnosticLocation,
  context: ImportContext,
): Note | undefined {
  const id = context.id();
  const mhdIds = [id];
  const result: Note = { id };
  const staff = input.staff;
  if (input.kind === 'percussion') {
    if (!convertPercussionPitch(note, location, result, context)) return undefined;
  } else if (input.kind === 'stringed') {
    if (!note.isStringed) {
      context.fatal(
        'note.string',
        'A note without string and fret on a stringed staff cannot be imported (no fret assignment on import)',
        location,
      );
      return undefined;
    }
    result.string = staff.tuning.length - note.string + 1;
    result.fret = note.fret;
  } else {
    if (note.isStringed || !note.isPiano) {
      context.fatal(
        'note.pitch',
        'A note with string and fret on a staff without tuning cannot be imported',
        location,
      );
      return undefined;
    }
    result.pitch = note.calculateRealValue(true, false);
  }
  if (note.isTieDestination) result.tiedFromPrevious = true;
  if (input.kind !== 'percussion') addSpelling(note, input, location, result, context);
  const effects = convertNoteEffects(note, input, location, mhdIds, context);
  if (effects) result.effects = effects;
  input.noteIds.set(note, id);
  return result;
}

/**
 * GM key and technique of a note on a percussion staff (MUSIC_ENGINE.md §4.1a). The note itself
 * is kept whenever alphaTab gives it a valid MIDI key, because that key is what alphaTab plays:
 * only articulation detail MHD cannot hold is lost (warning). Without a valid key the note cannot
 * be represented without inventing a pitch, so the import fails (error).
 */
function convertPercussionPitch(
  note: AtNote,
  location: DiagnosticLocation,
  result: Note,
  context: ImportContext,
): boolean {
  const mhdIds = [result.id];
  if (!note.isPercussion) {
    // A pitched or fretted note on a percussion staff: alphaTab plays its MIDI value as the drum key.
    const key = note.calculateRealValue(true, false);
    if (!isMidiKey(key)) {
      context.fatal(
        'note.pitch',
        `A note on a percussion staff has no valid GM key (${key})`,
        location,
      );
      return false;
    }
    result.pitch = key;
    context.unsupported(
      'note.pitch',
      `A pitched note on a percussion staff is imported as GM key ${key}; its pitched notation is lost`,
      location,
      { mhdIds, aspect: 'notation' },
    );
    return true;
  }
  const track = note.beat.voice.bar.staff.track;
  const index = note.percussionArticulation;
  const custom =
    index >= 0 && index < track.percussionArticulations.length
      ? track.percussionArticulations[index]
      : undefined;
  // alphaTab's built-in table, or the index itself when the id is unknown (alphaTab plays it as the key).
  const mapped = percussionNote(
    custom ?? {
      id: index,
      outputMidiNumber: note.calculateRealValue(false, false),
      elementType: `id ${index}`,
    },
  );
  if (mapped.kind === 'unknown') {
    context.fatal('note.pitch', mapped.detail, location);
    return false;
  }
  result.pitch = mapped.pitch;
  if (mapped.kind === 'plain') {
    context.unsupported('note.drumTechnique', mapped.detail, location, { mhdIds });
  } else if (mapped.technique) result.drumTechnique = mapped.technique;
  return true;
}

const isMidiKey = (value: number): boolean => Number.isInteger(value) && value >= 0 && value <= 127;

/** K2: explicit Force* accidental modes only, written → sounding with A22. */
function addSpelling(
  note: AtNote,
  input: StaffInput,
  location: DiagnosticLocation,
  result: Note,
  context: ImportContext,
): void {
  const mode = note.accidentalMode as number;
  if (mode === ACCIDENTAL_FORCE_NONE) {
    context.unsupported('note.spelling', 'A hidden accidental has no MHD form', location, {
      mhdIds: [result.id],
      aspect: 'notation',
      severity: 'info',
    });
    return;
  }
  const alter = FORCED_ALTER[mode];
  if (alter === undefined) return;
  const transposition = context.transpositionOf(input.staff);
  const writtenPitch = note.calculateRealValue(true, false) - transposition;
  const written = spellingWithAlter(writtenPitch, alter);
  // No natural step fits: alphaTab renders it like the automatic mode, nothing is lost.
  if (!written) return;
  const barIndex = location.bar ?? 0;
  const concert = input.concertKeys[barIndex] ?? { fifths: 0, mode: 'major' };
  const sounding = soundingSpelling(written, concert, transposition);
  if (sounding.kind === 'ok') result.spelling = sounding.spelling;
  else {
    context.approximated(
      'note.spelling',
      `Written spelling ${written.step}${written.alter} cannot be reproduced from a sounding spelling; the spelling is omitted`,
      location,
      {
        mhdIds: [result.id],
        aspect: 'notation',
      },
    );
  }
}

function convertNoteEffects(
  note: AtNote,
  input: StaffInput,
  location: DiagnosticLocation,
  mhdIds: string[],
  context: ImportContext,
): Note['effects'] {
  const effects: NonNullable<Note['effects']> = {};
  const unsupported = (
    feature: string,
    detail: string,
    aspect: 'notation' | 'playback' | 'all' = 'all',
  ) => {
    context.unsupported(feature, detail, location, { mhdIds, aspect });
  };
  if (note.hasBend)
    effects.bend = bendPoints(note.bendPoints ?? []) as NonNullable<typeof effects.bend>;
  const slideOut = note.slideOutType as number;
  if (slideOut !== 0) {
    const mapped = SLIDES_OUT[slideOut];
    if (mapped) effects.slideOut = mapped;
    else unsupported('note.effects.slideOut', 'Pick slides have no MHD form');
  }
  const slideIn = SLIDES_IN[note.slideInType as number];
  if (slideIn) effects.slideIn = slideIn;
  if (note.isHammerPullOrigin) effects.hammerPullOrigin = true;
  if (note.isPalmMute) effects.palmMute = true;
  if (note.isLetRing) effects.letRing = true;
  if (note.isDead) effects.deadNote = true;
  if (note.isGhost) effects.ghost = true;
  if (note.isStaccato) effects.staccato = true;
  const accent = note.accentuated as number;
  if (accent === ACCENT_NORMAL) effects.accent = 'normal';
  else if (accent === ACCENT_HEAVY) effects.accent = 'heavy';
  else if (accent === ACCENT_TENUTO) effects.tenuto = true;
  const harmonic = HARMONICS[note.harmonicType as number];
  if (harmonic) {
    const fret = note.harmonicValue > 0 ? harmonicFret(note.harmonicValue) : undefined;
    if (note.harmonicValue > 0 && fret === undefined) {
      context.approximated(
        'note.effects.harmonic.fret',
        `Harmonic value ${note.harmonicValue} has no unique fret; the fret is omitted`,
        location,
        {
          mhdIds,
        },
      );
    }
    effects.harmonic = { type: harmonic, ...(fret !== undefined ? { fret } : {}) };
  }
  const vibrato = VIBRATOS[note.vibrato as number];
  if (vibrato) effects.vibrato = vibrato;
  if (note.isTrill) {
    if (input.kind === 'stringed') {
      effects.trill = { fret: note.trillFret, speed: note.trillSpeed as 16 | 32 | 64 };
    } else
      unsupported(
        'note.effects.trill',
        'Trills are imported only on stringed staves (MHD stores a trill fret)',
      );
  }
  const fingering: NonNullable<NonNullable<Note['effects']>['fingering']> = {};
  const left = note.leftHandFinger as number;
  if (left !== FINGER_UNKNOWN) {
    // A49: alphaTab NoOrDead -1 → MHD 0 (open string), Thumb 0 → MHD 5; Unknown is no fingering.
    const mapped = LEFT_FINGERS[left];
    if (mapped !== undefined) fingering.left = mapped;
    else
      unsupported(
        'note.effects.fingering.left',
        `Left-hand finger ${left} has no MHD form`,
        'notation',
      );
  }
  const right = note.rightHandFinger as number;
  if (right !== FINGER_UNKNOWN) {
    const mapped = RIGHT_FINGERS[right];
    if (mapped) fingering.right = mapped;
    else
      unsupported(
        'note.effects.fingering.right',
        `Right-hand finger ${right} has no MHD form`,
        'notation',
      );
  }
  if (fingering.left !== undefined || fingering.right !== undefined) effects.fingering = fingering;
  if ((note.ornament as number) !== 0)
    unsupported('note.effects', 'Ornaments have no MHD form', 'notation');
  if (note.isLeftHandTapped) unsupported('note.effects', 'Left-hand tapping has no MHD form');
  if (!note.isVisible)
    unsupported(
      'note',
      'Invisible notes have no MHD form; the note is imported visible',
      'notation',
    );
  if (note.durationPercent !== 1)
    unsupported('note', 'Note duration percentage is not imported', 'playback');
  return Object.keys(effects).length > 0 ? effects : undefined;
}
