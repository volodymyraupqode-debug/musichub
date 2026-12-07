// alphaTab 1.9.0 enum values → MHD values (inverse of the S2 export mappings; values checked
// against dist/alphaTab.d.ts). A missing entry means MHD has no representation.
import type { Bar, Beat, MasterBar, Note } from '@musichub/music-model';

type Effects = NonNullable<Note['effects']>;
type BeatEffects = NonNullable<Beat['effects']>;
type Fingering = NonNullable<Effects['fingering']>;

export const DYNAMICS: Readonly<Record<number, NonNullable<Beat['dynamic']>>> = {
  0: 'ppp',
  1: 'pp',
  2: 'p',
  3: 'mp',
  4: 'mf',
  5: 'f',
  6: 'ff',
  7: 'fff',
};

/** alphaTab `DynamicValue` names for diagnostics (8–25 have no MHD value). */
export const DYNAMIC_NAMES: readonly string[] = [
  'PPP',
  'PP',
  'P',
  'MP',
  'MF',
  'F',
  'FF',
  'FFF',
  'PPPP',
  'PPPPP',
  'PPPPPP',
  'FFFF',
  'FFFFF',
  'FFFFFF',
  'SF',
  'SFP',
  'SFPP',
  'FP',
  'RF',
  'RFZ',
  'SFZ',
  'SFFZ',
  'FZ',
  'N',
  'PF',
  'SFZP',
];

export const CLEFS: Readonly<Record<number, NonNullable<Bar['clef']>>> = {
  0: 'neutral',
  1: 'C3',
  2: 'C4',
  3: 'F4',
  4: 'G2',
};

/** alphaTab `Ottavia`; 2 = Regular. */
export const OTTAVAS: Readonly<Record<number, NonNullable<Bar['ottava']>>> = {
  0: '15ma',
  1: '8va',
  3: '8vb',
  4: '15mb',
};
export const OTTAVA_REGULAR = 2;

export const TRIPLET_FEELS: Readonly<Record<number, NonNullable<MasterBar['tripletFeel']>>> = {
  1: '16th',
  2: '8th',
  3: 'dotted16th',
  4: 'dotted8th',
  5: 'scottish16th',
  6: 'scottish8th',
};

/** alphaTab `Direction`. MHD `toCoda` is "Da Coda" (JumpDaCoda). */
export const DIRECTIONS: Readonly<Record<number, NonNullable<MasterBar['direction']>>> = {
  0: 'fine',
  1: 'segno',
  2: 'segnoSegno',
  3: 'coda',
  4: 'doubleCoda',
  5: 'daCapo',
  6: 'daCapoAlCoda',
  8: 'daCapoAlFine',
  9: 'dalSegno',
  10: 'dalSegnoAlCoda',
  12: 'dalSegnoAlFine',
  17: 'toCoda',
};

export const DIRECTION_NAMES: readonly string[] = [
  'TargetFine',
  'TargetSegno',
  'TargetSegnoSegno',
  'TargetCoda',
  'TargetDoubleCoda',
  'JumpDaCapo',
  'JumpDaCapoAlCoda',
  'JumpDaCapoAlDoubleCoda',
  'JumpDaCapoAlFine',
  'JumpDalSegno',
  'JumpDalSegnoAlCoda',
  'JumpDalSegnoAlDoubleCoda',
  'JumpDalSegnoAlFine',
  'JumpDalSegnoSegno',
  'JumpDalSegnoSegnoAlCoda',
  'JumpDalSegnoSegnoAlDoubleCoda',
  'JumpDalSegnoSegnoAlFine',
  'JumpDaCoda',
  'JumpDaDoubleCoda',
];

/** alphaTab `FermataType`; Medium (1) is the MHD default (no `type`). */
export const FERMATA_SHORT = 0;
export const FERMATA_LONG = 2;

export const HARMONICS: Readonly<Record<number, NonNullable<Effects['harmonic']>['type']>> = {
  1: 'natural',
  2: 'artificial',
  3: 'pinch',
  4: 'tap',
  5: 'semi',
  6: 'feedback',
};

export const SLIDES_OUT: Readonly<Record<number, NonNullable<Effects['slideOut']>>> = {
  1: 'shift',
  2: 'legato',
  3: 'outUp',
  4: 'outDown',
};
export const SLIDES_IN: Readonly<Record<number, NonNullable<Effects['slideIn']>>> = {
  1: 'intoFromBelow',
  2: 'intoFromAbove',
};

export const VIBRATOS: Readonly<Record<number, 'slight' | 'wide'>> = { 1: 'slight', 2: 'wide' };

/** alphaTab `AccentuationType`: 1 Normal, 2 Heavy, 3 Tenuto (A20). */
export const ACCENT_NORMAL = 1;
export const ACCENT_HEAVY = 2;
export const ACCENT_TENUTO = 3;

/** alphaTab `Fingers` for the right hand: Thumb 0 … Little 4. */
export const RIGHT_FINGERS: Readonly<
  Record<number, NonNullable<NonNullable<Effects['fingering']>['right']>>
> = {
  0: 'p',
  1: 'i',
  2: 'm',
  3: 'a',
  4: 'c',
};
/**
 * alphaTab `Fingers` for the left hand → the MHD left-hand finger (owner decision, ADR-0002
 * Amendment 20, A49). MHD numbers the fretting hand: 0 open string / no left-hand finger,
 * 1 index, 2 middle, 3 ring, 4 little, 5 thumb. alphaTab numbers fingers from the thumb (Thumb 0 …
 * Little 4) and marks "no finger" as NoOrDead -1, so 0 and the thumb swap places. `Fingers.Unknown`
 * (-2) means no fingering and has no entry: it never becomes MHD 0.
 */
export const LEFT_FINGERS: Readonly<Record<number, NonNullable<Fingering['left']>>> = {
  [-1]: 0,
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  0: 5,
};
/** alphaTab `Fingers.Unknown`: no fingering. */
export const FINGER_UNKNOWN = -2;

export const PICK_STROKES: Readonly<Record<number, NonNullable<BeatEffects['pickStroke']>>> = {
  1: 'up',
  2: 'down',
};

/** alphaTab `BrushType`: BrushUp 1, BrushDown 2; arpeggios (3, 4) have no MHD form. */
export const BRUSHES: Readonly<Record<number, 'up' | 'down'>> = { 1: 'up', 2: 'down' };

export const CRESCENDOS: Readonly<Record<number, NonNullable<BeatEffects['crescendo']>>> = {
  1: 'crescendo',
  2: 'decrescendo',
};

/** alphaTab `TremoloPickingEffect.marks` → MHD tremolo speed. */
export const TREMOLO_MARKS: Readonly<Record<number, NonNullable<BeatEffects['tremoloPicking']>>> = {
  1: 8,
  2: 16,
  3: 32,
};

/** alphaTab `FadeType.FadeIn`. */
export const FADE_IN = 1;

/** alphaTab `GraceType`. */
export const GRACE_ON_BEAT = 1;
export const GRACE_BEFORE_BEAT = 2;
export const GRACE_BEND = 3;

/** alphaTab `NoteAccidentalMode` Force* → written alter (K2). Default 0 and ForceNone 1 are absent. */
export const FORCED_ALTER: Readonly<Record<number, number>> = { 2: 0, 3: 1, 4: 2, 5: -1, 6: -2 };
export const ACCIDENTAL_FORCE_NONE = 1;

/** alphaTab `SustainPedalMarkerType`: Down 0, Hold 1, Up 2. */
export const PEDAL_DOWN = 0;
export const PEDAL_UP = 2;

/** alphaTab `KeySignatureType.Minor`. */
export const KEY_MINOR = 1;

/** MHD duration values; alphaTab also has −4, −2 and 256. */
export const DURATION_VALUES: ReadonlySet<number> = new Set([1, 2, 4, 8, 16, 32, 64, 128]);
