// JavaScript side: what MusicHub's reader uses (strict UTF-8, one leading BOM ignored, JSON.parse)
// and what JSON.stringify writes back. Node's TextDecoder with `fatal: true` stands in for
// music-model's own decoder (same WHATWG fatal rules).
import { CASES } from './cases.mjs';
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
for (const [name, hex] of CASES) {
  let out;
  try {
    const text = decoder.decode(Buffer.from(hex, 'hex')); // strips one BOM
    const value = JSON.parse(text);
    const json = JSON.stringify(value);
    out = `ok ${json.length > 80 ? json.slice(0, 77) + '...' : json}`;
    if (name.includes('__proto__')) out += ` own=${Object.keys(value).join(',')}`;
    if (name.includes('minus zero')) out += ` (Object.is -0: ${Object.is(value.n, -0)})`;
  } catch (error) {
    out = `error ${error.name}: ${String(error.message).split('\n')[0].slice(0, 60)}`;
  }
  console.log(`${name.padEnd(36)} ${out}`);
}
