// MHD tracks and staves → alphaTab Tracks and Staves of the Render Score (MUSIC_ENGINE.md §4.1,
// ADR-0002 A5, A21, A27). Every MHD track is included, percussion too. MIDI channels are not set:
// every track keeps alphaTab's default channels (0/0) as a placeholder, which is never a playback
// allocation (A27; the allocation of A5 is PR 4c).
import * as alphaTab from '@coderline/alphatab';
import type { KeySignature, Track } from '@musichub/music-model';
import { familyOf } from '../import/tracks.js';
import { ArticulationRegistry } from './articulations.js';
import { buildStaffBars } from './bars.js';
import type { RenderContext } from './context.js';

/** alphaTab volume and balance are 0–16 (`PlaybackInformation`). */
const MIXER_STEPS = 16;

export function buildTrack(
  mhd: Track,
  trackIndex: number,
  concertKeys: readonly KeySignature[],
  score: alphaTab.model.Score,
  context: RenderContext,
): void {
  const track = new alphaTab.model.Track();
  track.name = mhd.name;
  if (mhd.shortName) track.shortName = mhd.shortName;
  const info = track.playbackInfo;
  info.program = mhd.instrument.midiProgram;
  info.bank = mhd.instrument.bank ?? 0;
  const volume = mhd.mixer.volume * MIXER_STEPS;
  const balance = (mhd.mixer.pan + 1) * (MIXER_STEPS / 2);
  info.volume = Math.round(volume);
  info.balance = Math.round(balance);
  info.isMute = mhd.mixer.mute;
  info.isSolo = mhd.mixer.solo;
  if (info.volume !== volume || info.balance !== balance) {
    context.group(
      'track.mixer',
      mhd.id,
      'alphaTab holds volume and pan in 17 steps (0–16); the values are rounded to the nearest step',
      'approximated',
      'playback',
    );
  }
  // The theme maps the colour token; the Render Score has no theme mapping (A27 non-goal).
  context.group(
    'track.color',
    mhd.id,
    'Track colours are design tokens applied by the theme mapping; the Render Score does not hold them',
    'unsupported',
    'notation',
  );
  if (
    !mhd.instrument.percussion &&
    familyOf(mhd.instrument.midiProgram) !== mhd.instrument.family
  ) {
    context.group(
      'track.instrument.family',
      mhd.id,
      'alphaTab has no instrument family, and the family does not follow from the MIDI program (K4 table); it is not in the Render Score',
    );
  }
  score.addTrack(track);
  context.map(track, mhd.id);
  const registry = mhd.instrument.percussion ? new ArticulationRegistry(track) : undefined;
  mhd.staves.forEach((mhdStaff, staffIndex) => {
    const staff = new alphaTab.model.Staff();
    track.addStaff(staff);
    context.map(staff, mhdStaff.id);
    staff.showStandardNotation = mhdStaff.display.standard;
    staff.showTablature = mhdStaff.display.tab;
    staff.showSlash = mhdStaff.display.slash;
    staff.showNumbered = mhdStaff.display.numbered;
    if (mhd.instrument.percussion) {
      staff.isPercussion = true;
      staff.stringTuning.tunings = [0, 0, 0, 0, 0, 0];
    } else if (mhdStaff.stringed) {
      staff.stringTuning.tunings = [...mhdStaff.stringed.tuning];
      staff.capo = mhdStaff.stringed.capo;
      context.group(
        'staff.stringed.fretCount',
        mhdStaff.id,
        'alphaTab has no fret count; it is not in the Render Score',
      );
    }
    // MHD's written-to-sounding transposition is display-only: alphaTab's `transpositionPitch`
    // would shift playback too, so it maps to `displayTranspositionPitch` (same sign).
    if (!mhd.instrument.percussion && mhdStaff.transpositionPitch) {
      staff.displayTranspositionPitch = mhdStaff.transpositionPitch;
    }
    if (mhdStaff.hand !== undefined) {
      context.group(
        'staff.hand',
        mhdStaff.id,
        'alphaTab staves have no hand; the hand is not in the Render Score',
      );
    }
    buildStaffBars(
      { track: mhd, trackIndex, staff: mhdStaff, staffIndex, concertKeys, registry },
      staff,
      context,
    );
  });
}

/**
 * A21: alphaTab holds one slur origin and one slur destination per note. Slurs are linked in
 * `Track.slurs` order; a slur whose start already starts a slur, or whose end already ends one,
 * cannot be held and is reported.
 */
export function linkSlurs(mhd: Track, trackIndex: number, context: RenderContext): void {
  for (const slur of mhd.slurs ?? []) {
    const from = context.idMap().get<alphaTab.model.Note>(slur.from);
    const to = context.idMap().get<alphaTab.model.Note>(slur.to);
    const ids = [slur.id, slur.from, slur.to];
    if (!from || !to) {
      // validateDocument (invariant 16) rejects such documents before conversion.
      context.unsupported({
        feature: 'track.slurs',
        aspect: 'notation',
        mhdIds: ids,
        location: { track: trackIndex },
        detail: 'A slur endpoint is not a note of this track',
      });
      continue;
    }
    if (from.slurDestination || to.slurOrigin) {
      context.unsupported({
        feature: 'track.slurs',
        aspect: 'notation',
        mhdIds: ids,
        location: { track: trackIndex },
        detail: `alphaTab holds one slur start and one slur end per note; this slur shares its ${from.slurDestination ? 'start' : 'end'} with an earlier slur and is not shown`,
      });
      continue;
    }
    from.slurDestination = to;
    to.slurOrigin = from;
    to.isSlurDestination = true;
  }
}
