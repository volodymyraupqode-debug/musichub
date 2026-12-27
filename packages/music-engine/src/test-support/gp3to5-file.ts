// Test support: writes minimal Guitar Pro 3, 4 and 5 files (the binary formats before GPX), so the
// importer is tested on files of our own (OQ2, OQ3: no Guitar Pro, no third-party tabs in the
// repository). alphaTab 1.9.0 has no writer for these formats. The layout follows what alphaTab's
// `Gp3To5Importer` reads, so these files show that MusicHub imports what alphaTab reads from the
// formats; they are not independent evidence of Guitar Pro compatibility. Not part of the build.

export type Gp3To5Version = '3.00' | '4.06' | '5.00' | '5.10';

/** A quarter note on the given string (1 = highest) and fret, with an optional mix-table tempo. */
export type Gp3To5Beat = { string: number; fret: number; tempo?: number };

export type Gp3To5Song = {
  version: Gp3To5Version;
  title: string;
  /** The tempo in the file header. */
  tempo: number;
  /** The tempo's name; Guitar Pro 5 only. */
  tempoName?: string;
  tracks: {
    name: string;
    /** General MIDI program, 0-based. */
    program: number;
    /** String tuning, highest string first. */
    tuning: readonly number[];
    /** Bars of four quarter notes (4/4); every track has the same number of bars. */
    bars: readonly (readonly Gp3To5Beat[])[];
  }[];
};

class Writer {
  private readonly bytes: number[] = [];

  byte(...values: number[]): void {
    for (const value of values) this.bytes.push(value & 0xff);
  }

  zeros(count: number): void {
    for (let i = 0; i < count; i++) this.bytes.push(0);
  }

  int16(value: number): void {
    this.byte(value, value >> 8);
  }

  int32(value: number): void {
    this.byte(value, value >> 8, value >> 16, value >> 24);
  }

  private text(value: string): number[] {
    return [...value].map((char) => {
      const code = char.charCodeAt(0);
      if (code > 0x7e) throw new Error('ASCII only');
      return code;
    });
  }

  /** The byte size + 1 as an integer, the length as a byte, the characters. */
  string(value: string): void {
    const text = this.text(value);
    this.int32(text.length + 1);
    this.byte(text.length, ...text);
  }

  /** The length as an integer, the characters. */
  longString(value: string): void {
    const text = this.text(value);
    this.int32(text.length);
    this.byte(...text);
  }

  /** The length as a byte, the characters in a field of fixed size. */
  field(value: string, size: number): void {
    const text = this.text(value);
    if (text.length > size) throw new Error('text too long for its field');
    this.byte(text.length, ...text);
    this.zeros(size - text.length);
  }

  result(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** A mix-table change that sets only the tempo. */
function writeTempoChange(out: Writer, version: number, tempo: number): void {
  out.byte(-1); // instrument
  if (version >= 500) out.zeros(16); // RSE bank
  out.byte(-1, -1, -1, -1, -1, -1); // volume, balance, chorus, reverb, phaser, tremolo
  if (version >= 500) out.string('');
  out.int32(tempo);
  out.byte(0); // transition duration
  if (version >= 510) out.byte(0);
  if (version >= 400) out.byte(0); // applies to this track only
  if (version >= 500) out.byte(-1); // wah
  if (version >= 510) {
    out.string('');
    out.string('');
  }
}

function writeBeat(out: Writer, version: number, beat: Gp3To5Beat): void {
  out.byte(beat.tempo === undefined ? 0 : 0x10);
  out.byte(0); // quarter
  if (beat.tempo !== undefined) writeTempoChange(out, version, beat.tempo);
  out.byte(1 << (7 - beat.string)); // the strings with a note, bit 6 = highest
  out.byte(0x20 | 0x10); // note with a type and a dynamic
  out.byte(1); // normal note
  out.byte(6); // forte
  out.byte(beat.fret);
  if (version >= 500) {
    out.byte(0);
    out.int16(0);
  }
}

/** The bytes of a `.gp3`, `.gp4` or `.gp5` file. */
export function writeGp3To5(song: Gp3To5Song): Uint8Array {
  const version = Math.round(Number(song.version) * 100);
  const out = new Writer();
  out.field(`FICHIER GUITAR PRO v${song.version}`, 30);
  out.string(song.title);
  for (const text of ['', 'MusicHub project', '', '']) out.string(text); // subtitle … words
  if (version >= 500) out.string(''); // music
  out.string('Original MusicHub test fixture (own work)');
  out.string(''); // tab author
  out.string(''); // instructions
  out.int32(0); // notice lines
  if (version < 500) out.byte(0); // triplet feel
  if (version >= 400) {
    out.int32(0); // lyrics track: none
    for (let line = 0; line < 5; line++) {
      out.int32(1);
      out.longString('');
    }
  }
  if (version >= 510) out.zeros(19); // RSE master effect
  if (version >= 500) {
    out.zeros(28); // page size, margins and scale
    out.int16(0); // visible header and footer parts: none
    for (let template = 0; template < 10; template++) out.string('');
    out.string(song.tempoName ?? '');
  }
  out.int32(song.tempo);
  if (version >= 510) out.byte(0);
  out.int32(0); // key signature
  if (version >= 400) out.byte(0);

  // 4 MIDI ports with 16 channels; track n plays on channels 2n and 2n + 1 of port 1.
  for (let channel = 0; channel < 64; channel++) {
    out.int32(song.tracks[channel >> 1]?.program ?? 0);
    out.byte(13, 8, 0, 0, 0, 0); // volume, balance, effects
    out.zeros(2);
  }
  if (version >= 500) {
    for (let direction = 0; direction < 19; direction++) out.int16(-1);
    out.int32(0); // master reverb
  }
  const barCount = song.tracks[0]?.bars.length ?? 0;
  out.int32(barCount);
  out.int32(song.tracks.length);

  for (let bar = 0; bar < barCount; bar++) {
    out.byte(bar === 0 ? 0x03 : 0);
    if (bar === 0) out.byte(4, 4);
    if (version >= 500) {
      if (bar === 0) out.byte(2, 2, 2, 2); // beaming
      out.byte(0, 0, 0); // alternate endings, triplet feel
    }
  }
  song.tracks.forEach((track, index) => {
    if (track.bars.length !== barCount) throw new Error('tracks differ in bar count');
    out.byte(0);
    out.field(track.name, 40);
    out.int32(track.tuning.length);
    for (let string = 0; string < 7; string++) out.int32(track.tuning[string] ?? 0);
    out.int32(1); // port
    out.int32(2 * index + 1); // channel
    out.int32(2 * index + 2); // effect channel
    out.int32(24); // frets
    out.int32(0); // capo
    out.byte(255, 0, 0, 0); // colour
    if (version >= 500) {
      out.byte(3); // tablature and standard notation
      out.zeros(4); // includes the bank
      out.zeros(12);
      out.zeros(12);
      out.zeros(16); // RSE bank
      if (version >= 510) {
        out.zeros(4);
        out.string('');
        out.string('');
      }
    }
  });
  for (let bar = 0; bar < barCount; bar++) {
    for (const track of song.tracks) {
      const beats = track.bars[bar] ?? [];
      if (version >= 500) out.byte(0); // line break
      out.int32(beats.length);
      for (const beat of beats) writeBeat(out, version, beat);
      if (version >= 500) out.int32(0); // no second voice
    }
  }
  return out.result();
}
