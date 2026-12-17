// D-2 regression (docs/audits/2026-12-16-phase1-closure-decision-package.md §16): the Render Score
// must survive alphaTab's score reconstruction — the step its render worker runs on every score it
// receives (`Score.finish` → `Note.chain`) — with every slur link intact, whatever order `finish`
// visits a slur's two notes in. alphaTab 1.9.0 links a note to the note its link starts on only if
// that note was visited first; a slur whose start is in a later voice or on a lower staff therefore
// threw, and the browser drew nothing. The repository's pnpm patch
// (`patches/@coderline__alphatab@1.9.0.patch`) defers such links until their start is visited.
//
// The worker decodes a binary encoding (internal to alphaTab), the public `JsonConverter` the JSON
// encoding; both build the score from the same note ids and call the same `Score.finish`, so these
// tests exercise the code the worker runs. The browser itself is covered by the E1 fixture spec.
import * as alphaTab from '@coderline/alphatab';
import type { MhdDocument, Note } from '@musichub/music-model';
import { beforeAll, describe, expect, it } from 'vitest';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { slursDocument } from '../test-support/render-synthetic.js';
import { upstreamAlphaTab } from '../test-support/upstream-alphatab.js';
import { toAlphaTab } from './to-alphatab.js';

type Path = string;

/** Every note of a score by its position: track/staff/bar/voice/beat/note. */
function notesByPath(score: alphaTab.model.Score): Map<Path, alphaTab.model.Note> {
  const out = new Map<Path, alphaTab.model.Note>();
  score.tracks.forEach((track, t) =>
    track.staves.forEach((staff, s) =>
      staff.bars.forEach((bar, b) =>
        bar.voices.forEach((voice, v) =>
          voice.beats.forEach((beat, bt) =>
            beat.notes.forEach((note, n) => out.set(`${t}/${s}/${b}/${v}/${bt}/${n}`, note)),
          ),
        ),
      ),
    ),
  );
  return out;
}

type Links = [from: Path, to: Path, kind: 'slur' | 'tie'][];

/** The slur and tie links of a score, as position pairs (both directions must agree). */
function linksOf(score: alphaTab.model.Score): Links {
  const notes = notesByPath(score);
  const pathOf = new Map([...notes].map(([p, n]) => [n, p]));
  const links: Links = [];
  for (const [path, note] of notes) {
    if (note.slurDestination) {
      expect(note.slurDestination.slurOrigin, `${path} slur back-link`).toBe(note);
      links.push([path, pathOf.get(note.slurDestination) ?? '?', 'slur']);
    }
    if (note.tieDestination) {
      expect(note.tieDestination.tieOrigin, `${path} tie back-link`).toBe(note);
      links.push([path, pathOf.get(note.tieDestination) ?? '?', 'tie']);
    }
  }
  return links;
}

function renderScore(doc: unknown): alphaTab.model.Score {
  const result = toAlphaTab(doc);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.score;
}

/** What the render worker does with a score: rebuild it from its serialized form and finish it. */
function reconstruct(score: alphaTab.model.Score): alphaTab.model.Score {
  const js = alphaTab.model.JsonConverter.scoreToJsObject(score);
  return alphaTab.model.JsonConverter.jsObjectToScore(js, new alphaTab.Settings());
}

/**
 * One piano track: upper staff bar 1 voice 1 = a b c d (quarters), voice 2 = e f (halves), bar 2 =
 * g h i j; lower staff bar 1 = k l m n, bar 2 = quarters. `finish` visits the upper staff before
 * the lower, and in a bar voice 1 before voice 2.
 */
function orderDocument(pick: (n: Record<string, Note>) => [Note, Note][]): MhdDocument {
  const b = createBuilder('SO');
  const named = (names: string, pitches: number[]) =>
    Object.fromEntries([...names].map((name, i) => [name, b.note({ pitch: pitches[i] ?? 60 })]));
  const n = {
    ...named('abcd', [72, 74, 76, 77]),
    ...named('ef', [60, 62]),
    ...named('ghij', [79, 77, 76, 74]),
    ...named('klmn', [48, 50, 52, 53]),
  } as Record<string, Note>;
  const beats = (names: string, fields = {}) =>
    [...names].map((name) => b.beat([n[name] as Note], fields));
  const upper = b.staff([
    b.bar([beats('abcd'), beats('ef', { duration: b.duration(2) })]),
    b.bar([beats('ghij')]),
  ]);
  const lower = b.staff([b.bar([beats('klmn')]), b.bar([b.quarters(48)])]);
  const slurs = pick(n).map(([from, to]) => ({ id: b.id(), from: from.id, to: to.id }));
  return b.document([b.firstBar(), b.masterBar()], [b.track('Piano', [upper, lower], { slurs })]);
}

describe('slur links survive the render worker’s score reconstruction (D-2)', () => {
  const cases: [name: string, pick: (n: Record<string, Note>) => [Note, Note][]][] = [
    ['a same-voice slur', (n) => [[n.a, n.c] as [Note, Note]]],
    // c (voice 1) is visited before e (voice 2): the end comes first.
    ['a cross-voice slur whose start is visited later', (n) => [[n.e, n.c] as [Note, Note]]],
    // d (upper staff) is visited before k (lower staff): the end comes first.
    ['a cross-staff slur whose start is visited later', (n) => [[n.k, n.d] as [Note, Note]]],
    [
      'forward and backward slurs mixed, chained across voices and staves',
      (n) =>
        [
          [n.a, n.b], // same voice, forward
          [n.e, n.c], // cross-voice, backward
          [n.k, n.d], // cross-staff, backward
          [n.f, n.g], // cross-voice and cross-bar, forward
          [n.l, n.h], // cross-staff and cross-bar, backward
          [n.h, n.j], // chained to the previous one
        ] as [Note, Note][],
    ],
  ];

  it.each(cases)('keeps %s', (_name, pick) => {
    const doc = orderDocument(pick);
    const score = renderScore(doc);
    const before = linksOf(score);
    expect(before.filter(([, , kind]) => kind === 'slur')).toHaveLength(
      doc.tracks[0]?.slurs?.length ?? -1,
    );
    expect(linksOf(reconstruct(score))).toEqual(before);
  });

  it('keeps the A21 slurs document (overlapping, chained, nested, cross-voice, cross-staff)', () => {
    const score = renderScore(slursDocument());
    const before = linksOf(score);
    expect(before.length).toBeGreaterThanOrEqual(7);
    expect(linksOf(reconstruct(score))).toEqual(before);
  });

  // Every Render Score input (synthetic, the four MHD fixtures, the 14 MusicXML imports) — the
  // notation-semantics fixture is the one that threw before the patch.
  it.each(RENDER_INPUTS.map((input) => [input.name, input] as const))(
    '%s reconstructs with every slur and tie link',
    (_name, input) => {
      const result = toAlphaTab(input.load());
      if (!result.ok) return; // refused documents never reach the renderer
      const before = linksOf(result.score);
      expect(linksOf(reconstruct(result.score))).toEqual(before);
    },
  );
});

describe('note links that name no note keep failing or being ignored as before', () => {
  // `scoreToJsObject` gives nested Maps; a note is a Map with lower-case keys.
  type JsNote = Map<string, unknown>;
  const serialized = () => {
    const js = alphaTab.model.JsonConverter.scoreToJsObject(
      renderScore(orderDocument((n) => [[n.a, n.c] as [Note, Note]])),
    ) as unknown;
    const notes: JsNote[] = [];
    const walk = (value: unknown): void => {
      if (value instanceof Map) {
        if (value.has('octave')) notes.push(value as JsNote);
        value.forEach(walk);
      } else if (Array.isArray(value)) value.forEach(walk);
    };
    walk(js);
    const linked = (key: string) =>
      notes.find((n) => typeof n.get(key) === 'number' && n.get(key) !== -1);
    return { js, notes, start: linked('slurdestinationnoteid'), end: linked('sluroriginnoteid') };
  };
  const rebuild = (js: unknown) =>
    alphaTab.model.JsonConverter.jsObjectToScore(js, new alphaTab.Settings());

  it('finds the serialized slur ends (guards the cases below)', () => {
    const { start, end } = serialized();
    expect(start).toBeDefined();
    expect(end).toBeDefined();
    expect(end?.get('sluroriginnoteid')).toBe(start?.get('id'));
  });

  it('refuses a link to a start note that does not exist, naming the link', () => {
    const { js, end } = serialized();
    end?.set('sluroriginnoteid', 987_654);
    // Before the patch this threw a TypeError while linking; it still refuses the score.
    expect(() => rebuild(js)).toThrow(
      /1 note link\(s\) refer to notes that do not exist \(ids 987654\)/,
    );
  });

  it('ignores a dangling destination id, as alphaTab 1.9.0 always did', () => {
    const { js, end } = serialized();
    end?.set('sluroriginnoteid', -1); // the end no longer names its start
    end?.set('isslurdestination', false);
    expect(linksOf(rebuild(js)).filter(([, , kind]) => kind === 'slur')).toEqual([]);
  });
});

describe('published alphaTab 1.9.0 (the patch reversed) still has D-2 — the reason for the patch', () => {
  // Importing the 2.6 MB published module takes about a second alone, more under load: once, in
  // a hook with its own limit, so no test's time includes it.
  let upstream: Awaited<ReturnType<typeof upstreamAlphaTab>>;
  beforeAll(async () => {
    upstream = await upstreamAlphaTab();
  }, 60_000);

  it.each([
    ['a cross-voice slur whose start is visited later', (n: Record<string, Note>) => [n.e, n.c]],
    ['a cross-staff slur whose start is visited later', (n: Record<string, Note>) => [n.k, n.d]],
  ] as const)('throws on %s; MusicHub’s alphaTab does not', (_name, pick) => {
    const score = renderScore(orderDocument((n) => [pick(n) as [Note, Note]]));
    const js = alphaTab.model.JsonConverter.scoreToJsObject(score);
    expect(() => upstream.model.JsonConverter.jsObjectToScore(js, new upstream.Settings())).toThrow(
      /slurDestination/,
    );
    expect(() => reconstruct(score)).not.toThrow();
  });

  it('a same-voice slur works in both', () => {
    const score = renderScore(orderDocument((n) => [[n.a, n.c] as [Note, Note]]));
    const js = alphaTab.model.JsonConverter.scoreToJsObject(score);
    expect(() =>
      upstream.model.JsonConverter.jsObjectToScore(js, new upstream.Settings()),
    ).not.toThrow();
  });
});
