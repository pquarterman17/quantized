// Producers' half of the smooth fit curve (lib/fitDense.ts): give a fit overlay its dense grid by evaluating the fit's own
// model there. The model is evaluated by the backend's evaluator (`POST /api/fitting/bands` with no covariance returns the
// model's `yFit` on the posted grid: the same `evaluate` the fit ran, as lib/fitCurve.fullFitCurve and the extended curve already
// use), never by a second copy of the model maths here. The joint peak fit has its own browser evaluator
// (lib/peakComposite.ts, golden-tested against the backend composite) and builds its grid synchronously (lib/peakDense.ts).
// Lazy: only workshops and the reopen path import it.

import { fitBands } from "./api/fitStats";
import { buildDense, denseContradictsRows, denseMatchesRows, type DenseValues } from "./fitDense";
import type { FitOverlay } from "./fitTypes";

/** What a curve is evaluated from: a library model by name or an own equation, at the fitted parameters. */
export interface DenseModel {
  model?: string;
  equation?: string;
  params: readonly number[];
}

/** The model on `grid` (the backend's evaluator), or null when it cannot answer. */
export async function modelOnGrid(src: DenseModel, grid: readonly number[]): Promise<DenseValues | null> {
  if (!src.model && !src.equation) return null;
  const got = await fitBands({
    ...(src.equation ? { equation: src.equation } : { model: src.model }),
    params: [...src.params], covar: null, x: [...grid], n_points: grid.length, n_free: src.params.length,
  });
  return Array.isArray(got.yFit) ? { y: got.yFit } : null;
}

/** `overlay` with its dense curve, or `overlay` itself when it keeps its rows (many rows, no span) or the model cannot be
 *  evaluated. `rowX`: the X column the overlay's rows are on (`fullPlottedX`). Any band / component entries the overlay
 *  already carries are dropped from the dense curve's edges: the caller that builds them gives them theirs. */
export async function withDenseModel(overlay: FitOverlay, rowX: readonly (number | null)[], src: DenseModel): Promise<FitOverlay> {
  const next = await withDenseGrid(overlay, rowX, (grid) => modelOnGrid(src, grid));
  // Parameters that cannot rebuild the fitted rows (offset X) are not drawn between them: the rows are right.
  return next.dense && denseContradictsRows(next.dense) ? overlay : next;
}

/** `withDenseModel` for a fit whose curve is not a registry model or an equation (ODE, convolution): `evaluate` answers the
 *  fit's own solver on the grid. */
export async function withDenseGrid(
  overlay: FitOverlay, rowX: readonly (number | null)[], evaluate: (grid: number[]) => Promise<DenseValues | null>,
): Promise<FitOverlay> {
  const dense = await buildDense(rowX, overlay.y, undefined, evaluate);
  return dense && !overlay.band?.length ? { ...overlay, dense } : overlay;
}

/** `withDenseModel` for a curve that was NOT just computed from `src` (a saved figure's, a saved fit's): the grid is kept only
 *  if it reproduces the curve's own rows (`denseMatchesRows`). */
export async function withCheckedDenseModel(overlay: FitOverlay, rowX: readonly (number | null)[], src: DenseModel): Promise<FitOverlay> {
  const next = await withDenseModel(overlay, rowX, src);
  return next.dense && denseMatchesRows(next.dense) ? next : overlay;
}
