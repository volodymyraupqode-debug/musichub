// The public API never exposes alphaTab (AGENTS.md non-negotiables; ADR-0002 K1, A28 P6, A47): the
// declarations a consumer of `@musichub/music-engine` sees (`dist/index.d.ts` and every file it
// reaches) must not mention `@coderline/alphatab`. The declarations are emitted in memory from
// `tsconfig.build.json` with the TypeScript compiler, so the check needs no earlier build.
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');

function emitDeclarations(): Map<string, string> {
  const configPath = path.join(ROOT, 'tsconfig.build.json');
  const config = ts.readConfigFile(configPath, (file) => ts.sys.readFile(file));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
  const options: ts.CompilerOptions = {
    ...parsed.options,
    declaration: true,
    emitDeclarationOnly: true,
    noEmit: false,
    outDir: '/virtual/dist',
    declarationMap: false,
    sourceMap: false,
  };
  const files = new Map<string, string>();
  const program = ts.createProgram(parsed.fileNames, options);
  const result = program.emit(undefined, (name, text) => files.set(path.normalize(name), text));
  const errors = ts.getPreEmitDiagnostics(program).concat(result.diagnostics);
  if (errors.length > 0) {
    throw new Error(ts.formatDiagnostics(errors, ts.createCompilerHost(options)));
  }
  return files;
}

/** Every declaration file reachable from `entry` through relative imports and exports. */
function reachable(files: ReadonlyMap<string, string>, entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = files.get(file) ?? '';
    for (const match of text.matchAll(/(?:from\s+|import\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = path.normalize(
        path.join(path.dirname(file), (match[1] ?? '').replace(/\.js$/, '.d.ts')),
      );
      if (files.has(target)) queue.push(target);
      else throw new Error(`${file} imports ${match[1]}, which was not emitted`);
    }
  }
  return [...seen].sort();
}

describe('public declarations', () => {
  const files = emitDeclarations();
  const entry = path.normalize('/virtual/dist/index.d.ts');
  const publicFiles = reachable(files, entry);

  it('the entry reaches its declaration files (the check walks the real graph)', () => {
    expect(publicFiles).toContain(entry);
    expect(publicFiles.length).toBeGreaterThan(5);
  });

  it('no public declaration file mentions @coderline/alphatab', () => {
    const leaking = publicFiles.filter((file) => files.get(file)?.includes('@coderline/alphatab'));
    expect(leaking).toEqual([]);
  });

  it('negative control: internal declarations do mention alphaTab, so the search would find it', () => {
    const internal = [...files.keys()].filter((file) =>
      files.get(file)?.includes('@coderline/alphatab'),
    );
    expect(internal.length).toBeGreaterThan(0);
    expect(internal.some((file) => publicFiles.includes(file))).toBe(false);
  });
});
