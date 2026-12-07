// Test support: reads the entries of a ZIP archive (a `.gp` file) with Node's zlib, so the e2e
// tests can look inside a downloaded Guitar Pro file. No dependency.
import { inflateRawSync } from 'node:zlib';

export function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    const content = method === 8 ? new Uint8Array(inflateRawSync(data)) : data;
    files.set(name, new TextDecoder().decode(content));
    offset = start + size;
  }
  return files;
}
