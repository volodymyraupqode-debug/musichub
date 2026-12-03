# @musichub/music-engine — alphaTab adapter

The alphaTab adapter of MusicHub (MUSIC_ENGINE.md §1–§6, ARCHITECTURE.md §3.1): import and export, MHD ⇄ alphaTab Score, render controller, playback and the playback clock. MHD (`@musichub/music-model`) stays the only persisted music model; alphaTab objects, alphaTab JSON and alphaTab runtime ids are never persisted (AGENT_RULES.md §4).

**Status:** Phase 1 PR 4a (merged, PR #31): the file importer `importScore`. PR 4b (merged, PR #32): the internal `toAlphaTab` Render Score adapter (ADR-0002 A27). PR 4c (merged, PR #35): the internal Playback Score and `midiLoad` hook module (ADR-0002 A28, A29). The internal audio-anchored `PlaybackClock` implementation (merged, PR #36; ADR-0004 Addendum 2, Option B tick interpolation) its internal driver from alphaTab's player events, and the internal `PlaybackController` (merged, PR #37; ADR-0002 A30–A32). The public browser entry `createBrowserPlayback` and the asset copy script (merged, PR #42; ADR-0004 Addendum 4). The exports follow in later Phase 1 pull requests, within the decisions recorded in ADR-0002 (A1–A26) and ADR-0004. MHD v1 is not declared stable, so nothing here saves documents for users (A24).

## Import: `importScore()`

```ts
import { importScore } from '@musichub/music-engine';

const result = importScore(bytes, { documentId }); // documentId: lowercase UUIDv7 from the caller
if (result.ok) {
  result.document; // validated MHD v1
  result.diagnostics; // conversion diagnostics (unsupported, approximated, …)
  result.issues; // validateDocument warnings
} else {
  result.diagnostics; // ≥ 1 error: unsupported-format, load-failed, limit-exceeded, unsupported, invalid-document
  result.issues; // validateDocument issues when validation failed
}
```

- Contract, mapping and loss policy: MUSIC_ENGINE.md §4.1a, ADR-0002 A26. Coverage and evidence per alphaTab property: [COVERAGE.md](COVERAGE.md).
- Never throws and never returns a partial document. Element ids come from `options.generateId` (default: music-model `generateId`); alphaTab ids are never used.
- The public API exposes no alphaTab type; `fromAlphaTab(score)` is internal.
- Fixtures: the 14 hand-authored S4 MusicXML files in `fixtures/import/musicxml` (provenance and SHA-256 in `fixtures/import/SOURCES.md`) with exact goldens in `fixtures/import/expected`. Regenerate the goldens deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/import/fixtures.test.ts` and review the diff.

## Render Score: `toAlphaTab()` (internal, PR 4b)

`src/render/to-alphatab.ts` builds the alphaTab **Render Score** of a valid MHD document for notation and hit-testing (MUSIC_ENGINE.md §4.1b, ADR-0002 A5, A27). It returns alphaTab objects, so it is **not exported** from the package entry point (K1); the render controller and playback code that will use it live inside this package (later PRs).

```ts
const result = toAlphaTab(doc); // internal
if (result.ok) {
  result.score; // RenderScore: a fresh alphaTab Score, every track, never used for MIDI
  result.idMap; // MHD id ↔ alphaTab object, valid for this Score only
  result.diagnostics; // unsupported, approximated, render-limited, …
  result.issues; // validateDocument warnings
} else {
  result.diagnostics; // invalid-document or unsupported (error); no Score
}
```

- Not a Playback Score: tracks keep alphaTab's default MIDI channels 0/0 as placeholders and are never played; the Playback Score is separate (below).
- Coverage and evidence per MHD field: [COVERAGE.md](COVERAGE.md) (*Render Score*). Goldens: `fixtures/render/expected` (complete serialized alphaTab model without generated ids, diagnostics, issues). Regenerate deliberately with `UPDATE_GOLDEN=1 pnpm vitest run src/render/fixtures.test.ts`, run Prettier on the folder and review the diff.
- The headless SVG render test is Node evidence only, not browser verification. The Strategy B regression oracle (A1; test support in `src/test-support/strategy-b`, tests in `src/render/strategy-b.test.ts`) compares the Render Score with alphaTab's own alphaTex import of independently generated alphaTex on the complete serialized model; scope, gaps and the discrepancy D1 it found (fixed by owner decision D1): [COVERAGE.md](COVERAGE.md) (*Strategy B oracle*).

## Playback Score: `toPlaybackScore()` and the `midiLoad` hook (internal, PR 4c)

`src/playback/` builds the separate **Playback Score** (only tracks with a playback channel, with their channels and the Playback brush default) and the synchronous `midiLoad` hook module that replaces alphaTab's Render MIDI with it, applies the whole-keyboard-track sustain pedal by note-off extension and fails closed (MUSIC_ENGINE.md §4.1c, ADR-0002 A28). A10 (implicit repeat start) is deferred: such documents play in alphaTab's repeat order with a warning (A29). Nothing here is exported, and there is no `PlaybackController` or clock.

- Evidence: [COVERAGE.md](COVERAGE.md) (*Playback Score*): Node tests with alphaTab's MIDI generator, a fake `AlphaTabApi` and alphaTab's offline synthesizer. Not a browser run and not a listening check.

## Playback clock: `AudioAnchoredClock` (internal)

`src/playback/clock.ts` implements music-model's `PlaybackClock` contract (MUSIC_ENGINE.md §5.1, ADR-0004 Addendum 2). It is not exported from the package entry point and imports no alphaTab: the future `PlaybackController` feeds it from alphaTab's player events (`position`, `setTransport`) and supplies the effective tick rate (`setTickRate`, ticks per second at the current speed; the caller updates it after every speed or tempo change, the clock never clears or infers it) and the score end (`setScoreEnd`). The time source is injected. Tests: `src/playback/clock.test.ts` (Node, a fake time source; no browser or audio).

`src/playback/clock-driver.ts` (`driveClock`, internal) attaches the clock to alphaTab's `playerStateChanged`, `playerPositionChanged` and `midiLoaded` events. Each event gives its own speed (`modifiedTempo / originalTempo`) and effective tick rate (`modifiedTempo × PPQ / 60`); the loaded MIDI gives the score end. Tests: `src/playback/clock-driver.test.ts` (fake events, and alphaTab's AlphaSynth with the offline output).

## PlaybackController (internal factory, public contract)

`createPlaybackController({ api, renderer, time })` (`src/playback/controller.ts`) loads an MHD document through an injected `ScoreRenderer` (`allTracksRenderer` renders every track), plays it through the `midiLoad` hook, exposes the clock, and manages mute, solo and volume by MHD track id (MUSIC_ENGINE.md §5, ADR-0002 A30–A32). The contract types (`PlaybackController`, `ScoreRenderer`, `RenderRequest`, `RenderScoreHandle`, `PlaybackLoadResult`, `TrackMix*`) are exported from the package entry point; the factory takes the alphaTab API and stays internal. Tests: `src/playback/controller.test.ts` (fake API), `src/playback/controller-offline.test.ts` (alphaTab's synthesizer offline).

## Browser playback: `createBrowserPlayback()`

```ts
import { createBrowserPlayback } from '@musichub/music-engine';

const playback = createBrowserPlayback({
  container,
  assetBaseUrl: '/alphatab/1.9.0/',
  // optional, applied once at creation; the web app passes the light notation tokens
  notation: { ink: '#16191F', inkMuted: '#5A6272', staffLine: '#8C929C' },
});
await playback.controller.load(document); // renders every track, then plays through the Playback Score
playback.dispose(); // on unmount; idempotent
```

Browser only (MUSIC_ENGINE.md §5 *Browser playback*, ADR-0004 Addendum 4). The assets come from this package's bin: `musichub-copy-alphatab-assets public/alphatab` copies the pinned alphaTab's worklet script, core, Bravura font and SoundFont with their licence files, and alphaTab's own `LICENSE` and `LICENSE.header` (for `/legal/notices`, ADR-0004 Addendum 5), into `public/alphatab/1.9.0/`. Tests: `src/browser/*.test.ts` (fake API, no browser); the browser run is `apps/web/e2e/studio-local.spec.ts`.

## NoteEvents: `buildNoteEvents()`

`buildNoteEvents(doc)` (`src/playback/note-events.ts`; MUSIC_ENGINE.md §3.5, ADR-0002 A42–A43) returns every MIDI note-on alphaTab 1.9.0 plays for the document's notes as music-model `NoteEvent`s on the canonical timeline, for every track, with diagnostics for ties that the played order breaks, the ignored `Note.velocity` and a played order alphaTab does not follow. Tests: `src/playback/note-events.test.ts`.

## alphaTab boundary

This is the **only** package that may import `@coderline/alphatab` (pinned to 1.9.0 through the pnpm catalog; ADR-0004). Throw-away spikes in `spikes/*` are the only other exception. ESLint and dependency-cruiser enforce it independently:

| Check | Where | Effect |
|---|---|---|
| ESLint `no-restricted-imports` | `@musichub/config/eslint/base` | rejects `@coderline/alphatab`, its subpaths and `@coderline/alphatab-*` in every package |
| ESLint preset `@musichub/config/eslint/music-engine` | `packages/config/eslint/music-engine.js` | the base preset without the alphaTab ban; throws when used outside this package |
| dependency-cruiser `alphatab-only-in-music-engine` | `.dependency-cruiser.cjs` | fails `pnpm depcruise` on any resolved alphaTab import outside this package and `spikes/*` |
| dependency-cruiser `music-engine-eslint-preset-only-in-music-engine` | `.dependency-cruiser.cjs` | fails `pnpm depcruise` when another package loads the music-engine ESLint preset |

`src/boundary.test.ts` checks the ESLint side against the real `eslint.config.js` of this package and of other packages.

The public API must not expose alphaTab types: consumers work with MHD and the shared contracts in `music-model` (MUSIC_ENGINE.md §3.6).

## Commands

```bash
pnpm --filter @musichub/music-engine lint
pnpm --filter @musichub/music-engine typecheck
pnpm --filter @musichub/music-engine test
pnpm --filter @musichub/music-engine build
```
