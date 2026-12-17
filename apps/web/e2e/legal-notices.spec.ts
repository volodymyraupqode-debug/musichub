import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// `/legal/notices` (owner decisions N1, N2): every third-party notice with its complete text, as
// copied by music-engine's asset script from the pinned alphaTab 1.9.0 package (byte equality with
// the package files is checked in packages/music-engine/src/browser/copy-alphatab-assets.test.ts).
const ASSETS = path.resolve(import.meta.dirname, '../public/alphatab/1.9.0');
const file = (name: string) => readFileSync(path.join(ASSETS, name), 'utf8');
// The canonical Apache License 2.0 text vendored in public/licenses (provenance in SOURCES.md).
const APACHE = path.resolve(import.meta.dirname, '../public/licenses/LICENSE-2.0.txt');
const APACHE_SHA256 = 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30';

test('lists alphaTab 1.9.0, Bravura and SONiVOX with their complete notice texts', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  const response = await page.goto('/legal/notices');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle('Third-party notices · MusicHub');
  await expect(page.getByRole('heading', { level: 1, name: 'Third-party notices' })).toBeVisible();

  await expect(page.getByRole('heading', { level: 2, name: 'alphaTab 1.9.0' })).toBeVisible();
  await expect(page.getByTestId('notice-alphatab-licence')).toHaveText(
    'Mozilla Public License 2.0 (MPL-2.0)',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'Bravura' })).toBeVisible();
  await expect(page.getByTestId('notice-bravura-licence')).toHaveText(
    'SIL Open Font License, Version 1.1',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'SONiVOX SoundFont' })).toBeVisible();
  await expect(page.getByTestId('notice-sonivox-licence')).toHaveText(
    'Apache License, Version 2.0',
  );

  // The complete files, character for character, each in its own block; LICENSE.header separate.
  for (const name of [
    'LICENSE',
    'LICENSE.header',
    'MUSICHUB-MODIFICATIONS.patch',
    'font/Bravura-OFL.txt',
    'soundfont/LICENSE',
  ]) {
    const text = await page.getByTestId(`notice-text-${name}`).evaluate((pre) => pre.textContent);
    expect(text, name).toBe(file(name));
  }
  await expect(page.getByTestId('notice-alphatab').getByRole('heading', { level: 3 })).toHaveText([
    'alphaTab LICENSE',
    'alphaTab LICENSE.header (integrated libraries and attribution)',
    'MusicHub’s modification of alphaTab (MUSICHUB-MODIFICATIONS.patch)',
  ]);
  // The modification is stated (ADR-0009): the patch in full, the modified source served.
  await expect(page.getByTestId('notice-alphatab')).toContainText(
    'This application uses a modified alphaTab',
  );
  await expect(page.getByTestId('notice-alphatab')).toContainText(
    'as a difference from the published alphaTab 1.9.0 package',
  );
  await expect(page.getByTestId('notice-text-MUSICHUB-MODIFICATIONS.patch')).toContainText(
    'diff --git a/dist/alphaTab.core.mjs b/dist/alphaTab.core.mjs',
  );
  const core = await page.request.get('/alphatab/1.9.0/alphaTab.core.mjs');
  expect(core.status()).toBe(200);
  expect(await core.text()).toContain('MusicHub patch (D-2');
  await expect(page.getByTestId('notice-text-LICENSE')).toContainText(
    'Copyright © 2025, Daniel Kuschny and Contributors',
  );
  await expect(page.getByTestId('notice-text-LICENSE')).toContainText(
    'Mozilla Public License Version 2.0',
  );

  // The SONiVOX section: the pinned notice unchanged (compared above), then the full canonical
  // Apache License 2.0 text as its own block, with its provenance.
  const sonivox = page.getByTestId('notice-sonivox');
  await expect(sonivox.getByRole('heading', { level: 3 })).toHaveText([
    'SONiVOX SoundFont notice (soundfont/LICENSE)',
    'Apache License, Version 2.0 (full text)',
  ]);
  await expect(page.getByTestId('notice-text-soundfont/LICENSE')).toContainText(
    'Copyright (c) 2004-2006 Sonic Network Inc.',
  );
  const apacheFile = readFileSync(APACHE);
  expect(createHash('sha256').update(apacheFile).digest('hex'), 'vendored text unchanged').toBe(
    APACHE_SHA256,
  );
  const apache = page.getByTestId('notice-text-licenses/LICENSE-2.0.txt');
  expect(await apache.evaluate((pre) => pre.textContent)).toBe(apacheFile.toString('utf8'));
  for (const part of [
    'Apache License',
    'Version 2.0, January 2004',
    'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
    '9. Accepting Warranty or Additional Liability.',
    'END OF TERMS AND CONDITIONS',
    'limitations under the License.',
  ]) {
    await expect(apache).toContainText(part);
  }
  const source = page.getByTestId('notice-source-licenses/LICENSE-2.0.txt');
  await expect(source).toContainText('Published by Apache Software Foundation');
  await expect(source).toContainText('SPDX: Apache-2.0');
  await expect(source.getByRole('link')).toHaveAttribute(
    'href',
    'https://www.apache.org/licenses/LICENSE-2.0.txt',
  );

  // The linked source files are served.
  for (const name of [
    'LICENSE',
    'LICENSE.header',
    'MUSICHUB-MODIFICATIONS.patch',
    'font/Bravura-OFL.txt',
    'soundfont/LICENSE',
  ]) {
    const served = await page.request.get(`/alphatab/1.9.0/${name}`);
    expect(served.status(), name).toBe(200);
  }
  const servedApache = await page.request.get('/licenses/LICENSE-2.0.txt');
  expect(servedApache.status()).toBe(200);
  expect(Buffer.from(await servedApache.body()).equals(apacheFile)).toBe(true);
  expect(errors).toEqual([]);
});
