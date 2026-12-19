'use client';

import {
  createBrowserPlayback,
  exportAlphaTex,
  exportGp7,
  type BrowserPlayback,
  type PlaybackAudioStatus,
  type ScoreLayout,
  type TrackMixState,
} from '@musichub/music-engine';
import { colors } from '@musichub/design-tokens';
import { Alert, Button } from '@musichub/ui';
import {
  MHD_MAX_FILE_BYTES,
  MHD_MEDIA_TYPE,
  createDocumentFromTemplate,
  type MhdDocument,
  type TemplateOptions,
} from '@musichub/music-model';
import { useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { ALPHATAB_ASSET_BASE_URL } from '@/lib/alphatab-assets';
import {
  FORMAT_NAME,
  exportFileName,
  exportSummary,
  type ExportFormat,
  type ExportSummary,
} from '@/lib/gp-export';
import { describeDiagnostic } from '@/lib/local-score';
import {
  SIZE_CHECK_PREFIX_BYTES,
  mhdDownload,
  mhdDownloadNote,
  mhdDownloadTitle,
  openLocalFile,
  refuseBeforeReading,
  type MhdDownloadKind,
  type OpenedFile,
} from '@/lib/mhd-file';
import { NewComposition, type CreateError } from './new-composition';
import {
  createLoadPaintProbe,
  type LoadPaintProbe,
  type LoadPaintRun,
} from '@/lib/perf/load-paint';
import { browserClock, installPerfBridge, perfEnabled } from '@/lib/perf/perf-bridge';
import { barAt, navigationOf, tickAtMs, type Navigation } from '@/lib/studio/navigation';
import {
  EMPTY_LOOP,
  loopRange,
  moveTrack,
  resetOrder,
  selectTrack,
  showAll,
  toggleHidden,
  type LoopDraft,
  type TrackView,
} from '@/lib/studio/view-state';
import { loadFailureMessage, PLAYBACK_UNAVAILABLE, playbackProblem } from '@/lib/playback-problem';
import {
  formatPosition,
  statusMessage,
  trackerCommitted,
  trackerPlayRequested,
  trackerPoll,
  trackerReplaced,
  type SettledPlayback,
  type TransportTracker,
  type ViewerStatus,
} from '@/lib/studio-status';
import { loadDocument } from '@/lib/studio/load-failure-seam';
import { createReplacementCoordinator, type Ticket } from '@/lib/studio/replacement';
import { captureSession, restoreSession, type StudioSession } from '@/lib/studio/session';
import { StudioLoop, StudioTimeline } from './studio-timeline';
import { StudioTracks, type TrackRow } from './studio-tracks';
import { StudioTransport } from './studio-transport';
import { StudioViewControls } from './studio-view-controls';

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
  const mhdHintId = `${ids}-mhd-hint`;
  const positionLabelId = `${ids}-position-label`;

  const container = useRef<HTMLDivElement>(null);
  const clockState = useRef<HTMLSpanElement>(null);
  const clockBar = useRef<HTMLSpanElement>(null);
  const seekInput = useRef<HTMLInputElement>(null);
  /** The Score file input: keyboard focus goes here when Try again removes itself. */
  const fileInput = useRef<HTMLInputElement>(null);
  /** The sticky transport bar and its height (kept free when the page follows the cursor). */
  const stickyBar = useRef<HTMLDivElement>(null);
  const stickyHeight = useRef(0);
  /** The seek slider is being moved: the clock reader leaves it alone. */
  const scrubbing = useRef(false);
  /** The navigation of the ready document (read by the clock reader). */
  const navigationRef = useRef<Navigation | null>(null);
  /**
   * The active loop's end tick: the clock extrapolates between audio positions, so at the loop's
   * end it can read past B until the player's jump back arrives; the bar shown stays inside.
   */
  const loopEndRef = useRef<number | null>(null);
  const playback = useRef<BrowserPlayback | null>(null);
  /** Who owns the Studio: the newest replacement attempt and the committed fallback. */
  const [replacement] = useState(() => createReplacementCoordinator<StudioSession>());
  /** The shown score's Studio state, mirrored after each render (read by `captureOpenSession`). */
  const latest = useRef<{
    fileName: string | null;
    messages: string[];
    trackView: TrackView | null;
    loopDraft: LoopDraft;
    loopMessage: string | null;
  }>({ fileName: null, messages: [], trackView: null, loopDraft: EMPTY_LOOP, loopMessage: null });
  /**
   * The transport state the status line may show for the committed score (`trackerPoll`: none until
   * Play was pressed on it, F-2), and whether a score is ready (both read by the timer).
   */
  const transport = useRef<TransportTracker>(trackerCommitted('stopped'));
  const readyRef = useRef(false);
  const [status, setStatus] = useState<ViewerStatus>('idle');
  const [fileName, setFileName] = useState<string | null>(null);
  const [settled, setSettled] = useState<SettledPlayback | null>(null);
  /** The engine's audio state of the latest Play (discrete changes from `onAudioChange`). */
  const [audio, setAudio] = useState<PlaybackAudioStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * The document whose drawing failed in the latest attempt (`render-failed`, D-3): a Try again
   * button after the danger Alert loads it again. Cleared by any new attempt.
   */
  const [retry, setRetry] = useState<{ doc: MhdDocument; name: string; notes: string[] } | null>(
    null,
  );
  const [messages, setMessages] = useState<string[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  /**
   * The open document, set once it is ready: what every download writes (Guitar Pro, alphaTex,
   * MusicHub file, copy). Studio has no editing yet (Phase 3), so it is the document as opened;
   * session state (track view, mixer, speed, loop, layout, zoom) is not part of it (M11).
   */
  const openedDocument = useRef<MhdDocument | null>(null);
  /** Its document id, for the page's `data-document-id` (tests and diagnostics). */
  const [documentId, setDocumentId] = useState<string | null>(null);
  const exportingRef = useRef(false);
  const downloadUrls = useRef(new Set<string>());
  /** The download being written, or null (one at a time across all download buttons). */
  const [exporting, setExporting] = useState<ExportFormat | 'copy' | null>(null);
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
  // Studio view mode (ownership: MUSIC_ENGINE.md §5 *Studio view mode*).
  // - Document state (reset for every file): the ready document, its navigation, the track view
  //   (mirrors music-engine's `view`), the loop draft (mirrors the controller's loop).
  // - Session preferences (kept across files): layout and zoom (music-engine), master volume,
  //   metronome and count-in (controller). Speed follows the document id (controller, A31).
  // - Playback and mix state stay in the controller; React re-reads them after a change.
  const [studio, setStudio] = useState<{
    doc: MhdDocument;
    navigation: Navigation | null;
  } | null>(null);
  const [trackView, setTrackViewState] = useState<TrackView | null>(null);
  const [trackNotice, setTrackNotice] = useState<string | null>(null);
  /** The controller's effective mix per track (re-read after every change; never per tick). */
  const [mixes, setMixes] = useState<Record<string, TrackMixState | undefined>>({});
  const [layout, setLayoutState] = useState<ScoreLayout>('page');
  const [scale, setScaleState] = useState(1);
  const [speed, setSpeedState] = useState(1);
  const [masterVolume, setMasterVolumeState] = useState(1);
  const [metronome, setMetronomeState] = useState(false);
  const [countIn, setCountInState] = useState(false);
  const [loop, setLoopDraft] = useState<LoopDraft>(EMPTY_LOOP);
  const [loopMessage, setLoopMessage] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    readyRef.current = status === 'ready';
  }, [status]);

  // After React committed `ready` to the DOM, before the browser paints it.
  useLayoutEffect(() => {
    if (status !== 'ready' || !perfReady.current) return;
    perfReady.current.uiReady();
    perfReady.current = null;
  }, [status, readyRequest]);

  // The transport stays at the top of the window while the page follows the score; the cursor
  // following keeps that much room so the playing system is not hidden under it.
  useEffect(() => {
    const bar = stickyBar.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const sticky = getComputedStyle(bar).position === 'sticky';
      stickyHeight.current = sticky ? Math.ceil(bar.getBoundingClientRect().height) + 8 : 0;
      playback.current?.setScrollOffset(stickyHeight.current);
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // Test builds only (NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1, inlined): a production build drops it.
    if (process.env.NEXT_PUBLIC_MUSICHUB_TEST_HOOKS !== '1' || !perfEnabled()) return;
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
    const timer = window.setInterval(() => {
      const output = clockState.current;
      if (!output) return;
      const reading = playback.current?.controller.clock.now();
      const state = reading?.state ?? 'stopped';
      output.textContent = formatPosition(reading?.ms ?? 0);
      output.dataset.state = state;
      output.dataset.tick = String(reading?.tick ?? 0);
      output.dataset.ms = String(reading?.ms ?? 0);
      output.dataset.speed = String(reading?.speed ?? 1);
      const nav = navigationRef.current;
      if (nav?.available && reading) {
        const seek = seekInput.current;
        if (seek && !scrubbing.current) seek.value = String(Math.round(reading.ms));
        const bar = clockBar.current;
        const loopEnd = loopEndRef.current;
        const tick = loopEnd === null ? reading.tick : Math.min(reading.tick, loopEnd - 1);
        const label = barAt(nav.bars, tick)?.label ?? '';
        if (bar && bar.textContent !== label) bar.textContent = label;
      }
      // React state only on a settled change (not per tick); `waiting` is transient; a score shows
      // a transport state only after Play was pressed on it (F-2).
      const polled = trackerPoll(transport.current, state, readyRef.current);
      transport.current = polled.tracker;
      if (polled.show !== undefined) setSettled(polled.show);
    }, 250);
    const urls = downloadUrls.current;
    return () => {
      window.clearInterval(timer);
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      replacement.invalidateAll(); // every pending attempt is stale after unmount
      const instance = playback.current;
      playback.current = null;
      instance?.dispose();
    };
  }, [replacement]);

  /** Clears what the Studio showed for the previous score: its document, session and notes. */
  const resetView = (name: string, next: ViewerStatus) => {
    setStatus(next);
    setFileName(name);
    setSettled(null);
    transport.current = trackerReplaced(transport.current);
    openedDocument.current = null;
    setDocumentId(null);
    setExportResult(null);
    setError(null);
    setMessages([]);
    setTracks([]);
    // The previous document's studio state ends with it.
    navigationRef.current = null;
    setStudio(null);
    setTrackViewState(null);
    setTrackNotice(null);
    setMixes({});
    setLoopDraft(EMPTY_LOOP);
    setLoopMessage(null);
    loopEndRef.current = null;
  };

  /**
   * Opens a local file, through the file input or dropped on the studio. Content decides which
   * reader (`openLocalFile`: a MusicHub file keeps its ids, any other score is imported with a new
   * document id); the name and media type do not. One replacement attempt (`replacement`, latest
   * request wins): the file is read and decoded completely before the player is touched; while the
   * committed score is shown, a file that cannot be read, imported or validated changes nothing but
   * the danger Alert. Every step after an `await` first checks that the attempt is still the newest.
   */
  const open = async (file: File | undefined) => {
    if (!file) return;
    const ticket = replacement.begin();
    setRetry(null);
    if (replacement.clean) {
      setError(null);
      setExportResult(null);
    } else {
      resetView(file.name, 'importing');
    }
    let opened: OpenedFile | null = null;
    let bytes: Uint8Array | null = null;
    try {
      if (file.size > MHD_MAX_FILE_BYTES) {
        const prefix = await file.slice(0, SIZE_CHECK_PREFIX_BYTES).arrayBuffer();
        opened = refuseBeforeReading(file.size, new Uint8Array(prefix));
      }
      if (!opened) bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      opened = { ok: false, kind: 'import', error: FILE_UNREADABLE, messages: [] };
    }
    if (!replacement.isCurrent(ticket)) return; // a newer attempt owns the Studio
    const run = perf.current?.begin(`file:${file.name}`) ?? null;
    run?.mark('import-start');
    opened ??= bytes ? openLocalFile(bytes) : null;
    run?.mark('import-done');
    if (!opened) return;
    if (!opened.ok) {
      run?.loadResolved(false, 'import-failed');
      await fail(ticket, opened.error, opened.messages);
      return;
    }
    await load(ticket, opened.document, file.name, run, opened.messages);
  };

  /**
   * The committed score's document and session for the fallback (`replacement.beforePlayerLoad`
   * calls this while the player still holds it), or null when nothing is committed.
   */
  const captureOpenSession = (): StudioSession | null => {
    const instance = playback.current;
    const doc = openedDocument.current;
    const shown = latest.current;
    if (!instance || !doc || !shown.trackView) return null;
    return captureSession(instance, {
      document: doc,
      fileName: shown.fileName,
      messages: shown.messages,
      navigation: navigationRef.current,
      trackView: shown.trackView,
      loopDraft: shown.loopDraft,
      loopMessage: shown.loopMessage,
    });
  };

  /**
   * Creates a new composition from a template (music-model's `createDocumentFromTemplate`, which
   * validates it) and opens it like a file: the same replacement attempt and load path, nothing
   * saved or uploaded. Returns the error for the dialog, or null when the document is opening.
   */
  const createComposition = (templateId: string, options: TemplateOptions): CreateError | null => {
    const created = createDocumentFromTemplate(templateId, options);
    if (!created.ok) {
      return created.error.option
        ? { message: created.error.message, option: created.error.option }
        : { message: created.error.message };
    }
    const doc = created.document;
    void load(replacement.begin(), doc, doc.meta.title, null, []);
    return null;
  };

  /** The browser player, created on first use; null (with the failed state) when unavailable. */
  const ensurePlayer = (run: LoadPaintRun | null): BrowserPlayback | null => {
    if (playback.current) return playback.current;
    const element = container.current;
    if (!element) {
      run?.loadResolved(false, 'no-container');
      return null;
    }
    let instance: BrowserPlayback;
    try {
      instance = createBrowserPlayback({
        container: element,
        assetBaseUrl: ALPHATAB_ASSET_BASE_URL,
        notation: NOTATION,
      });
    } catch {
      // The engine's own message is not shown: it can be browser-specific.
      run?.loadResolved(false, 'playback-unavailable');
      return null;
    }
    playback.current = instance;
    instance.controller.onAudioChange(setAudio);
    // A render error after the load (a view change, a resize, a part drawn later) is shown, never
    // dropped (D-3). During a load the load itself fails with `render-failed` instead.
    instance.onRender((progress) => {
      if (progress.stage === 'failed' && instance.controller.status === 'ready') {
        setError(RENDER_FAILED_LATER);
      }
    });
    instance.setScrollOffset(stickyHeight.current);
    run?.mark('playback-created');
    if (perf.current) {
      instance.onRender((progress) =>
        perf.current?.render(progress, () => instance.viewportRendered()),
      );
    }
    return instance;
  };

  /**
   * Hands a decoded, valid document to the player: the Studio's load path for files, new
   * compositions and the benchmark bridge. Before the player is touched the committed score's
   * session becomes the fallback (`replacement.beforePlayerLoad`); the Studio shows "Opening…" with
   * its controls disabled until the load ends. Success commits the document exactly once; failure
   * restores the fallback (`fail`). A stale attempt stops without touching anything.
   */
  const load = async (
    ticket: Ticket,
    doc: MhdDocument,
    name: string,
    run: LoadPaintRun | null,
    notes: string[],
  ) => {
    if (!replacement.isCurrent(ticket)) return;
    setRetry(null);
    const instance = ensurePlayer(run);
    if (!instance) {
      if (!replacement.isCurrent(ticket)) return;
      if (replacement.clean) {
        setError(`${PLAYBACK_UNAVAILABLE} ${SCORE_KEPT}`);
      } else {
        replacement.lost(ticket);
        resetView(name, 'failed');
        setError(PLAYBACK_UNAVAILABLE);
      }
      return;
    }
    if (!replacement.beforePlayerLoad(ticket, captureOpenSession)) return;
    resetView(name, 'loading');
    setMessages(notes);
    setTracks(doc.tracks.map((track) => track.name));
    run?.mark('load-start');
    const result = await loadDocument(instance.controller, doc);
    if (!replacement.isCurrent(ticket)) return; // superseded: the newer attempt owns the player
    run?.loadResolved(result.ok, result.ok ? undefined : result.reason);
    if (result.ok) {
      replacement.commit(ticket);
      setMessages((shown) => [...shown, ...result.diagnostics.map(describeDiagnostic)]);
      perfReady.current = run;
      commitReady(instance, doc, ticket, null);
      return;
    }
    await fail(ticket, loadFailureMessage(result.reason), notes);
    // The drawing failed (alphaTab's render worker reported an error): offer the same document
    // again, unless a newer attempt took over meanwhile.
    if (result.reason === 'render-failed' && replacement.isCurrent(ticket)) {
      setRetry({ doc, name, notes });
    }
  };

  /**
   * A failed attempt (read, import, validation or player load). The coordinator decides: the
   * committed score still in the player stays as it is (`keep`); a player that was touched gets
   * the fallback back (`restore`); with nothing committed the Studio shows the failed state and
   * hides the player's content (`fail`).
   */
  const fail = async (ticket: Ticket, message: string, notes: string[]) => {
    const action = replacement.onFailure(ticket);
    if (!action) return;
    if (action.kind === 'keep') {
      setError(`${message} ${SCORE_KEPT}`);
      return;
    }
    if (action.kind === 'restore') {
      const instance = playback.current;
      if (instance) {
        await restore(ticket, instance, action.fallback, message);
        return;
      }
    }
    replacement.lost(ticket);
    setMessages(notes);
    setStatus('failed');
    setError(message);
  };

  /** Makes `doc` the open score: the ready state, its navigation, track view, speed and mix. */
  const commitReady = (
    instance: BrowserPlayback,
    doc: MhdDocument,
    ticket: Ticket,
    restored: StudioSession | null,
  ) => {
    transport.current = trackerCommitted(instance.controller.clock.now().state);
    setSettled(null); // a state queued for the previous score must not show on this one
    openedDocument.current = doc;
    setDocumentId(doc.id);
    // Navigation (the timeline) is built right after the ready state is shown, not before it:
    // it is not needed to show or play the score (S3 browser benchmark: off the load's path).
    const known = restored?.navigation ?? null;
    navigationRef.current = known;
    setStudio({ doc, navigation: known });
    if (!known) {
      const diagnostics = instance.controller.diagnostics;
      whenIdle(() => {
        if (!replacement.isCurrent(ticket)) return;
        const navigation = navigationOf(doc, diagnostics);
        navigationRef.current = navigation;
        setStudio((current) => (current?.doc === doc ? { doc, navigation } : current));
      });
    }
    const view = instance.view;
    const selected = restored?.trackView.selected;
    setTrackViewState({
      order: view.trackOrder,
      hidden: view.hiddenTracks,
      selected:
        selected && view.trackOrder.includes(selected) ? selected : (view.trackOrder[0] ?? null),
    });
    setSpeedState(instance.controller.speed);
    setMixes(mixOf(instance, doc));
    setReadyRequest(ticket.generation);
    setStatus('ready');
  };

  /**
   * Reloads the fallback (the last committed score) with its session: track view, mix, speed,
   * loop and position; layout, zoom, master volume, metronome and count-in are kept by the player.
   * The danger Alert names the failure and the restore. If the fallback cannot be reloaded either,
   * nothing is committed: the failed state names both failures and the player's content is hidden.
   * A newer attempt during the reload makes this one stale; it inherits the same fallback.
   */
  const restore = async (
    ticket: Ticket,
    instance: BrowserPlayback,
    previous: StudioSession,
    failure: string,
  ) => {
    resetView(previous.fileName ?? previous.document.meta.title, 'loading');
    setTracks(previous.document.tracks.map((track) => track.name));
    const restored = await restoreSession(
      instance,
      previous,
      (d) => loadDocument(instance.controller, d),
      () => replacement.isCurrent(ticket),
    );
    if (!replacement.isCurrent(ticket) || 'stale' in restored) return;
    if (!restored.ok) {
      replacement.lost(ticket);
      setTracks([]);
      setStatus('failed');
      setError(
        `${failure} The previous score could not be loaded again: ${loadFailureMessage(restored.load.reason)}`,
      );
      return;
    }
    replacement.restored(ticket);
    setMessages([...previous.messages]);
    commitReady(instance, previous.document, ticket, previous);
    setLoopDraft(previous.loopDraft);
    setLoopMessage(previous.loopMessage);
    loopEndRef.current =
      previous.loop?.enabled && !restored.unrestored.includes('loop')
        ? previous.loop.endTick
        : null;
    const missing =
      restored.unrestored.length > 0 ? ` Not restored: ${restored.unrestored.join(', ')}.` : '';
    setError(`${failure} ${SCORE_RESTORED}${missing}`);
  };
  // The benchmark bridge loads a document through the same replacement path (the latest closure).
  useEffect(() => {
    showDocumentRef.current = (doc, name) => {
      const run = perf.current?.begin(name) ?? null;
      void load(replacement.begin(), doc, name, run, []);
      return run;
    };
  });
  // The committed score's Studio state, for `captureOpenSession` after an `await`.
  useEffect(() => {
    latest.current = { fileName, messages, trackView, loopDraft: loop, loopMessage };
  });

  const controller = () => playback.current?.controller;
  const ready = status === 'ready';
  const problem = ready && audio ? playbackProblem(audio) : null;
  const navigation = studio?.navigation ?? null;
  const bars = navigation?.available ? navigation.bars : [];

  // ── Track view (display only: music-engine `setTrackView`) ──────────────────────────────────
  const applyTrackView = (next: TrackView) => {
    const instance = playback.current;
    if (!instance || !trackView) return;
    if (next.order !== trackView.order || next.hidden !== trackView.hidden) {
      if (!instance.setTrackView(next.order, next.hidden)) return;
    }
    setTrackViewState(next);
  };
  const onToggleHidden = (id: string) => {
    if (!trackView) return;
    const change = toggleHidden(trackView, id);
    setTrackNotice(change.refused ?? null);
    if (!change.refused) applyTrackView(change.view);
  };
  // ── Mixer (controller: the track's playback channels, P3/P4) ─────────────────────────────────
  const mixChange = (id: string, change: { mute?: boolean; solo?: boolean; volume?: number }) => {
    const instance = playback.current;
    if (!instance || !studio) return;
    instance.controller.setTrackMix(id, change);
    setMixes(mixOf(instance, studio.doc));
  };
  const rows: TrackRow[] =
    studio && trackView
      ? trackView.order.flatMap((id) => {
          const track = studio.doc.tracks.find((t) => t.id === id);
          if (!track) return [];
          const mix = mixes[id];
          const name = (other: string) =>
            studio.doc.tracks.find((t) => t.id === other)?.name ?? other;
          return [
            {
              id,
              name: track.name,
              instrument: track.instrument.percussion
                ? 'Percussion'
                : `${capitalise(track.instrument.family)}, program ${track.instrument.midiProgram + 1}`,
              mix,
              sharesWith: (mix?.channelSharers ?? []).filter((t) => t !== id).map(name),
            },
          ];
        })
      : [];
  // ── Navigation (the timeline's bars; the controller seeks) ──────────────────────────────────
  const seekToMs = (ms: number) => {
    scrubbing.current = false;
    if (navigation?.available) controller()?.seek(tickAtMs(navigation.timeline, ms));
  };
  // ── A-B loop (controller `setLoop`; the markers are played-bar indices) ─────────────────────
  const updateLoop = (draft: LoopDraft) => {
    setLoopDraft(draft);
    const c = controller();
    if (!c) return;
    loopEndRef.current = null;
    if (draft.start === null && draft.end === null) {
      c.setLoop(null);
      setLoopMessage(null);
      return;
    }
    const range = loopRange(bars, draft);
    if (!range.ok) {
      // An incomplete or invalid range never keeps an earlier loop playing.
      c.setLoop(null);
      setLoopMessage(range.message);
      if (draft.enabled) setLoopDraft({ ...draft, enabled: false });
      return;
    }
    const result = c.setLoop({
      startTick: range.startTick,
      endTick: range.endTick,
      enabled: draft.enabled,
    });
    loopEndRef.current = result.ok && draft.enabled ? range.endTick : null;
    if (!result.ok) {
      setLoopMessage(
        result.reason === 'invalid-range'
          ? 'This range is outside the score.'
          : 'The loop is available when the score is ready.',
      );
      if (draft.enabled) setLoopDraft({ ...draft, enabled: false });
      return;
    }
    setLoopMessage(
      draft.enabled
        ? `Looping from ${bars[draft.start ?? 0]?.label} to the end of ${bars[draft.end ?? 0]?.label}.`
        : 'Loop points set. Turn the loop on to repeat them.',
    );
  };
  const currentBarIndex = () => {
    const tick = controller()?.clock.now().tick ?? 0;
    return barAt(bars, tick)?.index ?? null;
  };
  // ── Opening a file by dropping it on the studio ─────────────────────────────────────────────
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropping(true);
  };
  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDropping(false);
    void open(event.dataTransfer.files[0]);
  };

  /**
   * Writes the opened document (the canonical MHD, never the alphaTab Score) as a Guitar Pro file
   * (D7), an alphaTex file (MUSIC_ENGINE.md §4.6), a MusicHub file or a copy of it (§3.4b) in this
   * browser and downloads it. One download at a time: further clicks are ignored until it
   * finishes, and the four buttons are `aria-disabled` meanwhile (not `disabled`, which would take
   * keyboard focus away from the pressed button in Firefox and WebKit). Nothing is uploaded or
   * stored, and playback is not touched.
   */
  const download = async (format: ExportFormat | 'copy') => {
    const doc = openedDocument.current;
    if (!doc || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(format);
    setExportResult(null);
    try {
      // Let the busy state render before the synchronous export runs.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (format === 'mhd' || format === 'copy') {
        setExportResult(downloadMhd(doc, format === 'copy' ? 'copy' : 'export'));
        return;
      }
      const name = exportFileName(doc.meta.title, fileName, format);
      const result = format === 'gp' ? exportGp7(doc) : exportAlphaTex(doc);
      if (result.ok) {
        deliver(
          result.format === 'gp7'
            ? new Blob([result.bytes], { type: 'application/octet-stream' })
            : new Blob([result.text], { type: 'text/plain;charset=utf-8' }),
          name,
        );
      }
      setExportResult(exportSummary(result, name, format));
    } catch {
      // The exports report their failures in their result; this is a defect guard, so that an
      // unexpected exception is never silent.
      setExportResult({
        variant: 'danger',
        title:
          format === 'copy'
            ? 'The copy could not be written.'
            : `The ${FORMAT_NAME[format]} could not be written.`,
        reasons: ['An unexpected error occurred while writing the file.'],
      });
    } finally {
      exportingRef.current = false;
      setExporting(null);
    }
  };

  /**
   * "Download MusicHub file" (`export`: the open document unchanged, its ids kept, M11) and "Save
   * as copy" (`copy`: the same document under a new document id, M10; the open document keeps its
   * id). Both write through music-model's canonical writer; a refusal (an invalid document, more
   * than 50 MB) downloads nothing. Nothing is saved in MusicHub or uploaded.
   */
  const downloadMhd = (doc: MhdDocument, kind: MhdDownloadKind): ExportSummary => {
    const written = mhdDownload(doc, kind);
    if (!written.ok) return { variant: 'danger', title: written.title, reasons: written.reasons };
    const name = exportFileName(doc.meta.title, fileName, 'mhd', kind === 'copy' ? ' (copy)' : '');
    deliver(new Blob([written.text], { type: MHD_MEDIA_TYPE }), name);
    return {
      variant: 'success',
      title: mhdDownloadTitle(kind, name),
      reasons: [],
      note: mhdDownloadNote(kind),
    };
  };

  /**
   * Hands a file to the browser's downloads through a temporary link. The object URL is revoked
   * 30 s after the click (WebKit reads the blob asynchronously after the click, later under load)
   * or when the viewer unmounts.
   */
  const deliver = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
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
  };

  return (
    <section
      className="studio-local"
      data-document-id={documentId ?? undefined}
      data-dropping={dropping ? 'true' : 'false'}
      onDragOver={onDragOver}
      onDragLeave={() => setDropping(false)}
      onDrop={onDrop}
    >
      <div className="studio-field">
        <div className="studio-field-head">
          <label htmlFor={fileId} className="studio-label">
            Score file
          </label>
          <NewComposition onCreate={createComposition} />
        </div>
        <p id={hintId} className="studio-hint">
          A MusicHub file (.mhd.json), Guitar Pro 3–8, MusicXML (also compressed .mxl), Capella or
          alphaTex. Choose a file or drop it anywhere on this page. The file is opened in this
          browser and is not uploaded.
        </p>
        <input
          ref={fileInput}
          id={fileId}
          type="file"
          data-testid="file-input"
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          onChange={(e) => void open(e.currentTarget.files?.[0])}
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
      {error && retry ? (
        // Right after the Alert it acts on, described by it; outside it, so the Alert announces
        // the failure only.
        <div className="studio-alert-action">
          <Button
            variant="secondary"
            size="sm"
            aria-describedby={errorId}
            onClick={() => {
              // The button goes away when the attempt starts: keep keyboard focus in the Studio.
              fileInput.current?.focus();
              void load(replacement.begin(), retry.doc, retry.name, null, retry.notes);
            }}
          >
            Try again
          </Button>
        </div>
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
      <div className="studio-workspace">
        <div className="studio-main">
          <div ref={stickyBar} className="studio-sticky">
            <StudioTransport
              ready={ready}
              hintId={transportHintId}
              speed={speed}
              masterVolume={masterVolume}
              metronome={metronome}
              countIn={countIn}
              onPlay={() => {
                transport.current = trackerPlayRequested(transport.current);
                controller()?.play();
              }}
              onPause={() => controller()?.pause()}
              onStop={() => controller()?.stop()}
              onSpeed={(value) => {
                controller()?.setSpeed(value);
                setSpeedState(value);
              }}
              onMasterVolume={(value) => {
                controller()?.setMasterVolume(value);
                setMasterVolumeState(value);
              }}
              onMetronome={(on) => {
                controller()?.setMetronome(on);
                setMetronomeState(on);
              }}
              onCountIn={(on) => {
                controller()?.setCountIn(on);
                setCountInState(on);
              }}
            />
          </div>
          {ready ? null : (
            <p id={transportHintId} className="studio-hint" data-testid="transport-hint">
              Playback, position, view and track controls and the download are available when a
              score is ready.
            </p>
          )}
          <StudioTimeline
            ready={ready}
            navigation={navigation}
            clockRef={clockState}
            barRef={clockBar}
            seekRef={seekInput}
            positionLabelId={positionLabelId}
            loop={loop}
            onSeekPreview={() => {
              scrubbing.current = true;
            }}
            onSeekCommit={seekToMs}
            onGoToBar={(index) => {
              const bar = bars[index];
              if (bar) controller()?.seek(bar.startTick);
            }}
            onStart={() => controller()?.seek(0)}
          />
          {/* The notation paper is light in both app themes (T4): the token stylesheet's light
              values apply inside it, so the cursor and selection use the light accent on the
              paper. The scroller lets the horizontal layout scroll sideways. */}
          {/* Without a committed or loading score (idle, reading a file after a failure, failed) the
              player's content is not a score the Studio has open: it is hidden (not removed, so
              alphaTab keeps its layout width) and out of the accessibility tree. */}
          <div
            className="studio-score-scroll"
            data-layout={layout}
            data-empty={status === 'ready' || status === 'loading' ? undefined : 'true'}
            aria-hidden={status === 'ready' || status === 'loading' ? undefined : true}
          >
            <div ref={container} data-testid="score" className="score-paper" data-theme="light" />
          </div>
          <div className="studio-export">
            <div className="studio-export-actions" role="group" aria-label="Download the score">
              <Button
                variant="secondary"
                size="sm"
                disabled={!ready}
                aria-disabled={exporting !== null ? true : undefined}
                aria-describedby={ready ? undefined : transportHintId}
                onClick={() => void download('gp')}
                data-testid="export-gp"
              >
                Download Guitar Pro file
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!ready}
                aria-disabled={exporting !== null ? true : undefined}
                aria-describedby={ready ? undefined : transportHintId}
                onClick={() => void download('atex')}
                data-testid="export-alphatex"
              >
                Download alphaTex file
              </Button>
            </div>
            <div
              className="studio-export-actions"
              role="group"
              aria-label="MusicHub file"
              aria-describedby={mhdHintId}
            >
              <Button
                variant="secondary"
                size="sm"
                disabled={!ready}
                aria-disabled={exporting !== null ? true : undefined}
                aria-describedby={ready ? undefined : transportHintId}
                onClick={() => void download('mhd')}
                data-testid="export-mhd"
              >
                Download MusicHub file
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!ready}
                aria-disabled={exporting !== null ? true : undefined}
                aria-describedby={ready ? undefined : transportHintId}
                onClick={() => void download('copy')}
                data-testid="save-copy"
              >
                Save as copy
              </Button>
            </div>
            <p id={mhdHintId} className="studio-hint" data-testid="mhd-hint">
              A MusicHub file (.mhd.json) is this score as MusicHub stores it. Download MusicHub
              file keeps the score’s document id; Save as copy downloads it with a new document id
              and leaves the open score as it is. Both go to your downloads: nothing is saved in
              MusicHub.
            </p>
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
                  (exportResult.note ??
                  'The file is in your downloads. It was written in this browser and not uploaded.')
                )}
              </Alert>
            ) : null}
          </div>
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
        </div>
        <div className="studio-side">
          {studio && trackView ? (
            <StudioTracks
              rows={rows}
              hidden={trackView.hidden}
              selected={trackView.selected}
              disabled={!ready}
              notice={trackNotice}
              onSelect={(id) => setTrackViewState(selectTrack(trackView, id))}
              onToggleHidden={onToggleHidden}
              onShowAll={() => {
                setTrackNotice(null);
                applyTrackView(showAll(trackView));
              }}
              onMove={(id, target) => applyTrackView(moveTrack(trackView, id, target))}
              onResetOrder={() =>
                applyTrackView(
                  resetOrder(
                    trackView,
                    studio.doc.tracks.map((t) => t.id),
                  ),
                )
              }
              onMute={(id, mute) => mixChange(id, { mute })}
              onSolo={(id, solo) => mixChange(id, { solo })}
              onVolume={(id, volume) => mixChange(id, { volume })}
            />
          ) : tracks.length > 0 ? (
            <ol data-testid="tracks" aria-label="Tracks" className="studio-track-list">
              {tracks.map((name, index) => (
                <li key={index} className="studio-track">
                  <span data-testid="track-name">{name}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="studio-hint studio-empty">The tracks of the open score appear here.</p>
          )}
          <StudioViewControls
            disabled={!ready}
            layout={layout}
            scale={scale}
            onLayout={(next) => {
              playback.current?.setLayout(next);
              setLayoutState(next);
            }}
            onScale={(next) => {
              playback.current?.setScale(next);
              setScaleState(next);
            }}
            onFit={() => {
              playback.current?.setLayout('page');
              playback.current?.setScale(1);
              setLayoutState('page');
              setScaleState(1);
            }}
          />
          <StudioLoop
            ready={ready}
            navigation={navigation}
            loop={loop}
            loopMessage={loopMessage}
            onLoopPoint={(point, index) => updateLoop({ ...loop, [point]: index })}
            onLoopHere={(point) => updateLoop({ ...loop, [point]: currentBarIndex() })}
            onLoopEnabled={(enabled) => updateLoop({ ...loop, enabled })}
            onLoopClear={() => updateLoop(EMPTY_LOOP)}
          />
        </div>
      </div>
    </section>
  );
}

/** The file could not be read from the disk (the browser's read failed). */
const FILE_UNREADABLE = 'The file could not be read.';
/** Added to a file's error while the previous score stays open. */
const SCORE_KEPT = 'The open score was not changed.';
/** A render error after the score was loaded (D-3). */
const RENDER_FAILED_LATER =
  'Part of the score could not be drawn. Open the file again to reload it.';

/** Added to a player-load failure when the previous score was loaded again. */
const SCORE_RESTORED = 'The previous score was restored.';

/**
 * Runs `task` when the page is idle (after the ready state and the score are presented), within a
 * second at the latest; a short timer where the browser has no `requestIdleCallback`.
 */
function whenIdle(task: () => void): void {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => task(), { timeout: 1000 });
  } else {
    window.setTimeout(task, 150);
  }
}

/** The controller's effective mix of every track of `doc`. */
function mixOf(
  instance: BrowserPlayback,
  doc: MhdDocument,
): Record<string, TrackMixState | undefined> {
  return Object.fromEntries(doc.tracks.map((t) => [t.id, instance.controller.trackMix(t.id)]));
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
