// Curve Fit: draw the fitted curve across ALL the data instead of only the
// fitted range (the Fit range section's "Extend the curve" toggle), in every fit
// mode. By default a fit with a range is drawn over its fitted rows only (the
// overlay is null elsewhere). Extending evaluates the fitted model at the fitted
// parameters on every row still in the analysis view:
//   * a library model with a closed form: on the client, by the evaluator the
//     initial-guess preview uses (lib/derivedFitModels);
//   * any other library model, and an own equation: by POST /api/fitting/bands
//     with no covariance, which returns the model's `yFit` on the posted grid
//     (the same evaluator the fit used, so the curve is the fit's own).
// Session state, never saved: a reopened project draws the fitted range again.

import { useEffect, useRef } from "react";
import { create } from "zustand";

import { fitBands } from "../../../lib/api/fitStats";
import { withDenseModel } from "../../../lib/fitDenseModel";
import { fitModelExpr } from "../../../lib/derivedFitModels";
import { evaluatePreview } from "../../../lib/fitPreviewCurve";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import { droppedRows } from "../../../lib/rowstate";
import type { Dataset, FitOverlay } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export const useExtendCurve = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({ on: false, set: (on) => set({ on }) }));

/** What a curve is evaluated from: a library model by name, or an own equation. */
export interface CurveSpec {
  model?: string;
  equation?: string;
}

/** The model's value at each `x` (null where it has none, or x is not finite), or null when it cannot be evaluated. */
export async function evaluateCurve(spec: CurveSpec, params: readonly number[], x: readonly (number | null)[]): Promise<(number | null)[] | null> {
  const entry = spec.model ? fitModelExpr(spec.model) : undefined;
  if (entry && entry.params.length === params.length) return evaluatePreview(entry.expr, params, x);
  const at = x.flatMap((v, i) => (typeof v === "number" && Number.isFinite(v) ? [i] : []));
  if (at.length === 0) return x.map(() => null);
  try {
    const got = await fitBands({
      ...(spec.equation ? { equation: spec.equation } : { model: spec.model }),
      params: [...params], covar: null, x: at.map((i) => x[i] as number), n_points: at.length, n_free: params.length,
    });
    const out: (number | null)[] = x.map(() => null);
    at.forEach((row, k) => (out[row] = got.yFit[k] ?? null));
    return out;
  } catch {
    return null; // never a partial curve
  }
}

/** `overlay` with its curve evaluated at every analysis row, or null when it cannot be. */
export async function extendedOverlay(ds: Dataset, overlay: FitOverlay, spec: CurveSpec, params: readonly number[]): Promise<FitOverlay | null> {
  const y = await evaluateCurve(spec, params, fullPlottedX(ds.data, overlay.binding.xKey));
  if (!y) return null;
  const dropped = droppedRows(ds);
  const { full: _full, dense: _dense, ...rest } = overlay;
  void _full;
  void _dense;
  const next: FitOverlay = { ...rest, y: y.map((v, i) => (dropped.has(i) ? null : v)) };
  return spec.model || spec.equation ? withDenseModel(next, fullPlottedX(ds.data, overlay.binding.xKey), { ...spec, params }) : next; // smooth over the extended span (lib/fitDense.ts)
}

/** Keeps the plot's Curve Fit overlay extended while the toggle is on (single-curve modes: library model, own equation). */
export function useExtendFitCurve(active: Dataset | null, spec: CurveSpec | null, params: readonly number[] | undefined): void {
  const on = useExtendCurve((s) => s.on);
  const overlay = useApp((s) => s.fitOverlay);
  const setFitOverlay = useApp((s) => s.setFitOverlay);
  const base = useRef<FitOverlay | null>(null); // the fitted-range curve the extended one replaced
  const ours = useRef<FitOverlay | null>(null);
  const drawn = useRef(overlay); // what the plot shows now, for the off switch below
  drawn.current = overlay;
  const specKey = JSON.stringify(spec);
  useEffect(() => {
    const spec = JSON.parse(specKey) as CurveSpec | null; // by value: callers build a new object each render
    if (!on || !spec || !params || !active || !overlay || overlay === ours.current) return;
    if (!overlay.curveFit || overlay.datasetId !== active.id) return;
    let live = true;
    void extendedOverlay(active, overlay, spec, params).then((next) => {
      if (!live || !next || drawn.current !== overlay) return; // the plot moved on while this was evaluated
      base.current = overlay;
      ours.current = next;
      setFitOverlay(next);
    });
    return () => { live = false; };
  }, [on, overlay, active, specKey, params, setFitOverlay]);
  useEffect(() => {
    // Off again: the fitted-range curve comes back, if the extended one is still what is drawn.
    if (!on && ours.current && base.current && drawn.current === ours.current) setFitOverlay(base.current);
    if (!on) ours.current = null;
  }, [on, setFitOverlay]);
}
