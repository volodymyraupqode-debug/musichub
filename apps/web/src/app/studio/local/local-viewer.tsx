'use client';

import {
  createBrowserPlayback,
  exportGp7,
  type BrowserPlayback,
  type PlaybackAudioStatus,
} from '@musichub/music-engine';
import { colors } from '@musichub/design-tokens';
import { Alert, Button } from '@musichub/ui';
import type { MhdDocument, PlaybackClockState } from '@musichub/music-model';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { ALPHATAB_ASSET_BASE_URL } from '@/lib/alphatab-assets';
import { exportSummary, gpFileName, type ExportSummary } from '@/lib/gp-export';
import { describeDiagnostic, importLocalScore } from '@/lib/local-score';
import {
  createLoadPaintProbe,
  type LoadPaintProbe,
  type LoadPaintRun,
} from '@/lib/perf/load-paint';
import { browserClock, installPerfBridge, perfEnabled } from '@/lib/perf/perf-bridge';
import { loadFailureMessage, PLAYBACK_UNAVAILABLE, playbackProblem } from '@/lib/playback-problem';
import {
  formatPosition,
  statusMessage,
  type SettledPlayback,
  type ViewerStatus,
} from '@/lib/studio-status';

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

/**
 * Opens a local file, imports it (`importScore`) and loads it into a browser PlaybackController
 * (`createBrowserPlayback`), which renders every track. React state holds coarse state only; the
 * clock is read by a 4 Hz timer that writes the position straight into the DOM (ARCHITECTURE.md
 * §4) and sets React state only when the playback state settles on a new value.
 *
 * Accessibility (DESIGN_SYSTEM.md §6 *Studio Local*): the file input has a label and a description;
 * one polite status line (`role="status"`) carries the discrete changes (opening, ready, playing,
 * paused, stopped); errors are a danger Alert (`role="alert"`); the playback position is a labelled
 * `role="timer"`, which is not announced on every update; the transport is a labelled group of
 * native buttons, with a visible reason while they are disabled. Focus stays where the user put it.
 */
export function LocalViewer() {
  const ids = useId();
  const fileId = `${ids}-file`;
  const hintId = `${ids}-file-hint`;
  const errorId = `${ids}-error`;
  const transportHintId = `${ids}-transport-hint`;
  const positionLabelId = `${ids}-position-label`;

  const container = useRef<HTMLDivElement>(null);
  const clockState = useRef<HTMLSpanElement>(null);
  const playback = useRef<BrowserPlayback | null>(null);
  const request = useRef(0);
  /** The last playback state seen by the timer, and whether a score is ready (read by the timer). */
  const lastPlayback = useRef<PlaybackClockState>('stopped');
  const readyRef = useRef(false);
  const [status, setStatus] = useState<ViewerStatus>('idle');
  const [fileName, setFileName] = useState<string | null>(null);
  const [settled, setSettled] = useState<SettledPlayback | null>(null);
  /** The engine's audio state of the latest Play (discrete changes from `onAudioChange`). */
  const [audio, setAudio] = useState<PlaybackAudioStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  /** The opened document (for the Guitar Pro download), set once it is ready. */
  const openedDocument = useRef<MhdDocument | null>(null);
  const exportingRef = useRef(false);
  const downloadUrls = useRef(new Set<string>());
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<ExportSummary | null>(null);
  /**
   * The load-to-first-painted-frame probe (S3 browser benchmark), only when the page enabled it
   * (`perf-bridge.ts`); otherwise null and nothing below measures anything.
   */
  const perf = useRef<LoadPaintProbe | null>(null);
  /** The measured load waiting for the viewer's `ready` state to reach the DOM. */
  const perfReady = useRef<LoadPaintRun | null>(null);
  /**
   * The request whose `ready` state was set last. A token, not the status: two loads in a row can
   * go `ready` → `loading` → `ready` within one React commit (a busy main thread), so the status
   * alone may not change.
   */
  const [readyRequest, setReadyRequest] = useState(0);
  const showDocumentRef = useRef<(doc: MhdDocument, name: string) => LoadPaintRun | null>(
    () => null,
  );

  useEffect(() => {
    readyRef.current = status === 'ready';
  }, [status]);

  // After React committed `ready` to the DOM, before the browser paints it.
  useLayoutEffect(() => {
    if (status !== 'ready' || !perfReady.current) return;
    perfReady.current.uiReady();
    perfReady.current = null;
  }, [status, readyRequest]);

  useEffect(() => {
    if (!perfEnabled()) return;
    const probe = createLoadPaintProbe({ clock: browserClock });
    perf.current = probe;
    const uninstall = installPerfBridge(probe, (doc, name) => showDocumentRef.current(doc, name));
    return () => {
      uninstall();
      probe.dispose();
      perf.current = null;
    };
  }, []);

  useEffect(() => {
    const requests = request; // the counter object, not a rendered node
    const timer = window.setInterval(() => {
      const output = clockState.current;
      if (!output) return;
      const reading = playback.current?.controller.clock.now();
      const state = reading?.state ?? 'stopped';
      output.textContent = formatPosition(reading?.ms ?? 0);
      output.dataset.state = state;
      output.dataset.tick = String(reading?.tick ?? 0);
      output.dataset.ms = String(reading?.ms ?? 0);
      // React state only on a settled change (not per tick); `waiting` is transient.
      if (state !== lastPlayback.current && state !== 'waiting') {
        lastPlayback.current = state;
        if (readyRef.current) setSettled(state);
      }
    }, 250);
    const urls = downloadUrls.current;
    return () => {
      window.clearInterval(timer);
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      requests.current++; // a pending open() result is ignored after unmount
      const instance = playback.current;
      playback.current = null;
      instance?.dispose();
    };
  }, []);

  /** A new request: clears what the previous file showed; returns its id. */
  const beginRequest = (name: string, next: ViewerStatus): number => {
    const id = ++request.current;
    setStatus(next);
    setFileName(name);
    setSettled(null);
    openedDocument.current = null;
    setExportResult(null);
    setError(null);
    setMessages([]);
    setTracks([]);
    return id;
  };

  const open = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const id = beginRequest(file.name, 'importing');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (id !== request.current) return;
    const run = perf.current?.begin(`file:${file.name}`) ?? null;
    run?.mark('import-start');
    const imported = importLocalScore(bytes);
    run?.mark('import-done');
    setMessages(imported.messages);
    if (!imported.ok) {
      run?.loadResolved(false, 'import-failed');
      setStatus('failed');
      setError('The file could not be imported.');
      return;
    }
    await show(imported.document, id, run);
  };

  /**
   * Loads an imported document into the PlaybackController (creating it on first use) and shows
   * its state: the application's load path, also used by the benchmark bridge.
   */
  const show = async (doc: MhdDocument, id: number, run: LoadPaintRun | null) => {
    setTracks(doc.tracks.map((track) => track.name));
    let instance = playback.current;
    if (!instance) {
      const element = container.current;
      if (!element) {
        run?.loadResolved(false, 'no-container');
        return;
      }
      try {
        instance = createBrowserPlayback({
          container: element,
          assetBaseUrl: ALPHATAB_ASSET_BASE_URL,
          notation: NOTATION,
        });
      } catch {
        // The engine's own message is not shown: it can be browser-specific.
        run?.loadResolved(false, 'playback-unavailable');
        setStatus('failed');
        setError(PLAYBACK_UNAVAILABLE);
        return;
      }
      playback.current = instance;
      instance.controller.onAudioChange(setAudio);
      run?.mark('playback-created');
      if (perf.current) {
        const created = instance;
        created.onRender((progress) =>
          perf.current?.render(progress, () => created.viewportRendered()),
        );
      }
    }
    setStatus('loading');
    run?.mark('load-start');
    const result = await instance.controller.load(doc);
    if (id !== request.current) return; // a later file, or unmounted
    run?.loadResolved(result.ok, result.ok ? undefined : result.reason);
    if (result.ok) {
      setMessages((previous) => [...previous, ...result.diagnostics.map(describeDiagnostic)]);
      lastPlayback.current = instance.controller.clock.now().state;
      openedDocument.current = doc;
      perfReady.current = run;
      setReadyRequest(id);
      setStatus('ready');
    } else {
      setStatus('failed');
      setError(loadFailureMessage(result.reason));
    }
  };
  // The benchmark bridge loads a document through `show` (the latest one, after each render).
  useEffect(() => {
    showDocumentRef.current = (doc, name) => {
      const id = beginRequest(name, 'loading');
      const run = perf.current?.begin(name) ?? null;
      void show(doc, id, run);
      return run;
    };
  });

  const controller = () => playback.current?.controller;
  const ready = status === 'ready';
  const problem = ready && audio ? playbackProblem(audio) : null;

  /**
   * Writes the opened document as a Guitar Pro file in this browser and downloads it (D7). One
   * export at a time: the button is disabled and further clicks are ignored until it finishes.
   * Nothing is uploaded or stored. The object URL is revoked 30 s after the click (WebKit reads the
   * blob asynchronously after the click, later under load) or when the viewer unmounts.
   */
  const download = async () => {
    const doc = openedDocument.current;
    if (!doc || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    setExportResult(null);
    try {
      // Let the disabled state render before the synchronous export runs.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const name = gpFileName(doc.meta.title, fileName);
      const result = exportGp7(doc);
      if (result.ok) {
        const url = URL.createObjectURL(
          new Blob([result.bytes], { type: 'application/octet-stream' }),
        );
        downloadUrls.current.add(url);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
          downloadUrls.current.delete(url);
        }, 30_000);
      }
      setExportResult(exportSummary(result, name));
    } catch {
      // exportGp7 reports its failures in its result; this is a defect guard, so that an
      // unexpected exception is never silent.
      setExportResult({
        variant: 'danger',
        title: 'The Guitar Pro file could not be written.',
        reasons: ['An unexpected error occurred while writing the file.'],
      });
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  return (
    <section className="studio-local">
      <div className="studio-field">
        <label htmlFor={fileId} className="studio-label">
          Score file
        </label>
        <p id={hintId} className="studio-hint">
          Guitar Pro 3–8, MusicXML (also compressed .mxl), Capella or alphaTex. The file is opened
          in this browser and is not uploaded.
        </p>
        <input
          id={fileId}
          type="file"
          data-testid="file-input"
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          onChange={(e) => void open(e)}
        />
      </div>
      <p data-testid="viewer-status" data-state={status} role="status" className="studio-status">
        {statusMessage({
          status,
          fileName,
          trackCount: tracks.length,
          playback: settled,
          audio: audio?.state ?? 'idle',
        })}
      </p>
      {error ? (
        <Alert id={errorId} variant="danger" data-testid="viewer-error">
          {error}
        </Alert>
      ) : null}
      {problem ? (
        // Shown only while the latest Play produces no sound; it goes when sound comes, on Pause,
        // Stop or a new file (the engine's audio state then changes).
        <Alert
          variant={problem.variant}
          title={problem.title}
          data-testid="playback-alert"
          data-code={audio?.diagnostic?.code}
        >
          {problem.message}
        </Alert>
      ) : null}
      <div className="studio-transport">
        {/* The shared Button (@musichub/ui): Play is the primary action, Pause and Stop are
            secondary. Native buttons in a labelled group: Tab reaches each enabled one, Enter and
            Space activate it; disabled buttons are skipped and the hint says why. */}
        <div
          role="group"
          aria-label="Playback controls"
          aria-describedby={ready ? undefined : transportHintId}
          className="studio-transport-controls"
        >
          <Button size="sm" disabled={!ready} onClick={() => controller()?.play()}>
            Play
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!ready}
            onClick={() => controller()?.pause()}
          >
            Pause
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!ready}
            onClick={() => controller()?.stop()}
          >
            Stop
          </Button>
        </div>
        <p className="studio-position">
          <span id={positionLabelId}>Playback position</span>{' '}
          {/* role="timer": a live region that is off by default, so the 4 Hz updates are not
              announced; the state changes are announced once by the status line above. */}
          <span
            ref={clockState}
            role="timer"
            aria-labelledby={positionLabelId}
            data-testid="clock-state"
            data-state="stopped"
            className="studio-position-value"
          >
            0:00
          </span>
        </p>
      </div>
      <div className="studio-export">
        <Button
          variant="secondary"
          size="sm"
          disabled={!ready || exporting}
          aria-describedby={ready ? undefined : transportHintId}
          onClick={() => void download()}
          data-testid="export-gp"
        >
          Download Guitar Pro file
        </Button>
        {exportResult ? (
          <Alert
            variant={exportResult.variant}
            title={exportResult.title}
            data-testid="export-result"
            className="studio-export-result"
          >
            {exportResult.reasons.length > 0 ? (
              <ul className="studio-export-reasons">
                {exportResult.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : (
              'The file is in your downloads. It was written in this browser and not uploaded.'
            )}
          </Alert>
        ) : null}
      </div>
      {ready ? null : (
        <p id={transportHintId} className="studio-hint" data-testid="transport-hint">
          Playback controls and the download are available when a score is ready.
        </p>
      )}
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
