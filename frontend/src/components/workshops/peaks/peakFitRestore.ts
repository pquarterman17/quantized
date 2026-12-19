// Reopening a project: the Fit all together curve is derived again from the peak table the project
// saved (the doublet it used is the table's `provenance.ka2`; the same `peakComposite` path as the live fit). Refuses silently, like the
// saved-fit redraw, when the table no longer describes the data or is not a joint fit.

import { peakTableMatchesData, peakTableToFitResult } from "../../../lib/peakTableFit";
import { asRestore } from "../../../store/autosaveTrigger";
import { peakCurveSignature, showPeakFitCurve } from "../../../store/peakFitCurve";
import type { AppState } from "../../../store/useApp";
import { peakInputs } from "./peakInputs";
import { togetherOverlay } from "./peakFitCurve";

/** Draw the joint fit of `datasetId`'s saved peak table on the plot; true when drawn. */
export function restorePeakFitCurve(s: AppState, datasetId: string): boolean {
  const ds = s.datasets.find((d) => d.id === datasetId);
  const table = ds?.peakTable;
  if (!ds || ds.pending || !table || peakCurveSignature(table) === null || !peakTableMatchesData(table, ds)) return false;
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const view = win?.kind === "plot" ? win.view : null;
  const inputs = peakInputs(ds, view?.xKey ?? s.xKey, view?.yKeys ?? s.yKeys, view?.seriesOrder ?? s.seriesOrder);
  if (inputs.refusal || inputs.x.length === 0) return false;
  // The fitted span: the rows the table was fitted on when it recorded them, else every analysed row.
  const ids = table.provenance.rowIds;
  const x = ids ? ids.map((r) => inputs.fullX[r]).filter((v): v is number => Number.isFinite(v)) : inputs.x;
  // the doublet the fit used, as the table recorded it: a project saved before the key has none (no Kα2 copies drawn)
  const overlay = togetherOverlay(ds, peakTableToFitResult(table), { ...inputs, x }, table.provenance.ka2 ?? null);
  if (!overlay) return false;
  asRestore(() => showPeakFitCurve(overlay));
  return true;
}
