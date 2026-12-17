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
| `percussion-kit.gp` | `percussionKitDocument` | drums with custom keys 91, 92, 126 (their numbers belong to built-in pieces: written with input numbers 0, 1, 2) and 27 (keeps 27), the built-in rim shot (38 + rimshot, input 91), kick and snare under an 8va (left out, warning); a guitar with an 8va bar (written) |
| `musicxml-mx08-guitar-tab.gp` | `fixtures/import` mx08 | TAB staff, chord |
| `musicxml-mx11-percussion.gp` | `fixtures/import` mx11 | percussion from MusicXML |
| `mhd-notation-semantics.json`, `mhd-piano-grand-staff.json`, `unstrung.json` | — | failures: every track has a staff without strings (A45) |
| `guitar-endings-32.json` | `guitarEndingsDocument(32)` | failure: ending 32 (A47) |

## What has been verified

- **Automated, structural** (`src/export/gp7.test.ts`): the files are ZIP containers with `VERSION` `7.0` and a `Content/score.gpif` of `GPVersion` 8.1.3 written by alphaTab 1.9.0; tracks, tunings, programs, channels, endings and ottavas read from the GPIF; no fabricated tuning; no slurs or legato; the left- and right-hand finger letters of `synthetic-fingering.gp`.
- **Internal round trip**: alphaTab 1.9.0 re-imports the files. alphaTab writes and reads them, so this is **not** independent evidence that Guitar Pro or any other application opens them (OQ2).
- **Independent reader: MuseScore 4.7.8** (2026-12-09, below): every file opens and most of the music reads as written. MuseScore is not Guitar Pro; its results say nothing about how Guitar Pro reads the files.
- **Not verified:** opening any of these files in Guitar Pro 7 or 8. The Phase 1 exit criterion "GP7 and MIDI exports open in third-party apps" is **not met** until the owner has done the checks below.

## Independent reader check: MuseScore 4.7.8 (2026-12-09)

**Environment.** MuseScore 4.7.8 (revision `f40e076`), installed with Homebrew (`brew install --cask musescore`, the official musescore.org build), on macOS 26.7.3, x86-64. Nothing of MuseScore is in the repository. The files are the committed fixtures at commit `a6beb03`.

**Procedure** (reproducible; work on copies outside the repository):

```bash
M="/Applications/MuseScore 4.app/Contents/MacOS/mscore"
mkdir -p /tmp/gp7-check && cd /tmp/gp7-check
for f in <repo>/packages/music-engine/fixtures/export/gp7/*.gp; do
  "$M" -o "$(basename "$f" .gp).mscx" "$f"   # MuseScore's uncompressed score format
done
```

Each `.mscx` was compared with the source document of its fixture (the inventory above) and with the fixture's `Content/score.gpif` (unzip the `.gp`): parts, string data, transposition, every note's sounding pitch, string and fret, fingering, articulations, spanners, repeats, voltas, markers, jumps, tempos, signatures, lyrics and texts.

**Opened.** All 13 files: exit code 0, nothing in MuseScore's log, every track, staff and bar present (`many-guitars-16.gp`: 17 parts; `guitar-endings-31.gp`: one volta 1–30 and one volta 31).

**Kept** (as the source document has it): sounding pitch, string and fret of every note (drop D with capo 2 and the 5-string bass included); track transposition on every staff of a two-staff track (`staff-transposition.gp`, `band.gp`); capo; MIDI program, volume and pan; short name; title, subtitle, composer and lyricist; key (minor mode included), time and tempo changes and the tempo label; repeats, endings 1–31, segno, Fine, D.S. al Fine; the section letter and text; fermata; ottava on pitched staves; voices 1–3, dots and double dots, triplets and 5:4 tuplets, ties; before-beat and on-beat graces; slides (all MHD kinds), bend, whammy bar, vibrato (note and beat), all six harmonic types, trill, palm mute, let ring, dead notes, staccato, accent, heavy accent (marcato), tremolo picking (with its speed), pick stroke, tap, slap, pop, fade-in, crescendo and decrescendo, dynamics, text, lyrics; left-hand fingering 1–4 and the thumb (MHD 5 as GPIF `P`, shown `t`); right-hand fingering; the drum keys 36, 37, 38, 40, 42, 44, 46, 49, 51, 53, 57, 59.

**Interpreted differently** (the file holds MusicHub's value; how Guitar Pro shows it decides):
- String data of a transposing guitar or bass: MuseScore stores the strings at written pitch (an octave above the file's concert tuning); notes, strings and frets come out right, so the tuning itself is kept.
- Instrument identity: Guitar Pro's types in the file (`steelGuitar`, `electricBass`, `drumKit`) map to MuseScore instruments of its choosing (e.g. a vocal bass, a cavaquinho for a two-staff guitar); the sound program is kept.
- Brush direction: an MHD brush up is drawn as a downward arpeggio; the direction convention of Guitar Pro's `Brush` is not checked.
- Dynamics: the file carries a dynamic on every beat (alphaTab writes the effective dynamic, A23); MuseScore draws an *f* at the start of each staff and voice where the source had only the implicit default.

**Not shown by MuseScore, although the file holds it** (MuseScore reading limits, not MusicHub defects; each checked in `score.gpif`):
- Ghost note (`<AntiAccent>normal</AntiAccent>` is in the file). alphaTab's reader accepts any letter case; whether Guitar Pro writes `Normal` (and MuseScore expects it) is not known.
- Tenuto (`<Accent>` flag 16, as alphaTab's GPIF reader reads it).
- Drum techniques: the choke, rim-shot and ride-edge articulations are in the kit (`Crash high (choke)` 97, `Snare (rim shot)` 91, `Ride (edge)` 93) and on the notes; MuseScore keeps only each piece's sounding key.
- Pickup bar (`<Anacrusis/>` in the master bar): MuseScore pads the bar with rests.
- Instrument bank (`<LSB>8</LSB>`).
- Album, copyright, transcriber and notes (`Album`, `Copyright`, `Tabber`, `Notices`): MuseScore appends the artist and album to the subtitle and drops the rest.
- Staff views (standard, tab, slash, numbered; Guitar Pro keeps them in `Content/PartConfiguration`): MuseScore shows standard notation only. (alphaTab writes and reads them: all four combinations round-trip.)

**Confirmed MusicHub export defects** (`synthetic-percussion.gp`; both changed after this check, on the same branch):
1. *Ottava on a percussion staff.* MHD keeps it as a display-only line that cannot be shown there (`ottava-not-displayed`, render-limited); the export wrote it on the drum beats, and MuseScore read it as a pitch change: GM 36 and 38 under the 8va became 24 and 26. **Fixed:** the export leaves it out and reports it (`unsupported`/warning, `bar.ottava`); MuseScore 4.7.8 now reads 36 and 38 (`synthetic-percussion.gp`, `percussion-kit.gp`).
2. *Custom drum-kit pieces.* A GM key without an alphaTab articulation is written as a kit element of type `GM <key>` (`GM 27`, `GM 91`; not a Guitar Pro element type). Its input number was the key, so for 91 the kit had two pieces with input 91 (it and the built-in `Snare (rim shot)`). **Fixed in the kit:** such a piece now gets a free input number (0 for 91; MUSIC_ENGINE.md §4.4), and no two pieces share one. **Not changed in MuseScore:** it still plays custom 91 as GM 40 (and custom 92 as 42, 126 as 59). After the fix its result did not change, so MuseScore does not use the kit's input numbers: it reads the note's own `<Property name="Midi">` (alphaTab writes the piece's sound there, 91) as a Guitar Pro piece number, where 91 is the rim shot. The same reading explains why MuseScore loses every drum technique (the built-in rim-shot note carries 38). Which meaning Guitar Pro gives that property is not known; rewriting alphaTab's note output would be a guess, so it is left as an open question for the Guitar Pro check.

**Gap audit (2026-12-09).** Every remaining export loss is classified in `packages/music-engine/COVERAGE.md` (*GP7 export gap audit*); none is an open MusicHub defect, and the fixtures are unchanged by it (regenerated, byte-identical). What only Guitar Pro can settle is in item 13 of the manual check below and in that table's *needs Guitar Pro* rows.

Not a defect: left-hand finger 0, tenuto with an accent, the half-open hi-hat on GM 42, rim shot on GM 40 and the mute of a muted and soloed track are left out as the export reports (MUSIC_ENGINE.md §4.4).

## Status of Guitar Pro verification (owner decision 2026-12-17, ADR-0002 A58)

No Guitar Pro check is recorded. For Phase 1, MuseScore 4.7.8 (manual check 2026-12-09; every
current file re-opened 2026-12-16) and alphaTab's internal round trip are **supporting** evidence
only; MusicHub makes **no Guitar Pro compatibility claim**. The direct check below moves to
Phase 7 (before v1.0).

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
9. `percussion-kit.gp`: the custom keys 91, 92, 126 and 27 sound as those keys (not as rim shot, half-open hi-hat or ride); the snare rim shot is a rim shot; kick and snare in bar 3 are not shifted an octave and show no 8va; the guitar's bar 3 shows its 8va. Record how Guitar Pro lists the custom pieces.
10. `gp7-features.gp` and `gp7-variants.gp`: each technique of the inventory row appears on its note or beat; the repeat plays twice with endings 1 and 2; D.S. al Fine returns to the segno and stops at Fine; the guitar shows drop D (D A D G B E) with capo 2; the bass has 5 strings; the variants file shows every metadata field, the short name "Gtr." and the bank. Record anything Guitar Pro shows differently.
11. `staff-transposition.gp`: in both tracks both staves are written an octave above the sound (the second track's second staff was not transposed in MusicHub; the file cannot say so).
12. Playback in Guitar Pro of each file: every track sounds with its instrument; no two tracks share a channel except in `many-guitars-16.gp`.
13. Gap audit questions (a new file saved from Guitar Pro, not a fixture; unzip it and read `Content/score.gpif`): does a note with an accent and a tenuto hold `<Accent>24</Accent>`; is there a `LeftFingering` value for an open string (0); is a grace note's own rhythm kept (e.g. a single 16th grace); for a drum note, does `<Property name="Midi">` hold the piece's sound or its Guitar Pro piece number. Each answer decides whether MusicHub can write that value (owner decision on editing alphaTab's GPIF; `packages/music-engine/COVERAGE.md` *GP7 export gap audit*).

Report the results to the repository owner; ROADMAP.md records the outcome.
