// Reopen in tool for a saved snapshot result or an X-window output worksheet, with Fit model's X window put back on the column it was read on.
// Lazy: reached from the result panel only. `reopenOnRecordedWindow` (store/recordedXRangeNav) puts the window itself
// into the tool's slot; it knows no columns, and Fit model's window is on one of several predictors. So the column is
// noted here, before the reopen, and the tool stamps it once that exact window is in its slot (useFitModelRange).
// Refused with the reason, before anything opens, when that column is gone (lib/recordedXRangeReplay).

import type { AnalysisResult } from "../lib/analysisResult";
import { FIT_MODEL_COLUMNS_ID, FIT_MODEL_PRODUCER } from "../lib/fitModelRecipe";
import { recordedRowsCurrent } from "../lib/recordedRangeNav";
import { planRecordedXRange } from "../lib/recordedXRangeReplay";
import { useFitModelStore } from "./fitModel";
import { reopenOnRecordedWindow } from "./recordedXRangeNav";
import { useApp } from "./useApp";

export function reopenSnapshotOnWindow(
  result: AnalysisResult, open: () => boolean | void, isOpen?: () => boolean,
  /** A committed output's worksheet metadata (its recorded row range): the output reopen (store/toolReopenOpen) passes it. */
  outputMetadata?: Readonly<Record<string, unknown>>,
): boolean {
  const { setPendingRangeColumn } = useFitModelStore.getState();
  if (result.producer.id === FIT_MODEL_PRODUCER || result.producer.id === FIT_MODEL_COLUMNS_ID) {
    const datasets = useApp.getState().datasets;
    const plan = planRecordedXRange(result, datasets, recordedRowsCurrent(result, datasets));
    // A window with no recorded column is not stamped: the tool then refuses it, never reading it on another column.
    if (plan?.ok && plan.range.col !== undefined) {
      setPendingRangeColumn({ datasetId: plan.datasetId, col: plan.range.col, lo: plan.range.lo, hi: plan.range.hi });
    }
  }
  const opened = reopenOnRecordedWindow(result, open, isOpen, outputMetadata);
  if (!opened) setPendingRangeColumn(null);
  return opened;
}
