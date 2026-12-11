// @musichub/music-engine: the alphaTab adapter (MUSIC_ENGINE.md §1–§6, ARCHITECTURE.md §3.1).
// This package is the only place in the repository that may import alphaTab. Its public API never
// exposes alphaTab types: consumers work with MHD (`@musichub/music-model`) and these types.
export {
  DIAGNOSTIC_CODES,
  type Diagnostic,
  type DiagnosticAspect,
  type DiagnosticCode,
  type DiagnosticLocation,
  type DiagnosticSeverity,
} from './diagnostics/diagnostic.js';
export { importScore, type ImportOptions, type ImportResult } from './import/index.js';
// GP7 export (MUSIC_ENGINE.md §4.4; ADR-0002 A44–A48): bytes of a `.gp` file and diagnostics; no
// alphaTab type is exposed.
export { exportGp7, type Gp7ExportResult } from './export/gp7.js';
// MIDI export (MUSIC_ENGINE.md §4.5; ADR-0002 A50–A55): bytes of a Standard MIDI File and
// diagnostics; no alphaTab or third-party type is exposed.
export { exportMidi, type MidiExportResult } from './export/midi.js';
// alphaTex export (MUSIC_ENGINE.md §4.6): the text of alphaTab 1.9.0's `AlphaTexExporter`, verified
// by alphaTab's own reader before it is returned; diagnostics; no alphaTab type.
export { exportAlphaTex, type AlphaTexExportResult } from './export/alphatex.js';
// The PlaybackController contract (MUSIC_ENGINE.md §5; ADR-0002 A30–A32). Types only: the
// controller and its alphaTab renderer are created inside this package by the web integration.
export type {
  LoopResult,
  PlaybackAudioState,
  PlaybackAudioStatus,
  PlaybackController,
  PlaybackLoop,
  PlaybackLoadFailure,
  PlaybackLoadResult,
  PlaybackLoadStatus,
  RenderRequest,
  RenderScoreHandle,
  ScoreRenderer,
  TrackMixChange,
  TrackMixResult,
  TrackMixState,
} from './playback/controller-types.js';
// NoteEvents (MUSIC_ENGINE.md §3.5; ADR-0002 A42–A43): alphaTab-compatible note-on events on the
// music-model timeline. The `NoteEvent` type is music-model's; no alphaTab type is exposed.
export { buildNoteEvents, type NoteEventsResult } from './playback/note-events.js';
// Browser playback (owner decisions O1–O4, ADR-0004; MUSIC_ENGINE.md §5 *Browser playback*): the
// alphaTab browser API and a PlaybackController in one container; no alphaTab type is exposed.
export {
  createBrowserPlayback,
  type BrowserPlayback,
  type BrowserPlaybackOptions,
  type NotationColors,
  type RenderProgress,
  type RenderStage,
  type ScoreLayout,
  type ScoreView,
} from './browser/create-browser-playback.js';
