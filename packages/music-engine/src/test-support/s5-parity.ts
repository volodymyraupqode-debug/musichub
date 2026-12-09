// Test support: the S5 timeline parity harness (MUSIC_ENGINE.md §10 S5, §3.5; ADR-0002 Amendment 5,
// A42; ROADMAP.md §Phase 1 *Exit*). It compares what MusicHub derives with what alphaTab 1.9.0
// plays, through the real paths, and classifies every difference. Not part of the build.
//
// - Reference (the oracle): the MIDI file the player loads. alphaTab's `MidiFileGenerator` writes
//   the Render Score's MIDI (`AlphaSynthMidiFileHandler`), the `midiLoad` hook replaces it with the
//   Playback Score's (`rewriteMidiFile`, sustain pedal applied), and alphaTab's offline synthesizer
//   reports its end (`midiLoaded`). Nothing of it is recomputed here.
// - Subjects: (1) music-model's timeline with the NoteEvents placed on it (`buildNoteEvents`); file
//   tick = score tick + `leadInTicks`, the audio-time origin; (2) the MIDI export's projection.
// - Compared exactly (integers, no tolerance): per MHD track, each note's on tick, key, velocity
//   and off tick; tempo events by tick and bpm (to 10⁻⁶); the bar order; the end tick and the end
//   in ms (synthesizer float, to 10⁻⁶). Track identity is the MHD id (alphaTab's track index mapped
//   through the Playback Score's id map); the channel is checked to be one of the track's A5 pair.
// - Classification per track, each step on what earlier steps left (as the S5 spike, §3): exact →
//   duration (same on, key, velocity) → velocity (same on, key) → pitch (same on) → timing (same
//   key, nearest on) → missing (reference only) / extra (subject only).
// - Intentional differences are declared per scenario with their decision and are the only
//   differences allowed; everything else fails.
import * as alphaTab from '@coderline/alphatab';
import { buildTimeline, type MhdDocument } from '@musichub/music-model';
import { projectMidi } from '../export/midi-projection.js';
import { rewriteMidiFile } from '../playback/hook.js';
import { buildNoteEvents } from '../playback/note-events.js';
import { toPlaybackScore } from '../playback/to-playback-score.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { renderMidi, steppedSynth } from './playback-midi.js';

export type ParityNote = {
  track: string;
  channel: number | null;
  key: number;
  velocity: number;
  on: number;
  off: number;
  /** MusicHub side only: the source note. */
  noteId?: string;
  /** Milliseconds of the note-on from the audio-time origin (each side from its own tempo). */
  onMs?: number;
};
export type ParityTempo = { tick: number; bpm: number };
export type ParitySide = {
  notes: ParityNote[];
  tempo: ParityTempo[];
  /** Master-bar indices in played order. */
  order: number[];
  endTick: number;
  endMs: number | null;
};

export type DifferenceKind =
  'ms' | 'duration' | 'velocity' | 'pitch' | 'timing' | 'missing' | 'extra';
export type Difference = {
  kind: DifferenceKind;
  track: string;
  reference?: ParityNote;
  subject?: ParityNote;
};

/** A documented difference: which notes it covers and the decision that makes it intentional. */
export type Intentional = {
  kind: DifferenceKind;
  decision: string;
  covers: (difference: Difference) => boolean;
};

export type ParityReport = {
  differences: Difference[];
  unexplained: Difference[];
  explained: { difference: Difference; decision: string }[];
  exact: number;
  tempo: { reference: ParityTempo[]; subject: ParityTempo[]; equal: boolean };
  order: { reference: number[]; subject: number[]; equal: boolean };
  end: {
    reference: { tick: number; ms: number | null };
    subject: { tick: number; ms: number | null };
    equal: boolean;
  };
};

const quiet = () => {
  const settings = new alphaTab.Settings();
  settings.core.logLevel = alphaTab.LogLevel.None;
  return settings;
};

/** The reference: the MIDI the player loads, and the end alphaTab's synthesizer reports. */
export function alphaTabSide(doc: MhdDocument): ParitySide & { channelsOk: boolean } {
  const render = toAlphaTab(doc);
  const build = toPlaybackScore(doc);
  if (!render.ok || !build.ok) throw new Error('no Render or Playback Score');
  const { file } = renderMidi(render.score);
  const played = rewriteMidiFile(file, build, quiet());
  const trackId = (index: number) => {
    const track = build.score.tracks[index];
    return (track && build.idMap.mhdIdOf(track)) ?? `#${index}`;
  };
  const pairs = new Map(
    build.channels.tracks.flatMap((t) => (t.playback ? [[t.trackId, t.playback] as const] : [])),
  );
  const open = new Map<string, alphaTab.midi.NoteOnEvent[]>();
  const notes: ParityNote[] = [];
  const tempo: ParityTempo[] = [];
  let channelsOk = true;
  for (const event of file.events) {
    if (event instanceof alphaTab.midi.TempoChangeEvent) {
      tempo.push({ tick: event.tick, bpm: event.beatsPerMinute });
    } else if (event instanceof alphaTab.midi.NoteOnEvent) {
      const key = `${event.track}:${event.channel}:${event.noteKey}`;
      open.set(key, [...(open.get(key) ?? []), event]);
    } else if (event instanceof alphaTab.midi.NoteOffEvent) {
      const key = `${event.track}:${event.channel}:${event.noteKey}`;
      const on = open.get(key)?.shift();
      if (!on) continue;
      const track = trackId(on.track);
      const pair = pairs.get(track);
      if (pair && on.channel !== pair.primary && on.channel !== pair.secondary) channelsOk = false;
      notes.push({
        track,
        channel: on.channel,
        key: on.noteKey,
        velocity: on.noteVelocity,
        on: on.tick,
        off: event.tick,
      });
    }
  }
  // alphaTab's own tempo events turn its ticks into ms (the player's arithmetic, PPQ 960).
  const sorted = [...tempo].sort((a, b) => a.tick - b.tick);
  const msAt = (tick: number) => {
    let ms = 0;
    let at = 0;
    let bpm = sorted[0]?.bpm ?? 120;
    for (const t of sorted) {
      if (t.tick > tick) break;
      ms += ((t.tick - at) * 60_000) / (bpm * 960);
      at = t.tick;
      bpm = t.bpm;
    }
    return ms + ((tick - at) * 60_000) / (bpm * 960);
  };
  for (const note of notes) note.onMs = msAt(note.on);
  const { synth, destroy } = steppedSynth();
  let end = { tick: Number.NaN, ms: Number.NaN };
  synth.midiLoaded.on((e) => {
    end = { tick: e.endTick, ms: e.endTime };
  });
  synth.loadMidiFile(file);
  destroy();
  return {
    notes,
    tempo,
    order: played.tickLookup.masterBars.map((bar) => bar.masterBar.index),
    endTick: end.tick,
    endMs: end.ms,
    channelsOk,
  };
}

/** Subject 1: music-model's timeline and the NoteEvents placed on it. */
export function musicHubSide(doc: MhdDocument): ParitySide {
  const timeline = buildTimeline(doc);
  const events = buildNoteEvents(doc);
  if (!timeline.ok || !events.ok) throw new Error('no timeline or NoteEvents');
  const lead = timeline.timeline.leadInTicks;
  return {
    notes: events.events.map((e) => ({
      track: e.trackId,
      channel: null,
      key: e.pitch,
      velocity: e.velocity,
      on: e.startTick + lead,
      off: e.startTick + e.durationTicks + lead,
      noteId: e.noteId,
      onMs: e.startMs,
    })),
    tempo: timeline.timeline.tempo.map((point) => ({ tick: point.tick + lead, bpm: point.bpm })),
    order: timeline.timeline.played.map((bar) => bar.bar),
    endTick: timeline.timeline.totalTicks + lead,
    endMs: timeline.timeline.durationMs,
  };
}

/** Subject 2: the MIDI export's projection (the events `exportMidi` writes). */
export function exportSide(doc: MhdDocument): ParitySide {
  const projection = projectMidi(doc);
  const timeline = buildTimeline(doc);
  if (!projection.ok || !timeline.ok) throw new Error('no export');
  const plan = toPlaybackScore(doc);
  if (!plan.ok) throw new Error('no plan');
  const written = plan.channels.tracks.filter((t) => t.playback).map((t) => t.trackId);
  const notes: ParityNote[] = [];
  const tempo: ParityTempo[] = [];
  projection.file.tracks.forEach((track, index) => {
    const open = new Map<
      string,
      { tick: number; channel: number; key: number; velocity: number }[]
    >();
    for (const event of [...track.events].sort(
      (a, b) => a.tick - b.tick || (a.type === 'noteOff' ? -1 : 1),
    )) {
      if (event.type === 'tempo')
        tempo.push({ tick: event.tick, bpm: 60_000_000 / event.microsecondsPerQuarter });
      if (event.type === 'noteOn') {
        const key = `${event.channel}:${event.key}`;
        open.set(key, [
          ...(open.get(key) ?? []),
          { tick: event.tick, channel: event.channel, key: event.key, velocity: event.velocity },
        ]);
      }
      if (event.type === 'noteOff') {
        const on = open.get(`${event.channel}:${event.key}`)?.shift();
        if (on)
          notes.push({
            track: written[index - 1] ?? `#${index}`,
            channel: on.channel,
            key: on.key,
            velocity: on.velocity,
            on: on.tick,
            off: event.tick,
          });
      }
    }
  });
  return {
    notes,
    tempo,
    order: timeline.timeline.played.map((bar) => bar.bar),
    endTick: projection.file.tracks[0]?.endTick ?? Number.NaN,
    endMs: null,
  };
}

const byOn = (a: ParityNote, b: ParityNote) => a.on - b.on || a.key - b.key || a.off - b.off;

function classify(
  reference: ParityNote[],
  subject: ParityNote[],
): { exact: number; differences: Difference[] } {
  const tracks = new Set([...reference, ...subject].map((n) => n.track));
  let exact = 0;
  const differences: Difference[] = [];
  for (const track of [...tracks].sort()) {
    let ref = reference.filter((n) => n.track === track).sort(byOn);
    let sub = subject.filter((n) => n.track === track).sort(byOn);
    const take = (match: (r: ParityNote, s: ParityNote) => boolean, kind?: DifferenceKind) => {
      const leftRef: ParityNote[] = [];
      for (const r of ref) {
        const index = sub.findIndex((s) => match(r, s));
        if (index < 0) {
          leftRef.push(r);
          continue;
        }
        const [s] = sub.splice(index, 1);
        if (!s) continue;
        if (kind) differences.push({ kind, track, reference: r, subject: s });
        else if (r.onMs !== undefined && s.onMs !== undefined && Math.abs(r.onMs - s.onMs) > 1e-6)
          differences.push({ kind: 'ms', track, reference: r, subject: s });
        else exact++;
      }
      ref = leftRef;
    };
    take(
      (r, s) => r.on === s.on && r.key === s.key && r.velocity === s.velocity && r.off === s.off,
    );
    take((r, s) => r.on === s.on && r.key === s.key && r.velocity === s.velocity, 'duration');
    take((r, s) => r.on === s.on && r.key === s.key, 'velocity');
    take((r, s) => r.on === s.on, 'pitch');
    take((r, s) => r.key === s.key, 'timing');
    for (const r of ref) differences.push({ kind: 'missing', track, reference: r });
    for (const s of sub) differences.push({ kind: 'extra', track, subject: s });
    sub = [];
  }
  return { exact, differences };
}

/** Tempo as a file stores it: whole microseconds per quarter note (SMF; alphaTab's MidiFile too). */
const microseconds = (bpm: number) => Math.round(60_000_000 / bpm);

/**
 * `bpm`: exact tick, bpm to 10⁻⁶ (the S5 spike's rule). `smf`: in a Standard MIDI File's units,
 * whole ticks and whole microseconds per quarter (A51): alphaTab keeps a tempo change at 1/7 of a
 * bar at tick 12068.571…, a file can only hold 12069.
 */
const sameTempo = (a: ParityTempo[], b: ParityTempo[], unit: 'bpm' | 'smf') =>
  a.length === b.length &&
  a.every((t, i) => {
    const other = b[i];
    if (!other) return false;
    return unit === 'bpm'
      ? t.tick === other.tick && Math.abs(t.bpm - other.bpm) < 1e-6
      : Math.round(t.tick) === other.tick && microseconds(t.bpm) === microseconds(other.bpm);
  });

/** Compares a subject with the reference; `intentional` lists the documented differences. */
export function compareSides(
  reference: ParitySide,
  subject: ParitySide,
  intentional: readonly Intentional[] = [],
  tempoUnit: 'bpm' | 'smf' = 'bpm',
): ParityReport {
  const { exact, differences } = classify(reference.notes, subject.notes);
  const explained: ParityReport['explained'] = [];
  const unexplained: Difference[] = [];
  for (const difference of differences) {
    const rule = intentional.find((i) => i.kind === difference.kind && i.covers(difference));
    if (rule) explained.push({ difference, decision: rule.decision });
    else unexplained.push(difference);
  }
  const endMsEqual =
    reference.endMs === null ||
    subject.endMs === null ||
    Math.abs(reference.endMs - subject.endMs) < 1e-6;
  return {
    differences,
    unexplained,
    explained,
    exact,
    tempo: {
      reference: reference.tempo,
      subject: subject.tempo,
      equal: sameTempo(reference.tempo, subject.tempo, tempoUnit),
    },
    order: {
      reference: reference.order,
      subject: subject.order,
      equal: reference.order.join(' ') === subject.order.join(' '),
    },
    end: {
      reference: { tick: reference.endTick, ms: reference.endMs },
      subject: { tick: subject.endTick, ms: subject.endMs },
      equal: reference.endTick === subject.endTick && endMsEqual,
    },
  };
}

/** A readable summary of a report's unexplained differences (for failure messages). */
export function describe(report: ParityReport): string {
  const note = (n?: ParityNote) =>
    n
      ? `${n.key}@${n.on}-${n.off} v${n.velocity}${n.onMs === undefined ? '' : ` ${n.onMs.toFixed(3)} ms`}`
      : '—';
  return report.unexplained
    .map(
      (d) =>
        `${d.kind} [${d.track}] alphaTab ${note(d.reference)} / MusicHub ${note(d.subject)}${d.subject?.noteId ? ` (${d.subject.noteId})` : ''}`,
    )
    .join('\n');
}
