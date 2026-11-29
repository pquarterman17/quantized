// Curve Fit: draw the fitted curve across ALL the data instead of only the
// fitted range (the Fit range section's "Extend the curve" toggle). By default a
// fit with a range is drawn over its fitted rows only (the overlay is null
// elsewhere). Extending evaluates the library model at the fitted parameters on
// every row still in the analysis view -- the client evaluator the initial-guess
// preview uses (lib/derivedFitModels), so a model with no closed form cannot be
// extended and the section says so. Session state, never saved: a reopened
// project draws the fitted range again.

import { useEffect, useRef } from "react";
import { create } from "zustand";

import { fitModelExpr } from "../../../lib/derivedFitModels";
import { evaluatePreview } from "../../../lib/fitPreviewCurve";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import { droppedRows } from "../../../lib/rowstate";
import type { CalcResult, Dataset, FitOverlay } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export const useExtendCurve = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({ on: false, set: (on) => set({ on }) }));

/** Why the curve cannot be extended for `modelName`, or null. */
export const extendRefusal = (modelName: string): string | null =>
  fitModelExpr(modelName) ? null : `${modelName} has no closed-form expression to draw beyond the fitted range.`;

/** The overlay with its curve evaluated at every analysis row, or null when it cannot be. */
export function extendedOverlay(ds: Dataset, overlay: FitOverlay, modelName: string, params: readonly number[]): FitOverlay | null {
  const entry = fitModelExpr(modelName);
  if (!entry || entry.params.length !== params.length) return null;
  const y = evaluatePreview(entry.expr, params, fullPlottedX(ds.data, overlay.binding.xKey));
  if (!y) return null;
  const dropped = droppedRows(ds);
  const { full: _full, ...rest } = overlay;
  void _full;
  return { ...rest, y: y.map((v, i) => (dropped.has(i) ? null : v)) };
}

/** Keeps the plot's Curve Fit overlay extended while the toggle is on. */
export function useExtendFitCurve(active: Dataset | null, modelName: string, result: CalcResult | null): void {
  const on = useExtendCurve((s) => s.on);
  const overlay = useApp((s) => s.fitOverlay);
  const setFitOverlay = useApp((s) => s.setFitOverlay);
  const base = useRef<FitOverlay | null>(null); // the fitted-range curve the extended one replaced
  const ours = useRef<FitOverlay | null>(null);
  const drawn = useRef(overlay); // what the plot shows now, for the off switch below
  drawn.current = overlay;
  const params = result?.params as number[] | undefined;
  useEffect(() => {
    if (!overlay || overlay === ours.current) return;
    const mine = overlay.curveFit && active && overlay.datasetId === active.id;
    if (!on || !mine || !params) return;
    const next = extendedOverlay(active, overlay, modelName, params);
    if (!next) return;
    base.current = overlay;
    ours.current = next;
    setFitOverlay(next);
  }, [on, overlay, active, modelName, params, setFitOverlay]);
  useEffect(() => {
    // Off again: the fitted-range curve comes back, if the extended one is still what is drawn.
    if (!on && ours.current && base.current && drawn.current === ours.current) setFitOverlay(base.current);
    if (!on) ours.current = null;
  }, [on, setFitOverlay]);
}
