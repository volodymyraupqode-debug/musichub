// The downloads of `/studio/local`: Guitar Pro (owner decision D7; ADR-0002 A44–A48), alphaTex
// (MUSIC_ENGINE.md §4.6) and the MusicHub file (MHD, §3.4b; its summary is in `mhd-file.ts`). A safe
// file name and the user-facing summary of an export result. The exports themselves are
// `@musichub/music-engine`'s `exportGp7` and `exportAlphaTex`; nothing here touches alphaTab. Plain English for now (no i18n framework yet, DESIGN_SYSTEM.md §8).
import type { Diagnostic } from '@musichub/music-engine';

/** Characters not allowed in file names on common systems, and control characters. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
const MAX_STEM = 100;

/** The download formats. */
export type ExportFormat = 'gp' | 'atex' | 'mhd';

export const FORMAT_NAME: Readonly<Record<ExportFormat, string>> = {
  gp: 'Guitar Pro file',
  atex: 'alphaTex file',
  mhd: 'MusicHub file',
};

/** The file extension written for each format (`.mhd.json` is the canonical MHD extension, M1). */
export const FORMAT_EXTENSION: Readonly<Record<ExportFormat, string>> = {
  gp: '.gp',
  atex: '.atex',
  mhd: '.mhd.json',
};

/**
 * A file name for the download: the document title (or the opened file's name without its
 * extension; `.mhd.json` counts as one), unsafe characters replaced, whitespace collapsed, at most
 * 100 characters, then the optional `suffix` (e.g. " (copy)") and the format's extension (`.gp`,
 * `.atex`, `.mhd.json`).
 */
export function exportFileName(
  title: string | undefined,
  openedFile: string | null,
  format: ExportFormat,
  suffix = '',
): string {
  const fallback = (openedFile ?? '').replace(/(\.mhd\.json|\.[^.]*)$/i, '');
  const clean = (value: string) =>
    value
      .replace(UNSAFE, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.-]+|[\s.]+$/g, '')
      .slice(0, MAX_STEM)
      .trim();
  const stem = clean(title ?? '') || clean(fallback) || 'score';
  return `${stem}${suffix}${FORMAT_EXTENSION[format]}`;
}

/** The Guitar Pro file name (`exportFileName` with `.gp`). */
export function gpFileName(title: string | undefined, openedFile: string | null): string {
  return exportFileName(title, openedFile, 'gp');
}

export type ExportSummary = {
  variant: 'success' | 'warning' | 'danger';
  title: string;
  /** One line per distinct reason (warnings, or for a failure the errors and warnings). */
  reasons: string[];
  /** The body when there are no reasons (otherwise the generic "in your downloads" line). */
  note?: string;
};

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Distinct details in order, with a count when a detail repeats (e.g. several left-out slurs). */
function distinct(diagnostics: readonly Diagnostic[]): string[] {
  const counts = new Map<string, number>();
  for (const d of diagnostics) counts.set(d.detail, (counts.get(d.detail) ?? 0) + 1);
  return [...counts].map(([detail, n]) => (n > 1 ? `${detail} (${n} times)` : detail));
}

/**
 * What the user reads after an export. Information diagnostics (e.g. a track colour, which neither
 * format takes from MusicHub) are not losses of the music and are not listed.
 */
export function exportSummary(
  result: { ok: boolean; diagnostics: readonly Diagnostic[] },
  fileName: string,
  format: Exclude<ExportFormat, 'mhd'> = 'gp',
): ExportSummary {
  const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
  if (!result.ok) {
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    return {
      variant: 'danger',
      title: `The ${FORMAT_NAME[format]} could not be written.`,
      reasons: distinct([...errors, ...warnings]),
    };
  }
  if (warnings.length === 0) {
    return { variant: 'success', title: `Downloaded ${fileName}.`, reasons: [] };
  }
  return {
    variant: 'warning',
    title: `Downloaded ${fileName} with ${count(warnings.length, 'warning')}: some content is not in the file.`,
    reasons: distinct(warnings),
  };
}
