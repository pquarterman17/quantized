// Which drawn Curve Fit belongs to which version of a worksheet's rows, so undo and redo of a row edit bring back the
// curve of the sheet they restore (pass 24 U1; the edit itself is store/rowEditOverlay). One WeakMap keyed by the
// worksheet's `data` object, which a row edit replaces and a recalculation of the fit keeps. Never persisted. Small on
// purpose: store/historySnapshot (eager) reads it, so the writer (`rememberRowEditCurves`) lives in the lazy store/rowEditOverlay.

import type { FitOverlay } from "../lib/fitTypes";
import type { Dataset } from "../lib/types";

/** The curve drawn while the worksheet with this `data` was current. */
export const drawnWith = new WeakMap<object, FitOverlay>();

/** The curve to draw once undo or redo has put `restored` back, when the row edit that made or unmade it kept one. */
export function restoredFitOverlay(restored: readonly Dataset[]): FitOverlay | null {
  for (const { data, fitSpec } of restored) {
    const o = drawnWith.get(data);
    if (o && fitSpec?.rowIds) return o; // the curve was registered for exactly this `data` (same length), and its saved fit still has rows
  }
  return null;
}
