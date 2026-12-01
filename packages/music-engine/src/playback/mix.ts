// Effective playback mix of a Playback build (MUSIC_ENGINE.md §5; ADR-0002 A8.4, A28 P3–P4, A32).
// The document mix (`track.mixer`) plus session overrides per MHD track id, resolved to MIDI
// channels. Pure: no alphaTab, no player.
//
// Order: the Playback Score's track order, which is the MHD document order of the tracks that
// have a playback channel (`ChannelPlan.tracks` with `playback !== null`, an array). On a channel
// that several tracks share, the last of them in this order decides mute, solo and volume (owner
// decision 3, ADR-0002 A32; volume as the hook already does it). Conflicting mute or solo values
// among the sharers are reported. An excluded track has no channel and reaches no channel.
import type { MhdDocument } from '@musichub/music-model';
import type { Diagnostic } from '../diagnostics/diagnostic.js';
import type { ChannelPair, ChannelPlan } from './channels.js';

/** Session override of one track; an absent field follows the document. */
export type TrackMixOverride = { mute?: boolean; solo?: boolean; volume?: number };

export type EffectiveTrackMix = {
  trackId: string;
  mute: boolean;
  solo: boolean;
  /** 0–1. */
  volume: number;
  /** Null for a track excluded from playback. */
  channels: ChannelPair | null;
};

export type ChannelMix = { channel: number; mute: boolean; solo: boolean; volume: number };

export type ResolvedMix = {
  tracks: Map<string, EffectiveTrackMix>;
  /** One entry per channel in use, ascending by channel. */
  channels: ChannelMix[];
  diagnostics: Diagnostic[];
};

/**
 * `documentVolume` gives the volume the document mix reaches alphaTab with (the Playback Score's
 * rounded `playbackInfo.volume / 16`, as the hook applies it); an override volume is used as given.
 */
export function resolveMix(
  doc: MhdDocument,
  plan: ChannelPlan,
  overrides: ReadonlyMap<string, TrackMixOverride>,
  documentVolume: (trackId: string) => number,
): ResolvedMix {
  const mixers = new Map(doc.tracks.map((track) => [track.id, track.mixer]));
  const tracks = new Map<string, EffectiveTrackMix>();
  type Sharing = { mix: ChannelMix; mutes: Map<string, boolean>; solos: Map<string, boolean> };
  const byChannel = new Map<number, Sharing>();
  for (const entry of plan.tracks) {
    const mixer = mixers.get(entry.trackId);
    if (!mixer) continue;
    const override = overrides.get(entry.trackId) ?? {};
    const effective: EffectiveTrackMix = {
      trackId: entry.trackId,
      mute: override.mute ?? mixer.mute,
      solo: override.solo ?? mixer.solo,
      volume: override.volume ?? (entry.playback ? documentVolume(entry.trackId) : mixer.volume),
      channels: entry.playback,
    };
    tracks.set(entry.trackId, effective);
    if (!entry.playback) continue;
    for (const channel of new Set([entry.playback.primary, entry.playback.secondary])) {
      const sharing = byChannel.get(channel) ?? {
        mix: { channel, mute: false, solo: false, volume: 0 },
        mutes: new Map<string, boolean>(),
        solos: new Map<string, boolean>(),
      };
      // Later tracks in the Playback Score order overwrite earlier ones: the last one wins.
      sharing.mix = {
        channel,
        mute: effective.mute,
        solo: effective.solo,
        volume: effective.volume,
      };
      sharing.mutes.set(entry.trackId, effective.mute);
      sharing.solos.set(entry.trackId, effective.solo);
      byChannel.set(channel, sharing);
    }
  }
  const diagnostics: Diagnostic[] = [];
  const reported = new Set<string>();
  const channels = [...byChannel.keys()].sort((a, b) => a - b);
  for (const channel of channels) {
    const sharing = byChannel.get(channel);
    if (!sharing) continue;
    for (const [setting, values] of [
      ['mute', sharing.mutes],
      ['solo', sharing.solos],
    ] as const) {
      if (new Set(values.values()).size < 2) continue;
      const ids = [...values.keys()];
      const key = `${setting}:${ids.join(',')}`;
      if (reported.has(key)) continue; // the same sharers on their primary and secondary channel
      reported.add(key);
      const last = ids[ids.length - 1] ?? '';
      diagnostics.push({
        code: 'engine-policy',
        severity: 'warning',
        aspect: 'playback',
        feature: `track.mixer.${setting}`,
        mhdIds: ids,
        detail: `Tracks ${ids.join(', ')} share MIDI channel ${channel} but differ in ${setting}; the last of them in document order (${last}) decides: ${setting === 'mute' ? (values.get(last) ? 'muted' : 'not muted') : values.get(last) ? 'soloed' : 'not soloed'}`,
      });
    }
  }
  return {
    tracks,
    channels: channels.flatMap((channel) => {
      const sharing = byChannel.get(channel);
      return sharing ? [sharing.mix] : [];
    }),
    diagnostics,
  };
}
