'use client';

import dynamic from 'next/dynamic';

// alphaTab (through music-engine) runs only in the browser (ADR-0004): no server rendering.
export const LocalViewerLoader = dynamic(
  () => import('./local-viewer').then((module) => module.LocalViewer),
  { ssr: false, loading: () => <p data-testid="viewer-status">Starting…</p> },
);
