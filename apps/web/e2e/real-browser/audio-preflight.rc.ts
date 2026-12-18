// Phase 1 RC audio-output preflight (docs/audits/2026-12-17-phase1-rc/audio-output-checklist.md §P):
// what the installed browser and the Studio report about audio, measured so the owner's listening
// session starts from a known technical state. It does NOT verify sound: Chrome is started with
// --mute-audio (the engine runs fully, nothing comes out of the speakers), and nobody listens. Every
// result is attached as JSON (annotation `audio-preflight`) for the RC report.
//
// Observed through a wrapper installed before the page's scripts: every AudioContext the page
// creates (state history, latency, user activation at creation), every resume() call and its result,
// every AudioWorkletNode. alphaTab 1.9.0 exposes none of these through its API (MUSIC_ENGINE.md §5
// *Audio start*); the wrapper is test instrumentation only.
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--mute-audio'] } });

const REPO = path.resolve(import.meta.dirname, '../../../..');
const MX = path.join(REPO, 'packages/music-engine/fixtures/import/musicxml');
const MHD = path.join(REPO, 'packages/music-model/fixtures/v1');

type AudioRecord = {
  contexts: {
    createdMs: number;
    userActivationAtCreate: boolean | null;
    sampleRate: number;
    states: string[];
  }[];
  resumeCalls: number;
  resumeResults: string[];
  worklets: number;
};

async function instrumentAudio(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __audio: {
        contexts: {
          createdMs: number;
          userActivationAtCreate: boolean | null;
          sampleRate: number;
          states: string[];
          ctx: AudioContext;
        }[];
        resumeCalls: number;
        resumeResults: string[];
        worklets: number;
      };
    };
    w.__audio = { contexts: [], resumeCalls: 0, resumeResults: [], worklets: 0 };
    const Original = window.AudioContext;
    class Recorded extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        const record = {
          createdMs: Math.round(performance.now()),
          userActivationAtCreate: navigator.userActivation?.hasBeenActive ?? null,
          sampleRate: this.sampleRate,
          states: [this.state as string],
          ctx: this as AudioContext,
        };
        w.__audio.contexts.push(record);
        this.addEventListener('statechange', () => record.states.push(this.state));
      }
    }
    window.AudioContext = Recorded;
    const resume = Original.prototype.resume;
    Original.prototype.resume = function (this: AudioContext) {
      w.__audio.resumeCalls += 1;
      const result = resume.call(this);
      result.then(
        () => w.__audio.resumeResults.push('resolved'),
        (error: unknown) =>
          w.__audio.resumeResults.push(`rejected: ${(error as Error | undefined)?.name ?? '?'}`),
      );
      return result;
    };
    // alphaTab creates a new worklet node for every Play and disconnects it on Pause or Stop
    // (AlphaSynthAudioWorkletOutput._stop), so the created count grows by design; what must not grow
    // is the number still connected.
    const Worklet = window.AudioWorkletNode;
    const connected = new Set<AudioNode>();
    (w.__audio as unknown as { connected: () => number }).connected = () => connected.size;
    window.AudioWorkletNode = class extends Worklet {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(context, name, options);
        w.__audio.worklets += 1;
      }
    };
    // Own properties on the worklet prototype: only worklet nodes are tracked.
    const proto = Worklet.prototype as unknown as {
      connect: (...args: unknown[]) => unknown;
      disconnect: (...args: unknown[]) => unknown;
    };
    const connect = proto.connect;
    const disconnect = proto.disconnect;
    proto.connect = function (this: AudioNode, ...args: unknown[]) {
      connected.add(this);
      return connect.apply(this, args);
    };
    proto.disconnect = function (this: AudioNode, ...args: unknown[]) {
      connected.delete(this);
      return disconnect.apply(this, args);
    };
  });
}

/** The recorded audio objects, with each context's current state and latencies. */
const audio = (page: Page) =>
  page.evaluate(() => {
    type Live = Omit<AudioRecord, 'contexts'> & {
      contexts: (AudioRecord['contexts'][number] & { ctx: AudioContext })[];
    };
    const a = (window as unknown as { __audio: Live }).__audio;
    return {
      contexts: a.contexts.map(({ ctx, ...rest }) => ({
        ...rest,
        state: ctx.state,
        baseLatencyMs: Math.round(ctx.baseLatency * 1000 * 10) / 10,
        outputLatencyMs: Math.round((ctx.outputLatency ?? 0) * 1000 * 10) / 10,
      })),
      resumeCalls: a.resumeCalls,
      resumeResults: a.resumeResults,
      worklets: a.worklets,
      connectedWorklets: (a as unknown as { connected: () => number }).connected(),
    };
  });

const status = (page: Page) => page.getByTestId('viewer-status');
const clock = (page: Page) => page.getByTestId('clock-state');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const alert = (page: Page) => page.getByTestId('playback-alert');
const ms = async (page: Page) => Number(await clock(page).getAttribute('data-ms'));

/** The status wording seen after each load (see the RC report: it is not always "ready to play"). */
const wordings: string[] = [];

async function openFile(page: Page, file: string) {
  const name = path.basename(file);
  await page.getByLabel('Score file').setInputFiles(file);
  await expect(status(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(status(page)).toContainText(name);
  await expect(page.getByTestId('track-name').first()).toBeVisible();
  const text = (await status(page).textContent()) ?? '';
  wordings.push(
    text.startsWith(`${name} is ready to play`) ? 'ready to play' : text.replace(name, '<file>'),
  );
}

/** Play until the audio clock runs (positions arrive), checking that no playback Alert shows. */
async function playUntilRunning(page: Page) {
  await button(page, 'Play').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  const start = await ms(page);
  await expect.poll(() => ms(page), { timeout: 10_000 }).toBeGreaterThan(start);
  await expect(alert(page)).toHaveCount(0);
}

function attach(name: string, value: unknown) {
  test
    .info()
    .annotations.push({ type: 'audio-preflight', description: JSON.stringify({ name, value }) });
}

function collectErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/status of 404/.test(message.text()) && message.location().url.endsWith('/favicon.ico'))
      return;
    errors.push(`console: ${message.text()}`);
  });
  return () => errors;
}

test('P1 — audio context lifecycle and the first Play (mx01)', async ({ page }) => {
  const errors = collectErrors(page);
  await instrumentAudio(page);
  await page.goto('/studio/local');
  attach('before any score', await audio(page));
  attach(
    'autoplay policy (if the browser reports one)',
    await page.evaluate(() => {
      const n = navigator as Navigator & { getAutoplayPolicy?: (type: string) => string };
      return typeof n.getAutoplayPolicy === 'function'
        ? n.getAutoplayPolicy('audiocontext')
        : 'not reported';
    }),
  );
  attach(
    'audio outputs listed (labels need a permission; not requested)',
    await page.evaluate(
      async () =>
        (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
          .length,
    ),
  );
  await openFile(page, path.join(MX, 'mx01-notes-rests.musicxml'));
  const atReady = await audio(page);
  attach('ready, before Play', atReady);
  expect(atReady.contexts).toHaveLength(1);
  await playUntilRunning(page);
  const playing = await audio(page);
  attach('playing', playing);
  expect(playing.contexts[0]?.state).toBe('running');
  await button(page, 'Pause').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'paused');
  const paused = await ms(page);
  await expect.poll(() => ms(page)).toBe(paused);
  await playUntilRunning(page);
  await button(page, 'Stop').click();
  await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
  attach('after Stop', { clockMs: await ms(page), audio: await audio(page) });
  expect(errors()).toEqual([]);
});

test('P2 — the pedal fixture plays to its end and stops by itself (piano-grand-staff)', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await instrumentAudio(page);
  await page.goto('/studio/local');
  await openFile(page, path.join(MHD, 'piano-grand-staff.mhd.json'));
  attach('duration shown', await page.getByTestId('duration').textContent());
  attach(
    'import notes',
    (await page.getByTestId('diagnostics').count())
      ? await page.getByTestId('diagnostics').innerText()
      : 'none',
  );
  await playUntilRunning(page);
  await expect(clock(page)).toHaveAttribute('data-state', 'stopped', { timeout: 30_000 });
  await expect(alert(page)).toHaveCount(0);
  attach('after the end', { clockMs: await ms(page), status: await status(page).textContent() });
  expect(errors()).toEqual([]);
});

test('P3 — mixer and master volume while playing (band-repeats, mx09): the clock keeps running, no Alert', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await instrumentAudio(page);
  await page.goto('/studio/local');
  await openFile(page, path.join(MHD, 'band-repeats.mhd.json'));
  attach(
    'band-repeats import notes',
    (await page.getByTestId('diagnostics').count())
      ? await page.getByTestId('diagnostics').innerText()
      : 'none',
  );
  await playUntilRunning(page);
  const drums = page.getByRole('group', { name: 'Drums mixer' });
  await drums.getByRole('button', { name: 'Mute' }).click();
  await expect(drums.getByRole('button', { name: 'Muted' })).toBeVisible();
  const guitar = page.getByRole('group', { name: 'Guitar mixer' });
  await guitar.getByRole('button', { name: 'Solo' }).click();
  await expect(guitar.getByRole('button', { name: 'Solo on' })).toBeVisible();
  await guitar.getByRole('slider', { name: 'Guitar volume' }).fill('20');
  await page.getByTestId('master-volume').fill('0');
  const before = await ms(page);
  await expect.poll(() => ms(page)).toBeGreaterThan(before);
  await page.getByTestId('master-volume').fill('100');
  await expect(alert(page)).toHaveCount(0);
  await expect(clock(page)).toHaveAttribute('data-state', 'playing');
  await button(page, 'Stop').click();

  await openFile(page, path.join(MX, 'mx09-multiple-parts.musicxml'));
  attach(
    'mx09 import notes',
    (await page.getByTestId('diagnostics').count())
      ? await page.getByTestId('diagnostics').innerText()
      : 'none',
  );
  expect(errors()).toEqual([]);
});

test('P4 — repeated Play/Stop and replacements: one AudioContext, no growth, no Alert', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await instrumentAudio(page);
  await page.goto('/studio/local');
  await openFile(page, path.join(MX, 'mx11-percussion.musicxml'));
  for (let i = 0; i < 20; i += 1) {
    await playUntilRunning(page);
    expect((await audio(page)).connectedWorklets).toBe(1);
    await button(page, 'Stop').click();
    await expect(clock(page)).toHaveAttribute('data-state', 'stopped');
    await expect.poll(async () => (await audio(page)).connectedWorklets).toBe(0);
  }
  const afterCycles = await audio(page);
  attach('after 20 Play/Stop cycles', afterCycles);
  const files = [
    path.join(MHD, 'band-repeats.mhd.json'),
    path.join(MX, 'mx09-multiple-parts.musicxml'),
    path.join(MHD, 'piano-grand-staff.mhd.json'),
  ];
  for (let i = 0; i < 10; i += 1) {
    const file = files[i % files.length] ?? files[0];
    if (!file) throw new Error('no file');
    await openFile(page, file);
    await playUntilRunning(page);
    await button(page, 'Stop').click();
  }
  await page.getByLabel('Score file').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-error')).toContainText('The open score was not changed.');
  await playUntilRunning(page);
  await button(page, 'Stop').click();
  const end = await audio(page);
  attach('after 10 replacements, a failed import and Play', end);
  attach('status wording after each load', wordings);
  expect(end.contexts).toHaveLength(1);
  expect(afterCycles.contexts).toHaveLength(1);
  // Created once per Play (by design), connected at most while playing.
  expect(end.connectedWorklets).toBe(0);
  expect(end.worklets).toBe(afterCycles.worklets + 11);
  expect(
    errors().filter((e) => !e.startsWith('console: [AlphaTab][ScoreLoader] Score import failed')),
  ).toEqual([]);
});

test('P5 — a failed import while a score plays: what the transport does (recorded, for checklist A5)', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await instrumentAudio(page);
  await page.goto('/studio/local');
  await openFile(page, path.join(MX, 'mx09-multiple-parts.musicxml'));
  await page.getByTestId('loop-a').fill('1');
  await page.getByTestId('loop-b').fill('1');
  await page.getByTestId('loop-enabled').check();
  await playUntilRunning(page);
  await page.getByLabel('Score file').setInputFiles({
    name: 'broken.gp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a score'),
  });
  await expect(page.getByTestId('viewer-error')).toContainText('The open score was not changed.');
  const state = await clock(page).getAttribute('data-state');
  const at = await ms(page);
  await frames(page, 30);
  attach('after the failed import', {
    clockState: state,
    clockAdvancing: (await ms(page)) !== at,
    status: await status(page).textContent(),
    connectedWorklets: (await audio(page)).connectedWorklets,
  });
  expect(
    errors().filter((e) => !e.startsWith('console: [AlphaTab][ScoreLoader] Score import failed')),
  ).toEqual([]);
});

/** Resolves after `count` animation frames. */
async function frames(page: Page, count: number) {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    count,
  );
}
