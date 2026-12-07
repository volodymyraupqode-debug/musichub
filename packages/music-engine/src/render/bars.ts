// MHD bars, voices, beats and notes of one staff → alphaTab (MUSIC_ENGINE.md §4.1, ADR-0002 A3,
// A20, A22, A23). Sounding pitches are kept exactly; the written key and spelling of transposing
// staves are derived with the A22 functions of music-model.
import * as alphaTab from '@coderline/alphatab';
import {
  effectiveDynamics,
  writtenKeySignature,
  writtenSpelling,
  type Bar,
  type Beat,
  type KeySignature,
  type Note,
  type Staff,
  type Track,
} from '@musichub/music-model';
import type { DiagnosticLocation } from '../diagnostics/diagnostic.js';
import { percussionMapping, type ArticulationRegistry } from './articulations.js';
import type { RenderContext } from './context.js';
import {
  ACCENT,
  ACCENT_TENUTO,
  BEND_CUSTOM,
  BRUSH,
  CLEF,
  CRESCENDO,
  DYNAMIC,
  FADE_IN,
  FORCED_MODE,
  GRACE,
  HARMONIC,
  HARMONIC_VALUES,
  KEY_TYPE,
  OTTAVA,
  PEDAL,
  PICK_STROKE,
  LEFT_FINGER,
  RIGHT_FINGER,
  SLIDE_IN,
  SLIDE_OUT,
  TREMOLO,
  VIBRATO,
  lookup,
} from './enums.js';
import { durationFraction } from './fermatas.js';

type Spelling = NonNullable<Note['spelling']>;

/** Six drum-tab lines, as alphaTab's alphaTex importer gives a percussion staff. */
const PERCUSSION_TUNING: readonly number[] = [0, 0, 0, 0, 0, 0];

const STEP_SEMITONES: Readonly<Record<Spelling['step'], number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const spellingText = (spelling: Spelling): string =>
  `${spelling.step}${spelling.alter > 0 ? '♯'.repeat(spelling.alter) : '♭'.repeat(-spelling.alter)}`;

const mod = (value: number, divisor: number): number => ((value % divisor) + divisor) % divisor;

/**
 * Clef of a staff whose bar 0 omits it (MUSIC_ENGINE.md §3.3 invariant 8: derived from the
 * instrument). Adapter rule: percussion neutral, bass F4, the second staff of a keyboard track F4,
 * otherwise G2.
 */
export function defaultClef(track: Track, staffIndex: number): NonNullable<Bar['clef']> {
  if (track.instrument.percussion) return 'neutral';
  if (track.instrument.family === 'bass') return 'F4';
  const keyboard = track.instrument.family === 'piano' || track.instrument.family === 'synth';
  return keyboard && staffIndex === 1 ? 'F4' : 'G2';
}

export type StaffInput = {
  track: Track;
  trackIndex: number;
  staff: Staff;
  staffIndex: number;
  /** Concert key in force at every master bar. */
  concertKeys: readonly KeySignature[];
  registry: ArticulationRegistry | undefined;
};

/** Sounding MIDI pitch of a note (string and fret on stringed staves, otherwise `pitch`). */
export function soundingPitch(note: Note, staff: Staff): number | undefined {
  if (staff.stringed && note.string !== undefined && note.fret !== undefined) {
    const open = staff.stringed.tuning[note.string - 1];
    return open === undefined ? undefined : open + staff.stringed.capo + note.fret;
  }
  return note.pitch;
}

export function buildStaffBars(
  input: StaffInput,
  target: alphaTab.model.Staff,
  context: RenderContext,
): void {
  const { track, staff } = input;
  const percussion = track.instrument.percussion;
  const dynamics = effectiveDynamics(staff);
  const voiceCount = Math.max(1, ...staff.bars.map((bar) => bar.voices.length));
  let clef = defaultClef(track, input.staffIndex);
  staff.bars.forEach((mhdBar, barIndex) => {
    const location: DiagnosticLocation = {
      track: input.trackIndex,
      staff: input.staffIndex,
      bar: barIndex,
    };
    const bar = new alphaTab.model.Bar();
    if (mhdBar.clef) clef = mhdBar.clef;
    bar.clef = lookup(CLEF, clef) as alphaTab.model.Clef;
    // A22: alphaTab stores and draws the key per staff bar; it gets the staff's written key.
    // Percussion staves have no key and keep C major.
    const concert = input.concertKeys[barIndex] ?? { fifths: 0, mode: 'major' };
    const written = percussion
      ? { fifths: 0, mode: 'major' as const }
      : writtenKeySignature(concert, staff.transpositionPitch ?? 0);
    bar.keySignature = written.fifths as alphaTab.model.KeySignature;
    bar.keySignatureType = KEY_TYPE[written.mode] as alphaTab.model.KeySignatureType;
    for (const pedal of mhdBar.sustainPedal ?? []) {
      const marker = new alphaTab.model.SustainPedalMarker();
      marker.ratioPosition = pedal.position[0] / pedal.position[1];
      marker.pedalType = PEDAL[pedal.type] as alphaTab.model.SustainPedalMarkerType;
      bar.sustainPedals.push(marker);
    }
    if (mhdBar.ottava && (percussion || !staff.display.standard)) {
      context.renderLimited({
        feature: 'bar.ottava',
        mhdIds: [mhdBar.id],
        location,
        detail: `The ${mhdBar.ottava} line is kept but not shown: ${percussion ? 'a percussion staff' : 'the staff has no standard notation'} (ottava-not-displayed)`,
      });
    }
    // A3: the ottava is a display-only line on every beat of every voice of this bar only.
    const ottava = lookup(OTTAVA, mhdBar.ottava ?? '8va');
    target.addBar(bar);
    context.map(bar, mhdBar.id);
    mhdBar.voices.forEach((mhdVoice, voiceIndex) => {
      const voice = new alphaTab.model.Voice();
      bar.addVoice(voice);
      context.map(voice, mhdVoice.id);
      mhdVoice.beats.forEach((mhdBeat, beatIndex) => {
        const beat = buildBeat(
          mhdBeat,
          input,
          { ...location, voice: voiceIndex, beat: beatIndex },
          dynamics.get(mhdBeat.id) ?? 'f',
          context,
        );
        if (mhdBar.ottava) beat.ottava = ottava as alphaTab.model.Ottavia;
        voice.addBeat(beat);
      });
      if (mhdVoice.beats.length === 0) appendPlaceholderBeat(voice);
    });
    // alphaTab's finish() chains voice i of a bar to voice i of the next bar, so every bar of a
    // staff needs the same voice count. Missing voices get an invisible placeholder beat, as
    // alphaTab's own ModelUtils.appendPlaceholderVoice does. They have no MHD id.
    while (bar.voices.length < voiceCount) {
      const voice = new alphaTab.model.Voice();
      bar.addVoice(voice);
      appendPlaceholderBeat(voice);
    }
  });
}

function appendPlaceholderBeat(voice: alphaTab.model.Voice): void {
  const beat = new alphaTab.model.Beat();
  beat.isEmpty = true;
  beat.duration = alphaTab.model.Duration.Quarter;
  voice.addBeat(beat);
}

function buildBeat(
  mhd: Beat,
  input: StaffInput,
  location: DiagnosticLocation,
  dynamic: NonNullable<Beat['dynamic']>,
  context: RenderContext,
): alphaTab.model.Beat {
  const beat = new alphaTab.model.Beat();
  context.map(beat, mhd.id);
  beat.duration = mhd.duration.value as alphaTab.model.Duration;
  beat.dots = mhd.duration.dots;
  if (mhd.duration.tuplet) {
    beat.tupletNumerator = mhd.duration.tuplet.actual;
    beat.tupletDenominator = mhd.duration.tuplet.normal;
  }
  if (mhd.grace) beat.graceType = GRACE[mhd.grace] as alphaTab.model.GraceType;
  // A23: alphaTab stores a dynamic on every beat; it gets the effective MHD dynamic.
  beat.dynamics = lookup(DYNAMIC, dynamic) as alphaTab.model.DynamicValue;
  if (mhd.text) beat.text = mhd.text;
  if (mhd.lyrics) beat.lyrics = [...mhd.lyrics];
  buildBeatEffects(mhd, beat);
  const strings = input.track.instrument.percussion ? PERCUSSION_TUNING.length : 0;
  mhd.notes.forEach((mhdNote, noteIndex) => {
    const note = buildNote(mhdNote, input, { ...location, note: noteIndex }, context);
    if (strings > 0) {
      // Drum tablature draws percussion notes on lines; alphaTab's alphaTex importer gives each
      // note the first free line from the top. The model API leaves it unset.
      for (let line = strings; line >= 1; line--) {
        if (!beat.notes.some((other) => other.string === line)) {
          note.string = line;
          break;
        }
      }
    }
    beat.addNote(note);
  });
  return beat;
}

function buildBeatEffects(mhd: Beat, beat: alphaTab.model.Beat): void {
  const effects = mhd.effects;
  if (!effects) return;
  if (effects.vibrato)
    beat.vibrato = lookup(VIBRATO, effects.vibrato) as alphaTab.model.VibratoType;
  if (effects.tremoloPicking) {
    const tremolo = new alphaTab.model.TremoloPickingEffect();
    tremolo.marks = lookup(TREMOLO, effects.tremoloPicking);
    beat.tremoloPicking = tremolo;
  }
  if (effects.pickStroke) {
    beat.pickStroke = lookup(PICK_STROKE, effects.pickStroke) as alphaTab.model.PickStroke;
  }
  if (effects.brush) {
    beat.brushType = lookup(BRUSH, effects.brush.direction) as alphaTab.model.BrushType;
    // Adapter rule: an absent MHD span gives alphaTab span 0. alphaTab has no model default (its
    // MIDI generator then plays the notes without spread); the playback meaning is PR 4c.
    if (effects.brush.duration) {
      const [numerator, denominator] = durationFraction(effects.brush.duration);
      beat.brushDuration = numerator / denominator;
    }
  }
  if (effects.tap) beat.tap = true;
  if (effects.slap) beat.slap = true;
  if (effects.pop) beat.pop = true;
  if (effects.fadeIn) beat.fade = FADE_IN as alphaTab.model.FadeType;
  if (effects.whammy) {
    beat.whammyBarType = BEND_CUSTOM as alphaTab.model.WhammyType;
    for (const point of effects.whammy) {
      beat.addWhammyBarPoint(new alphaTab.model.BendPoint(point.offset, point.value));
    }
  }
  if (effects.crescendo) {
    beat.crescendo = lookup(CRESCENDO, effects.crescendo) as alphaTab.model.CrescendoType;
  }
}

function buildNote(
  mhd: Note,
  input: StaffInput,
  location: DiagnosticLocation,
  context: RenderContext,
): alphaTab.model.Note {
  const { staff, track } = input;
  const note = new alphaTab.model.Note();
  context.map(note, mhd.id);
  const ids = [mhd.id];
  if (track.instrument.percussion) {
    buildPercussionPitch(mhd, note, input, location, context);
    if (mhd.spelling) {
      context.unsupported({
        feature: 'note.spelling',
        aspect: 'notation',
        severity: 'info',
        mhdIds: ids,
        location,
        detail: 'A spelling on a percussion note has no notation meaning; it is not used',
      });
    }
  } else {
    if (staff.stringed && mhd.string !== undefined && mhd.fret !== undefined) {
      // MHD string 1 is the highest string; alphaTab string 1 is the lowest.
      note.string = staff.stringed.tuning.length - mhd.string + 1;
      note.fret = mhd.fret;
    } else if (mhd.pitch !== undefined) {
      note.octave = Math.floor(mhd.pitch / 12);
      note.tone = mhd.pitch % 12;
    }
    if (mhd.spelling) applySpelling(mhd, mhd.spelling, note, input, location, context);
  }
  if (mhd.tiedFromPrevious) note.isTieDestination = true;
  if (mhd.velocity !== undefined) {
    context.group(
      'note.velocity',
      mhd.id,
      'alphaTab has no per-note velocity (it derives velocity from the beat dynamic); the Render Score does not hold it',
      'playback-ignored',
      'playback',
    );
  }
  if (mhd.hand !== undefined) {
    context.group(
      'note.hand',
      mhd.id,
      'alphaTab notes have no hand; the hand is not in the Render Score',
    );
  }
  buildNoteEffects(mhd, note, input, location, context);
  return note;
}

function buildPercussionPitch(
  mhd: Note,
  note: alphaTab.model.Note,
  input: StaffInput,
  location: DiagnosticLocation,
  context: RenderContext,
): void {
  const pitch = mhd.pitch ?? 0;
  const ids = [mhd.id];
  let mapping = percussionMapping(pitch, mhd.drumTechnique);
  if (mapping.kind === 'technique-lost') {
    context.unsupported({
      feature: 'note.drumTechnique',
      aspect: 'all',
      mhdIds: ids,
      location,
      detail: `alphaTab has no articulation for ${mhd.drumTechnique ?? 'the technique'} on GM key ${pitch}; the plain key is used`,
    });
    mapping = mapping.mapping;
  }
  if (mapping.kind === 'technique-lost') return;
  if (mapping.kind === 'half-open-42') {
    context.approximated({
      feature: 'note.pitch',
      aspect: 'all',
      severity: 'info',
      mhdIds: ids,
      location,
      detail: `alphaTab has one half-open hi-hat articulation (${mapping.spec.id}, GM ${mapping.spec.outputMidiNumber}); GM 42 + halfOpen uses it (ADR-0002 A12)`,
    });
  }
  if (mapping.kind === 'custom') {
    context.renderLimited({
      mhdIds: ids,
      feature: 'note.pitch',
      location,
      detail: `alphaTab has no percussion articulation for GM key ${pitch}; a custom articulation keeps the key, drawn at a default staff position`,
    });
  }
  note.percussionArticulation = input.registry?.indexOf(mapping.spec) ?? 0;
}

/** A22: the written spelling is forced with alphaTab's accidental mode (a spelling hint). */
function applySpelling(
  mhd: Note,
  spelling: Spelling,
  note: alphaTab.model.Note,
  input: StaffInput,
  location: DiagnosticLocation,
  context: RenderContext,
): void {
  const { staff } = input;
  const sounding = soundingPitch(mhd, staff);
  if (
    sounding === undefined ||
    mod(STEP_SEMITONES[spelling.step] + spelling.alter, 12) !== mod(sounding, 12)
  ) {
    context.unsupported({
      feature: 'note.spelling',
      aspect: 'notation',
      mhdIds: [mhd.id],
      location,
      detail: `Spelling ${spellingText(spelling)} does not match the sounding pitch ${String(sounding)}; alphaTab's default spelling is used`,
    });
    return;
  }
  const concert = input.concertKeys[location.bar ?? 0] ?? { fifths: 0, mode: 'major' };
  const written = writtenSpelling(spelling, concert, staff.transpositionPitch ?? 0);
  const mode = FORCED_MODE.get(written.alter);
  if (mode !== undefined) note.accidentalMode = mode as alphaTab.model.NoteAccidentalMode;
}

/**
 * MIDI programs for which alphaTab 1.9.0 draws keyboard fingering (its internal
 * `GeneralMidi.isPiano`: programs 0–7 and 16–23, not public API). With the default fingering mode
 * it draws no mark for `Fingers.NoOrDead` on these programs.
 */
export function isKeyboardProgram(program: number): boolean {
  return program <= 7 || (program >= 16 && program <= 23);
}

function buildNoteEffects(
  mhd: Note,
  note: alphaTab.model.Note,
  input: StaffInput,
  location: DiagnosticLocation,
  context: RenderContext,
): void {
  const effects = mhd.effects;
  if (!effects) return;
  const ids = [mhd.id];
  if (effects.bend) {
    note.bendType = BEND_CUSTOM as alphaTab.model.BendType;
    for (const point of effects.bend) {
      note.addBendPoint(new alphaTab.model.BendPoint(point.offset, point.value));
    }
  }
  if (effects.slideOut) {
    note.slideOutType = lookup(SLIDE_OUT, effects.slideOut) as alphaTab.model.SlideOutType;
  }
  if (effects.slideIn) {
    note.slideInType = lookup(SLIDE_IN, effects.slideIn) as alphaTab.model.SlideInType;
  }
  if (effects.hammerPullOrigin) note.isHammerPullOrigin = true;
  if (effects.palmMute) note.isPalmMute = true;
  if (effects.letRing) note.isLetRing = true;
  if (effects.deadNote) note.isDead = true;
  if (effects.ghost) note.isGhost = true;
  if (effects.staccato) note.isStaccato = true;
  if (effects.accent) {
    note.accentuated = ACCENT[effects.accent] as alphaTab.model.AccentuationType;
    if (effects.tenuto) {
      // A20: alphaTab holds one accentuation per note; the accent wins.
      context.unsupported({
        feature: 'note.effects.tenuto',
        aspect: 'notation',
        mhdIds: ids,
        location,
        detail:
          'alphaTab holds one accentuation per note; the accent is kept and the tenuto is not shown',
      });
    }
  } else if (effects.tenuto) {
    note.accentuated = ACCENT_TENUTO as alphaTab.model.AccentuationType;
  }
  if (effects.harmonic) {
    // Owner decision D1 (2026-12-01): a natural harmonic without `harmonic.fret` is at the note's
    // fret. An explicit `harmonic.fret` always wins; the fallback is for natural harmonics only.
    const natural = effects.harmonic.type === 'natural';
    const fret = effects.harmonic.fret ?? (natural ? mhd.fret : undefined);
    if (natural && fret === undefined) {
      // No value is invented: without a fret the harmonic is not in the Render Score.
      context.unsupported({
        feature: 'note.effects.harmonic',
        aspect: 'all',
        mhdIds: ids,
        location,
        detail:
          'A natural harmonic needs a harmonic fret or a note fret; this note has neither, so the harmonic is not in the Render Score',
      });
    } else {
      note.harmonicType = lookup(HARMONIC, effects.harmonic.type) as alphaTab.model.HarmonicType;
      if (fret !== undefined) note.harmonicValue = HARMONIC_VALUES.get(fret) ?? fret;
    }
  }
  if (effects.vibrato)
    note.vibrato = lookup(VIBRATO, effects.vibrato) as alphaTab.model.VibratoType;
  if (effects.trill) {
    const stringed = input.staff.stringed;
    const open = mhd.string === undefined ? undefined : stringed?.tuning[mhd.string - 1];
    if (stringed && open !== undefined) {
      // alphaTab's trill value is a pitch: trill fret + open string + capo.
      note.trillValue = effects.trill.fret + open + stringed.capo;
      note.trillSpeed = effects.trill.speed as alphaTab.model.Duration;
    } else {
      context.unsupported({
        feature: 'note.effects.trill',
        aspect: 'all',
        mhdIds: ids,
        location,
        detail:
          'A trill fret needs a string; the trill of a note without string and fret is not in the Render Score',
      });
    }
  }
  const left = effects.fingering?.left;
  if (left !== undefined) {
    // A49: MHD 0 (open string / no left-hand finger) → NoOrDead -1, 1–4 unchanged, 5 (thumb) → 0.
    note.leftHandFinger = lookup(LEFT_FINGER, left) as alphaTab.model.Fingers;
    if (left === 0 && isKeyboardProgram(input.track.instrument.midiProgram)) {
      context.renderLimited({
        feature: 'note.effects.fingering.left',
        mhdIds: ids,
        location,
        detail:
          'Left-hand finger 0 (open string / no finger) is kept but not drawn: alphaTab 1.9.0 draws keyboard fingering for this MIDI program and has no mark for 0',
      });
    }
  }
  if (effects.fingering?.right) {
    note.rightHandFinger = lookup(RIGHT_FINGER, effects.fingering.right) as alphaTab.model.Fingers;
  }
}
