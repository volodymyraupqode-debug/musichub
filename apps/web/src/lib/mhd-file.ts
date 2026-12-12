// MusicHub files in `/studio/local` (MUSIC_ENGINE.md §3.4b; owner decisions M1, M10, M11, M13):
// which reader an opened file goes to, what the user reads when it cannot be opened, and the
// "Download MusicHub file" and "Save as copy" results. The format itself — recognition, the
// canonical writer and reader, the size limit and the copy — is `@musichub/music-model`'s; nothing
// here parses, writes or validates MHD, and nothing here touches alphaTab. Plain English for now
// (no i18n framework yet, DESIGN_SYSTEM.md §8).
import {
  MHD_MAX_FILE_BYTES,
  MHD_SCHEMA_VERSION,
  copyDocumentWithNewId,
  generateDocumentId,
  isMhdContentCandidate,
  parseDocument,
  serializeDocument,
  type MhdDocument,
  type ParseError,
} from '@musichub/music-model';
import { describeIssue, importLocalScore } from './local-score';

/** Which reader opened (or refused) a file. */
export type OpenedKind = 'mhd' | 'import';

export type OpenedFile =
  | {
      ok: true;
      kind: OpenedKind;
      document: MhdDocument;
      /** Import diagnostics or validation warnings, one line each. */
      messages: string[];
    }
  | {
      ok: false;
      kind: OpenedKind;
      /** The sentence of the danger Alert: what went wrong, without internal detail. */
      error: string;
      /** Details for the notes list (import diagnostics, validator issues). */
      messages: string[];
    };

/** The importer's own failure sentence (unchanged since the first `/studio/local`). */
export const IMPORT_FAILED = 'The file could not be imported.';

/** The reader's size message for a file too large to be read at all (see `classifyBySize`). */
export const MHD_TOO_LARGE = 'The file is larger than 50 MB and cannot be opened.';

/** What the user reads when the MHD reader refuses a file. */
export function describeParseError(error: ParseError): string {
  if (error.code === 'unsupported-schema-version' && error.schemaVersion !== undefined) {
    return `${error.message} The file is MusicHub document version ${error.schemaVersion}; this version of MusicHub opens version ${MHD_SCHEMA_VERSION}.`;
  }
  return error.message;
}

/**
 * Opens a file's bytes. Content decides (M1): a JSON object (after an optional byte order mark and
 * whitespace) goes to the MHD reader `parseDocument`, which keeps every id (M10) and refuses
 * anything that is not a valid MusicHub document — arbitrary JSON included — without falling back
 * to another reader; every other file goes to the foreign-format importer exactly as before, with
 * a new document id. The file's name and media type are not used.
 */
export function openLocalFile(
  bytes: Uint8Array,
  newDocumentId: () => string = generateDocumentId,
): OpenedFile {
  if (!isMhdContentCandidate(bytes)) {
    const imported = importLocalScore(bytes, newDocumentId);
    return imported.ok
      ? { ok: true, kind: 'import', document: imported.document, messages: imported.messages }
      : { ok: false, kind: 'import', error: IMPORT_FAILED, messages: imported.messages };
  }
  const read = parseDocument(bytes);
  if (!read.ok) {
    return {
      ok: false,
      kind: 'mhd',
      error: describeParseError(read.error),
      messages: (read.error.issues ?? []).map(describeIssue),
    };
  }
  return {
    ok: true,
    kind: 'mhd',
    document: read.document,
    messages: read.issues.map(describeIssue),
  };
}

/**
 * Size check before a file is read into memory: a file above the MHD limit whose first bytes
 * (`prefix`) show a JSON object can only be an MHD file the reader would refuse, so it is refused
 * without reading the rest. Other large files go to the importer as before. Returns the refusal,
 * or null when the whole file should be read.
 */
export function refuseBeforeReading(size: number, prefix: Uint8Array): OpenedFile | null {
  if (size <= MHD_MAX_FILE_BYTES || !isMhdContentCandidate(prefix)) return null;
  return { ok: false, kind: 'mhd', error: MHD_TOO_LARGE, messages: [] };
}

/** How many leading bytes `refuseBeforeReading` looks at. */
export const SIZE_CHECK_PREFIX_BYTES = 64 * 1024;

/** The two MHD downloads: the open document as it is, or a copy under a new document id. */
export type MhdDownloadKind = 'export' | 'copy';

export type MhdDownload =
  { ok: true; text: string; documentId: string } | { ok: false; title: string; reasons: string[] };

const NOT_WRITTEN: Readonly<Record<MhdDownloadKind, string>> = {
  export: 'The MusicHub file could not be written.',
  copy: 'The copy could not be written.',
};

/**
 * The text of an MHD download. `export` writes the open document unchanged (M11: its document id
 * and every element id stay; Studio's session state — track order and visibility, mixer, speed,
 * loop, layout, zoom, position — is not document data and is not written). `copy` writes the same
 * document under a new document id (`copyDocumentWithNewId`, M10); the open document is not
 * changed. Both go through the canonical writer, which refuses an invalid document and one above
 * 50 MB: nothing is downloaded then.
 */
export function mhdDownload(
  document: MhdDocument,
  kind: MhdDownloadKind,
  newDocumentId: () => string = generateDocumentId,
): MhdDownload {
  let target = document;
  if (kind === 'copy') {
    const copy = copyDocumentWithNewId(document, newDocumentId());
    if (!copy.ok) return { ok: false, title: NOT_WRITTEN.copy, reasons: [copy.error.message] };
    target = copy.document;
  }
  const written = serializeDocument(target);
  if (!written.ok) {
    const errors = (written.error.issues ?? []).filter((issue) => issue.severity === 'error');
    return {
      ok: false,
      title: NOT_WRITTEN[kind],
      reasons: [written.error.message, ...errors.slice(0, 5).map(describeIssue)],
    };
  }
  return { ok: true, text: written.text, documentId: target.id };
}

/** The success line after an MHD download (shown once the browser was handed the file). */
export function mhdDownloadTitle(kind: MhdDownloadKind, fileName: string): string {
  return kind === 'copy' ? `Downloaded a copy as ${fileName}.` : `Downloaded ${fileName}.`;
}

/** The success body: what was written and what was not done (nothing saved or uploaded). */
export function mhdDownloadNote(kind: MhdDownloadKind): string {
  return kind === 'copy'
    ? 'The copy has a new document id; the open score is unchanged and keeps its id. The file is in your downloads. It was written in this browser and not uploaded or saved anywhere else.'
    : 'The file keeps this score’s document id. It is in your downloads. It was written in this browser and not uploaded or saved anywhere else.';
}
