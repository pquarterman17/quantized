// A batch over several worksheets and the subset range (owner decision 4, shared with Curve Fit's rule):
// one X range, the first item's, is shared by every worksheet. A ROW range is a window by position, "rows 11 to 40 of the
// sheet it runs on": the batch shell (AnalysisBatchControls, via lib/batchRowWindow) copies it onto every item before
// anything resolves, runs or records, so each tool reads it through its own item and a sheet too short for it is refused by
// the one resolver. Picked rows (`rowIds`) are rows of one sheet and are never carried to the others.

import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { withBatchRowWindow } from "../../../lib/batchRowWindow";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";

/** `item` with the batch's shared X range and row window (idempotent: the shell has already carried the window). */
export function batchItemRange(toolId: string, item: AnalysisSelectionItem): AnalysisSelectionItem {
  const items = toolSelectionOf(useAnalysisSelection.getState(), toolId)?.items ?? [];
  const first = items[0];
  const rows = items.length >= 2 ? withBatchRowWindow(item, items.find((entry) => entry.rowRange)) : item;
  return rows.range || !first?.range || items.length < 2 ? rows : { ...rows, range: first.range };
}
