// Generates `src/app/favicon.ico`, the app's tab icon (Next.js App Router `favicon` file convention:
// one `<link rel="icon" href="/favicon.ico" sizes="any">`, nothing else declared).
//
//   pnpm --filter @musichub/web exec node scripts/generate-favicon.mjs
//
// The mark is provisional, like the accent it is drawn in (DESIGN_SYSTEM.md §4.1: "provisional until
// the brand and logo are final"): a rounded square in `accent.default` (light theme) with an "M" in
// the canvas colour of the same theme, as text on the accent is (DESIGN_SYSTEM.md §4.1; 6.16:1). The
// colours come from `@musichub/design-tokens`; the "M" is a vector stroke, so no font is involved.
// Playwright's Chromium (already a dev dependency) rasterises the SVG at 16, 32 and 48 px; the ICO
// holds the three PNGs. Replace this mark when the logo is decided.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { colors } from '@musichub/design-tokens';

const SIZES = [16, 32, 48];
const accent = colors.light['accent.default'];
const onAccent = colors.light['bg.canvas'];

export const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7" fill="${accent}"/>
<path d="M9 23V9.5l7 8.5 7-8.5V23" fill="none" stroke="${onAccent}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** An ICO file (format 1) holding PNG images. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry); // width
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1); // height
    header.writeUInt8(0, entry + 2); // no palette
    header.writeUInt8(0, entry + 3); // reserved
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

const browser = await chromium.launch();
try {
  const images = [];
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${svg.replace(
        '<svg ',
        `<svg width="${size}" height="${size}" `,
      )}</body></html>`,
    );
    const png = await page.screenshot({
      omitBackground: true,
      clip: { x: 0, y: 0, width: size, height: size },
    });
    images.push({ size, png });
    await page.close();
  }
  const out = path.resolve(import.meta.dirname, '../src/app/favicon.ico');
  writeFileSync(out, ico(images));
  console.log(`favicon → ${path.relative(process.cwd(), out)} (${SIZES.join(', ')} px)`);
} finally {
  await browser.close();
}
