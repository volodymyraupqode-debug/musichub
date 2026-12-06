import type { Metadata } from 'next';
import type { ReactNode } from 'react';
// Order: the tokens define the variables; the compiled UI CSS (@musichub/ui, with its theme
// mapping) reads them; the app's own styles come last.
import '@musichub/design-tokens/tokens.css';
import '@musichub/ui/styles.css';
import './globals.css';
import { DEFAULT_THEME } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'MusicHub',
  description: 'Create, edit, play, learn and share music.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme={DEFAULT_THEME}>
      <body>{children}</body>
    </html>
  );
}
