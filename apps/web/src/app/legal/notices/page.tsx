import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { ALPHATAB_ASSET_BASE_URL, ALPHATAB_VERSION } from '@/lib/alphatab-assets';

// Third-party notices (PROJECT_SPEC.md §7; ROADMAP.md §Phase 1; owner decisions N1, N2). The texts
// are read at build time from the files music-engine's asset copy took from the pinned alphaTab
// package; nothing here is retyped. Plain English for now (N2: no i18n framework yet). Not legal
// advice and not a legal sign-off.
export const metadata: Metadata = {
  title: 'Third-party notices · MusicHub', // DESIGN_SYSTEM.md §8 title format
};

type NoticeFile = 'LICENSE' | 'LICENSE.header' | 'font/Bravura-OFL.txt' | 'soundfont/LICENSE';

/**
 * A copied notice file, read at build time. Each path is a literal so that Next.js traces only these
 * files (the asset directory of `@/lib/alphatab-assets` spelled out). A missing file fails the build instead of rendering an
 * incomplete page.
 */
function notice(file: NoticeFile): string {
  const cwd = process.cwd();
  try {
    switch (file) {
      case 'LICENSE':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/LICENSE'), 'utf8');
      case 'LICENSE.header':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/LICENSE.header'), 'utf8');
      case 'font/Bravura-OFL.txt':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/font/Bravura-OFL.txt'), 'utf8');
      case 'soundfont/LICENSE':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/soundfont/LICENSE'), 'utf8');
    }
  } catch (cause) {
    throw new Error(
      `Third-party notice ${file} is missing in public/alphatab/${ALPHATAB_VERSION}/; run musichub-copy-alphatab-assets (predev/prebuild)`,
      { cause },
    );
  }
}

type Section = {
  id: string;
  title: string;
  licence: string;
  description: string;
  texts: { file: NoticeFile; heading: string; note?: string }[];
};

const SECTIONS: Section[] = [
  {
    id: 'alphatab',
    title: `alphaTab ${ALPHATAB_VERSION}`,
    licence: 'Mozilla Public License 2.0 (MPL-2.0)',
    description:
      'Music notation rendering, file import and audio playback in the score viewer. Used unmodified. alphaTab draws a “♪ alphaTab.net” attribution on rendered scores; MusicHub keeps it visible as alphaTab renders it.',
    texts: [
      { file: 'LICENSE', heading: 'alphaTab LICENSE' },
      {
        file: 'LICENSE.header',
        heading: 'alphaTab LICENSE.header (integrated libraries and attribution)',
        note: 'Reproduced exactly as shipped in the alphaTab package, including its build-template placeholders.',
      },
    ],
  },
  {
    id: 'bravura',
    title: 'Bravura',
    licence: 'SIL Open Font License, Version 1.1',
    description: `The music font used to draw notation, served from the alphaTab ${ALPHATAB_VERSION} package.`,
    texts: [{ file: 'font/Bravura-OFL.txt', heading: 'Bravura licence (Bravura-OFL.txt)' }],
  },
  {
    id: 'sonivox',
    title: 'SONiVOX SoundFont',
    licence: 'Apache License, Version 2.0',
    description: `The instrument sounds used for playback (sonivox.sf2), served from the alphaTab ${ALPHATAB_VERSION} package.`,
    texts: [
      {
        file: 'soundfont/LICENSE',
        heading: 'SONiVOX SoundFont notice (soundfont/LICENSE)',
        note: 'This is the complete licence file shipped with the SoundFont in the alphaTab package. It refers to the Apache License, Version 2.0; the full text of that licence is not part of the package.',
      },
    ],
  },
];

export default function NoticesPage() {
  return (
    <main>
      <h1>Third-party notices</h1>
      <p>
        MusicHub&apos;s score viewer uses the third-party software and assets below. Each section
        reproduces the notice and licence files shipped with the pinned version, unchanged. This
        page is not legal advice.
      </p>
      <nav aria-label="Notices">
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>
      {SECTIONS.map((section) => (
        <section
          key={section.id}
          id={section.id}
          aria-labelledby={`${section.id}-title`}
          data-testid={`notice-${section.id}`}
        >
          <h2 id={`${section.id}-title`}>{section.title}</h2>
          <dl>
            <dt>Licence</dt>
            <dd data-testid={`notice-${section.id}-licence`}>{section.licence}</dd>
            <dt>Used for</dt>
            <dd>{section.description}</dd>
          </dl>
          {section.texts.map((text) => (
            <article key={text.file} aria-label={text.heading}>
              <h3>{text.heading}</h3>
              {text.note ? <p>{text.note}</p> : null}
              <p>
                Source file: <a href={`${ALPHATAB_ASSET_BASE_URL}${text.file}`}>{text.file}</a>
              </p>
              <pre
                data-testid={`notice-text-${text.file}`}
                style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
              >
                {notice(text.file)}
              </pre>
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
