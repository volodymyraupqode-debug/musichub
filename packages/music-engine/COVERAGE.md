# music-engine coverage matrix — import (alphaTab 1.9.0 Score → MHD v1)

Phase 1 PR 4a (MUSIC_ENGINE.md §4.1a–4.2, ADR-0002 A17, A26). This file covers the **import direction only**; export columns are added with `toAlphaTab` and the exports. It states what the importer does and what the tests in `src/import/` show; it makes no claim beyond that evidence.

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
| `tempoAutomations` (`ratioPosition`, `value`, `text`) | `tempoChanges` | mapped (F: mx05) | not on a whole tick: `approximated`/warning (S); no tempo at bar 0 start → 120 bpm, `approximated`/info (S); bpm outside 20–400 fails validation |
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
| `leftHandFinger` | — | reported until the A6 numbering is decided (S; K13) | `unsupported`/warning |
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
