// The Peaks workshop's joint fit as a curve on the plot: the model (every fitted peak + the polynomial
// background) evaluated over the plotted X and handed to the shared `fitOverlay` slot the way Curve Fit
// does, as its dashed named curve. Split out of usePeaks.ts (module ceiling).

import { withDensePeaks } from "../../../lib/peakDense";
import type { KaLines } from "../../../lib/xrdWavelength";
import { compositeCurve, isCompositeModel, ka2Of, peakFitName } from "../../../lib/peakComposite";
import { peakComponents, peakParts } from "../../../lib/peakComponents";
import { droppedRows } from "../../../lib/rowstate";
import type { Dataset, FitOverlay, MultiFitResult } from "../../../lib/types";
import { showPeakFitCurve } from "../../../store/peakFitCurve";
import { peakBinding, type PeakInputs } from "./peakInputs";

type Used = Pick<PeakInputs, "x" | "fullX" | "xKeyUsed" | "yKeyUsed" | "fallback">;

/** The overlay for a joint fit `res` of `ds`, or null when its shape is not one the browser can evaluate / no X. */
export function togetherOverlay(ds: Dataset, res: MultiFitResult, used: Used, lines: KaLines | null = null): FitOverlay | null {
  const ka = ka2Of(lines); // the tied Kα1 + Kα2 doublet the fit used, if any
  if (!isCompositeModel(res.model) || res.peaks.length === 0 || used.x.length === 0) return null;
  const range = { lo: Math.min(...used.x), hi: Math.max(...used.x) };
  const dropped = droppedRows(ds);
  const y = compositeCurve(res.model, res.peaks, res.bgCoeffs, used.fullX, range, ka).map((v, i) => (dropped.has(i) ? null : v));
  const n = res.peaks.length;
  // The components always ride along (as band entries with a `part`); the plot shows them only while "Show peak components" is on (store/peakFitCurve).
  const parts = peakParts(peakComponents(res.model, res.peaks, res.bgCoeffs, used.fullX, range, ka), (i) => !dropped.has(i));
  const plain: FitOverlay = {
    datasetId: ds.id, binding: peakBinding(used), y, curveFit: true, band: parts,
    name: peakFitName(res.model, n),
  };
  return withDensePeaks(plain, used.fullX, res.model, res.peaks, res.bgCoeffs, range, ka); // smooth curve (lib/fitDense.ts)
}

/** Where each fitted peak's marker stands. A joint fit: on the fitted curve at the sample the marker snaps to, since
 *  the curve there also holds the neighbours' tails (own height + background floated off it where broad peaks overlap).
 *  Peaks fitted one by one have no common curve: their own height + background. */
export function fittedMarkers(res: MultiFitResult, fullX: readonly number[], lines: KaLines | null = null): { center: number; height: number }[] {
  const joint = isCompositeModel(res.model) && (res.bgCoeffs.length > 0 || res.R2 !== null);
  const xs = joint ? res.peaks.map((p) => nearestX(fullX, p.center)) : [];
  const on = joint ? compositeCurve(res.model, res.peaks, res.bgCoeffs, xs, undefined, ka2Of(lines)) : [];
  return res.peaks.map((p, i) => ({ center: p.center, height: on[i] ?? p.height + p.bg }));
}

const nearestX = (xs: readonly number[], at: number): number =>
  xs.reduce((best, x) => (Math.abs(x - at) < Math.abs(best - at) ? x : best), Number.POSITIVE_INFINITY);

/** Draw the joint fit's curve (after its table is published). */
export function showTogetherCurve(ds: Dataset, res: MultiFitResult, used: Used, lines: KaLines | null = null): void {
  const overlay = togetherOverlay(ds, res, used, lines);
  if (overlay) showPeakFitCurve(overlay);
}
