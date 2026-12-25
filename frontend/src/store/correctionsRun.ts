// The `applyCorrections` and `applyCorrectionsToMany` bodies, moved verbatim
// out of store/corrections.ts (bundle diet slice 21, plans/BUNDLE_HEADROOM.md).
// Both actions were already async and awaited before touching state, so the
// slice loads this module first and then runs it: what they compute is
// unchanged. The slice keeps their synchronous refusals (a derived worksheet,
// a source with no corrections) and reports a chunk that will not load
// ("Corrections failed to load: …", nothing applied).
//
// The API call, `rowsChangedGuard` and the cycle check are passed in rather
// than imported: each lives in an eager chunk shared with other code, and a
// lazy import of it splits it into a chunk of its own (the slice-17 boundary
// tax; lib/recalc.ts measured +2,245 B of new chunk). Nothing eager may
// value-import this module (architecture.test.ts's SEAMS list).

import type { applyCorrections as applyCorrectionsFn, CorrectionsRequest } from "../lib/api";
import { committedOutputIds } from "../lib/committedOutputGraph";
import { baseColumns } from "../lib/formula";
import { recomputeFromBaseOrEmpty } from "../lib/formulaInputs";
import { lit } from "../lib/macro";
import { plural } from "../lib/plural";
import type { recalcNodes as recalcNodesT, wouldCreateCycle as wouldCreateCycleFn } from "../lib/recalc";
import type { CorrectionParams, Dataset } from "../lib/types";
import type { rowsChangedGuard as rowsChangedGuardFn } from "./corrections";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** What the eager slice hands the body (see this file's header). */
export interface CorrectionsRunDeps {
  applyCorrectionsApi: typeof applyCorrectionsFn;
  rowsChangedGuard: typeof rowsChangedGuardFn;
  recalcNodes: typeof recalcNodesT;
  wouldCreateCycle: typeof wouldCreateCycleFn;
}

/** The newest request per dataset: only it may write (an older response that
 *  lands later is dropped, so two quick applies end with the second one). */
const latest = new Map<string, symbol>();

/** true: applied. false: refused or failed, with the reason on the status line.
 *  null: superseded by a newer request on the same dataset, which reports for
 *  itself; nothing was written and no status was set. */
export type ApplyOutcome = boolean | null;

export async function runApplyCorrections(
  set: SliceSet,
  get: SliceGet,
  deps: CorrectionsRunDeps,
  id: string,
  params: CorrectionParams,
  bg?: { datasetId: string; interp: string },
): Promise<ApplyOutcome> {
  const { applyCorrectionsApi, rowsChangedGuard, recalcNodes, wouldCreateCycle } = deps;
  const ticket = Symbol(id);
  let sent = false;
  try {
    // #38 deferred edge: corrections must never compute on a still-pending
    // (preview-only) dataset — resolve the target AND any bg reference to
    // full data first. A resolve failure lands in the catch below, reusing
    // the existing "corrections failed" status/toast rather than silently
    // falling through to the preview.
    const ds = await get().resolveDataset(id);
    if (!ds) return false;
    // #6: always base-only, matching store/reimport.ts -- never `ds.data`
    // verbatim, which may already carry stale computed columns.
    const raw = ds.raw ?? baseColumns(ds.data, ds.formulas?.length ?? 0);
    // Resolve the background only if it points at a real, different dataset.
    const bgDs =
      bg && bg.datasetId !== id ? await get().resolveDataset(bg.datasetId) : undefined;
    const bgRef = bgDs ? { datasetId: bgDs.id, interp: bg!.interp } : undefined;
    // AUDITABILITY (review round, #331): a `bgRef` that no longer resolves
    // — its background dataset was deleted — used to be handled in total
    // silence: the correction re-ran WITHOUT the background subtraction,
    // `bgRef` was written back as undefined below, and this returned
    // `true`. The user's numbers changed and their background reference
    // vanished with no indication either had happened. That is exactly the
    // "never hide an automatic correction" case, so say it out loud. The
    // correction still proceeds (refusing would leave the dataset
    // permanently un-recalculable once a background is deleted); it is the
    // SILENCE that was the defect, not the fallback.
    // LIBRARY_WORKBOOK_UX_PLAN PR K (K4): write-time cycle rejection —
    // refuse BEFORE calling the API, with zero mutation, when picking
    // `bgDs` as this dataset's background would close a loop (the
    // constructible-today A↔B case: B already subtracts A, now A tries
    // to subtract B).
    if (bgRef) {
      const reason = wouldCreateCycle(get().datasets, {
        from: recalcNodes.dataset(bgRef.datasetId),
        to: recalcNodes.dataset(id),
      });
      if (reason) {
        get().setStatus(`Can't set "${bgDs!.name}" as the background: ${reason}`, "danger");
        return false;
      }
    }
    // momentColumns "recorded" (backend calc/corrections_mag): the app has no control that writes a moment unit, so an
    // `isMag` record is a saved one and replays as recorded. Written out at each lazy sender (also
    // store/derivedWorksheetsRecompute, lib/pipeline): a shared module would be a chunk of its own, and the eager budget has no room for its name.
    const req: CorrectionsRequest = { dataset: raw, params: params.isMag ? { momentColumns: "recorded", ...params } : params, error_bindings: ds.errorRoles };
    if (bgDs) {
      req.bg_dataset = bgDs.data;
      req.bg_interp = bg!.interp;
    }
    // A recalculation re-runs the recorded params (same object): it must not
    // supersede a change the user still has in flight.
    if (params === ds.corrections && latest.has(id)) {
      get().setStatus(`"${ds.name}": corrections are already being applied`);
      return null;
    }
    latest.set(id, ticket);
    sent = true;
    const corrected = await applyCorrectionsApi(req);
    if (latest.get(id) !== ticket) return null; // the newer request reports for itself
    // The result was computed from the inputs read before the await. If any of
    // them changed meanwhile (cell edit, re-import, reset, undo, the
    // background), writing it would silently overwrite that change.
    const now = get().datasets.find((d) => d.id === id);
    if (
      !now ||
      now.data !== ds.data ||
      now.raw !== ds.raw ||
      now.corrections !== ds.corrections ||
      now.errorRoles !== ds.errorRoles ||
      (bgDs && get().datasets.find((d) => d.id === bgDs.id)?.data !== bgDs.data)
    ) {
      const msg = `corrections not applied to "${ds.name}": its data${bgDs ? " or background" : ""} changed or was removed while they were computed. Apply again.`;
      get().setStatus(msg, "danger");
      toast(msg, "danger");
      return false;
    }
    // excludedRows are raw row INDICES into ds.data; an xTrim shrinks/shifts
    // the rows (corrections.py step 1), so carrying stale indices forward would
    // exclude the WRONG rows (or silently lose the exclusion). Drop them when
    // the row count changes rather than corrupt the analysis view (#50/#53
    // guard, shared with derivedWorksheets.ts's recompute — rowsChangedGuard).
    const rowsChanged = corrected.time.length !== ds.data.time.length;
    // Recompute any computed columns from the freshly-corrected base.
    get().recordHistory("apply corrections");
    let statusMsg: string | undefined;
    set((s) => {
      const guard = rowsChangedGuard(s, id, rowsChanged, ds.excludedRows);
      statusMsg = guard.statusMessage;
      return {
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          const patch = recomputeFromBaseOrEmpty(corrected, d.formulas);
          // peakTable: any correction re-derives the numbers the fit was
          // measured from — an xOff shifts every 2-theta with the row count
          // unchanged, so `guard.datasetPatch` alone would keep a table
          // whose centers are all off by the offset just applied.
          return { ...d, ...patch, raw, corrections: params, bgRef, peakTable: undefined, ...guard.datasetPatch };
        }),
        // Just re-derived from its current inputs, so no longer out of date (a pass this apply took over from leaves
        // the mark). It stays for a committed tool output, or when the background itself is still out of date.
        ...(!committedOutputIds(s.analysisResults).has(id) && !(bgRef && s.staleDatasets.includes(bgRef.datasetId))
          ? { staleDatasets: s.staleDatasets.filter((x) => x !== id) }
          : {}),
        ...guard.statePatch,
      };
    });
    // Folded into the ONE existing status call, and the single-use flag
    // inlined: same message, one call site, no extra branch or const. The
    // extra branch put the eager bundle 0.1 kB over budget, and a pin raise
    // is the last resort — this is what recovered it.
    if (bg && bg.datasetId !== id && !bgDs) {
      statusMsg = `Background "${ds.name}" is missing — recalculated without it.`;
    }
    if (statusMsg) get().setStatus(statusMsg);
    if (rowsChanged) (await import("./rowRangeShift")).markRowsReplaced(id, true); // named ranges and plot windows on the sheet: their row positions no longer apply (after the status line, which it extends)
    get().recordMacro(
      `Corrections → ${ds.name}`,
      bgDs
        ? `qz.applyCorrections(${lit(ds.name)}, ${lit(params)}, ${lit({ bg: bgDs.name, interp: bg!.interp })})`
        : `qz.applyCorrections(${lit(ds.name)}, ${lit(params)})`,
      { kind: "correction", params: { params, bg } },
    );
    get().touchDataset(id); // recalc graph (#1): data changed
    return true;
  } catch (e) {
    if (sent && latest.get(id) !== ticket) return null;
    get().setStatus(
      `corrections failed: ${e instanceof Error ? e.message : "error"}`,
    );
    return false; // callers can see failure (review 2026-07-11)
  } finally {
    if (latest.get(id) === ticket) latest.delete(id);
  }
}

/** The `applyCorrectionsToMany` loop and summary, moved verbatim (the slice
 *  keeps the "no corrections on the source" refusal). Each target goes
 *  through the store's own `applyCorrections`. */
export async function runApplyCorrectionsToMany(
  get: SliceGet,
  src: Dataset,
  corrections: CorrectionParams,
  sourceId: string,
  targetIds: string[],
): Promise<number> {
  const bg = src.bgRef ? { datasetId: src.bgRef.datasetId, interp: src.bgRef.interp } : undefined;
  let n = 0;
  const failed: string[] = [];
  const superseded: string[] = [];
  for (const id of targetIds) {
    if (id === sourceId) continue;
    // Don't subtract a dataset from itself if it's the shared bg reference.
    const useBg = bg && bg.datasetId !== id ? bg : undefined;
    const transferable = { ...corrections }; // anchors are hand-traced on the SOURCE curve - not transferable
    delete transferable.bgAnchors;
    delete transferable.bgAnchorMethod;
    // Silent-failure audit (2026-10-01): a target that failed or was
    // refused is never counted as applied, and the summary below names
    // it rather than overwriting its own "corrections failed" status.
    const outcome = await get().applyCorrections(id, transferable, useBg);
    if (outcome) n += 1;
    else (outcome === null ? superseded : failed).push(get().datasets.find((d) => d.id === id)?.name ?? id);
  }
  const newer = superseded.length ? `; left to a newer corrections request: ${superseded.join(", ")}` : "";
  if (failed.length === 0) {
    get().setStatus(`applied ${src.name}'s corrections to ${n} dataset${plural(n)}${newer}`);
    return n;
  }
  const msg = `applied ${src.name}'s corrections to ${n} of ${n + failed.length} datasets — failed: ${failed.join(", ")}${newer}`;
  get().setStatus(msg);
  toast(msg, "danger");
  return n;
}
