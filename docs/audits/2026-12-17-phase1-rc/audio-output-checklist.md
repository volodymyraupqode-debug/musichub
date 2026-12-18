# Phase 1 RC — audio-output (listening) checklist (G4)

Part of the Phase 1 release-candidate validation package
(`docs/audits/2026-12-17-phase1-release-candidate-validation.md`). **Not performed.** Nobody has
listened to MusicHub's playback. Every automated audio test so far renders alphaTab's synthesizer
offline (Node) or plays into a silent sink (CI's PulseAudio null sink, Playwright). This checklist
needs a person and real audio output.

**What it closes:** the A18 listening check (the playback-only sustain pedal of ADR-0002 A28 P5,
and mute/solo). It also supplies the "play correctly" part of E1 in each real browser (G1–G3).

**Status (2026-12-19):** technical preflight done in Google Chrome (RC document §11): every
automated audio check below passes. **Every listening result is PENDING** until the owner performs
this checklist. A running audio engine is not evidence of sound.

**Where:** in Google Chrome, a Firefox release and Safari, after or during the real-browser
checklist and with the same setup (`real-browser-checklist.md` §0: production build,
`http://localhost:3000/studio/local`, same machine). A1–A5 are required **in each of the three
browsers**. The synthesizer is the same alphaTab code in each, but it runs in each engine's own
audio worklet and output path, so one browser's result does not carry over to another.

## 0. Equipment and preparation

### 0.1 Start the application (once per session)

1. In the repository, on `main` (record `git rev-parse HEAD`), with Node 26 (`nvm use`):
   ```
   pnpm install --frozen-lockfile
   pnpm turbo run build --filter=@musichub/web
   pnpm --filter @musichub/web check:test-hooks absent   # must print "test hooks absent"
   pnpm --filter @musichub/web start                     # serves http://localhost:3000
   ```
2. Open `http://localhost:3000/studio/local` in the browser **on the same machine** (Web Audio's
   worklet needs a secure context, and `localhost` is one).
3. Open the browser's developer console (Chrome: View → Developer → JavaScript Console; Safari:
   Develop → Show JavaScript Console, after *Settings → Advanced → Show features for web
   developers*; Firefox: Tools → Browser Tools → Web Developer Tools → Console). Keep it open.
4. Browsers on the validation machine (RC document §10): Google Chrome 159 is installed; Safari 27.2
   is installed (a person can run this checklist in it by hand; only *automation* is blocked);
   **Firefox is not installed**, so install a current release first or record Firefox as BLOCKED.

**Fixtures** (repository paths): `packages/music-engine/fixtures/import/musicxml/` (`mx…` files),
`packages/music-model/fixtures/v1/` (`….mhd.json`). Open each with the **Score file** button
("Choose File"/"Browse…") at the top of the page, or drop it on the page.

### 0.2 Results: PASS, FAIL, BLOCKED

- **PASS:** what you hear matches every "Pass" line of the step.
- **FAIL:** you hear something the step lists under "Fail", or a "Pass" line does not hold, while
  the device works (0.3). Record the fixture, the bar and beat, and what you heard.
- **BLOCKED:** the step cannot be judged because of the machine or browser, not the Studio (no
  output device, system muted, the browser refuses sound; 0.3). Record why.
- **PENDING:** not performed yet (every step, until the owner runs it).

### 0.3 Telling a MusicHub (engine) failure from a device or browser problem

Look at three things the Studio shows while you expect sound: the **position counter** ("Playback
position"), the **status line** under the Score file button, and any **yellow or red box**.

| You hear | The Studio shows | Most likely | Record as |
|---|---|---|---|
| nothing | position counter moving, status "Playing <file>.", no box | the Studio is producing sound and it is lost after the browser: system volume, output device, muted tab (Chrome: the tab's speaker icon), headphones unplugged. Fix the device and play again | BLOCKED (device) — FAIL only if it stays silent with a verified working output (e.g. another site plays sound in the same browser) |
| nothing | after 5 s a yellow box **"No sound yet"**, status "No sound from <file>." | the browser has not let the page start audio, or there is no usable output. Click in the page, check the site's sound permission, press **Play** again | BLOCKED (browser) if Play after allowing sound works; FAIL if it keeps happening with sound allowed and a working device |
| sound stops during playback | yellow box **"The sound stopped"** | the output went away (device change, sleep) | BLOCKED (device), unless it happens without any device change: then FAIL |
| nothing | red box **"Playback could not start"** or **"Playback is not available …"** | the Studio's player failed | FAIL |
| wrong sound (stuck notes, wrong instrument, missing pedal effect, a muted track audible) | anything | the Studio | FAIL |

Also check the console: an error other than the ones listed in 0.4 is worth recording with the
step it appeared in.

### 0.4 Console messages that are expected

- Google Chrome: `Failed to load resource: … 404 (Not Found)` for `/favicon.ico` on every page (the
  app has no icon yet; RC document §10).
- When you deliberately open a broken file (A5.1):
  `[AlphaTab][ScoreLoader] Score import failed due to unexpected error: … Unexpected end of data`.
- When you use the render-fault snippet (A5.3): the worker errors it causes.

### 0.5 Equipment

- Headphones (preferred) or speakers on the machine running the browser. Record the device (for
  example "MacBook Pro speakers" or "wired headphones, model").
- System volume at a comfortable level; no other application playing audio; the browser tab not
  muted. Do not use Bluetooth output for the timing criteria in A1 (it adds a large delay); if
  only Bluetooth is available, record that and judge A1 timing as N/A.
- Know what to expect: piano notes decay by themselves. "Keeps sounding" in A2 means the note is
  still audible later than it would be without the pedal, not that it stays at full volume.
- The first **Play** after opening a file prepares the playback data, so the first start can take
  a moment longer than later starts (ADR-0008). If no sound comes, the Studio shows the yellow box
  "No sound yet" 5 seconds after Play, and the status reads "No sound from <file>." instead of
  "Playing <file>."; judge it with 0.3.
- Optional evidence: record the room sound with a phone during A2 and A4 (state that it is a room
  recording). Do not use screen recording as audio evidence unless it is known to capture system
  audio.

## A1 — playback produces audible sound (required)

1. Open `mx01-notes-rests.musicxml` and press **Play**.
2. **Pass:**
   - sound starts within about one second of the position counter starting to move;
   - each note is heard when the cursor reaches it, with no constant lag or lead you can hear;
   - **Pause** silences it at once (no note continues for more than a short natural decay);
   - **Play** resumes from the same place;
   - **Stop** silences it, and the next **Play** starts from the beginning.
3. **Fail:** no sound; sound only after a long delay; notes clearly out of step with the cursor;
   crackles or dropouts; a note keeps sounding after Pause or Stop.
4. Repeat with `mx11-percussion.musicxml`, whose sharp drum attacks make the timing easy to judge.

## A2 — sustain pedal and note release (required; A18)

Fixture: `packages/music-model/fixtures/v1/piano-grand-staff.mhd.json`. It is three bars of piano
at 90 bpm with a *rit.* to 72 bpm in the middle of bar 2; it lasts **0:09** (the Studio shows the
duration) and stops by itself at the end. Approximate times from Play (the position counter shows
whole seconds): beat 3 of bar 1 ≈ 1.3 s, bar 2 ≈ 2.7 s, middle of bar 2 ≈ 4.0 s, beat 4 of bar 2 ≈
4.8 s, bar 3 ≈ 5.7 s, end ≈ 9.0 s. Its pedal markings are on the left-hand
staff, but they apply to the whole piano track (A28 P5):

- down at the start of bar 1, up in the middle of bar 1 (beat 3);
- down again a sixteenth after beat 3 of bar 1, held across the bar line, up in the middle of
  bar 2;
- down at beat 4 of bar 2, up at the start of bar 3;
- bar 3 is one held chord without pedal.

The rule being checked (MUSIC_ENGINE.md §4.1c / §5.2): a note that is sounding when the pedal goes
down, or that starts while it is down, ends at the next pedal-up instead of at its written end. A
note never ends earlier than written. Nothing else in playback or notation changes.

Play the score twice: once listening to the right hand (high notes), once to the whole sound.

| # | Where | Expected (pass) | Fail if |
|---|---|---|---|
| P1 | bar 1, beats 1–2 | the first melody note (C5, a quarter) is still audible when the second (D5) sounds: the two overlap instead of stepping cleanly | C5 stops exactly when D5 starts (no pedal effect) |
| P2 | bar 1, beat 3 | at beat 3 the earlier notes stop together: a short "clearing" of the sound before the next notes | the bar-1 opening notes still ring after beat 3 |
| P3 | bar 1 beat 3 → middle of bar 2 | the notes of bar 1's second half (melody E5 and F5, the chords under them) keep ringing **across the bar line** under the first notes of bar 2: a full, blurred sound | the bar-1 notes stop at the bar line |
| P4 | middle of bar 2 (where the tempo slows) | everything held by the pedal stops together; only the high G5, tied over the second half of bar 2, continues | held notes continue past the middle of bar 2 |
| P5 | bar 3 and the end | the final chord sounds for its written whole note; playback stops at the end of the score; nothing keeps sounding after the end | a note hangs on after the end, or the final chord is cut short |
| P6 | Pause and Stop during a pedalled passage (press Pause at beat 4 of bar 1, then Stop, then Play) | Pause and Stop silence everything at once; the next Play starts cleanly with no stuck note | any note continues after Pause or Stop, or a stuck note is heard on the next Play |

All six must pass. If P1 and P3 show no pedal effect at all, record it as "pedal not audible"; that
is the S7/A18 failure the owner asked to be reported.

## A3 — E1 playback correctness (required; with R1 of the browser checklist)

For each of the 18 E1 fixtures, while R1 is played:

- **Pass:** the instrument family matches the track: piano, guitar, flute, cello, drums, clarinet,
  voice (a sung part sounds on a voice or other sustained sound), keys. The notes sound when the
  cursor reaches them. No part is missing or extra. No note sticks. There are no dropouts.
- Repeats, endings and D.S. al Coda (`mx07-repeats-navigation`, `band-repeats`): the sound follows
  the cursor through every repeat and jump; no bar is played in a different place than the cursor
  shows.
- Tempo change (`mx05-tempo-dynamics`: 90 → 120 bpm in the middle of a bar): the speed-up is
  audible where the tempo mark is. The dynamics p → mf → ff are audibly louder in steps.
- Grace notes (`mx10-grace-notes`): short notes before or on the beat, not full-length notes.
- Ties (`mx03-ties-tuplets`): a tied note is heard once and held, not struck again; the triplets
  sound even.
- **Fail:** a wrong or silent instrument, a missing track, notes in an order the cursor does not
  show, stuck notes, or audible glitches. Record the fixture and the bar.

## A4 — mute, solo and volume across tracks (required; A18)

1. **Two tracks:** open `mx09-multiple-parts.musicxml` (flute and cello, one bar). In the **A-B
   loop** panel type `1` into "A: from the start of bar" and `1` into "B: to the end of bar", then
   tick the "Loop off" box (it then reads "Loop on" and the panel says "Looping from Bar 1 to the
   end of Bar 1."), so that playback repeats. Press **Play**.
   - *Cello mixer → Mute*: the cello stops within one beat; the flute continues. Unmute: the cello
     returns.
   - *Flute mixer → Solo*: only the flute is heard. Solo off: both are heard again.
   - Move the **Flute volume** slider down and up: the flute gets quieter and louder; the cello is
     unchanged.
2. **Four tracks:** open `band-repeats.mhd.json` (Guitar, Bass, Drums, Keys) and Play.
   - Mute **Drums**: no drums, the other three continue.
   - Solo **Guitar**: only the guitar. Also solo **Bass**: guitar and bass only. Turn both solos
     off: all four.
   - Mute **Keys** while **Guitar** is soloed, then turn the guitar's solo off: the keys stay
     silent (mute kept).
3. **States across Play and Pause:** set Cello mute before the first Play of a newly opened
   `mx09`. The first Play must already be without cello (`studio-view-mode.spec.ts` checks the
   button state; this checks the sound).
4. **Master volume** *(required; added 2026-12-19 by the owner's audio preflight task)*: with
   `mx09` looping, move **Volume** (in the Playback options row, next to Speed) to 0: silence, the
   position counter keeps moving. Back to 100: both tracks return at full level; at about 50 both
   are quieter together.
5. **Pass:** every change is heard on the intended track only, within about one beat, and the
   button states (*Mute*/*Muted*, *Solo*/*Solo on*) match what is heard.
   **Fail:** a muted track still audible; a solo that silences the wrong track; a change that only
   takes effect at the next Play.

## A5 — playback after failed or interrupted loads (required)

1. **Failed import while a score is loaded:** with `mx09` looping and Cello muted (A4.1), open
   `broken.gp` (a text file renamed; see the browser checklist R5). After the alert ("The open score
   was not changed."), press **Play** if playback stopped. Expected: the flute alone is heard (the
   cello mute is kept) and the loop still works. *(Preflight 2026-12-19, Google Chrome: playback did
   not stop — the clock kept running and the status stayed "Playing …"; listen for an audible gap.)*
2. **Interrupted load:** while `band-repeats.mhd.json` plays, open `guitar-basic.mhd.json` and then
   immediately `notation-semantics.mhd.json`. Expected: the old sound stops when the new load
   starts. The Studio ends with `notation-semantics` ready. **Play** gives only clarinet and piano;
   nothing from the earlier files rings on.
3. **Render failure with restore** (browser checklist R6 step 3, fault snippet): after "The previous
   score was restored.", press **Play**. Expected: the restored guitar score plays normally from
   its restored position. Then **Try again**: `notation-semantics` loads and plays.
4. **Pass:** in every case the sound belongs to the score on screen, and there are no stuck notes,
   no doubled playback and no silence where sound is expected.

## A7 — repeated playback and clean-up *(required; added 2026-12-19 by the owner's audio preflight task)*

1. Open `mx11-percussion.musicxml`. Press **Play**, wait for sound, press **Stop**; repeat 20 times.
2. Then open, in turn, `band-repeats.mhd.json`, `mx09-multiple-parts.musicxml`,
   `piano-grand-staff.mhd.json`, three times round (9 files, plus a tenth), pressing **Play** and
   **Stop** after each.
3. **Pass:** every Play starts cleanly within about a second; Stop silences at once; the sound never
   doubles (two copies of the music, or an echo), never grows quieter, delayed or crackly over the
   repetitions; nothing from a previous file is heard.
4. **Fail:** any of those. The preflight shows one audio context and at most one connected audio
   node throughout (RC document §11); a doubled or growing sound would contradict it.

## A6 — optional listening checks

Not required for the gate; record anything unexpected.

- **Speed** 50 % and 150 %: tempo changes, pitch does not.
- **Metronome** on: clicks on each beat, in time with the score. **Count-in (one bar)**: one bar of
  clicks, then the score starts on the downbeat.
- **A-B loop** on bars 2–3 of `band-repeats`: the loop restarts without a gap or a double note at
  the join.
- Master **Volume**: all tracks louder and softer together.
- `mx12-transposing` (clarinet in B♭): compared with a piano or tuner, the clarinet sounds a whole
  tone below the written pitch.
- `band-repeats` drum techniques (half-open hi-hat, rim shot, edge, choke): plausible sounds. The
  rim-shot mark on GM 40 is reported and not played as a rim shot (A6/A58: GM 40 sounds).
- A long session (10 minutes of looping): no drift between sound and cursor, no growing crackle.

## Evidence to record

Per browser: the setup record (`real-browser-checklist.md` §0) plus the audio device, then the table
below (copy it once per browser). Optionally, room recordings for A2 and A4. The owner signs the A2
and A4 results, because A18 is the owner's check. The middle column is filled from the preflight
(RC document §11, Google Chrome only); it says what was measured, never what was heard.

Browser and version: ______  OS: ______  Output device: ______  Commit: ______  Date: ______

| Step | Automated / technical evidence (Google Chrome 159, 2026-12-19; not listening) | Human listening result | Notes (bar, beat, console) |
|---|---|---|---|
| A1 audible sound, Pause, Stop | one AudioContext `running` (44.1 kHz) from the first opened file; on Play one worklet node connected and the audio clock advancing; Pause holds the clock; after Stop the clock reads ≈ 11.6 ms (one output buffer) and no node is connected; no playback Alert | PENDING | |
| A2 sustain pedal P1–P6 | pedal placement in the Playback MIDI: Node tests `pedal.test.ts`, `pedal-equivalence.test.ts`; the fixture plays to its end (0:09) and stops by itself, no Alert | PENDING | |
| A3 E1 playback correctness | 18 fixtures play in Google Chrome (RC §10) and Playwright engines; note timing vs alphaTab: `s5-parity.test.ts` | PENDING | |
| A4 mute, solo, track volume | mixer effect on synthesizer output energy: Node `controller-offline.test.ts`; button states and the clock while changing them: browser runs; no shared-channel note for `band-repeats` or `mx09` | PENDING | |
| A4.4 master volume | the setting reaches alphaTab: Node `controller.test.ts`; 0 → 100 during playback keeps the clock running, no Alert; **its effect on the sound is not tested anywhere** | PENDING | |
| A5 failed / interrupted loads | failed import during playback: playback continues (clock runs, status "Playing …"); replacement and rollback: browser runs | PENDING | |
| A7 repeated playback | 20 Play/Stop cycles, 10 replacements and a failed import: one AudioContext, at most one connected worklet node, none after Stop, no Alert | PENDING | |
| A6 optional | metronome and count-in clicks in the synthesizer output: Node `controller-offline.test.ts` | PENDING | |
