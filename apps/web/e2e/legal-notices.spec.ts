import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// `/legal/notices` (owner decisions N1, N2): every third-party notice with its complete text, as
// copied by music-engine's asset script from the pinned alphaTab 1.9.0 package (byte equality with
// the package files is checked in packages/music-engine/src/browser/copy-alphatab-assets.test.ts).
const ASSETS = path.resolve(import.meta.dirname, '../public/alphatab/1.9.0');
const file = (name: string) => readFileSync(path.join(ASSETS, name), 'utf8');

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
  for (const name of ['LICENSE', 'LICENSE.header', 'font/Bravura-OFL.txt', 'soundfont/LICENSE']) {
    const text = await page.getByTestId(`notice-text-${name}`).evaluate((pre) => pre.textContent);
    expect(text, name).toBe(file(name));
  }
  await expect(page.getByTestId('notice-alphatab').getByRole('heading', { level: 3 })).toHaveText([
    'alphaTab LICENSE',
    'alphaTab LICENSE.header (integrated libraries and attribution)',
  ]);
  await expect(page.getByTestId('notice-text-LICENSE')).toContainText(
    'Copyright © 2025, Daniel Kuschny and Contributors',
  );
  await expect(page.getByTestId('notice-text-LICENSE')).toContainText(
    'Mozilla Public License Version 2.0',
  );

  // The linked source files are served.
  for (const name of ['LICENSE', 'LICENSE.header', 'font/Bravura-OFL.txt', 'soundfont/LICENSE']) {
    const served = await page.request.get(`/alphatab/1.9.0/${name}`);
    expect(served.status(), name).toBe(200);
  }
  expect(errors).toEqual([]);
});
