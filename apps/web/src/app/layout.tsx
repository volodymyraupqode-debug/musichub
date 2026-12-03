import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@musichub/design-tokens/tokens.css';
import './globals.css';
import { DEFAULT_THEME, THEME_SCRIPT } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'MusicHub',
  description: 'Create, edit, play, learn and share music.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // `data-theme` follows the system setting (src/lib/theme.ts): the script below may change it
    // before hydration, so React must not report that attribute as a mismatch.
    <html lang="en" data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <head>
        {/* A plain inline script in <head> runs while the browser parses it, before the body is
            painted (next/script's beforeInteractive is queued for Next's runtime instead). */}
        <script id="mh-theme" dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
