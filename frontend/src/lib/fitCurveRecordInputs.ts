// The durable record (lib/fitCurveRecord.ts) of the single-curve fits whose curve is NOT the dataset's `fitSpec`: the
// robust / quantile fits, the ODR / York lines and the Quick Fit gadget. Each draws a library model (or a polynomial as
// its equation) at fitted parameters, so the recipe is `kind: "model"`, the same one a global fit writes: a reopened
// project names the curve and draws it smooth again, but only when its rows hash to the record's digest
// (store/fitCurveRecordStore.restoreRecordedCurve), so an older fit's record never describes a newer curve.
// A fit whose parameters are not all finite writes nothing: there is nothing a reopened project could redraw.

import type { QuantileFitResult, RobustFitResult } from "./api/fitRobust";
import { QUICK_FIT_PRODUCER, type FitCurveRecordInput } from "./fitCurveRecord";
import { polynomialEquation } from "./polyEval";
import type { Dataset, FitOverlay } from "./types";

type Num = number | null | undefined;

const finiteAll = (v: readonly Num[] | undefined): v is number[] => !!v && v.length > 0 && v.every((n) => typeof n === "number" && Number.isFinite(n));

function base(ds: Dataset, overlay: FitOverlay, label: string) {
  return { dataset: ds, yKey: overlay.binding.yKey, xKey: overlay.binding.xKey, rows: overlay.y, label };
}

const rows = (names: readonly string[], values: readonly number[], errors: readonly Num[] = []) =>
  names.map((name, i) => ({ name, value: values[i] ?? null, error: errors[i] ?? null }));

/** ODR (Deming) and York lines: y = slope * x + intercept, drawn as the library "Linear" model. */
export function lineFitRecordInput(
  ds: Dataset, overlay: FitOverlay, method: "ODR" | "York",
  r: { slope: number; intercept: number; slopeErr: Num; interceptErr: Num },
): FitCurveRecordInput | null {
  const params = [r.slope, r.intercept];
  if (!finiteAll(params)) return null;
  return {
    ...base(ds, overlay, `${method} line`), recipe: { kind: "model", model: "Linear", params },
    parameters: rows(["Slope", "Intercept"], params, [r.slopeErr, r.interceptErr]),
  };
}

/** A robust loss fit: the library model at its fitted parameters. */
export function robustLossRecordInput(ds: Dataset, overlay: FitOverlay, res: RobustFitResult, loss: string, modelName: string): FitCurveRecordInput | null {
  if (!finiteAll(res.params)) return null;
  const names = res.paramNames?.length === res.params.length ? res.paramNames : res.params.map((_, i) => `p${i + 1}`);
  return { ...base(ds, overlay, `Robust ${loss} ${modelName}`), recipe: { kind: "model", model: modelName, params: res.params }, parameters: rows(names, res.params, res.errors) };
}

/** A bisquare (`res`) or quantile (`tau` set) polynomial fit: drawn from its equation. */
export function polynomialFitRecordInput(
  ds: Dataset, overlay: FitOverlay, res: Pick<RobustFitResult | QuantileFitResult, "coefficients" | "errors">,
  tau?: number,
  /** The curve's recipe (`polynomialEquation` over the fitted X); the listed parameters stay powers of x. */
  curve = polynomialEquation([], { coefficients: res.coefficients }),
): FitCurveRecordInput | null {
  if (!finiteAll(res.coefficients) || !curve) return null;
  const label = tau === undefined ? "Robust bisquare" : `Quantile τ=${tau}`;
  return {
    ...base(ds, overlay, label), recipe: { kind: "model", ...curve },
    parameters: rows(res.coefficients.map((_, k) => `c${k}`), res.coefficients, res.errors),
  };
}

/** The Quick Fit gadget's fit (library `model` at `result.params`). `result` is the backend's plain dict. */
export function quickFitRecordInput(ds: Dataset, overlay: FitOverlay, model: string, result: Record<string, unknown>): FitCurveRecordInput | null {
  const params = result.params as Num[] | undefined;
  if (!finiteAll(params)) return null;
  const names = Array.isArray(result.paramNames) && result.paramNames.length === params.length ? (result.paramNames as string[]) : params.map((_, i) => `p${i + 1}`);
  return {
    ...base(ds, overlay, `Quick Fit ${model}`), producer: QUICK_FIT_PRODUCER, recipe: { kind: "model", model, params },
    parameters: rows(names, params, Array.isArray(result.errors) ? (result.errors as Num[]) : []),
  };
}
