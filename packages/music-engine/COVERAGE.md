# music-engine coverage matrix — import, Render Score and Playback Score (alphaTab 1.9.0)

Two directions, each with its own evidence:

- **Import** (alphaTab Score → MHD v1; Phase 1 PR 4a, MUSIC_ENGINE.md §4.1a–4.2, ADR-0002 A17, A26): the sections from *Evidence and its limits* to *Known alphaTab importer behaviour*. Tests in `src/import/`.
- **Render Score** (MHD v1 → alphaTab Score for notation and hit-testing; Phase 1 PR 4b, MUSIC_ENGINE.md §4.1b, ADR-0002 A27): the section *Render Score* at the end. Tests in `src/render/`.

The MIDI export (MHD → Standard MIDI File; MUSIC_ENGINE.md §4.5, ADR-0002 A50–A55, approved 2026-12-09) has its own section, *MIDI export matrix*, after the GP7 sections.

Playback Score, MIDI and alphaTex export columns are added with their PRs (PR 4c and later); the GP7 export's feature status is in MUSIC_ENGINE.md §4.4 (ADR-0002 A48), since it writes the Render Score and adds only the losses listed there. The alphaTex export's feature status, refusals and reported losses are in MUSIC_ENGINE.md §4.6 for the same reason; its verification compares alphaTab's reading of the text with the Render Score field by field (`src/export/alphatex-verify.ts`). Each section states what the code does and what its tests show; it makes no claim beyond that evidence.

## Evidence and its limits

| Evidence | What it shows | Tests |
|---|---|---|
| 14 hand-authored MusicXML 4.0 fixtures (`fixtures/import/musicxml`, own work, SHA-256 in `fixtures/import/SOURCES.md`) | alphaTab's `MusicXmlImporter` + `importScore` on synthetic files, each feature in isolation | `fixtures.test.ts` (exact goldens in `fixtures/import/expected`), `intent.test.ts` (independent intent), `properties.test.ts` |
| Own alphaTex scores (`src/test-support/synthetic.ts`) | alphaTab's `AlphaTexImporter` + `fromAlphaTab` for features the MusicXML set lacks | `synthetic.test.ts`, `properties.test.ts` |
| Loaded Scores changed in memory | `fromAlphaTab` on alphaTab model states no fixture produces (bend graces, a fifth voice, hold pedals, …) | `synthetic.test.ts` |

**Not evaluated:** Guitar Pro 3, 4, 5, 6 (GPX), 7, 8 (no legally usable independent fixtures; Phase 7, A17), Capella, real-world or editor-exported MusicXML, MusicXML other than 4.0 `score-partwise`. Missing evidence is not evidence of incompatibility. Which of the in-memory states a real file can produce is **unverified**.

## Status legend

- **mapped (F)**: mapped and tested on the MusicXML fixtures (golden + intent).
- **mapped (S)**: mapped and tested only on synthetic alphaTex or in-memory Scores.
- **reported**: lossy but valid; the import succeeds with the named diagnostic (`code`/severity).
- **fails**: error diagnostic; the import fails without a document (K6, severity policy of §4.1a).
- **limitation**: alphaTab does not deliver the information, so the importer cannot recover it.
- **not read**: the importer ignores the property and emits no diagnostic.

## Score and master bars

| alphaTab | MHD | Status | Diagnostic |
|---|---|---|---|
| `title` | `meta.title`, verbatim (alphaTab's U+00A0 kept, K9); empty → `Untitled` | mapped (F); fallback (S) | fallback: `approximated`/info (K5) |
| `artist`, `copyright` | `meta.artist`, `meta.copyright`, verbatim | mapped (F) | — |
| `subTitle`, `album`, `music`, `words`, `tab`, `notices` | `meta.subtitle`, `album`, `composer`, `lyricist`, `transcriber`, `notes` | mapped (not exercised) | over the MHD length limits fails validation |
| `instructions`, `backingTrack` | — | reported (not exercised) | `unsupported`/info, warning |
| `stylesheet`, `systemsLayout`, `defaultSystemsLayout` | — | not read | — |
| per-staff `Bar.keySignature`/`keySignatureType` of **pitched** staves | concert `MasterBar.keySignature` on change (K3: first pitched staff with transposition 0 mod 12, else first pitched staff) | mapped (F: mx02, mx12; S: clarinet, ties, conflicts, percussion first or with another key, three transpositions) | not reproducible / pitched-staff conflict: `approximated`/warning |
| per-staff keys of percussion staves | — (never decide the key, never reported) | not read (S) | — |
| no pitched staff | C major on bar 0 (MHD has no absent key, invariant 8) | derived (F: mx11; S) | `approximated`/info |
| `MasterBar.keySignature` (deprecated, track 0 staff 0) | — | not read (per-staff keys are used) | — |
| `timeSignatureNumerator/Denominator` | `timeSignature` on change | mapped (F) | — |
| `timeSignatureCommon`, `isDoubleBar` | — | reported (S) | `unsupported`/info |
| `isFreeTime`, `syncPoints` | — | reported (S / not exercised) | `unsupported`/warning |
| `tempoAutomations` (`ratioPosition`, `value`, `text`) | `tempoChanges` | mapped (F: mx05) | not on a whole tick: `approximated`/warning (S); no tempo at bar 0 start → 120 bpm, `approximated`/info (S); one change per position: a repeated tempo dropped, of different tempos the last read kept, `approximated`/warning (`gp3to5.test.ts`: GP 3.00, 4.06, 5.00, 5.10 files from our own writer, not from Guitar Pro); **limitation:** in GP3–GP5 a return to a tempo the same bar already has (80 → 90 → 80) is lost without a note, because alphaTab drops it while reading, and a header tempo of 0 becomes 120 bpm without a note (alphaTab's default); bpm outside 20–400 fails validation |
| `tripletFeel` | `tripletFeel` (on change, `none` when it ends) | mapped (S) | — |
| `isRepeatStart`, `repeatCount` ≥ 2 | `repeatStart`, `repeatEnd.count` | mapped (F: mx07) | `repeatCount` 1: `approximated`/warning (S) |
| `alternateEndings` (32-bit mask) | `alternateEndings` (all 32 bits) | mapped (F: endings 1, 2; bit 32 unit-tested) | invariant violations fail validation |
| `directions` | `direction` (first mappable, ascending id) | mapped (F: segno, To Coda, coda) | a second direction, double-coda and segno-segno jumps: `unsupported`/warning (S) |
| D.S. al Coda from MusicXML | `dalSegno` | **limitation** (F: mx07; K8) | none (the Score holds `JumpDalSegno`) |
| `section` (`marker`, `text`) | `section` | mapped (S) | — |
| `fermata` (tick → Short/Medium/Long) | `fermatas` (Medium = no type) | mapped (F: mx06 medium; S: short, long) | — |
| `isAnacrusis` | `isAnacrusis` on bar 0 | mapped (not exercised on bar 0) | on another bar: `unsupported`/warning (S) |
| more than 64 tracks or 5000 bars | — | fails (S) | `limit-exceeded`/error |

## Tracks and staves

| alphaTab | MHD | Status | Diagnostic |
|---|---|---|---|
| `Track.name` | `name`, verbatim incl. U+00A0 (K9); blank → `Track N` | mapped (F: mx08, mx12); fallback (S) | fallback: `approximated`/info |
| `Track.shortName` | `shortName` | mapped (F; for the MusicXML fixtures alphaTab fills it with the first 10 characters of the name) | over 20 characters fails validation |
| `Track.color` (RGB) | `color` = `track.((index mod 12) + 1)` (K5) | alphaTab value not read; assignment (S) | — |
| `playbackInfo.program` | `instrument.midiProgram`, family by GM table (K4) | mapped (F: 0, 25, 42, 52, 71, 73; table unit-tested) | no family: `other`, `approximated`/info (S) |
| percussion staves | `percussion: true`, family `drums` | mapped (F: mx11) | a track mixing percussion and pitched staves fails (S) |
| `playbackInfo.bank`, `volume`, `balance`, `isMute`, `isSolo` | `instrument.bank` (when ≠ 0), `mixer` (`/16`, `(b − 8)/8`) | mapped (S) | — |
| `playbackInfo.port`, `primaryChannel`, `secondaryChannel` | — | not read (channel allocation is export policy, A5) | — |
| `percussionArticulations` | per-note GM key and technique | mapped (F, S) | see *Notes* |
| `lineBreaks`, `systemsLayout`, `isVisibleOnMultiTrack` | — | not read | — |
| `Staff.showStandardNotation/Tablature/Slash/Numbered` | `display` | mapped (F) | — |
| `Staff.tuning`, `capo` | `stringed.tuning` (highest first), `capo` | mapped (F: mx08; S) | — |
| fret count (alphaTab has none) | `fretCount = max(24, highest used fret)` (K5) | derived (F, S) | — |
| `Staff.displayTranspositionPitch` | `transpositionPitch` (same convention) | mapped (F: mx12 −2; S: guitar −12) | — |
| `Staff.transpositionPitch` (sounding) | — | stringed: fails (S); pitched: applied to the pitch and reported (S) | `unsupported`/error; `unsupported`/warning |
| `Staff.chords`, `standardNotationLineCount`, `*Config` | — | not read (chord use reported per beat) | — |
| hand of a keyboard staff | — | alphaTab has none; `Staff.hand` is never set | — |

## Bars and voices

| alphaTab | MHD | Status | Diagnostic |
|---|---|---|---|
| `Bar.clef` | `clef` at bar 0 and on change | mapped (F) | — |
| `Bar.clefOttava`, `simileMark` | — | reported (S / not exercised) | `unsupported`/warning |
| `barLineLeft/Right` | — | implied repeat and final lines not reported; others reported (F: mx07 double bar) | `unsupported`/info |
| `Beat.ottava` on every beat | `Bar.ottava` when uniform | mapped (S) | changing inside a bar: `unsupported`/warning (S) |
| `sustainPedals` Down/Up | `sustainPedal` | mapped (S) | `Hold`: `unsupported`/warning; off the tick grid: `approximated`/warning (S); on a non-keyboard track fails validation |
| `voices` | `voices`, numbers kept; empty placeholders before a later non-empty voice | mapped (F: mx04; S) | non-empty fifth voice fails (S) |

## Beats

| alphaTab | MHD | Status | Diagnostic |
|---|---|---|---|
| `duration` 1–128, `dots` ≤ 2, `tupletNumerator/Denominator` | `duration` | mapped (F: mx01–mx03; S: 5:4) | −4, −2, 256, more than 2 dots: fail (S) |
| `isRest`, notes | `rest`, `notes` | mapped (F) | `isEmpty` beat in a non-empty voice: rest, `approximated`/warning (S); no notes and not a rest (dead slap): fails (S) |
| `graceType` OnBeat/BeforeBeat | `grace` | mapped (F: mx10) | `BendGrace`: fails (S) |
| unslashed `steal-time-previous` grace from MusicXML | `onBeat` | **limitation** (F: mx10; K8) | none |
| `dynamics` (every beat) | `Beat.dynamic` only where the A23 state changes | mapped (F: mx05; S: voices) | values 8–25: `unsupported`/warning, no mark (S) |
| `text`, `lyrics` | `text`, `lyrics` | mapped (F: mx13 lyrics) | over 200 characters fails validation |
| `vibrato`, `tremoloPicking` (1–3 marks), `pickStroke`, `tap`, `slap`, `pop`, `fade` FadeIn, `whammyBarPoints`, `crescendo` | `effects.*` | mapped (S) | other tremolo marks, fade-out, volume swell: `unsupported`/warning (S) |
| `brushType` up/down + `brushDuration` | `effects.brush` (span exact or nearest MHD duration) | mapped (S) | not exact: `approximated`/warning (§4.2); arpeggios: `unsupported`/warning (S) |
| `chordId` | — | reported (S) | `unsupported`/warning |
| `isLegatoOrigin` (beat legato, GP7) | — | reported, never converted to slurs (S; K10) | `unsupported`/warning |
| `automations` | — | an instrument automation equal to the track program is not reported (F); others reported (S) | `unsupported`/warning |
| `deadSlapped`, `golpe`, `wahPedal`, `rasgueado`, `slashed`, `showTimer`, `barreFret` | — | reported (S: golpe; others not exercised) | `unsupported`/warning |
| `showDynamics`, beaming, display overrides, `style` | — | not read | — |

## Notes

| alphaTab | MHD | Status | Diagnostic |
|---|---|---|---|
| `string`, `fret` on a tuned staff | `string` (= tuning length − alphaTab string + 1), `fret` | mapped (F: mx08; S) | a note without string/fret on a tuned staff fails (S) |
| `octave`, `tone` → `calculateRealValue(true, false)` | sounding `pitch` | mapped (F; property-tested) | string/fret on an untuned staff fails (S) |
| percussion articulation (`id`, `outputMidiNumber`) | GM `pitch` + `drumTechnique` (92 → 46 + halfOpen, 91 rimshot, 93/59 edge, 95–98 choke, 126 → plain 59) | mapped (F: GM 36, 38, 42; S: techniques) | no MHD technique, or a technique id whose key differs from the MHD pair: note kept with the GM key, `unsupported`/warning (S), `extensions['alphatab.unmapped']` not written (B1) |
| articulation id outside alphaTab's table | GM `pitch` = the id, which is the key alphaTab plays | mapped (S) | none: alphaTab has no articulation data for it, so nothing is lost; the public alphaTab API cannot tell such an id from a known plain one (**unverified** for real files) |
| pitched or fretted note on a percussion staff | GM `pitch` = its MIDI value (the key alphaTab plays) | mapped (S) | `unsupported`/warning (pitched notation lost) |
| percussion note without a valid MIDI key 0–127 (track articulation out of range, no articulation, pitched value out of range) | — | fails (S): it cannot be represented without inventing a pitch | `unsupported`/error |
| `accidentalMode` Force* | sounding `spelling` via A22 (K2) | mapped (F: every MusicXML note; S: clarinet) | not reproducible: omitted, `approximated`/warning (unit-tested); `ForceNone`: `unsupported`/info (S); `Default`: no spelling, no diagnostic |
| `isTieDestination` | `tiedFromPrevious` | mapped (F: mx03) | a tie MHD rejects fails validation (S) |
| `slurOrigin`/`slurDestination` | `Track.slurs` | mapped (F: mx13) | ending on another track: `unsupported`/warning (S); slurs alphaTab's MusicXML importer drops (hammer-on coincidence, A21): **limitation** |
| `isStaccato`, `accentuated` Normal/Heavy/Tenuto | `staccato`, `accent`, `tenuto` (A20) | mapped (F: mx06) | — |
| `isGhost`, `isDead`, `isPalmMute`, `isLetRing`, `isHammerPullOrigin`, `vibrato`, `slideInType`, `slideOutType` 1–4, `bendPoints` | `effects.*` | mapped (S) | pick slides: `unsupported`/warning (S) |
| `harmonicType` + `harmonicValue` | `harmonic` (`fret` when the value is a whole fret or uniquely inverted) | mapped (S: natural 12) | ambiguous value: fret omitted, `approximated`/warning (S) |
| `trillValue`, `trillSpeed` | `trill` (stringed staves) | mapped (S) | pitched staves: `unsupported`/warning (S) |
| `rightHandFinger` | `fingering.right` | mapped (S) | NoOrDead: `unsupported`/warning (S) |
| `leftHandFinger` | `fingering.left` (A49: `NoOrDead` −1 → 0 open string, 1–4 unchanged, `Thumb` 0 → 5; `Unknown` −2 → none, never 0) | mapped (S: every value, alphaTex `lf`, own inline MusicXML with a fretted and a keyboard part) | a value outside alphaTab's enum: `unsupported`/warning, nothing imported (S) |
| `ornament`, `isLeftHandTapped`, `isVisible: false`, `durationPercent` ≠ 1 | — | reported (S: ornament, invisible, duration %) | `unsupported`/warning |
| `Note.dynamics`, `bendType`, `bendStyle`, `showStringNumber`, effect slurs, `style` | — | not read | — |
| velocity | — | alphaTab has none; `Note.velocity` is never set | — |

## Known alphaTab importer behaviour seen in the tests (not MHD semantics)

- alphaTex carries a dynamic into the next voice of a staff; MHD keeps voices independent (A23). The test sets the second voice back in memory.
- alphaTex `instrument percussion` leaves a program-25 instrument automation on the first drum beat; it is reported.
- alphaTex gives a guitar staff `displayTranspositionPitch` −12; MusicXML does not.
- alphaTab's MusicXML importer turns spaces into U+00A0 in the title, artist and part names; they are kept verbatim (K9).
- MusicXML notes always carry an explicit accidental mode (from `<alter>`), so every MusicXML note gets a spelling.
- alphaTex shares alphaTab's global built-in percussion articulation objects between Scores; tests replace an articulation instead of changing it in place.
- Random bytes make an alphaTab importer throw something other than "unsupported format": `load-failed`, not `unsupported-format`.
- alphaTab's GP7 reader (`GpifParser`) applies a track's `<Transpose>` only to the staves that exist when it reads it; the further staves of a multi-staff track are created later and come back with no transposition. It applies to any GP6–GP8 file read through alphaTab 1.9.0. *Handled:* `importScore` recognises a GPIF file (a ZIP with `Content/score.gpif`, or a `BCFZ`/`BCFS` `.gpx`) and gives every staff the track's value (one per track in GPIF), in the staff's MHD transposition, its sounding spellings and the concert-key derivation (`ImportContext.transpositionOf`; `import-score.test.ts` shows the reader bug and the fix on the committed `band.gp`). Other formats keep their per-staff values.
- alphaTab's GPIF reader turns a track's own sound into a bank and a program automation on the first beat. Repeating the track's program and bank, they are not reported (a bank automation that changes the bank still is: `beat.effects`).
- The GP7 reader gives every note an explicit spelling (the file stores the written accidental), so a GP7 import has a spelling on every pitched note.

## GP7 compatibility matrix (MHD → GP7 → MHD; MUSIC_ENGINE.md §4.4)

What a GP7 file written by `exportGp7` keeps when `importScore` reads it again. **Evidence is internal**: alphaTab 1.9.0 writes and reads the file. One independent reader, MuseScore 4.7.8, opened every fixture; what it keeps, what it reads differently and the two export defects it exposed are in `fixtures/export/gp7/README.md`. No Guitar Pro has opened them (the manual checklist is in the same README). "Round trip" means `src/export/gp7-round-trip.test.ts` compared the re-imported document with the source and found no difference other than the listed loss. GP7 *import* of files written by Guitar Pro itself is not evaluated (no legally usable GP fixtures; Phase 7, ADR-0002 A17).

| Feature | Export | Round trip | Loss and diagnostic | Evidence |
|---|---|---|---|---|
| Tracks, names, short names, MIDI program and bank, volume, pan | written | kept | the colour token and the instrument family are not in a GP7 file (`info`) | `gp7-features`, `gp7-variants`, `export-band` |
| Mute, solo | one playback state per track | each alone kept | both together: written as solo, mute lost (`track.mixer`, warning) | `gp7-mute-and-solo`; *properties* test |
| Tracks without strings (piano, …) | left out | — | `staff.stringed` (A45) | 19 inputs fail or lose the track for this reason |
| Multi-staff tracks | written | kept | — | `export-band`, `gp7-staff-transposition` |
| Staff transposition | one per track | kept on every staff (import fix) | a later staff that differs from the first: `staff.transpositionPitch`, warning | `gp7-staff-transposition`, `export-band` |
| Tuning (guitar, drop D, 4- and 5-string bass), capo | written | kept | the fret count is not in a GP7 file (`info`) | `gp7-features`, `export-band` |
| Percussion keys and techniques | written | kept | 42 + halfOpen comes back as 46 + halfOpen (A12, warning); rimshot on 40 lost (`note.drumTechnique`, warning; open owner decision) | `synthetic-percussion`, `gp7-features`, `percussion-paths.test.ts` |
| Custom drum-kit pieces (GM keys alphaTab has no piece for) | written as `GM <key>` with a free input number when the key's own number is a built-in piece's | kept (identity: element `GM <key>` and its sound) | more than 34 conflicting keys in one track: export fails (error) | `percussion-kit`, `synthetic-percussion`, `percussion-inputs.test.ts` |
| Notes, rests, chords, up to three voices | written | kept | — | `gp7-features`, `gp7-variants` |
| Durations, dots and double dots, triplets, 5:4 tuplets, ties | written | kept | — | `gp7-features`, `gp7-variants` |
| Grace notes (before and on the beat) | written | kept | alphaTab sets the grace duration from the group size (`beat.duration`, approximated) | `gp7-features` |
| Slides (all MHD kinds), hammer-on, bends, whammy, vibrato (note and beat), trill | written | kept | a hammer-on or slide without a following note on the string, and bends alphaTab reshapes, are reported (approximated) | `gp7-features`, `gp7-variants`, `synthetic-finished` |
| Harmonics (all six types), palm mute, let ring, dead and ghost notes, staccato | written | kept | — | `gp7-features`, `gp7-variants` |
| Accents, heavy accents, tenuto | written | kept | tenuto with an accent: tenuto lost (A20, warning) | `gp7-features`, `export-band` |
| Left-hand fingering 1–5, right-hand fingering | written (`LeftFingering` I, M, A, C, P; `RightFingering`) | kept | left-hand 0 (open string) lost (warning, A49) | `gp7-features`, `synthetic-fingering` |
| Dynamics, crescendo and decrescendo, tremolo picking, pick stroke, brush, tap, slap, pop, fade-in | written | kept | — | `gp7-features`, `gp7-variants` |
| Text, lyrics | written | kept | — | `gp7-features` |
| Tempo changes and labels, time and key signatures (major and minor), triplet feel, pickup bar | written | kept | — | `gp7-features`, `gp7-variants` |
| Repeats, alternate endings 1–31, directions (segno, D.S. al Fine, Fine), sections, fermatas | written | kept | ending 32: export fails (A47); a fermata on no beat is reported (A4) | `gp7-features`, `export-guitar-endings-31`, `export-band` |
| Ottava | written on pitched staves; **left out** on percussion staves | kept (pitched) | percussion: `bar.ottava`, warning (display only in MHD) | `gp7-features`, `export-band`, `percussion-kit`, `synthetic-percussion` |
| Score metadata (title, subtitle, artist, album, composer, lyricist, transcriber, copyright, notes) | written | kept | — | `gp7-variants` |
| Slurs | left out | — | `track.slurs`, warning (A46) | `export-band` |
| Per-note velocity, hands, extensions | not written | — | Render Score diagnostics (velocity raised to warning, A48) | `export-band`, `synthetic-finished` |
| Sustain pedal | keyboard tracks only, which have no strings: left out with them | — | `staff.stringed` | — |

### GP7 export gap audit (2026-12-09, alphaTab 1.9.0)

Every known GP7 export loss, classified by who owns it. *Owner* is where the behaviour comes from; a loss is a **MusicHub defect** only if MusicHub could write the value with alphaTab's public model and does not. Evidence is the alphaTab 1.9.0 source (`dist/alphaTab.core.mjs`, `GpifWriter`, `GpifParser`, `Gp7Exporter`) and the tests named; guard tests in `src/export/gp7.test.ts` (*alphaTab 1.9.0 behaviour the export works around*) fail when alphaTab changes the behaviour. No row has been checked in Guitar Pro. Result of the audit: **no open MusicHub defect**; the two defects MuseScore exposed are fixed; nothing was changed in the exporter.

| # | Gap | Behaviour (lost or approximated, diagnostic) | Classification | Evidence | What would close it |
|---|---|---|---|---|---|
| 1 | Left-hand finger 0 (open string) | not written; warning (A49) | alphaTab limitation; GP7 format **unverified** | `GpifWriter` and `GpifParser` know five `LeftFingering` letters (`P I M A C`), none for an open string; `synthetic-fingering` | a file written by Guitar Pro with an open-string finger, to learn whether GPIF has a value for it |
| 2 | Grace durations | alphaTab sets them from the group size (1: eighth, 2: sixteenth, 3+: thirty-second); `beat.duration`, approximated | alphaTab limitation (the format holds any rhythm per beat) | `Beat.finish()`; `Gp7Exporter._cloneScore` re-runs `finish()` through `JsonConverter`, so a duration restored on the export Score is replaced (guard: *grace durations*) | an alphaTab change, or an owner decision to post-process the written GPIF (not done: MusicHub does not edit alphaTab's XML) |
| 3 | Bends alphaTab reshapes | `note.effects.bend`, approximated | alphaTab limitation; whether Guitar Pro's bend model holds every MHD bend is **unverified** | same re-finish as row 2; `synthetic-finished` | as row 2, plus a Guitar Pro check of the written bend points |
| 4 | Tenuto with an accent | accent written, tenuto lost; `note.effects.tenuto`, warning (A20) | alphaTab limitation (`Note.accentuated` holds one value); GPIF's `<Accent>` is a bit set (8 accent, 16 tenuto) | `GpifWriter` sets one of 8, 4, 16 (guard: *tenuto with accent*, the file holds `8`) | an owner decision to post-process the GPIF (flag 24), then a Guitar Pro check that it reads both |
| 5 | Half-open hi-hat on GM 42 | written as 46 + half-open; warning | owner decision A12 (working as decided) | `percussion-paths.test.ts`, `synthetic-percussion` | — |
| 6 | Rim shot on GM 40 | technique lost; `note.drumTechnique`, warning | **decided: keep** (ADR-0002 A58, 2026-12-17; the mark is lost and reported) | `percussion-paths.test.ts` | closed by A58 |
| 7 | Muted and soloed track | written as solo, mute lost; `track.mixer`, warning | GP7 format limitation (`<PlaybackState>` is one of Solo, Mute, Default) | `gp7-mute-and-solo` | — |
| 8 | Staff transposition that differs from the first staff | first staff's value for the track; `staff.transpositionPitch`, warning | GP7 format limitation (`<Transpose>` is per track) | `gp7-staff-transposition` | — |
| 9 | Slurs | left out; `track.slurs`, warning (A46) | alphaTab limitation (the writer writes no note slurs and crashes on a slur that ends before it starts in its order) | guard: *A46* | an alphaTab change, or an owner decision on another GPIF mapping (e.g. legato), then a Guitar Pro check |
| 10 | Tracks without strings | left out; `staff.stringed`, warning (A45) | alphaTab limitation (writer and reader both give such a staff a guitar tuning) | guard: *K11*; 19 inputs | an alphaTab change |
| 11 | Ending 32 | export fails (A47) | alphaTab limitation (the writer's 32-bit mask loop drops every ending of the bar; GPIF's `<AlternateEndings>` is a list) | guard: *alphaTab 1.9.0 itself drops the endings of a bar with ending 32*; `guitar-endings-32.json` | an alphaTab change, or an owner decision to post-process the GPIF |
| 12 | Fret count | always 24; `staff.stringed.fretCount`, info | alphaTab limitation (`GpifWriter` writes `FretCount` 24; alphaTab's model has no fret count) | guard: *fret count* | an alphaTab change |
| 13 | Track colour | not written; `track.color`, info | not a defect: the MHD colour is a theme token, and its RGB per theme is a design decision; alphaTab writes `Track.color` | `export-band` | an owner decision on which RGB a token exports as |
| 14 | Per-note velocity, staff and note hands | not written; Render Score diagnostics (velocity: warning, A48) | alphaTab model limitation (dynamics only, no hands) | `export-band`, `synthetic-finished` | — |
| 15 | Drum note `<Property name="Midi">` | alphaTab writes the piece's sound; MuseScore reads it as a Guitar Pro piece number | **unverified** (needs Guitar Pro); MuseScore reading differs | GP7 fixture README, *Independent reader check* | a Guitar Pro check of `synthetic-percussion.gp` and `percussion-kit.gp` |
| 16 | Ottava on a percussion staff; custom drum-kit input numbers | — | already fixed (PR #59) | `synthetic-percussion`, `percussion-kit` | — |

## MIDI export matrix (MHD → Standard MIDI File; MUSIC_ENGINE.md §4.5)

What `exportMidi` writes. **Evidence:** "hand" = `src/export/midi.test.ts` checks values worked out by hand from the source document; "bytes" = `src/export/smf.test.ts` checks bytes written out by hand from the SMF specification; "reader" = Apple AudioToolbox (`MusicSequenceFileLoad`, macOS, local) read the committed fixtures and agreed with the intended events (`fixtures/export/midi/README.md`); MuseScore 4.7.8 opened all 14. No DAW has opened them; nothing was listened to. The contract is approved (ADR-0002 Amendment 21, owner decision 2026-12-09).

| Feature | In the file | Loss and diagnostic | Evidence |
|---|---|---|---|
| File structure | SMF format 1, division 960, conductor track + one track per MHD track, End of Track at the end of the last played bar | — | bytes, hand, reader (all 14 fixtures, End of Track included) |
| Long timelines | absolute ticks unlimited; deltas up to 0x0FFFFFFF | a longer gap: export fails (`export-failed`) | hand (279 797 760 ticks), bytes |
| Track names, title, copyright | track name meta (FF 03) per track, title on track 0, copyright (FF 02) as the first event of track 0; UTF-8 | subtitle, artist, album and the other metadata not written (not reported) | hand, reader |
| Played order | repeats, endings and jumps expanded in MHD order | alphaTab's different order (A29, A38, A39): NoteEvents' warning passed on | hand (`midi-features`), reader |
| Tempo map | every timeline tempo point, µs per quarter rounded (90 bpm → 666 667 µs, read back as 89.99996 bpm) | — | hand, reader (`midi-features`, `mhd-piano-grand-staff`) |
| Time signatures | at every played bar where they change | — | hand, reader, MuseScore |
| Pickup bar, leading grace | first bar written with its own length (1/4, 33/32), nominal signature from bar 2 (file representation only; the MHD signature is unchanged) | a length no signature can express: nominal kept (`masterBar.isAnacrusis`, info) | hand, reader, MuseScore (bar lines where the score has them) |
| Key signatures | concert key (FF 59) where it changes in played order | MuseScore 4.7.8 ignores them and infers a key (reader limit) | hand, reader |
| Notes: pitch | NoteEvent key: sounding (capo, tuning, harmonics; staff transposition not applied); percussion: the GM key | key outside 0–127: left out (`note.pitch`, warning) | hand (`midi-features`: capo 2, harmonic 78), reader |
| Notes: start and length | NoteEvent onset and length (alphaTab's performance: ties joined, staccato, palm mute, dead notes, let ring, graces, trills, tremolo picking) | under one tick: one tick (`note.duration`, info) | hand, agreement with NoteEvents (29 inputs), reader |
| Velocity | the playback velocity (NoteEvents: beat dynamic, default *f*, accents, ghost and hammer-on adjustments), 1–127 | `Note.velocity` is not played and not written (`note.velocity`, `playback-ignored`/warning) | hand (*p* 47, *ff* 111, *mf* 79), equal to the Playback Score MIDI's velocities (29 inputs and the feature document), reader |
| Same key again on a channel | sounding note ends at the new strike; two strikes at one tick merge; across tracks on one channel the note-off moves one tick earlier | `note.duration` / `note.pitch`, info | hand, bytes (note-off before note-on), reader |
| Channels | A5 plan, primary channel; percussion channel 10 (zero-based 9) | 16+ melodic tracks: shared with a track of the same program and bank (info; warning if volume or pan differ); no compatible channel, or percussion kits of different programs or banks: **export fails** (`limit-exceeded`/error, `track.instrument`), never a file without the track | hand (`many-tracks-17`, 15 + 1 shared, 17 distinct programs failing, two kits failing, two kits sharing), fixture `channel-exhaustion.json`, reader |
| Bank, program, volume, pan | tick 0 by the first track on the channel: CC 0, CC 32, program change, CC 7, CC 10 | a sharing track's own values not written (reported) | hand, bytes (order), reader |
| Mute, solo | not MIDI data | every track written and sounding (`track.mixer`, info) | hand |
| Sustain pedal (keyboard tracks) | CC 64 127/0, A28 P5 whole-track OR rule, per pass | on a shared channel it also holds the other tracks (`bar.sustainPedal`, warning) | hand (`midi-features`, shared-channel case), reader |
| Two-staff tracks | one MIDI track, one channel | — | hand, reader (`mhd-piano-grand-staff`, `midi-features`) |
| Bends, slides, vibrato, whammy | not written (no pitch-bend events in this version) | `unsupported`/warning per feature with the ids | hand (`mhd-guitar-basic`, `synthetic-finished`) |
| Fade-in | not written | warning | hand |
| Crescendo, decrescendo | no events; velocity follows dynamics (as in playback) | info | hand |
| Lyrics, text, sections, markers | not written | lyrics: info; the others not reported | hand |
| Determinism, immutability | equal input → equal bytes; input unchanged (frozen input) | — | hand, fixtures (byte for byte) |
| Failures | invalid document, an order the timeline refuses, a value MIDI cannot hold | `invalid-document`, `unsupported`, `export-failed` | hand, bytes |

## S5 timeline parity (MUSIC_ENGINE.md §3.5 *S5 timeline parity*)

Oracle: the MIDI the player loads (alphaTab 1.9.0 `MidiFileGenerator`, the `midiLoad` hook's Playback MIDI, `midiLoaded` end from the offline synthesizer). Subjects: music-model's timeline with the NoteEvents (`musicHubSide`) and the MIDI export projection (`exportSide`). Node only. Test: `src/playback/s5-parity.test.ts`; harness and corpus: `src/test-support/s5-parity.ts`, `s5-corpus.ts`.

| Area | Scenarios | Result | Documented differences |
|---|---|---|---|
| Structure (repeats, endings, D.C., D.S., Fine, coda, [CONV] 1–3, segno on a pickup) | 20 (the spike's 13 order scenarios with whole notes, 7 with content) | equal | A29 (D1, both orders asserted); A38 in `timeline-parity.test.ts` |
| Timing (time signatures, tempo positions and passes, triplet feel, pickups, rests, empty bars and voices, 17 tracks) | 9 | equal | A42/A5 (NoteEvents for tracks the Playback Score leaves out; the export fails, A53) |
| Notes (durations, dots, tuplets, ties, articulations, trill, tremolo, brush, graces) | 9 | equal | A52 for the export (a tie carried across a D.C. meets the replayed key) |
| Boundaries (lead-in, final pickup with tempo and pedal after its end, under-full last bar, pedal, bar 0 tempo with a lead-in) | 6 | equal | P5 (pedal note-offs only in the Playback MIDI) |
| Percussion (kit, half-open, rim shots, choke, edge) | 2 | equal | A12 (42 + half-open sounds as 46) |
| Render Score inputs (MHD, synthetic, MusicXML) | 29 | equal where the orders agree | A12, P5 |
| Outside the denominator | D2 (rejected, A11); an ending bar that opens the next repeat (invalid since owner decision M8, A56) | asserted | — |

Detection: the harness fails on the timeline before the grace fix (9 checks) and on the code before the end-of-score fix (the final-pickup checks). Not established: A10 (deferred, A29); browser or audible evidence; Guitar Pro imports.

## Render Score (MHD v1 → alphaTab 1.9.0, PR 4b)

Internal `toAlphaTab(doc, { settings? })` in `src/render/` (K1: not exported from the package entry point). It builds the **Render Score** only (ADR-0002 A5, A27): every MHD track, percussion included, for notation and hit-testing. It is not a Playback Score and must never be the source of MIDI playback or MIDI export: every track keeps alphaTab's default channels 0/0 as a placeholder (no channel allocation), no implicit repeat start is added (A10), and no `midiLoad` hook exists. Those are PR 4c.

### Evidence and its limits

| Evidence | What it shows | Tests |
|---|---|---|
| 11 hand-written synthetic MHD documents (`src/test-support/render-synthetic.ts`) | one mapping rule each: transposing staves, dynamics, ottava, percussion, endings 1–8, 1–10 and 1–32 (33, 34 and more: rejected), slurs, articulations, fermatas, values alphaTab changes in `finish()` | `intent.test.ts` (expected values worked out by hand) |
| The 4 MHD v1 fixtures of music-model and the 14 S4 MusicXML fixtures imported with `importScore` | the adapter on realistic documents | all of the below |
| Exact goldens of the complete serialized alphaTab model (`JsonConverter.scoreToJsObject`, generated alphaTab ids removed), diagnostics and validation issues for all 29 inputs (`fixtures/render/expected`) | any change of the built model is visible | `fixtures.test.ts` |
| Round trip MHD → Render Score → production `fromAlphaTab` → MHD′ on all 29 inputs | every difference is a loss named by a diagnostic or a listed importer normalisation; the losses per input are listed explicitly | `round-trip.test.ts` |
| Properties on all inputs | sounding pitch, id-map bijection, notated rhythm, determinism, deeply frozen input, fresh Score and fresh objects per call | `properties.test.ts` |
| Headless SVG rendering with alphaTab's `ScoreRenderer` in Node | no error event; every master bar, beat and note gets bounds; ending numbers 1–8 drawn, 9 and 10 not | `headless-render.test.ts`, `intent.test.ts` |
| The four adapter rules (default clef, drum-tab lines, brush without span, mixer rounding) | pinned values; drum-tab lines equal alphaTab's own alphaTex importer for the same notes | `defaults.test.ts` |
| alphaTab's built-in articulation table and global objects | the 94 built-in ids match alphaTab 1.9.0; Scores get fresh copies; a change to one Score or to a global object leaks nowhere; passes in shuffled order | `articulations.test.ts` |
| Strategy B regression oracle (A1): independent MHD → alphaTex → alphaTab's alphaTex importer, compared with the Render Score on the complete serialized model (see *Strategy B oracle* below) | Strategy A and alphaTab's own importer build the same model for all 29 inputs, except the pinned alphaTex gaps (D1, found here, is fixed) | `strategy-b.test.ts` |

| GP7 export → `importScore` → MHD′ on every Render Score input and the three export synthetic documents (`src/export/gp7-round-trip.test.ts`; internal round trip, not evidence that Guitar Pro opens the files) | every difference is a reported export or import loss (losses pinned per input), the GP7 reader's added spellings, or the later-staff transposition above; the 19 inputs without a writable track fail with `staff.stringed` for each track (A45) | `gp7-round-trip.test.ts` |
| One drum kit through every path (`src/integration/percussion-paths.test.ts`) | plain GM 40 and 40 + rimshot both stay GM 40 in the Render Score, the Playback Score MIDI, the NoteEvents, the GP7 file and its re-import; 38 + rimshot keeps articulation 91; the 40 + rimshot loss is reported once (aspect `all`) and passed to the export (rimshot on GM 40 is an open owner decision, ADR-0002 A6) | `percussion-paths.test.ts` |
| Public declarations emitted in memory from `tsconfig.build.json` | no declaration reachable from `index.d.ts` mentions `@coderline/alphatab` (negative control: internal ones do) | `public-declarations.test.ts` |

**Not verified:** rendering in a browser or in alphaTab's render worker, fonts and visual output (the headless render is Node evidence only); how alphaTab draws cross-voice and cross-staff slurs (they are set and render without an error, but the drawing is not inspected); alphaTex export of the Render Score (now MUSIC_ENGINE.md §4.6, verified by alphaTab's own reader only); conversion time on large documents. GP7 export: MUSIC_ENGINE.md §4.4 (ADR-0002 A44–A48); the source reading recorded here (alphaTab 1.9.0's GP7 writer drops every ending of a bar with ending 32) is confirmed by `src/export/gp7.test.ts`, and the export fails for such a bar. The round trip uses the production importer, which is independently tested; it is **not** the A1 Strategy B oracle, which is its own test-only PR (A27; *Strategy B oracle* below).

### Status legend

- **mapped**: held by the Render Score; covered by goldens, round trip and, where named, intent tests.
- **render-limited**: held by the Render Score, but alphaTab draws it incompletely (`render-limited`/warning).
- **reported**: not held, or held with a changed value; the conversion succeeds with the named diagnostic.
- **fails**: the conversion fails without a Score (`invalid-document` or `unsupported`/error).
- **adapter rule**: a value the adapter derives; documented here and in MUSIC_ENGINE.md §4.1b.

Losses without notation meaning are reported **once per document** with every affected MHD id (`info`); notation losses are reported per element with a `location` of MHD indices, which equal the indices of the generated alphaTab objects.

### Document, master bars and tracks

| MHD | alphaTab | Status | Diagnostic |
|---|---|---|---|
| invalid document (`validateDocument` errors) | — | fails (A1 gate) | `invalid-document`/error; issues returned separately |
| exception inside alphaTab | — | fails (A2) | `unsupported`/error, no exception text |
| `meta.*` | `title`, `subTitle`, `artist`, `album`, `music`, `words`, `tab`, `copyright`, `notices` | mapped | — |
| `extensions` | — | reported | `extension-ignored`/info per key |
| time and key signatures (changes only) | values on every master bar | mapped | — |
| `tempoChanges` | tempo automations (quarter notes per minute, ratio position) | mapped | — |
| `tripletFeel` (carried until changed) | per master bar | mapped | — |
| `repeatStart`, `repeatEnd.count` | `isRepeatStart`, `repeatCount` | mapped; no implicit start (A10 deferred, ADR-0002 A29) | — |
| `alternateEndings` 1–8 | 32-bit mask | mapped | — |
| `alternateEndings` 9–32 | mask bits kept | render-limited: alphaTab 1.9.0 draws numbers 1–8 only (`MaxAlternateEndings`; headless SVG checked) | `render-limited`/warning per bar |
| `alternateEndings` 33–99 | — (alphaTab reads the field as a 32-bit mask everywhere; the MIDI repeat logic would wrap pass 33 onto ending 1) | fails closed: no Score, never dropped, truncated or wrapped | `unsupported`/error per bar (master-bar id, `location.bar`) |
| `direction`, `section`, `isAnacrusis` | `addDirection`, `Section`, `isAnacrusis` | mapped | — |
| `fermatas` at an exact tick where a non-grace beat starts | `addFermata(tick)` | mapped (A4) | — |
| `fermatas` off the tick grid, without a beat, or not attached by alphaTab after `finish()` | — (never moved) | reported | `unsupported`/warning |
| `Track.name`, `shortName` | `name`, `shortName` (alphaTab fills an absent short name from the name in `finish()`) | mapped | — |
| `instrument.midiProgram`, `bank`, `mixer.mute`, `mixer.solo` | `playbackInfo` | mapped (not used for playback here) | — |
| `mixer.volume`, `mixer.pan` | `playbackInfo.volume`, `balance` in 17 steps | mapped; rounded | `approximated`/info (playback) when rounded |
| `instrument.family` | — | reported when the K4 table does not give it back from the program | `unsupported`/info |
| `color` | — (theme mapping is not part of PR 4b) | reported | `unsupported`/info |
| MIDI channels | `primaryChannel`/`secondaryChannel` 0/0 on every track | adapter rule: placeholder, never a playback allocation | — |

### Staves and bars

| MHD | alphaTab | Status | Diagnostic |
|---|---|---|---|
| `display.*` | `showStandardNotation`, `showTablature`, `showSlash`, `showNumbered` | mapped | — |
| `transpositionPitch` | `displayTranspositionPitch` (same sign); `transpositionPitch` stays 0 | mapped (A22: display only; sounding pitch property-tested) | — |
| concert key on a pitched or stringed staff | the staff's **written** key per bar (A22 `writtenKeySignature`) | mapped (intent: clarinet, horn, guitar, piano) | — |
| percussion staff | `isPercussion`, six drum-tab lines, C major | adapter rule | — |
| `stringed.tuning`, `capo` | `stringTuning`, `capo` | mapped | — |
| `stringed.fretCount` | — | reported | `unsupported`/info |
| `Staff.hand` | — | reported | `unsupported`/info |
| `clef` (bar 0 may omit it) | `clef` on every bar | mapped; bar 0 default: adapter rule (percussion neutral, bass F4, second keyboard staff F4, otherwise G2) | — |
| `ottava` | `Beat.ottava` on every beat of every voice of the bar, grace beats included; never `clefOttava` | mapped (A3, intent) | on a percussion or tab-only staff: `render-limited`/warning (ottava-not-displayed) |
| `sustainPedal` | `SustainPedalMarker` down/up at the ratio position | mapped (notation; playback is S7/PR 4c) | — |
| voices 1–4, empty voices | voices; an empty voice and the missing voices of a staff get an invisible placeholder beat (alphaTab needs the same voice count in every bar) | mapped | — |

### Beats

| MHD | alphaTab | Status | Diagnostic |
|---|---|---|---|
| `duration` (value, dots, tuplet) | `duration`, `dots`, `tupletNumerator`/`Denominator` | mapped (notated rhythm property-tested) | — |
| `grace` | `graceType`; alphaTab sets the grace duration from the size of its grace group in `finish()` | mapped; changed duration reported | `approximated`/warning |
| `dynamic` | effective A23 dynamic on every beat (per staff and voice number, score order) | mapped (intent: one voice only, absent voice, independent staves) | — |
| `text`, `lyrics` | `text`, `lyrics` | mapped | text removed by alphaTab (song-book mode only): `approximated`/warning |
| `rest` | a beat without notes | mapped | — |
| `effects.*` (vibrato, tremolo picking, pick stroke, brush with or without span, tap, slap, pop, fade-in, crescendo) | beat fields | mapped | — |
| `effects.brush` without `duration` | `brushDuration` 0 | adapter rule (`defaults.test.ts`): alphaTab has no model default; its MIDI generator plays span 0 without spread (playback meaning open for PR 4c) | — |
| `effects.whammy` | custom whammy points; alphaTab classifies them in `finish()` | mapped; a changed curve is reported | `approximated`/warning |

### Notes

| MHD | alphaTab | Status | Diagnostic |
|---|---|---|---|
| `pitch` (pitched staff) | `octave`, `tone` (sounding) | mapped (property-tested) | — |
| `string`, `fret` | alphaTab string (= tuning length − MHD string + 1), `fret` | mapped | — |
| `spelling` | written spelling (A22 `writtenSpelling`) forced with `accidentalMode` Force* (a spelling hint; key-signature accidentals still apply) | mapped (intent: D♭, C, D𝄫, G, C on a B♭ clarinet) | spelling not matching the pitch: alphaTab's default spelling, `unsupported`/warning; forced accidental dropped by alphaTab on a pre-bent note: `approximated`/warning; on a percussion note: `unsupported`/info |
| percussion `pitch` + `drumTechnique` | a fresh copy of alphaTab's articulation (92 half-open, 91 rimshot, 93/59 edge, 97/96/95/98 choke, 126 plain 59, plain keys by id) | mapped (intent; id 59 regression) | 42 + halfOpen → 92 (GM 46, A12): `approximated`/info; a technique without an articulation for the key (e.g. 40 + rimshot): plain key, `unsupported`/warning; a key without a built-in articulation: custom articulation with that key at a default staff position, `render-limited`/warning |
| `tiedFromPrevious` | `isTieDestination` | mapped | — |
| `Track.slurs` | `slurDestination`/`slurOrigin` | mapped (overlapping, nested, chained, cross-bar, cross-voice, cross-staff set; drawing of cross-voice/cross-staff **unverified**) | a slur sharing a start or an end with an earlier slur: `unsupported`/warning (A21) |
| `accent`, `staccato`, `tenuto` | `accentuated` Normal/Heavy/Tenuto, `isStaccato` | mapped | accent + tenuto: accent kept, `unsupported`/warning (A20) |
| `bend` | custom bend points; alphaTab classifies them in `finish()` | mapped; equivalent shapes (added duplicate points) are not reported | a changed curve: `approximated`/warning |
| `slideOut`, `hammerPullOrigin` | `slideOutType`, `isHammerPullOrigin` | mapped | dropped by alphaTab without a target note: `approximated`/warning |
| `slideIn`, `palmMute`, `letRing`, `deadNote`, `ghost`, `vibrato` | note fields | mapped | — |
| `harmonic` | `harmonicType`, `harmonicValue` (fret, or alphaTab's value for frets 2, 3, 8, 10); a natural harmonic without `fret` uses the note's fret (owner decision D1) | mapped | natural harmonic with neither fret: not in the Render Score, `unsupported`/warning (D1: no invented value) |
| `trill` (stringed) | `trillValue` = trill fret + open string + capo, `trillSpeed` | mapped | without string and fret: `unsupported`/warning |
| `fingering.right` | `rightHandFinger` | mapped | — |
| `fingering.left` | `leftHandFinger` (A49: 0 → `NoOrDead` −1, 1–4 unchanged, 5 → `Thumb` 0; absent → `Unknown` −2) | mapped (intent: all six values; golden `synthetic-fingering`; round trip; Strategy B) | 0 on a keyboard program (MIDI 0–7, 16–23): kept, not drawn by alphaTab, `render-limited`/warning; GP7: 0 not written (MUSIC_ENGINE.md §4.4) |
| `velocity` | — (alphaTab derives velocity from the dynamic) | reported | `playback-ignored`/info |
| `hand` | — | reported | `unsupported`/info |

### Round-trip normalisations (not losses)

The importer writes bar 0's clef explicitly (the adapter's default above), takes alphaTab's filled-in short name, writes dynamics only where the effective dynamic changes (A23: lossless), drops alphaTab placeholder voices, gets bends and whammy bars as equivalent curves, and lists slurs in score order of their starts, and writes the fret of a natural harmonic explicitly (owner decision D1: an absent fret is the note's fret). Ending 32 round-trips (`synthetic-endings-32`); documents with endings above 32 are rejected before conversion.

### Known alphaTab behaviour seen in the tests (not MHD semantics)

- `finish()` changes values it was given: grace durations from the grace-group size, bend and whammy classification, hammer-ons and slides without a target, the forced accidental of pre-bent notes, and in song-book mode let-ring visibility and "grad" texts. Each is checked after `finish()` and reported (`src/render/finished.ts`).
- The only public way to read alphaTab's built-in articulation table is an alphaTex import, which resets alphaTab's global id counters and hands out global objects. The table is read once, before the first build, and kept as value snapshots.
- alphaTex with an articulation id alphaTab does not know registers an empty entry, and `finish()` then throws (seen while reading the table); such ids are never parsed. For a GM key without a built-in articulation the adapter registers a custom articulation instead of a raw id: alphaTab finds no articulation for an unknown raw id, so it has no staff position or note head for it.
- A raw articulation id (instead of an index into the track's articulations) renders, but alphaTab's GP7 exporter writes wrong instruments for it (S2); the adapter always uses indices.

## Strategy B oracle (ADR-0002 A1; test-only, after PR 4b)

Test support in `src/test-support/strategy-b/`, tests in `src/render/strategy-b.test.ts`; never a production dependency and not part of the build. Run with `pnpm --filter @musichub/music-engine test` (or `npx vitest run src/render/strategy-b.test.ts` in the package).

**What it verifies.** For each of the 29 Render Score inputs, Strategy B writes alphaTex 1.9 from the MHD document and alphaTab's own importer (`ScoreLoader.loadAlphaTex`) builds a Score. That Score and the production Render Score (`toAlphaTab`, Strategy A) are compared on the **complete serialized model** (`JsonConverter.scoreToJsObject`, alphaTab's generated ids removed, note references replaced by position): every field of master bars, tracks, articulation registrations, staves, bars, voices, beats and notes. A difference fails with the input, the model path, the MHD id (through Strategy A's id map) and both values.

**Independence.** The generation (`alphatex.ts`, `reduce.ts`, `oracle.ts`) imports only alphaTab and music-model *types*; a test enforces this and that it neither builds model objects nor calls `toAlphaTab`, `validateDocument`, `writtenKeySignature`, `writtenSpelling` or `effectiveDynamics`. It derives the written key and spelling (A22), effective dynamics (A23), fermata placement (A4), ottava (A3), tenuto and slurs (A20, A21), the default clef and brush span (§4.1b adapter rules) and the mixer steps again from the specifications, writes alphaTex keywords instead of model enums, names percussion articulations by alphaTab's names (A12) and reads which GM keys have a same-numbered articulation from alphaTab itself. Unlike the S2 spike oracle (ADR-0002 A1: "not a fully independent oracle"), it shares no mapping table or helper with Strategy A. Shared on purpose: the MHD input, alphaTab and the serializer used to compare (`alphatab-json.ts`). The comparison checks how alphaTab's model is built and the specified semantics as written twice; a semantic rule both implementations misread the same way, or a rule the specifications leave open, is not caught.

**Normalised field.** Only the MIDI channels: alphaTex has no channel syntax and alphaTab's importer assigns its own (A5), while the Render Score keeps the placeholder 0/0 (A27), which is checked separately for every input.

**alphaTex gaps (pinned per input).** What alphaTex 1.9.0 cannot express is removed from a copy of the input, and both strategies are compared on that copy; the test pins every gap and checks that nothing else is removed.

| Gap | Why | Inputs |
|---|---|---|
| GM keys without a built-in articulation (27, 91) | alphaTex names built-in articulations only; an unknown number makes the importer throw | `synthetic-percussion` (2 notes) |
| Ending 32 | alphaTex `\ae` accepts 1–31 although the mask holds 32 | `synthetic-endings-32` (1 bar) |
| Cross-staff slurs, slurs ending in an earlier-written voice | alphaTex links a slur name within one staff, from the note written first (voice by voice) | `synthetic-slurs` (2), `mhd-notation-semantics` (1) |
| A natural harmonic whose `harmonic.fret` differs from the note fret (the explicit fret is removed in the compared copy, leaving the D1 fallback) | alphaTex `nh` takes no value; alphaTab derives it from the note fret | none of the 29 inputs; a focused test |
| Left-hand finger 0 (open string / no finger, A49; only `fingering.left` is removed in the compared copy) | alphaTex `lf` takes 1–5 (thumb … little); it has no form for `NoOrDead` | `synthetic-fingering` (2 notes); fingers 1–5 are compared, and a thumb / open-string swap is detected (focused test) |

Endings above 32: Strategy A fails closed and Strategy B builds no Score either (tested).

**Detection (controlled tests).** Deliberate changes are each found with path, MHD id and values: a wrong fret, a wrongly registered percussion articulation (the S2 id 59 defect class), a changed alternate-endings mask, a dynamic in one voice only on the Strategy B input, an unlinked slur. Determinism: the same alphaTex and the same comparison on a second run.

**Discrepancy found and resolved:**

| Id | Input | Field | Strategy A (before) | alphaTab's importer (B) | Resolution |
|---|---|---|---|---|---|
| D1 | `mhd-guitar-basic`, note `GA0000000307` (string 1, fret 12, natural harmonic without `harmonic.fret`) | `harmonicValue` | 0: `displayValue` 78, an octave below alphaTab's convention | 12 (from the note's fret, as alphaTab's alphaTex, GP and MusicXML importers do): `displayValue` 90 | Owner decision D1 (2026-12-01): a natural harmonic without `harmonic.fret` uses the note's fret; an explicit `harmonic.fret` wins; with neither no value is invented (`unsupported`/warning). Natural harmonics only. Fixed in `src/render/bars.ts`; Strategy A now gives 12 / 90 and the oracle reports no difference. |

Evidence: `intent.test.ts` (*natural harmonics without a harmonic fret*: explicit fret wins, note-fret fallback, artificial and pinch unchanged, neither fret reported, the GA0000000307 regression), `strategy-b.test.ts` (*owner decision D1*: agreement on the fixture with the value taken from alphaTab's alphaTex import of `nh`, agreement at note frets 5, 7 and 12 and on a pitched note without a fret, the `nh` gap), the `mhd-guitar-basic` golden (`harmonicvalue` 0 → 12) and the round trip (the importer's explicit fret equals the D1 fallback). Not covered by any input: natural harmonics at note frets where alphaTab's importer uses another node value than the adapter's table (14 and 15 → 14.7, 21 and 22 → 21.7, frets without a natural node → 12); the oracle would report such a difference.

**Not covered (Render Score part):** the Playback Score and MIDI (now covered by the *Playback Score* part below), the GP7 round trip and the other export checks of A1's upgrade list, MIDI absence of sustain pedal and fermatas, the alphaTex gaps above, and the conversion diagnostics (checked by the goldens and intent tests, not by B).

### Strategy B oracle: Playback Score (PR 4c)

`strategyBPlayback` (in `src/test-support/strategy-b/oracle.ts`) builds the Playback Score of the same input independently. It works out which tracks play and their channels from the oracle's own reading of A5/A28 P2–P4 (`strategy-b/channels.ts`), writes those tracks as alphaTex with the Playback brush default (`bu`/`bd` without a value, so alphaTab's importer computes the span), imports the text with alphaTab, and then sets the planned channels on the imported tracks. Tests: `src/render/strategy-b.test.ts` (*Playback Score*).

| What | How it is checked | Result |
|---|---|---|
| Complete serialized model, **channels included** (33 inputs: the 29 Render inputs and 4 Playback synthetic documents) | `compareScores(…, 'compare')`, with no field normalised | agree on all 33 |
| MIDI alphaTab generates from both Scores (note on/off with tick, track, channel, key, velocity; program and tempo events) | `midiEvents` | equal on all 32 |
| Brush default | B's alphaTex has a bare `bd`/`bu` for Playback and `bd 0` for Render | as specified |
| Detection | a wrong channel (model path, MHD track id, and the MIDI), a wrong brush span, a track that should have been excluded | each found |

**What alphaTex cannot represent, and what covers it instead:**
- **Channels.** alphaTex has no channel syntax, so B's channels are the oracle's second reading of the rules, not alphaTab output. The comparison therefore checks the production allocation against that independent re-implementation. `playback/playback-score.test.ts` adds hand-written expectations: 1, 3, 7, 8 and 15 melodic tracks, percussion, sharing and exclusion past the 15-channel capacity, and never channel 9 for 1–40 melodic tracks.
- **Sustain pedal in the MIDI.** It is applied after generation, and alphaTex has no MIDI pedal. The pedal markers themselves are in both models and are compared. The playback pedal is covered by `playback/pedal.test.ts`, with hand-computed ticks and an offline-synthesizer check.
- **The `midiLoad` hook** (fail-closed paths, channel state, detach): covered by `playback/hook.test.ts`.

The Render Score part of the oracle is unchanged.

## Playback Score (PR 4c; ADR-0002 A28, A29; MUSIC_ENGINE.md §4.1c)

Internal `toPlaybackScore` and the `midiLoad` hook module in `src/playback/`. Nothing here is exported, and there is no `PlaybackController` or clock.

| Area | Evidence | Tests |
|---|---|---|
| Channel plan (P2), percussion on 9 (P3), sharing past capacity (P4), exclusion with an `engine-policy` warning, excluded tracks staying in the Render Score with 0/0, determinism | expectations written by hand for 1, 2 + drums, 3, 7, 8, 15 + drums, 16 and 19 tracks; never channel 9 for 1–40 melodic tracks | `playback/playback-score.test.ts` |
| Separate Score; Render Score and MHD unchanged; id map | for all 29 Render inputs: the serialized Render Score and the input JSON are identical before and after `toPlaybackScore` | `playback/playback-score.test.ts` |
| Brush without a span (P1) | Playback 80 / 40 (quarter-note chord of 3 notes / triplet-eighth chord of 2 notes), a given 1/16 span stays 240, Render stays 0 | `playback/playback-score.test.ts` |
| A10 deferred (A29) | the `\|: 1 2 :\| 3 4 :\|` pattern plays alphaTab's order `0 1 2 1 2 3 4 1 2 1 2 3 4 5`, identical to the Render lookup, with the warning; no warning with an explicit start, for the first repeat end, or for several repeat ends of one ending group; the ambiguous ending-bar case warns without inferring an order | `playback/playback-score.test.ts` |
| Sustain pedal (P5, whole keyboard track) | ticks worked out by hand: an open pedal released at the end of the last *played* bar with alternate endings and with D.C. al Fine (not the last written bar), every note-on with a note-off and none after the last event; a before-beat grace tick shift (120) applied to pedal ticks; pedal only on the lower staff or only on the upper staff (both staves held), OR of two staves at different times, overlapping intervals across staves and bars, simultaneous conflicting transitions (same result with the staves swapped), two keyboard tracks independent, a guitar track unaffected, invariant 10 rejects a non-keyboard pedal, rules 1–4 with boundaries (a note ending at pedal-down or starting at pedal-up is not held), several intervals, a repeated key (note-off placed before the new note-on at the same tick), each playback pass of a repeat; the canonical grand-staff fixture holds notes of both staves | `playback/pedal.test.ts` |
| Pedal in offline synthesis | alphaTab's AlphaSynth with its bundled soundfont in Node: an eighth-note C4 under a pedal still sounds at 1.0–1.5 s, and without the pedal it is silent; it decays after pedal-up | `playback/pedal.test.ts` |
| Repeated key through alphaTab's serialization | the note-off before the new note-on at the same tick survives a `JsonConverter` round trip (alphaTab documents its worker transfer `MidiFileWire` as decoding to the same content; `MidiFileWire` itself is internal and not exercised), the same on repeated builds; offline synthesis of the round-tripped MIDI: the new note sounds and is held. The player MIDI is not written as SMF (it holds MIDI 2.0 bend events, which SMF 1.0 cannot) | `playback/pedal.test.ts` |
| Hook: Playback MIDI replaces Render MIDI synchronously in `midiLoad`; Render time axis (tick shift caused by a grace note of an excluded track, tempo events, every note-on resolves to its track's Render beat) | fake `AlphaTabApi` with alphaTab's real MIDI generator | `playback/hook.test.ts` |
| Hook: fail closed (no Playback build, a throw, a larger tick shift), stale state cleared, transposition pitches and channel volumes re-applied in a microtask and on `playerReady`, nothing after `detach` | fake `AlphaTabApi` | `playback/hook.test.ts` |
| Hook: Playback volumes win over a simulated alphaTab Render volume handler registered first (fails if the hook's `playerReady` restore is removed, checked by a temporary mutation); repeated attach/detach cycles leave no listener; two attachments independent; a second load before the first microtask ends in the second load's state; detach before a queued microtask then re-attach; attaching after a load leaves the loaded Render MIDI until the next load (attach-before-first-load contract) | fake `AlphaTabApi` | `playback/hook.test.ts` |
| Channel-level mute and solo mechanism (not a playback feature: nothing applies MHD `mixer.mute`/`solo` yet, see below): muting the channels of a Playback track; P4 shared melodic channel muted together; P3 percussion muted together; an excluded track reaches no channel | offline synthesis with `setChannelMute`/`setChannelSolo`, energy per bar | `playback/hook.test.ts` |

**Not verified:**
- Listening. Offline synthesis renders the same synthesizer alphaTab uses, but nobody heard it: **the owner's listening check of the sustain pedal (A18) and of mute/solo is still required.**
- A browser run with the real `AlphaTabApi`. No Playwright test was added, because the existing harness lives in the S7 spike and wiring it here would need an attach API that A28 P6 excludes. Playwright WebKit would not be Safari evidence anyway.
- The `exportAudio` bypass (A8.6), count-in, metronome, playback ranges, looping and backing tracks with the hook.
- The cost of building two Scores and two MIDI files per load (A5 open question 7).
- Pedal markings in a pickup bar, where MHD positions refer to the nominal bar length: the order rule is defined, but no fixture or test exercises this case, and no pickup-bar behaviour is assumed.
- MHD `mixer.mute`/`mixer.solo` in playback: carried into the Playback Score model, not applied (no `PlaybackController` in PR 4c; alphaTab does not apply `isMute`/`isSolo` on load).
- Real browser lifecycle: all hook lifecycle tests use a fake `AlphaTabApi` in Node; the handler order of the real API is taken from alphaTab 1.9.0's source.

## Playback clock driver (alphaTab player events → clock; MUSIC_ENGINE.md §5.1)

Internal `driveClock` in `src/playback/clock-driver.ts`; not exported. The clock itself is tested in `src/playback/clock.test.ts`.

| Area | Evidence | Tests |
|---|---|---|
| Player state → transport (playing, paused, stopped) | fake events | `playback/clock-driver.test.ts` |
| Speed (`modifiedTempo / originalTempo`) and effective tick rate (`modifiedTempo × PPQ / 60`) per event; no second application of the speed; an event without usable tempos rejected as invalid | fake events with hand-computed values | `playback/clock-driver.test.ts` |
| Score end from `midiLoaded` (score ms at the load speed, ticks); an emptied MIDI holds at 0; an unusable end removes the clamp | fake events | `playback/clock-driver.test.ts` |
| Detach (idempotent, listeners removed, nothing after it); two drivers independent; `AlphaTabApi` is a valid target (type check) | fake events | `playback/clock-driver.test.ts` |
| Real event stream: tempo change 120 → 60 bpm, speed change 1 → 2, end of the score; prediction before each event under one tick and exact in score ms within a tempo; no rejected event; alphaTab's MIDI division equals the MHD `PPQ` | alphaTab's AlphaSynth with its bundled soundfont on the offline output, stepped by the test (no audio output) | `playback/clock-driver.test.ts` |

**Not verified:** the real `AlphaTabApi` and its worker or audio-worklet event timing, any browser (Chromium, WebKit, Safari, Firefox), sync points and backing tracks, one-time MIDI previews. There is no `PlaybackController`: nothing attaches the driver outside the tests.

## PlaybackController (MUSIC_ENGINE.md §5; ADR-0002 A30–A32)

Internal `createPlaybackController` in `src/playback/controller.ts` with `mix.ts` and `renderer.ts`; the contract types are exported. Evidence levels: **unit** = a fake alphaTab API (MIDI from alphaTab's real generator; the worker's `midiLoaded` and `readyForPlayback` delivered by the test), **offline synth** = alphaTab's AlphaSynth with its bundled soundfont on the offline output, behind `offlineApi`, which reproduces the API's MIDI load order (no audio output). **Browser** and **listening**: none.

| Area | Unit | Offline synth |
|---|---|---|
| Renderer boundary: the injected renderer is called with the document id, the document and an opaque Render Score; synchronous and asynchronous renderers; a throw or rejection fails the load | `controller.test.ts` | the all-tracks renderer in every test |
| Load lifecycle: `loading` until `midiLoaded` and ready; waits for `readyForPlayback`; invalid document changes nothing; superseded and disposed loads; MIDI of a Score without a build fails closed | `controller.test.ts` | fail closed: nothing plays, the clock stays at 0 |
| Playback MIDI unchanged through the controller (sustain pedal, brush default, repeat order) | — | `controller-offline.test.ts`: note on/off identical to PR 4c's Playback MIDI |
| Transport: play, pause, stop, seek, speed; refusals (not ready, failed, alphaTab `play()` false, invalid seek and speed) | `controller.test.ts` | play to the end, speed change continuous, stop reset to 0; pause holds, play resumes |
| Clock: rate and speed from the event; a load is a seek to 0; events of an earlier MIDI and of the new load's stop refused; empty MIDI holds at 0; stable clock object | `controller.test.ts` | the clock follows the player |
| Settings by document id: same id keeps overrides and speed, removed tracks lose theirs, another id resets; a failed load keeps them | `controller.test.ts` | same id stays muted, another id plays |
| Channel reset and re-application after every MIDI load (reset before any new mute; pitches re-applied after the reset; the hook's microtask ends with the controller's settings) | `controller.test.ts` | switching documents leaves no channel muted |
| Shared channels: last track wins for mute and solo with an `engine-policy` warning (percussion channel 9 and a shared melodic channel); volume last track wins without a diagnostic; a session change applies to every sharer; excluded track: no channel operation | `controller.test.ts` | — |
| Mute, solo and volume in the synthesizer | — | `controller-offline.test.ts`: energy with one track muted, the other soloed and the other at volume 0 agree; both muted is silent |
| Dispose: listeners removed (stable listener counts over repeated loads), idempotent, no rewrite and no clock movement afterwards | `controller.test.ts` | — |
| The real `AlphaTabApi` type satisfies the controller and renderer targets; only `DIAGNOSTIC_CODES` and `importScore` are runtime exports | `controller.test.ts` (compile-time and runtime) | — |

**Not verified:** the real `AlphaTabApi` at run time (drawing, worker and audio-worklet messaging and timing, its pause handler's seek to the beat start), any browser (Chromium, WebKit, Safari, Firefox), listening (A18: sustain pedal, mute and solo), loops, count-in, metronome, backing tracks, `exportAudio`, a Render Score with a tick shift through the controller, a renderer that never renders (the load waits until superseded or disposed).

*Update (2026-12-17; the list above records the PlaybackController PR's evidence):* the real `AlphaTabApi` now runs in Playwright Chromium, Firefox and WebKit through `createBrowserPlayback` (PR #42 and later), with loops, count-in and metronome (PR #70) and render readiness (PR #78: a load is ready only when drawn; a renderer that never answers keeps the load loading, MUSIC_ENGINE.md §5 *Render readiness*). Still not verified: Google Chrome, a Firefox release, Safari, listening (A18: sustain pedal, mute and solo), backing tracks, `exportAudio` — the procedures are in `docs/audits/2026-12-17-phase1-rc/`.

## MHD timeline vs alphaTab 1.9.0 (ADR-0002 A36–A41)

The timeline is `music-model`'s (`buildTimeline`); this section records what alphaTab plays for the same documents. Tests: `src/playback/timeline-parity.test.ts` (alphaTab's `MidiFileGenerator` played bar order and its sequencer's MIDI end time; Node only) and `src/playback/playback-score.test.ts` (warnings).

| Structure | MHD timeline | alphaTab 1.9.0 | Playback Score diagnostic |
|---|---|---|---|
| Ending groups with several repeat ends, endings out of order, final bracket written first, no repeat start (A36) | pass rule | same order and end time | none |
| Explicit repeat starts, D.S. al Coda, D.C. al Fine, a tempo carried across a repeat (A34) | MHD order | same order and end time | none |
| The ported S5 order scenarios (spike S5, own work): sequential, repeats, repeat without start, volta, multi-bar volta, D.S., D.C., D.C. al Fine, coda, D.C. al Coda, segno into a repeat, jump inside a repeat, segno segno and double coda, fermatas | the spike's hand-derived order | same order and end time; **note-on parity**: every note-on of the Playback Score MIDI at the tick and key derived from the timeline alone (also for every case above with the same order; a negative control shows a wrong order is caught) | none |
| Repeat end without its own start after an earlier repeat (A10 patterns, A37) | invariant 7 | its repeat group restarts at every closing | `unsupported`/warning `masterBar.repeatEnd` (A29) |
| Ending bar after the group's last repeat end, not listing the final pass (A38) | skipped | played on the final pass | `unsupported`/warning `masterBar.alternateEndings` |
| Repeat end without its own start after an ending group (A39) | repeats from the bar after the group | not repeated | `unsupported`/warning `masterBar.repeatEnd` (A29, A39 wording) |
| Tempo change at a fractional tick (A40 revised) | fractional tick, as alphaTab | same end time | none |
| Pickup bars: tuplets, triplets, double dots, before-beat and on-beat graces (A33, A40 revised) | alphaTab's per-beat layout (e.g. 959 for seven 7:4 sixteenths, 1080 with a leading eighth grace) | same length (`MasterBar.calculateDuration`) and end time | none |
| Before-beat grace at the very start (tick shift) | `leadInTicks` = alphaTab's tick shift; score ticks unshifted (grace before tick 0); 0 ms at score tick `-leadInTicks`; bar 0's own tempo changes `leadInTicks` earlier | same tick shift, same tick lookup bar starts, same MIDI end time (regular first bar, pickup with the grace counted twice, tempo change inside bar 0) | none |
| Grace lengths from the group size (MUSIC_ENGINE.md §3.5 *Grace notes*; fixed 2026-12-09) | one grace 120 ticks, two 60 each, three or more 30 each, whatever the written value | same tick shift for the Render and Playback MIDI on 19 grace scenarios (groups of 1 to 10, mixed before-beat and on-beat runs, dotted and triplet written values, trailing graces in a pickup) and all 29 Render Score inputs; same end time; NoteEvents at the Playback MIDI's note-ons (`grace-timing.test.ts`) | none (before the fix: one 16th grace gave a 60-tick lead-in, alphaTab 120) |
| Tempo change or pedal marking after the real end of a pickup that is the last bar played (fixed 2026-12-09; MUSIC_ENGINE.md §3.5 *End of the score*) | ends at the bars' end (500 ms for a one-quarter pickup with a change at 1/2 of a 4/4 bar); no tempo point at or after `totalTicks`; such pedal markings ignored | the player's MIDI (hook path, alphaTab's offline synthesizer) ends at the same tick and ms; no tempo event at or after it; the MIDI export ends there too (`score-end.test.ts`, ten documents) | none (before the fix: the player and the export ended at the tempo event, 1000 ms) |
| Ending bar that opens the next repeat | invalid MHD since M8 (`alternate-ending-opens-repeat`); no Render or Playback Score | (observed before M8) the second repeat is not repeated | none: resolved by owner decision M8 (A56) |

**Not verified:** note events, the S5 parity criterion, any browser, and audio.

## NoteEvents (ADR-0002 A42–A43; MUSIC_ENGINE.md §3.5)

`buildNoteEvents` in `src/playback/note-events.ts`; tests in `src/playback/note-events.test.ts` (Node only). Because the events come from alphaTab's own MIDI generator, agreement with alphaTab is largely by construction; the comparisons check the attribution to MHD notes, the canonical order and the placement on the timeline.

| Area | Evidence |
|---|---|
| Staccato, let ring, palm mute, dead and ghost notes, accents, hammer-on/pull-off, ties, legato slide (no target event), before-beat and on-beat graces, chord, tuplets | note-ons, lengths and keys equal to an independent alphaTab run (`AlphaSynthMidiFileHandler`) |
| Trill (alternating note and trill keys) and tremolo picking (repeated key) | equal to alphaTab; `subIndex` 0… in note-on order; independent per occurrence |
| Velocity (dynamic, accents) | equal to alphaTab's note-on velocities; `Note.velocity` ignored, its `playback-ignored` diagnostic kept |
| Brush | onsets equal to the Playback Score MIDI (P1 span), not the Render span 0 |
| All 29 Render Score inputs (11 synthetic, 4 MHD fixtures, 14 MusicXML) | every note-on equal to alphaTab; percussion compared without the key (A12) |
| Percussion key (A12) | MHD GM key (42 + half-open stays 42; alphaTab plays 46) |
| Hands; all tracks (also one left out of the Playback Score); lead-in (−120 ticks, 0 ms); sustain pedal not lengthening; ties across a repeat return and a D.S. al Fine (diagnostic, written-order lengths); an A29 order (events in MHD order, diagnostic); a refused timeline | hand-written expectations |

**Not verified:** audio, browsers, the independent S5 scenario harness (not ported), tempo-dependent lengths (dead notes, palm mute) when alphaTab's order differs from MHD's.
