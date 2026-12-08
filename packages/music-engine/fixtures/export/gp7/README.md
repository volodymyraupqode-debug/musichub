# GP7 export fixtures

Guitar Pro 7 files (`.gp`) written by the production `exportGp7` of `@musichub/music-engine` (ADR-0002 Amendment 19, A44–A48; MUSIC_ENGINE.md §4.4), each with its diagnostics (`<name>.json`). They are not hand-made: `src/export/fixtures.test.ts` exports every source document again and requires the result to equal the committed file **byte for byte**. Failure cases have a `.json` only.

The sources are this repository's own test documents (hand-written synthetic MHD, the canonical MHD v1 fixtures of `music-model`, and the original MusicXML fixtures of `fixtures/import`); all are own work.

## Regenerate

```bash
cd packages/music-engine
UPDATE_GOLDEN=1 pnpm vitest run src/export/fixtures.test.ts
pnpm exec prettier --write fixtures/export
```

Review the diff before committing. A change of a `.gp` file without a deliberate change of the exporter, the Render Score or alphaTab is a regression.

## Inventory

| Fixture | Source | Checks |
|---|---|---|
| `band.gp` | `bandDocument` (export synthetic) | 2-staff guitar (tab + standard, standard tuning), 4-string bass, drums; channels 0/1, 2/3, 9/9; ottava 8va (bar 2, first guitar staff); tenuto with accent (accent kept); half-open hi-hat on GM 42; piano left out; three slurs left out; an unplaced fermata |
| `many-guitars-16.gp` | `manyGuitarsDocument(16, [25, 26])` | drums + 16 guitars: one channel per track, the 16th shares the channels of guitar 2 (same program 26) |
| `guitar-endings-31.gp` | `guitarEndingsDocument(31)` | a repeat with 31 passes: endings 1–30 on bar 2, ending 31 on bar 3 |
| `mhd-guitar-basic.gp` | music-model `guitar-basic` | the guitar techniques of `packages/music-model/fixtures/v1/guitar-basic.mhd.json` |
| `mhd-band-repeats.gp` | music-model `band-repeats` | guitar, bass, drums with repeats and endings; the keyboard track is left out |
| `synthetic-finished.gp` | Render Score `finished` | grace groups, bends, whammy, effects alphaTab changes (see its JSON) |
| `synthetic-percussion.gp` | Render Score `percussion` | drum techniques, half-open hi-hat 42 and 46, custom keys, ottava on percussion |
| `synthetic-fingering.gp` | Render Score `fingering` | left-hand fingers (A49) 1–5 on a guitar, written as GPIF `LeftFingering` I, M, A, C, P; finger 0 (open string) left out with a warning; right-hand a and m; the piano track left out (A45) |
| `gp7-features.gp` | `gp7FeatureDocument` (export synthetic) | the GP7 compatibility matrix: drop-D guitar with capo 2 written an octave up, 5-string bass, drums; chords, dotted values, a triplet, ties, graces, slides, hammer-on, bend, vibrato, harmonic, palm mute, let ring, dead and ghost notes, accents, tenuto, both hands' fingering, dynamics, text, lyrics, two voices, tremolo picking, pick stroke, brush, tap, slap, pop, whammy, fade-in, crescendo, trill, ottava; tempo, key and time changes, triplet feel, a section, a repeat with two endings, segno, Fine, D.S. al Fine, a fermata |
| `gp7-variants.gp` | `gp7VariantsDocument` | a pickup bar, A minor (three flats, minor), a tempo label, all six harmonic types, every slide, three voices, double dots, a 5:4 tuplet, tremolo 8 and 32, a brush without a span, decrescendo, ppp and fff, every metadata field, a short name, mixer volume and pan, bank 8 |
| `staff-transposition.gp` | `staffTranspositionDocument` | two two-staff guitars: both staves an octave up (kept); staves that differ (the file holds the first staff's: reported) |
| `musicxml-mx08-guitar-tab.gp` | `fixtures/import` mx08 | TAB staff, chord |
| `musicxml-mx11-percussion.gp` | `fixtures/import` mx11 | percussion from MusicXML |
| `mhd-notation-semantics.json`, `mhd-piano-grand-staff.json`, `unstrung.json` | — | failures: every track has a staff without strings (A45) |
| `guitar-endings-32.json` | `guitarEndingsDocument(32)` | failure: ending 32 (A47) |

## What has been verified

- **Automated, structural** (`src/export/gp7.test.ts`): the files are ZIP containers with `VERSION` `7.0` and a `Content/score.gpif` of `GPVersion` 8.1.3 written by alphaTab 1.9.0; tracks, tunings, programs, channels, endings and ottavas read from the GPIF; no fabricated tuning; no slurs or legato; the left- and right-hand finger letters of `synthetic-fingering.gp`.
- **Internal round trip**: alphaTab 1.9.0 re-imports the files. alphaTab writes and reads them, so this is **not** independent evidence that Guitar Pro or any other application opens them (OQ2).
- **Not verified:** opening any of these files in Guitar Pro 7 or 8, or in any other application. The Phase 1 exit criterion "GP7 and MIDI exports open in third-party apps" is **not met** until the owner has done the checks below.

## Manual check (owner, Guitar Pro 7 or 8)

Open each `.gp` file and record the application, its version, the operating system and the result per line.

1. Every file opens without an error or a repair prompt.
2. `band.gp`
   - Three tracks named Guitar, Bass, Drums; no Piano.
   - Guitar: two staves, both standard tuning E A D G B E; tab and standard notation; bar 2 of the first staff under an 8va line.
   - Bass: 4 strings E A D G.
   - Drums: a drum kit on MIDI channel 10 (zero-based 9); the first hi-hat is half-open.
   - Guitar and bass on separate channels (the file holds zero-based 0/1 and 2/3).
   - Bar 2, beat 3 of the first guitar staff: an accent, no tenuto.
   - No slurs anywhere.
   - Title "Export band", artist "MusicHub test fixture"; tempo 120; 4/4; C major.
3. `many-guitars-16.gp`: 17 tracks; guitar 16 shares its channels with guitar 2 and both sound with the same instrument (zero-based MIDI program 26, General MIDI "Electric Guitar (jazz)").
4. `guitar-endings-31.gp`: a repeat; endings 1–30 over bar 2 and 31 over bar 3; playback plays the repeat 31 times.
5. `mhd-guitar-basic.gp` and `synthetic-finished.gp`: the techniques of their source documents appear on the right notes; the approximations listed in their `.json` are the only differences.
6. `synthetic-percussion.gp` and `musicxml-mx11-percussion.gp`: the drum notes sit on the expected instruments.
7. `musicxml-mx08-guitar-tab.gp`: TAB staff, the five-note chord in bar 2.
8. `synthetic-fingering.gp`: one guitar track; bar 1 shows no left-hand finger on the first note (open A string, MHD 0 is not in the file), then index, middle, ring (1, 2, 3) with right-hand *a* on the second note; bar 2 shows little (4), thumb (T or P, as Guitar Pro shows the thumb) on the staccato note, a note without fingering and a note with right-hand *m*. Record how Guitar Pro labels each left-hand finger.
9. `gp7-features.gp` and `gp7-variants.gp`: each technique of the inventory row appears on its note or beat; the repeat plays twice with endings 1 and 2; D.S. al Fine returns to the segno and stops at Fine; the guitar shows drop D (D A D G B E) with capo 2; the bass has 5 strings; the variants file shows every metadata field, the short name "Gtr." and the bank. Record anything Guitar Pro shows differently.
10. `staff-transposition.gp`: in both tracks both staves are written an octave above the sound (the second track's second staff was not transposed in MusicHub; the file cannot say so).
11. Playback in Guitar Pro of each file: every track sounds with its instrument; no two tracks share a channel except in `many-guitars-16.gp`.

Report the results to the repository owner; ROADMAP.md records the outcome.
