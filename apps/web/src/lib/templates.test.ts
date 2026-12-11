import { COMPOSITION_TEMPLATES, getTemplate } from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import {
  KEY_SIGNATURE_CHOICES,
  TIME_SIGNATURE_CHOICES,
  defaultsSummary,
  keyLabel,
  keyValue,
  parseKey,
  parseTime,
  timeValue,
  trackSummary,
  tuningNotes,
} from './templates';

const track = (templateId: string, index = 0) => {
  const found = getTemplate(templateId)?.tracks[index];
  if (!found) throw new Error(`no track ${index} in ${templateId}`);
  return found;
};

describe('template summaries', () => {
  it('names the open strings from the lowest', () => {
    expect(tuningNotes([64, 59, 55, 50, 45, 40])).toBe('E A D G B E');
    expect(tuningNotes([64, 59, 55, 50, 45, 38])).toBe('D A D G B E');
    expect(tuningNotes([43, 38, 33, 28, 23])).toBe('B E A D G');
  });

  it('describes each track: instrument, tuning or grand staff', () => {
    expect(trackSummary(track('guitar-drop-d'))).toBe(
      'Guitar: Distortion guitar, Drop D tuning (D A D G B E)',
    );
    expect(trackSummary(track('bass-five-string'))).toBe(
      'Bass: Electric bass (finger), Standard (5 strings) tuning (B E A D G)',
    );
    expect(trackSummary(track('piano'))).toBe('Piano: Acoustic grand piano, grand staff');
    expect(trackSummary(track('drums'))).toBe('Drums: Drum kit (General MIDI)');
    expect(trackSummary(track('string-quartet', 2))).toBe('Viola: Viola');
  });

  it('summarises the document defaults', () => {
    const template = getTemplate('guitar-drop-d');
    if (!template) throw new Error('missing');
    expect(defaultsSummary(template)).toBe('120 bpm · 4/4 · D major · 8 bars');
  });
});

describe('choices', () => {
  it('offer every template’s own time signature and key', () => {
    for (const template of COMPOSITION_TEMPLATES) {
      expect(parseTime(timeValue(template.timeSignature))).toEqual(template.timeSignature);
      expect(parseKey(keyValue(template.keySignature))).toEqual(template.keySignature);
    }
  });

  it('list 30 keys and the common time signatures, each value parsing back', () => {
    expect(KEY_SIGNATURE_CHOICES).toHaveLength(30);
    expect(new Set(KEY_SIGNATURE_CHOICES.map(keyValue)).size).toBe(30);
    for (const key of KEY_SIGNATURE_CHOICES) expect(parseKey(keyValue(key))).toEqual(key);
    expect(TIME_SIGNATURE_CHOICES.map(timeValue)).toEqual([
      '2/4',
      '3/4',
      '4/4',
      '5/4',
      '6/8',
      '7/8',
      '9/8',
      '12/8',
      '2/2',
    ]);
    for (const time of TIME_SIGNATURE_CHOICES) expect(parseTime(timeValue(time))).toEqual(time);
    expect(parseKey('9 major')).toBeUndefined();
    expect(parseTime('4/3')).toBeUndefined();
  });

  it('label keys with their accidentals', () => {
    expect(keyLabel({ fifths: 0, mode: 'major' })).toBe('C major (no sharps or flats)');
    expect(keyLabel({ fifths: 1, mode: 'minor' })).toBe('E minor (1 sharp)');
    expect(keyLabel({ fifths: -3, mode: 'major' })).toMatch(/^E.? major \(3 flats\)$/);
  });
});
