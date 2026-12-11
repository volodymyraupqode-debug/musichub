// The alphaTex export pipeline behind `exportAlphaTex` (`./alphatex.ts`). Internal. MHD → alphaTex
// text (`.atex`; MUSIC_ENGINE.md §4.3, §4.6).
//
// The pipeline, in order:
// 1. Validation: one `validateDocument` (`validateForConversion`); an invalid document is never
//    exported. The input is never changed.
// 2. Known limits of alphaTab 1.9.0's alphaTex (surveyed on the export corpus, §4.6), checked on the
//    validated document:
//    - endings above 8: its writer writes the 8 lowest only, and an `\ae` it cannot fill makes the
//      text unreadable or shifts the notes after it — refused;
//    - a natural harmonic touched at another fret than the note's: written as a plain `nh`, which
//      alphaTab reads at the note's fret, so the pitch changes — refused;
//    - left-hand finger 0 (open string / no finger): not written — reported;
//    - note spelling: not written (alphaTab chooses accidentals from the key signature; the pitch is
//      kept) — reported per track;
//    - a slur between two voices or two staves: the writer writes each voice of each staff as one
//      stream, so alphaTab pairs its start and end wrongly (or backwards) — left out of the export
//      copy and reported (as the GP7 export leaves out slurs it cannot write).
// 3. Render Score: `renderScoreOf` of the validated copy (the only source of the text's music; the
//    Playback Score is never built), after `Score.resetIds()` so that equal input gives equal text.
//    A drum key without one of alphaTab's built-in kit pieces cannot be named in alphaTex — refused.
//    Conversion diagnostics are passed on (display-only `render-limited` ones are not: the text
//    keeps the data, which step 5 verifies).
// 4. Serialization: alphaTab 1.9.0's `AlphaTexExporter`.
// 5. Verification: alphaTab's own `AlphaTexImporter` reads the text back and `compareScores`
//    compares it with the Render Score. Any difference, or a text it cannot read, refuses the export
//    (`export-failed`): no text is returned that alphaTab would read as a different score.
// 6. Result: the text and diagnostics, or diagnostics only; no alphaTab type leaves this file.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument, Track, ValidationIssue } from '@musichub/music-model';
import type { Diagnostic, DiagnosticLocation } from '../diagnostics/diagnostic.js';
import { customElementType } from '../import/percussion.js';
import { builtInArticulations } from '../render/articulations.js';
import { renderScoreOf } from '../render/to-alphatab.js';
import { copyIssues, validateForConversion } from '../render/validated.js';
import { compareScores, readAlphaTex, type TexMismatch } from './alphatex-verify.js';
import type { ValidatedDocument } from '../render/validated.js';
import type { AlphaTexExportResult } from './types.js';

export type TexSerializer = (score: alphaTab.model.Score, settings: alphaTab.Settings) => string;

export const defaultTexSerializer: TexSerializer = (score, settings) =>
  new alphaTab.exporter.AlphaTexExporter().exportToString(score, settings);

/** The highest ending alphaTab 1.9.0's alphaTex writer writes. */
export const MAX_TEX_ENDING = 8;

const failure = (diagnostics: Diagnostic[], issues: ValidationIssue[]): AlphaTexExportResult => ({
  ok: false,
  diagnostics,
  issues,
});

const quietSettings = () => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
};

type NoteVisit = {
  track: Track;
  location: Required<
    Pick<DiagnosticLocation, 'track' | 'staff' | 'bar' | 'voice' | 'beat' | 'note'>
  >;
  note: Track['staves'][number]['bars'][number]['voices'][number]['beats'][number]['notes'][number];
};

function* notesOf(doc: MhdDocument): Generator<NoteVisit> {
  for (const [t, track] of doc.tracks.entries()) {
    for (const [s, staff] of track.staves.entries()) {
      for (const [b, bar] of staff.bars.entries()) {
        for (const [v, voice] of bar.voices.entries()) {
          for (const [i, beat] of voice.beats.entries()) {
            for (const [n, note] of beat.notes.entries()) {
              yield {
                track,
                note,
                location: { track: t, staff: s, bar: b, voice: v, beat: i, note: n },
              };
            }
          }
        }
      }
    }
  }
}

/**
 * The alphaTex export with an injected serializer (`exportAlphaTex` passes alphaTab's; tests pass
 * a broken one). Internal: its signature has an alphaTab type and is never exported.
 */
export function exportAlphaTexWith(input: unknown, serialize: TexSerializer): AlphaTexExportResult {
  const checked = validateForConversion(input);
  if (!checked.ok) {
    const issues = copyIssues(checked.issues);
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    return failure(
      [
        {
          code: 'invalid-document',
          severity: 'error',
          aspect: 'export',
          feature: 'document',
          mhdIds: [],
          detail: `The document fails validateDocument with ${errors} error(s); it is not exported`,
        },
      ],
      issues,
    );
  }
  const issues = copyIssues(checked.validated.issues);
  const source = checked.validated.document;
  const diagnostics: Diagnostic[] = [];
  const errors: Diagnostic[] = [];

  // 2. Known limits of the alphaTex writer.
  source.masterBars.forEach((masterBar, index) => {
    const high = (masterBar.alternateEndings ?? []).filter((ending) => ending > MAX_TEX_ENDING);
    if (high.length === 0) return;
    errors.push({
      code: 'unsupported',
      severity: 'error',
      aspect: 'export',
      feature: 'masterBar.alternateEndings',
      mhdIds: [masterBar.id],
      location: { bar: index },
      detail: `Bar ${index + 1} has ending ${high.join(', ')}; alphaTab 1.9.0's alphaTex writes endings 1–${MAX_TEX_ENDING} only, so the repeat structure would change. No alphaTex is written.`,
    });
  });
  const spelled = new Map<string, { track: Track; index: number; ids: string[] }>();
  for (const { track, note, location } of notesOf(source)) {
    const harmonic = note.effects?.harmonic;
    if (
      harmonic?.type === 'natural' &&
      harmonic.fret !== undefined &&
      note.fret !== undefined &&
      harmonic.fret !== note.fret
    ) {
      errors.push({
        code: 'unsupported',
        severity: 'error',
        aspect: 'export',
        feature: 'note.effects.harmonic',
        mhdIds: [note.id],
        location,
        detail: `A natural harmonic touched at fret ${harmonic.fret} on fret ${note.fret}: alphaTab 1.9.0's alphaTex writes a natural harmonic without its fret, which is read at the note's fret, so it would sound at a different pitch. No alphaTex is written.`,
      });
    }
    if (note.effects?.fingering?.left === 0) {
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'note.effects.fingering.left',
        mhdIds: [note.id],
        location,
        detail:
          'Left-hand finger 0 (open string / no finger) is left out of the alphaTex: alphaTab 1.9.0 writes only the five fingers',
      });
    }
    if (note.spelling) {
      const entry = spelled.get(track.id) ?? { track, index: location.track, ids: [] };
      entry.ids.push(note.id);
      spelled.set(track.id, entry);
    }
  }
  for (const { track, index, ids } of spelled.values()) {
    diagnostics.push({
      code: 'unsupported',
      severity: 'warning',
      aspect: 'export',
      feature: 'note.spelling',
      mhdIds: ids,
      location: { track: index },
      detail: `The written spelling of ${ids.length} note(s) of track "${track.name}" is not in the alphaTex: alphaTab 1.9.0 writes the pitch only and chooses the accidentals from the key signature when it reads the text (the notes sound the same; an enharmonic spelling may differ)`,
    });
  }
  // Slurs between two voices or two staves cannot be written (see the header): left out.
  const voiceOf = new Map<string, string>();
  for (const { note, location } of notesOf(source)) {
    voiceOf.set(note.id, `${location.track}/${location.staff}/${location.voice}`);
  }
  const leftOut = new Set<string>();
  source.tracks.forEach((track, index) => {
    for (const slur of track.slurs ?? []) {
      if (voiceOf.get(slur.from) === voiceOf.get(slur.to)) continue;
      leftOut.add(slur.id);
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'track.slurs',
        mhdIds: [slur.id, slur.from, slur.to],
        location: { track: index },
        detail:
          "The slur is left out of the alphaTex: it joins two voices or two staves, and alphaTab 1.9.0's alphaTex writes each voice of each staff on its own, so alphaTab would pair it wrongly",
      });
    }
  });
  if (errors.length > 0) return failure([...errors, ...diagnostics], issues);
  let validated: ValidatedDocument = checked.validated;
  if (leftOut.size > 0) {
    const planned = structuredClone(source);
    for (const track of planned.tracks) {
      if (!track.slurs) continue;
      track.slurs = track.slurs.filter((slur) => !leftOut.has(slur.id));
      if (track.slurs.length === 0) delete track.slurs;
    }
    const plannedCheck = validateForConversion(planned);
    if (!plannedCheck.ok) throw new Error('Removing slurs made the document invalid');
    validated = plannedCheck.validated;
  }

  // 3. The Render Score. The articulation table is read before the id reset (its first read
  // resets the ids itself), so that equal input gives equal text.
  builtInArticulations();
  alphaTab.model.Score.resetIds();
  const render = renderScoreOf(validated);
  if (!render.ok) {
    return failure([...diagnostics, ...render.diagnostics.map(asExport)], issues);
  }
  for (const diagnostic of render.diagnostics) {
    if (diagnostic.code === 'render-limited') continue; // display only; the text keeps the data
    diagnostics.push(asExport(diagnostic));
  }
  const customDrums = new Map<string, Set<string>>();
  render.score.tracks.forEach((scoreTrack, trackIndex) => {
    const custom = new Set(
      scoreTrack.percussionArticulations.flatMap((piece, index) =>
        piece.elementType === customElementType(piece.outputMidiNumber) ? [index] : [],
      ),
    );
    if (custom.size === 0) return;
    for (const staff of scoreTrack.staves)
      for (const bar of staff.bars)
        for (const voice of bar.voices)
          for (const beat of voice.beats)
            for (const note of beat.notes) {
              if (!custom.has(note.percussionArticulation)) continue;
              const piece = scoreTrack.percussionArticulations[note.percussionArticulation];
              const id = render.idMap.mhdIdOf(note);
              const key = `${trackIndex} ${piece?.outputMidiNumber ?? '?'}`;
              const ids = customDrums.get(key) ?? new Set<string>();
              if (id) ids.add(id);
              customDrums.set(key, ids);
            }
  });
  for (const [key, ids] of customDrums) {
    const [trackIndex, drumKey] = key.split(' ');
    const track = source.tracks[Number(trackIndex)];
    errors.push({
      code: 'unsupported',
      severity: 'error',
      aspect: 'export',
      feature: 'note.pitch',
      mhdIds: [...ids],
      location: { track: Number(trackIndex) },
      detail: `Track "${track?.name ?? ''}" plays drum key ${drumKey}, which has no built-in alphaTab kit piece; alphaTab 1.9.0's alphaTex can name built-in pieces only, so it would be read as another drum. No alphaTex is written.`,
    });
  }
  if (errors.length > 0) return failure([...errors, ...diagnostics], issues);

  // 4. Serialization, 5. verification by alphaTab's own reader.
  const settings = quietSettings();
  let text: string;
  try {
    text = serialize(render.score, settings);
  } catch (error) {
    return failure(
      [...diagnostics, exportFailed(`alphaTab's alphaTex writer failed (${message(error)})`)],
      issues,
    );
  }
  const read = readAlphaTex(text, settings);
  if (!read.ok) {
    return failure(
      [
        ...diagnostics,
        exportFailed(
          `alphaTab 1.9.0 cannot read the alphaTex it wrote for this score (${read.messages.slice(0, 3).join('; ')}); no alphaTex is written`,
        ),
      ],
      issues,
    );
  }
  const other = compareScores(render.score, read.score);
  if (other.length > 0) {
    return failure(
      [
        ...diagnostics,
        exportFailed(
          `alphaTab 1.9.0 would read a different score from the alphaTex: ${other
            .slice(0, 5)
            .map(describe)
            .join(
              '; ',
            )}${other.length > 5 ? `; and ${other.length - 5} more` : ''}. No alphaTex is written.`,
          other.flatMap((m) => {
            const id = m.object ? render.idMap.mhdIdOf(m.object) : undefined;
            return id ? [id] : [];
          }),
        ),
      ],
      issues,
    );
  }
  return { ok: true, text, format: 'alphatex', diagnostics, issues };
}

function describe(m: TexMismatch): string {
  return `${m.where}: ${m.field} ${m.written} → ${m.read}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

function exportFailed(detail: string, mhdIds: string[] = []): Diagnostic {
  return {
    code: 'export-failed',
    severity: 'error',
    aspect: 'export',
    feature: 'document',
    mhdIds: [...new Set(mhdIds)],
    detail,
  };
}

/** A Render Score diagnostic as an export diagnostic (aspect `export`, fresh arrays). */
function asExport(diagnostic: Diagnostic): Diagnostic {
  return {
    ...diagnostic,
    aspect: 'export',
    mhdIds: [...diagnostic.mhdIds],
    ...(diagnostic.location ? { location: { ...diagnostic.location } } : {}),
  };
}
