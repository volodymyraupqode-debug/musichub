# MusicHub — Music Engine

> Status: Draft v0.2 (audited 2026‑11‑21) — awaiting approval. Pinned dependency: **`@coderline/alphatab` 1.9.0** (MPL‑2.0).
> Packages: `music-model` (document, timeline, shared contracts), `editor-core` (commands), `music-engine` (alphaTab adapter: IO, render, playback, clock), `midi-engine` (MIDI devices), `practice-core` (practice logic). See ARCHITECTURE.md §3.
>
> **Changelog v0.2:**
> - The audit now records: `renderScore` with a new Score reloads MIDI and stops playback; mute/solo/volume work per Track only; sustain pedal markers exist in the model but appear not to be played; the Selection API names; `playNote`/`playBeat` are one-shot previews; there is no exposed AudioContext and no injectable synth output; the attribution rules.
> - Added §2.7 (what we build ourselves, with alternatives).
> - MHD: added hand assignment, sustain pedal, first-bar invariants, templates. Renamed `tieOrigin` → `tiedFromPrevious` for clarity (same meaning).
> - Added §5.2 (playback-score variants) and spike S7.
> - MIDI devices moved to `midi-engine`.
>
> **Changelog v0.2.62:** §2.5, §5, §6: O4 lazy Playback MIDI implemented in the PlaybackController (ADR-0008 **Accepted**; owner decision 2026-12-10 on Play failures; branch `phase1/lazy-playback-midi`, not merged). A load renders and gives the player the silenced Render MIDI (tempo map and end, no channel event); `ready` = rendered and Play can be accepted. The first Play builds the Playback MIDI through alphaTab's public `loadMidiForScore()` (audited in §2.5), restores the position and starts; a Playback MIDI that cannot be built or loaded fails that Play only (`audio` `failed`, new diagnostic `playback-failed` or `player-failed`) and the next Play retries. Seek, speed and mix before the first Play act as before. The clock's score end still comes from the player's loaded MIDI (the silenced file ends at the same tick; ms equal up to sequencer summation order, ≤ 10⁻⁹ ms). MIDI and GP7 export unchanged. S3/A9 not met.
>
> **Changelog v0.2.61:** §6: O4 (lazy Playback MIDI) investigated, not implemented in the controller: it changes approved PlaybackController contract points (failure timing, `ready`, first Play, seek before Play, clock end, MIDI loading outside `loadMidiForScore`), proposed in ADR-0008 for the owner; the contract-neutral lifecycle core (`playback/lazy-slot.ts`) and measurements on `phase1/lazy-playback-midi`, not merged. No contract or behaviour changed.
>
> **Changelog v0.2.60:** §5 and §6: `PlaybackController.load` validates the document once (was three times) and builds both Scores from that validated copy (`render/validated.ts`, a runtime-checked, per-load proof; the subset is still validated when the A5 plan leaves tracks out); the public `toAlphaTab`/`toPlaybackScore` still validate every input. Two Score builds per load remain (sharing or cloning is unsafe or slower). Branch `phase1/load-validation-score`, not merged; S3 audit §13. S3 not met.
>
> **Changelog v0.2.59:** §6 and §5.2: the sustain-pedal note-off placement (`applyPedal`) is linear (one merge pass, same semantics, pinned against the previous code) and no longer spreads event arrays into arguments, so the `midiLoad` hook works on tracks above ≈ 121 k events (branch `phase1/pedal-scalability`, not merged; S3 audit §12). No other S3 candidate implemented; S3 not met.
>
> **Changelog v0.2.58:** §6: pointer to the Phase 1 S3 edit-loop audit (Node stage timings of the load path; `applyPedal` dominant and failing above ≈ 121 k MIDI events; no A9 result, nothing changed).
>
> **Changelog v0.2.57:** §3.5 *S5 timeline parity*: the Phase 1 audit (contract, harness, 46-scenario corpus and 29 inputs, results, intentional differences, what is not established); §10 S5 status updated. No timing code changed: the audit found no new defect.
>
> **Changelog v0.2.56:** §3.5 *End of the score*: one end-of-score rule for the timeline, the player's MIDI and the MIDI export; the open silent-tail discrepancy (a tempo change past the real length of a pickup played last) is fixed: no tempo point or MIDI tempo event at or after the end, pedal markings there ignored. §4.5 and the P5 pedal rule say so.
>
> **Changelog v0.2.55:** §3.5 *Grace notes*: one grace timing contract for the timeline, NoteEvents, playback and the MIDI export; the timeline now takes a grace's playback length from its group size, as alphaTab 1.9.0 does, not from its written value (defect: one leading 16th grace gave a 60-tick lead-in, alphaTab 120). §4.5: the MIDI export's temporary compensation and its `beat.grace` diagnostic removed.
>
> **Changelog v0.2.54:** §4.5 approved by the owner (2026-12-09, ADR-0002 Amendment 21): the playback velocity for every note (`Note.velocity` reported, not written), channel exhaustion fails the export (`limit-exceeded`), the first-bar time signature is a file representation only; the download and pitch bends are follow-ups.
>
> **Changelog v0.2.53:** §4.5 review fixes (same branch): absolute ticks no longer limited (only deltas), the copyright notice first, a pedal on a shared channel and an unseparable one-tick note reported, the tempo rounding bound and the temporary grace compensation documented; End of Track positions in the independent check.
>
> **Changelog v0.2.52:** §4.5 MIDI export (local on `phase1/midi-export`; ADR-0002 Amendment 21, A50–A55, proposed): public `exportMidi`, SMF format 1 at division 960, conductor track, NoteEvents as notes, the A5 channel plan, CC 64 pedal, own SMF writer, fixtures with an independent AudioToolbox and MuseScore check. §4.3 and §9 updated (no longer "via alphaTab `MidiFileGenerator`" for the file). §4.4's MIDI note points to §4.5.
>
> **Changelog v0.2.51:** §4.4 *Gap audit* (local on `phase1/gp7-export-gaps`): every known GP7 export loss classified by owner, with evidence and what would close it (table in `packages/music-engine/COVERAGE.md`); no open MusicHub defect, the exporter is unchanged; guard tests for grace re-finish, fret count and tenuto with an accent. §5 *Audio start* marked merged (PR #58).
>
> **Changelog v0.2.50:** §4.4 (local on `phase1/gp7-compat-hardening`): custom drum-kit pieces get collision-free GP7 input numbers (built-in pieces' numbers reserved; deterministic; the export fails if a track needs more than the 34 free numbers), the importer reads them back by their `GM <key>` element; an ottava on a percussion staff is left out of the GP7 file with a warning. The note-level drum `Midi` value is recorded as an open format question.
>
> **Changelog v0.2.49:** §4.4 GP7 compatibility hardening (local on `phase1/gp7-compat-hardening`, not merged): a GPIF import gives every staff the track's transposition (alphaTab's reader sets the first staff only); a track both muted and soloed is reported on export; a bank automation repeating the track's own bank is no longer reported as an import loss; the GP7 compatibility matrix in COVERAGE.md; the rimshot-on-GM-40 decision brief and the MIDI export scope (Phase 1, no contract yet).
>
> **Changelog v0.2.48:** §5 *Audio start* (local on `phase1/playback-readiness`, not merged): `PlaybackController.audio` and `onAudioChange` (`idle`, `starting`, `running`, `stalled`, `failed`), stable diagnostics `audio-not-started`, `audio-interrupted`, `player-failed`, load failure `player-failed` (SoundFont or MIDI not loaded; before, `load()` could hang), Play no longer starts a second attempt while audio starts or runs. What can and cannot be detected is documented. The clock's semantics are unchanged.
>
> **Changelog v0.2.47:** §5 *Audio output in headless Linux browsers*: the first CI run with Firefox failed because Playwright's Firefox on Linux without a sound server never starts an `AudioContext` (proven on a blank page in the official Playwright 1.65.1 image); the CI e2e job now provides a PulseAudio null sink, and the e2e playback checks require real progress. Local Docker evidence; not CI-verified until the workflow runs.
>
> **Changelog v0.2.46:** §5 *Page scrolling* evidence: Firefox is a permanent Playwright project (`apps/web/playwright.config.ts`) and installed in the CI e2e job; no temporary configuration. Local runs only until the workflow runs on GitHub Actions.
>
> **Changelog v0.2.45:** §5 *Page scrolling* (local on `phase1/compat-hardening`): `forceScrollTo` marks a system in the window as shown instead of resetting the handler, so Play after a load does not move the page whatever the order of alphaTab's post-render update and `scrollToCursor()` (a Firefox e2e failure, reproduced and traced). The first local Firefox runs are recorded in ROADMAP.md §Phase 1 *Exit status*.
>
> **Changelog v0.2.44:** The GP7 export (PR #55) and the left-hand fingering numbering (PR #56) are merged; §4.4 status updated. Phase 1 compatibility hardening (local on `phase1/compat-hardening`, not merged): §4.4 reports a staff whose transposition differs from its track's first staff (a GP7 file stores one transposition per track) and records alphaTab 1.9.0's GP7 reader dropping the transposition of a track's later staves; *Evidence* adds the GP7 export → re-import round trip. §3.5 S5 note: the ported S5 order scenarios with note-on parity. Rimshot on GM 40 unchanged and still open.
>
> **Changelog v0.2.43:** Left-hand fingering numbering (owner decision 2026-12-07, ADR-0002 Amendment 20, A49; local on `phase1/left-hand-fingering`, not merged): §3.2 gives each `fingering.left` value its meaning (0 open string / no left-hand finger, 1 index, 2 middle, 3 ring, 4 little, 5 thumb; no schema change); §4.1a imports and §4.1b converts it (0 ↔ alphaTab `NoOrDead`, 5 ↔ `Thumb`; `Unknown` is no fingering), finger 0 on a keyboard program is `render-limited`; §4.4: fingers 1–5 written to GP7, finger 0 left out with a warning. K13's hold is lifted. Rimshot on GM 40 is unchanged and still open.
>
> **Changelog v0.2.42:** §5 *Browser playback*: page scrolling (local on `phase1/gp7-export`, not merged): `createBrowserPlayback` installs a custom scroll handler (alphaTab's public `customScrollHandler`), so loading a score no longer scrolls the page; cursor-following while playing is unchanged.
>
> **Changelog v0.2.41:** §4.4 *GP7 export* (owner decisions D1–D8, ADR-0002 Amendment 19, A44–A48; local on `phase1/gp7-export`, not merged): public `exportGp7`, the export channel plan, tracks with a staff without strings left out (K11 cause found in `GpifWriter`), slurs left out (the GP7 writer writes no note slurs; the serializer crash isolated), ending 32 fails, the new code `export-failed`, fixtures and the manual Guitar Pro checklist. §2.2: the GP7 claim qualified. §4.1a: `export-failed` in the code list. §4.3: the GP7 row. Independent GP7 verification not done.
>
> **Changelog v0.2.40:** §5 *Browser playback*: the optional `notation` colours of `createBrowserPlayback`, applied once at creation through `display.resources` (owner decisions Q1–Q4, 2026-12-03); local on `phase1/music-engine-apply-theme`, not merged.
>
> **Changelog v0.2.39:** §5 *Browser playback*: the asset copy also copies alphaTab's `LICENSE` and `LICENSE.header` from the pinned package root (owner decision N1, ADR-0004 Addendum 5) for `/legal/notices`; local on `phase1/legal-notices-attribution`, not merged.
>
> **Changelog v0.2.38:** §5 *Browser playback*: the public `createBrowserPlayback({ container, assetBaseUrl })` (owner decisions O1–O4, 2026-12-03; ADR-0004 Addendum 4): alphaTab's browser API with the ADR-0004 settings from a versioned asset directory and the existing PlaybackController; the package-owned asset copy script; implemented locally on `phase1/web-alphatab-integration`, not merged. Evidence: Node tests with a fake API, Playwright Chromium and WebKit on a production build; no Safari, Firefox or listening check.
>
> **Changelog v0.2.37:** §3.5 *Note events*: implemented (local, `phase1/note-events`): `NoteEvent` and `resolveHand` in music-model, `buildNoteEvents` in music-engine from alphaTab 1.9.0's MIDI generator placed on the canonical timeline; evidence and limits recorded; S5 parity not claimed.
>
> **Changelog v0.2.36:** §3.5 *Note events*: the NoteEvent contract (owner decisions 2026-12-02, ADR-0002 A42–A43): alphaTab-compatible note-on events, identity `noteId + playIndex + subIndex` (trill and tremolo picking expand), canonical timeline timing, no pedal extension, alphaTab velocity, hand order, all tracks, percussion MHD key, Playback brush span. Recorded before implementation.
>
> **Changelog v0.2.35:** The timeline PR merged (PR #39, `4f3834f`): §3.5 status updated; its known limitations (the terminal-pickup silent tail, the refused `|2. C |:` structure, Node-only evidence) are unchanged. The NoteEvent contract awaits owner decisions (§3.5 *Note events*).
>
> **Changelog v0.2.34:** §3.5: `durationMs` matches alphaTab's MIDI end time in the tested cases; the silent tail after a terminal pickup with a tempo change past its last note is documented as a known, open discrepancy (pre-PR audit). Documentation only.
>
> **Changelog v0.2.33:** §3.5: the timeline includes alphaTab's MIDI lead-in for a before-beat grace at the very start (owner decision): score ticks unchanged, audio-time origin at score tick `-leadInTicks`, `tickToMs`/`msToTick` and `durationMs` from that origin; PlaybackClock and PlaybackController contracts unchanged. Local, not merged.
>
> **Changelog v0.2.32:** §3.5: A40 revised (owner decision Option A): ticks reproduce alphaTab 1.9.0's calculations (fractional tempo positions, per-beat truncated pickups with grace handling); new open finding: alphaTab's tick shift for a leading before-beat grace is not in the timeline. Local, not merged.
>
> **Changelog v0.2.31:** §3.5 *Timeline implementation*: playback order, written and played ticks, tempo map, tick ↔ ms and `durationMs` (ADR-0002 A33–A41), with the open A40 finding (alphaTab does not truncate tempo ticks and truncates pickup beats one by one) and a refused structure (an ending bar that opens the next repeat). DerivedMeta now includes `durationMs`. Local, not merged.
>
> **Changelog v0.2.30:** Timeline owner decisions 2026-12-02 (ADR-0002 Amendment 17, A36–A41): §3.2 *Repeats and navigation* rules 4–6 (pass rule for ending groups with several repeat ends, repeat end after an ending group, MHD order authoritative with alphaTab differences reported); invariant 14's text points to the pass rule (rule unchanged); §3.5 tick truncation and no fermata hold. DerivedMeta merge (PR #38) recorded. Not implemented in this entry.
>
> **Changelog v0.2.29:** §3.5: DerivedMeta implemented without `durationMs` (`deriveMeta`, owner decisions ADR-0002 A35); the tempo map's pickup-bar and tempo-across-jumps rules recorded (A33, A34), its implementation left to the timeline. §5: the PlaybackController PR merged (PR #37). Local, not merged.
>
> **Changelog v0.2.28:** §5: the PlaybackController (owner decisions 1–3 of 2026-12-02, ADR-0002 A30–A32): final contract, injected renderer boundary, load lifecycle, settings by MHD document id, channel reset and re-application after every MIDI load, last-track-wins on shared channels with conflict diagnostics; the §5 interface sketch replaced by the implemented contract (loops, metronome, count-in, pan and an event API not implemented). §4.1c: the hook's `applyChannelState` and `afterChannelState`. Local, not merged; Node and offline-synth evidence only.
>
> **Changelog v0.2.27:** §3.6 and §5.1: the PlaybackClock PR merged (PR #36). §5.1 *Clock driver*: the internal driver from alphaTab's player events (speed and effective tick rate from each event, score end from the loaded MIDI); local, not merged. §5 *PlaybackController status*: blocked on three owner decisions.
>
> **Changelog v0.2.26:** §5.1 *Implementation*: stale positions are judged by score time only (alphaTab's end-of-score clamp can lower the tick by one at the same time; owner-approved correction); the caller's duty to supply the effective tick rate after a speed or tempo change stated (owner decision 2026-12-02). Local, not merged.
>
> **Changelog v0.2.25:** §3.6 `PlaybackClock` contract implemented in `music-model` (adds `state`, with `waiting`); §5.1 *Implementation*: the internal `AudioAnchoredClock` in `music-engine` (ADR-0004 Addendum 2) with tick interpolation by a caller-supplied effective rate (owner decision Option B, ADR-0004 Addendum 3). Local, not merged; Node evidence only.
>
> **Changelog v0.2.24:** PR 4c merged (PR #35, merge commit `4aa0572`): §4.1c status updated. Evidence and limits unchanged (Node only; the owner's listening check A18 and a browser run are outstanding; A10 deferred, A29).
>
> **Changelog v0.2.23:** §4.1c Playback Score contract implemented locally in Phase 1 PR 4c (internal `toPlaybackScore` and `midiLoad` hook module; ADR-0002 A28): channel plan and exclusion, Playback brush default, sustain pedal per whole keyboard track by note-off extension (owner clarification 2026-12-01), A10 deferred with a repeat-order warning (A29). Evidence: Node tests and alphaTab's offline synthesizer; no browser, no listening check. Not merged.
>
> **Changelog v0.2.22:** PR 4c owner decisions recorded (2026-12-01, ADR-0002 Amendment 14, A28–A29): Playback Score brush default, the spike channel plan, shared percussion and melodic channels, a playback-only sustain pedal for keyboard staves (note-off extension in the Playback MIDI; CC64 rejected because alphaTab 1.9.0's synthesizer ignores it), internal-only scope. A10 (implicit repeat start) is deferred: it conflicts with the Render Score's cursor lookup (A7/A8); affected documents play in alphaTab's repeat order with a playback warning. §4.1, §5.2 updated. Not implemented yet.
>
> **Changelog v0.2.21:** Owner decision D1 (2026-12-01) implemented locally on branch `phase1/d1-natural-harmonic` (after the Strategy B oracle was merged, PR #33), not reviewed or merged: §4.1b *Harmonics*. A natural harmonic without `harmonic.fret` uses the note's fret; an explicit `harmonic.fret` wins; with neither no value is invented (`unsupported`/warning, the harmonic is not in the Render Score). Other harmonic types are unchanged. Strategy A and the Strategy B oracle now agree on all 28 inputs. A1 is not complete.
>
> **Changelog v0.2.20:** PR 4b merged (PR #32): §4.1b status updated. The A1 Strategy B regression oracle is implemented locally as a test-only change (`packages/music-engine` test support; not reviewed or merged): an independent MHD → alphaTex generator, alphaTab's own alphaTex importer and a full serialized-model comparison with the Render Score on all 28 inputs (§4.1b *Evidence*; COVERAGE.md *Strategy B oracle*). It found one open discrepancy (D1: natural harmonic without `harmonic.fret`); no contract or semantic change, and A1 is not complete (Playback Score and export checks remain).
>
> **Changelog v0.2.19:** §4.1b: a document with an alternate ending above 32 now fails closed (no Render Score, `unsupported`/error per bar) instead of converting without the ending; endings 1–32 unchanged. The brush-span adapter rule is described correctly (span 0 has no alphaTab default meaning). PR 4b not merged.
>
> **Changelog v0.2.18:** §4.1b Render Score contract implemented locally in Phase 1 PR 4b (internal `toAlphaTab`, ADR-0002 A27): written keys and spellings (A22), dynamics (A23), ottava and fermatas (A3, A4), endings 9–32 `render-limited` and 33+ `unsupported` (never truncated), tenuto and slurs (A20, A21), percussion articulations (A12), values alphaTab changes in `finish()` reported, placeholder channels 0/0. No Playback Score, channel allocation or Strategy B oracle (PR 4c, separate test-only PR). PR 4b not merged.
>
> **Changelog v0.2.17:** PR 4a merged (PR #31): §4.1a and §10 status updated. §4.1: `toAlphaTab` is internal (K1); PR 4b builds the Render Score only, PR 4c the Playback Score and playback requirements; the Strategy B oracle is a separate test-only PR (owner decisions 2026-12-01, ADR-0002 Amendment 13, A27). No contract or semantic change.
>
> **Changelog v0.2.16:** §4.1a K3: only pitched staves decide the concert key; percussion staves give no conflict diagnostics; a document without pitched staves uses C major with an `info` diagnostic (owner clarification 2026-11-30, ADR-0002 A26). Percussion severity audited against the K7 policy: notes with a valid MIDI key are kept with warnings, only notes without one fail. PR 4a still local, not merged.
>
> **Changelog v0.2.15:** §4.1a implemented locally in Phase 1 PR 4a (`importScore`, internal `fromAlphaTab`, `Diagnostic`, `packages/music-engine/COVERAGE.md`); owner confirmations B1 (no `extensions['alphatab.unmapped']`), B2 (API.md unchanged) and the K3 modulo-12 rule recorded; table rows added for empty beats, dead slaps, a single-play repeat end, beat automations and cross-track slurs. §10 Q0 note: PR 4a local, not merged. MHD v1 not declared stable.
>
> **Changelog v0.2.14:** §4.1a import contract for Phase 1 PR 4a (owner decisions K1–K13, ADR-0002 Amendment 12, A26): public `importScore`, internal `fromAlphaTab`, shared `Diagnostic` type with source `location` and the codes `unsupported-format`, `load-failed`, `limit-exceeded`; mapping and loss policy (concert key from the authoritative staff, explicit spellings only, GM family table, fallbacks, whole import fails on validation errors). `ImportWarning` in §4.1–4.2 replaced by `Diagnostic`. §10 Q0 note: PR 3b merged (PR #30). Not implemented; MHD v1 not declared stable.
>
> **Changelog v0.2.13:** §3.4 migration framework (Phase 1 PR 3b, ADR-0002 Amendment 11): `migrate()` with ordered version checks, step chain, identity for the current version and user-safe errors; `extensions` keep own `"__proto__"` keys verbatim. §10 Q0 note status: PR 3a merged (PR #29). MHD v1 not declared stable.
>
> **Changelog v0.2.12:** MHD v1 notation semantics (owner decisions 2026‑11‑25, ADR-0002 Amendment 10, A20–A24): `Note.effects.tenuto`; `Track.slurs` with invariant 16; master-bar keys are concert keys, `pitch` and `spelling` are sounding, written keys and spellings are derived; default dynamic *f* carried per staff and voice number in score order; §3.4 stability boundary (no production saving before the owner declares MHD v1 stable; structural and semantic breaking changes after it need a version bump and a migration). Phase 1 PR 3a implements them in `music-model`. §10 Q0 note status updated.
>
> **Changelog v0.2.11:** §3.3 invariant 14 stated as the group-level pass-coverage rule (owner decision C2, ADR-0002 A19): an ending group may hold several repeat ends; their playback order is deferred to the Phase 1 timeline work. Invariants 14 and 15 implemented in `validateDocument` (`repeat-pass-without-repeat-end`, `navigation-marker-duplicate`). §10 Q0 note: PR 1 merged, PR 2 in progress. No criterion or spike status changes.
>
> **Changelog v0.2.10:** §10 Q0 note aligned with the owner's incremental Phase 1 approval (2026‑11‑25, ROADMAP.md §Phase 1 status): PR 1 implemented locally, not yet reviewed or merged; no later PR authorised. No criterion, spike status or risk changes.
>
> **Changelog v0.2.9:** Phase 0 declared complete by the owner (2026‑11‑25, ROADMAP.md §Phase 0) under the Q0 Option C rule; §10 Q0 note and results header updated. No pass criterion or spike status changes; Phase 1 is not approved or started.
>
> **Changelog v0.2.8:** S7 owner disposition (2026‑11‑25, ADR-0002 Amendment 8, A18; Option B1): S7 stays not met; Phase 1 owns sustain-pedal playback (audible check, §5.2 pedal variant if needed), Phase 2 owns the hand-split playback score and its audible verification (§5.2, §10). Every unmet §10 spike now has a recorded disposition.
>
> **Changelog v0.2.7:** S4 owner disposition (2026‑11‑25, ADR-0002 Amendment 7, A17; Option 2): the S4 criterion is unchanged and not met; Phase 1 owns the production importer, `COVERAGE.md`, golden round-trip tests on legally usable MusicXML fixtures, the three recorded import deviations, the tenuto/slur/transposing-key MHD questions and the GP7 stringed-staff finding; Phase 7 owns independent GP3–GP8 evidence before v1.0 (§4.2, §10).
>
> **Changelog v0.2.6:** S3 owner disposition (2026‑11‑25, ADR-0002 Amendment 6, A16; Option B + D): the S3 gap is placed in Phase 3 (Editor) with the real `editor-core` and RenderScheduler measured under the unchanged A9; Phase 1's `toAlphaTab`, render-controller and Playback Score design must keep a partial Render Score, off-main-thread conversion and MIDI regeneration on play feasible (§6). §10 S3 row and Q0 note updated. S3 remains not met.
>
> **Changelog v0.2.5:** S5 owner decisions (2026‑11‑25, ADR-0002 Amendment 5, A10–A15): §3.2 gets *Repeats and navigation* ([CONV] rules 1–3 adopted; D1 kept with an implicit Playback Score `repeatStart`, not yet verified), the half-open hi-hat key rule (timeline reports the MHD GM key) and the open default dynamic; §3.3 gets invariants 14 (skipped closing bar rejected, D2) and 15 (at most one segno and one coda); §10 S5 row updated. No `schemaVersion` change (§3.4). The S5 pass criterion is not met by these decisions.
>
> **Changelog v0.2.4:** Decisions Q-D and Q-E after the S2-05 review. `Bar.ottava` is a display-only octave line over the current bar (not carried forward, not a clef ottava; pitch stays sounding). `MasterBar.fermata: true` is replaced by positioned `fermatas: { position; type?: 'short'|'long' }[]`; fermata positions join invariant 11; new warnings `fermata-not-on-beat` and `ottava-not-displayed`. Fermata playback length belongs to the timeline. No `schemaVersion` bump (pre-release rule, §3.4).
>
> **Changelog v0.2.3:** D1: the percussion articulation vocabulary (`drumArticulation`, 9 ids) is replaced by the orthogonal `drumTechnique` (`halfOpen`, `rimshot`, `edge`, `choke`) next to the GM `pitch`. MHD v1 is unreleased, so `schemaVersion` stays 1 (§3.4).
>
> **Changelog v0.2.2:** MHD v1 decisions after the S2-02 review: UUIDv7 document id, `true`-only optional flags, brush duration as `Duration`, `drumArticulation` vocabulary, `synth` as a keyboard family, repeat/ending limit 99, `rest ⇔ no notes`, every schema change bumps `schemaVersion`, invariants 3/7/8 defined precisely (§3.2–3.4, §4.2).
>
> **Changelog v0.2.1:** Q21. Microphone pitch/performance analysis is post‑v1 (Audio/AI phase, §11a). The MIDI guitar is researched in spike S8, not committed for v1. Guitar notation, tab and playback are unchanged.

## 1. Role of alphaTab

alphaTab is used for: **parsing** foreign formats, **engraving** (standard notation, tab, slash, numbered), **synthesis/playback**, **exporting** GP7/alphaTex/MIDI/audio, and **hit-testing** (mouse events + bounds lookup).

alphaTab is **not** used as: the storage format, the editing model, the source of IDs, or a UI. Its docs state it is an SDK, not a ready-made component, and warn that direct modification of the data model "is usually not easily possible" and may break rendering. Hence ADR‑0002: own canonical model (MHD) + adapter.

## 2. Capability audit (alphaTab 1.9.0)

Legend: ✅ verified in docs/source · ⚠️ partially verified / behaviour to confirm in spike · ❌ not supported / not found.

Sources: alphatab.net docs (v1.9.0), GitHub `CoderLine/alphaTab` `develop` branch (`packages/alphatab/src/{importer,exporter,model,midi,synth}`), release notes 1.4–1.9. Research date 2026‑11‑21.

### 2.1 Import

| Capability | Status | Evidence |
|---|---|---|
| Guitar Pro 3–5 | ✅ | `Gp3To5Importer.ts`; 1.9 default encoding windows‑1252 (`importer.gp3To5encoding`) |
| Guitar Pro 6 `.gpx` | ✅ | `GpxImporter.ts`, `GpxFileSystem.ts` |
| Guitar Pro 7/8 `.gp` | ✅ | `Gp7To8Importer.ts`, `GpifParser.ts`; GP8 backing tracks since 1.6 |
| MusicXML `.xml/.musicxml/.mxl` | ✅ | `MusicXmlImporter.ts`; parser reimplemented in 1.5 (partwise + timewise) |
| Capella | ✅ | `CapellaImporter.ts` (docs disagree `.cap` vs `.capx` → test both) |
| alphaTex | ✅ | `AlphaTexImporter.ts`, `api.tex(...)` |
| MIDI file import | ❌ | No MIDI importer in `importer/` |
| Entry point | ✅ | `ScoreLoader` (importer/ScoreLoader.ts) |

### 2.2 Export

| Capability | Status | Evidence |
|---|---|---|
| Guitar Pro 7+ `.gp` | ✅ | `exporter/Gp7Exporter.ts`; 1.9: output opens in GP7 and GP8 (alphaTab's claim, not verified by MusicHub; for the limits found in MusicHub's export see §4.4) |
| alphaTex | ✅ | `exporter/AlphaTexExporter.ts` (since 1.7) |
| MIDI (SMF type 0/1) | ✅ | `midi/MidiFileGenerator.ts`, `MidiFile.toBinary(): Uint8Array`, `MidiFileFormat`; `api.downloadMidi()` |
| Audio | ✅ | `api.exportAudio(options): Promise<IAudioExporter>` (since 1.6); `render(ms)` chunks with `samples: Float32Array`, stereo, 32‑bit float; options incl. `sampleRate`, `masterVolume`, `metronomeVolume`, `playbackRange`, `trackVolume`, `trackTranspositionPitches`, `soundFonts`, `useSyncPoints`. WAV encoding is ours. |
| MusicXML export | ❌ | No exporter in `exporter/` |
| GP3–5 / GPX export | ❌ | — |
| JSON (`JsonConverter.scoreToJson / jsonToScore / scoreToJsObject / jsObjectToScore`) | ⚠️ | Exists, generated serializer, **no stability/versioning guarantee** → never persisted |

### 2.3 Rendering

| Capability | Status | Notes |
|---|---|---|
| Staves: standard, tab (guitar/bass), drum tab (1.9), slash, numbered/jianpu | ✅ | `display.staveProfile`; per-staff `Staff.showStandardNotation`, `showTablature`, `showSlash`, `showNumbered` |
| Multiple staves per track (piano grand staff) | ✅ | `Track.staves: Staff[]` |
| `renderScore(score, trackIndexes?, renderHints?)` | ✅ | Renders an in-memory `Score` for selected tracks. With a **new** Score object and the player enabled it calls `loadMidiForScore()`, which **stops playback** (AlphaTabApiBase.ts). With the same Score it only re-renders. Position preservation is not documented. |
| `render()`, `renderTracks(...)` | ✅ (signatures ⚠️) | |
| Layout modes `Page`, `Horizontal`, `Parchment` | ✅ | `display.layoutMode` |
| `display.scale`, `barsPerRow`, `startBar`, `barCount`, `barCountPerPartial`, `core.enableLazyLoading` | ✅ | Partial rendering = chunked output, **not** incremental re-layout of edited bars |
| Incremental re-render of one edited bar | ❌ | Not documented → assume full re-layout per `renderScore` (risk R2) |
| Rendering in Web Worker | ✅ (`core.useWorkers`), ✅ under Turbopack | Confirmed by spike S1: Turbopack starts the alphaTab workers (ADR‑0004, docs/spikes/s1-turbopack.md) |
| Colors/fonts (`display.resources`, per-element styling since 1.5) | ✅ | Used for theming (DESIGN_SYSTEM.md §5) |
| Attribution mark "♪ alphaTab.net" | ✅ | Drawn above the first system when the song has > 10 bars or > 2 rendered tracks; no setting to hide it. **Kept unchanged (Q9).** Layout and containers must never clip it (PROJECT_SPEC §7). |

### 2.4 Interaction / lookup

| Capability | Status | Notes |
|---|---|---|
| `beatMouseDown/Move/Up`, `noteMouseDown/Move/Up` | ✅ | Primary hit-testing for editor |
| `boundsLookup`: staffSystems → bars → beats → notes with `visualBounds`/`realBounds`, notes `noteHeadBounds` (needs `core.includeNoteBounds`) | ✅ | Caret/selection overlay |
| `getBeatAtPos`-style API | ⚠️ | Not found in 1.9 docs → use events or our own search over `boundsLookup` |
| Selection API (1.8): `highlightPlaybackRange(startBeat, endBeat)`, `applyPlaybackRangeFromHighlight()`, `clearPlaybackRangeHighlight()`, event `playbackRangeHighlightChanged` (beats, bounds, highlight blocks) | ✅ | Range highlight for **loop selection**. It is not an editor selection/caret; editor selection is our overlay. |
| `tickCache: MidiTickLookup` (`findBeat`, `getBeatStart`, `getMasterBarStart`) | ✅ | Tick ↔ beat mapping |
| Cursor (`player.enableCursor`, `enableAnimatedBeatCursor`, `customCursorHandler`, scroll settings) | ✅ | |

### 2.5 Playback

| Capability | Status | Notes |
|---|---|---|
| Synth with SoundFont2 | ✅ | `player.soundFont` URL; bundled SONiVOX sf2 (Apache‑2.0) |
| SoundFont3 | ⚠️ | Marked experimental in 1.4; Vorbis decoder present |
| `player.playerMode`: `Disabled`, `EnabledAutomatic`, `EnabledSynthesizer`, `EnabledBackingTrack`, `EnabledExternalMedia` | ✅ | We use `EnabledSynthesizer` |
| `player.outputMode`: `WebAudioAudioWorklets` (default, falls back), `WebAudioScriptProcessor` | ✅ | |
| `play/pause/stop/playPause` | ✅ | |
| `loadMidiForScore()` | ✅ | Public since 1.6.0 ("re-creates the midi for the current score and loads it"). Verified in the 1.9.0 source: the same MIDI load `renderScore` runs for a new Score — `MidiFileGenerator` on the rendered Score (also rebuilds `tickCache`), `midiLoad` (synchronous), `player.midiTickShift`, `player.loadMidiFile` (stops the player; after `midiLoaded` it seeks to 0), `loadBackingTrack`, `updateSyncPoints`, Render transposition pitches. alphaTab also calls it itself when its player becomes ready. Used by the PlaybackController for the first Play's Playback MIDI (ADR-0008); browser runs: Playwright Chromium, Firefox, WebKit (`studio-local*.spec.ts`). |
| `playNote(note)`, `playBeat(beat)` | ✅ | One-shot preview through a one-off MIDI file; does not change the main playback position. Audible once `isReadyForPlayback`. Used for note audition while editing. |
| `tickPosition`, `timePosition`, `endTick`, `endTime` | ✅ | |
| `playerPositionChanged → { currentTick, currentTime, endTick, endTime, isSeek, modifiedTempo, originalTempo }` | ✅ | Event frequency not documented → clock interpolation (PIANO_VISUALIZER §5) |
| `activeBeatsChanged → { activeBeats: Beat[] }` (all tracks/voices) | ✅ | |
| `playedBeatChanged`, `playerStateChanged`, `playerFinished`, `playerReady`, `soundFontLoaded`, `midiLoaded` | ✅ | |
| `midiEventsPlayedFilter` + `midiEventsPlayed` | ✅ | e.g. metronome events |
| `playbackRange`, `isLooping`, range highlight APIs | ✅ | A‑B loop |
| `playbackSpeed`, `masterVolume`, `metronomeVolume`, `countInVolume` | ✅ | |
| `changeTrackMute(tracks: Track[], mute)`, `changeTrackSolo(tracks, solo)`, `changeTrackVolume(tracks, volume)`, `changeTrackTranspositionPitch(tracks, semitones)` | ✅ | **Per Track (MIDI channel) only.** There is no per-Staff mute, so one hand of a grand staff cannot be muted directly (§5.2). |
| Sustain pedal | ⚠️ | Model has `Bar.sustainPedals: SustainPedalMarker[]` (`Down`, `Hold`, `Up`). No CC64 generation was found in `MidiFileGenerator.ts`, so it is probably **not played back**. Spike S7. |
| Access to AudioContext / audio output timestamp | ❌ | Not exposed. Timing comes only from `playerPositionChanged`, `timePosition`, `tickPosition`. |
| Inject a custom `ISynthOutput` | ❌ | The interface is public, but no web API/setting to supply one was found (only `EnabledExternalMedia` uses an internal output). |
| `enumerateOutputDevices/setOutputDevice` | ✅ | **Audio** output devices (experimental sink API), **not MIDI** |
| Send playback to external MIDI device | ❌ | Not provided → own scheduler (§9) |
| MIDI input from devices | ❌ | Not provided → Web MIDI API (§9) |

### 2.6 Platforms

| Platform | Status |
|---|---|
| Browser (ES2020) / Node headless: `ScoreLoader.loadScoreFromBytes` + `ScoreRenderer` (SVG; PNG via alphaSkia) | ✅ (exporters in Node ⚠️, verify in Phase 8) |
| .NET (NuGet `AlphaTab`, `AlphaTab.Windows`) | ✅ (not used) |
| Android Kotlin (`net.alphatab:alphaTab`, API 26+, `AlphaTabView`) | ✅ (possible future native path) |
| iOS native | ❌ |
| React Native / Expo | ❌ → `ScoreView` WebView component for notation only; audio per the mobile prototype (MOBILE.md §3–4) |

### 2.7 What alphaTab does not provide — we build it (or use an alternative)

| Need | alphaTab | Our solution / alternative |
|---|---|---|
| Editing model, commands, undo/redo, caret, input | ❌ | `music-model` + `editor-core` (§3, §7) |
| Persistent, versioned document format | ❌ (`JsonConverter` unversioned) | MHD (§3) |
| Autosave, sync | ❌ | ARCHITECTURE.md §6 |
| Piano Visualizer, Piano Roll | ❌ | `piano-visualizer`, studio piano roll (§8) |
| Practice mode, correctness check | ❌ | `practice-core` (PIANO_VISUALIZER §6) |
| MIDI device input/output | ❌ | `midi-engine` on Web MIDI; native modules on mobile |
| MIDI file import | ❌ | Post‑v1 (Q4 resolved). Later: own converter; a parser such as `@tonejs/midi` (MIT) needs approval then |
| MusicXML export | ❌ | Post‑v1 (Q3 resolved). Later: own exporter from MHD |
| WAV encoding | ❌ (raw float PCM only) | Small encoder in `music-engine` |
| Per-hand mute in a grand staff | ❌ | Playback-score split (§5.2) |
| Sustain pedal playback | ⚠️ | Spike S7; fallback: playback-only lengthening (§5.2) |
| Low-latency monitoring sound for MIDI input | ⚠️ (`playNote` is a one-shot MIDI file, latency unknown) | Spike in Phase 2; fallback: own small sampler on the **Web Audio API** (approved, PROJECT_SPEC §5.1); no extra audio library |
| iOS / React Native rendering | ❌ | `ScoreView` WebView component (MOBILE.md §4.4) |

alphaTab remains the right choice for engraving, synthesis and GP/MusicXML import. No alternative (e.g. VexFlow, OpenSheetMusicDisplay) offers tablature + Guitar Pro import + playback in one library, so no replacement is proposed.

## 3. Canonical document model — MusicHub Document (MHD)

Defined in `packages/music-model` as TypeScript types + Zod schemas. JSON file extension `.mhd.json`. Design goals: lossless for everything the editor supports, close to the GP/alphaTab hierarchy (minimal impedance), stable string IDs, explicit schema version, no derived data stored.

### 3.1 Time base

- `PPQ = 960` ticks per quarter note (equal to alphaTab's `MidiUtils.QuarterTime`).
- Notation durations are **rhythmic values**, not ticks: `{ value: 1|2|4|8|16|32|64|128, dots: 0|1|2, tuplet?: { actual: n, normal: m } }`. Ticks are derived.
- Milliseconds are always derived from the tempo map; never stored.

### 3.2 Structure

```ts
type MhdDocument = {
  format: 'musichub';
  schemaVersion: 1;
  id: DocumentId;                     // lowercase UUIDv7: composition id when synced, client-generated before
  meta: { title: string; subtitle?: string; artist?: string; album?: string;
          composer?: string; lyricist?: string; transcriber?: string; copyright?: string;
          notes?: string };
  masterBars: MasterBar[];            // shared bar-level data, index = bar number (1..5000)
  tracks: Track[];                    // 1..64
  extensions?: Record<string, JsonValue>; // keys `vendor.name`; preserved verbatim on save
};

type MasterBar = {
  id: MhdId;
  timeSignature?: { numerator: number /* 1..32 */; denominator: 1|2|4|8|16|32 }; // only when it changes
  keySignature?: { fifths: number /* -7..7 */; mode: 'major' | 'minor' }; // concert key (A22)
  tempoChanges?: { position: Position; bpm: number /* quarter notes, 20..400 */; label?: string }[];
  tripletFeel?: 'none' | '8th' | '16th' | 'dotted8th' | 'dotted16th' | 'scottish8th' | 'scottish16th';
  repeatStart?: true;
  repeatEnd?: { count: number };      // total plays, 2..99
  alternateEndings?: number[];        // passes 1..99, e.g. [1], [2,3]
  section?: { letter?: string; text: string };
  direction?: 'segno' | 'segnoSegno' | 'coda' | 'doubleCoda' | 'fine' | 'daCapo' | 'daCapoAlFine'
            | 'daCapoAlCoda' | 'dalSegno' | 'dalSegnoAlFine' | 'dalSegnoAlCoda' | 'toCoda';
  fermatas?: { position: Position; type?: 'short' | 'long' }[]; // ≥ 1 entry; absent type = standard fermata
  isAnacrusis?: true;                 // pickup bar (only bar 0)
};

type Track = {
  id: MhdId; name: string; shortName?: string;
  color: `track.${1|2|3|4|5|6|7|8|9|10|11|12}`; // design-token palette id, never hex
  instrument: { family: InstrumentFamily; midiProgram: number /*0-127*/; bank?: number /*0-16383*/; percussion: boolean };
  mixer: { volume: number /*0..1*/; pan: number /*-1..1*/; mute: boolean; solo: boolean };
  staves: Staff[];                    // 1 for guitar, 2 for piano grand staff, …
  slurs?: Slur[];                     // ≥ 1 entry; invariant 16
};

type Staff = {
  id: MhdId;
  display: { standard: boolean; tab: boolean; slash: boolean; numbered: boolean };
  stringed?: { tuning: number[] /* 4..10 MIDI pitches, highest string first */; capo: number; fretCount: number };
  transpositionPitch?: number;        // sounding = written + transpositionPitch, e.g. -12 guitar, -2 B♭ clarinet
  hand?: 'left' | 'right';            // keyboard staves; default for a 2-staff keyboard track: upper = right, lower = left
  bars: Bar[];                        // length === masterBars.length (invariant)
};

type Bar = { id: MhdId; clef?: 'G2' | 'F4' | 'C3' | 'C4' | 'neutral';
             ottava?: '15ma'|'8va'|'8vb'|'15mb'; // display-only octave line over this bar (see below)
             sustainPedal?: { position: Position; type: 'down' | 'up' }[]; // keyboard staves
             voices: Voice[] /* 1..4, voice 0 primary */ };

type Voice = { id: MhdId; beats: Beat[] };

type Duration = { value: 1|2|4|8|16|32|64|128; dots: 0|1|2; tuplet?: { actual: number /*2..15*/; normal: number /*1..15*/ } };

type Beat = {
  id: MhdId;
  duration: Duration;
  rest: boolean;                      // true ⇔ notes = []
  notes: Note[];                      // a chord is several notes in one beat
  grace?: 'beforeBeat' | 'onBeat';
  dynamic?: 'ppp'|'pp'|'p'|'mp'|'mf'|'f'|'ff'|'fff';
  text?: string; lyrics?: string[];
  effects?: { vibrato?: 'slight'|'wide'; tremoloPicking?: 8|16|32; pickStroke?: 'up'|'down';
              brush?: { direction: 'up'|'down'; duration?: Duration /* rhythmic span; absent = engine default */ };
              tap?: true; slap?: true; pop?: true; fadeIn?: true; whammy?: BendPoint[]; crescendo?: 'crescendo'|'decrescendo' };
};

type Note = {
  id: MhdId;
  // Pitch: exactly one authority. Stringed staves: string+fret is authoritative, pitch derived from tuning+capo.
  string?: number;                    // 1 = highest string
  fret?: number;                      // 0..36
  pitch?: number;                     // MIDI 0-127, sounding; authoritative on non-stringed staves; GM percussion key on percussion tracks
  spelling?: { step: 'C'|'D'|'E'|'F'|'G'|'A'|'B'; alter: -2|-1|0|1|2 }; // optional, sounding spelling for notation accidentals
  drumTechnique?: DrumTechnique;     // percussion only; must be allowed for pitch (see below)
  velocity?: number;                  // 1..127, default from dynamic
  hand?: 'left' | 'right';            // overrides Staff.hand (cross-staff passages)
  tiedFromPrevious?: true;            // continues the previous note of the same pitch (tie destination)
  effects?: { bend?: BendPoint[]; slideOut?: 'shift'|'legato'|'outUp'|'outDown'; slideIn?: 'intoFromBelow'|'intoFromAbove';
              hammerPullOrigin?: true; palmMute?: true; letRing?: true; deadNote?: true; ghost?: true;
              staccato?: true; accent?: 'normal'|'heavy'; tenuto?: true; harmonic?: { type: 'natural'|'artificial'|'pinch'|'tap'|'semi'|'feedback'; fret?: number };
              vibrato?: 'slight'|'wide'; trill?: { fret: number; speed: 16|32|64 }; fingering?: { left?: 0|1|2|3|4|5 /* A49: 0 open string, 1 index … 4 little, 5 thumb */; right?: 'p'|'i'|'m'|'a'|'c' } };
};

type Slur = { id: MhdId; from: MhdId /* first note */; to: MhdId /* last note */ }; // no playback meaning

type MhdId = string;                  // 12 characters base62, unique in the document
type DocumentId = string;             // lowercase UUIDv7
type Position = [number, number];     // reduced fraction of the bar length in [0, 1); zero is [0, 1]
type BendPoint = { offset: number /*0..60, 60ths of the note duration*/; value: number /* quarter tones */ };
type InstrumentFamily = 'guitar'|'bass'|'piano'|'drums'|'vocals'|'strings'|'brass'|'woodwinds'|'synth'|'other';
type DrumTechnique = 'halfOpen' | 'rimshot' | 'edge' | 'choke';
```

- **Optional flags** are `true` or absent; `false` is rejected so a state has one spelling. Required booleans (`rest`, `percussion`, `mute`, `solo`, `display.*`) keep `true`/`false`.
- **Keyboard tracks** are the families `piano` and `synth`: only they may use `hand` and `sustainPedal`, with one or two staves.
- **Percussion:** `pitch` is always the General MIDI percussion key; it selects the instrument and sound. `drumTechnique` is optional and adds only what GM has no key for. Each technique is allowed for these GM keys: `halfOpen` 42/46, `rimshot` 38/40, `edge` 51/59, `choke` 49/52/55/57 (crash 1, china, splash, crash 2). Absent means the plain GM sound (e.g. 42 closed hi-hat, 46 open hi-hat, 37 side stick, 53 ride bell need no technique). A `drums` track has `percussion: true`; other families may also be percussion tracks.
- **Left-hand fingering** (owner decision 2026-12-07, ADR-0002 A49): `fingering.left` is the finger of the fretting hand: 0 open string / no left-hand finger, 1 index, 2 middle, 3 ring, 4 little, 5 thumb. Absent means no left-hand fingering, never 0. These are MusicHub's values: alphaTab counts from the thumb (`Thumb` 0 … `LittleFinger` 4) and marks no finger as `NoOrDead` (−1); the adapter maps between them (§4.1a, §4.1b). Notation only; no playback meaning.
- **Half-open hi-hat key** (owner decision 2026‑11‑25, ADR-0002 A12): the timeline reports the GM key stored in `pitch`; a note with `pitch: 42` and `drumTechnique: 'halfOpen'` is reported as 42 and never rewritten to 46. Known alphaTab 1.9.0 limitation: its single half-open articulation sounds as GM 46 and cannot tell 42 + `halfOpen` from 46 + `halfOpen`, so audio plays 46 and a GP7 export cannot keep the distinction (S2 report §5.3, §9). Timeline parity tests keep this as a documented exception.
- **Repeats and navigation** (playback order; owner decisions 2026‑11‑25, ADR-0002 A10, A13). `repeatEnd.count` is the total number of plays; an ending bar is played only in the passes it lists; D.C. jumps to the start, D.S. to the segno, "al Fine" stops at Fine, "al Coda" goes to the coda at To Coda; a `repeatEnd` without `repeatStart` follows §3.3 invariant 7. In addition:
  1. After a D.C. or D.S. jump, repeats play only their final pass.
  2. A jump inside a repeated section is taken on its last pass only.
  3. To Coda and Fine are ignored before the jump.
  4. *Passes of a repeat with an ending group* (owner decision 2026-12-02, ADR-0002 A36): passes run from 1 to `count` from the repeat start in written order; a bar of the ending group is played only in the passes its `alternateEndings` list (unchanged rule, A38); the first played repeat end of pass p closes it: with p < `count` playback returns to the repeat start for pass p + 1, on the final pass it continues with the next bar, and after the ending group with the bar after it.
  5. *A repeat end without its own repeat start after an ending group* (A39) repeats from the bar immediately after that ending group: the ending group belongs to the previous repeat (invariant 9), so it is that repeat's end for invariant 7. No repeat start is inserted anywhere.
  6. *Playback-order authority* (A37): these MHD rules define the timeline. Where alphaTab 1.9.0 plays a different order (A29: a repeat end without its own start after an earlier repeat; A38: ending bars after a group's last repeat end), the timeline keeps the MHD order and the Playback Score diagnostics report the difference; no parity is claimed for those documents.

  Invariants 14 and 15 (§3.3) reject the cases these rules do not cover. For a `repeatEnd` without its own start after an earlier repeat, alphaTab 1.9.0 plays a different order (S5 finding D1); the adapter may set an implicit `repeatStart` in the **Playback Score only** to reproduce the MHD order, leaving the Render Score unchanged (§5.2). This approach is **not yet verified** against alphaTab; Phase 1 must verify it with a parity test and report a failure to the owner instead of changing these semantics.
- **Default dynamic** (owner decision B1 2026‑11‑25, ADR-0002 A23; replaces the open question of A15): before the first `Beat.dynamic` of a voice the dynamic is *f*. A mark applies from its beat onwards in **score order** (repeats and jumps do not rewind it) for the same voice number on the same staff, across bars; a voice absent from some bars keeps its state, and staves are independent. Rests and grace beats carry it; a mark on a rest applies onwards. `music-model` derives it (`effectiveDynamics`); `Note.velocity` defaults from it.
- **Tenuto** (A20): `Note.effects.tenuto` is independent of `accent` and `staccato`. alphaTab 1.9.0 has one accentuation per note: the adapter keeps the accent and reports the tenuto as a conversion loss (A2 diagnostics).
- **Slurs** (A21, invariant 16): `Track.slurs` holds slurs as objects from one note to a later note of the same track. Overlapping, nested, chained, cross-voice, cross-staff and cross-bar slurs and several slurs per note are valid, also on percussion tracks. Ties (`tiedFromPrevious`) and hammer-ons stay separate concepts. Slurs have no playback meaning. alphaTab 1.9.0 has one slur origin and one destination per note: slurs that share an endpoint cannot all be represented, and the adapter reports each one it drops as a conversion loss.
- **Transposing instruments** (A22): `MasterBar.keySignature` is the concert key; `Note.pitch` and `Note.spelling` are sounding. The written key of a staff is derived (`writtenKeySignature`): shift by −`transpositionPitch` semitones, take the enharmonic key with the fewest accidentals, at a ±6 tie follow the concert key's sign (sharps for C). The written spelling is shifted by the same fifths step as the written key, so key and notes agree; beyond a double accidental the same pitch class closest to the written key is used. Derivation never changes `pitch` or `spelling`. alphaTab's internal key-transposition table is not MHD semantics.
- **Brush** duration is an MHD `Duration`, so it does not depend on PPQ or an engine.
- **Ottava** (`Bar.ottava`, decision Q-D): an octave line over every beat of every voice of the current bar on that staff. It applies to this bar only and never carries into the next bar; drawing consecutive bars as one continuous line is a rendering choice, not MHD semantics. Display only: `Note.pitch`, and the pitch derived from string and fret, is always the sounding pitch and is never rewritten by `ottava`; only the written position moves. It is distinct from a clef ottava (MHD has none; a written-octave instrument uses `Staff.transpositionPitch`). The adapter maps it to alphaTab `Beat.ottava` on every beat, including grace beats, never to `Bar.clefOttava`; alphaTab plays the stored pitch unchanged.
- **Fermatas** (`MasterBar.fermatas`, decision Q-E): a fermata belongs to the master bar and applies to every track and staff at its `position`. Positions use the same coordinate system as tempo changes and pedal positions: a reduced fraction of the nominal bar length of the time signature in `[0, 1)`, also in a pickup bar. Several fermatas per bar are allowed. A missing `type` is a standard (medium) fermata. MHD stores no playback duration or multiplier; the adapter never rounds or moves a fermata whose position is not an integer alphaTab tick or not a beat start, it reports a diagnostic instead.
- Numeric limits not listed here are documented in `packages/music-model/README.md`. They are MHD sanity limits, never engine limits.
- Chord diagrams (`Beat.chordId`, `Track.chords`) and score-wide styling are not part of v1. They are decided with the Phase 3 editor; until then they live in `extensions['alphatab.unmapped']` (see §4.2).

### 3.3 Invariants (checked by `validateDocument(doc)` in music-model)

Each invariant has stable issue codes (`ISSUE_CODES`); see `packages/music-model/README.md`.

1. All element `id`s (12 characters base62, generated with `crypto.getRandomValues`), slur ids included, are unique within the document. The document `id` is a UUIDv7 (§3.2).
2. Every staff has `bars.length === masterBars.length`.
3. A bar's voices may be *incomplete* (sum < time signature) while editing; overfull voices are invalid. Incompleteness is reported as a warning, playback fills with rests. Grace beats take no time of their own; empty secondary voices (index ≥ 1) produce no warning; a pickup bar 0 (`isAnacrusis`) is not incomplete.
4. Stringed staff notes have `string` ∈ [1, tuning.length] and `fret` ∈ [0, fretCount]; no two notes on the same string in one beat; `capo` ≤ `fretCount`; every note has exactly one pitch authority.
5. `rest === true ⇔ notes.length === 0`.
6. `tiedFromPrevious` only if the previous beat in the same voice contains the same pitch. The previous beat may be in the previous bar.
7. Repeat and direction structure is well-formed: repeats are not nested (a repeat start must be closed before the next one); a `repeatEnd` without `repeatStart` is allowed and repeats from the start of the piece or the previous repeat end; jump targets exist: `dalSegno*` needs `segno`, `*AlCoda` needs `toCoda` and `coda`, `toCoda` needs `coda`, `*AlFine` needs `fine`.
8. `masterBars[0]` defines `timeSignature`, `keySignature` and a tempo change at position `[0,1]`; a staff's bar 0 may omit `clef` (it is derived from the instrument). Later bars only carry changes: repeating the current time signature or key signature is an error. Tempo is not checked by this rule (the same bpm may come with a new label). Only bar 0 may be a pickup.
9. Alternate endings belong to the repeat closed in their group (consecutive bars with endings; a bar that opens the next repeat ends the group). Numbers are unique within the group (a multi-bar ending repeats its numbers on consecutive bars) and do not exceed the repeat count.
10. `hand` and `sustainPedal` only on keyboard tracks (`piano`, `synth`); a keyboard track has one or two staves.
11. Tempo change, pedal and fermata positions strictly increase within a bar; the pedal alternates down/up across the staff (it may stay down to the end).
12. A tie on a stringed staff keeps the same `string` and `fret`.
13. Percussion notes have no `string` or `fret`; `drumTechnique` only on percussion tracks and only with a GM key allowed for it.
14. Every pass before the final pass of a repeat reaches a played repeat end of its ending group: for each pass p from 1 to count − 1, at least one repeat-end bar of the group is played on pass p (it has no `alternateEndings`, or they list p). A group may hold several repeat ends that cover different passes (invariant 9 allows them; owner decision C2, ADR-0002 A19). This rule checks pass coverage only; the playback order of a group with several repeat ends is defined by the pass rule of ADR-0002 A36 (§3.2 *Repeats and navigation*, rule 4), which adds no validation. Rejected example: `|: 1 |1. 2 :|(3×) |2.3. 3 | 4` (owner decision D2-a 2026‑11‑25, ADR-0002 A11; the pattern is invalid, alphaTab's playback of it is not MHD semantics).
15. A document has at most one `segno` and at most one `coda` direction (ADR-0002 A14). Documents with several are not supported; their navigation is untested.

16. Slurs (A21): `from` and `to` are ids of notes (not beats, bars or other elements) of the slur's own track; `to` comes strictly after `from` in score order, ordered by master bar, onset in the bar, then a grace beat before the non-grace beat at its onset, and grace beats of one run in one voice by their position. A trailing grace beat with no following non-grace beat has the voice's end onset (Q4). Repeats are ignored. No two slurs of a track have the same `from` and `to`. Deleting a referenced note makes the document invalid.

Invariants 14 and 15 are implemented in `validateDocument` (issue codes `repeat-pass-without-repeat-end` and `navigation-marker-duplicate`; Phase 1 PR 2). Invariant 16 uses `slur-endpoint-missing`, `slur-endpoint-other-track`, `slur-order-invalid` and `slur-duplicate` (Phase 1 PR 3a).

Further checks: a `drums` track has `percussion: true`; a brush is not longer than its beat. Warnings: `fermata-not-on-beat` when no non-grace beat (rests count) of any voice, staff or track starts at a fermata position; `ottava-not-displayed` when `Bar.ottava` is set on a percussion staff or a staff without standard notation.

### 3.4 Versioning & migrations

- `schemaVersion` is an integer. **Every change to the schema structure increments it, including a new optional field or enum value.** MHD schemas are strict and clients reject unknown keys, so an "additive" change without a new version would make older clients fail with a schema error instead of the update prompt.
- **Before the first public release of MHD v1**, while no saved documents exist, the v1 schema may still change without a version bump. From the first public release (or the first saved document, whichever comes first) the rule above applies to every structural change.
- **Stability boundary** (owner decision C1 2026‑11‑25, ADR-0002 A24): repository fixtures and tests are not saved documents. The first user-accessible external `.mhd.json`, IndexedDB draft or server revision marks the boundary, and production user saving stays unavailable until the owner explicitly declares MHD v1 stable. After that declaration, **structural and semantic** breaking changes both need a `schemaVersion` bump and a migration. Not declared yet.
- **Migrations** (Phase 1 PR 3b, ADR-0002 Amendment 11): `migrate(input: unknown): MigrationResult` (package root export) brings a document to the current version and validates it. It never throws for JSON-compatible input and never mutates its input. Checks, in order:
  1. not a plain object, or `format !== 'musichub'` → `not-an-mhd-document`;
  2. `schemaVersion` missing, not an integer or below 1 → `invalid-schema-version`;
  3. above `MHD_SCHEMA_VERSION` → `unsupported-schema-version` (no step runs, nothing is downgraded; clients prompt to update);
  4. an older version runs each step `vN → vN+1` once, in ascending order; steps are pure functions in `music-model/migrations/vN_to_vN+1.ts`, registered by source version, receive a deep-frozen document and must return a new object with `schemaVersion: N + 1`;
  5. the result is validated with `validateDocument`: errors → `invalid-document` with the validator's issues; warnings are returned with the document.

  A current-version document runs no step and is returned as a validated deep-equal copy, never the same object. A step that throws, mutates its input or returns a wrong version, and any unexpected processing error, gives `migration-failed`. Error messages are user-safe: no stack traces, paths, step names or exception texts. The success result is `{ ok: true, document, fromVersion, appliedSteps, issues }`; a failure is `{ ok: false, error: { code, message, schemaVersion?, issues? } }`. MHD v1 has no step yet. Frozen schemas of older versions are designed when a real v2 is introduced.
- `extensions` are preserved verbatim through load/save by every client, including own `"__proto__"` keys at any depth, which stay ordinary data keys (`ExtensionsSchema` parses with its own JSON check; `z.record` and `z.json` would drop them).
- Golden fixtures for each schema version live in `music-model/fixtures/v<N>/`.
- The JSON Schema of each version is generated from Zod (`createMhdJsonSchema()`) and committed as `packages/music-model/json-schema/mhd-v<N>.schema.json`. It describes structure only; refinements and the invariants of §3.3 are runtime-only (`validateDocument`).

### 3.4a Templates

`music-model/templates` provides the starting documents for "New composition" (electric guitar, bass, piano grand staff, band: guitar + bass + drums, empty). They are used by web and mobile; the server never builds documents.

### 3.5 Derived data (never stored)

`music-model/timeline` computes from a document:

- **Tempo map** and tick ↔ ms conversion (implemented, see *Timeline implementation* below). Rules (owner decisions 2026-12-02, ADR-0002 A33–A34, A40–A41): a pickup bar lasts as long as its longest voice, and positions in it (tempo, fermata, pedal) are measured against the nominal bar length from the bar start; a bar's tempo changes take effect each time the bar is played, and otherwise the last tempo played continues across repeats and jumps (alphaTab 1.9.0's behaviour); ticks reproduce alphaTab 1.9.0's calculations exactly (A40 as revised: fractional tempo positions where alphaTab keeps them, per-beat truncated pickup lengths, integer bar origins); no fermata hold (A41).
- **Playback order**: master bar sequence after expanding repeats, alternate endings and directions.
- **Note events**: `{ noteId, trackId, staffId, hand, pitch, startTick, durationTicks, startMs, durationMs, velocity, playIndex, subIndex }`. Used by PIANO_VISUALIZER, practice-core, Piano Roll and MIDI out. *Contract (owner decisions 2026-12-02, ADR-0002 A42–A43; supersedes the earlier field sketch, which had no `subIndex`):*
  - **One event per MIDI note-on that alphaTab 1.9.0's MIDI generator plays for an MHD note** (playback semantics, not the notated length): ties merged in written order (a tie destination gets no event), staccato, let ring, palm mute and dead-note lengths, before-beat and on-beat grace timing, tuplets, a legato-slide target without its own event, brush onsets with the Playback Score's span (P1 default, not the Render Score's 0); a trill gives alternating events at the note's pitch and the trill pitch, tremolo picking repeated events.
  - **Identity** `noteId + playIndex + subIndex`: `playIndex` is the zero-based index of the source bar's occurrence in the canonical played-bar sequence (`Timeline.played`, global, not per bar); `subIndex` is zero-based per `noteId + playIndex` in note-on order (alphaTab's generation order at an equal onset); an ordinary note has `subIndex` 0; generated events keep the source MHD `noteId`.
  - **Timing:** the canonical timeline only: `startTick` = the occurrence's `Timeline.played` start plus alphaTab's offset inside the bar (negative for a leading before-beat grace), `startMs`/`durationMs` by `tickToMs`. The sustain pedal never lengthens an event (P5 stays a playback-only MIDI change).
  - **Pitch:** the played MIDI key; for percussion the MHD GM key (A12: 42 + half-open stays 42, not alphaTab's 46).
  - **Velocity:** alphaTab's (`15 + 16 × dynamic` with accent, ghost and hammer-on/pull-off adjustments; default dynamic *f*, A23). `Note.velocity` is not used and stays reported as unsupported.
  - **Hand:** `Note.hand`, else `Staff.hand`, else upper staff `right` and lower staff `left` on a two-staff keyboard track, else `null`.
  - **Tracks:** every MHD track, also tracks the Playback Score leaves out; independent of mute, solo, volume and channels.
  - **Implementation (Phase 1, merged, PR #40).** Types in music-model (`NoteEvent`, `Hand`, `resolveHand`, `src/contracts/note-event.ts`); events from `buildNoteEvents(doc)` in music-engine (`src/playback/note-events.ts`, public, MHD types only): `{ ok: true, events, diagnostics }` sorted by `startTick` (alphaTab's generation order at an equal tick) or `{ ok: false, diagnostics, issues }` when the document is invalid or the timeline refuses it (`timeline-unsupported`). alphaTab's `MidiFileGenerator` runs on the Render Score (every track) with the Playback brush default, without transposition pitches and without the pedal; each note-on is attributed to its note and bar occurrence through two internal generator methods (`_generateMasterBar`, `_generateNote`, pinned alphaTab 1.9.0, as the hook's A8 dependence). Diagnostics: the existing `note.velocity` `playback-ignored` diagnostic of the Render Score; `engine-policy`/warning `note.tiedFromPrevious` for a tie whose written destination is not the next played bar (or a destination bar played without its origin before it); `engine-policy`/warning `masterBar.repeatEnd` when alphaTab plays another order (A29, A38, A39), in which case each MHD occurrence takes alphaTab's events for that written bar.
  - **Evidence and its limits:** `note-events.test.ts` (Node): note-ons, lengths and keys equal to an independent run of alphaTab's generator (`AlphaSynthMidiFileHandler`) for staccato, let ring, palm mute, dead and ghost notes, accents, hammer-ons, ties, a legato slide, graces, a chord, tuplets, a trill, tremolo picking and brushes, and on all 29 Render Score inputs (11 synthetic, 4 MHD fixtures, 14 MusicXML fixtures; percussion compared without the key, A12); velocities equal alphaTab's; brush onsets equal the Playback Score MIDI; identity, hands, all tracks, the lead-in, the pedal, ties across a repeat and a jump, the A29 order and a refused timeline by hand-written expectations. Because the events come from alphaTab's own generator, their agreement with alphaTab is largely by construction: what the tests check independently is the canonical order, the placement on the timeline and the attribution to MHD notes. **Not verified:** audio, browsers; tempo-dependent lengths (dead notes, palm mute) when alphaTab's order differs from MHD's; an event running past the timeline's end has its `durationMs` clamped there.

- **DerivedMeta** for the API (`summary`, `tracks`; API.md §5). *Implemented without `summary.durationMs`* (Phase 1, merged, PR #38; owner decisions 2026-12-02, ADR-0002 A35): `deriveMeta(doc)` in `music-model/src/derive/derived-meta.ts` returns `{ ok: true, meta }` for a valid document (only `error` issues stop it) or `{ ok: false, issues }`. `bars` = master bars; `tempo` = the bpm at bar 0, position `[0, 1]`; `timeSignature` = bar 0 as `"n/d"`; `keySignature` = bar 0's concert key as `"<tonic> major|minor"` spelled from `fifths` (`Cb`…`C#` major, `Ab`…`A#` minor); `trackCount`. Per track: `position` (0-based index in `document.tracks`), `name`, `instrumentFamily` (the MHD family unchanged; DATABASE.md §3.6 lists only seven of MHD's ten families, a Phase 4 database question), `midiProgram`, `hasTab` and `hasNotation` (some staff shows tablature or standard notation), `stringCount` and `tuning` from the first stringed staff (`tuning` as note names with sharps, C4 = 60, lowest string first: `"E2 A2 D3 G3 B3 E4"`, the DATABASE.md format), null without one. `durationMs` is the timeline's duration (A35 D1; implemented with the timeline, merged in PR #39); a document whose order the timeline refuses (`timeline-unsupported`) gets no DerivedMeta. DerivedMeta is only sent when saving (Phase 4), which stays unavailable until MHD v1 is declared stable (A24).
- **Fermata playback**: how long a fermata holds is a timeline / playback engine policy, not MHD data and not alphaTab (alphaTab 1.9 draws fermatas but its MIDI generator ignores them). Decided: no hold (A41).

**Timeline implementation (Phase 1, merged in PR #39; ADR-0002 A33–A41).** `packages/music-model/src/timeline/`; public: `playbackOrder(masterBars)`, `buildTimeline(doc)`, `tickToMs`, `msToTick`, `positionTicks`, `endingGroups` (the invariant 9 groups, shared with the validator and music-engine). Pure TypeScript; the document is never changed; no alphaTab.

- **Coordinates.** *Written:* master bar index, `written.barStartTicks` and `written.barLengthTicks` in written order. *Played (score ticks):* `played[]` = `{ bar, occurrence, pass, startTick, lengthTicks }` along the playback order; the first played bar starts at score tick 0; the tempo map and `tickToMs`/`msToTick` use this axis. *Audio time (ms):* its origin, 0 ms, is score tick `-leadInTicks`: a before-beat grace at the very start lies before score tick 0, and alphaTab shifts its MIDI so that the grace sounds from 0 ms (owner decision 2026-12-02, ADR-0002 Amendment 17 *Tick shift decision*). `durationMs` runs from this origin and includes the lead-in. The PlaybackClock uses the same pair: `ms` from the audio-time origin, `tick` on the score axis.
- **Playback order** (§3.2 *Repeats and navigation* rules 1–6): repeats per invariant 7 with an ending group belonging to its repeat (A36, A39), endings only in their passes (A38), [CONV] 1–3 for jumps. A valid document that has an ending bar which also opens the next repeat (`|2. C |:`) is refused (`{ ok: false, reason: 'unsupported-structure' }`; `buildTimeline` gives `timeline-unsupported`), because no decision defines whether its endings apply in the next repeat; alphaTab 1.9.0 plays `|: 0 |1. 1 :| |:2. 2 3 :| 4` as 0 1 0 2 3 4.
- **Ticks** (A33, A40 as revised): alphaTab 1.9.0's calculations at each boundary: nominal bar length `numerator × valueToTicks(denominator)`; a pickup bar is its longest voice laid out as `Voice.finish` does from per-beat truncated lengths (grace lengths and stealing included); a position is `nominal × (numerator / denominator)`, fractional where alphaTab keeps it; bar origins are integer sums (no drift).
- **Tempo map** (A34): the tempo changes of every played occurrence, ordered by tick (a later change at an equal tick wins); ms by piecewise-linear conversion; `tickToMs` and `msToTick` clamp to `[0, totalTicks]` and `[0, durationMs]`.
- **Evidence:** `music-model` `timeline.test.ts` (orders of A36–A39 and the A10 patterns, navigation, ticks, pickup, tempo carry and re-application, conversion, purity); `music-engine` `timeline-parity.test.ts` (alphaTab 1.9.0's played bar order and MIDI end time: the order is equal where the Playback Score reports nothing and different exactly where it reports A29, A38 or A39; the end time equals `durationMs` in every tested case with the same order; see *End of the score* below).
- **A40 revised:** the timeline matches alphaTab's fractional tempo ticks (a change at 1/7 of a bar: 548.571… ticks, end time equal to alphaTab's) and per-beat truncated pickups (seven 7:4 sixteenths: 959 ticks); tested against alphaTab for six pickup shapes.
- **Lead-in (tick shift, decided):** `leadInTicks` is alphaTab's MIDI tick shift (the earliest first-beat start among bar 0's voices); `durationMs` equals alphaTab's MIDI end time in the tested cases, a pickup's leading grace counts twice as in alphaTab, and bar 0's own tempo changes lie `leadInTicks` earlier on the score axis because alphaTab writes them unshifted. Tested against alphaTab for a regular first bar, a pickup and a tempo change inside bar 0.
- **Grace notes (timing contract; one rule for the timeline, NoteEvents, playback and MIDI export).** alphaTab 1.9.0's MIDI generator plays the notes (A42) and the timeline reproduces its tick calculations (A40), so both follow this rule (PPQ 960):
  - A *grace group* is a run of consecutive grace beats in one voice, before a main beat (or at the end of the voice). Its playback length depends only on its size: one grace 120 ticks, two 60 each, three or more 30 each (`Beat.finish` sets the duration from the group size; `Beat.updateDurations` plays an eighth as a 32nd, a 16th as a 64th, a 32nd as a 128th). A group of three or more lasts 30 ticks per grace (ten graces: 300 ticks); this is alphaTab 1.9.0's playback convention, not a musical rule. The written value (`Beat.duration`, dots and tuplets included) is notation only; the Render Score reports the change (`approximated`, `beat.duration`). A run that mixes before-beat and on-beat graces is one group; its first grace decides whether it is before-beat or on-beat.
  - A *before-beat* group ends where its main beat starts; it takes its time from the preceding main beat in written order (across a bar line from the previous bar's last beat), which is shortened. Its main beat keeps its own position and length. An *on-beat* group starts at its main beat's position, and the main beat is shortened by the group's length.
  - Graces never change a bar's length, except in a pickup bar, whose length is its longest voice laid out this way (a leading before-beat group counts, A33).
  - **Negative ticks** occur only for a before-beat group at the start of bar 0 with no earlier beat: it lies before score tick 0, and the lead-in (`leadInTicks`) is the earliest such start among bar 0's voices. 0 ms is score tick `-leadInTicks`; no NoteEvent starts earlier.
  - **Repeats and endings:** every played occurrence of a bar plays the bar's alphaTab offsets (A42), so a grace at a bar start sounds its group's length before that occurrence's start, also on a second pass or in an ending, where the time is taken from the written previous bar (alphaTab's behaviour, unchanged).
  - **One origin for every consumer:** the Playback MIDI is shifted by `leadInTicks` (alphaTab's tick shift), NoteEvents' `startMs` is `tickToMs(startTick)`, and the MIDI export writes file tick `round(scoreTick + leadInTicks)` (§4.5). No consumer adds a correction of its own.
  - **Defect fixed (2026-12-09):** until then the timeline took a grace's length from its written value (a 16th as 60 ticks), so for a bar 0 that starts with a group whose written value differs from the group-size length (e.g. one 16th grace: 60 instead of 120; two eighths: 240 instead of 120), `leadInTicks`, the pickup length, `durationMs`, bar 0's tempo-point ticks and NoteEvents' milliseconds disagreed with alphaTab's audio (by 31.25 ms at 120 bpm for one 16th grace). Audio, the PlaybackController and the clock were never affected: they follow alphaTab's player. The MIDI export's temporary correction for it is removed.
  - *Evidence:* `music-model` `timeline.test.ts` (*grace lengths*: lead-in for groups of 1–5 with different written values, pickups, on-beat groups, several voices); `music-engine` `grace-timing.test.ts` (the timeline's lead-in equals the Render and Playback MIDI tick shift on 19 grace scenarios (groups of 1 to 10, mixed before-beat and on-beat runs, dotted and triplet written values, trailing graces in a pickup) and all 29 Render Score inputs; `durationMs` equals alphaTab's synthesizer end time; NoteEvents' ticks equal the Playback MIDI's note-ons; exact ticks and ms for leading groups (including four graces at 30 ticks each), a grace at a bar start, later graces, on-beat graces, a pickup, a pickup ending in three graces, a repeat, an ending and a tempo change).
- **End of the score (contract; one rule for the timeline, the player's MIDI and the MIDI export).** The score ends at the end of its last played bar: `totalTicks` on the score axis, `durationMs` from the audio-time origin (the lead-in included). A pickup (bar 0 only) lasts its real length, its longest voice; every other bar its nominal length, so an under-full later bar keeps its rest as notated silence (invariant 3). Positions are fractions of the nominal bar (A33), so in a pickup that is the last bar played (a one-bar pickup document, or a D.C./D.S. al Fine ending in it) a position can lie at or after the end. Nothing positioned there takes effect: such a tempo change is not in the tempo map and not in any MIDI, and such a pedal marking is ignored (a pedal still down at the end is released there, A28 P5). The same pickup's change on an earlier pass, and a change past a pickup that is followed by another bar (it falls inside that bar), are unchanged. Notes never sound past the end (alphaTab caps let ring and the pedal there). The player's MIDI (the `midiLoad` hook's Playback MIDI) and the exported file therefore end at `totalTicks + leadInTicks`, the moment alphaTab's player reports the end (`midiLoaded` `endTick`/`endTime`, which the clock driver uses).
  - **Defect fixed (2026-12-09; was the open "silent tail" discrepancy):** alphaTab 1.9.0 writes a tempo change positioned past the real length of a pickup played last after its End of Track, and its player ends at the last event: a one-quarter pickup at 120 bpm with a change at 1/2 of the 4/4 bar ended at 1920 ticks / 1000 ms instead of 960 / 500 ms, 500 ms of silence. The timeline's `durationMs` was already 500 ms, but its tempo map held the point at 1920 (1000 ms), so the MIDI export's conductor track also ended at 1920; a pedal release positioned past the end extended the held notes the same way. Fixed in each layer that turns positions into events: the timeline's tempo map (music-model), the Playback MIDI (music-engine `generatePlaybackMidi` removes alphaTab's tempo events at or after the last played bar's end) and the pedal intervals of playback and of the export.
  - *Evidence:* `music-model` `timeline.test.ts` (*the end of the score*: the regression, a change exactly at the end and one inside a terminal pickup, a pickup followed by a bar, D.C. al Fine ending in the pickup, a leading grace with a terminal pickup, an under-full last bar); `music-engine` `score-end.test.ts` (ten documents through the hook's real path into alphaTab's offline synthesizer: its end time and end tick equal `durationMs` and `totalTicks + leadInTicks`, no tempo event at or after the end, no NoteEvent past the end, the export's every track ends there; exact values for the regression, a 3/8 pickup at 75 bpm with two voices, a pickup with graces, a sustained note, two tracks and an empty voice, a let-ring note, D.C. al Fine, a complete final bar, an under-full final bar, and pedal markings after the end). Before the fix 16 of these engine tests and 4 timeline tests failed.
- **Note events** are built in music-engine on this timeline (*Note events* above; ADR-0002 A42–A43). The spike's order scenarios are also ported as order and note-on checks (`music-engine/src/playback/timeline-parity.test.ts`).
- **S5 timeline parity (Phase 1 audit, 2026-12-09; branch `phase1/s5-timeline-parity`).** *Contract* (MUSIC_ENGINE.md §10, ADR-0002 Amendment 5, A42): note-on, note-off and tempo events must equal alphaTab 1.9.0's `MidiFileGenerator` exactly (tick, key, velocity, track; channel within the track's A5 pair; tempo by tick and bpm to 10⁻⁶; no tolerance on ticks) under MHD's semantics, for repeats, endings, D.S./coda, ties and graces. Under A42 the Phase 1 subject is MusicHub's timeline (order, bar ticks, tempo map, lead-in, end) with the NoteEvents placed on it, and the MIDI export; the oracle is the MIDI the player loads (Render MIDI rewritten by the `midiLoad` hook, end from alphaTab's offline synthesizer).
  - *Harness* (`music-engine/src/test-support/s5-parity.ts`, `s5-corpus.ts`, test `playback/s5-parity.test.ts`): per MHD track, notes classified exact → duration → velocity → pitch → timing (and ms after each side's tempo) → missing / extra; tempo, played bar order and the end (tick and ms) compared separately. Each scenario declares its documented differences, and each declared difference must occur. For the export, tempo events are compared in the file's units (whole ticks, whole µs per quarter, A51): alphaTab keeps a change at 1/7 of a bar at tick 12068.571…, a file 12069.
  - *Corpus:* 46 original scenarios (structure 20, the spike's 19 ported with their musical content or as checks; timing 9; notes 9; boundaries 6; percussion 2) and the 29 Render Score inputs (MHD fixtures, synthetic, imported MusicXML): time signatures, tempo changes at bar starts, beats, 1/7 and twice per bar, tempo across repeats and a D.C., triplet feel, pickups, leading and trailing rests, empty bars and voices, up to four voices and 17 tracks, durations, dots, tuplets, ties (also into a repeat and across a jump), staccato, let ring, palm mute, dead and ghost notes, accents, hammer-on, trill, tremolo picking, brush, graces (groups of 1–4, on-beat, with dots and tuplets, in voices, at repeated bar starts), repeats, endings, D.C., D.S., Fine, coda, a segno on a pickup, lead-in, a final pickup with a tempo change and pedal after its end, an under-full last bar, pedal, drums.
  - *Result:* every scenario equals alphaTab except the documented differences below; no new MusicHub defect was found. The harness detects both defects fixed earlier on 2026-12-09: with the timeline before the grace fix, 9 checks fail (graces, lead-in); with the code before the end-of-score fix, the final-pickup checks fail (player and export).
  - *Intentional differences (decided, tested as such):* A29 (A10 deferred): a repeat end without its own start after an earlier repeat plays in alphaTab's order (both orders asserted); A38: ending bars after a group's last repeat end (`timeline-parity.test.ts`); A12: half-open hi-hat on 42 sounds as 46; P5: the pedal lengthens only the Playback MIDI's note-offs (NoteEvents and the export keep note lengths); A42/A5: NoteEvents also cover tracks the Playback Score leaves out (the export fails for them, A53); A52: the export ends a sounding note where the same key is struck again on its channel (a tie carried across a D.C.); A51: the export's tempo in whole ticks and µs.
  - *Outside the parity denominator:* D2 (A11) is rejected by validation; an ending bar that also opens the next repeat is refused by the timeline (open owner decision; alphaTab plays `0 1 0 2 3 4`).
  - *Not established:* the A10 implicit repeat start (deferred by the owner, A29; MHD order and alphaTab's still differ for D1); browser or audible evidence (Node only: alphaTab's generator and offline synthesizer); imported Guitar Pro files (no legally usable fixtures, A17).

### 3.6 Shared runtime contracts (`music-model/contracts`)

Interfaces only, so consumers do not depend on alphaTab or Web MIDI:

```ts
type Unsubscribe = () => void;
type PlaybackClockState = 'stopped' | 'waiting' | 'playing' | 'paused';
interface PlaybackClock { now(): { tick: number; ms: number; playing: boolean; speed: number; state: PlaybackClockState }; onSeek(cb: (ms: number) => void): Unsubscribe }
interface LiveNoteSource { onNoteOn(cb: (pitch: number, velocity: number, timeStamp: number) => void): Unsubscribe;
                           onNoteOff(cb: (pitch: number, timeStamp: number) => void): Unsubscribe;
                           onSustain(cb: (down: boolean, timeStamp: number) => void): Unsubscribe }
// timeStamp: DOMHighResTimeStamp (same time base as performance.now()); Web MIDI MIDIMessageEvent.timeStamp uses it.
```

`PlaybackClock` is implemented in `music-model/src/contracts/playback-clock.ts` and exported from the package entry point (Phase 1, merged, PR #36; §5.1 *Implementation*). `ms` is score time (audio position × speed); `tick` is the player's tick position, tracked separately; `state` adds `waiting` (playing, no audio position yet: the reading holds) to the transport states; `playing` is true while waiting or playing. `LiveNoteSource` is not implemented (Phase 2).

⚠️ Our playback-order expansion must match alphaTab's MIDI generation exactly, otherwise visuals and audio diverge (risk R6). Mitigation: golden tests compare our note events against `MidiFileGenerator` output for fixture files (note-on count, pitch, tick).

## 4. Conversion & IO (`music-engine/io`)

### 4.1 Pipelines

```
Import:  file bytes ──importScore(): ScoreLoader──▶ alphaTab Score ──fromAlphaTab() (internal)──▶ MHD + Diagnostic[] (§4.1a)
Render:  MHD ──toAlphaTab()──▶ Score ──score.finish(settings)──▶ api.renderScore(score, trackIndexes)
Export:  MHD ──toAlphaTab()──▶ Score ──▶ Gp7Exporter | AlphaTexExporter | MidiFileGenerator→MidiFile.toBinary() | api.exportAudio()→WAV encoder
Native:  MHD ⇄ JSON (.mhd.json), Zod-validated; JSON Schema generated for non-TS consumers
```

`toAlphaTab()` strategy (decided in Phase 0 spike S2):

- **A (default expectation):** construct alphaTab model objects (`Score`, `MasterBar`, `Track`, `Staff`, `Bar`, `Voice`, `Beat`, `Note`) directly, then `score.finish(settings)`. Always build a *fresh* Score per change; never mutate a Score that alphaTab has rendered.
- **B (fallback / oracle):** generate alphaTex text and import with `AlphaTexImporter`. Simpler, documented, but potentially slower and limited to alphaTex-expressible features.

Options: `toAlphaTab(doc, { purpose: 'render' | 'playback' | 'export', tracks, practice? })` (see §5.2). The adapter returns `{ score, idMap }` where `idMap` maps alphaTab objects (`WeakMap<Beat|Note|Bar, string>`) and back (`Map<string, Beat|Note>`) for hit-testing and highlighting.

**Phase 1 sequencing (owner decisions 2026-12-01, ADR-0002 Amendment 13, A27):**

- `toAlphaTab` is **internal** to `music-engine` (K1): it returns alphaTab objects, so it is not exported from the package entry point. Its consumers (render controller, `PlaybackController`, exporters) live inside the package.
- **PR 4b** implements the **Render Score** only (A5): every MHD track, including percussion, for notation and hit-testing. A Render Score never enters the MIDI pipeline; any MIDI channel it needs structurally is a deterministic placeholder that is never used to generate or play MIDI.
- **PR 4c** implements the Playback Score, MIDI channel allocation (A5, A28 P2–P4), the Playback brush default (A28 P1), a playback-only sustain pedal for keyboard staves by note-off extension in the Playback MIDI (A28 P5) and the `midiLoad` hook (A7, A8), internal only (A28 P6). The implicit `repeatStart` (A10) is **deferred** (A29): documents whose MHD repeat order needs it play in alphaTab's order with a playback warning. The `purpose: 'playback' | 'export'` options are not available before their PRs.
- The **Strategy B** regression oracle (A1) is a separate test-only PR after PR 4b (merged, PR #33; §4.1b *Evidence*). A1 is not complete: the Playback Score comparison and A1's export and MIDI checks come with PR 4c and the export work.

### 4.1a Import contract (`importScore`; Phase 1 PR 4a, ADR-0002 A26; merged, PR #31)

```ts
importScore(bytes: Uint8Array, options: ImportOptions): ImportResult   // public, no alphaTab types
type ImportOptions = { documentId: string /* UUIDv7, required, never generated */; generateId?: () => string /* default: music-model generateId */ };
type ImportResult =
  | { ok: true;  document: MhdDocument; diagnostics: Diagnostic[]; issues: ValidationIssue[] /* warnings only */ }
  | { ok: false; diagnostics: Diagnostic[] /* ≥ 1 error */; issues: ValidationIssue[] };

type Diagnostic = {
  code: 'invalid-document' | 'unsupported' | 'approximated' | 'render-limited' | 'playback-ignored'
      | 'engine-policy' | 'extension-ignored'                     // A2
      | 'unsupported-format' | 'load-failed' | 'limit-exceeded'  // importer codes (A26 K7)
      | 'export-failed'                                           // GP7 export (A47)
      | 'audio-not-started' | 'audio-interrupted' | 'player-failed'; // playback start (§5 *Audio start*)
  severity: 'info' | 'warning' | 'error';
  aspect: 'notation' | 'playback' | 'export' | 'all';            // single-valued (A2)
  feature: string;            // schema-level MHD path, e.g. `beat.dynamic`, `note.effects.fingering.left`
  mhdIds: string[];           // ids of the MHD elements created nearest to the loss; may be empty
  location?: { track?: number; staff?: number; bar?: number; voice?: number; beat?: number; note?: number }; // zero-based alphaTab indices
  detail: string;             // names the alphaTab value; never an alphaTab object id
};
```

- **Pipeline:** `importScore` loads the bytes with `ScoreLoader.loadScoreFromBytes` and default `Settings` (so `notation.displayTranspositionPitches` cannot change staves), then calls the internal `fromAlphaTab(score, options)`. `UnsupportedFormatError` → `unsupported-format`; any other loader exception → `load-failed` (generic `detail`, no exception text); more than `MAX_TRACKS` tracks or `MAX_MASTER_BARS` master bars → `limit-exceeded` before conversion. All three are errors and give `ok: false`.
- **`fromAlphaTab`** is pure and deterministic: it never mutates the Score, never reads alphaTab ids, and its only source of variation is `generateId`. Every element gets a fresh id. The same Score with the same id sequence gives an identical document and diagnostic list.
- **Validation gate (K6):** the converted document is checked with `validateDocument`. Errors → `ok: false` with one `invalid-document` error diagnostic and the validator's issues in `issues`; nothing is dropped or repaired to pass. Warnings → `ok: true` with the warnings in `issues`. Validation issues are kept in `issues` and never mixed into `diagnostics`, so they stay distinguishable (K7).
- **Severity policy:** `error` (import fails) when content cannot be represented without changing pitch, rhythm or note content; `warning` for a lossy but valid conversion; `info` for generated fallbacks and engine policy. A loss is never silent.

**Mapping and loss policy** (alphaTab 1.9.0 Score → MHD v1; "diag" = diagnostic code/severity):

| Area | alphaTab source | MHD result | Not representable → |
|---|---|---|---|
| Meta | `title`, `subTitle`, `artist`, `album`, `music`, `words`, `tab`, `copyright`, `notices` | `meta.*`; missing title → `Untitled` | fallback: `approximated`/info (K5); other Score fields (`instructions`, tempo label, stylesheet, backing track, sync points): `unsupported`/warning or info |
| Time signature | `MasterBar.timeSignatureNumerator/Denominator` | only on change (invariant 8) | `timeSignatureCommon` display, `isFreeTime`: `unsupported`/info–warning |
| Concert key (K3) | per-staff `Bar.keySignature`/`keySignatureType` (the deprecated `MasterBar.keySignature` is not read) | `MasterBar.keySignature` (concert), only on change | see *Keys* below |
| Tempo | `tempoAutomations` (`ratioPosition`, `value`, `text`), `Score.tempo` for bar 0 | `tempoChanges` at exact Positions | non-integer tick position: `approximated`/warning (nearest tick); bpm outside 20–400 fails validation |
| Triplet feel | `MasterBar.tripletFeel` | `tripletFeel` (all six types) | — |
| Repeats, endings | `isRepeatStart`, `repeatCount`, `alternateEndings` (32-bit mask, all 32 bits) | `repeatStart`, `repeatEnd.count`, `alternateEndings` | a repeat end played once (`repeatCount` 1): no repeat sign, `approximated`/warning; invariant violations fail validation (K6) |
| Directions | `MasterBar.directions` (set) | `direction` (one per bar) | a second direction, double-coda and segno-segno jumps: `unsupported`/warning. **K8:** D.S. al Coda from MusicXML arrives as `JumpDalSegno` and is imported as `dalSegno` (documented limitation, not recoverable) |
| Section, anacrusis | `section`, `isAnacrusis` | `section`, `isAnacrusis` (bar 0) | — |
| Fermatas | `MasterBar.fermata` (tick → type; Medium = no type) | `fermatas` at exact Positions | — |
| Track | `name` (U+00A0 kept verbatim, K9), `shortName`, `playbackInfo` (program, bank, volume 0–16, balance 0–16, mute, solo) | `name` (missing → `Track N`, `approximated`/info), `instrument`, `mixer` | alphaTab RGB colour is not imported; `color` = `track.((index mod 12) + 1)` (K5) |
| Family (K4) | `playbackInfo.program`; percussion staves | GM table below; percussion → `drums` | programs without a family → `other`, `approximated`/info |
| Staff | `showStandardNotation/Tablature/Slash/Numbered`, `tuning` (highest string first), `capo`, `displayTranspositionPitch` | `display`, `stringed` (`fretCount = max(24, highest used fret)`, K5), `transpositionPitch` | alphaTab sounding `Staff.transpositionPitch ≠ 0` on a stringed staff: `unsupported`/error (pitch would change); on a pitched staff the sounding pitch is imported and the value is reported `unsupported`/warning |
| Bar | `clef` (on change), `Beat.ottava` | `clef`; `Bar.ottava` only when every beat of every voice has the same ottava | non-uniform ottava, `clefOttava`, bar-line styles, simile: `unsupported`/warning (notation) |
| Sustain pedal | `Bar.sustainPedals` (Down, Up at exact positions) | `sustainPedal` | `Hold` markers: `unsupported`/warning; pedal on a non-keyboard track fails validation |
| Voices | `Bar.voices`, voice index kept | `voices`, empty placeholders kept before a later non-empty voice (voice numbers carry dynamics, A23) | a non-empty fifth voice: `unsupported`/error |
| Beats | `duration` 1–128, `dots` ≤ 2, `tupletNumerator/Denominator`, `isRest`, `graceType` OnBeat/BeforeBeat, `text`, `lyrics` | `duration`, `rest`, `grace`, `text`, `lyrics`; the beats of an empty (placeholder) voice are skipped | an empty beat inside a non-empty voice becomes a rest: `approximated`/warning; a beat without notes that is not a rest (dead slap), durations −4, −2, 256, more than 2 dots, `BendGrace` beats (MHD has no bend grace; dropping the beat would remove notes): `unsupported`/error; **K8:** unslashed `steal-time-previous` graces arrive on the beat (documented limitation) |
| Dynamics | `Beat.dynamics` on every beat | marks only where the A23 state (per staff and voice number, score order, start *f*) changes | values 8–25 (pppp…ffffff, sf, sfz, fp, n, …): `unsupported`/warning, no mark, state unchanged |
| Beat effects | `vibrato`, `tremoloSpeed`, `pickStroke`, `brushType` + `brushDuration`, `tap`, `slap`, `pop`, `fade` (FadeIn), `whammyBarPoints`, `crescendo` | `effects.*`; brush ticks not exact → nearest MHD duration (§4.2) | arpeggio brushes, fade-out, volume swell, other tremolo marks, chord diagrams, beat legato (**K10**), beat automations other than an instrument automation that repeats the track program, golpe, wah pedal, rasgueado, barre, timer, slashed notation: `unsupported`/warning |
| Pitch | stringed: `string`, `fret` (MHD string = tuning length − alphaTab string + 1); pitched: `calculateRealValue(true, false)`; percussion: articulation `outputMidiNumber` | `string` + `fret`, or `pitch` (sounding) | a pitched note on a tuned staff, or string/fret on an untuned staff: `unsupported`/error (no fret assignment on import) |
| Spelling (K2) | explicit `accidentalMode` Force* only | sounding `spelling` via A22 | see *Spelling* below |
| Percussion | articulation → (GM key, `drumTechnique`) per `DRUM_TECHNIQUES` | `pitch`, `drumTechnique` | the note is kept whenever alphaTab gives it a valid MIDI key 0–127, because that is the key alphaTab plays: an articulation with no MHD technique, or a technique id whose key differs from the MHD pair, keeps that GM `pitch` with `unsupported`/warning (only the articulation is lost); a pitched or fretted note on a percussion staff keeps its MIDI value as the GM key with `unsupported`/warning; an id outside alphaTab's table is played by alphaTab as that MIDI key and imported as it (no articulation data exists to report). Only a note without a valid key 0–127 is an `unsupported`/error: it cannot be represented without inventing a pitch. PR 4a does not write `extensions['alphatab.unmapped']` (§4.2; deferred, owner decision B1) |
| Ties | `isTieDestination` | `tiedFromPrevious` | a tie MHD rejects fails validation (K6) |
| Slurs | `slurOrigin`/`slurDestination` pairs | `Track.slurs` (A21) | a slur ending on another track: `unsupported`/warning; slurs alphaTab already dropped (hammer-on coincidence, A21) are not recoverable |
| Note effects | `isStaccato`, `accentuated` (Normal, Heavy, Tenuto → `tenuto`, A20), `isGhost`, `isDead`, `isPalmMute`, `isLetRing`, `isHammerPullOrigin`, `vibrato`, `slideIn/OutType`, `harmonicType` + value, `bendPoints`, `trillValue`/`trillSpeed` (stringed), `rightHandFinger`, `leftHandFinger` (A49: `NoOrDead` → 0, `Thumb` → 5, 1–4 unchanged; `Unknown` → none) | `effects.*` | pick slides, ornaments, trills on pitched staves, `ForceNone` accidentals: `unsupported`/warning or info; a left-hand finger outside alphaTab's enum: `unsupported`/warning (K13's hold is lifted by A49) |

- **Keys (K3).** Only pitched (non-percussion) staves decide the concert key; percussion staves never produce key-conflict diagnostics (owner clarification 2026-11-30). The authoritative staff is the first pitched staff whose transposition is ≡ 0 mod 12 (A22: octave transpositions leave the key unchanged), else the first pitched staff. Its written key at each master bar gives the concert key: the candidates are the concert keys of the same mode whose A22 written key (`writtenKeySignature`) equals it; when none does, the keys whose fifths are congruent to the written fifths minus the A22 fifths step (mod 12). The one with the fewest accidentals wins; at a ±6 tie the written key's sign decides (sharps for a written C). A written key no candidate reproduces, or another pitched staff whose alphaTab key differs from its derived written key, keeps the result and gives an `approximated`/warning (`masterBar.keySignature`, notation) per affected bar and staff. **No pitched staff:** MHD has no absent or neutral key (invariant 8 requires a key on bar 0), so C major is used with one `approximated`/info diagnostic.
- **GPIF staff transposition (GP7 compatibility hardening, local).** A Guitar Pro 6–8 file (GPIF: a ZIP with `Content/score.gpif`, or a `BCFZ`/`BCFS` `.gpx`) stores one transposition per track; alphaTab 1.9.0's reader sets it only on the first staff. For such a file every staff takes the track's value (the first staff's) wherever the importer uses the staff transposition: the MHD `transpositionPitch`, the sounding spelling below and the concert-key derivation (K3). Other formats keep alphaTab's per-staff values.
- **Spelling (K2).** The written spelling is the step and alter of the written pitch (sounding pitch − `displayTranspositionPitch`, without ottava) with the forced alter. If that pitch class minus alter is not a natural step, alphaTab renders it like `Default`, so nothing is imported and nothing is reported. The sounding spelling is the written spelling shifted back by the A22 fifths step of the staff at that bar; it is imported only if `writtenSpelling` reproduces the written spelling, otherwise it is omitted with an `approximated`/warning. `Default` accidentals are not reported.
- **Families (K4).** GM programs (0-based): 0–7 `piano`; 24–31 `guitar`; 32–39 `bass`; 40–45 and 48–51 `strings`; 52–53 `vocals`; 56–63 `brass`; 64–79 `woodwinds`; 80–95 `synth`; all others `other` with an `approximated`/info diagnostic. The bank is not used.
- **Not in PR 4a:** a raw-MusicXML pre-pass (K8), `extensions['alphatab.unmapped']` (deferred until its format is defined, owner decision B1), the GP7 stringed-staff investigation (K11, export PR), round-trip goldens (they need `toAlphaTab` and the GP7 export).
- **Implementation (PR 4a, merged as PR #31):** `packages/music-engine/src/import/`; what is mapped, reported, failing, a limitation or not read, and the evidence for each, is listed in `packages/music-engine/COVERAGE.md`. Evidence: the 14 synthetic MusicXML fixtures, own alphaTex scores and in-memory Scores only; GP3–GP8, Capella and real-world MusicXML are not evaluated.

### 4.1b Render Score contract (internal `toAlphaTab`; Phase 1 PR 4b, ADR-0002 A27; merged, PR #32)

- **API (internal, K1).** `toAlphaTab(doc, { settings? })` in `packages/music-engine/src/render/`, not exported from the package entry point. Result: `{ ok: true, score: RenderScore, idMap, diagnostics, issues }` or `{ ok: false, diagnostics, issues }`. `RenderScore` is a branded alphaTab `Score` type, so a later Playback Score API cannot accept it by mistake. `issues` are the `validateDocument` issues, kept apart from the conversion diagnostics (K7). The given `Settings` object is only passed to `score.finish()` and never changed.
- **Gate and failures (A1, A2).** Any validation error: `invalid-document`/error, no Score. An exception inside alphaTab: `unsupported`/error without the exception text, no Score. The MHD input is never changed (conversion reads the copy `validateDocument` returns); every call builds a fresh Score with fresh objects.
- **Render Score only (A5, A27).** Every MHD track, percussion included, for notation and hit-testing. MIDI channels are not allocated: every track keeps alphaTab's default channels 0/0 as a placeholder that is never a playback allocation, and the Render Score must never be the source of MIDI playback or export. No implicit `repeatStart` (A10), no `midiLoad` hook, no pedal or hand-split variants: PR 4c and Phase 2.
- **Id map (A1, §4.1).** MHD id ↔ alphaTab object for master bars, tracks, staves, bars, voices, beats and notes of this Score only. Placeholder voices and beats have no MHD id.
- **Written notation (A22).** Each staff bar gets the staff's written key (`writtenKeySignature`); percussion staves keep C major. MHD `transpositionPitch` maps to `displayTranspositionPitch` with the same sign; alphaTab's playback `transpositionPitch` stays 0, so `calculateRealValue` is the MHD sounding pitch. A spelling is forced as the A22 written spelling with alphaTab's `accidentalMode` Force* (a spelling hint: key-signature accidentals still apply); a spelling that does not match its pitch is not used and is reported.
- **Dynamics (A23).** Every beat gets the effective MHD dynamic (`effectiveDynamics`: *f* before the first mark, per staff and voice number, in score order).
- **Ottava, fermatas (A3, A4).** `Beat.ottava` on every beat of the bar (grace beats too), never `clefOttava`; an ottava on a percussion or tab-only staff is kept and reported `render-limited`. Fermatas only at an exact tick where a non-grace beat starts, never moved; after `finish()` a fermata alphaTab attached to no beat is removed and reported.
- **Endings (A27).** 1–32 in alphaTab's 32-bit mask; alphaTab 1.9.0 draws the numbers of endings 1–8 only, so endings 9–32 give `render-limited`/warning; endings 33–99 have no lossless alphaTab form (every alphaTab consumer reads the field with 32-bit bitwise operations; the MIDI repeat logic's `1 << pass` would wrap pass 33 onto ending 1), so a document with one **fails closed**: no Score, one `unsupported`/error per master bar naming the endings, with the master-bar id and `location.bar`. They are never dropped, truncated or wrapped in a successful conversion.
- **Tenuto, slurs (A20, A21).** Accent and tenuto: the accent is kept, the tenuto reported. Slurs are linked in `Track.slurs` order; one that shares a start or an end with an earlier slur cannot be held (one slur origin and destination per alphaTab note) and is reported.
- **Percussion (A1, A12).** The inverse of the importer's articulation table: 92 for half-open (42 + halfOpen uses it, GM 46: `approximated`/info), 91 rimshot on 38, 93 and 59 edge, 97/96/95/98 choke, 126 for plain 59, the GM key's own built-in articulation otherwise. A technique without an articulation for its key (e.g. rimshot on 40) keeps the plain key (`unsupported`/warning); a key without a built-in articulation gets a custom articulation with that key at a default staff position (`render-limited`/warning). alphaTab's built-in table is read once, before the first build, as value snapshots; each Score registers fresh `InstrumentArticulation` copies, so no Score shares or changes alphaTab's global built-in objects.
- **Left-hand fingering (owner decision 2026-12-07, A49).** `leftHandFinger` from MHD 0–5 through the inverse of the importer's table: 0 → `NoOrDead` (−1), 1–4 → 1–4, 5 → `Thumb` (0); absent leaves alphaTab's `Unknown` (−2). alphaTab draws `NoOrDead` as 0 and the thumb as T on other programs; on a keyboard program (alphaTab's internal rule: MIDI programs 0–7 and 16–23) it draws keyboard numbering (thumb 1 … little 5) and nothing for `NoOrDead`, so finger 0 there is `render-limited`/warning. The Strategy B oracle writes 1–5 as alphaTex `lf` (thumb first) and records 0 as an oracle gap, because `lf` has no form for it.
- **Harmonics (owner decision D1, 2026-12-01).** `harmonicType` from the MHD type. The harmonic value comes from `harmonic.fret` when it is given (alphaTab's node position for frets 2, 3, 8 and 10: 2.4, 3.2, 8.2, 9.6; other frets as given). For a **natural** harmonic without `harmonic.fret` the note's fret is used the same way, as alphaTab's own importers do. A natural harmonic with neither (e.g. a pitched note on a staff without strings) gets no invented value: it is reported `unsupported`/warning (aspect `all`) and the harmonic is not in the Render Score, as for a trill without a string. Artificial, pinch, tap, semi and feedback harmonics without `harmonic.fret` keep alphaTab's value 0; extending the fallback to them needs a separate owner decision.
- **Values changed by `finish()`.** alphaTab 1.9.0's `finish()` sets grace durations from the grace-group size, classifies custom bends and whammy bars (adding or removing points), drops hammer-ons and slides without a target note, drops the forced accidental of a pre-bent note and, in song-book mode, hides some notes and removes "grad" texts. Each is checked after `finish()` and reported against the MHD element; an equivalent curve (an added duplicate point) is not reported.
- **Adapter rules (not owner decisions).** Bar 0 without a clef: percussion neutral, `bass` F4, the second staff of a keyboard track F4, otherwise G2 (§3.3 invariant 8: "derived from the instrument"). Percussion staves get six drum-tab lines and each note the first free line from the top, as alphaTab's alphaTex importer does. Brush without a span: alphaTab span 0. alphaTab has no model-level default (only its alphaTex importer computes one), and its MIDI generator plays span 0 without spread; notation is unaffected, and what an absent MHD span ("engine default", §3.2) means for playback is open for PR 4c. Mixer volume and pan are rounded to alphaTab's 17 steps.
- **Losses without notation meaning** (colour token, family not given back by the K4 table, fret count, staff and note hands, velocity, rounded mixer values) are reported once per document with every affected id (`info`); notation losses per element, with a `location` of MHD indices (equal to the indices of the generated alphaTab objects). `extensions` give `extension-ignored`/info per key.
- **Evidence.** Coverage, evidence and limits per field: `packages/music-engine/COVERAGE.md` (*Render Score*). The headless SVG render is Node evidence only, not browser verification. The round trip through the production importer is not the A1 Strategy B oracle. The oracle (test-only PR after PR 4b, merged as PR #33) generates alphaTex from MHD without production code, lets alphaTab's alphaTex importer build a Score and compares it with the Render Score on the complete serialized model (generated ids removed, MIDI channels normalised). It agrees on all 28 inputs apart from pinned alphaTex gaps (GM keys without a built-in articulation, ending 32, cross-staff slurs and slurs ending in an earlier-written voice; a natural harmonic whose own fret differs from the note fret, which `nh` cannot write). It found discrepancy D1 (a natural harmonic without `harmonic.fret` was left at alphaTab value 0, drawn an octave below alphaTab's convention), fixed by owner decision D1 (*Harmonics* above). A1 is not complete: the Playback Score comparison and A1's export and MIDI checks remain.

### 4.1c Playback Score contract (internal `toPlaybackScore` and `midiLoad` hook; Phase 1 PR 4c, ADR-0002 A28, A29; merged, PR #35)

- **API (internal, K1, A28 P6).** `toPlaybackScore(doc, { settings? })` in `packages/music-engine/src/playback/`: `{ ok: true, score: PlaybackScore, idMap, channels, keyboardTracks, diagnostics, issues }` or `{ ok: false, diagnostics, issues }`. `PlaybackScore` is a branded alphaTab `Score`, distinct from `RenderScore`. The hook module (`hook.ts`) exports `attachPlaybackScore`, `rewriteMidiFile`, `playbackTracks` and `channelSharers`; none of it is exported from the package entry point, and there is no `PlaybackController` or clock.
- **Construction.** The same validated document, reduced to the tracks with a playback channel, through the Render Score builder; then the channels and the Playback brush default are set. The Render Score and the MHD document are never filtered or changed. Same master bars as the Render Score (A8.2).
- **Channels (A5, A28 P2–P4).** Percussion 9/9. Up to 7 melodic tracks: pairs in the melodic channels 0–8, 10–15 (alphaTab plays bends, whammy and vibrato on the secondary). 8–15: one primary each, the spare melodic channels as secondaries in document order. From the 16th: the earliest earlier melodic track with the same program and bank is shared (`engine-policy`/info, both ids), otherwise the track is excluded from the Playback Score (`engine-policy`/warning) and stays in the Render Score. A melodic track never gets channel 9. Mute, solo and volume act per channel: every percussion track (P3) and every track sharing a melodic channel (P4) is affected together.
- **Brush (A28 P1).** A brush without a span gets alphaTex's default in the Playback Score only: a quarter of the beat's playback duration divided by its notes. The Render Score keeps span 0.
- **Sustain pedal (A28 P5; whole-keyboard-track rule, owner clarification 2026-12-01).** In the replacement Playback MIDI only, for keyboard tracks (`piano`, `synth`): one pedal per track; markings of all its staves combine with OR (down while any staff is down, released when all are up); transitions are evaluated in playback order, all transitions at one tick together, so simultaneous transitions of different staves never depend on their order; within one staff a later marking in score order wins at an equal tick. Note rules: a note sounding at pedal-down and a note started while the pedal is down end at pedal-up; a new note-on of the same key on the same channel of the same track ends the held note at that tick, with its note-off before the new note-on (alphaTab's sequencer keeps file order at equal ticks); after pedal-up notes keep their own note-off. A pedal still down at the end is released at the end of the last played bar; a marking at or after that end (a position past a final pickup's real length) takes no effect (§3.5 *End of the score*). A marking that is not on a whole MIDI tick is played at the nearest tick (`approximated`/info). No CC64 events (alphaTab 1.9.0's synthesizer ignores controller 64). MHD durations, the Render Score and its tick axis are unchanged.
- **Repeat order (A10 deferred, A29).** No implicit repeat start. A `repeatEnd` without its own `repeatStart` after an earlier repeat end (outside one ending group) gets `unsupported`/warning (aspect `playback`): playback follows alphaTab's repeat order, which differs from invariant 7; where the bar after the earlier repeat end is an ending bar, the detail says MHD leaves the order undefined (invariant 14).
- **Hook (A7, A8).** `attachPlaybackScore(api, playbackFor, { afterChannelState? })` returns `{ state, applyChannelState, detach }`: `applyChannelState()` re-applies the current Playback pitches and volumes on demand, and `afterChannelState` runs after each time the hook applies them itself (the PlaybackController's settings). In `midiLoad`, synchronously: the Render Score's MIDI is replaced by the Playback Score's on the Render Score's tick shift, with the pedal applied. Fails closed (MIDI emptied, failure recorded, nothing thrown into alphaTab) without a Playback build, when building it throws, or when it needs a larger tick shift. After a load, in a microtask, and on `playerReady`: the Playback Score's transposition pitches and channel volumes; nothing after `detach`, also not a microtask queued before it. alphaTab's own `readyForPlayback` handler (registered when the API is created) first sets Render placeholder volumes; the hook's later listener restores the Playback volumes.
- **Attach before the first MIDI load.** The hook only rewrites loads it observes. Attached after alphaTab has loaded MIDI, it changes nothing: the loaded Render MIDI stays active until the next MIDI load, which is then rewritten. The hook never triggers a reload itself; the caller attaches it before the first load or loads the MIDI again.
- **Mixer mute and solo are not applied to playback.** MHD `mixer.mute`/`mixer.solo` are carried into the Playback Score model (`playbackInfo.isMute`/`isSolo`), but alphaTab does not apply them when it loads MIDI, and PR 4c has no `PlaybackController` to push them. Playback ignores them until a controller passes the Playback tracks (`playbackTracks`; none for an excluded track) to alphaTab's `changeTrackMute`/`changeTrackSolo`/`changeTrackVolume`. The tests check only the channel-level mechanism such a controller would use (P3, P4), not mute/solo as a playback feature.
- **Diagnostics.** `diagnostics` holds the playback policy only (channels, repeat order, pedal rounding); notation and conversion diagnostics are the Render Score's (`toAlphaTab`).
- **Evidence and its limits.** `packages/music-engine/COVERAGE.md` (*Playback Score*). Node tests with alphaTab's MIDI generator, a fake `AlphaTabApi` and alphaTab's offline synthesizer (AlphaSynth with its bundled soundfont). No browser run, no real `AlphaTabApi`, no listening check: the sustain pedal (A18) and mute/solo still need the owner's listening check; Playwright WebKit would not be Safari evidence. A1 is not complete.

### 4.2 Coverage & lossiness

- A **feature coverage matrix** (`music-engine/COVERAGE.md`, created in Phase 1) lists each alphaTab model property: mapped / unmapped-preserved / dropped.
- Unmapped alphaTab data needed for faithful re-export is stored in `extensions['alphatab.unmapped']` keyed by MHD id only if it is round-trippable; otherwise dropped with a diagnostic (§4.1a).
- Engine limits and engine units stay in the adapter, never in MHD. Examples: alphaTab stores alternate endings as a 32-bit flag (MHD allows up to 99), so endings above 32 produce an export diagnostic; brush durations are converted between MHD `Duration` and alphaTab ticks in `music-engine` (`PPQ × 4 / value` with dots and tuplet; imported tick values are rounded to the nearest MHD duration with a warning when not exact).
- Percussion is mapped in `music-engine`: the pair (GM `pitch`, `drumTechnique`) ↔ an alphaTab articulation (`DRUM_TECHNIQUES` lists the valid pairs). An alphaTab articulation that no pair represents keeps the GM `pitch`, stores the original alphaTab data in `extensions['alphatab.unmapped']` keyed by the note id, and produces a diagnostic. PR 4a emits the diagnostic but does not write `extensions['alphatab.unmapped']` until its format is defined (owner decision B1, ADR-0002 A26).
- The original uploaded file is retained server-side (DATABASE.md §3.11).
- Golden tests: for each fixture `x.gp`: `import → MHD → export GP7 → import → MHD'`, assert `MHD ≈ MHD'` (ids excluded).
- **S4 disposition** (owner decision 2026‑11‑25, ADR-0002 A17): Phase 1 owns the production `fromAlphaTab` importer, `music-engine/COVERAGE.md` and golden round-trip tests on legally usable MusicXML fixtures; handling of the three recorded import deviations (D.S. al Coda → Dal Segno, U+00A0 in part names, `steal-time-previous` grace timing); MHD decisions on tenuto, slur and the transposing-staff key signature; investigation and handling of the GP7 stringed-staff finding. Phase 7 owns independent GP3–GP8 import evidence from legally usable fixtures (OQ2/OQ3) before v1.0; if none are available, the owner decides how Guitar Pro import is presented at launch. The S4 spike converter is research code, its MusicXML evidence is synthetic, and its GP7 round trip used alphaTab on both sides (not independent compatibility evidence). GP3–GP8 are not evaluated; missing GP evidence is not evidence of incompatibility.

### 4.3 Export features in UI

| Export | Phase | Implementation |
|---|---|---|
| `.mhd.json` | 1 (not offered to users before the owner declares MHD v1 stable, §3.4) | native |
| Guitar Pro `.gp` | 1 (`exportGp7`, §4.4; `/studio/local` download, local) | `Gp7Exporter` |
| MIDI `.mid` | 1 (`exportMidi`, §4.5; local; no UI download yet, a separate follow-up) | own SMF writer; notes from NoteEvents (alphaTab's generator, A50) |
| alphaTex `.atex` | 1 | `AlphaTexExporter` |
| WAV | 2 | `exportAudio` → 44.1 kHz stereo float32 → 16‑bit PCM WAV encoder (ours) |
| PDF / PNG print | later | browser print of SVG output; investigate later |
| MusicXML | post‑v1 (Q3 resolved) | own exporter from MHD required |

### 4.4 GP7 export (`exportGp7`; Phase 1, ADR-0002 Amendment 19, A44–A48; merged, PR #55)

```ts
exportGp7(input: unknown): Gp7ExportResult   // public, from @musichub/music-engine; no alphaTab types

type Gp7ExportResult =
  | { ok: true;  bytes: Uint8Array<ArrayBuffer>; format: 'gp7'; diagnostics: Diagnostic[]; issues: ValidationIssue[] }
  | { ok: false; diagnostics: Diagnostic[] /* ≥ 1 error */; issues: ValidationIssue[] };
```

- **Pipeline** (`src/export/`): `validateDocument` → export plan on a copy (tracks left out, channels, slurs removed) → `toAlphaTab` of the copy (the **Render Score** is the only source of the file's music; the Playback Score is never built) → the plan's channels on that fresh Score → `Score.resetIds()` and alphaTab 1.9.0's `Gp7Exporter` → result. The input is never changed; equal input gives equal bytes; `bytes` is a fresh array.
- **File:** a ZIP container with `VERSION` `7.0` and `Content/score.gpif` (`GPVersion` 8.1.3, "GP8" encoding, written by alphaTab 1.9.0).
- **Channels (A44):** the Playback Score's policy (`allocateChannels`) over the written tracks, as metadata: percussion 9/9, melodic pairs up to 7, then single channels, then sharing (same program and bank, `engine-policy`/`info`) or the track is left out (`engine-policy`/`warning`).
- **Feature status:**

| Feature | In the file |
|---|---|
| Guitar, bass and other stringed tracks (tuning, capo, string/fret, techniques the Render Score holds) | written |
| Percussion (GM keys, articulations) | written; half-open hi-hat on GM 42 approximated as alphaTab's single half-open articulation (`approximated`/`warning`, A12) |
| Custom drum-kit pieces (a GM key alphaTab has no articulation for: element `GM <key>`) | written with the key as their sound (`OutputMidiNumber`); their input number (`InputMidiNumbers`) is the key unless it belongs to one of alphaTab's 94 built-in pieces (29–127 except 32, 88, 89, 90, 121), which keep theirs; then the lowest free number in 0–127 (34 free), keys in ascending order, per track (`src/export/percussion-inputs.ts`; `engine-policy`/`info` per moved piece). Notes refer to pieces by index, so they keep their piece. Re-import recognises `GM <key>` and gives the key back without a diagnostic. More conflicting keys in one track than free numbers (possible from 35 such keys; none is a General MIDI drum key): **export fails** (`unsupported`/`error`, `note.pitch`, naming the keys); nothing is dropped or shared. *Open format question:* alphaTab writes a drum note's own `Midi` property as its sound; MuseScore 4.7.8 reads it as a Guitar Pro piece number (so it plays custom 91 as its rim shot, GM 40, and loses every drum technique); which one Guitar Pro means is not known |
| Ottava on a percussion staff | **left out** (display only in MHD and not drawable there, `ottava-not-displayed`; a reader may move the drum keys by an octave): `unsupported`/`warning`, `bar.ottava`, per bar; the validator's warning stays in `issues`. Ottava on pitched staves is written as before |
| Tracks with a staff without strings (piano, flute, horn, …) | **left out** (`unsupported`/`warning`, `staff.stringed`; K11: alphaTab would write a guitar tuning and guitar fingering) |
| Slurs | **left out**, one `unsupported`/`warning` per slur (`track.slurs`; alphaTab writes no note slurs to GP7) |
| Tempo, time and key signatures, bars, repeats, endings 1–31, directions, ottava, ties, tuplets, grace notes, dynamics, accents (tenuto only without an accent) | written as the Render Score holds them; losses arrive as Render Score diagnostics (aspect `export`) |
| Ending 32 | **export fails** (`unsupported`/`error`, `masterBar.alternateEndings`): alphaTab would drop every ending of that bar |
| Left-hand fingering (A49) | fingers 1–5 written as GPIF `LeftFingering` I, M, A, C, P (thumb); finger 0 (open string / no finger) **left out**, one `unsupported`/`warning` per note (`note.effects.fingering.left`): alphaTab's GP7 writer writes only the five fingers |
| Staff transposition | one per track (`<Transpose>`, from the first staff): a later staff with a different `transpositionPitch` is reported (`unsupported`/`warning`, `staff.transpositionPitch`). Known alphaTab 1.9.0 GP7 **reader** behaviour: it applies the track's transposition only to the first staff; since GP7 compatibility hardening (local on `phase1/gp7-compat-hardening`) `importScore` recognises a GPIF file (GP6 `.gpx`, GP7/GP8 `.gp`) and gives every staff the track's value, which is what the format means (§4.1a), so the transposition round-trips |
| Track mute and solo | written as the track's one playback state (`<PlaybackState>` Solo, Mute or Default): each alone round-trips; a track both muted and soloed is written as soloed and the mute is reported (`unsupported`/`warning`, `track.mixer`) |
| Per-note velocity | not written (`playback-ignored`/`warning`) |
| Track colour, fret count, instrument family, hands, extensions | not written (their Render Score `info` diagnostics) |
| Tracks beyond the channel plan | left out (`engine-policy`/`warning`) |

- **Diagnostics:** every export diagnostic has aspect `export`; `location.track` is the track's index in the **source** document. Failures: `invalid-document`, the Render Score's own failures, `unsupported`/`error` (no writable track; ending 32), `export-failed` (the serializer threw; no exception text). `render-limited` is not passed on (display only; the file keeps the data).
- **Fixtures:** `packages/music-engine/fixtures/export/gp7/` (its README has the inventory, regeneration and the manual checklist), checked byte for byte.
- **Round trip (internal, not independent evidence):** `src/export/gp7-round-trip.test.ts` exports every Render Score input and the export synthetic documents, re-imports the bytes with `importScore` and compares the documents semantically (the shared comparison of the Render Score round trip): every difference is a reported loss or the GP7 reader's added spellings. The GP7 compatibility matrix (`packages/music-engine/COVERAGE.md`, *GP7 compatibility matrix*) lists each feature with its evidence; two feature documents (`gp7FeatureDocument`, `gp7VariantsDocument`) carry every feature the export can write, with no unexplained difference. Inputs that cannot be written must fail for their documented reason (A45). Browser: `apps/web/e2e/studio-local-gp7.spec.ts` opens the committed `band.gp` and `synthetic-fingering.gp` in `/studio/local` (Playwright Chromium and WebKit).
- **Not verified:** opening any exported file in Guitar Pro 7/8 or another application (owner check outstanding; the Phase 1 exit criterion is not met); how Guitar Pro shows these files, including whether it shows `LeftFingering` P as the left-hand thumb; mapping MHD slurs to GP7 legato (not done, needs a decision, A46). Every round trip is alphaTab reading alphaTab's own file. One independent reader, MuseScore 4.7.8, opened all 13 fixtures (2026-12-09; results, MuseScore's reading limits and two confirmed export defects on percussion staves in `packages/music-engine/fixtures/export/gp7/README.md`); MuseScore is not Guitar Pro.
- **Open owner decision: rimshot on GM 40** (ADR-0002 A6; unchanged). *Source:* MHD `pitch: 40, drumTechnique: 'rimshot'` (electric snare, rim shot); a GP7 file's drum kit as alphaTab 1.9.0 writes it has `Electric Snare (hit)` (articulation 40) only, and alphaTab's one rim-shot articulation is 91, `Snare (rim shot)`, which sounds GM 38. *Today:* every path keeps GM 40 (Render Score, Playback MIDI, NoteEvents, GP7 file) and reports the lost technique once (`unsupported`/`warning`, `note.drumTechnique`, aspect `all`); re-import gives a plain 40 (`src/integration/percussion-paths.test.ts`). *Alternatives:* (a) keep this: the right instrument sounds and is written, the rim-shot mark is lost and reported; (b) map to 91: the rim-shot mark appears, but the sound and the written instrument change to the acoustic snare (38), a change of the music; (c) a custom articulation on key 40 with a rim-shot symbol: drawn with a mark and sounding 40 in the Render Score, but alphaTab's GP7 writer writes its fixed drum-kit template, so the file would still lose it, and the notation of the mark needs checking. *Recommendation:* (a) until a decision; (c) only if the drawn mark matters in the app, after a spike on how alphaTab draws a custom technique symbol.
- **Gap audit (2026-12-09, alphaTab 1.9.0).** Every known loss above is classified in `packages/music-engine/COVERAGE.md` (*GP7 export gap audit*) by where it comes from, with its evidence and what would close it. **No open MusicHub defect**: MusicHub writes everything alphaTab's public model can hold. alphaTab 1.9.0 limitations: tracks without strings (A45), slurs (A46), ending 32 (A47), grace durations and reshaped bends (`Gp7Exporter` clones the Score through `JsonConverter`, which runs `finish()` again, so a value restored on the export Score is replaced), tenuto with an accent (one `accentuated` value per note; GPIF's `<Accent>` bit set could hold both), fret count (always 24), left-hand finger 0 (no GPIF letter known to alphaTab). GP7 format limitations: mute and solo together, a staff transposition per staff. Owner decisions: half-open hi-hat on GM 42 (A12, decided), rim shot on GM 40 (A6, open), the RGB a track colour token exports as (not decided). Needs Guitar Pro: whether GPIF has an open-string finger, how Guitar Pro reads bends, flag 24 and a drum note's `Midi` property. Writing what alphaTab cannot would mean editing alphaTab's GPIF after it is written; that is an owner decision and is not done. Guard tests in `src/export/gp7.test.ts` fail when alphaTab 1.9.0's behaviour changes.
- **MIDI export:** see §4.5 (ADR-0002 Amendment 21, A50–A55, approved 2026-12-09). The GP7 export is unchanged by it.

### 4.5 MIDI export (`exportMidi`; Phase 1, ADR-0002 Amendment 21, A50–A55; approved; merged, PR #61)

```ts
exportMidi(input: unknown): MidiExportResult   // public, from @musichub/music-engine; no alphaTab or third-party types

type MidiExportResult =
  | { ok: true;  bytes: Uint8Array<ArrayBuffer>; format: 'midi'; diagnostics: Diagnostic[]; issues: ValidationIssue[] }
  | { ok: false; diagnostics: Diagnostic[] /* ≥ 1 error */; issues: ValidationIssue[] };
```

The contract was defined under the owner's task brief of 2026-12-09 and **approved by the owner on 2026-12-09** with two clarifications: the file uses the playback velocity, and channel exhaustion fails the export (ADR-0002 Amendment 21).

- **Pipeline** (`src/export/`): `validateDocument` → `midi-projection.ts` (music-model's `buildTimeline`, `buildNoteEvents` (A42), the A5 channel plan; builds MIDI tracks, no bytes) → `smf.ts` (MusicHub's own SMF 1.0 writer; MIDI only, no MHD) → `midi.ts` (public result). No browser, audio or PlaybackController dependency; no new library. alphaTab is reached only through NoteEvents, whose notes alphaTab 1.9.0's generator plays (A50).
- **File (A51):** Standard MIDI File format 1, division 960 = MHD PPQ (one MIDI tick per score tick). Track 0 is the conductor: title (track name), copyright, time and key signatures (concert key) where they change in played order, the tempo map (µs per quarter = `round(60 000 000 / bpm)`). Then one track per written MHD track in document order, named after it (both staves of a two-staff track together). End of Track at the end of the last played bar; a tempo change or pedal marking positioned at or after that end is not written (§3.5 *End of the score*). Text is UTF-8.
- **Timing (A51):** MHD playback order (repeats, endings, jumps expanded; MHD's order where alphaTab differs). File tick = `round(scoreTick + leadInTicks)` from the absolute tick, so rounding never accumulates; file tick 0 is the timeline's audio-time origin, the same origin as the Playback MIDI and NoteEvents (§3.5 *Grace notes*). A first bar that is not its nominal length (pickup, leading grace) is written with its own time signature (e.g. 1/4, 33/32) and the nominal one from the second played bar (a file representation only: the MHD time signature is unchanged); when no MIDI signature fits, the nominal one stays (reported).
- **Notes (A52):** NoteEvents: sounding keys (capo, tuning, harmonics; staff transposition not applied; percussion: the MHD GM key), alphaTab's onsets and lengths (ties joined; staccato, palm mute, dead notes, let ring, graces, trills and tremolo picking as alphaTab plays them). Velocity: the NoteEvent's, which is the velocity playback plays (alphaTab's beat dynamic, default *f*, with accent, heavy-accent, ghost and hammer-on adjustments), 1–127; `Note.velocity` is not used by playback and is not written (`playback-ignored`/warning, one diagnostic with every affected id; the one intentional difference from MHD's "default from dynamic" meaning). A key struck again on its channel ends the sounding note; two strikes at one tick merge; across tracks sharing a channel a note-off that meets a new note-on of its key moves one tick earlier (a one-tick note cannot: warning). Out-of-range keys are left out; notes under one tick last one tick. Each case is reported.
- **Channels and controllers (A53):** the A5 plan, primary channel only; percussion on channel 10 (zero-based 9), never a melodic track. The first track on a channel sets bank select (MSB, LSB), program, volume (CC 7) and pan (CC 10) at tick 0; a track that shares a channel (16+ melodic tracks with the same program and bank; every percussion track) sets nothing and is reported (warning if its mixer differs). No track is ever left out of a written file: a track that would need incompatible sharing (all 15 melodic channels in use and none with its program and bank; a percussion track whose program or bank differs from the first percussion track's) fails the export (`limit-exceeded`/error, `track.instrument`, one per track). A keyboard track whose pedal is on a shared channel is reported (`bar.sustainPedal`, warning: CC 64 also holds the other tracks on it). Mute and solo are not MIDI: every track is written (info). Sustain pedal: CC 64 on keyboard tracks with the A28 P5 whole-track OR rule (note lengths unchanged).
- **Order at one tick:** copyright (SMF 1.0: the first event of the first track), meta, bank MSB, bank LSB, program, volume/pan, note-offs, sustain, note-ons, then input order. Equal input gives equal bytes.
- **Limits:** only the delta between two events is limited (0x0FFFFFFF ticks, about 279 620 quarter notes); absolute ticks are not, so long expanded timelines are written (tested at 279 797 760 ticks). A gap longer than one delta fails the export (`export-failed`), never a wrong file. Tempo is stored in whole µs per quarter: each tempo segment differs from MHD's bpm by at most 0.5 µs per quarter note (relative ≤ 3.4 × 10⁻⁶).
- **One time origin:** the file has no correction of its own: its note-ons are at the Playback MIDI's note-on ticks (tested on `synthetic-finished`, the feature document and the guitar document). The first version's temporary compensation for a timeline lead-in defect (and its `beat.grace` info diagnostic) was removed on 2026-12-09 with the timeline fix (§3.5 *Grace notes*).- **Not written (A54), reported once per feature with the MHD ids:** bends, slides, vibrato, whammy (`unsupported`/warning: no pitch-bend events), fade-in (warning), crescendo/decrescendo (info: velocity follows dynamics, as in playback), lyrics (info). Notation-only data is not reported.
- **Failures (A55):** `invalid-document` (with the validation issues), `unsupported` (the timeline cannot order the document, or no NoteEvents), `limit-exceeded` (a track without a compatible MIDI channel), `export-failed` (a value MIDI cannot hold; never truncated). The input is never changed.
- **Fixtures:** `packages/music-engine/fixtures/export/midi/` (14 files and one failure, checked byte for byte; README with inventory, independent reader results and the owner's checklist).
- **Evidence:** `smf.test.ts` (bytes written out by hand from the SMF specification: VLQ boundaries, chunk lengths, meta lengths, End of Track, ordering, refused values), `midi.test.ts` (hand-worked expectations on a feature document: tempo and signatures in played order, pickup, channels and set-up, tie, retrigger, merge, dynamics, pedal, capo, harmonic, dead note, drums, compatible sharing, channel exhaustion and incompatible drum kits failing, losses, failures, immutability, determinism, long timelines; agreement with NoteEvents on all 29 Render Score inputs; the exported velocities equal the Playback Score MIDI's on all 29 inputs and on the feature document, `Note.velocity` reported), `midi-fixtures.test.ts`. Independent readers (local, not CI): Apple AudioToolbox reads all 14 fixtures exactly as intended, End of Track positions included, and rejects truncated, wrong-length and wrong-header files (`fixtures/export/midi/check/`); MuseScore 4.7.8 opens all 14 with the expected parts, measures, tempos and time signatures. **Not verified:** any DAW or other application, Windows or Linux MIDI readers, listening.
- **Follow-ups (not in this change):** a `/studio/local` download (owner decision 2026-12-09: a separate task); pitch bends (deferred).

## 5. Playback (`music-engine/playback`)

`PlaybackController` wraps the alphaTab API and exposes a framework-agnostic interface (implemented in Phase 1, merged, PR #37; contract types exported from `@musichub/music-engine`, `packages/music-engine/src/playback/controller-types.ts`; no alphaTab type in it):

```ts
interface PlaybackController {
  readonly clock: PlaybackClock;                // §5.1; one object across loads (a load is a seek to 0)
  readonly status: 'empty' | 'loading' | 'ready' | 'failed' | 'disposed'; // transport: clock.now().state
  readonly diagnostics: readonly Diagnostic[];  // Playback Score policy + mix conflicts
  readonly speed: number;                       // session playbackSpeed, 0.25–2
  load(doc: MhdDocument): Promise<PlaybackLoadResult>; // through the injected ScoreRenderer
  readonly audio: PlaybackAudioStatus;          // §5 *Audio start*: does the latest Play produce audio
  onAudioChange(listener: (status: PlaybackAudioStatus) => void): Unsubscribe;
  play(): boolean; pause(): void; stop(): void; seek(tick: number): boolean;
  setSpeed(speed: number): void;                // RangeError outside 0.25–2
  setTrackMix(trackId: string, change: { mute?; solo?; volume? }): TrackMixResult; // session override
  clearTrackMix(trackId: string): TrackMixResult;
  trackMix(trackId: string): TrackMixState | undefined;
  dispose(): void;
}
interface ScoreRenderer { render(request: { documentId; document: MhdDocument; score: RenderScoreHandle }): void | Promise<void> }
```

Not implemented (later work, not part of the Phase 1 controller PR): loops (`playbackRange`, `isLooping`), metronome and count-in volumes, pan, and an event API (`position`, `activeBeats`, `state`, `finished`): consumers poll `clock` in their own animation-frame loop.

- Settings: `player.playerMode = EnabledSynthesizer`, `player.outputMode = WebAudioAudioWorklets`, `player.soundFont = '/alphatab/soundfont/sonivox.sf2'`, cursor enabled, `enableSeekToClick` off in edit mode.
- **Mixer state has one owner:** the persisted mix is document data (`track.mixer`, changed via commands, undoable). Temporary overrides (practice hand mute, solo while listening) are session state in `PlaybackController` and are never saved. The effective mix = document mix ⊕ session overrides, pushed with `changeTrackMute/Solo/Volume`.
- **BPM:** tempo in the score is edited through commands (`masterBar.tempoChanges`). Playback speed (`playbackSpeed`, 0.25–2.0) is a session setting and does not change the document.
- **Autoplay policy:** the AudioContext starts only after a user gesture (first Play). Before that the UI shows "click to enable audio" (risk R17). *(Not built: `/studio/local` shows no such hint; alphaTab resumes its context on Play, and when no audio comes the audio-start state below reports it.)*
- SoundFont upgrade (better piano/guitar samples) is a separate task with **license review** (SF2 must be redistributable).

**PlaybackController implementation (Phase 1, merged, PR #37; owner decisions 1–3 of 2026-12-02, ADR-0002 A30–A32).** `createPlaybackController({ api, renderer, time })` in `packages/music-engine/src/playback/controller.ts` is internal: it takes the alphaTab API, so only music-engine can create it; the public browser entry is `createBrowserPlayback` (*Browser playback* below). It reuses `toAlphaTab`, `toPlaybackScore`, the `midiLoad` hook, the clock driver and `AudioAnchoredClock`, and implements none of them again.

- **Renderer boundary (A30).** The controller never renders. `load(doc)` builds the Render and the Playback Score and calls the injected `ScoreRenderer` with the document id, the document and the Render Score as an opaque `RenderScoreHandle`. The Phase 1 renderer (`allTracksRenderer`, internal) calls `api.renderScore(score, [-1])` (every track). A later render controller replaces it behind the same boundary. A renderer that throws or rejects fails the load (`render-failed`).
- **Lazy Playback MIDI (ADR-0008, Accepted 2026-12-10; branch `phase1/lazy-playback-midi`, not merged).** A load builds both Scores and renders, but the hook **defers** the Playback MIDI: it silences alphaTab's Render MIDI (`silenceMidiFile`: tempo changes, time signatures, metronome ticks, End of Track; no channel event, so nothing sounds and A8.3 holds), so the player has the document's time line. `ready` therefore means: rendered, the player has this document's time line, Play can be accepted — not that the Playback MIDI is loaded. The **first Play** returns true at once (`audio` `starting`), yields once (so `starting` can be painted), then calls alphaTab's public `loadMidiForScore()` (§2.5): alphaTab regenerates the Render MIDI and fires `midiLoad`, where the hook now builds the Playback MIDI and its pedal; when the player answers (`midiLoaded`), the controller skips alphaTab's own seek to 0 in the clock, restores the position (by time — `timePosition`, audited in §2.5 — from the clock, or by tick for a seek the player has not confirmed yet; alphaTab reports ticks back through ms, so a reported tick would drift), applies speed and channel settings as after every load, and starts the player (the audio-start deadline runs from there). It runs through `lazy-slot.ts`: concurrent Plays share one preparation, a later Play reuses it (synchronous, as before), and every MIDI load the controller did not request for Play — a new document, an edit, alphaTab's own reload — invalidates it (a running preparation settles `stale` and never starts the player). **Failures** (owner decision 2026-12-10): a Playback MIDI that cannot be built (the hook silences the file, diagnostic `playback-failed`, feature `playback.midi`) or that the player cannot load (`player-failed`, feature `player.midi`) fails that Play only: `audio` `failed`, the document stays `ready`, nothing is cached, the next Play tries again. Pause, Stop, a new document or `dispose` during the preparation cancel the start (Stop also sets the position to 0). **Seek, speed, mix before the first Play** act on the player at once, as before (the silenced MIDI keeps the time line and the channels); a seek while the Playback MIDI loads sets where the player continues. **Clock score end:** unchanged source — the driver takes it from every `midiLoaded`; the silenced file ends at the same tick as the Playback MIDI and at the same ms up to alphaTab's per-event summation order (≤ 10⁻⁹ ms; 42 of 45 S5 scenarios bit-identical; `score-end.test.ts`); the timeline is not used because for a D1 document (A10 deferred) alphaTab's player ends elsewhere. *Cost:* `loadMidiForScore` also regenerates alphaTab's Render MIDI at the first Play (≈ 120 ms on 300 × 8 in Node), the price of not loading MIDI into the player outside alphaTab's own path. MIDI and GP7 export never use the slot or the player (§4.5, A44).
- **Load lifecycle** (alphaTab 1.9.0 order, verified in its source; in a browser the player events arrive later from the worker or audio worklet, in the same order): `renderScore` → `midiLoad` (synchronous: the hook silences the MIDI, ADR-0008; the controller counts the load, starts a fresh clock and driver, emits `onSeek(0)` and commits the document's settings) → `loadMidiFile` stops the player → `midiLoaded` (the speed and the channel settings are applied) → `readyForPlayback` (alphaTab sets Render volumes, the hook restores the Playback volumes and the controller re-applies its settings) → the Render transposition pitches → the hook's microtask restores the Playback pitches and volumes and the controller re-applies its settings again. `load` resolves `{ ok: true }` when the load's `midiLoaded` has arrived and the player is ready. Failures resolve, never reject: `invalid-document` (nothing is rendered or changed), `render-failed`, `playback-failed` (MIDI for a Score this load did not build: the hook emptied it; since ADR-0008 never a Playback MIDI generation failure), `superseded` (a later `load`), `disposed`. A load whose renderer never renders stays `loading` until superseded or disposed (no timeout).
- **Stale events.** Every `midiLoad` is answered by one `midiLoaded`; player events while a later load's `midiLoaded` is outstanding belong to an earlier MIDI or to the stop of the new load, and the new load's clock driver refuses them (`accept`). Each MIDI load gets a new `AudioAnchoredClock`, so no anchor, rate or end of an earlier score survives; the public `clock` object stays the same.
- **Transport.** `play()` returns false while loading, failed, empty, disposed or when alphaTab's `play()` refuses (player not ready); the first Play of a document is accepted and prepared asynchronously (*Lazy Playback MIDI* above), so a refusal there is reported through `audio` `failed`. `pause()`, `stop()` delegate (alphaTab moves to the beat start on pause and to 0 on stop; the clock follows its seek events). `seek(tick)` sets `api.tickPosition` (the Render Score's API ticks). `setSpeed` sets `api.playbackSpeed`; the clock gets speed and tick rate from the events (§5.1 *Clock driver*), never from this value.
- **Settings across loads (A31).** Keyed by the MHD document id (`MhdDocument.id`), never object identity or content: the same id keeps the session overrides (mute, solo, volume per MHD track id) and the speed; overrides of tracks no longer in the document are dropped (a track that returns gets the document's values); another id clears the overrides and sets the speed to 1. The settings change when the load's MIDI reaches the player (`midiLoad`); a load that fails before that keeps them. The first load counts as another document.
- **Channel settings after every MIDI load and every change (A31).** alphaTab 1.9.0 keeps channel mute and solo across MIDI loads and its `resetChannelStates` also clears transposition pitches. The controller calls `resetChannelStates`, lets the hook re-apply the Playback pitches and volumes (`applyChannelState`), then sets mute, solo and volume of every channel in use, so no channel state of a removed track or another document remains.
- **Shared channels (A32, P3, P4).** Effective track mix = session override, otherwise the document mix (volume: the Playback Score's rounded `playbackInfo.volume / 16` for the document, an override as given). Order: the Playback Score's track order, which is the MHD document order of the tracks with a playback channel (the `ChannelPlan.tracks` array). On a shared channel the last of its tracks in that order decides mute, solo and volume (volume as before, `channelVolumes`). Conflicting mute or solo values among the sharers give one `engine-policy`/warning diagnostic per setting and sharer group (aspect `playback`, feature `track.mixer.mute` or `track.mixer.solo`, the sharers' ids in that order). A session change (`setTrackMix`, `clearTrackMix`) applies to the track and every channel sharer (`channelSharers`, P4), so it creates no conflict. An excluded track keeps its session override but causes no channel operation (`excluded`); an unknown id changes nothing (`unknown`).
- **Dispose** detaches the hook, the driver and every listener, resolves a pending load as `disposed`, leaves a stopped clock at 0 and does not destroy the alphaTab API. Idempotent.
- **Evidence and its limits.** `controller.test.ts` (a fake alphaTab API whose MIDI comes from alphaTab's real generator; the worker's answers delivered by the test) and `controller-offline.test.ts` (alphaTab's AlphaSynth on the offline output, with the API's load order reproduced in `offlineApi`: the Playback MIDI of PR 4c reaches the player unchanged for pedal, brush and repeat documents; the clock follows the player through a speed change to the end and the stop reset; pause holds it; mute, solo and volume change the synthesized energy; switching documents leaves no channel muted; an emptied MIDI plays nothing and holds the clock at 0). **Not verified:** the real `AlphaTabApi` (drawing, worker and audio-worklet messaging and timing, its pause handler), any browser (Chromium, WebKit, Safari, Firefox), listening (A18), loops, count-in, metronome, backing tracks and sync points, `exportAudio`, Render Scores with a tick shift through the controller (the offline stand-in applies none; the hook's tick-shift handling is tested on its own in `hook.test.ts`).

**Browser playback (Phase 1, merged, PR #42; owner decisions O1–O4 of 2026-12-03, ADR-0004 Addendum 4).** The public browser entry of music-engine:

```ts
function createBrowserPlayback(options: {
  container: HTMLElement;
  assetBaseUrl: string;
  notation?: { ink: string; inkMuted: string; staffLine: string }; // #RRGGBB each
}): {
  readonly controller: PlaybackController;
  dispose(): void;
};
```

- **What it creates.** One `AlphaTabApi` in `container` with the ADR-0004 settings, every URL under `assetBaseUrl` (a missing trailing slash is added): `core.scriptFile` = `<base>alphaTab.mjs`, `core.fontDirectory` = `<base>font/`, `core.useWorkers` = true, `player.playerMode` = `EnabledSynthesizer`, `player.outputMode` = `WebAudioAudioWorklets`, `player.soundFont` = `<base>soundfont/sonivox.sf2`, cursor enabled. Over it the existing `createPlaybackController` with the Phase 1 `allTracksRenderer` and `performance.now()` as its time source: the Render and the Playback Score stay separate and the `midiLoad` hook is unchanged. The web app serves the assets at `/alphatab/1.9.0/`.
- **alphaTab 1.9.0 in the browser (verified in its dist).** The page bundle (Turbopack) starts the render workers (`new Worker(new URL('./alphaTab.worker.mjs', import.meta.url))`), also when alphaTab is imported through this workspace package; the audio worklet is not bundled and loads `core.scriptFile` (`alphaTab.mjs`, which imports `alphaTab.core.mjs` next to it); the font is loaded from `core.fontDirectory` (`Bravura.woff2`, `.woff`, `.otf` by default) and the SoundFont from `player.soundFont`.
- **Lifecycle.** Browser only: create it after the container is mounted. An empty `assetBaseUrl` throws a `TypeError` before anything is created; a throwing `AlphaTabApi` constructor leaves nothing behind; a failing controller setup destroys the API it created, then rethrows. `dispose()` disposes the controller (pending load resolves `disposed`, listeners detached) and always calls `api.destroy()`, also when the controller's disposal throws; the first failure is rethrown once; later calls do nothing. The container stays the caller's.
- **Notation colours (owner decisions Q1–Q4, 2026-12-03; merged, PR #48).** The optional `notation` (type `NotationColors`) is applied once, when the `AlphaTabApi` is created, through `display.resources`: `staffLineColor` = `staffLine` (and with it the attribution, PROJECT_SPEC.md §7: global setting only, never per-bar `BarStyle`); `barSeparatorColor`, `mainGlyphColor`, `scoreInfoColor` = `ink`; `secondaryGlyphColor`, `barNumberColor` = `inkMuted` (all six colour resources of alphaTab 1.9.0). All three values are required and must be `#RRGGBB`; a missing or invalid value throws a `TypeError` before anything is created, like an empty `assetBaseUrl`. Without `notation`, alphaTab's default colours apply as before. The caller supplies the values (the web app passes the light notation tokens); music-engine does not depend on `@musichub/design-tokens`. There is no runtime re-theming (no `applyTheme` method); fonts are not configured. Evidence: unit tests of the mapping, the settings and the validation; Playwright Chromium and WebKit read the colours alphaTab writes into its SVG (only the three notation colours, the attribution in `staffLine` at ≥ 3:1 on the paper, identical in both app themes).
- **Page scrolling (merged, PR #55).** alphaTab 1.9.0's default scroll handler (`ScrollMode.Continuous`) is also called when the player is not playing: after every render (`_onPostRenderFinished` updates the cursor with `shouldScroll`) and from `scrollToCursor()` on a pause or load. After a score loaded it therefore smooth-scrolled the page to the first system (about 50 px in `/studio/local`), so a click right after loading could press one element and release on another and be lost. `createAlphaTabApi` sets alphaTab's public `customScrollHandler` (since 1.8) to `LoadStableScrollHandler` (`src/browser/scroll-handler.ts`): while the player plays it follows the cursor exactly like the default (the system's top to `scrollOffsetY` at `scrollSpeed`, once per system); after a render while not playing (a load) it never scrolls, and a system at least partly in the window counts as shown (Play moves the page at the next system; a system out of the window is scrolled to when Play starts); `forceScrollTo` (a pause, `scrollToCursor()`) scrolls only when the cursor's system is entirely out of the window, and a system it finds in the window counts as shown too (compatibility hardening, local: alphaTab calls it after a load before or after the post-render update; in Firefox it often came after, reset the handler, and Play then scrolled the first system to the top, found by the first Firefox e2e run). A "fully visible" rule was tried first and failed under load: the first system near the bottom of the window is borderline, and the render can finish before the page layout above the score has settled. Manual scrolling is never touched; `ScrollMode.Off` disables it; a horizontal layout (not used) keeps the default rule. It assumes alphaTab's default scroll element, the document. Evidence: Node tests with a fake API (both call orders) and `apps/web/e2e/studio-local-scroll.spec.ts` in Playwright's Chromium, Firefox (159.0, revision 1572; a permanent project and installed in the CI e2e job, local runs only until CI has run) and WebKit. Remaining: while playing, each new system still smooth-scrolls the page, so a click during that scroll can still miss; containing the scrolling in the score area would change the layout and is not decided.
- **Public surface.** `createBrowserPlayback` and the types `BrowserPlayback`, `BrowserPlaybackOptions`, `NotationColors`; their declarations name no alphaTab type, so consumers compile without alphaTab. `toAlphaTab`, `allTracksRenderer`, `createPlaybackController` and the settings helper stay internal. music-engine's TypeScript configuration includes the DOM library for this entry.
- **Assets (O3, O4).** `musichub-copy-alphatab-assets <out-dir>` (bin of this package, `scripts/copy-alphatab-assets.mjs`) resolves the pinned alphaTab from music-engine and copies exactly `alphaTab.mjs`, `alphaTab.core.mjs`, `font/Bravura.woff2`, `font/Bravura.woff`, `font/Bravura.otf`, `font/Bravura-OFL.txt`, `soundfont/sonivox.sf2` and `soundfont/LICENSE` from alphaTab's `dist`, and alphaTab's `LICENSE` and `LICENSE.header` from its package root (owner decision N1, merged, PR #44; ADR-0004 Addendum 5), into `<out-dir>/1.9.0/`, replacing that directory. It fails before writing when a file is missing (a licence file included) or another alphaTab version is installed. The app needs no alphaTab dependency of its own.
- **Evidence and its limits.** `src/browser/create-browser-playback.test.ts` (fake API: settings, creation, import of `mx09-multiple-parts.musicxml` → load of every track → ready, transport, disposal, failure cleanup, public declarations) and `copy-alphatab-assets.test.ts` (exact files, byte equality, repeatability, missing files, version, the paths the settings use). In a browser: `apps/web/e2e/studio-local.spec.ts` on a production build in Playwright Chromium, Firefox and WebKit (import, SVG with both track names, ready, play → `waiting`/`playing`, pause → `paused`, stop → `stopped`, no page or console errors; on the 24 s fixture: play → `playing` with an advancing position and cursor (`e2e/support/playback-progress.ts`), pause holds the position, play resumes and advances, stop resets). **Finding:** after Stop the clock reads one audio output buffer past the start (observed ≈ 10.7 ms in Chromium), because alphaTab 1.9.0 still reports that buffer as played and the clock follows its player (§5.1); not changed here. **Not verified:** Safari (Playwright WebKit is not Safari), Firefox, audible output and listening (A18), the alphaTab attribution on a score of more than 10 bars, `/legal/notices`.
- **Audio output in headless Linux browsers (compatibility hardening, local).** Playwright's Firefox 159.0 (revision 1572) on Linux without a sound server never starts an `AudioContext`: it is created `suspended`, and `resume()` never settles, also inside a real user click, so alphaTab renders no audio, its player reports no position and the clock stays `waiting` (Play is accepted, nothing plays). Shown on a blank page without MusicHub code in Microsoft's `mcr.microsoft.com/playwright:v1.65.1-noble` image (Linux x86-64), where Chromium and WebKit run; it caused the three Firefox failures of the first CI run. A PulseAudio null sink (a silent output device) makes the context run; the CI e2e job starts one before the browser tests (`.github/workflows/ci.yml`). Real users have an audio output; the app code is unchanged. The e2e playback tests now require the clock to reach `playing`, the position to pass 0 and the cursor to move (`apps/web/e2e/support/playback-progress.ts`); the earlier `waiting`/`playing` check could not tell started playback from silence. A browser or device with no audio output still shows Play as accepted and stays `waiting`; *since the audio-start work (below) the controller reports it (`stalled`, `audio-not-started`) and `/studio/local` shows a warning.*

- **Audio start (merged, PR #58).** Whether the latest Play produces audio, in the controller (`controller.audio`, `onAudioChange`); the transport state stays the clock's (one source), and nothing in the app keeps a second copy.
  - *Lifecycle (alphaTab 1.9.0, read in its source):* the API's synth output creates the `AudioContext` when the API is created (`open()`; Firefox and Safari create it `suspended`). `play()` → alphaTab `output.activate()` → `context.resume()` (a rejection is only logged; a promise that never settles is not noticed) → the audio worklet is created asynchronously (a failure is only logged) → the worker plays and sends the Playing state → **only when samples are played** do positions arrive. The clock is `waiting` from Play to the first position, then `playing`.
  - *What can be detected:* alphaTab's public API exposes neither the `AudioContext`, its state nor the result of `resume()`. The evidence is its audio positions. A suspended or blocked context and a browser without a usable audio output therefore look the same (no positions) and are **not told apart**; a running context alone is not taken as proof of sound, and a missing device is never claimed. Physical audibility (speakers, volume) is not detectable.
  - *States* (`PlaybackAudioState`): `idle` (no Play since the last load, Pause or Stop; also after the score ends) → `starting` (Play accepted, no audio yet) → `running` (positions arrive) | `stalled` (no audio within `AUDIO_START_TIMEOUT_MS` = 5 s after Play: `audio-not-started`; or none for `AUDIO_STALL_MS` = 2 s while running, checked every 0.5 s: `audio-interrupted`, e.g. a closed or interrupted context) | `failed` (alphaTab refused the Play: `player-failed`). A stalled attempt returns to `running` by itself when audio comes (e.g. the context resumes after a click); no retry is made on the user's behalf. The time values are adapter policy chosen from measurements (first positions after 0.4–1.6 s in Playwright's Chromium, WebKit and Firefox with a null sink), not an owner decision; they are constants in `controller.ts`.
  - *Attempts:* each accepted Play is a numbered attempt (`audio.attempt`). Play while `starting` or `running` does not call alphaTab again (no second attempt, no second context: the context is alphaTab's single one); Play while `stalled` starts a new attempt (alphaTab resumes its context once more: the user's retry); a refused Play is `failed` and a later Play recovers. Pause, Stop, a new MIDI load (a new document) and `dispose()` end the attempt at once; a Pause or Stop state still on its way from before a Play does not end the new attempt (only after its Playing state or first position), and timers and events of an older attempt change nothing.
  - *Player preparation:* alphaTab's `soundFontLoadFailed` and `midiLoadFailed` (public `IAlphaSynth` events) fail the pending load with `reason: 'player-failed'` and a `player-failed` diagnostic (`feature` `player.soundFont` or `player.midi`); before, a failed SoundFont left `load()` pending for ever. A SoundFont failure lasts for the life of the API (later loads fail at once). A `midiLoadFailed` counts as that load's answer (alphaTab sends it instead of `midiLoaded`).
  - *Diagnostics:* `audio-not-started`, `audio-interrupted`, `player-failed`; severity `error`, aspect `playback`, no MHD ids, fixed English `detail` (never browser or engine error text). The app chooses its own wording from the code.
  - *Not done:* the clock keeps its §5.1 semantics: after an interruption its reading still extrapolates (the controller reports `stalled`; the Studio stops saying "Playing"); holding the clock on an interruption would change the `PlaybackClock` contract (ADR-0004 Addendum 2) and needs a decision. Worklet and `resume()` failures are not reported as their own cause (alphaTab only logs them); they show as `audio-not-started`. Output-device changes are not tracked.
  - *Evidence:* `controller.test.ts` (*audio start*, *the player cannot be prepared*: deterministic timers on the fake page time; success, stall and recovery, interruption and recovery, refused Play and recovery, Play repeated while starting or stalled, Pause, Stop, a new document and `dispose()` while starting, a stale Pause state, the end of the score, SoundFont and MIDI failures). Browser: `apps/web/e2e/studio-local-audio.spec.ts` in Playwright's Chromium, Firefox and WebKit (an AudioContext held suspended with a `resume()` that never settles, then allowed: the warning after the deadline, no "Playing", recovery with real clock and cursor progress, Pause, Play, Stop; a SoundFont 404; a browser without Web Audio). No Safari, no Firefox release, no physical output device checked by ear.

### 5.1 Playback clock (audio-anchored)

`music-engine` implements `PlaybackClock` (contract in `music-model`, §3.6):

- **Anchor = audio engine time.** Each `playerPositionChanged` event (`currentTime`, `currentTick`, `modifiedTempo`, `isSeek`) is produced by alphaTab's synth as samples are played. It is stored as an anchor `(scoreMs, perfNow)`.
- **Between anchors:** `now().ms = anchor.scoreMs + (performance.now() - anchor.perfNow) × speed − outputLatency + calibrationOffset`. `outputLatency` is not available from alphaTab (no AudioContext access) and is estimated per browser/device plus the user's calibration.
- **Drift control:** when a new anchor differs from the extrapolated value by < 30 ms, slew smoothly (no visual jump); when larger or `isSeek`, snap and emit `onSeek`.
- Clock state is never React state. Consumers poll `now()` in their own `requestAnimationFrame` loop.
- The event frequency and jitter of `playerPositionChanged` are undocumented → spike S6 (PIANO_VISUALIZER §5).
- *S6 finding (alphaTab 1.9.0, [report](docs/spikes/s6-audio-clock-accuracy.md) §7.3):* `currentTime` is elapsed playback time and does not include `playbackSpeed`; `currentTick` does. Provisional recommendation (S6 report §9.2, not a decision): take the score-time anchor from `currentTick` (or `currentTime × speed` from the playback start), not from `currentTime` directly; to be confirmed in Phase 1. S6 measured alphaTab event timing against the browser's audio-frame clock only, not the audio output (no loopback); the rest of this section is unchanged and the S6 criterion in §10 is not verified. *Superseded on 2026-11-25 by the accepted policy below (ADR-0004 Addendum 2): score time is anchored on `currentTime × playbackSpeed` (continuous across speed changes, because alphaTab rescales `currentTime` and emits a seek); `currentTick` is tracked separately.*
- Consumers: cursor overlay, Piano Visualizer, Piano Roll playhead, practice-core.

**Implementation (Phase 1, merged, PR #36; ADR-0004 Addendum 2 and Addendum 3).** `AudioAnchoredClock` in `packages/music-engine/src/playback/clock.ts` implements the contract of §3.6. It is internal (not exported from the package entry point), imports no alphaTab and reads time only from an injected time source; there is no `PlaybackController` yet, so nothing feeds it from a real player.

- **Inputs** (from the future controller): `position({ currentTime, currentTick, isSeek, speed })` for each `playerPositionChanged`, `setTransport('playing' | 'paused' | 'stopped')` for `playerStateChanged`, `setTickRate(ticksPerSecond | null)` and `setScoreEnd({ ms, tick } | null)`. `positionUpdateIntervalMs('webkit' | 'other')` returns 0 or 10; detecting the engine is the caller's job.
- **Score time** follows the accepted policy below: anchor `currentTime × speed`; interpolation at the speed; a correction under 30 ms (playback time) slewed at 10 % of elapsed playback time, 30 ms or more snapped; holding after play, resume or a seek until the first position, which is applied directly; clamped at the score end.
- **Tick (owner decision 2026-12-02, Option B, ADR-0004 Addendum 3).** The tick anchor is the event's `currentTick`, never derived from time. Between positions, while playing, it advances by an **effective tick rate supplied by the caller** in score ticks per second of page time at the current playback speed (the caller works it out from the tempo map and the speed; the clock never multiplies it by the speed). Without a valid rate (none, `null`, or anything but a finite positive number) the tick holds at its anchor: the clock never guesses a tempo. Every accepted position resets the tick origin to its `currentTick` (the tick is not slewed); a rate change re-anchors at the current tick first, so it causes no jump. **The caller owns the rate (owner decision 2026-12-02):** a speed change is a seek that re-anchors the clock and holds until the next valid position; the clock keeps the existing rate, never clears it and never infers one from the speed, the tempo or missing tempo-map data. After a speed change or across a tempo change the caller must supply the new effective `ticksPerSecond`, already at the current speed (the clock does not multiply it by the speed). Until it does, the tick extrapolates at the old rate between positions, and each new position corrects it. The tick is clamped at the score end's tick.
- **Events.** Positions are rejected when invalid (non-finite values, speed ≤ 0), when their page time is earlier than the last accepted position's (out of order), when they are not a seek but are earlier in score time (`currentTime × speed`) than the last accepted position (stale: only a seek moves the position back; the tick is not compared, because alphaTab derives it from the time and its end-of-score clamp legitimately reports a tick one lower at the same time, `endTick + 1` at exactly `endTime`, then `endTick`), and when all four fields equal the last accepted position (duplicate). A rejected position changes nothing.
- **`onSeek`** fires with the new `ms` for an explicit seek (including a loop restart, a speed change and alphaTab's pause and stop resets) and for a snapped correction; not for a slewed correction or the first position after waiting.
- **Evidence and its limits.** `clock.test.ts` (Node, a fake time source): the 17 S6 lifecycle scenarios with the spike's inputs and values (the spike's research "plain snap" scenario checked under the accepted policy, its tick scenario under Option B), exact interpolation arithmetic, the rate rules above, the thresholds at and around 30 ms in playback time, event ordering, the contract. It tests the clock's rules only: no browser, no real `AlphaTabApi`, no audio output. Real Safari, Firefox, Chromium behaviour, physical audio timing, output latency and calibration (Phase 2) are **not verified**, nor whether the caller's tick rate matches alphaTab's tick timeline.

**Clock driver (Phase 1, merged, PR #37).** `driveClock(api, clock)` in `packages/music-engine/src/playback/clock-driver.ts` (internal, not exported) feeds the clock from alphaTab's `playerStateChanged`, `playerPositionChanged` and `midiLoaded` events; the future `PlaybackController` attaches it.

- **Transport:** `PlayerState.Playing` → `playing`; paused with `stopped` → `stopped`; otherwise `paused`.
- **Speed and tick rate from the event itself:** speed = `modifiedTempo / originalTempo` (alphaTab computes its own cursor speed this way; without sync points `modifiedTempo` is the tempo at the position × `playbackSpeed`), effective tick rate = `modifiedTempo × PPQ / 60` ticks per second. The driver never reads `api.playbackSpeed`, which would tag events produced before a speed change with the new speed. This is how the controller side meets the caller's duty of ADR-0004 Addendum 3; a tempo change between two events reaches the clock with the next event. An event whose tempos give no positive speed is rejected by the clock as invalid.
- **Score end:** from `midiLoaded`, `endTime × speed` (score ms) and `endTick`; an unusable value removes the clamp instead of guessing one. An emptied MIDI (the hook failed closed) gives end 0, so the clock holds at 0.
- **Ticks** are alphaTab API ticks (the Render Score's tick shift removed by the API), the cursor's tick axis.
- **Lifecycle:** attach before playback (as the hook: only later events are seen); `detach()` is idempotent and removes every listener.
- **Evidence:** `clock-driver.test.ts`: fake events for the rules above, and alphaTab's own AlphaSynth on the offline output, stepped by the test, through a tempo change (120 → 60 bpm) and a speed change (1 → 2): within one tempo the clock's prediction before each event is under one tick from the event's `currentTick` and equal in score ms; the speed change is continuous; no event is rejected; the reading never passes the score end. A test-harness note: the fake page time advances before alphaTab is told a chunk was played, as a browser receives the event after the audio. **Not verified:** the real `AlphaTabApi` (its worker or audio-worklet messaging and event timing), any browser, sync points and backing tracks (where `modifiedTempo / originalTempo` is not the speed), one-time MIDI previews (`playNote`, `playBeat`).

**Accepted S6 clock policy (owner decision 2026-11-25, ADR-0004 Addendum 2).** This is the behaviour Phase 1 implements in `music-engine` and verifies there. The S6 research model (`spikes/s6-audio-clock/src/clock.ts`) is not production code.

- **Anchors.** Every `playerPositionChanged` event is an anchor `(scoreMs, perfNow)` with `scoreMs = currentTime × playbackSpeed` (milliseconds on alphaTab's timeline, speed 1). `currentTick` is kept as a separate anchor: alphaTab computes it as `floor((currentTime × speed − tempoChange.time) / msPerTick) + tempoChange.ticks + 1` (an integer, truncated, offset by one tick), and ticks ↔ time needs the tempo map. The two anchors are not interchangeable.
- **Interpolation.** While playing and after a valid anchor: `scoreMs(t) = anchor.scoreMs + (t − anchor.perfNow) × playbackSpeed` (+ the remaining slew offset), clamped to the end of the score. The `− outputLatency + calibrationOffset` terms above stay a Phase 2 calibration topic.
- **Corrections.** A new anchor that differs from the displayed value by less than **30 ms** (playback time) is **slewed**: the display stays continuous and the difference is absorbed at **10 %** of elapsed playback time. A difference of **30 ms or more snaps** immediately. This replaces the "< 30 ms slew, larger snap" rule above with its now-defined slew rate; the threshold is unchanged.
- **Update interval.** `positionUpdateIntervalInMilliseconds = 0` for WebKit/Safari; `10` (alphaTab's default) for Chromium and other browsers. alphaTab reads the value when the audio worklet is created at `play()`, so it applies from the next playback start.
- **Before the first anchor.** After play, resume or any seek the clock **holds** its position and does not extrapolate until the first valid main-playback anchor arrives. alphaTab emits no position events during a count-in.
- **Lifecycle** (alphaTab 1.9.0): an `isSeek` event snaps the clock and starts a new wait for an anchor. Pause freezes the clock, and alphaTab then resets the position to the start of the current beat (a backward seek). Stop freezes it, and alphaTab resets it to the playback-range start or 0. Loop: `finished`, then a seek to the range start. A speed change is a seek with rescaled `currentTime`, so the score time stays continuous. The end of the score is clamped. Out-of-order events are rejected and exact duplicates ignored.
- **User-visible consequences** (from the historical runs): a wait of **139–345 ms** between the play state and the first anchor, during which the position holds; occasional **snaps of 30 ms or more**, including one of about **300 ms** during the recorded WebKit stall; on pause, a **backward jump to the beginning of the current beat** (alphaTab behaviour); otherwise smooth catch-up of corrections below 30 ms.
- **Evidence and its limits.** The offline replay of the 18 historical S6 runs ([REPLAY.md](spikes/s6-audio-clock/REPLAY.md)) measured the clock error at animation frames against each run's fitted audio-frame timeline (worst WebKit p99 at interval 0: 9.54 ms; three runs). 17 synthetic lifecycle tests (`spikes/s6-audio-clock/src/clock.test.ts`) cover count-in, first anchor, interpolation, slew, snap at and above the threshold, seek, speed change, pause and its reset, resume, stop, end clamping, loop, missing or delayed events, out-of-order and duplicate events. They test the model's rules, not browser behaviour. Not verified: physical audio-output accuracy (no loopback), real Safari, Firefox, mobile and other hardware, the CPU and message cost of interval 0, speed changes, pauses, loops and count-in in recorded data, and output latency (Phase 2 calibration).

### 5.2 Playback-score variants

Because alphaTab mutes only whole Tracks and appears not to play sustain pedals, `toAlphaTab(..., { purpose: 'playback' })` may build a playback Score that differs from the render Score. It is rendered nowhere; it is loaded into the player only. Whether alphaTab can play a Score different from the rendered one is spike S7. If it cannot, the variant is used for rendering as well, in practice mode only.

| Variant | When | Transformation |
|---|---|---|
| Hand split | Practice mode with one hand muted | Each keyboard staff becomes its own alphaTab Track with its own MIDI channel, so the hand can be muted with `changeTrackMute` |
| Pedal | A keyboard staff has `sustainPedal` and S7 confirms no pedal playback | Notes under a pedal are lengthened until pedal-up (playback only; notation untouched). *PR 4c (owner decision P5, ADR-0002 A28):* the note-offs are moved in the replacement Playback MIDI (keyboard staves only; MHD durations and the Render Score unchanged). The placement of moved note-offs (directly before the re-strike of rule 3, otherwise before the first later event or note-on at their tick, ties in target-tick then original order) is computed in one linear pass (S3 audit §12). CC64 events were considered and rejected: alphaTab 1.9.0's synthesizer ignores controller 64. |
| Implicit repeat start | A `repeatEnd` without its own `repeatStart` after an earlier repeat (§3.3 invariant 7, ADR-0002 A10) | `repeatStart` set on the bar after the previous repeat end (Playback Score only). *Deferred (ADR-0002 A29): it would desynchronize the Render Score's cursor lookup; not implemented.* |

S7 answered the first question (A7: not natively, through the `midiLoad` hook). The pedal and hand-split variants are untested; by owner decision 2026‑11‑25 (ADR-0002 A18) Phase 1 checks audibly whether alphaTab plays the sustain pedal and implements the pedal variant if it does not, and Phase 2 builds the hand-split variant and verifies one-hand practice audibly.

## 6. Render controller & edit loop

```
editor-core command ─▶ new immutable MHD (structural sharing)
     ─▶ RenderScheduler (coalesce per animation frame, min 50 ms between renders while typing)
     ─▶ toAlphaTab(doc, visibleTrackIds) ─▶ score.finish() ─▶ api.renderScore(score, trackIndexes)
     ─▶ renderFinished ─▶ rebuild hit-test index from boundsLookup ─▶ redraw caret/selection overlay
```

- Only visible tracks are passed in `trackIndexes`.
- Playback across re-render: a new Score triggers `loadMidiForScore()`, which **stops playback** (verified in source). Therefore an edit during playback stops playback. The controller stores `tickPosition` before rendering and restores it after `midiLoaded`. Auto-resume is off by default. Re-render latency including MIDI regeneration is measured in S3. The S3 acceptance interval (edit command received → first painted frame showing the edit, p95 < 150 ms on 300 × 8) and the separate MIDI-readiness metric are defined in ADR-0002 A9.
- Fallbacks if spike S3 shows unacceptable latency on 300-bar scores: (1) `Horizontal` layout in edit mode, (2) render window of N bars around caret using `display.startBar`/`barCount`, (3) render edited track only. Selecting one is governed by the fallback policy of ADR-0002 A9; none is selected (S3's historical measurements put all three above 150 ms on 300 × 8).
- **S3 disposition** (owner decision 2026‑11‑25, ADR-0002 A16): the S3 gap is placed in Phase 3 (Editor). There, with the real `editor-core` and RenderScheduler, the edit loop is measured under the unchanged A9 on the 300 × 8 reference document; MIDI readiness and playback-position restoration are reported separately from the 150 ms interval. S3 closes only through an A9 pass or an A9-compliant fallback that the owner explicitly selects and accepts.
- **Phase 1 architecture constraint** (ADR-0002 A16): Phase 1's `toAlphaTab`, render-controller and Playback Score architecture must not preclude a partial Render Score, off-main-thread conversion, or MIDI regeneration on play. These are options to keep feasible for the Phase 3 evaluation, not approved or measured optimisations; Phase 1 does not implement them.
- **Phase 1 S3 audit** (2026-12-10, `docs/audits/2026-12-10-s3-edit-loop-latency.md`; Node only, not A9): on `performanceDocument(300)` the load path a single-note edit triggers (`toAlphaTab`, `toPlaybackScore`, alphaTab's MIDI, the `midiLoad` hook) takes ≈ 3.1 s median on the S3 spike's machine, ≈ 83 % of it the hook's sustain-pedal step (`applyPedal`, quadratic in moved note-offs × MIDI events); `validateDocument` runs three times per load; above ≈ 121 k MIDI events `applyPedal` overflows the call stack and the hook fails closed (A8.3). *Fixed (merged, PR #65; audit §12):* a linear `applyPedal` with the same placement, no spread write-back; 300 × 8 single-note edit ≈ 0.69 s median from edit to `load()` resolved in Node (was ≈ 3.1 s), 400 and 600 bars load. *One validation per load* (merged, PR #66; audit §13): conversion ≈ 419 → 250 ms and conversion-to-loaded-synth ≈ 781 → 622 ms on 300 × 8 (same-process A/B); two Score builds remain by necessity; the two MIDI generations (≈ 350 ms) are now the largest load cost (O4). *O4* (audit §14–§15, ADR-0008 **Accepted**, branch `phase1/lazy-playback-midi`, not merged): the hook's Playback MIDI is deferred to the first Play (§5 *Lazy Playback MIDI*); integrated controller in Node, 300 × 8: `load()` ≈ 640 → 365 ms median, first Play ≈ 315 ms (Playback MIDI and pedal ≈ 185, alphaTab's Render MIDI again ≈ 115, player load ≈ 10), later Plays unchanged; 600 bars ≈ 1360 → 750 ms. Candidates (linear `applyPedal`, single validation, the A16 options) and fallback alternatives are listed for owner decisions; none is implemented or selected.
- Rendering errors (`error` event) are caught, reported to Sentry with document hash, and the last good render stays visible.

## 7. Editing (`editor-core`)

- All mutations are **commands**: `{ type, payload } → (doc) => { doc', inverse }`. Pure, serialisable, unit-tested. Undo/redo stacks hold inverses; command log also used for local draft recovery.
- **Selection model:** `{ trackId, staffId, barIndex, voiceIndex, beatId?, noteId?, string? }` caret + range selection (bar/beat range across tracks).
- **Tab entry:** caret on a string; digits enter frets (two-digit with timeout 600 ms); arrows move caret; `+`/`-` change duration; shortcuts for techniques (H, P, S, B, palm mute…). Keyboard map defined in editor-core, rendered in UI help.
- **Notation entry:** letter keys A–G set pitch (nearest octave), up/down semitone, Ctrl+up/down octave; MIDI step entry (§9) inserts pitches at caret. On stringed staves, notation-entered pitches get string/fret assigned by a *fret-assignment* algorithm (lowest fret, string preference configurable).
- **Bar operations:** insert/delete bar (affects masterBars and all staves atomically), time/key signature, tempo, repeats, sections.
- **Track operations:** add/remove/reorder tracks, instrument, tuning (with re-pitch or keep-fret option), capo.
- Commands keep invariants (§3.3); `validateDocument` runs in dev builds after every command.

## 8. Piano Roll

The canonical model is **notation-first** (beats with rhythmic values). The piano roll is a *projection*:

- **View:** note events from `timeline` (score order, no repeat expansion in edit view), per track, pitch × tick grid, velocity lane.
- **Edit:** user edits (draw, move, resize, delete, velocity) are converted into commands on beats using the current **grid** (1/4 … 1/32, triplets). A drawn note spanning beat boundaries becomes tied notes; overlapping notes in one voice are moved to another voice (max 4) or rejected with a hint.
- Free (unquantised) timing is **not** representable in v1 (risk R9). Recorded MIDI is quantised on commit (§9).
- Rendered with Canvas 2D in `apps/web` using shared hit-testing utilities; it does not depend on alphaTab.

## 9. MIDI (`midi-engine`, plus alphaTab for MIDI files)

| Capability | Phase | Approach |
|---|---|---|
| MIDI file export | 1 | `exportMidi` (§4.5): own SMF writer; notes from NoteEvents, which alphaTab's `MidiFileGenerator` builds (ADR-0002 A50) |
| MIDI device input (Web MIDI `navigator.requestMIDIAccess`) | 2 | `midi-engine` implements `LiveNoteSource`: device picker, hot-plug, note on/off, sustain (CC64). Feature-detected; Chrome, Edge and Firefox support Web MIDI (Firefox asks for a site permission); Safari does not. |
| Live key highlight in visualizer | 2 | Input stream → PIANO_VISUALIZER keyboard state |
| Practice correctness check | 2 | Input stream → `practice-core` (PIANO_VISUALIZER §6). v1 committed for MIDI keyboards |
| MIDI guitar input for correctness checking | research (S8) | **Not a v1 commitment** (Q21). Spike S8 checks real MIDI guitars/pickups: per-string channel mode (mono mode, one channel per string), pitch-bend handling, tracking latency, false triggers, mapping events to string/fret. Enters v1 only after a passing prototype and an owner decision |
| Microphone pitch / chord / rhythm detection | post‑v1 (Audio/AI) | Not in v1 (Q21); see §11a |
| Monitoring sound on input | 2 | ⚠️ `api.playNote` latency unverified → spike; fallback: own lightweight Web Audio API sampler |
| Step entry into editor | 3 | Chord = notes pressed within 50 ms window |
| Recording + quantisation | 5 | Record against playback clock, quantise to grid, convert to commands |
| MIDI device output | 5+ | Own scheduler sends `timeline` note events to a Web MIDI output with look-ahead (25 ms tick, 100 ms horizon); alphaTab synth muted for those tracks. alphaTab cannot target MIDI devices. |
| MIDI file import | post‑v1 (Q4 resolved) | Own SMF parser + quantiser → MHD. MIDI **devices** are not affected: input, practice and highlight stay in Phase 2 |

## 10. Phase 0 spikes (must complete before Phase 1 code)

**Q0 (owner decision 2026-11-25, Option C; ROADMAP.md §Phase 0).** "Complete" means that each spike either meets its pass criterion below or has a disposition recorded by the owner: an accepted alternative (S3 only under ADR-0002 A9) or an explicit placement of the gap in a named later phase. A disposition does not mean the criterion was met; the pass criteria below are unchanged. No open disposition: every required owner disposition is recorded, and the owner declared Phase 0 complete on 2026-11-25 under Q0 Option C (ROADMAP.md §Phase 0). Dispositions do not pass any criterion: the S3, S4, S5 and S7 pass criteria remain not met, and S6's remains unverified (fallback accepted). Phase 1 was approved to begin by a separate owner decision on 2026-11-25, through an incremental, owner-reviewed pull-request workflow (ROADMAP.md §Phase 1 status). PR 1 (`packages/music-engine` alphaTab integration boundary) is merged (PR #27). PR 2 (MHD invariants 14 and 15) and the separate S5 fixture adaptation are merged together (PR #28). PR 3a (MHD v1 schema and validation per ADR-0002 Amendment 10) is merged (PR #29). PR 3b (the migration framework, ADR-0002 Amendment 11) is merged (PR #30). PR 4a (the production `fromAlphaTab` importer, ADR-0002 Amendment 12, A26) is merged (PR #31, 2026-11-30). PR 4b (the internal `toAlphaTab` Render Score adapter, ADR-0002 Amendment 13, A27) is authorised and implemented locally (§4.1b), not reviewed or merged; no later Phase 1 PR may begin until it is merged and the owner explicitly authorises the next step. MHD v1 is not declared stable. This approval does not mean any Phase 1 exit criterion is met, and it resolves no Phase 0 technical gap, open decision or risk. S7's disposition was recorded on 2026-11-25 (ADR-0002 Amendment 8: sustain pedal in Phase 1, hand split in Phase 2); its pass criterion is not met. S4's disposition was recorded on 2026-11-25 (ADR-0002 Amendment 7: Phase 1 importer and MusicXML work, Phase 7 independent GP3–GP8 evidence); its pass criterion is not met. S3's disposition was recorded on 2026-11-25 (ADR-0002 Amendment 6: gap placed in Phase 3, Phase 1 architecture constraint); its pass criterion is not met. S5's open semantics were decided on 2026-11-25 (ADR-0002 Amendment 5); its pass criterion still needs the Phase 1 parity tests. S6 is decided through the accepted fallback (§5.1), its pass criterion unverified.

| ID | Question | Pass criteria |
|---|---|---|
| S1 | alphaTab 1.9.0 in Next.js 16 + Turbopack: render, worker, worklet playback, prod build, theming via `display.resources` | Renders + plays in Chrome/Firefox/Safari; documents whether the render worker is active |
| S2 | `toAlphaTab` strategy A vs B on fixtures | Correct render for fixture set; time for 300-bar 8-track doc |
| S3 | Edit-loop latency: re-render after single note change; player position preservation | Measured numbers recorded in ADR; < 150 ms target or fallback selected (target, methodology and fallback policy defined in ADR-0002 A9) |
| S4 | Import fidelity: 20 public-domain/own GP3–8 + MusicXML files → MHD → GP7 round-trip | Coverage matrix drafted |
| S5 | Timeline parity vs `MidiFileGenerator` (repeats, endings, D.S./coda, ties, grace) | 100 % note-on parity on fixtures |
| S6 | Clock accuracy: `playerPositionChanged` frequency and jitter; per-browser output latency | Interpolated clock error < 10 ms vs a reference (Playwright + audio loopback, or manual metronome tap test) |
| S7 | Playback-score variants: can the player play a Score that differs from the rendered one? Is the sustain pedal audible? Hand split via separate tracks/channels | Decision recorded; one-hand practice audible correctly |
| S8 | **Runs in Phase 2, not Phase 0** (needs `midi-engine` + `practice-core`). MIDI guitar (optional, needs hardware; Q21): does `midi-engine` + `practice-core` give reliable correctness with common MIDI guitar systems? | Report: per-device compatibility, latency, error rate. **Owner decision** whether MIDI-guitar checking enters v1 |

**Results (recorded 2026-11-25, S2-12; pass criteria above unchanged).** Index with sources: ADR-0002 Amendment 4.

| ID | Status | Recorded in |
|---|---|---|
| S1 | Done | ADR-0004 |
| S2 | Done (Strategy A, decision A1) | ADR-0002 A1–A6, Amendment 4 |
| S3 | Partly done: < 150 ms not met on 300 × 8, no fallback selected. Owner disposition 2026-11-25: gap placed in Phase 3 (real `editor-core` + RenderScheduler, measured under the unchanged A9 on 300 × 8); Phase 1 must keep a partial Render Score, off-main-thread conversion and MIDI regeneration on play feasible (§6). Pass criterion not met | ADR-0002 Amendment 3 (A9), Amendment 6 (A16) |
| S4 | Partly done: 14 synthetic MusicXML fixtures, GP3–GP8 not evaluated; criterion not met. Owner disposition 2026-11-25 (Option 2): Phase 1 owns the production importer, coverage matrix, MusicXML golden round-trip tests and the recorded findings; Phase 7 owns independent GP3–GP8 evidence before v1.0 (§4.2). Pass criterion not met | ADR-0002 Amendment 4, Amendment 7 (A17) |
| S5 | Done for defined semantics (17 of 19 scenarios at 100 %). Owner decisions 2026-11-25: D1 kept with implicit Playback Score start (unverified), D2 rejected by validation, hi-hat reports the MHD key, [CONV] 1–3 adopted, at most one segno and one coda; default dynamic open (Phase 1). Pass criterion not met until Phase 1 parity tests pass under these rules. *Phase 1 audit (2026-12-09):* the production timeline, NoteEvents and MIDI export equal alphaTab's played MIDI on 46 scenarios and 29 inputs except the documented differences (§3.5 *S5 timeline parity*); not complete while A10 stays deferred (A29) and one structure is refused (open decision) | ADR-0002 Amendment 4, Amendment 5 |
| S6 | Pass criterion above not verified (no audio reference); fallback accepted by the owner on 2026-11-25 (§5.1), which meets ROADMAP Phase 0 exit criterion 3 | ADR-0004 Addendum, Addendum 2 |
| S7 | Done (playback mechanism A7–A8); sustain pedal and hand split not covered. Owner disposition 2026-11-25 (Option B1): Phase 1 verifies sustain-pedal playback (§5.2 pedal variant if needed), Phase 2 builds and audibly verifies the hand split. Pass criterion not met | ADR-0002 Amendment 2, Amendment 8 (A18) |

Spikes run in Sprint 2 (ROADMAP.md). Spike code lives in `spikes/` (never imported by apps) and is deleted or promoted after the ADR is written.

## 11a. Post‑v1 Audio/AI phase (not in v1, Q21)

To be researched and specified separately after v1, with no implementation in v1:
- Pitch detection from a microphone (acoustic or electric guitar, other instruments).
- Recognition of single notes and chords (polyphonic).
- Rhythm/onset detection.
- Detection of performance errors.
- Comparison of the user's performance with the original part (alignment with MHD `NoteEvent`s).

Design hooks that already exist and stay stable:
- `practice-core` evaluates an abstract stream of played notes (`LiveNoteSource`), so a future microphone-based source can feed the same evaluator.
- Practice sessions record `input_source` (DATABASE.md §3.15), so a future `microphone` value needs only a CHECK-list extension.

## 11. Engine-specific risks

See PROJECT_SPEC.md §8 (R1–R19). Additional:

- **E1** — alphaTab IDs (`Score.resetIds`) are runtime-only; never persist them or send them to the server.
- **E5** — Edits during playback stop playback (MIDI reload). This is acceptable UX for v1; it is documented in the studio help.
- **E2** — alphaTab worklet loads ~2.5 MB unminified core under Turbopack; first-play latency. Preload after first interaction; CDN caching.
- **E3** — Bundled SONiVOX SoundFont quality may disappoint piano users; budget for a licensed SoundFont.
- **E4** — Upgrade risk: generated model classes change between versions; adapter tests must pin behaviour; upgrade only via dedicated task with license review.
