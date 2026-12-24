// Dataset recomputation for the recalc graph (MAIN_PLAN #1 / LIBRARY_WORKBOOK_UX_PLAN
// PR K K5c/K5d) — the "corrections/derived-worksheet" half of `recalcNow`.
//
// Split out of useApp.ts under the store-size ratchet (mirrors
// store/recalcFits.ts's own split, for the same reason): this is the ONE
// place a stale dataset is actually re-derived, so its two invariants live
// beside it rather than inline in the composed store.
//
// 1. ORDER INDEPENDENCE (LIBRARY_WORKBOOK_UX_PLAN "recalculation ...
//    order independence"): `staleDatasets` is an APPEND-order list
//    (lib/recalc.ts's `markStale`), not a topological one — two separate
//    `touchDataset` gestures (e.g. an edit on B directly, then an edit on A
//    upstream of B) can leave a downstream id sitting BEFORE its own
//    upstream in the array. Sort into true dependency order
//    (`sortForRecalc`) before walking it, so a chain always rebuilds
//    upstream-first regardless of which gesture happened to append which id
//    when.
// 2. AUDITABILITY ("never hide ... a stale/failed state"): `applyCorrections`
//    NEVER throws — its failure paths (a write-time cycle rejection, an API
//    error) are caught INSIDE it and
//    surfaced as a `false` return + `setStatus`, never a rejected promise
//    (see store/corrections.ts). A bare `try/await/catch` around that call
//    can therefore never see the failure: it would clear `id` from
//    `staleDatasets` unconditionally after every await, regardless of
//    whether the correction actually re-derived the data — a refused/failed
//    recalc would silently go "clean" while the dataset kept serving its
//    stale value as if it were current. Check the boolean instead; only a
//    genuine success clears the stale mark.
//
//    REVIEW ROUND correction: this list used to include "a deleted background
//    reference", and that was WRONG — a dangling `bgRef` does not return
//    `false` at all. `resolveDataset` yields undefined, so the correction
//    re-runs WITHOUT the background subtraction, `bgRef` is written back as
//    undefined, and it returns `true` (`store/corrections.ts:149-151,189`).
//    That is a real hidden correction, and the boolean check here cannot see
//    it — it is fixed at its own layer, in `applyCorrections`, which now says
//    so via `setStatus`. Cite only what a mechanism actually covers.

import { columnRemovalRefsPatch } from "./columnRemovalRefs";
import { committedOutputIds } from "../lib/committedOutputGraph";
import { withRecomputedFormulas } from "./computedColumns";
import { baseColumns } from "../lib/formula";
import { formulaExtension } from "../lib/formulaExt";
import { recompute } from "./recompute";
import { sheetIdsRead } from "../lib/sheetBindings";
import { recomputeDerivedSheet } from "./derivedWorksheets";
import { rowsChangedGuard } from "./corrections";
import { plural } from "../lib/plural";
import { settleFitMarks } from "./fitStaleSettle";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { downstreamOf, markStale } from "../lib/recalc";
import { sortForRecalc } from "../lib/recalcOrder";
import { rowStateIdentity } from "../lib/rowstate";
import { beginPassWrite, endPassWrite, queueUserTouch } from "./recalcPassState";
import type { Dataset } from "../lib/types";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

const message = (e: unknown): string => (e instanceof Error ? e.message : "error");

/** The dataset `d` depends on, directly, that failed to re-derive this pass
 *  (null when none did). Only the direct edges are checked because
 *  `sortForRecalc` guarantees an upstream-first walk: a failure two hops up
 *  has already propagated into `failed` via the intermediate node by the
 *  time we reach `d`. */
function failedUpstream(
  d: Pick<Dataset, "bgRef" | "derivedFrom" | "analysisRecipe">,
  failed: { has: (id: string) => boolean },
): string | null {
  if (d.bgRef != null && failed.has(d.bgRef.datasetId)) return d.bgRef.datasetId;
  if (d.derivedFrom != null && failed.has(d.derivedFrom.datasetId)) return d.derivedFrom.datasetId;
  const secondaryId = d.analysisRecipe?.kind === "spectral"
    ? d.analysisRecipe.secondarySource?.datasetId
    : undefined;
  if (secondaryId && failed.has(secondaryId)) return secondaryId;
  return null;
}

/** Commit one derived worksheet's recompute and clear its stale mark — shared
 *  by the stale walk below and a single analysis result's Recalculate
 *  (store/analysisResultActions.ts), so the two cannot drift. */
export function commitDerivedRecompute(
  set: SliceSet,
  get: SliceGet,
  d: Dataset,
  updated: Dataset,
  shift: Awaited<ReturnType<typeof recomputeDerivedSheet>>["shift"],
): void {
  const id = d.id;
  // #50/#53 guard (P1-2 review fix): a row-count-changing recompute
  // invalidates excludedRows + the four overlays — the SAME shared
  // helper applyCorrections uses, so the two call sites can't drift.
  const rowsChanged = updated.data.time.length !== d.data.time.length;
  let statusMsg: string | undefined;
  set((s) => {
    const guard = rowsChangedGuard(s, id, rowsChanged, d.excludedRows);
    statusMsg = guard.statusMessage;
    const datasets = s.datasets.map((x) => (x.id === id ? { ...updated, ...guard.datasetPatch } : x));
    return {
      datasets,
      staleDatasets: s.staleDatasets.filter((x) => x !== id),
      ...guard.statePatch,
      // The source lost or gained a column, so this sheet did too: every
      // window, figure and saved spec on the sheet follows the shift.
      ...(shift !== null && columnRemovalRefsPatch(s, id, shift, datasets)),
    };
  });
  if (rowsChanged) void runLazy("Updating named ranges…", () => import("./rowRangeShift")).then((m) => m.markRowsReplaced(id, true), onLoadFailure); // named ranges on the sheet: their row positions no longer apply
  if (statusMsg) get().setStatus(statusMsg);
}

/** Re-derive every stale dataset (bgRef corrections + derived-worksheet
 *  pipelines), clearing each from `staleDatasets` only on a genuine success.
 *  Called ONLY from useApp.ts's `recalcNow`, BEFORE `recomputeStaleFits` —
 *  corrections change the data fits consume, so datasets settle first.
 *  A pass with any failure ends with ONE status naming how many settled and
 *  which datasets did not, and why (store/reimportAllRun.ts's summary shape)
 *  — the per-dataset messages a walk emits overwrite each other, so a pass
 *  that re-derived two and refused one used to read like it refused all. */
export async function recomputeStaleDatasets(set: SliceSet, get: SliceGet): Promise<void> {
  // Ids that FAILED to re-derive in this pass, with why. Anything downstream
  // of one is left stale too — see `failedUpstream` below.
  const failed = new Map<string, string>();
  // Ids whose write a newer corrections request took over: not failures, but
  // they and everything downstream keep their stale mark for the next pass.
  const superseded = new Set<string>();
  const nameOf = (id: string): string => get().datasets.find((x) => x.id === id)?.name ?? id;
  // Lane RL: a committed analysis output has no recipe to replay; it STAYS
  // stale until its tool runs again (lib/committedOutputGraph.ts). Never
  // "clear" it here as if it had been recalculated. Lane IR: a `derivedFrom`
  // link on one (Curie–Weiss keeps it as provenance) is NOT a replayable
  // pipeline: re-deriving it overwrote the fitted table with the source's own
  // columns. Only corrections applied to the output itself re-run, and the
  // output stays stale afterwards (they cannot bring it up to date with a
  // changed source).
  const held = committedOutputIds(get().analysisResults);
  // A Combine scans output is the exception: its recipe is recorded, so it is re-run in place (store/recalcCombine.ts).
  if (get().analysisResults.some((r) => r.producer.id === "transform-combine")) {
    const cs = await import("./recalcCombine");
    for (const r of cs.staleCombineResults(get().analysisResults, get().staleDatasets)) {
      const out = r.outputs[0].datasetId;
      try {
        await cs.recalcCombineOutput(get, r);
        set((st) => ({ staleDatasets: st.staleDatasets.filter((x) => x !== out) }));
      } catch (e) {
        failed.set(out, `combine scans recalculation failed: ${message(e)}`);
      }
    }
  }
  const recomputable = get().staleDatasets.filter((id) => {
    const d = held.has(id) ? get().datasets.find((x) => x.id === id) : undefined;
    return !d || (!d.derivedFrom && !!d.corrections);
  });
  const order = sortForRecalc(get().datasets, recomputable);
  for (const id of order) {
    const d = get().datasets.find((x) => x.id === id);
    // REVIEW ROUND: clearing only the FAILING id was not enough — the same bug
    // this function exists to fix simply moved one hop downstream. With a->b->c,
    // if b fails, b correctly stays stale, but c was still recomputed from b's
    // now-stale `.data` and then marked clean: no stale dot, holding numbers
    // derived from data that no longer exists. Because `sortForRecalc` walks
    // upstream-first, every upstream of `id` has already been attempted by the
    // time we get here, so one membership test is enough — no second pass.
    const source = d ? failedUpstream(d, failed) : null;
    if (source) {
      failed.set(id, `its source ${nameOf(source)} failed`);
      continue; // stays stale, and so does anything downstream of IT
    }
    if (d && failedUpstream(d, superseded)) {
      superseded.add(id);
      continue;
    }
    // A derived worksheet (K2) recomputes through its OWN pipeline-against-
    // source executor, never the plain bgRef/corrections path below —
    // checked FIRST since a derived sheet also carries `.corrections`/`.raw`
    // (its pipeline recipe + a cache of the SOURCE's data), which would
    // otherwise match the generic branch and silently re-run against its
    // own stale cache instead of the source's current data.
    if (d?.derivedFrom) {
      try {
        const { sheet: updated, shift } = await recomputeDerivedSheet(get, d);
        commitDerivedRecompute(set, get, d, updated, shift);
      } catch (e) {
        failed.set(id, `derived worksheet recompute failed: ${message(e)}`); /* stays stale, and so does anything downstream */
      }
    } else if (d?.corrections && d.raw) {
      // REVIEW ROUND: the per-item try/catch was dropped when this moved out of
      // useApp.ts. `applyCorrections` does not throw TODAY, but its own
      // `refuseDerived` guard sits outside its internal try, so a future throw
      // would abort the whole remaining loop, skip `recomputeStaleFits`
      // entirely, and surface as an unhandled rejection from auto mode's
      // `void recalcNow()`. One dataset failing must not silently cancel
      // everyone else's recalculation.
      // `applyCorrections` explains its own refusal through `setStatus`; that
      // text is the reason the summary carries (never a status it did NOT set).
      const before = get().status;
      beginPassWrite(id); // its own touchDataset(id) is the pass's, not the user's
      const viewBefore = rowStateIdentity(d);
      try {
        const outcome = await get().applyCorrections(id, d.corrections, d.bgRef);
        if (outcome) {
          if (!held.has(id)) set((s) => ({ staleDatasets: s.staleDatasets.filter((x) => x !== id) }));
          continue;
        }
        if (outcome === null) {
          superseded.add(id);
          continue;
        }
        failed.set(id, get().status === before ? "correction refused" : get().status); /* stays stale */
      } catch (e) {
        failed.set(id, `recalculation failed: ${message(e)}`);
      } finally {
        endPassWrite(id);
        // The newer request's write was the user's: replay it so its downstream is re-marked.
        if (superseded.has(id)) queueUserTouch(id);
        // The correction never edits exclusions or the filter, so a moved view (an
        // exclusion made while it ran) was the user's: replay it after the pass.
        const now = rowStateIdentity(get().datasets.find((x) => x.id === id));
        if (now[0] !== viewBefore[0] || now[1] !== viewBefore[1]) queueUserTouch(id); // [excluded, filter]
      }
    } else {
      // Worksheet audit #17: a worksheet whose formulas read ANOTHER
      // worksheet (`sheet("Name", A)`) re-evaluates them against its current
      // contents; anything else stale here has nothing of its own to re-run.
      const readsSheets = d?.formulas?.some((f) => sheetIdsRead(f).length > 0) || (d?.colFormulas && formulaExtension()?.cellSheetsRead(d).length);
      set((s) => ({
        staleDatasets: s.staleDatasets.filter((x) => x !== id),
        ...(readsSheets ? {
          datasets: s.datasets.map((x) => (x.id !== id ? x : x.colFormulas ? recompute(x) : x.formulas ? { ...x, ...withRecomputedFormulas(baseColumns(x.data, x.formulas.length), x.formulas) } : x)), // cell formulas read other worksheets too
        } : {}),
      }));
    }
  }
  // A re-derived sheet's fit was marked by the edit that reached its source. Its rows are rebuilt now: when they give the fit
  // the very numbers it read before, the mark comes off (a refit would only reproduce the saved result); otherwise it stays
  // and the fit pass below refits it.
  for (const id of order) if (!failed.has(id) && !superseded.has(id) && get().staleFits.includes(id)) settleFitMarks(id);
  if (failed.size > 0) {
    const n = order.length;
    const why = [...failed].map(([id, reason]) => `${nameOf(id)}: ${reason}`).join("; ");
    get().setStatus(`recalculated ${n - failed.size - superseded.size} of ${n} dataset${plural(n)} — ${why}`, "danger");
  }
}

/** Mark every node downstream of every dataset stale — how "Recalculate now"
 *  works in mode None ("off"), which tracks no staleness (worksheet audit
 *  #22). Lives in this lazy module with the pass it feeds. */
export function markEverythingStale(set: SliceSet, get: SliceGet): void {
  get().setStatus("recalculating every derived worksheet and fit (mode None tracks no changes)");
  const s = get();
  let staleDatasets = s.staleDatasets;
  let staleFits = s.staleFits;
  for (const d of s.datasets) {
    const down = downstreamOf(s.datasets, d.id);
    staleDatasets = markStale(staleDatasets, down.datasets);
    staleFits = markStale(staleFits, down.fits);
  }
  if (staleDatasets !== s.staleDatasets || staleFits !== s.staleFits) set({ staleDatasets, staleFits });
}
