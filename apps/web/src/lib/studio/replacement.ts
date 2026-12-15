// Ownership of score replacement in `/studio/local` (MUSIC_ENGINE.md §3.4b *Studio*): the
// concurrency policy for opening files, creating compositions and the benchmark bridge. Pure (no
// React, no player); the viewer asks it what each step may do. Tested in `replacement.test.ts`.
//
// Policy: **latest request wins, with one committed fallback.**
// - Every replacement attempt (a file, a new composition, a benchmark document) takes a new
//   generation. Only the newest generation may change the document, the player or the UI; an older
//   attempt that resumes after an `await` finds itself stale and stops without touching anything.
// - The *committed* score is the last document that became ready (by a load or a restore). While
//   the player still holds it ("clean"), a failure before the player is touched changes nothing.
// - The first attempt that hands a document to the player captures the committed score's session
//   as the *fallback* and marks the player dirty. Later attempts — newer files arriving while one is
//   loading, or during a restore — inherit that fallback instead of capturing again, because the
//   player no longer shows the committed score.
// - An attempt that fails while the player is dirty restores the fallback (a real reload). If there
//   is no fallback (nothing was committed) or the restore fails too, nothing is committed: the
//   Studio shows the failed state and hides whatever the player rendered.
// - Success commits exactly once: the newest attempt's document becomes the committed score and the
//   fallback is dropped.

export type Ticket = { readonly generation: number };

/** What a failed attempt must do. */
export type FailureAction<S> =
  /** The player still shows the committed score: report the error, change nothing else. */
  | { kind: 'keep' }
  /** The player was touched: reload the committed score from this session. */
  | { kind: 'restore'; fallback: S }
  /** Nothing committed to return to: the failed state, the player's content hidden. */
  | { kind: 'fail' };

export type ReplacementCoordinator<S> = {
  /** Starts an attempt; every older attempt becomes stale. */
  begin(): Ticket;
  /** True while `ticket` is the newest attempt. */
  isCurrent(ticket: Ticket): boolean;
  /** True when a committed score is shown and the player still holds it. */
  readonly clean: boolean;
  /** True when a committed score exists (possibly not in the player right now). */
  readonly hasCommitted: boolean;
  /**
   * Called right before the attempt hands a document to the player: captures the fallback from
   * the committed score if the player is still clean (`capture` is called at most once), then marks
   * the player dirty. Returns false (and does nothing) when the ticket is stale.
   */
  beforePlayerLoad(ticket: Ticket, capture: () => S | null): boolean;
  /** What a failed current attempt does; stale attempts get null and must stop. */
  onFailure(ticket: Ticket): FailureAction<S> | null;
  /** The attempt's document is ready: it becomes the committed score. False when stale. */
  commit(ticket: Ticket): boolean;
  /** The fallback was reloaded: it is the committed score again. False when stale. */
  restored(ticket: Ticket): boolean;
  /** Nothing could be committed (no fallback, or its reload failed). False when stale. */
  lost(ticket: Ticket): boolean;
  /**
   * The viewer unmounts: every pending attempt becomes stale. Not permanent (React StrictMode runs
   * the cleanup once and mounts again in development); later attempts work as usual.
   */
  invalidateAll(): void;
};

export function createReplacementCoordinator<S>(): ReplacementCoordinator<S> {
  let generation = 0;
  let committed = false;
  let dirty = false;
  let fallback: S | null = null;
  const isCurrent = (ticket: Ticket) => ticket.generation === generation;
  return {
    begin() {
      generation++;
      return { generation };
    },
    isCurrent,
    get clean() {
      return committed && !dirty;
    },
    get hasCommitted() {
      return committed;
    },
    beforePlayerLoad(ticket, capture) {
      if (!isCurrent(ticket)) return false;
      if (committed && !dirty) fallback = capture();
      dirty = true;
      return true;
    },
    onFailure(ticket) {
      if (!isCurrent(ticket)) return null;
      if (committed && !dirty) return { kind: 'keep' };
      if (dirty && fallback !== null) return { kind: 'restore', fallback };
      return { kind: 'fail' };
    },
    commit(ticket) {
      if (!isCurrent(ticket)) return false;
      committed = true;
      dirty = false;
      fallback = null;
      return true;
    },
    restored(ticket) {
      if (!isCurrent(ticket)) return false;
      committed = true;
      dirty = false;
      fallback = null;
      return true;
    },
    lost(ticket) {
      if (!isCurrent(ticket)) return false;
      committed = false;
      fallback = null;
      return true;
    },
    invalidateAll() {
      generation++;
    },
  };
}
