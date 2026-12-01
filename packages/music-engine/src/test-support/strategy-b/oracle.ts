// Strategy B oracle (ADR-0002 A1, A27): MHD → alphaTex → alphaTab's own alphaTex importer
// (`ScoreLoader.loadAlphaTex`). Test support only, never a production dependency; not part of the
// build. Imports no production module (see `alphatex.ts` for the independence rules).
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument } from '@musichub/music-model';
import { mhdToAlphaTex, type OracleGap } from './alphatex.js';
import { oracleChannels } from './channels.js';
import { reduceToGaps } from './reduce.js';

export type OracleResult =
  | {
      ok: true;
      score: alphaTab.model.Score;
      tex: string;
      /** What alphaTex cannot express; removed from `expressed`. */
      gaps: OracleGap[];
      /** The input without the gaps: the document both strategies are compared on. */
      expressed: MhdDocument;
    }
  | { ok: false; reason: string; tex?: string };

/** alphaTab 1.9.0 holds alternate endings 1–32 only (a 32-bit mask). */
const MAX_ENDING = 32;

function quietSettings(): alphaTab.Settings {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
}

let plainKeys: ReadonlySet<number> | undefined;

/**
 * GM keys for which alphaTab 1.9.0 has an articulation with the same number that sounds as that
 * key, read from alphaTab itself: every articulation alphaTex can name (`\articulation defaults`)
 * is imported once and its number and output key are compared. Read once, before the first
 * conversion, because an alphaTex import resets alphaTab's global id counters.
 */
export function oraclePlainKeys(): ReadonlySet<number> {
  if (plainKeys) return plainKeys;
  const keys = new Set<number>();
  for (let key = 0; key < 128; key++) {
    const tex = `\\track "Probe" { instrument percussion }\n\\staff { score }\n(${key}).4`;
    try {
      const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, quietSettings());
      const articulation = score.tracks[0]?.percussionArticulations[0];
      if (articulation && articulation.id === key && articulation.outputMidiNumber === key) {
        keys.add(key);
      }
    } catch {
      // No articulation with this number: alphaTex rejects the note.
    }
  }
  plainKeys = keys;
  return keys;
}

/**
 * Builds the Strategy B Score of a document. The caller passes valid MHD (the test inputs are
 * valid fixtures); the oracle does not validate. A document alphaTab cannot hold (endings above
 * 32) has no Strategy B Score either.
 */
export function strategyB(doc: MhdDocument): OracleResult {
  const above = doc.masterBars.flatMap((bar) =>
    (bar.alternateEndings ?? []).filter((ending) => ending > MAX_ENDING),
  );
  if (above.length > 0) {
    return { ok: false, reason: `endings above ${MAX_ENDING}: ${above.join(', ')}` };
  }
  const keys = oraclePlainKeys();
  const { gaps } = mhdToAlphaTex(doc, keys);
  const expressed = gaps.length > 0 ? reduceToGaps(doc, gaps) : doc;
  const { tex, gaps: left } = mhdToAlphaTex(expressed, keys);
  if (left.length > 0) {
    return { ok: false, reason: `gaps left after reduction: ${JSON.stringify(left)}`, tex };
  }
  try {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, quietSettings());
    return { ok: true, score, tex, gaps, expressed };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error), tex };
  }
}

/**
 * The Strategy B Playback Score (A5, A28): the oracle's own channel plan (`channels.ts`), the
 * tracks that get channels, written as alphaTex with the Playback brush default (`bu`/`bd` without
 * a value) and imported by alphaTab. alphaTex has no channel syntax, so the planned channels are
 * set on the imported tracks. `expressed` is the whole input without the alphaTex gaps: Strategy A
 * builds its Playback Score from it.
 */
export function strategyBPlayback(doc: MhdDocument): OracleResult {
  const render = strategyB(doc);
  if (!render.ok) return render;
  const expressed = render.expressed;
  const plan = oracleChannels(expressed);
  const subset: MhdDocument = {
    ...expressed,
    tracks: expressed.tracks.filter((_, index) => plan[index] !== null),
  };
  const channels = plan.filter((entry): entry is [number, number] => entry !== null);
  const { tex, gaps } = mhdToAlphaTex(subset, oraclePlainKeys(), 'playback');
  if (gaps.length > 0) {
    return { ok: false, reason: `gaps left in the Playback subset: ${JSON.stringify(gaps)}`, tex };
  }
  try {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, quietSettings());
    score.tracks.forEach((track, index) => {
      const [primary, secondary] = channels[index] ?? [-1, -1];
      track.playbackInfo.primaryChannel = primary;
      track.playbackInfo.secondaryChannel = secondary;
    });
    return { ok: true, score, tex, gaps: render.gaps, expressed };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error), tex };
  }
}
