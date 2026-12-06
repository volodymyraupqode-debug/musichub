'use client';

import { createBrowserPlayback, type BrowserPlayback } from '@musichub/music-engine';
import { colors } from '@musichub/design-tokens';
import { Button } from '@musichub/ui';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ALPHATAB_ASSET_BASE_URL } from '@/lib/alphatab-assets';
import { describeDiagnostic, importLocalScore } from '@/lib/local-score';

/**
 * Notation colours for alphaTab, from the design tokens (owner decisions Q1–Q4, T4). The notation
 * paper is light in both app themes, so the light values apply whatever the app theme is; they are
 * set once when alphaTab is created (no runtime re-theming).
 */
const NOTATION = {
  ink: colors.light['notation.ink'],
  inkMuted: colors.light['notation.inkMuted'],
  staffLine: colors.light['notation.staffLine'],
};

type Status = 'idle' | 'importing' | 'loading' | 'ready' | 'failed';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Opens a local file, imports it (`importScore`) and loads it into a browser PlaybackController
 * (`createBrowserPlayback`), which renders every track. React state holds coarse state only; the
 * clock is read by a timer that writes its state straight into the DOM (ARCHITECTURE.md §4).
 */
export function LocalViewer() {
  const container = useRef<HTMLDivElement>(null);
  const clockState = useRef<HTMLOutputElement>(null);
  const playback = useRef<BrowserPlayback | null>(null);
  const request = useRef(0);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);

  useEffect(() => {
    const requests = request; // the counter object, not a rendered node
    const timer = window.setInterval(() => {
      const output = clockState.current;
      if (!output) return;
      const reading = playback.current?.controller.clock.now();
      output.textContent = reading?.state ?? 'stopped';
      output.dataset.tick = String(reading?.tick ?? 0);
      output.dataset.ms = String(reading?.ms ?? 0);
    }, 250);
    return () => {
      window.clearInterval(timer);
      requests.current++; // a pending open() result is ignored after unmount
      const instance = playback.current;
      playback.current = null;
      instance?.dispose();
    };
  }, []);

  const open = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const id = ++request.current;
    setStatus('importing');
    setError(null);
    setMessages([]);
    setTracks([]);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (id !== request.current) return;
    const imported = importLocalScore(bytes);
    setMessages(imported.messages);
    if (!imported.ok) {
      setStatus('failed');
      setError('The file could not be imported.');
      return;
    }
    setTracks(imported.document.tracks.map((track) => track.name));
    let instance = playback.current;
    if (!instance) {
      const element = container.current;
      if (!element) return;
      try {
        instance = createBrowserPlayback({
          container: element,
          assetBaseUrl: ALPHATAB_ASSET_BASE_URL,
          notation: NOTATION,
        });
      } catch (cause) {
        setStatus('failed');
        setError(`Playback could not start: ${message(cause)}`);
        return;
      }
      playback.current = instance;
    }
    setStatus('loading');
    const result = await instance.controller.load(imported.document);
    if (id !== request.current) return; // a later file, or unmounted
    if (result.ok) {
      setMessages((previous) => [...previous, ...result.diagnostics.map(describeDiagnostic)]);
      setStatus('ready');
    } else {
      setStatus('failed');
      setError(`The score could not be loaded (${result.reason}).`);
    }
  };

  const controller = () => playback.current?.controller;
  const ready = status === 'ready';

  return (
    <section>
      <p>
        <label>
          Score file <input type="file" data-testid="file-input" onChange={(e) => void open(e)} />
        </label>
      </p>
      <p data-testid="viewer-status" role="status">
        {status}
      </p>
      {error ? (
        <p data-testid="viewer-error" role="alert" className="viewer-error">
          {error}
        </p>
      ) : null}
      <p>
        {/* The shared Button (@musichub/ui; first consumer): Play is the primary action, Pause and
            Stop are secondary; the small size keeps the controls on the clock's line. */}
        <Button size="sm" disabled={!ready} onClick={() => controller()?.play()}>
          Play
        </Button>{' '}
        <Button
          variant="secondary"
          size="sm"
          disabled={!ready}
          onClick={() => controller()?.pause()}
        >
          Pause
        </Button>{' '}
        <Button
          variant="secondary"
          size="sm"
          disabled={!ready}
          onClick={() => controller()?.stop()}
        >
          Stop
        </Button>{' '}
        Clock: <output ref={clockState} data-testid="clock-state" />
      </p>
      {tracks.length > 0 ? (
        <ol data-testid="tracks" aria-label="Tracks">
          {tracks.map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ol>
      ) : null}
      {messages.length > 0 ? (
        <details data-testid="diagnostics">
          <summary>Import notes ({messages.length})</summary>
          <ul>
            {messages.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {/* The notation paper is light in both app themes (T4): the token stylesheet's light values
          apply inside it, so the cursor and selection use the light accent on the paper. */}
      <div ref={container} data-testid="score" className="score-paper" data-theme="light" />
    </section>
  );
}
