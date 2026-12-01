// Strategy B oracle: the Playback Score's MIDI channels, derived again from the decision text
// (ADR-0002 A5 and A28 P2–P4), not from production code. alphaTex has no channel syntax, so these
// channels are set on the imported Score: the comparison checks the production allocation against
// this second reading of the rules, not against alphaTab. Test support only; not part of the build.
import type { MhdDocument } from '@musichub/music-model';

/** Zero-based melodic MIDI channels: everything but 9, which is percussion's (A5). */
const MELODIC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
const DRUMS = 9;

/** Channels of every document track in order; `null` for a track left out of playback. */
export type OracleChannels = ([number, number] | null)[];

export function oracleChannels(doc: MhdDocument): OracleChannels {
  const melodicTracks = doc.tracks.filter((track) => !track.instrument.percussion);
  // A28 P2: seven or fewer melodic tracks get pairs; otherwise one primary each, and the channels
  // nobody uses as a primary serve as secondaries, handed out in document order.
  const usePairs = melodicTracks.length <= 7;
  const leftOver = MELODIC.filter((_, index) => index >= melodicTracks.length);
  const assigned: { program: number; bank: number; channels: [number, number] }[] = [];
  let n = 0;
  return doc.tracks.map((track): [number, number] | null => {
    if (track.instrument.percussion) return [DRUMS, DRUMS];
    const position = n++;
    const program = track.instrument.midiProgram;
    const bank = track.instrument.bank ?? 0;
    let channels: [number, number] | undefined;
    if (usePairs) {
      channels = [MELODIC[2 * position] ?? -1, MELODIC[2 * position + 1] ?? -1];
    } else if (position < MELODIC.length) {
      const primary = MELODIC[position] ?? -1;
      channels = [primary, leftOver.shift() ?? primary];
    } else {
      // A5: share with the earliest earlier melodic track of the same program and bank, if any.
      channels = assigned.find(
        (other) => other.program === program && other.bank === bank,
      )?.channels;
    }
    if (!channels) return null;
    assigned.push({ program, bank, channels });
    return channels;
  });
}
