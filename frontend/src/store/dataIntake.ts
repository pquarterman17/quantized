// Sprint Day-0 ratchet pre-bank (2026-08-17): this module exists to bank
// store/useApp.ts headroom AHEAD of the sprint, not because a feature paid
// for it. The #152/#153 merge landed useApp.ts 2 lines over its
// architecture.test.ts STORE_PINS pin (the ratchet sums line deltas across
// branches, so two lanes each adding a few lines can collide at merge even
// though neither alone crossed the ceiling) — lib/bookData.ts's
// `installBookData` extraction was that incident's fix. With seven lanes
// landing store-slice registrations in parallel this week, one lane hitting
// the same collision is likely, so this extraction moves a second, larger
// slice out pre-emptively: same "extract a slice, never raise the pin"
// answer, done before the pin is threatened instead of after.
//
// The two actions below are independent — grouped here for the banking, not
// because they share domain logic — but each is genuinely self-contained
// (no state of its own, no closures over anything but shared `datasets`),
// the same shape store/cellEdit.ts and store/datasetMeta.ts already are:
//   - pasteDataFromClipboard (gap #47): imports the OS clipboard's text
//     through the same guess/parse engine the import wizard uses.
//   - ensureBookData / resolvePendingDatasets / resolveDataset /
//     resolveDatasets (ORIGIN_FILE_DECODE_PLAN #38): the resolve* family
//     around lib/bookData.ts's single-flight `installBookData`, covering
//     every caller shape (fire-and-forget UI trigger, await-one, await-many,
//     await-all-pending-before-save).

import { clipboardHere } from "../lib/focusedDoc";
import { installBookData, takeBookInstall } from "../lib/bookData";
import type { BookSource, Dataset } from "../lib/types";
import { toast } from "./toasts";
import { announceBookFailure } from "./pendingEdit";
import { beginOp, endOp, updateOp } from "./pendingOps";
import type { AppState } from "./useApp";

export interface DataIntakeSlice {
  // Lazy per-book import (ORIGIN_FILE_DECODE_PLAN #38): fire-and-forget fetch
  // of a pending dataset's full data (no-op if it isn't pending, or a fetch
  // for it is already in flight — single-flight, see `installBookData`).
  // Swaps `data` to the fetched full DataStruct and clears `pending` on
  // success; toasts and leaves `pending` set on failure (so the next call —
  // e.g. the user retrying, or simply re-activating the dataset — retries).
  // Call this from any view that's about to READ a dataset's `.data` for
  // real (not just list it): setActive, a plot window binding, a multi-panel
  // cell, the worksheet.
  ensureBookData: (id: string) => void;
  // Awaited version for a caller that needs every pending dataset FULLY
  // resolved before proceeding — the "Save workspace (.dwk)…" command, so an
  // exported .dwk is always self-contained (never references a book by a
  // path/token that may not exist on another machine or after a restart).
  // Rejects if any fetch fails (the caller should abort the save and toast).
  resolvePendingDatasets: (onProgress?: (done: number, total: number) => void) => Promise<void>;
  // Resolve ONE dataset's full data if it's still a lazy-book preview (#38's
  // deferred edge: a compute or export entry point must never silently run
  // on the small preview). No-op — resolves immediately with the dataset
  // as-is — when it isn't pending (or doesn't exist, returning undefined).
  // Toasts only if the fetch is still running past a short grace period (the
  // common cached-parse case resolves in ~20ms, not worth interrupting for).
  // Rejects on fetch failure so the caller's existing error handling (every
  // compute/export entry already has a catch → setError/toast) aborts the
  // operation instead of falling through to the preview.
  resolveDataset: (id: string) => Promise<Dataset | undefined>;
  // Bounded-concurrency batch version of resolveDataset — batch export/
  // folder ops/macro replay can touch dozens of never-activated datasets at
  // once; this caps simultaneous fetches rather than firing them all. Missing
  // ids are silently dropped from the result; a fetch failure rejects (same
  // "abort, don't proceed on a preview" contract as resolveDataset).
  resolveDatasets: (ids: string[]) => Promise<Dataset[]>;
  // Import the OS clipboard's text (gap #47) through the same guess/parse text
  // engine that backs the import wizard, so a pasted Excel/Origin selection or
  // any tab/comma/semicolon/whitespace table (with or without a header row)
  // lands as a correctly-parsed dataset — never a second parser.
  pasteDataFromClipboard: () => Promise<void>;
}

/** The load failure last announced for each pending dataset OBJECT, so a view's
 *  re-kick that fails the same way stays quiet (see `ensureBookData`). Weak:
 *  a replaced dataset takes its entry with it. */
const quietFailures = new WeakMap<Dataset, string>();

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export function createDataIntakeSlice(set: SliceSet, get: SliceGet): DataIntakeSlice {
  /** `installBookData`, plus: a book ARRIVING closes any open coalescing run.
   *
   *  Group S review finding 8. The arrival replaces `.data` and wipes
   *  `excludedRows`/`filter` (the preview's row indices mean nothing against the
   *  real rows) and records NO history — so any undo entry taken before it
   *  reverts the arrival. That hazard predates coalescing, but coalescing widens
   *  it: without this, a filter edit after the arrival folds into the run's
   *  entry, whose snapshot still has this dataset `pending` with a decimated
   *  preview, and that stale snapshot stays the Ctrl+Z target indefinitely
   *  instead of being buried by the next fresh one.
   *
   *  Closing the run means the next filter edit pushes a snapshot that includes
   *  the arrived book, which is the behaviour plain `recordHistory` had. */
  const install = (id: string, source: BookSource): Promise<boolean> =>
    installBookData(set, id, source)
      .then((installed) => {
        if (installed) recheckAfterInstall(id);
        return installed;
      })
      .finally(() => get().endHistoryRun());

  /** Lane LZ: re-check what was judged while the book was a preview (see
   *  ./lazyInstallFreshness). Idempotent, so every caller sharing the one fetch
   *  may run it. If the chunk cannot load, mark everything downstream (fail closed). */
  const recheckAfterInstall = (id: string): void => {
    const info = takeBookInstall(id); // once per install, whichever caller asks first
    if (!info) return;
    const dropped = info.droppedExclusions;
    if (!dropped && !get().analysisResults.some((r) => r.sources.some((ref) => ref.datasetId === id))) return;
    void import("./lazyInstallFreshness").then(
      (m) => m.recheckAfterBookInstall(get, set, id, dropped),
      () => { if (get().recalcMode !== "off") get().touchDataset(id); },
    );
  };

  /** One book's full data. `quiet`: the caller shows a count, so no 400 ms toast. */
  const resolveOne = async (id: string, quiet: boolean): Promise<Dataset | undefined> => {
    const ds = get().datasets.find((d) => d.id === id);
    if (!ds?.pending) return ds;
    // Slow-path notice only — a toast on every activation would be noise
    // since the common cached-parse fetch resolves in ~20ms.
    const timer = quiet ? undefined : setTimeout(() => {
      toast(`fetching full data for "${ds.name}"…`);
    }, 400);
    try {
      const installed = await install(id, ds.pending);
      if (!installed) return undefined;
    } finally {
      clearTimeout(timer);
    }
    return get().datasets.find((d) => d.id === id);
  };

  return {
    ensureBookData: (id) => {
      const ds = get().datasets.find((d) => d.id === id);
      if (!ds?.pending) return;
      // BUG-009: offers Re-import (the recovery for a moved source or an
      // expired upload), once per failed fetch — an action queued on the same
      // single-flight fetch toasts through the same dedupe, not a second time.
      // And only when the failure is new for this DATASET OBJECT: views re-kick
      // this whenever `datasets` changes (WindowCanvas, the multi-panel stage),
      // so a dead book bound to a window re-failed — and re-toasted — on every
      // edit anywhere in the project. A failure writes nothing, so the object
      // survives those re-kicks; a reopened project, a relink or a reimport is a
      // new object and is announced again. An action on it reports every time.
      install(id, ds.pending).catch((e: unknown) => {
        const reason = e instanceof Error ? e.message : String(e);
        if (quietFailures.get(ds) === reason) return;
        quietFailures.set(ds, reason);
        announceBookFailure(get, ds, `couldn't load full data for "${ds.name}" — ${reason}`, e);
      });
    },
    resolvePendingDatasets: async (onProgress) => {
      const pending = get().datasets.filter((d) => d.pending);
      let done = 0;
      await Promise.all(
        pending.map((d) => install(d.id, d.pending!).then((r) => (onProgress?.(++done, pending.length), r))),
      );
    },
    resolveDataset: (id) => resolveOne(id, false),
    resolveDatasets: async (ids) => {
      const CONCURRENCY = 6;
      const results: (Dataset | undefined)[] = new Array(ids.length);
      let cursor = 0;
      // Several previews to load: ONE StatusBar entry with a "k/N" count replaces a
      // "fetching full data" toast per book (a single book keeps the toast).
      const total = new Set(ids.filter((id) => get().datasets.find((d) => d.id === id)?.pending)).size;
      const opId = total > 1 ? beginOp(`Loading full data 0/${total}`) : undefined;
      let loaded = 0;
      const worker = async (): Promise<void> => {
        for (;;) {
          const i = cursor++;
          if (i >= ids.length) return;
          const was = !!get().datasets.find((d) => d.id === ids[i])?.pending;
          results[i] = await resolveOne(ids[i], opId !== undefined);
          if (opId !== undefined && was) updateOp(opId, `Loading full data ${Math.min(++loaded, total)}/${total}`);
        }
      };
      try {
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker));
      } finally {
        if (opId !== undefined) endOp(opId);
      }
      return results.filter((d): d is Dataset => d != null);
    },
    pasteDataFromClipboard: async () => {
      let text: string;
      try {
        text = await clipboardHere().readText();
      } catch {
        const msg = "clipboard read failed — check browser permissions";
        get().setStatus(msg);
        toast(msg, "danger");
        return;
      }
      if (!text.trim()) {
        const msg = "clipboard is empty";
        get().setStatus(msg);
        toast(msg, "danger");
        return;
      }
      get().setStatus("parsing pasted data…");
      // The parse-and-commit half loads here, after the clipboard read
      // (bundle diet slice 30, plans/BUNDLE_HEADROOM.md): the read stays in
      // the gesture's own task. A chunk that will not load adds nothing.
      let run: typeof import("./pasteDataRun");
      try {
        run = await import("./pasteDataRun");
      } catch (e) {
        const msg = `Paste failed to load: ${e instanceof Error ? e.message : "error"} — nothing was added`;
        get().setStatus(msg);
        toast(msg, "danger");
        return;
      }
      await run.pasteDataRun(text, set, get);
    },
  };
}
