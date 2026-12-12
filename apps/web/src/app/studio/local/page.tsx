import type { Metadata } from 'next';
import { LocalViewerLoader } from './local-viewer-loader';

// `/studio/local` (owner decision O5): an unlinked local-development viewer. Not a public release:
// the third-party notices page (/legal/notices) must exist before any build is shown to users.
export const metadata: Metadata = {
  title: 'Local file — MusicHub',
  robots: { index: false, follow: false },
};

export default function LocalStudioPage() {
  return (
    <main>
      <h1>Open or start a score</h1>
      <LocalViewerLoader />
    </main>
  );
}
