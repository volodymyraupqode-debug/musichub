// MIDI channel allocation of the Playback Score (ADR-0002 A5; owner decisions P2–P4, A28).
// Adapter policy, never part of MHD. The Render Score keeps alphaTab's placeholder channels 0/0
// (A27); only the Playback Score gets these channels.
//
// - Channel 9 (zero-based) is reserved for percussion; every percussion track uses 9/9 (P3: their
//   mute, solo and volume are shared, because alphaTab applies them per channel).
// - Melodic tracks use only the 15 melodic channels (0–8, 10–15), in document order; percussion
//   tracks do not count towards the melodic index. A melodic track never gets channel 9.
// - Up to 7 melodic tracks: consecutive pairs (primary, secondary). alphaTab's MIDI generator
//   plays bends, whammy and vibrato on the secondary channel.
// - 8–15 melodic tracks: one own primary each; the spare melodic channels become secondaries in
//   document order; the other tracks use their primary as secondary.
// - From the 16th melodic track: the channels of the earliest earlier melodic track with the same
//   MIDI program and bank are shared (P4: mute, solo and volume of the channel are shared;
//   `engine-policy`/info); otherwise the track has no playback channel and is left out of the
//   Playback Score (`engine-policy`/warning). It stays in the Render Score.
import type { MhdDocument, Track } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

export const PERCUSSION_CHANNEL = 9;
export const MELODIC_CHANNELS: readonly number[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15,
];

export type ChannelPair = { readonly primary: number; readonly secondary: number };

export type TrackChannels = {
  readonly trackId: string;
  /** Index of the track in the MHD document (and in the Render Score). */
  readonly trackIndex: number;
  readonly percussion: boolean;
  /** Playback channels, or null: the track is not in the Playback Score. */
  readonly playback: ChannelPair | null;
  /** MHD id of the earlier melodic track whose channels are shared (same program and bank). */
  readonly sharesWith?: string;
};

export type ChannelPlan = {
  readonly tracks: readonly TrackChannels[];
  readonly diagnostics: readonly Diagnostic[];
};

const sameInstrument = (a: Track, b: Track): boolean =>
  a.instrument.midiProgram === b.instrument.midiProgram &&
  (a.instrument.bank ?? 0) === (b.instrument.bank ?? 0);

function melodic(index: number): number {
  const channel = MELODIC_CHANNELS[index];
  if (channel === undefined) throw new Error(`No melodic channel ${index}`);
  return channel;
}

export function allocateChannels(doc: MhdDocument): ChannelPlan {
  const melodicCount = doc.tracks.filter((track) => !track.instrument.percussion).length;
  const pairs = melodicCount * 2 <= MELODIC_CHANNELS.length;
  const spare = pairs ? [] : MELODIC_CHANNELS.slice(melodicCount);
  const diagnostics: Diagnostic[] = [];
  const playable: { track: Track; channels: ChannelPair }[] = [];
  let melodicIndex = 0;

  const tracks = doc.tracks.map((track, trackIndex): TrackChannels => {
    const base = { trackId: track.id, trackIndex, percussion: track.instrument.percussion };
    if (track.instrument.percussion) {
      return { ...base, playback: { primary: PERCUSSION_CHANNEL, secondary: PERCUSSION_CHANNEL } };
    }
    const k = melodicIndex++;
    if (pairs || k < MELODIC_CHANNELS.length) {
      const primary = melodic(pairs ? 2 * k : k);
      const channels = {
        primary,
        secondary: pairs ? melodic(2 * k + 1) : (spare.shift() ?? primary),
      };
      playable.push({ track, channels });
      return { ...base, playback: channels };
    }
    const instrument = `program ${track.instrument.midiProgram}, bank ${track.instrument.bank ?? 0}`;
    const compatible = playable.find((entry) => sameInstrument(entry.track, track));
    if (compatible) {
      playable.push({ track, channels: compatible.channels });
      diagnostics.push({
        code: 'engine-policy',
        severity: 'info',
        aspect: 'playback',
        feature: 'track.instrument',
        mhdIds: [track.id, compatible.track.id],
        location: { track: trackIndex },
        detail: `All 15 melodic MIDI channels are in use; the track shares channel ${compatible.channels.primary} with an earlier track of the same ${instrument}, so mute, solo and volume of that channel apply to both`,
      });
      return { ...base, playback: compatible.channels, sharesWith: compatible.track.id };
    }
    diagnostics.push({
      code: 'engine-policy',
      severity: 'warning',
      aspect: 'playback',
      feature: 'track.instrument',
      mhdIds: [track.id],
      location: { track: trackIndex },
      detail: `All 15 melodic MIDI channels are in use and none has ${instrument}; the track is left out of the Playback Score and stays in the Render Score`,
    });
    return { ...base, playback: null };
  });
  return { tracks, diagnostics };
}
