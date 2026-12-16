// Shared inputs for the JSON interoperability probe (docs/audits/2026-12-16-mhd-v1-stability-
// readiness.md §6). Each case is raw bytes (hex) so both runners read exactly the same input.
// Run: `node probe-js.mjs > results-js.txt` and `php probe-php.php > results-php.txt`.
const hex = (text) => Buffer.from(text, 'utf8').toString('hex');
const deep = (n) => '{"x":'.repeat(n) + '1' + '}'.repeat(n);
export const CASES = [
  ['duplicate member, last differs', hex('{"a":1,"a":2}')],
  [
    'duplicate schemaVersion 2 then 1',
    hex('{"format":"musichub","schemaVersion":2,"schemaVersion":1}'),
  ],
  ['escaped spelling of the same name', hex('{"a":1,"\\u0061":2}')],
  ['__proto__ member', hex('{"__proto__":{"x":1},"y":2}')],
  ['UTF-8 byte order mark', 'efbbbf' + hex('{"a":1}')],
  ['invalid UTF-8 byte in a string', hex('{"a":"') + 'ff' + hex('"}')],
  ['lone surrogate escape', hex('{"a":"\\ud800"}')],
  ['integer minus zero', hex('{"n":-0}')],
  ['float minus zero', hex('{"n":-0.0}')],
  ['integer above 2^53', hex('{"n":9007199254740993}')],
  ['float with zero fraction', hex('{"n":1.0}')],
  ['number overflow', hex('{"n":1e400}')],
  ['empty object value', hex('{"e":{},"l":[]}')],
  ['slash and non-ASCII text', hex('{"t":"a/b é 𝄞"}')],
  ['nesting depth 600', hex(deep(600))],
];
