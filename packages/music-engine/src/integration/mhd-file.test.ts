// MHD files through the engine (MUSIC_ENGINE.md §3.4b): a document read back from its canonical
// file (`parseDocument(serializeDocument(doc).text)`) is the same input to every engine path —
// the Render Score, NoteEvents and the GP7, MIDI and alphaTex exports give identical results —
// for the Render Score inputs (synthetic documents, the MHD fixtures, the imported MusicXML
// fixtures) and all 16 templates. The engine does not read MHD files itself (`importScore` keeps
// foreign formats only).
import {
  COMPOSITION_TEMPLATES,
  createDocumentFromTemplate,
  parseDocument,
  serializeDocument,
  type MhdDocument,
} from '@musichub/music-model';
import { describe, expect, it } from 'vitest';
import { buildNoteEvents, exportAlphaTex, exportGp7, exportMidi, importScore } from '../index.js';
import { toAlphaTab } from '../render/to-alphatab.js';
import { serializeScore } from '../test-support/alphatab-json.js';
import { DOCUMENT_ID, sequentialIds } from '../test-support/fixtures.js';
import { RENDER_INPUTS } from '../test-support/render-inputs.js';

function throughFile(doc: MhdDocument): MhdDocument {
  const written = serializeDocument(doc);
  if (!written.ok) throw new Error(JSON.stringify(written.error));
  const read = parseDocument(written.text);
  if (!read.ok) throw new Error(JSON.stringify(read.error));
  return read.document;
}

const renderOf = (doc: MhdDocument) => {
  const result = toAlphaTab(doc);
  return result.ok
    ? { ok: true, score: serializeScore(result.score), diagnostics: result.diagnostics }
    : { ok: false, diagnostics: result.diagnostics };
};

const INPUTS: readonly { name: string; load: () => MhdDocument }[] = [
  ...RENDER_INPUTS.map(({ name, load }) => ({ name, load })),
  ...COMPOSITION_TEMPLATES.map((template) => ({
    name: `template-${template.id}`,
    load: () => {
      const created = createDocumentFromTemplate(template.id, {
        documentId: DOCUMENT_ID,
        generateId: sequentialIds('TP'),
      });
      if (!created.ok) throw new Error(created.error.code);
      return created.document;
    },
  })),
];

describe.each(INPUTS)('$name read back from its MHD file', ({ load }) => {
  const doc = load();
  const back = throughFile(doc);

  it('renders to the same Render Score', () => {
    expect(renderOf(back)).toEqual(renderOf(doc));
  });

  it('gives the same NoteEvents', () => {
    expect(buildNoteEvents(back)).toEqual(buildNoteEvents(doc));
  });

  it('exports the same GP7, MIDI and alphaTex', () => {
    expect(exportGp7(back)).toEqual(exportGp7(doc));
    expect(exportMidi(back)).toEqual(exportMidi(doc));
    expect(exportAlphaTex(back)).toEqual(exportAlphaTex(doc));
  });
});

describe('importScore and MHD files', () => {
  it('still refuses MHD text: MHD is read by music-model, not by the foreign-format importer', () => {
    const load = INPUTS[0]?.load;
    if (!load) throw new Error('no input');
    const written = serializeDocument(load());
    if (!written.ok) throw new Error('not written');
    const result = importScore(new TextEncoder().encode(written.text), {
      documentId: DOCUMENT_ID,
      generateId: sequentialIds('IM'),
    });
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toContain('unsupported-format');
  });
});
