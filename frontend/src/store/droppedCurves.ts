// Deleting a fit's Library result also takes its drawn curve off the plot, but
// `fitOverlay` is not in the undo snapshot. The curve is kept here, keyed by the
// deleted result, so the undo step that brings the result back redraws it and
// the redo takes it away again (works inside a batched delete too).

import type { AnalysisResult } from "../lib/analysisResult";
import type { FitOverlay } from "../lib/types";

const dropped = new WeakMap<AnalysisResult, FitOverlay>();

export const rememberDroppedCurve = (result: AnalysisResult, overlay: FitOverlay): void => void dropped.set(result, overlay);

/** The `fitOverlay` an undo/redo from `from` to `to` should leave: `overlay` unless a dropped curve moves. */
export function overlayAfterRestore(from: readonly AnalysisResult[], to: readonly AnalysisResult[], overlay: FitOverlay | null): FitOverlay | null {
  if (from === to) return overlay;
  if (overlay === null) {
    for (const r of to) {
      const curve = dropped.get(r);
      if (curve && !from.includes(r)) return curve;
    }
    return null;
  }
  return from.some((r) => dropped.get(r) === overlay && !to.includes(r)) ? null : overlay;
}
