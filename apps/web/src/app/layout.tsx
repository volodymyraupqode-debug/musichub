import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@musichub/design-tokens/tokens.css';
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
