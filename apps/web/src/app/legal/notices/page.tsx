import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { ALPHATAB_ASSET_BASE_URL, ALPHATAB_VERSION } from '@/lib/alphatab-assets';

// Third-party notices (PROJECT_SPEC.md §7; ROADMAP.md §Phase 1; owner decisions N1, N2). The texts
// are read at build time from the files music-engine's asset copy took from the pinned alphaTab
// package, and from the canonical Apache License 2.0 text vendored in `public/licenses/` (see its
// SOURCES.md); nothing here is retyped and nothing is fetched. Plain English for now (N2: no i18n
// framework yet). Not legal advice and not a legal sign-off.
export const metadata: Metadata = {
  title: 'Third-party notices · MusicHub', // DESIGN_SYSTEM.md §8 title format
};

type NoticeFile =
  | 'LICENSE'
  | 'LICENSE.header'
  | 'MUSICHUB-MODIFICATIONS.patch'
  | 'font/Bravura-OFL.txt'
  | 'soundfont/LICENSE'
  | 'licenses/LICENSE-2.0.txt';

/** The canonical Apache License 2.0 text (public/licenses/SOURCES.md). */
const APACHE_LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0.txt';

/**
 * A notice file, read at build time: the copied alphaTab package files, or a vendored licence text.
 * Each path is a literal so that Next.js traces only these files (the asset directory of
 * `@/lib/alphatab-assets` spelled out). A missing file fails the build instead of rendering an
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
      case 'MUSICHUB-MODIFICATIONS.patch':
        return readFileSync(
          path.join(cwd, 'public/alphatab/1.9.0/MUSICHUB-MODIFICATIONS.patch'),
          'utf8',
        );
      case 'font/Bravura-OFL.txt':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/font/Bravura-OFL.txt'), 'utf8');
      case 'soundfont/LICENSE':
        return readFileSync(path.join(cwd, 'public/alphatab/1.9.0/soundfont/LICENSE'), 'utf8');
      case 'licenses/LICENSE-2.0.txt':
        return readFileSync(path.join(cwd, 'public/licenses/LICENSE-2.0.txt'), 'utf8');
    }
  } catch (cause) {
    throw new Error(
      file === 'licenses/LICENSE-2.0.txt'
        ? `Vendored licence text ${file} is missing in public/licenses/`
        : `Third-party notice ${file} is missing in public/alphatab/${ALPHATAB_VERSION}/; run musichub-copy-alphatab-assets (predev/prebuild)`,
      { cause },
    );
  }
}

type Section = {
  id: string;
  title: string;
  licence: string;
  description: string;
  texts: {
    file: NoticeFile;
    heading: string;
    /** Where this app serves the file. */
    href: string;
    note?: string;
    /** Provenance of a vendored text. */
    source?: { publisher: string; url: string; retrieved: string };
  }[];
};

const SECTIONS: Section[] = [
  {
    id: 'alphatab',
    title: `alphaTab ${ALPHATAB_VERSION}`,
    licence: 'Mozilla Public License 2.0 (MPL-2.0)',
    description: `Music notation rendering, file import and audio playback in the score viewer. This application uses a modified alphaTab: MusicHub changed two functions (Note.chain and Score.finish) in alphaTab’s JavaScript files (alphaTab.core.mjs, used by this application, and alphaTab.js), so that a note link — a slur, tie, hammer-on or slide — is made whichever of its two notes is read first. The complete modification is shown below, as a difference from the published alphaTab ${ALPHATAB_VERSION} package; the modified alphaTab.core.mjs is served in its source form at the address given with it. The modified files are provided under the MPL-2.0, like the rest of alphaTab. alphaTab draws a “♪ alphaTab.net” attribution on rendered scores; MusicHub keeps it visible as alphaTab renders it.`,
    texts: [
      { file: 'LICENSE', heading: 'alphaTab LICENSE', href: `${ALPHATAB_ASSET_BASE_URL}LICENSE` },
      {
        file: 'LICENSE.header',
        href: `${ALPHATAB_ASSET_BASE_URL}LICENSE.header`,
        heading: 'alphaTab LICENSE.header (integrated libraries and attribution)',
        note: 'Reproduced exactly as shipped in the alphaTab package, including its build-template placeholders.',
      },
      {
        file: 'MUSICHUB-MODIFICATIONS.patch',
        href: `${ALPHATAB_ASSET_BASE_URL}MUSICHUB-MODIFICATIONS.patch`,
        heading: 'MusicHub’s modification of alphaTab (MUSICHUB-MODIFICATIONS.patch)',
        note: `A unified diff against the published alphaTab ${ALPHATAB_VERSION} package. The modified source file is served unminified at ${ALPHATAB_ASSET_BASE_URL}alphaTab.core.mjs; the same modified code is part of this application's script bundle.`,
      },
    ],
  },
  {
    id: 'bravura',
    title: 'Bravura',
    licence: 'SIL Open Font License, Version 1.1',
    description: `The music font used to draw notation, served from the alphaTab ${ALPHATAB_VERSION} package.`,
    texts: [
      {
        file: 'font/Bravura-OFL.txt',
        heading: 'Bravura licence (Bravura-OFL.txt)',
        href: `${ALPHATAB_ASSET_BASE_URL}font/Bravura-OFL.txt`,
      },
    ],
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
        href: `${ALPHATAB_ASSET_BASE_URL}soundfont/LICENSE`,
        note: 'The copyright and licence notice shipped with the SoundFont in the alphaTab package, unchanged. It refers to the Apache License, Version 2.0, whose full text follows.',
      },
      {
        file: 'licenses/LICENSE-2.0.txt',
        heading: 'Apache License, Version 2.0 (full text)',
        href: '/licenses/LICENSE-2.0.txt',
        note: 'The canonical licence text published by the Apache Software Foundation, not a SONiVOX notice. It is not part of the alphaTab package and is kept unchanged in this repository.',
        source: {
          publisher: 'Apache Software Foundation',
          url: APACHE_LICENSE_URL,
          retrieved: '2026-12-02 (UTC)',
        },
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
                Source file: <a href={text.href}>{text.file}</a>
              </p>
              {text.source ? (
                <p data-testid={`notice-source-${text.file}`}>
                  Published by {text.source.publisher} at{' '}
                  <a href={text.source.url}>{text.source.url}</a> (SPDX: Apache-2.0), retrieved{' '}
                  {text.source.retrieved}.
                </p>
              ) : null}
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
