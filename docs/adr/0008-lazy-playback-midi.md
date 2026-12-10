# ADR-0008: Lazy Playback MIDI generation (S3 O4)

- **Status:** Accepted (2026-12-10). Proposed earlier the same day; the owner decided point 1 (Play
  failures, below) and asked to resolve points 2–7 by preserving the existing behaviour. Implemented
  in the PlaybackController on branch `phase1/lazy-playback-midi`, not merged.
- **Date:** 2026-12-10
- **Deciders:** project owner
- **Spec sections:** MUSIC_ENGINE.md §2.5 (`loadMidiForScore`), §5 (*PlaybackController*, *Lazy
  Playback MIDI*, *Audio start*), §5.1 (clock driver), §6; ADR-0002 A7, A8, A16, A30–A32;
  `docs/audits/2026-12-10-s3-edit-loop-latency.md` §7 (O4), §14, §15

## Context

**What a load did before (traced in the source, alphaTab 1.9.0).** `PlaybackController.load(doc)`
validates once and builds the Render and the Playback Score (S3 audit §13), then calls the renderer,
which calls `api.renderScore(renderScore, [-1])`. For a new Score alphaTab's
`_internalRenderTracks` calls `loadMidiForScore()` **synchronously**: it generates the Render
Score's MIDI with `MidiFileGenerator` (this also builds the tick lookup the cursor and beat events
use), fires `midiLoad` — where the hook (A7, A8) replaced the file's content with the Playback MIDI
and applied the sustain pedal (P5) — then sets `player.midiTickShift`, calls
`player.loadMidiFile(file)` (which stops the player, answers `midiLoaded`, then seeks to 0),
`loadBackingTrack`, `updateSyncPoints` and `applyTranspositionPitches`. alphaTab also calls
`loadMidiForScore()` by itself when its player becomes ready, and documents it as the method to call
after setting changes.

**Who needs the Playback MIDI.** Only the player: Play and the sound. The time line the player needs
for seeking and for the score end (`midiLoaded` `endTime`/`endTick`) comes from the tempo map and
the End of Track, which the Render MIDI has too. Nothing else uses the Playback MIDI: the Render
Score, its layout, the cursor's tick lookup (alphaTab's, from the Render Score), the timeline,
NoteEvents (A42), `exportMidi` (NoteEvents and MusicHub's own SMF writer, A50) and `exportGp7` (the
Render Score, A44).

**What deferral can save.** alphaTab's own Render MIDI cannot be deferred while the controller
renders through `api.renderScore`. Deferral moves the hook's work — the Playback MIDI and its pedal —
and the player's load of it from every load to the first Play.

## Decision

1. **Play failures (owner decision 2026-12-10).** A Playback MIDI generation failure is recoverable
   and isolated from document loading. A document loads successfully without its Playback MIDI.
   When the first Play cannot build it, or the player cannot load it, **that Play fails** with a
   dedicated playback error — `audio` `failed` with the new diagnostic `playback-failed` (feature
   `playback.midi`), or `player-failed` (feature `player.midi`) for the player load — the
   controller stays loaded (`status` `ready`, no load diagnostic), nothing is cached, and the next
   Play tries again. A failure of an obsolete revision changes nothing. The player never starts
   with missing, incomplete or stale Playback MIDI. `load()` no longer reports a Playback MIDI
   failure; its `playback-failed` reason remains only for MIDI of a Score the load did not build.
2. **`ready`** means: the document is rendered, the player has its time line, and a Play request can
   be accepted. It does not mean the Playback MIDI is loaded. `load()` still resolves when the
   load's `midiLoaded` has arrived and the player is ready (SoundFont included), so a player that
   cannot be prepared still fails the load (`player-failed`), as before.
3. **First Play.** `play(): boolean` keeps its signature (all callers inspected: `local-viewer.tsx`
   ignores the result; the tests). The first Play returns `true` at once (accepted), `audio` is
   `starting` (the existing state) while the controller prepares: it yields once (so `starting`
   can be painted), calls alphaTab's `loadMidiForScore()`, in which the hook builds the Playback MIDI
   and pedal, waits for the player's answer, restores the position and starts the player; the
   audio-start deadline (5 s) runs from then. Later Plays reuse the prepared MIDI and behave exactly
   as before (synchronous, `false` when the player refuses). No public API signature changed.
4. **Seek, speed and mix before the first Play** keep their behaviour: they act on the player at
   once, because the player holds the **silenced Render MIDI** (tempo map, time signatures,
   metronome ticks, End of Track; no channel event) — seeking, alphaTab's cursor and the channel
   settings work on it — and the controller re-applies speed and channels after the Playback MIDI
   load, as after every load. A seek while the Playback MIDI loads sets where the player continues;
   Stop sets 0.
5. **Clock score end.** Unchanged source: the clock driver takes the end from every `midiLoaded`.
   The silenced file ends at the same tick as the Playback MIDI and at the same milliseconds up to
   the order of alphaTab's per-event time sums (≤ 10⁻⁹ ms; 42 of 45 S5 scenarios bit-identical,
   every scenario of `score-end.test.ts` — pickups, a final pickup with a tempo change after the
   end, repeats, endings — within that bound). The timeline was considered and **not** used: for a
   D1 document (A10 deferred, A29) alphaTab's player follows its own repeat order and ends 8 s
   after the timeline's end (S5 scenario *a repeat end without its own start*); taking the timeline
   would change the clock's end for such documents.
6. **MIDI loading.** No direct `player.loadMidiFile`: the Playback MIDI is loaded through
   alphaTab's public `loadMidiForScore()` (audited, MUSIC_ENGINE.md §2.5), the same load
   `renderScore` runs, so tick shift, sync points, backing track and transposition pitches stay
   alphaTab's. The hook builds the Playback MIDI only during the controller's own call; every other
   MIDI load is deferred (silenced) — including alphaTab's own reloads (player ready, settings) —
   and invalidates a prepared Playback MIDI, so alphaTab can never replace it with an incompatible
   file unnoticed. Cost: the first Play regenerates alphaTab's Render MIDI as well (§Evidence).
7. **Pause, Stop, resume, repeat, seek, edits** keep their semantics. During the preparation Pause
   and Stop end the attempt (the player is not started; the preparation completes and is reused by
   the next Play), a new document or an edit makes the preparation stale, `dispose` ends it. A new
   Score still stops playback (A8.7); after an edit the first Play prepares again; auto-resume stays
   off.

## Lifecycle

The controller uses `createLazySlot` (`playback/lazy-slot.ts`; internal, generic, no alphaTab
type). Its value is the MIDI load (request number) that carried the Playback MIDI into the player.

| State | Meaning | Transitions |
|---|---|---|
| `empty` | no Playback MIDI for the current revision (after a load: the silenced MIDI) | Play → `generating` |
| `generating` | one preparation: yield → `loadMidiForScore` → player answer → position restored | answered → `ready`; build or player-load failure → `failed`; another MIDI load → `empty` (stale) |
| `ready` | the player holds this revision's Playback MIDI | Play reuses it; another MIDI load → `empty` |
| `failed` | the last preparation of this revision failed | Play retries → `generating` |
| `disposed` | ended | every request resolves `disposed` |

- **Revisions.** Every MIDI load the controller did not request for Play (each `load()`, each edit,
  alphaTab's own reloads) calls `invalidate()`, whatever the object identity. No cache by identity,
  no global cache.
- **Stale protection.** The load accounting (`requested`/`received`) and the slot revision decide:
  a preparation whose revision changed settles `stale` and never starts the player; its answer is
  refused by the clock driver; the attempt was already ended by the newer load.
- **Single flight.** Concurrent Plays share the in-flight preparation (one generation, one player
  load).
- **Clock.** The preparation's load keeps the clock (same document, same time line); events before
  its `midiLoaded` are refused, alphaTab's seek to 0 right after it is skipped, the restore seek is
  taken. The position is restored by time (`timePosition`, the clock's score ms ÷ speed) when the
  player confirmed it, by tick only for a seek it has not confirmed yet: alphaTab reports ticks back
  through milliseconds (its seek to 0 reports tick 1), so restoring a reported tick would move the
  player by a tick or two (found by the Playwright audio spec in all three browsers).
- **Teardown.** `dispose()` cancels a pending yield, settles a running preparation, disposes the
  slot; nothing reaches the player afterwards.
- **Validated document.** Unchanged: one validation per load (S3 audit §13); the preparation reuses
  the Playback Score that load built.

## Evidence

Tests (Node; alphaTab's real generator and offline synthesizer; deterministic, no sleeps):
`controller.test.ts` *lazy Playback MIDI* (18 cases: no generation at load; one generation at the
first Play, equal to the eager Playback MIDI; concurrent Plays; reuse; Pause and dispose before and
during the preparation; Stop; seek before and during; speed and mix before; replacement and edit
while pending; an old answer after a newer load; generation failure then retry; player-load failure
then retry; alphaTab's own reload; the clock's skipped seek; the score end before and after),
`controller-offline.test.ts` (every S5 scenario: end before = end after, Playback MIDI equal to the
eager one; repeat played to the end and replayed without a new preparation; seek before the first
Play), `score-end.test.ts` (silenced vs Playback MIDI end), `hook.test.ts` (silenced failure path),
`lazy-slot.test.ts`. Browser: Playwright Chromium, Firefox and WebKit run the existing Play specs and
the 196 000-event pedal score through Play (`studio-local-large-pedal.spec.ts`).

Measurements: audit §15 (`S3_LAZY_CONTROLLER=1`, the integrated controller over alphaTab's offline
synthesizer, Node; baselines: the O2 controller sessions and the O4 sessions 1–2).

Node, the integrated controller (`S3_LAZY_CONTROLLER=1`, two sessions, `data/s3-edit-loop/lazy-controller-{1,2}.json`; single-note edits, median / p95, session 1 · 2). Eager baseline: the same harness on the merged code (O2 sessions `session-o2-{1,2}`), and the function-level O4 sessions (`lazy-ab-{1,2}`: 527 · 511 ms; same-day rerun `lazy-ab-3`: 514 ms, no drift).

| 300 × 8 | Eager (O2 sessions) | Lazy (integrated) |
|---|---:|---:|
| `load()` (edit → resolved) | 645 / 713 · 633 / 688 | **370 / 409 · 360 / 403** |
| First Play: `play()` returns | — | 0.01 · 0.01 |
| First Play: work (yield done → player Playing) | — | **319 / 361 · 311 / 337** |
| — alphaTab Render MIDI (`loadMidiForScore`) | — | 117 · 113 |
| — Playback MIDI + pedal (hook) | (in the load) | 187 · 182 |
| — player MIDI load (AlphaSynth) | (in the load) | 10.5 · 10.5 |
| — answer → Playing (restore, start) | — | 0.9 · 0.9 |
| Later Play (`play()` → Playing) | synchronous | 0.007 · 0.007 |
| Heap retained by the Playback MIDI before Play | ≈ 10.1 MB (file) | 0 |
| Heap added by the first Play (file + in-process sequencer) | — | 18.3 MB |

| Load / first Play, median (s1 · s2) | Eager load (O2) | Lazy load | First Play work |
|---|---:|---:|---:|
| small 8 × 4 | 2.4 · 2.2 | 1.8 · 2.4 | 1.0 · 1.3 |
| perf-50 | 98.5 · 95.3 | 49.9 · 49.6 | 50.5 · 50.7 |
| rhythm-100 × 4 | — | 74.1 · 73.6 | 49.5 · 49.5 |
| perf-400 | — (function-level eager 725) | 498 · 522 | 419 · 433 |
| perf-600 | 1363 · 1356 | 760 · 741 | 623 · 597 |

A load gets ≈ 43 % faster on 300 × 8 and 600 bars. The first Play after a load pays the deferred work plus alphaTab's own Render MIDI again (≈ 115 ms on 300 × 8), so load + first Play is ≈ 40–50 ms more than an eager load (689 · 671 vs 645 · 633 ms); repeated edits without Play pay only the lazy load. Browser: not measured beyond single Playwright runs (`studio-local-large-pedal.spec.ts` annotations); no first-painted-frame claim.

## Consequences

- `load()` no longer builds the Playback MIDI: faster loads and edits by the hook's share, no
  Playback MIDI retained before the first Play.
- The first Play after each load or edit does the deferred work plus a second Render MIDI
  generation (alphaTab's `loadMidiForScore`); later Plays are unchanged.
- A Playback MIDI failure is a Play failure, recoverable; the load contract keeps every other
  failure.
- New public diagnostic code `playback-failed` (`DIAGNOSTIC_CODES`); `/studio/local` shows its generic
  "Playback could not start … Press Play to try again" Alert for it.
- No change to MIDI export, GP7 export, the Render Score, the timeline or NoteEvents; the pedal,
  channel plan and brush default are applied by the same hook code at the first Play.
- S3/A9 is not met by this decision: the 150 ms first-painted-frame interval needs `editor-core`, the
  RenderScheduler and a browser measurement (A16).

## Alternatives considered

- **Do nothing.** Keeps the contract; the hook stays on every load's main thread.
- **Load the Playback MIDI with `api.player.loadMidiFile`** (saves the second Render MIDI at the first
  Play): not in the capability audit, bypasses alphaTab's tick shift, sync points and transposition
  pitches, and alphaTab's own reloads would overwrite it. Rejected (point 6).
- **Clock end from the timeline:** differs from the player for D1 documents (point 5).
- **`play(): Promise`:** a public API change no caller needs; `audio` already reports the outcome.
- **Seek before Play generates the MIDI, or is refused:** both change existing behaviour; the
  silenced MIDI makes them unnecessary.
- **Render without MIDI (`api.renderer.renderScore`) and generate all MIDI on Play:** also defers
  alphaTab's Render MIDI, but `api.score`, the cursor and beat events then refer to the previous
  Score until Play (S3 report §8); a larger change of A8.
- **Generate in a worker:** needs a serialised Score (≈ 2.6 × a build to clone, audit §13.3).
