// The GP7 export pipeline behind `exportGp7` (`./gp7.ts`). Internal. MHD → Guitar Pro 7 file (`.gp`; MUSIC_ENGINE.md §4.3, §4.4; ADR-0002 Amendment 19, A44–A48).
//
// The pipeline, in order:
// 1. Validation: `validateDocument`; an invalid document is never exported (A2).
// 2. Export plan on a copy of the document (the input is never changed):
//    - tracks the GP7 writer cannot write faithfully are left out (A45: a non-percussion track with
//      a staff that has no strings, K11);
//    - export channels from the Playback Score's channel policy (`allocateChannels`, A44), as
//      metadata only; tracks without a channel are left out;
//    - slurs are removed from the copy (A46: the GP7 writer writes no note slurs);
//    - left-hand finger 0 is reported (A49: the GP7 writer writes only the five fingers);
//    - a staff whose transposition differs from the first staff's is reported (one per track);
//    - a track both muted and soloed is reported (one playback state per track);
//    - an ottava on a percussion staff is removed from the copy and reported (display only in MHD,
//      but a reader of the file may move the drum keys by an octave).
// 4a. Custom drum-kit pieces get collision-free input numbers (`./percussion-inputs.ts`).
// 3. Render Score: `toAlphaTab` of the planned copy, the only source of the file's music. The
//    Playback Score is never built here.
// 4. Export channels set on that fresh Score's tracks (it is never shown or played).
// 5. Serialization: alphaTab 1.9.0's `Gp7Exporter` after `Score.resetIds()`, so equal input gives
//    equal bytes.
// 6. Result: bytes and diagnostics, or diagnostics only (A47); no alphaTab type leaves this file.
import * as alphaTab from '@coderline/alphatab';
import {
  validateDocument,
  type MhdDocument,
  type Track,
  type ValidationIssue,
} from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import type { Gp7ExportResult } from './types.js';
import { allocateChannels, type ChannelPair } from '../playback/channels.js';
import { customElementType } from '../import/percussion.js';
import { BUILT_IN_ARTICULATION_IDS, builtInArticulations } from '../render/articulations.js';
import { allocateCustomInputs, INPUT_RANGE } from './percussion-inputs.js';
import { toAlphaTab } from '../render/to-alphatab.js';

export type Serializer = (score: alphaTab.model.Score) => Uint8Array;

export const defaultSerializer: Serializer = (score) => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return new alphaTab.exporter.Gp7Exporter().export(score, settings);
};

const failure = (diagnostics: Diagnostic[], issues: ValidationIssue[]): Gp7ExportResult => ({
  ok: false,
  diagnostics,
  issues,
});

/** A track the GP7 writer cannot write faithfully: not percussion, with a staff without strings. */
function unstrungStaves(track: Track): number[] {
  if (track.instrument.percussion) return [];
  return track.staves.flatMap((staff, index) => (staff.stringed ? [] : [index]));
}

/**
 * The GP7 export with an injected serializer (`exportGp7` passes alphaTab's; tests pass a failing
 * one). Internal: its signature has an alphaTab type and is never exported from the package.
 */
export function exportGp7With(input: unknown, serialize: Serializer): Gp7ExportResult {
  const validation = validateDocument(input);
  const issues = validation.issues.map((issue) => ({ ...issue, path: [...issue.path] }));
  if (!validation.valid || !validation.document) {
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
  const source: MhdDocument = validation.document;
  const diagnostics: Diagnostic[] = [];
  const sourceIndex = new Map(source.tracks.map((track, index) => [track.id, index]));

  // A45 (K11): left out, never written with a fabricated guitar tuning.
  const writable = source.tracks.filter((track, index) => {
    const staves = unstrungStaves(track);
    if (staves.length === 0) return true;
    diagnostics.push({
      code: 'unsupported',
      severity: 'warning',
      aspect: 'export',
      feature: 'staff.stringed',
      mhdIds: [track.id, ...staves.map((staff) => track.staves[staff]?.id ?? '')],
      location: { track: index, staff: staves[0] ?? 0 },
      detail: `Track "${track.name}" is left out of the Guitar Pro file: alphaTab 1.9.0's GP7 writer gives a staff without strings a guitar tuning and guitar fingering it does not have`,
    });
    return false;
  });

  // A44: the export channels, from the Playback Score's channel policy (metadata only).
  const plan = allocateChannels({ ...source, tracks: writable });
  const channels = new Map<string, ChannelPair>();
  for (const entry of plan.tracks) {
    const track = writable[entry.trackIndex];
    if (!track) continue;
    const index = sourceIndex.get(track.id) ?? entry.trackIndex;
    if (entry.playback) {
      channels.set(track.id, entry.playback);
      if (entry.sharesWith) {
        diagnostics.push({
          code: 'engine-policy',
          severity: 'info',
          aspect: 'export',
          feature: 'track.instrument',
          mhdIds: [track.id, entry.sharesWith],
          location: { track: index },
          detail: `All 15 melodic MIDI channels are in use; the track is written on channel ${entry.playback.primary}, shared with an earlier track of the same program and bank`,
        });
      }
    } else {
      diagnostics.push({
        code: 'engine-policy',
        severity: 'warning',
        aspect: 'export',
        feature: 'track.instrument',
        mhdIds: [track.id],
        location: { track: index },
        detail: `Track "${track.name}" is left out of the Guitar Pro file: all 15 melodic MIDI channels are in use and none has its program and bank`,
      });
    }
  }
  const tracks = writable.filter((track) => channels.has(track.id));
  if (tracks.length === 0) {
    diagnostics.push({
      code: 'unsupported',
      severity: 'error',
      aspect: 'export',
      feature: 'document',
      mhdIds: [],
      detail: 'No track of the document can be written to a Guitar Pro file',
    });
    return failure(diagnostics, issues);
  }

  // A47: alphaTab 1.9.0's GP7 writer writes a bar's endings only while the 32-bit mask is
  // positive, so a bar with ending 32 (bit 31) would silently lose all of its endings and the
  // repeat structure would change. Fail closed instead.
  const ending32 = source.masterBars.flatMap((masterBar, index) =>
    masterBar.alternateEndings?.includes(32) ? [{ masterBar, index }] : [],
  );
  if (ending32.length > 0) {
    for (const { masterBar, index } of ending32) {
      diagnostics.push({
        code: 'unsupported',
        severity: 'error',
        aspect: 'export',
        feature: 'masterBar.alternateEndings',
        mhdIds: [masterBar.id],
        location: { bar: index },
        detail: `Bar ${index + 1} has ending 32; alphaTab 1.9.0's GP7 writer would drop every ending of this bar, so no file is written`,
      });
    }
    return failure(diagnostics, issues);
  }

  // A46: the GP7 writer writes no note slurs; every slur of a written track is reported.
  for (const track of tracks) {
    for (const slur of track.slurs ?? []) {
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'track.slurs',
        mhdIds: [slur.id, slur.from, slur.to],
        location: { track: sourceIndex.get(track.id) ?? 0 },
        detail:
          'The slur is left out of the Guitar Pro file: alphaTab 1.9.0 writes only beat legato to GP7, not slurs between notes',
      });
    }
  }
  // A48: a GP7 file stores one playback state per track (`<PlaybackState>` Solo, Mute or Default);
  // alphaTab 1.9.0's writer writes Solo when a track is both soloed and muted, so the mute is lost.
  for (const track of tracks) {
    if (!track.mixer.mute || !track.mixer.solo) continue;
    diagnostics.push({
      code: 'unsupported',
      severity: 'warning',
      aspect: 'export',
      feature: 'track.mixer',
      mhdIds: [track.id],
      location: { track: sourceIndex.get(track.id) ?? 0 },
      detail: `Track "${track.name}" is both muted and soloed; a Guitar Pro file stores one playback state per track, so it is written as soloed and the mute is not in the file`,
    });
  }
  // A48: a GP7 file stores one transposition per track (`<Transpose>`), which alphaTab 1.9.0's
  // writer takes from the first staff; a later staff with a different transposition loses it.
  for (const track of tracks) {
    const first = track.staves[0]?.transpositionPitch ?? 0;
    track.staves.forEach((staff, staffIndex) => {
      if (staffIndex === 0 || (staff.transpositionPitch ?? 0) === first) return;
      diagnostics.push({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'staff.transpositionPitch',
        mhdIds: [staff.id],
        location: { track: sourceIndex.get(track.id) ?? 0, staff: staffIndex },
        detail: `The staff's transposition (${staff.transpositionPitch ?? 0} semitones) is not in the Guitar Pro file: it stores one transposition per track, the first staff's (${first})`,
      });
    });
  }
  // A49: alphaTab 1.9.0's GP7 writer writes `LeftFingering` only for the five fingers (Thumb 0 …
  // Little 4); left-hand finger 0 (open string / no finger, alphaTab NoOrDead) is not written.
  for (const track of tracks) {
    const trackIndex = sourceIndex.get(track.id) ?? 0;
    track.staves.forEach((staff, staffIndex) => {
      staff.bars.forEach((bar, barIndex) => {
        bar.voices.forEach((voice, voiceIndex) => {
          voice.beats.forEach((beat, beatIndex) => {
            beat.notes.forEach((note, noteIndex) => {
              if (note.effects?.fingering?.left !== 0) return;
              diagnostics.push({
                code: 'unsupported',
                severity: 'warning',
                aspect: 'export',
                feature: 'note.effects.fingering.left',
                mhdIds: [note.id],
                location: {
                  track: trackIndex,
                  staff: staffIndex,
                  bar: barIndex,
                  voice: voiceIndex,
                  beat: beatIndex,
                  note: noteIndex,
                },
                detail:
                  'Left-hand finger 0 (open string / no finger) is left out of the Guitar Pro file: alphaTab 1.9.0 writes only the five fingers',
              });
            });
          });
        });
      });
    });
  }
  // An ottava on a percussion staff is display only in MHD and cannot be shown there
  // (`ottava-not-displayed`); in a GP7 file a reader may take it as an octave shift of the drum
  // keys (MuseScore 4.7.8 does), so it is not written.
  const percussionOttavas = new Set<string>();
  for (const track of tracks) {
    if (!track.instrument.percussion) continue;
    const trackIndex = sourceIndex.get(track.id) ?? 0;
    track.staves.forEach((staff, staffIndex) => {
      staff.bars.forEach((bar, barIndex) => {
        if (!bar.ottava) return;
        percussionOttavas.add(bar.id);
        diagnostics.push({
          code: 'unsupported',
          severity: 'warning',
          aspect: 'export',
          feature: 'bar.ottava',
          mhdIds: [bar.id],
          location: { track: trackIndex, staff: staffIndex, bar: barIndex },
          detail: `The ${bar.ottava} line of a percussion staff is not in the Guitar Pro file: it cannot be shown on percussion, and a reader could take it as an octave shift of the drum sounds`,
        });
      });
    });
  }
  const planned: MhdDocument = {
    ...structuredClone(source),
    tracks: tracks.map((track) => {
      const copy = structuredClone(track);
      delete copy.slurs;
      for (const staff of copy.staves) {
        for (const bar of staff.bars) if (percussionOttavas.has(bar.id)) delete bar.ottava;
      }
      return copy;
    }),
  };

  // The articulation table is read before the id reset: its first read resets the ids itself.
  builtInArticulations();
  alphaTab.model.Score.resetIds();
  const render = toAlphaTab(planned);
  if (!render.ok) {
    return failure(
      [...diagnostics, ...render.diagnostics.map((d) => exportDiagnostic(d, tracks, sourceIndex))],
      issues,
    );
  }
  render.score.tracks.forEach((scoreTrack, index) => {
    const pair = channels.get(tracks[index]?.id ?? '');
    if (!pair) throw new Error(`No export channel for track ${index}`);
    scoreTrack.playbackInfo.primaryChannel = pair.primary;
    scoreTrack.playbackInfo.secondaryChannel = pair.secondary;
  });
  for (const diagnostic of render.diagnostics) {
    if (diagnostic.code === 'render-limited') continue; // A48: display only, the file keeps it
    diagnostics.push(exportDiagnostic(diagnostic, tracks, sourceIndex));
  }

  // 4a. Input numbers of custom drum-kit pieces. The Score is this export's own (fresh objects,
  // never shown or played), so its articulations may be changed; notes refer to them by index.
  const reserved = new Set(BUILT_IN_ARTICULATION_IDS);
  let exhausted = false;
  render.score.tracks.forEach((scoreTrack, index) => {
    const custom = scoreTrack.percussionArticulations.filter(
      (piece) => piece.elementType === customElementType(piece.outputMidiNumber),
    );
    if (custom.length === 0) return;
    const track = tracks[index];
    const trackIndex = sourceIndex.get(track?.id ?? '') ?? 0;
    const allocation = allocateCustomInputs(
      custom.map((piece) => piece.outputMidiNumber),
      reserved,
    );
    if (!allocation.ok) {
      exhausted = true;
      diagnostics.push({
        code: 'unsupported',
        severity: 'error',
        aspect: 'export',
        feature: 'note.pitch',
        mhdIds: track ? [track.id] : [],
        location: { track: trackIndex },
        detail: `Track "${track?.name ?? ''}" has ${allocation.keys.length} drum key(s) without a built-in kit piece whose own number belongs to a built-in piece (${allocation.keys.join(', ')}), but a Guitar Pro kit has only ${allocation.free} free input number(s) (${INPUT_RANGE.min}–${INPUT_RANGE.max} without alphaTab's built-in pieces); no file is written. Use fewer such drum keys in this track.`,
      });
      return;
    }
    for (const piece of custom) {
      const input = allocation.inputs.get(piece.outputMidiNumber);
      if (input === undefined || input === piece.id) continue;
      diagnostics.push({
        code: 'engine-policy',
        severity: 'info',
        aspect: 'export',
        feature: 'note.pitch',
        mhdIds: track ? [track.id] : [],
        location: { track: trackIndex },
        detail: `Drum key ${piece.outputMidiNumber} has no built-in kit piece and its number belongs to one; its custom piece is written with input number ${input} (it still sounds ${piece.outputMidiNumber})`,
      });
      piece.id = input;
    }
  });
  if (exhausted) return failure(diagnostics, issues);

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    // A copy: the caller owns a fresh array with its own buffer.
    bytes = new Uint8Array(serialize(render.score));
  } catch {
    // A47: the exception text is not exposed.
    diagnostics.push({
      code: 'export-failed',
      severity: 'error',
      aspect: 'export',
      feature: 'document',
      mhdIds: [],
      detail: "alphaTab's GP7 writer failed; no file is produced",
    });
    return failure(diagnostics, issues);
  }
  return { ok: true, bytes, format: 'gp7', diagnostics, issues };
}

/**
 * `info` diagnostics of the Render Score whose musical information the file loses: raised to
 * `warning` in the export (A48; D4). The half-open hi-hat on GM 42 is written as alphaTab's single
 * half-open articulation (A12); per-note velocities are not written. Every other diagnostic keeps
 * its severity.
 */
const RAISED = new Set(['approximated note.pitch', 'playback-ignored note.velocity']);

/**
 * A Render Score diagnostic of the planned copy as an export diagnostic (A48): aspect `export`,
 * the track index of the source document, and the severity of `RAISED`.
 */
function exportDiagnostic(
  diagnostic: Diagnostic,
  tracks: readonly Track[],
  sourceIndex: ReadonlyMap<string, number>,
): Diagnostic {
  const raised =
    diagnostic.severity === 'info' && RAISED.has(`${diagnostic.code} ${diagnostic.feature}`);
  const location =
    diagnostic.location?.track === undefined
      ? diagnostic.location
      : {
          ...diagnostic.location,
          track: sourceIndex.get(tracks[diagnostic.location.track]?.id ?? '') ?? 0,
        };
  return {
    ...diagnostic,
    aspect: 'export',
    severity: raised ? 'warning' : diagnostic.severity,
    mhdIds: [...diagnostic.mhdIds],
    ...(location ? { location } : {}),
  };
}
