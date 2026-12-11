// Verification of a written alphaTex text (MUSIC_ENGINE.md §4.6). Internal. alphaTab 1.9.0's
// `AlphaTexImporter` reads the text back, and every musical field of the Render Score that MHD can
// store is compared with what was read: score structure, master bars (time and key signatures,
// tempo, repeats, endings, sections, directions, fermatas), tracks (name, instrument, mixer),
// staves (notation, tuning, capo, transposition), bars (clef, ottava, simile, key signature, pedal)
// and every beat and note (rhythm, pitch, string and fret, ties, slurs and every effect alphaTab
// stores). Display geometry, alphaTab's ids and values alphaTab derives when it finishes a Score
// are not compared. The export reports or refuses every difference (`alphatex-pipeline.ts`): the
// text never leaves the exporter if alphaTab would read a different score from it.
import * as alphaTab from '@coderline/alphatab';

/** One difference between the Render Score and the Score read back from the text. */
export type TexMismatch = {
  /** Where, e.g. `track 1 / staff 1 / bar 3 / voice 1 / beat 2 / note 1`. */
  where: string;
  /** The field that differs. */
  field: string;
  written: string;
  read: string;
  /** The Render Score object the difference belongs to (for its MHD id). */
  object: object | null;
  /** The master bar index, for differences of master bars. */
  masterBar?: number;
};

export type TexReadResult =
  { ok: true; score: alphaTab.model.Score } | { ok: false; messages: string[] };

/** Reads alphaTex with alphaTab 1.9.0's own importer (as the app's file import does). */
export function readAlphaTex(text: string, settings: alphaTab.Settings): TexReadResult {
  try {
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(text, settings);
    return { ok: true, score: importer.readScore() };
  } catch (error) {
    const messages: string[] = [];
    const bag = error as { iterateDiagnostics?: () => Iterable<{ message?: string }> };
    if (typeof bag.iterateDiagnostics === 'function') {
      for (const diagnostic of bag.iterateDiagnostics()) {
        if (diagnostic.message) messages.push(diagnostic.message);
      }
    }
    if (messages.length === 0) messages.push(error instanceof Error ? error.message : 'unknown');
    return { ok: false, messages };
  }
}

type Fields = Record<string, unknown>;
const json = (value: unknown) => JSON.stringify(value) ?? 'undefined';
const points = (list: readonly alphaTab.model.BendPoint[] | null | undefined) =>
  (list ?? []).map((p) => [p.offset, p.value]);

function masterBarFields(m: alphaTab.model.MasterBar): Fields {
  return {
    timeSignature: [m.timeSignatureNumerator, m.timeSignatureDenominator, m.timeSignatureCommon],
    isFreeTime: m.isFreeTime,
    isAnacrusis: m.isAnacrusis,
    isDoubleBar: m.isDoubleBar,
    isRepeatStart: m.isRepeatStart,
    repeatCount: m.repeatCount,
    alternateEndings: m.alternateEndings,
    tripletFeel: m.tripletFeel,
    section: m.section ? [m.section.marker, m.section.text] : null,
    tempo: m.tempoAutomations.map((a) => [a.ratioPosition, a.value]),
    directions: [...(m.directions ?? [])].sort((a, b) => a - b),
  };
}

const fermatasOf = (m: alphaTab.model.MasterBar) =>
  [...(m.fermata ?? new Map<number, alphaTab.model.Fermata>())]
    .map(([offset, f]) => [offset, f.type, f.length])
    .sort((a, b) => (a[0] as number) - (b[0] as number));

function trackFields(t: alphaTab.model.Track): Fields {
  const p = t.playbackInfo;
  return {
    name: t.name,
    program: p.program,
    volume: p.volume,
    balance: p.balance,
    isMute: p.isMute,
    isSolo: p.isSolo,
    staves: t.staves.length,
  };
}

function staffFields(s: alphaTab.model.Staff): Fields {
  return {
    isPercussion: s.isPercussion,
    tuning: [...s.stringTuning.tunings],
    capo: s.capo,
    transpositionPitch: s.transpositionPitch,
    displayTranspositionPitch: s.displayTranspositionPitch,
    notation: [s.showStandardNotation, s.showTablature, s.showSlash, s.showNumbered],
    bars: s.bars.length,
  };
}

function barFields(b: alphaTab.model.Bar): Fields {
  return {
    clef: b.clef,
    clefOttava: b.clefOttava,
    simileMark: b.simileMark,
    keySignature: [b.keySignature, b.keySignatureType],
    pedals: b.sustainPedals.map((p) => [p.ratioPosition, p.pedalType]),
    voices: b.voices.filter((v) => !v.isEmpty).length,
  };
}

function beatFields(b: alphaTab.model.Beat): Fields {
  return {
    rest: b.notes.length === 0,
    duration: b.duration,
    dots: b.dots,
    tuplet: [b.tupletNumerator, b.tupletDenominator],
    graceType: b.graceType,
    dynamics: b.dynamics,
    text: b.text,
    chordId: b.chordId,
    lyrics: b.lyrics,
    brush: [b.brushType, b.brushDuration],
    pickStroke: b.pickStroke,
    fade: b.fade,
    vibrato: b.vibrato,
    slashed: b.slashed,
    deadSlapped: b.deadSlapped,
    tapSlapPop: [b.tap, b.slap, b.pop],
    whammy: [b.whammyBarType, points(b.whammyBarPoints)],
    tremoloPicking: b.tremoloPicking ? [b.tremoloPicking.marks, b.tremoloPicking.style] : null,
    crescendo: b.crescendo,
    golpe: b.golpe,
    wahPedal: b.wahPedal,
    barre: [b.barreFret, b.barreShape],
    rasgueado: b.rasgueado,
    ottava: b.ottava,
    isLegatoOrigin: b.isLegatoOrigin,
    notes: b.notes.length,
  };
}

function noteFields(n: alphaTab.model.Note): Fields {
  return {
    pitch: n.realValue,
    fret: n.fret,
    string: n.string,
    percussionArticulation: n.percussionArticulation,
    isTieDestination: n.isTieDestination,
    isHammerPullOrigin: n.isHammerPullOrigin,
    isLeftHandTapped: n.isLeftHandTapped,
    harmonic: [n.harmonicType, n.harmonicValue],
    bend: [n.bendType, n.bendStyle, points(n.bendPoints)],
    isGhost: n.isGhost,
    isLetRing: n.isLetRing,
    isPalmMute: n.isPalmMute,
    isDead: n.isDead,
    isStaccato: n.isStaccato,
    accentuated: n.accentuated,
    slide: [n.slideInType, n.slideOutType],
    vibrato: n.vibrato,
    // Left-hand finger 0 (alphaTab NoOrDead) is not written; the export reports it before writing
    // (`alphatex-pipeline.ts`), so it compares as "no finger" here.
    fingering: [
      n.leftHandFinger === alphaTab.model.Fingers.NoOrDead
        ? alphaTab.model.Fingers.Unknown
        : n.leftHandFinger,
      n.rightHandFinger,
    ],
    trill: [n.trillValue, n.trillSpeed],
    ornament: n.ornament,
    showStringNumber: n.showStringNumber,
    isVisible: n.isVisible,
  };
}

/** Index path of a note (for comparing slur endpoints between the two Scores). */
function notePath(n: alphaTab.model.Note): string {
  const beat = n.beat;
  const voice = beat.voice;
  const bar = voice.bar;
  return [bar.staff.track.index, bar.staff.index, bar.index, voice.index, beat.index, n.index].join(
    '/',
  );
}

/**
 * Every difference between `written` (the Render Score) and `read` (alphaTab's reading of the
 * text), in score order. Equal Scores give an empty list.
 */
export function compareScores(
  written: alphaTab.model.Score,
  read: alphaTab.model.Score,
): TexMismatch[] {
  const out: TexMismatch[] = [];
  const fields = (
    where: string,
    a: Fields,
    b: Fields,
    object: object | null,
    extra: Partial<TexMismatch> = {},
  ) => {
    for (const key of Object.keys(a)) {
      if (json(a[key]) === json(b[key])) continue;
      out.push({
        where,
        field: key,
        written: json(a[key]),
        read: json(b[key]),
        object,
        ...extra,
      });
    }
  };
  fields(
    'score',
    { tracks: written.tracks.length, masterBars: written.masterBars.length },
    {
      tracks: read.tracks.length,
      masterBars: read.masterBars.length,
    },
    null,
  );
  written.masterBars.forEach((m, index) => {
    const other = read.masterBars[index];
    if (!other) return;
    const where = `bar ${index + 1}`;
    fields(where, masterBarFields(m), masterBarFields(other), m, { masterBar: index });
    const a = json(fermatasOf(m));
    const b = json(fermatasOf(other));
    if (a !== b) {
      out.push({ where, field: 'fermatas', written: a, read: b, object: m, masterBar: index });
    }
  });
  written.tracks.forEach((track, t) => {
    const otherTrack = read.tracks[t];
    if (!otherTrack) return;
    fields(`track ${t + 1}`, trackFields(track), trackFields(otherTrack), track);
    track.staves.forEach((staff, s) => {
      const otherStaff = otherTrack.staves[s];
      if (!otherStaff) return;
      const staffWhere = `track ${t + 1} / staff ${s + 1}`;
      fields(staffWhere, staffFields(staff), staffFields(otherStaff), staff);
      staff.bars.forEach((bar, b) => {
        const otherBar = otherStaff.bars[b];
        if (!otherBar) return;
        const barWhere = `${staffWhere} / bar ${b + 1}`;
        fields(barWhere, barFields(bar), barFields(otherBar), bar);
        bar.voices.forEach((voice, v) => {
          const otherVoice = otherBar.voices[v];
          if (voice.isEmpty && (!otherVoice || otherVoice.isEmpty)) return;
          const voiceWhere = `${barWhere} / voice ${v + 1}`;
          if (!otherVoice || otherVoice.beats.length !== voice.beats.length) {
            out.push({
              where: voiceWhere,
              field: 'beats',
              written: String(voice.beats.length),
              read: String(otherVoice?.beats.length ?? 0),
              object: voice,
            });
            return;
          }
          voice.beats.forEach((beat, i) => {
            const otherBeat = otherVoice.beats[i];
            if (!otherBeat) return;
            const beatWhere = `${voiceWhere} / beat ${i + 1}`;
            fields(beatWhere, beatFields(beat), beatFields(otherBeat), beat);
            beat.notes.forEach((note, n) => {
              const otherNote = otherBeat.notes[n];
              if (!otherNote) return;
              const noteWhere = `${beatWhere} / note ${n + 1}`;
              fields(noteWhere, noteFields(note), noteFields(otherNote), note);
              const a = note.slurDestination ? notePath(note.slurDestination) : null;
              const bSlur = otherNote.slurDestination ? notePath(otherNote.slurDestination) : null;
              if (a !== bSlur) {
                out.push({
                  where: noteWhere,
                  field: 'slur',
                  written: json(a),
                  read: json(bSlur),
                  object: note,
                });
              }
            });
          });
        });
      });
    });
  });
  return out;
}
