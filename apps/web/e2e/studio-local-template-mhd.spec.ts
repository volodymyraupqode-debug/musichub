import { readFile } from 'node:fs/promises';
import { parseDocument, serializeDocument, type MhdDocument } from '@musichub/music-model';
import { expect, test, type Download, type Page } from '@playwright/test';
import { waitForScoreSettled } from './support/score-settled';

// A template composition through the MHD file lifecycle in `/studio/local` (MUSIC_ENGINE.md §3.4a,
// §3.4b): create from a multi-track template → *Download MusicHub file* → reopen the download
// through the normal file path → render and play → download again (byte-identical) → an extension
// added by another tool survives and is written canonically → *Save as copy* gives a new document
// id. The expected bytes come from music-model's own writer and reader (not mocked in the page).
// Templates contain rests only, so there is no authored velocity to check here (velocity through
// files is covered by `studio-local-mhd.spec.ts` and the Node round trips). Playwright Chromium,
// Firefox and WebKit only (WebKit is not Safari).
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const status = (page: Page) => page.getByTestId('viewer-status');
const studio = (page: Page) => page.locator('.studio-local');
const trackNames = (page: Page) => page.getByTestId('track-name');

async function expectReady(page: Page) {
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await waitForScoreSettled(page);
}
async function download(page: Page, name: 'Download MusicHub file' | 'Save as copy') {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ]);
  return readFile(await (file as Download).path(), 'utf8');
}
/** The canonical text of `text` by music-model's own reader and writer. */
function canonical(text: string): string {
  const read = parseDocument(text);
  if (!read.ok) throw new Error(read.error.message);
  const written = serializeDocument(read.document);
  if (!written.ok) throw new Error(written.error.message);
  return written.text;
}

test('a template composition: download, reopen, play, download again byte for byte, extensions kept, copy with a new id', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/studio/local');
  await page.getByRole('button', { name: 'New composition…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Guitar, bass and drums', exact: true }).check();
  await dialog.getByLabel('Title', { exact: true }).fill('Trio sketch');
  await dialog.getByRole('button', { name: 'Create composition' }).click();
  await expectReady(page);
  const id = await studio(page).getAttribute('data-document-id');
  expect(id).toMatch(UUID_V7);
  const names = await trackNames(page).allTextContents();
  expect(names).toHaveLength(3);

  // 1. Download: canonical (music-model's writer gives the same bytes), the open document's id.
  const first = await download(page, 'Download MusicHub file');
  expect(first).toBe(canonical(first));
  expect(first.endsWith('}\n')).toBe(true);
  expect(first.charCodeAt(0)).toBe(0x7b); // no byte order mark
  const doc = JSON.parse(first) as MhdDocument;
  expect(doc.id).toBe(id);
  expect(doc.meta.title).toBe('Trio sketch');
  expect(doc.tracks.map((t) => t.name)).toEqual(names);

  // 2. Reopen through the normal file path: same id and content; rendered and playable.
  await page.getByLabel('Score file').setInputFiles({
    name: 'Trio sketch.mhd.json',
    mimeType: 'application/json',
    buffer: Buffer.from(first, 'utf8'),
  });
  await expectReady(page);
  await expect(status(page)).toHaveText('Trio sketch.mhd.json is ready to play: 3 tracks.');
  await expect(studio(page)).toHaveAttribute('data-document-id', id ?? '');
  await expect(trackNames(page)).toHaveText(names);
  await expect(page.getByTestId('score').locator('svg').first()).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const clock = page.getByTestId('clock-state');
  await expect
    .poll(async () => Number(await clock.getAttribute('data-ms')), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // 3. Download again: byte-identical to the first file.
  const second = await download(page, 'Download MusicHub file');
  expect(second).toBe(first);

  // 4. Another tool added an extension (non-canonical key order, pretty-printed): it opens, every
  //    id stays, and the next download writes it canonically (sorted keys at every depth).
  const edited = {
    ...doc,
    extensions: { 'zeta.tool': { b: 1, a: [true, null] }, 'acme.notes': 'x' },
  };
  const editedText = JSON.stringify(edited, null, 2);
  await page.getByLabel('Score file').setInputFiles({
    name: 'Trio sketch.mhd',
    mimeType: 'text/plain',
    buffer: Buffer.from(editedText, 'utf8'),
  });
  await expectReady(page);
  await expect(studio(page)).toHaveAttribute('data-document-id', id ?? '');
  const withExtensions = await download(page, 'Download MusicHub file');
  expect(withExtensions).toBe(canonical(editedText));
  expect(withExtensions).toContain(
    '"extensions":{"acme.notes":"x","zeta.tool":{"a":[true,null],"b":1}}',
  );
  expect(JSON.parse(withExtensions).tracks).toEqual(doc.tracks); // element ids and content

  // 5. Save as copy: a new document id, everything else the same; the open score keeps its id.
  const copy = await download(page, 'Save as copy');
  const copyId = (JSON.parse(copy) as MhdDocument).id;
  expect(copyId).toMatch(UUID_V7);
  expect(copyId).not.toBe(id);
  expect(copy).toBe(withExtensions.replace(`"id":"${id}"`, `"id":"${copyId}"`));
  await expect(studio(page)).toHaveAttribute('data-document-id', id ?? '');
  expect(errors).toEqual([]);
});
