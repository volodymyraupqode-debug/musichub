# ADR-0004: alphaTab integration under Next.js Turbopack

- **Status:** Accepted with documented limitations
- **Date:** 2026-11-21 (proposed), 2026-11-23 (accepted after spike S1, ROADMAP.md S2-04)
- **Deciders:** project owner
- **Spec sections:** ARCHITECTURE.md §4; MUSIC_ENGINE.md §2.3, §10 (S1)
- **Evidence:** [docs/spikes/s1-turbopack.md](../spikes/s1-turbopack.md)
- **Addendum:** 2026-11-24, spike S6 clock findings, status *Deferred* (no decision), see [Addendum](#addendum-2026-11-24-spike-s6-clock-measurements--status-deferred)
- **Addendum 2:** 2026-11-25, S6 audio clock fallback accepted by the owner, see [Addendum 2](#addendum-2-2026-11-25-s6-audio-clock-fallback--accepted-owner-decision)
- **Addendum 4:** 2026-12-03, versioned asset path and package-owned asset copy (owner decisions O3, O4), see [Addendum 4](#addendum-4-2026-12-03-versioned-alphatab-assets-and-the-browser-integration-owner-decisions)
- **Addendum 5:** 2026-12-03, alphaTab licence files in the asset copy, `/legal/notices` and the attribution check (owner decisions N1–N3), see [Addendum 5](#addendum-5-2026-12-03-licence-files-legal-notices-and-the-attribution-check-owner-decisions)

## Context

Next.js 16 builds with Turbopack by default, and Turbopack runs no webpack plugins. alphaTab 1.9.0 documents a Turbopack setup ("Next.js with Turbopack"): copy its runtime assets into `public/` and point `core.scriptFile`, `core.fontDirectory` and `player.soundFont` at them. Before spike S1 it was open whether rendering runs in a worker under Turbopack, whether the production build works, whether playback works in Chrome, Firefox and Safari, and what the worklet core costs.

## Decision

- Integrate alphaTab 1.9.0 with the documented Turbopack setup, without `@coderline/alphatab-webpack` and without `next build --webpack`.
- A `predev`/`prebuild` script copies `font/`, `soundfont/`, `alphaTab.mjs` and `alphaTab.core.mjs` from the installed package into a git-ignored `public/alphatab/` of the consuming app.
- Settings: `core.scriptFile: '/alphatab/alphaTab.mjs'`, `core.fontDirectory: '/alphatab/font/'`, `player.soundFont: '/alphatab/soundfont/sonivox.sf2'` (prefixed with `basePath` if one is used); `core.useWorkers: true`; `player.outputMode: WebAudioAudioWorklets`.
- alphaTab is created only in the browser (`useEffect`) and destroyed with `api.destroy()`.
- The setup and the copy script move into the production architecture (`packages/music-engine`, `apps/web`) in **Phase 1**. Until then they exist only in `spikes/s1-turbopack`; alphaTab stays banned outside `packages/music-engine` and `spikes/*`.
- The alphaTab attribution ("♪ alphaTab.net") stays visible as alphaTab renders it (PROJECT_SPEC.md §7, Q9).
- `next build --webpack` with `@coderline/alphatab-webpack` remains a documented fallback only; switching to it requires a new ADR.

## Rationale (spike S1)

- Turbopack bundles and starts the alphaTab workers itself (2 workers per alphaTab instance, `turbopack-worker-*.js`).
- The audio worklet loads `alphaTab.mjs` / `alphaTab.core.mjs` from `public/alphatab/` through `core.scriptFile` (`AudioWorklet.addModule` succeeded).
- Development (`next dev`) and production (`next build` + `next start`) both work with Next.js 16.4.6, React 19.3.1 and alphaTab 1.9.0.
- Theming through `display.resources` changes the colours alphaTab writes into its SVG output.
- Browser matrix:

| Browser | How it was checked | Result |
|---|---|---|
| Chromium | Automated: embedded Chromium (dev + production, playback cycle via instrumentation) and Playwright smoke | PASS |
| Playwright WebKit | Automated: Playwright smoke (production). This is Playwright's WebKit build, not Safari | PASS |
| Safari | Manual check by the owner, including audible playback, pause and resume | PASS |
| Firefox | Manual check by the owner, including audible playback, pause and resume | PASS |

Safari and Firefox were not covered by automated tests; their versions and timings were not recorded.

## Limitations

- **Two copies of alphaTab.** alphaTab is part of the Turbopack bundle (in the spike the largest JS chunk was 1,261,900 B) and is also served as `public/alphatab/alphaTab.core.mjs` for the audio worklet, loaded on the first Play. In the spike build the core measured 2,606,053 B (533,385 B gzip); this is a measurement of alphaTab 1.9.0 in that build, not a guaranteed size for future versions.
- **Caching.** `/alphatab/*` should be cached for a long time, but `immutable` caching is allowed only for versioned or otherwise guaranteed-unchanging URLs. The copied file names are not content-hashed, so the production setup must either version the path (for example by alphaTab version) or use revalidating cache headers. Decided in Phase 1.
- **Track selection.** `api.tex()` and `renderTracks` render only the first track unless the track list (or `'all'`) is passed.
- **Attribution check.** The attribution is drawn as SVG paths, not text; it can only be verified visually or by image comparison.
- **Not measured:** autoplay behaviour (the embedded Chromium allowed audio without a gesture), `AudioContext.outputLatency`, and the real latency to audible sound. These belong to spike S6 and Phase 2 calibration.

## Consequences

- Phase 1 builds `packages/music-engine` and the `apps/web` integration on this setup, moving the copy script and settings from `spikes/s1-turbopack` (the spike stays until the end of Sprint 2 for S2/S3/S7).
- Phase 1 decides the cache strategy for `/alphatab/*` (versioned path or revalidation) and may copy only the files that are used (`sonivox.sf2`, the Bravura web font, licence texts).
- The third-party notices page lists alphaTab (MPL-2.0), Bravura (OFL) and SONiVOX (Apache-2.0).
- Every code path that renders a score passes the track list explicitly.
- The mobile `ScoreView` bundle (MOBILE.md §4.4) is built with Vite and is not covered by this ADR.

## Alternatives considered

- **`next build --webpack` + `@coderline/alphatab-webpack`:** not needed, since Turbopack works in all four browser checks; it would leave the Next.js default build and add a plugin. Kept as fallback.

## Addendum (2026-11-24): spike S6 clock measurements — status Deferred

This addendum records findings only; the decision above is unchanged and no clock decision is taken. Evidence: [docs/spikes/s6-audio-clock-accuracy.md](../spikes/s6-audio-clock-accuracy.md) (ROADMAP.md S2-08).

- alphaTab 1.9.0 `playerPositionChanged` timing was measured against the browser's audio-frame clock in Playwright Chromium and Playwright WebKit (headless, macOS). p95 anchor jitter: Chromium below 10 ms in 9/9 runs; WebKit above 10 ms at the default `positionUpdateIntervalInMilliseconds = 10` in 3 of 4 speed-1.0 runs and below 10 ms at `0` in 3/3 runs.
- Only browser-reported latency values were recorded (`outputLatency` 24 ms in Chromium, 8.94 ms in WebKit). The *Not measured* item above (real latency to audible sound) remains open: no loopback was performed, and Safari on a real device and Firefox were not measured.
- Provisional, not accepted: 10 ms as the base interval for Chromium; `0` as a possible fallback for WebKit, not confirmed for Safari. A decision is deferred until measurements against the audio output exist.

## Addendum 2 (2026-11-25): S6 audio clock fallback — accepted (owner decision)

The decision above and the 2026-11-24 addendum are unchanged; this addendum records a new decision. The 2026-11-24 addendum deferred a clock decision "until measurements against the audio output exist". The owner has decided **not** to wait for such measurements and accepts the fallback below on the evidence of the offline replay, with the limitations listed. ROADMAP.md Phase 0 exit criterion 3 ("S6 clock jitter < 10 ms, or a fallback is chosen") is met through the fallback alternative; the 10 ms target itself is unchanged and not claimed as met.

Evidence: offline replay of the 18 historical S6 runs through a research clock model, [spikes/s6-audio-clock/REPLAY.md](../../spikes/s6-audio-clock/REPLAY.md) (commit `9b21fe8`; per-run results in `spikes/s6-audio-clock/data/clock-replay/`), and the S6 report [docs/spikes/s6-audio-clock-accuracy.md](../spikes/s6-audio-clock-accuracy.md).

**Accepted fallback (to be implemented in Phase 1 by `packages/music-engine`):**

1. **Clock model:** an audio-anchored, interpolated playback clock (MUSIC_ENGINE.md §5.1). Each `playerPositionChanged` event is an anchor; between anchors the clock extrapolates with `performance.now()` at the playback speed.
2. **Anchors:** score time = `currentTime × playbackSpeed` (milliseconds on alphaTab's timeline; alphaTab rescales `currentTime` on a speed change and emits a seek, the product stays continuous). `currentTick` is tracked separately: it is an integer, truncated and offset by one tick, and converting between ticks and time needs the tempo map, so the two are not interchangeable.
3. **Corrections:** a new anchor that differs from the displayed clock by less than **30 ms** (playback time) is **slewed** at **10 %** of elapsed playback time; a difference of 30 ms or more **snaps**.
4. **Update interval:** `positionUpdateIntervalInMilliseconds = 0` for WebKit/Safari; `10` (the alphaTab default, the validated configuration) for Chromium and other browsers.
5. **No extrapolation before a valid anchor:** after play, resume or a seek (`isSeek`, including alphaTab's pause reset, stop reset, loop restart and speed change), the clock holds its position until the first valid main-playback anchor arrives.

**Accepted limitations (not resolved by this decision):**

- No physical audio-output loopback was performed.
- No real Safari, Firefox, mobile or other hardware testing was performed; Playwright WebKit is not Safari.
- The offline replay uses historical browser-clock data against the player's own audio-frame timeline, not sound at the output.
- WebKit p99 at the 0 ms interval reached 9.54 ms in the worst recorded run, 0.46 ms below the 10 ms target; only three WebKit runs exist at the 0 ms interval.
- The CPU and message overhead of the 0 ms interval was not measured.
- Speed changes, pauses during playback, loops and count-in are covered by 17 synthetic lifecycle tests of the model, not by the recorded runs.
- Physical output latency is unknown; calibration (Phase 2) remains unverified.
- The S6 clock model is research code. Phase 1 must implement this policy in `music-engine` and verify it there.

## Addendum 3 (2026-12-02): tick interpolation of the playback clock (owner decision) and implementation status

Addendum 2 is unchanged. It keeps `currentTick` as a separate anchor because converting ticks to time needs the tempo map, but it does not say how the tick reading moves between position events.

**Decision (owner, 2026-12-02, Option B — interpolate).** Between position events the tick is interpolated with a tick rate the caller supplies explicitly: score ticks per second at the current effective playback speed. The clock never guesses a tempo or derives a rate from missing tempo-map information; without a valid rate it does not extrapolate the tick. A new position anchor resets the interpolation origin; a rate update re-anchors at the current interpolated tick before the new rate applies; the rate is not multiplied by the playback speed again; the tick never runs past the score end. The alternative, holding the tick at its last anchor between events, was not chosen.

**Implementation status (2026-12-02).** Implemented locally in `packages/music-engine/src/playback/clock.ts` (`AudioAnchoredClock`, internal) on branch `phase1/playback-clock`, not reviewed or merged; the `PlaybackClock` contract is in `music-model` (MUSIC_ENGINE.md §3.6, §5.1 *Implementation*). Points the decision text did not spell out and the implementation settles, all documented in §5.1: the tick is reset to each accepted position's `currentTick` and not slewed; out-of-order covers both an earlier page time and a non-seek position earlier in score time than the last accepted one (the tick is not compared: alphaTab derives it from the time, and its end-of-score clamp reports `endTick + 1` at exactly `endTime` and then `endTick` at the same time; correction approved by the owner on 2026-12-02 after a post-implementation audit); the first position after waiting is applied without an `onSeek` notification; the rate is kept across seeks and speed changes until the caller changes it.

**Update (2026-12-02):** merged as PR #36 (merge commit `91242cb`), including the score-time-only stale rule (`2d6ce21`).

**Tick rate after a speed or tempo change (owner decision, 2026-12-02).** Supplying the updated effective tick rate is the caller's responsibility. A speed change (an alphaTab seek) re-anchors the clock, which holds until the next valid position; the existing rate is retained. The clock never clears the rate automatically and never infers one from the speed, the tempo or missing tempo-map data. The caller supplies the new `ticksPerSecond`, already expressed at the current playback speed, after every speed change and tempo change; the clock does not multiply it by the speed again. Evidence: Node unit tests with a fake time source, including the 17 S6 lifecycle scenarios. **Not verified:** any browser (Chromium, WebKit, real Safari, Firefox), the real `AlphaTabApi`, physical audio-output timing and latency, the CPU cost of the 0 ms interval, and calibration (Phase 2). No `PlaybackController` uses the clock yet.

## Addendum 4 (2026-12-03): versioned alphaTab assets and the browser integration (owner decisions)

The decision above, Addenda 1–3 and the documented limitations are unchanged. On 2026-12-03 the owner approved the Phase 1 browser integration with these decisions (O1–O6 of the preflight report):

- **O3 — asset copy owned by music-engine.** The copy script moves out of the spike into `packages/music-engine` (`scripts/copy-alphatab-assets.mjs`, bin `musichub-copy-alphatab-assets`). It resolves the pinned alphaTab from music-engine, so the consuming app needs no alphaTab dependency, and copies only the files a page loads by URL: `alphaTab.mjs`, `alphaTab.core.mjs`, the Bravura `woff2`, `woff` and `otf` (alphaTab's default font sources) with `Bravura-OFL.txt`, and `sonivox.sf2` with the SoundFont `LICENSE`. It fails before writing when a file is missing or another alphaTab version is installed.
- **O4 — versioned path.** The assets are served from `/alphatab/<alphaTab version>/`, today `/alphatab/1.9.0/` (`apps/web/public/alphatab/1.9.0/`, git-ignored, also a Turbo build output). This settles the *Caching* limitation's choice: the URL changes with the alphaTab version, so long caching becomes possible for these files. No cache headers are configured yet; that is deployment work.
- **O2 — public factory.** `createBrowserPlayback({ container, assetBaseUrl })` in music-engine sets `core.scriptFile`, `core.fontDirectory` and `player.soundFont` under `assetBaseUrl`, with `core.useWorkers: true` and `player.outputMode: WebAudioAudioWorklets`, and returns the PlaybackController and `dispose()` (MUSIC_ENGINE.md §5 *Browser playback*).
- **O5, O6.** The unlinked route `/studio/local` in `apps/web` and `generateDocumentId()` (UUIDv7) in music-model (ARCHITECTURE.md §4).

**Implementation status (2026-12-03).** Implemented locally on branch `phase1/web-alphatab-integration`, not reviewed or merged. In a production build (`next build`, Turbopack) alphaTab's render workers start when alphaTab is imported through `@musichub/music-engine`, and the audio worklet loads `/alphatab/1.9.0/alphaTab.mjs`: Playwright Chromium and Playwright WebKit import, render and play the fixture `mx09-multiple-parts.musicxml` (`apps/web/e2e/studio-local.spec.ts`). **Not verified:** Safari and Firefox (no manual check of this build), audible output, the attribution on a score of more than 10 bars, `/legal/notices`, cache headers. The page is a local development tool and is not shown to users.

**Update (2026-12-03):** merged as PR #42 (merge commit `7795b29`): `createBrowserPlayback`, the asset copy into `/alphatab/1.9.0/`, `generateDocumentId` and the unlinked `/studio/local` with its Chromium and Playwright WebKit production-build tests. The limitations above are unchanged: Playwright WebKit is not Safari, Firefox and listening are not checked, and `/studio/local` stays internal and unlinked until `/legal/notices` and the attribution test exist.

## Addendum 5 (2026-12-03): licence files, `/legal/notices` and the attribution check (owner decisions)

The decision above and Addenda 1–4 are unchanged. Addendum 4's copied file list (O3) is extended by owner decision N1:

- **N1 — licence source.** music-engine's asset copy also copies alphaTab's `LICENSE` (MPL-2.0 with alphaTab's copyright notice) and `LICENSE.header` (integrated libraries and the attribution note) from the pinned package root into `/alphatab/1.9.0/`, byte for byte; a missing file fails the copy before anything is written. `/legal/notices` renders these files and the already copied `font/Bravura-OFL.txt` and `soundfont/LICENSE` at build time; there is no second copy of any licence text in the repository.
- **N2 — language.** The page is plain English without an i18n framework (DESIGN_SYSTEM.md §8 and ROADMAP.md differ on when i18n starts; recorded in ARCHITECTURE.md §4).
- **N3 — attribution check.** A geometric DOM check in Playwright: alphaTab 1.9.0 draws the "♪ alphaTab.net" mark as filled outlines appended to the staff-line path of the bar it ends at (`AttributionGlyph`, `_placeAttribution`), so the check takes the closed sub-paths of that path that are not staff lines, maps them through the path's screen matrix and requires them to be displayed, inside every clipping box (the SVG viewport and every ancestor whose overflow is not `visible`) and the viewer, and not covered at their centres. Screenshots are attached to the Playwright report. Negative controls: the same assertion fails when the viewer clips the mark (`overflow: hidden`, height measured to the mark's middle) and when an element covers it. This supersedes the S1 finding that the mark could be checked only visually; it depends on alphaTab 1.9.0's drawing, so an alphaTab upgrade re-checks it.

**Implementation status (2026-12-03).** Implemented locally on branch `phase1/legal-notices-attribution`, not reviewed or merged. Evidence: the music-engine copy tests (byte equality of `LICENSE` and `LICENSE.header` with the pinned package root, missing-file failures) and Playwright Chromium and WebKit on a production build (`apps/web/e2e/legal-notices.spec.ts`, `attribution.spec.ts`; original 12-bar fixture `apps/web/e2e/fixtures/attribution-12-bars.musicxml`). **Open:** the dark-theme attribution run (with `applyTheme`); the full Apache License 2.0 text for the SONiVOX SoundFont, which the pinned package does not ship (only its notice); Safari and Firefox; a legal review of the page. `/studio/local` stays unlinked.

**Update (2026-12-03, owner decision):** the full Apache License 2.0 text is closed as an open item. The canonical text published by the Apache Software Foundation (<https://www.apache.org/licenses/LICENSE-2.0.txt>, retrieved 2026-12-02 UTC, SHA-256 `cfc7749b…3d30`) is vendored unchanged in `apps/web/public/licenses/LICENSE-2.0.txt` with its provenance in `SOURCES.md`, and `/legal/notices` shows it after the unchanged SONiVOX notice from the pinned package. It is not copied from another npm package and not fetched at build or run time. The alphaTab licence copy (N1) is unchanged. Still open: the dark-theme attribution run, Safari and Firefox, a legal review.

**Update (2026-12-03):** merged as PR #44 (merge commit `97b625e`): the alphaTab licence copy (N1), `/legal/notices` with the vendored Apache License 2.0 text, and the geometric attribution check with its negative controls. Still open: the dark-theme attribution run (with `applyTheme`), Safari and Firefox, a legal review; `/legal/notices` is not linked from `/studio/local`, and no Phase 1 exit criterion is met by this.

**Update (2026-12-17, owner decision, ADR-0002 A58):** the dark-theme attribution check is the app's dark theme with the light notation paper (T4; no runtime `applyTheme`). `apps/web/e2e/attribution.spec.ts` now runs it in Playwright Chromium, Firefox and WebKit: dark theme set before the score opens, the mark drawn, unclipped and uncovered, in the staff-line token at ≥ 3:1 on the paper, screenshot attached. The legal review of `/legal/notices` is still open.
