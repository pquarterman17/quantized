// Async preflight for applying an imported Origin figure (#48). Keeps lazy
// source resolution and latest-request-wins coordination out of useApp.ts.

import { askConfirm } from "../components/overlays/ConfirmDialog";
import { plural } from "../lib/plural";
import { figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { beginOriginApplyDeferred, endOriginApplyDeferred, originApplyDeferred } from "./originApplyDeferred";
import { excludedSet } from "../lib/rowstate";
import type { Dataset } from "../lib/types";
import type { AppState } from "./useApp";
import { toast } from "./toasts";

type GetApp = () => AppState;
type ApplyOpts = { newWindow?: boolean; keepOwn?: boolean; discardConfirmed?: boolean };

let applySeq = 0;
export { originApplyDeferred }; // the count lives in ./originApplyDeferred (the Stage's sign reads it without this module)

/** Return true when application was deferred for lazy source resolution.
 *
 * Every invocation advances the sequence, including an already-resolved
 * synchronous apply. A slow older fetch can therefore never overwrite the
 * newer graph the user selected. */
export function deferOriginFigureApply(
  get: GetApp,
  id: string,
  sourceIds: string[],
  opts?: ApplyOpts,
): boolean {
  const requestSeq = ++applySeq;
  const pendingIds = sourceIds.filter(
    (sourceId) => get().datasets.find((d) => d.id === sourceId)?.pending != null,
  );
  if (pendingIds.length === 0) return false;

  const loadingMsg = `loading ${pendingIds.length} Origin source book${plural(pendingIds.length)}…`;
  get().setStatus(loadingMsg);
  // Replace OUR loading message only — if anything else has since written the
  // status line, leave it alone.
  const settle = (done: string): void => {
    if (get().status === loadingMsg) get().setStatus(done);
  };
  beginOriginApplyDeferred();
  void get()
    .resolveDatasets(pendingIds)
    .then(() => {
      if (applySeq !== requestSeq) return settle("Origin source books loaded");
      // Re-enter after every source swap lands. The second pass sees no
      // pending ids and executes useApp's existing synchronous apply path.
      get().applyOriginFigure(id, opts);
      settle(`loaded ${pendingIds.length} Origin source book${plural(pendingIds.length)}`);
    })
    .catch((error: unknown) => {
      if (applySeq !== requestSeq) return settle("Origin source book load cancelled");
      const message = error instanceof Error ? error.message : "source book fetch failed";
      get().setStatus(`couldn't apply Origin figure — ${message}`, "danger");
      toast(`couldn't apply Origin figure — ${message}`, "danger");
    })
    .finally(endOriginApplyDeferred);
  return true;
}

/** Defer application until the lazily-chunked apply half of the figure library
 *  is loaded (bundle headroom slice 1, `plans/BUNDLE_HEADROOM.md`).
 *
 *  `useApp.applyOriginFigure` calls this only when `originApplyLibs()` is
 *  still null — i.e. at most once per session, on the first figure applied.
 *  The chunk load then re-enters the action, which finds the modules cached
 *  and runs its whole synchronous body, so the apply produces exactly one
 *  history/macro entry either way.
 *
 *  Shares `applySeq` with the two preflights above for the same
 *  latest-request-wins reason: applying a DIFFERENT figure while the chunk is
 *  in flight bumps the counter, and the stale completion is dropped instead of
 *  landing on top of the newer apply. A failed chunk fetch reports and stops —
 *  `loadOriginApplyLibs` does not cache the failure, so the next apply
 *  retries. */
export function deferOriginApplyLibs(get: GetApp, id: string, opts?: ApplyOpts): void {
  const requestSeq = ++applySeq;
  beginOriginApplyDeferred();
  void loadOriginApplyLibs()
    .then(() => {
      if (applySeq !== requestSeq) return;
      get().applyOriginFigure(id, opts);
    })
    .catch((error: unknown) => {
      if (applySeq !== requestSeq) return;
      const message = error instanceof Error ? error.message : "figure tools failed to load";
      get().setStatus(`couldn't apply Origin figure — ${message}`, "danger");
      toast(`couldn't apply Origin figure — ${message}`, "danger");
    })
    .finally(endOriginApplyDeferred);
}

/** Human-readable list of the user edits `originOverlayDataset` would drop on
 *  a rebuild, or null when the existing overlay carries none. Mirrors exactly
 *  the fields that function does NOT carry forward (it only preserves id/
 *  name/data plus notes/tags/group/folderId/order) — corrections (folded
 *  bgRef counts as the same edit), worksheet formulas, the row filter,
 *  excluded rows, and a recorded fit. `raw`/`channelRoles`/`channelTypes`/
 *  `pending`/`source` are also dropped but are bookkeeping, not user work,
 *  so they're not called out here. */
function discardedEdits(d: Dataset): string[] | null {
  const parts: string[] = [];
  if (d.corrections || d.bgRef) parts.push("corrections");
  if (d.formulas?.length) {
    parts.push(`${d.formulas.length} formula${plural(d.formulas.length)}`);
  }
  if (d.filter?.length) parts.push("row filter");
  // the rows the build itself took over from the source books are no edit of the overlay
  const built = excludedSet({ excludedRows: d.data.metadata?.origin_overlay_excluded as number[] | undefined });
  const now = excludedSet(d); // via rowstate, guard #50
  if (now.size !== built.size || [...now].some((r) => !built.has(r))) parts.push("excluded rows");
  if (d.fitSpec) parts.push("fit");
  return parts.length > 0 ? parts : null;
}

/** Gate item #57: re-applying a figure that already has a materialized
 *  overlay rebuilds it from source (see originOverlayDataset), silently
 *  discarding any row/column-indexed edits on the existing dataset. Ask
 *  first when there is something to lose; a first-ever apply or a re-apply
 *  of an edit-free overlay stays silent.
 *
 *  Runs BEFORE deferOriginFigureApply: the edit check needs no source
 *  resolution, so confirming first is both correct (a cancelled re-apply
 *  never starts a book fetch) and cheaper.
 *
 *  Sequence counter: this shares `applySeq` with deferOriginFigureApply so a
 *  pending confirm participates in the same latest-request-wins ordering —
 *  applying a DIFFERENT figure (or the same one again) while this dialog is
 *  open bumps `applySeq` again (via this function or deferOriginFigureApply,
 *  whichever the newer call reaches), so an eventual "confirm" on the stale
 *  dialog is detected as superseded and silently does nothing instead of
 *  clobbering the newer apply.
 *
 *  Returns true when a confirm was launched (the apply, if any, happens
 *  later via the `discardConfirmed` re-entry); false to proceed synchronously
 *  right now. */
export function confirmOriginReapplyDiscard(
  get: GetApp,
  entry: OriginFigureEntry,
  id: string,
  opts?: ApplyOpts,
): boolean {
  if (opts?.discardConfirmed) return false;
  const all = get().originFigures;
  const familyIds = new Set(figureLayerFamily(entry, all).map((member) => member.id));
  // B1: a window of stacked cross-book layers rebuilds EVERY layer's own
  // overlay (`origin_overlay_panel`, store/originApplyPanels.ts), not only the
  // clicked one's, so an edit on any of them is about to be lost too; one
  // sheet shared by several layers (store/originApplyRun.ts) carries the same
  // mark, being rebuilt from the row of each of them. A plain
  // clicked-layer overlay of a sibling layer is not rebuilt and never counts.
  const rebuilt = get().datasets.filter((d) => {
    const metadata = d.data.metadata ?? {};
    const sourceId = String(metadata.origin_overlay_source ?? "");
    const refreshedBy = metadata.origin_overlay_entry;
    return familyIds.has(sourceId) && (
      refreshedBy === entry.id
      || (refreshedBy == null && sourceId === entry.id)
      || metadata.origin_overlay_panel === true
    );
  });
  let existing: Dataset | undefined;
  let edits: string[] | null = null;
  for (const d of rebuilt) {
    edits = discardedEdits(d);
    if (edits) {
      existing = d;
      break;
    }
  }
  if (!existing || !edits) return false;

  const requestSeq = ++applySeq;
  void askConfirm(
    "Re-apply Origin figure?",
    `"${existing.name}" has user edits that will be discarded: ${edits.join(", ")}.`,
    "Re-apply",
    true,
  ).then((ok) => {
    if (!ok || applySeq !== requestSeq) return;
    get().applyOriginFigure(id, { ...opts, discardConfirmed: true });
  });
  return true;
}
