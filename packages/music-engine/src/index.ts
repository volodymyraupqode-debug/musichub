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
