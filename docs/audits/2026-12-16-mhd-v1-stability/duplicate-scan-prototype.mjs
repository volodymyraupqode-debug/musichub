// Option B prototype (NOT product code; docs/audits/2026-12-16-mhd-v1-stability-readiness.md §3):
// a single pass over already-decoded, syntactically valid JSON text that reports the first object
// with a repeated member name. Member names are compared after decoding their escapes, so "a" and
// "a" are the same name, as JSON.parse treats them. It runs only on text JSON.parse accepted,
// so it does not have to diagnose syntax errors. Run: `node duplicate-scan-prototype.mjs`.
export function findDuplicateMember(text) {
  const stack = []; // one entry per open container: an object's names so far, or null for an array
  const expectName = []; // per open object: is the next string a member name?
  const n = text.length;
  let i = 0;
  const readString = () => {
    // text[i] === '"': returns the decoded string, leaves i after the closing quote
    let out = '';
    let start = ++i;
    for (;;) {
      const c = text.charCodeAt(i);
      if (c === 0x22) {
        out += text.slice(start, i);
        i++;
        return out;
      }
      if (c === 0x5c) {
        out += text.slice(start, i);
        const e = text[i + 1];
        if (e === 'u') {
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else {
          out += { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[e];
          i += 2;
        }
        start = i;
      } else i++;
    }
  };
  while (i < n) {
    const c = text[i];
    if (c === '{') {
      stack.push(new Set());
      expectName.push(true);
      i++;
    } else if (c === '[') {
      stack.push(null);
      expectName.push(false);
      i++;
    } else if (c === '}' || c === ']') {
      stack.pop();
      expectName.pop();
      i++;
    } else if (c === '"') {
      const names = stack.at(-1);
      const isName = names && expectName.at(-1);
      const s = readString();
      if (isName) {
        if (names.has(s)) return { name: s };
        names.add(s);
        expectName[expectName.length - 1] = false;
      }
    } else if (c === ',') {
      if (stack.at(-1)) expectName[expectName.length - 1] = true;
      i++;
    } else i++;
  }
  return null;
}

// ── Correctness on the cases a scanner must get right ──────────────────────────────────────────
const cases = [
  ['no duplicate', '{"a":1,"b":{"a":2},"c":[{"a":1},{"a":2}]}', null],
  ['top level', '{"a":1,"a":2}', 'a'],
  ['nested object', '{"m":{"t":1,"t":2}}', 't'],
  ['object in array', '{"l":[{"x":1},{"x":1,"x":2}]}', 'x'],
  ['escaped spelling', '{"a":1,"\\u0061":2}', 'a'],
  ['braces and quotes inside strings', '{"s":"{\\"a\\":1,\\"a\\":2}","t":"}]","u":1}', null],
  ['same name at different depths', '{"a":{"a":{"a":1}}}', null],
  ['__proto__ twice', '{"__proto__":1,"__proto__":2}', '__proto__'],
  ['value equal to a name', '{"a":"a","b":"a"}', null],
  ['surrogate pair escape', '{"\\ud834\\udd1e":1,"𝄞":2}', '𝄞'],
];
let failures = 0;
for (const [name, text, expected] of cases) {
  JSON.parse(text); // only valid JSON is scanned
  const found = findDuplicateMember(text);
  const ok = (found?.name ?? null) === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${found ? ` -> "${found.name}"` : ''}`);
}

// ── Cost on about 50 MB, against JSON.parse of the same text ───────────────────────────────────
import { readFileSync } from 'node:fs';
const base = readFileSync(
  new URL(
    '../../../packages/music-model/fixtures/v1/canonical/band-repeats.mhd.json',
    import.meta.url,
  ),
  'utf8',
).trimEnd();
const item =
  '{"id":"X","bar":3,"notes":[{"string":3,"fret":2},{"string":2,"fret":0}],"t":"text \\"q\\" é"}';
const count = Math.floor(49_000_000 / (item.length + 1));
const big =
  base.slice(0, -1) + ',"extensions":{"acme.load":[' + Array(count).fill(item).join(',') + ']}}';
const time = (f) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};
const best = (f) => Math.min(time(f), time(f), time(f));
console.log(`\ninput ${(big.length / 1e6).toFixed(1)} MB (${count} small objects)`);
console.log(`JSON.parse          ${best(() => JSON.parse(big)).toFixed(0)} ms`);
console.log(`duplicate scan      ${best(() => findDuplicateMember(big)).toFixed(0)} ms`);
console.log(failures === 0 ? '\nall scanner cases ok' : `\n${failures} scanner case(s) FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
