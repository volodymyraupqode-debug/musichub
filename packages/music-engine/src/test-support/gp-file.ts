// Test support: reads an exported `.gp` file (a ZIP container) with Node's zlib and pulls facts out
// of its `Content/score.gpif` XML, so the export tests inspect what the file actually contains, not
// a re-import. Deliberately small: no dependency, no alphaTab. Not part of the build.
import { inflateRawSync } from 'node:zlib';

/** The entries of a ZIP archive (stored or deflated), by name. */
export function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, Uint8Array>();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const flags = view.getUint16(offset + 6, true);
    if (flags & 0x08) throw new Error('ZIP data descriptors are not supported by this reader');
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    if (method === 0) files.set(name, data.slice());
    else if (method === 8) files.set(name, new Uint8Array(inflateRawSync(data)));
    else throw new Error(`ZIP method ${method} is not supported by this reader`);
    offset = start + size;
  }
  return files;
}

/** The GPIF XML of a `.gp` file. */
export function gpif(bytes: Uint8Array): string {
  const entry = unzip(bytes).get('Content/score.gpif');
  if (!entry) throw new Error('no Content/score.gpif in the file');
  return new TextDecoder().decode(entry);
}

/** The container version (the `VERSION` entry). */
export function containerVersion(bytes: Uint8Array): string {
  const entry = unzip(bytes).get('VERSION');
  if (!entry) throw new Error('no VERSION in the file');
  return new TextDecoder().decode(entry);
}

export type GpifTrack = {
  name: string;
  instrumentType: string;
  /** The GM program of the track's first sound (`<Sounds><Sound><MIDI><Program>`). */
  program: number;
  primaryChannel: number;
  secondaryChannel: number;
  /** One entry per staff: its tuning pitches (lowest string first, as written), or null. */
  staffTunings: (number[] | null)[];
  /** The `<Instrument>` of each staff's tuning property, or null. */
  tuningInstruments: (string | null)[];
};

const text = (xml: string, tag: string): string | undefined =>
  new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([^<\\]]*)(?:\\]\\]>)?</${tag}>`).exec(xml)?.[1];

/** The tracks of the GPIF in file order. */
export function gpifTracks(xml: string): GpifTrack[] {
  const section = /<Tracks><Track [\s\S]*?<\/Tracks>/.exec(xml)?.[0] ?? '';
  return [...section.matchAll(/<Track id="\d+">([\s\S]*?)<\/Track>/g)].map(([, body = '']) => {
    const staves = [...body.matchAll(/<Staff>([\s\S]*?)<\/Staff>/g)].map(([, staff = '']) => staff);
    const tuning = (staff: string) =>
      /<Property name="Tuning">([\s\S]*?)<\/Property>/.exec(staff)?.[1] ?? null;
    return {
      name: text(body, 'Name') ?? '',
      instrumentType:
        text(/<InstrumentSet>[\s\S]*?<\/InstrumentSet>/.exec(body)?.[0] ?? '', 'Type') ?? '',
      program: Number(text(/<MIDI>[\s\S]*?<\/MIDI>/.exec(body)?.[0] ?? '', 'Program')),
      primaryChannel: Number(text(body, 'PrimaryChannel')),
      secondaryChannel: Number(text(body, 'SecondaryChannel')),
      staffTunings: staves.map((staff) => {
        const property = tuning(staff);
        const pitches = property ? text(property, 'Pitches') : undefined;
        return pitches === undefined ? null : pitches.split(' ').map(Number);
      }),
      tuningInstruments: staves.map((staff) => {
        const property = tuning(staff);
        return property ? (text(property, 'Instrument') ?? null) : null;
      }),
    };
  });
}

/** How often an element occurs in the GPIF. */
export function count(xml: string, element: string): number {
  return [...xml.matchAll(new RegExp(`<${element}[\\s>/]`, 'g'))].length;
}

export type GpifNote = {
  id: number;
  leftFingering?: string;
  rightFingering?: string;
  /** `<InstrumentArticulation>`: the index of the note's piece in its track's drum kit. */
  articulation?: number;
};

/** The notes of the GPIF (`<Notes><Note id>`) in id order, with their finger letters. */
export function gpifNotes(xml: string): GpifNote[] {
  return [...xml.matchAll(/<Note id="(\d+)">(.*?)<\/Note>/g)].map(([, id, body = '']) => {
    const left = /<LeftFingering>(\w+)<\/LeftFingering>/.exec(body)?.[1];
    const right = /<RightFingering>(\w+)<\/RightFingering>/.exec(body)?.[1];
    const articulation = /<InstrumentArticulation>(\d+)<\/InstrumentArticulation>/.exec(body)?.[1];
    return {
      id: Number(id),
      ...(left ? { leftFingering: left } : {}),
      ...(right ? { rightFingering: right } : {}),
      ...(articulation !== undefined ? { articulation: Number(articulation) } : {}),
    };
  });
}

export type GpifKitPiece = { element: string; name: string; inputs: number[]; output: number };

/** The drum-kit pieces of a track's `<InstrumentSet>` in file order (the notes' indices). */
export function gpifKit(xml: string, trackIndex: number): GpifKitPiece[] {
  const track = [...xml.matchAll(/<Track id="\d+">(.*?)<\/Track>/gs)][trackIndex]?.[1] ?? '';
  const cdata = (value: string | undefined) => (value ?? '').replace(/<!\[CDATA\[|\]\]>/g, '');
  const pieces: GpifKitPiece[] = [];
  for (const [, element = ''] of track.matchAll(/<Element>(.*?)<\/Element>/gs)) {
    const elementName = cdata(/<Name>(.*?)<\/Name>/.exec(element)?.[1]);
    for (const [, articulation = ''] of element.matchAll(/<Articulation>(.*?)<\/Articulation>/gs)) {
      pieces.push({
        element: elementName,
        name: cdata(/<Name>(.*?)<\/Name>/.exec(articulation)?.[1]),
        inputs: (/<InputMidiNumbers>(.*?)<\/InputMidiNumbers>/.exec(articulation)?.[1] ?? '')
          .split(' ')
          .filter(Boolean)
          .map(Number),
        output: Number(/<OutputMidiNumber>(.*?)<\/OutputMidiNumber>/.exec(articulation)?.[1]),
      });
    }
  }
  return pieces;
}
