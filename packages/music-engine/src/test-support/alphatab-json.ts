// Test support: the complete serialized alphaTab model (`JsonConverter.scoreToJsObject`) with
// alphaTab's generated ids removed (ADR-0002 A1: full-model comparison, ids excluded). alphaTab
// ids of bars, voices, beats and notes are global counters; note references (`…noteid`) are
// replaced by the note's position in serialization order. Percussion articulation ids are data
// and are kept. Not part of the build.
import * as alphaTab from '@coderline/alphatab';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function toPlain(value: unknown): Json {
  return JSON.parse(
    JSON.stringify(value, (_, item: unknown) =>
      item instanceof Map ? Object.fromEntries(item as Map<string, unknown>) : item,
    ),
  ) as Json;
}

const isObject = (value: Json | undefined): value is { [key: string]: Json } =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const list = (value: Json | undefined): Json[] => (Array.isArray(value) ? value : []);

export function serializeScore(score: alphaTab.model.Score): Json {
  const plain = toPlain(alphaTab.model.JsonConverter.scoreToJsObject(score));
  const aliases = new Map<number, string>();
  const notes: { [key: string]: Json }[] = [];
  // First pass: drop generated ids and number the notes in serialization order.
  for (const track of list(isObject(plain) ? plain['tracks'] : undefined)) {
    if (!isObject(track)) continue;
    for (const staff of list(track['staves'])) {
      if (!isObject(staff)) continue;
      for (const bar of list(staff['bars'])) {
        if (!isObject(bar)) continue;
        delete bar['id'];
        for (const voice of list(bar['voices'])) {
          if (!isObject(voice)) continue;
          delete voice['id'];
          for (const beat of list(voice['beats'])) {
            if (!isObject(beat)) continue;
            delete beat['id'];
            for (const note of list(beat['notes'])) {
              if (!isObject(note)) continue;
              const id = note['id'];
              if (typeof id === 'number') aliases.set(id, `note#${aliases.size}`);
              delete note['id'];
              notes.push(note);
            }
          }
        }
      }
    }
  }
  // Second pass: note references point to the note's position.
  for (const note of notes) {
    for (const key of Object.keys(note)) {
      const target = note[key];
      if (key.endsWith('noteid') && typeof target === 'number') {
        note[key] = aliases.get(target) ?? 'note#unknown';
      }
    }
  }
  return plain;
}
