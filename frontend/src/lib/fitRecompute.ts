// Recompute-only FitSpec result stamping. The stale-fit runner has already
// crossed an async backend boundary when it loads this module, while the
// quick-fit gadget needs the rest of fitselection.ts at startup. Keeping the
// result replacement here avoids charging that startup path for replay-only
// work.

import { restoreGapRows, type FinitePairs } from "./api/finitePairs";
import { refreshFitAnalysisResults } from "./fitAnalysisResultLive";
import { announceFitRecomputed } from "./fitRecomputeEvents";
import { activeRowIndices, droppedRows, expandToFull } from "./rowstate";
import { fitOverlayName } from "./fitOverlayStyle";
import type { CalcResult, Dataset, FitOverlay, FitSpec, OverlayBinding } from "./types";
import type { AppState } from "../store/useApp";
export { refreshFitAnalysisResults } from "./fitAnalysisResultLive";

/** Validate and align a fitter response to the full source worksheet. */
export function fitOverlayValues(
  dataset: Dataset,
  pairs: FinitePairs,
  values: unknown,
  sourceRows?: readonly number[],
): (number | null)[] | null {
  if (!Array.isArray(values) || values.length !== pairs.x.length ||
      !values.every((value) => value === null || (typeof value === "number" && Number.isFinite(value)))) {
    return null;
  }
  const aligned = restoreGapRows(values as (number | null)[], pairs);
  if (sourceRows) return expandToFull(aligned, sourceRows, dataset.data.time.length);
  const kept = activeRowIndices(dataset.data.time.length, droppedRows(dataset));
  return kept.length === dataset.data.time.length
    ? aligned
    : expandToFull(aligned, kept, dataset.data.time.length);
}

/** The look the redrawn curve keeps: a Curve Fit curve stays the dashed, named line it was (a refit
 *  must not turn it into a plain solid one), named after the model that was refit. */
function refitLook(was: AppState["fitOverlay"], model: string | undefined): Pick<FitOverlay, "curveFit" | "name"> {
  const name = was?.curveFit ? fitOverlayName(model) : undefined;
  return { ...(was?.curveFit ? { curveFit: true as const } : {}), ...(name ? { name } : {}) };
}

/** Commit a validated background refit and keep its visible/catalog views in
 * the same atomic store update. Existing results refresh; this worker does not
 * create catalog entries for fits the user never published. */
export function recomputedFitPatch(
  state: AppState,
  dataset: Dataset,
  previousSpec: FitSpec,
  updatedSpec: FitSpec,
  pairs: FinitePairs,
  /** The Y and X the refit read (its FitSelection): the redrawn curve's binding. */
  binding: OverlayBinding,
  yFit: unknown,
  sourceRows?: readonly number[],
): Partial<AppState> {
  const updatedDataset = { ...dataset, fitSpec: updatedSpec };
  const overlayVisible = state.fitOverlay?.datasetId === dataset.id;
  const overlayY = overlayVisible ? fitOverlayValues(dataset, pairs, yFit, sourceRows) : null;
  return {
    staleFits: state.staleFits.filter((id) => id !== dataset.id),
    datasets: state.datasets.map((item) => item.id === dataset.id && item.fitSpec === previousSpec ? updatedDataset : item),
    analysisResults: refreshFitAnalysisResults(state.analysisResults, updatedDataset, false),
    ...(overlayVisible ? { fitOverlay: overlayY ? { datasetId: dataset.id, binding, y: overlayY, ...refitLook(state.fitOverlay, updatedSpec.model) } : null } : {}),
  };
}

type StoreSet = (partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void;

/** Validate and commit the async response after this module is loaded. */
export function commitRecomputedFit(
  set: StoreSet,
  get: () => AppState,
  dataset: Dataset,
  spec: FitSpec,
  pairs: FinitePairs,
  binding: OverlayBinding,
  result: CalcResult,
  sourceRows?: readonly number[],
  /** The 1-sigma errors the re-fit was weighted with (aligned to `pairs`). */
  dy?: readonly number[],
  /** The starts this re-fit used when it guessed the automatic ones again: recorded as the fit's `p0`. */
  starts?: readonly number[],
): void {
  // `nPoints` describes the fit that produced the shown curve: the rows THIS re-fit used (an exclusion made since changes it).
  const updatedSpec = { ...stampRecompute(withReadProvenance(starts ? { ...spec, p0: [...starts] } : spec, binding), result), nPoints: pairs.x.length };
  if (get().datasets.find((item) => item.id === dataset.id) !== dataset) {
    throw new Error("source or fit changed while recalculating");
  }
  set((state) => recomputedFitPatch(state, dataset, spec, updatedSpec, pairs, binding, result.yFit, sourceRows));
  announceFitRecomputed({
    datasetId: dataset.id, previousSpec: spec, result, x: pairs.x, y: pairs.y, dy: dy ? [...dy] : null,
    curve: fitOverlayValues(dataset, pairs, result.yFit, sourceRows), binding,
  });
}

/** `spec` with the X its re-fit actually READ recorded (I3: a Y on a multi-X
 *  sheet is re-read on its own X, which a stale spec may name wrongly) -- but
 *  ONLY when the spec recorded both X and Y and the re-fit read that very Y.
 *  Any other read came from a fallback to the live plot (no recorded Y, an
 *  out-of-range Y) or a default (no recorded X), and a guess is never
 *  promoted to provenance: the spec keeps its own, honest record. */
export function withReadProvenance(spec: FitSpec, read: OverlayBinding): FitSpec {
  return spec.xKey !== undefined && spec.yKey === read.yKey && spec.xKey !== read.xKey ? { ...spec, xKey: read.xKey } : spec;
}

/** Replace a saved fit's result snapshot and mark when it was regenerated. */
export function stampRecompute(
  spec: FitSpec,
  result: CalcResult,
  now: () => string = () => new Date().toISOString(),
): FitSpec {
  // A recompute replaces the prior result snapshot. Strip every old summary
  // before adding the new response so a backend that cannot report (for
  // example) covariance or AIC does not leave the old fit's value beside a
  // fresh timestamp.
  const {
    errors: _oldErrors,
    R2: _oldR2,
    RMSE: _oldRMSE,
    AIC: _oldAIC,
    chiSqRed: _oldChiSqRed,
    nFree: _oldNFree,
    uncertainty: _oldUncertainty,
    statsVersion: _oldStatsVersion,
    ...recipe
  } = spec;
  // The statistics version is part of the RESULT, not the recipe: it is
  // whatever the fitter just used. A response that names none (an older
  // backend) keeps the spec's own, so nothing is relabelled on a guess.
  const declared = result.statsVersion === 2 ? 2 : result.statsVersion === 1 ? 1 : undefined;
  const statsVersion = declared === undefined ? spec.statsVersion : declared === 2 ? 2 : undefined;
  const params = result.params;
  if (!Array.isArray(params) ||
      !params.every((value) => typeof value === "number" && Number.isFinite(value))) {
    throw new Error("the fitter did not return finite parameter values");
  }
  const errors = result.errors;
  const validErrors = Array.isArray(errors) &&
    errors.length === params.length &&
    errors.every((v) => v === null || (typeof v === "number" && Number.isFinite(v)));
  const summaries = Object.fromEntries(
    (["R2", "RMSE", "AIC", "chiSqRed"] as const).flatMap((field) => {
      const value = result[field];
      return typeof value === "number" && Number.isFinite(value) ? [[field, value]] : [];
    }),
  ) as Pick<FitSpec, "R2" | "RMSE" | "AIC" | "chiSqRed">;
  return {
    ...recipe,
    recomputedAt: now(),
    params: params as number[],
    ...(validErrors
      ? { errors: errors as (number | null)[] }
      : {}),
    uncertainty: validErrors ? "covariance" : "none",
    ...(statsVersion === 2 ? { statsVersion } : {}),
    ...summaries,
    ...(typeof result.nFree === "number" && Number.isInteger(result.nFree) && result.nFree >= 0
      ? { nFree: result.nFree }
      : {}),
    ...(typeof result.exitFlag === "number" ? { exitFlag: result.exitFlag } : {}),
  };
}
