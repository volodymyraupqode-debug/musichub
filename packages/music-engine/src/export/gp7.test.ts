// GP7 export (ADR-0002 A44–A48; MUSIC_ENGINE.md §4.4). The tests inspect the written file itself
// (`Content/score.gpif` of the `.gp` ZIP), not only a re-import. Re-imports through alphaTab are
// labelled as internal round trips: alphaTab writes and reads, so they are not independent evidence
// that Guitar Pro or any other application opens the file (OQ2).
import * as alphaTab from '@coderline/alphatab';
import { upstreamAlphaTab } from '../test-support/upstream-alphatab.js';
import { beforeAll, describe, expect, it } from 'vitest';
import * as engine from '../index.js';
import { importScore } from '../import/index.js';
import { allocateChannels } from '../playback/channels.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import {
  bandDocument,
  guitarEndingsDocument,
  manyGuitarsDocument,
  percussionKitDocument,
  unstrungDocument,
} from '../test-support/export-synthetic.js';
import {
  containerVersion,
  count,
  gpif,
  gpifKit,
  gpifNotes,
  gpifTracks,
} from '../test-support/gp-file.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { createBuilder } from '../test-support/mhd-builder.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';
import { finishedDocument, fingeringDocument } from '../test-support/render-synthetic.js';
import { exportGp7 } from './gp7.js';
import { exportGp7With } from './gp7-pipeline.js';

function exported(input: unknown) {
  const result = exportGp7(input);
  if (!result.ok) throw new Error(`not exported: ${JSON.stringify(result.diagnostics)}`);
  return result;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const settings = () => {
  const s = new alphaTab.Settings();
  s.core.logLevel = alphaTab.LogLevel.None;
  return s;
};

describe('exportGp7: the file', () => {
  const doc = bandDocument();
  const result = exported(doc);
  const xml = gpif(result.bytes);
  const tracks = gpifTracks(xml);

  it('is a GP7 container written by alphaTab 1.9.0', () => {
    expect(result.format).toBe('gp7');
    expect(result.bytes).toBeInstanceOf(Uint8Array);
    expect(containerVersion(result.bytes)).toBe('7.0');
    expect(xml).toMatch(
      /^<\?xml version="1\.0" encoding="utf-8"\?><GPIF><GPVersion>8\.1\.3<\/GPVersion>/,
    );
    expect(xml).toContain('<!-- Written by alphaTab 1.9.0');
  });

  it('writes the Render Score tracks with strings or percussion, never the track without strings (A45)', () => {
    expect(tracks.map((track) => track.name)).toEqual(['Guitar', 'Bass', 'Drums']);
    expect(xml).toContain('<Title><![CDATA[Export band]]></Title>');
  });

  it('keeps the real tunings: guitar (two staves) and 4-string bass; percussion as alphaTab writes it', () => {
    const [guitar, bass, drums] = tracks;
    expect(guitar?.staffTunings).toEqual([
      [40, 45, 50, 55, 59, 64],
      [40, 45, 50, 55, 59, 64],
    ]);
    expect(bass?.staffTunings).toEqual([[28, 33, 38, 43]]);
    expect(drums?.staffTunings).toEqual([[0, 0, 0, 0, 0, 0]]);
    expect(drums?.tuningInstruments).toEqual(['Undefined']);
    // alphaTab names the real standard tuning of both guitar staves; no other staff has one.
    expect(count(xml, 'Label')).toBeGreaterThan(0);
    expect([...xml.matchAll(/Guitar Standard Tuning/g)]).toHaveLength(2);
  });

  it('keeps each instrument: GM program and instrument set per track', () => {
    expect(tracks.map((t) => t.program)).toEqual([25, 33, 0]);
    expect(tracks[2]?.instrumentType).toBe('drumKit');
  });

  it('writes the export channel plan, never the Render Score placeholder 0/0 (A44)', () => {
    expect(tracks.map((t) => [t.primaryChannel, t.secondaryChannel])).toEqual([
      [0, 1],
      [2, 3],
      [9, 9],
    ]);
  });

  it('writes no slur and no legato: slurs are left out with a diagnostic each (A46)', () => {
    expect(count(xml, 'Legato')).toBe(0);
    const slurs = result.diagnostics.filter((d) => d.feature === 'track.slurs');
    const guitar = doc.tracks[0];
    expect(slurs).toEqual(
      (guitar?.slurs ?? []).map((slur) => ({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'track.slurs',
        mhdIds: [slur.id, slur.from, slur.to],
        location: { track: 0 },
        detail:
          'The slur is left out of the Guitar Pro file: alphaTab 1.9.0 writes only beat legato to GP7, not slurs between notes',
      })),
    );
  });

  it('keeps the ottava: the bar-2 beats of the first guitar staff are written 8va', () => {
    expect(count(xml, 'Ottavia')).toBe(4);
    expect([...xml.matchAll(/<Ottavia>([^<]*)<\/Ottavia>/g)].map(([, v]) => v)).toEqual([
      '8va',
      '8va',
      '8va',
      '8va',
    ]);
    expect(result.diagnostics.filter((d) => d.feature === 'bar.ottava')).toEqual([]);
  });
});

describe('exportGp7: diagnostics (A47, A48)', () => {
  const doc = bandDocument();
  const result = exported(doc);
  const piano = doc.tracks[3];
  const byFeature = (feature: string) => result.diagnostics.filter((d) => d.feature === feature);

  it('every diagnostic is an export diagnostic, in a deterministic order', () => {
    expect(result.diagnostics.every((d) => d.aspect === 'export')).toBe(true);
    expect(exported(bandDocument()).diagnostics).toEqual(result.diagnostics);
  });

  it('the left-out track without strings: unsupported/warning with the track and staff', () => {
    expect(byFeature('staff.stringed')).toEqual([
      {
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'staff.stringed',
        mhdIds: [piano?.id, piano?.staves[0]?.id],
        location: { track: 3, staff: 0 },
        detail:
          'Track "Piano" is left out of the Guitar Pro file: alphaTab 1.9.0\'s GP7 writer gives a staff without strings a guitar tuning and guitar fingering it does not have',
      },
    ]);
  });

  it('tenuto with an accent: the tenuto is lost (unsupported/warning, note id, source track)', () => {
    const [tenuto] = byFeature('note.effects.tenuto');
    expect(tenuto).toMatchObject({
      code: 'unsupported',
      severity: 'warning',
      aspect: 'export',
      location: { track: 0 },
    });
    expect(tenuto?.mhdIds).toHaveLength(1);
  });

  it('half-open hi-hat on GM 42: approximated, raised to warning in the export (A12)', () => {
    const halfOpen = byFeature('note.pitch').filter((d) => d.code === 'approximated');
    expect(halfOpen).toHaveLength(1);
    expect(halfOpen[0]).toMatchObject({
      severity: 'warning',
      aspect: 'export',
      location: { track: 2 },
    });
    expect(halfOpen[0]?.detail).toContain('GM 42 + halfOpen');
  });

  it('the unplaced fermata is reported (unsupported/warning)', () => {
    const [fermata] = byFeature('masterBar.fermatas');
    expect(fermata).toMatchObject({ code: 'unsupported', severity: 'warning', aspect: 'export' });
  });

  it('uses only known codes; render-limited (display only) is never passed on', () => {
    for (const d of result.diagnostics) expect(engine.DIAGNOSTIC_CODES).toContain(d.code);
    expect(result.diagnostics.some((d) => d.code === 'render-limited')).toBe(false);
  });
});

describe('exportGp7: staff transposition (one per track in GP7)', () => {
  it("writes the first staff's transposition once per track; equal staves report nothing", () => {
    const result = exported(bandDocument());
    const transposes = [
      ...gpif(result.bytes).matchAll(
        /<Transpose><Chromatic>(-?\d+)<\/Chromatic><Octave>(-?\d+)<\/Octave><\/Transpose>/g,
      ),
    ].map((m) => Number(m[2]) * 12 + Number(m[1]));
    expect(transposes).toEqual([-12, -12, 0]); // guitar (two staves), bass, drums
    expect(result.diagnostics.some((d) => d.feature === 'staff.transpositionPitch')).toBe(false);
  });

  it('a later staff with a different transposition is reported, not silently written as the first', () => {
    const doc = bandDocument();
    const lower = doc.tracks[0]?.staves[1];
    if (!lower) throw new Error('setup');
    delete lower.transpositionPitch;
    const result = exported(doc);
    expect(result.diagnostics.filter((d) => d.feature === 'staff.transpositionPitch')).toEqual([
      {
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'staff.transpositionPitch',
        mhdIds: [lower.id],
        location: { track: 0, staff: 1 },
        detail:
          "The staff's transposition (0 semitones) is not in the Guitar Pro file: it stores one transposition per track, the first staff's (-12)",
      },
    ]);
  });
});

describe('exportGp7: left-hand fingering (A49)', () => {
  const result = exported(fingeringDocument());
  const notes = gpifNotes(gpif(result.bytes));

  it('writes MHD fingers 1–5 as GPIF LeftFingering I, M, A, C and P (thumb); finger 0 is not written', () => {
    // Guitar notes in score order (the piano track has no strings and is left out, A45):
    // MHD left 0, 1 (+ right a), 2, 3, 4, 5, none, none (+ right m).
    expect(notes.map((note) => note.leftFingering)).toEqual([
      undefined,
      'I',
      'M',
      'A',
      'C',
      'P',
      undefined,
      undefined,
    ]);
    expect(notes.map((note) => note.rightFingering)).toEqual([
      undefined,
      'A',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'M',
    ]);
  });

  it('reports finger 0 (open string / no finger) as left out, once per note with its location', () => {
    expect(result.diagnostics.filter((d) => d.feature === 'note.effects.fingering.left')).toEqual([
      {
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        feature: 'note.effects.fingering.left',
        mhdIds: ['FG0000000002'],
        location: { track: 0, staff: 0, bar: 0, voice: 0, beat: 0, note: 0 },
        detail:
          'Left-hand finger 0 (open string / no finger) is left out of the Guitar Pro file: alphaTab 1.9.0 writes only the five fingers',
      },
    ]);
  });

  it('internal round trip (not independent evidence): alphaTab reads 1–5 back; 0 comes back as no fingering', () => {
    const back = importScore(result.bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('RB'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    const beats = back.document.tracks[0]?.staves[0]?.bars.flatMap(
      (bar) => bar.voices[0]?.beats ?? [],
    );
    expect(beats?.map((beat) => beat.notes[0]?.effects?.fingering)).toEqual([
      undefined,
      { left: 1, right: 'a' },
      { left: 2 },
      { left: 3 },
      { left: 4 },
      { left: 5 },
      undefined,
      { right: 'm' },
    ]);
  });
});

describe('exportGp7: failures', () => {
  it('rejects an invalid document with invalid-document and the validation issues', () => {
    const result = exportGp7({ format: 'musichub', schemaVersion: 1 });
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'invalid-document', severity: 'error', aspect: 'export' }),
    ]);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result).not.toHaveProperty('bytes');
  });

  it('fails when no track can be written (only tracks without strings), with the reasons', () => {
    const result = exportGp7(unstrungDocument());
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, d.severity, d.feature])).toEqual([
      ['unsupported', 'warning', 'staff.stringed'],
      ['unsupported', 'warning', 'staff.stringed'],
      ['unsupported', 'error', 'document'],
    ]);
  });

  it('a serializer exception is export-failed, without the exception text', () => {
    const result = exportGp7With(bandDocument(), () => {
      throw new Error('internal detail 1234');
    });
    expect(result.ok).toBe(false);
    const failed = result.diagnostics.filter((d) => d.code === 'export-failed');
    expect(failed).toEqual([
      {
        code: 'export-failed',
        severity: 'error',
        aspect: 'export',
        feature: 'document',
        mhdIds: [],
        detail: "alphaTab's GP7 writer failed; no file is produced",
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('1234');
  });

  it('ending 32 fails the export (the GP7 writer would drop all endings of that bar); 31 is written', () => {
    const ok = exported(guitarEndingsDocument(31));
    expect([...gpif(ok.bytes).matchAll(/<AlternateEndings>([^<]*)</g)].map(([, v]) => v)).toEqual([
      Array.from({ length: 30 }, (_, i) => i + 1).join(' '),
      '31',
    ]);
    const doc = guitarEndingsDocument(32);
    const result = exportGp7(doc);
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual([
      {
        code: 'unsupported',
        severity: 'error',
        aspect: 'export',
        feature: 'masterBar.alternateEndings',
        mhdIds: [doc.masterBars[2]?.id],
        location: { bar: 2 },
        detail:
          "Bar 3 has ending 32; alphaTab 1.9.0's GP7 writer would drop every ending of this bar, so no file is written",
      },
    ]);
  });

  it('guard: alphaTab 1.9.0 itself drops the endings of a bar with ending 32', () => {
    const render = toAlphaTab(guitarEndingsDocument(32));
    if (!render.ok) throw new Error('no Render Score');
    const xml = gpif(new alphaTab.exporter.Gp7Exporter().export(render.score, settings()));
    expect([...xml.matchAll(/<AlternateEndings>([^<]*)</g)]).toHaveLength(1);
  });

  it('a Render Score failure (an ending above 32) fails the export', () => {
    const input = RENDER_INPUTS.find((entry) => entry.name === 'synthetic-endings-32');
    if (!input) throw new Error('missing input');
    const doc = input.load();
    const masterBar = doc.masterBars[1];
    if (masterBar) masterBar.alternateEndings = [33];
    expect(exportGp7(doc).ok).toBe(false);
  });
});

describe('exportGp7: determinism and immutability', () => {
  it('equal input gives equal bytes, also after other alphaTab work in between', () => {
    const a = exported(bandDocument()).bytes;
    importScore(new TextEncoder().encode('\\title "x" . 3.3 3.3'), {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('X'),
    });
    toAlphaTab(manyGuitarsDocument(3, [25]));
    const b = exported(bandDocument()).bytes;
    expect(b).toEqual(a);
    expect(b).not.toBe(a);
  });

  it('never changes the input (a deep-frozen document exports and stays equal)', () => {
    const doc = bandDocument();
    const before = JSON.stringify(doc);
    expect(exportGp7(deepFreeze(doc)).ok).toBe(true);
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('exportGp7: channel plan (A44)', () => {
  const channels = (count: number, programs: number[]) => {
    const result = exportGp7(manyGuitarsDocument(count, programs));
    if (!result.ok) throw new Error('not exported');
    return { result, tracks: gpifTracks(gpif(result.bytes)) };
  };

  it('percussion on 9/9; up to 7 melodic tracks get consecutive pairs, never channel 9', () => {
    const { tracks } = channels(7, [25, 26, 27, 28, 29, 30, 31]);
    expect(tracks.map((t) => [t.primaryChannel, t.secondaryChannel])).toEqual([
      [9, 9],
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [8, 10],
      [11, 12],
      [13, 14],
    ]);
  });

  it('8–15 melodic tracks: one primary each, spare channels as secondaries', () => {
    const { tracks } = channels(8, [25, 26, 27, 28, 29, 30, 31, 32]);
    expect(tracks.slice(1).map((t) => t.primaryChannel)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(tracks.slice(1).map((t) => t.secondaryChannel)).toEqual([8, 10, 11, 12, 13, 14, 15, 7]);
  });

  it('the 16th melodic track shares the channels of the earliest track with its program (info)', () => {
    const { result, tracks } = channels(16, [25, 26]);
    expect(tracks).toHaveLength(17);
    expect(tracks[16]?.primaryChannel).toBe(tracks[2]?.primaryChannel);
    expect(tracks[16]?.secondaryChannel).toBe(tracks[2]?.secondaryChannel);
    expect(result.diagnostics.filter((d) => d.code === 'engine-policy')).toEqual([
      expect.objectContaining({
        code: 'engine-policy',
        severity: 'info',
        aspect: 'export',
        location: { track: 16 },
      }),
    ]);
  });

  it('a 16th melodic track with no matching program is left out (engine-policy/warning)', () => {
    const programs = Array.from({ length: 16 }, (_, i) => 25 + i);
    const doc = manyGuitarsDocument(16, programs);
    const { result, tracks } = channels(16, programs);
    expect(tracks).toHaveLength(16);
    expect(tracks.map((t) => t.name)).not.toContain('Guitar 16');
    expect(result.diagnostics.filter((d) => d.code === 'engine-policy')).toEqual([
      expect.objectContaining({
        code: 'engine-policy',
        severity: 'warning',
        aspect: 'export',
        feature: 'track.instrument',
        mhdIds: [doc.tracks[16]?.id],
        location: { track: 16 },
      }),
    ]);
  });

  it("every written track has the plan's channels, not the Render Score placeholder 0/0", () => {
    for (const n of [1, 7, 8, 15]) {
      const doc = manyGuitarsDocument(n, [25]);
      const plan = allocateChannels(doc).tracks.map((t) => t.playback);
      const { tracks } = channels(n, [25]);
      expect(
        tracks.map((t) => ({ primary: t.primaryChannel, secondary: t.secondaryChannel })),
      ).toEqual(plan);
      // Up to 7 melodic tracks no track is 0/0; with 8–15 the first track's single channel is 0
      // and, without a spare channel left for it, its secondary too (the plan, not a placeholder).
      const zero = tracks.filter((t) => t.primaryChannel === 0 && t.secondaryChannel === 0);
      expect(zero).toHaveLength(n === 15 ? 1 : 0);
    }
  });
});

describe('exportGp7: every Render Score input', () => {
  describe.each(RENDER_INPUTS)('$name', ({ load }) => {
    it('exports or fails with diagnostics, never throws; written tracks keep their MHD tuning', () => {
      const doc = load();
      const result = exportGp7(doc);
      if (!result.ok) {
        expect(result.diagnostics.some((d) => d.severity === 'error')).toBe(true);
        return;
      }
      const written = doc.tracks.filter(
        (track) => track.instrument.percussion || track.staves.every((staff) => staff.stringed),
      );
      const tracks = gpifTracks(gpif(result.bytes));
      expect(tracks.map((t) => t.name)).toEqual(written.map((t) => t.name));
      tracks.forEach((track, i) => {
        const mhd = written[i];
        if (!mhd || mhd.instrument.percussion) return;
        expect(track.staffTunings).toEqual(
          mhd.staves.map((staff) => [...(staff.stringed?.tuning ?? [])].reverse()),
        );
      });
      expect(result.diagnostics.every((d) => d.aspect === 'export')).toBe(true);
    });
  });
});

describe('alphaTab 1.9.0 behaviour the export works around (guards: fail when alphaTab changes)', () => {
  // The published alphaTab 1.9.0 for the A46 guard: imported once, in a hook with its own limit
  // (a 2.6 MB module; about a second alone, more under load).
  let upstream: Awaited<ReturnType<typeof upstreamAlphaTab>>;
  beforeAll(async () => {
    upstream = await upstreamAlphaTab();
  }, 60_000);

  it('K11: Gp7Exporter writes a guitar tuning on a staff without strings', () => {
    const render = toAlphaTab(unstrungDocument());
    if (!render.ok) throw new Error('no Render Score');
    const xml = gpif(new alphaTab.exporter.Gp7Exporter().export(render.score, settings()));
    expect(gpifTracks(xml)[0]?.staffTunings).toEqual([[40, 45, 50, 55, 59, 64]]);
    expect(xml).toContain('Guitar Standard Tuning');
  });

  it('A46: a slur whose end comes before its start in alphaTab order (second staff → first) crashes Gp7Exporter', () => {
    const doc = bandDocument();
    doc.tracks = doc.tracks.slice(0, 1);
    const render = toAlphaTab(doc);
    if (!render.ok) throw new Error('no Render Score');
    // Published alphaTab 1.9.0 (MusicHub's patch reversed, test-support/upstream-alphatab.ts): its
    // `_cloneScore` rebuilds the Score and `Note.chain` throws — the reason A46 was decided.
    // The crash is the slur link itself (not a mismatch between the two builds: the control after
    // the forward-only document below exports with the same upstream build).
    expect(() =>
      new upstream.exporter.Gp7Exporter().export(render.score, new upstream.Settings()),
    ).toThrow(TypeError);
    expect(() =>
      new upstream.exporter.Gp7Exporter().export(render.score, new upstream.Settings()),
    ).toThrow(/slurDestination/);
    // MusicHub's patched alphaTab (ADR-0009, D-2) links such slurs; A46 itself is unchanged (the
    // export still writes no slur, below) until the owner revisits it.
    expect(() =>
      new alphaTab.exporter.Gp7Exporter().export(render.score, settings()),
    ).not.toThrow();
    const forward = bandDocument();
    forward.tracks = forward.tracks.slice(0, 1);
    const guitar = forward.tracks[0];
    if (guitar?.slurs) guitar.slurs = [guitar.slurs[0], guitar.slurs[1]] as typeof guitar.slurs;
    const ok = toAlphaTab(forward);
    if (!ok.ok) throw new Error('no Render Score');
    const xml = gpif(new alphaTab.exporter.Gp7Exporter().export(ok.score, settings()));
    expect(count(xml, 'Legato')).toBe(0); // and note slurs are not written at all
    // Control: the published build exports the forward-only slurs of the same document.
    expect(() =>
      new upstream.exporter.Gp7Exporter().export(ok.score, new upstream.Settings()),
    ).not.toThrow();
  });

  it('grace durations: Gp7Exporter re-runs finish() on a clone, so a duration set on the export Score is replaced', () => {
    // Why the export cannot restore an MHD grace duration (the `approximated` beat.duration of the
    // Render Score): `_cloneScore` goes through JsonConverter, which calls Score.finish() again and
    // sets every grace beat's duration from its group size (one grace: an eighth).
    const render = toAlphaTab(finishedDocument());
    if (!render.ok) throw new Error('no Render Score');
    const grace = render.score.tracks[0]?.staves[0]?.bars[0]?.voices[0]?.beats[0];
    expect(grace?.graceType).toBe(alphaTab.model.GraceType.BeforeBeat);
    if (!grace) throw new Error('no grace beat');
    grace.duration = alphaTab.model.Duration.ThirtySecond;
    const xml = gpif(new alphaTab.exporter.Gp7Exporter().export(render.score, settings()));
    expect(xml).not.toContain('<NoteValue>32nd</NoteValue>');
    expect(grace.duration).toBe(alphaTab.model.Duration.ThirtySecond); // the input is not changed
  });

  it('fret count: GpifWriter writes 24 for every staff, whatever the staff has', () => {
    const doc = bandDocument();
    const stringed = doc.tracks[0]?.staves[0]?.stringed;
    if (!stringed) throw new Error('no stringed staff');
    stringed.fretCount = 22;
    const result = exported(doc);
    const xml = gpif(result.bytes);
    expect([...xml.matchAll(/"FretCount"><Fret>(\d+)</g)].map((m) => m[1])).toEqual([
      '24',
      '24',
      '24',
      '24',
    ]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ feature: 'staff.stringed.fretCount', severity: 'info' }),
    );
  });

  it('tenuto with accent: one accentuation per note in alphaTab, so the file holds the accent only', () => {
    // GPIF's <Accent> is a bit set (8 accent, 16 tenuto) and could hold both; alphaTab's
    // Note.accentuated holds one value, so the writer never sets both bits.
    const result = exported(bandDocument());
    expect([...gpif(result.bytes).matchAll(/<Accent>(\d+)<\/Accent>/g)].map((m) => m[1])).toEqual([
      '8',
    ]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ feature: 'note.effects.tenuto', severity: 'warning' }),
    );
  });
});

describe('internal round trip through alphaTab (not independent evidence)', () => {
  it('alphaTab re-imports the band file with the written tracks, tunings and percussion', () => {
    const back = importScore(exported(bandDocument()).bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('RT'),
    });
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.document.tracks.map((t) => [t.name, t.instrument.percussion])).toEqual([
      ['Guitar', false],
      ['Bass', false],
      ['Drums', true],
    ]);
    expect(back.document.tracks[1]?.staves[0]?.stringed?.tuning).toEqual([43, 38, 33, 28]);
    expect(back.document.masterBars).toHaveLength(2);
  });
});

describe('public API (A47)', () => {
  it('exports exportGp7 and its result type, never the pipeline or a serializer', () => {
    expect(typeof engine.exportGp7).toBe('function');
    expect(Object.keys(engine)).not.toContain('exportGp7With');
    expect(engine.DIAGNOSTIC_CODES).toContain('export-failed');
  });
});

describe('exportGp7: custom drum-kit pieces and percussion ottava (MUSIC_ENGINE.md §4.4)', () => {
  const source = percussionKitDocument();
  const result = exported(source);
  const xml = gpif(result.bytes);
  const kit = gpifKit(xml, 0);
  const piece = (name: string) => kit.find((p) => p.name === name);
  const drumPitches = source.tracks[0]?.staves[0]?.bars.flatMap((bar) =>
    (bar.voices[0]?.beats ?? []).map((beat) => beat.notes[0]?.pitch),
  );

  it('custom pieces whose number belongs to a built-in piece get free numbers; built-in numbers stay', () => {
    expect(piece('GM 91')).toMatchObject({ inputs: [0], output: 91 });
    expect(piece('GM 92')).toMatchObject({ inputs: [1], output: 92 });
    expect(piece('GM 126')).toMatchObject({ inputs: [2], output: 126 });
    expect(piece('GM 27')).toMatchObject({ inputs: [27], output: 27 }); // its number is free
    expect(piece('Snare (rim shot)')).toMatchObject({ inputs: [91], output: 38 });
    expect(piece('Snare (hit)')).toMatchObject({ inputs: [38], output: 38 });
    expect(piece('Kick (hit)')).toMatchObject({ inputs: [36], output: 36 });
    const inputs = kit.flatMap((p) => p.inputs);
    expect(new Set(inputs).size).toBe(inputs.length); // no two pieces share a number
  });

  it('every drum note refers to the piece that sounds its key (notes refer to pieces by index)', () => {
    const notes = gpifNotes(xml).slice(0, drumPitches?.length);
    expect(notes.map((note) => kit[note.articulation ?? -1]?.output)).toEqual(drumPitches);
    // The built-in rim shot note keeps its piece.
    expect(kit[notes[4]?.articulation ?? -1]?.name).toBe('Snare (rim shot)');
  });

  it('the ottava of the percussion staff is not written; the guitar’s is', () => {
    expect([...xml.matchAll(/<Ottavia>([^<]*)<\/Ottavia>/g)].map(([, v]) => v)).toEqual([
      '8va',
      '8va',
      '8va',
      '8va',
    ]); // the guitar's bar 3 only
    expect(result.diagnostics.filter((d) => d.feature === 'bar.ottava')).toEqual([
      expect.objectContaining({
        code: 'unsupported',
        severity: 'warning',
        aspect: 'export',
        mhdIds: [source.tracks[0]?.staves[0]?.bars[2]?.id],
        location: { track: 0, staff: 0, bar: 2 },
      }),
    ]);
    // The validator's warning stays.
    expect(result.issues.map((issue) => issue.code)).toContain('ottava-not-displayed');
  });

  it('a remapped piece is reported as information, not as a loss', () => {
    expect(
      result.diagnostics
        .filter((d) => d.code === 'engine-policy' && d.feature === 'note.pitch')
        .map((d) => [d.severity, d.detail.match(/key (\d+).*number (\d+)/)?.slice(1)]),
    ).toEqual([
      ['info', ['91', '0']],
      ['info', ['92', '1']],
      ['info', ['126', '2']],
    ]);
  });

  it('re-import: every drum key, the custom ones included, comes back unchanged and unreported', () => {
    const back = importScore(result.bytes, {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('PK'),
    });
    if (!back.ok) throw new Error(JSON.stringify(back.diagnostics));
    const drums = back.document.tracks[0]?.staves[0];
    expect(
      drums?.bars.flatMap((bar) => (bar.voices[0]?.beats ?? []).map((b) => b.notes[0]?.pitch)),
    ).toEqual(drumPitches);
    expect(drums?.bars[1]?.voices[0]?.beats[0]?.notes[0]).toMatchObject({
      pitch: 38,
      drumTechnique: 'rimshot',
    });
    expect(drums?.bars[2]).not.toHaveProperty('ottava');
    expect(back.document.tracks[1]?.staves[0]?.bars[2]?.ottava).toBe('8va');
    expect(back.diagnostics.filter((d) => d.feature.startsWith('note'))).toEqual([]);
  });

  it('the same mapping on every export and for any order of the notes', () => {
    expect(exported(percussionKitDocument()).bytes).toEqual(result.bytes);
    const reversed = gpifKit(gpif(exported(percussionKitDocument('reverse')).bytes), 0);
    const byName = (pieces: typeof kit) =>
      Object.fromEntries(pieces.map((p) => [p.name, p.inputs]));
    expect(byName(reversed)).toEqual(byName(kit));
  });

  it('never changes the source document', () => {
    const frozen = deepFreeze(percussionKitDocument());
    const before = JSON.stringify(frozen);
    expect(exported(frozen).ok).toBe(true);
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it('too many custom keys for the free numbers: the export fails, naming the keys', () => {
    const b = createBuilder('EX');
    // 34 custom keys keep the 34 free numbers themselves; 91 then has none left.
    const keys = [...Array.from({ length: 29 }, (_, n) => n), 32, 88, 89, 90, 121, 91];
    const bars = [];
    for (let i = 0; i < keys.length; i += 4) {
      bars.push(b.bar([keys.slice(i, i + 4).map((pitch) => b.beat([b.note({ pitch })]))]));
    }
    const last = bars[bars.length - 1];
    const lastBeats = last?.voices[0]?.beats;
    while (lastBeats && lastBeats.length < 4) lastBeats.push(b.rest(4));
    const doc = b.document(
      bars.map((_, i) => (i === 0 ? b.firstBar() : b.masterBar())),
      [
        b.track('Drums', [b.staff(bars)], {
          instrument: { family: 'drums', midiProgram: 0, percussion: true },
        }),
      ],
    );
    const failed = exportGp7(doc);
    expect(failed.ok).toBe(false);
    expect(failed.diagnostics.filter((d) => d.severity === 'error')).toEqual([
      expect.objectContaining({
        code: 'unsupported',
        feature: 'note.pitch',
        location: { track: 0 },
      }),
    ]);
    expect(failed.diagnostics.find((d) => d.severity === 'error')?.detail).toContain('(91)');
  });
});
