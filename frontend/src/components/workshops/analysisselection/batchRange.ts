// A batch over several worksheets and the subset range (owner decision 4, shared with Curve Fit's rule):
// one X range, the first item's, is shared by every worksheet; a row range is worksheet-specific, so a
// batch of several refuses one instead of applying it to a single sheet and running the rest whole.

import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";

/** `item` with the batch's shared X range, or throws why the batch cannot run. */
export function batchItemRange(toolId: string, item: AnalysisSelectionItem): AnalysisSelectionItem {
  const items = toolSelectionOf(useAnalysisSelection.getState(), toolId)?.items ?? [];
  const first = items[0];
  if (items.length >= 2 && first?.rowRange) {
    throw new Error("A row range applies to one worksheet, not a batch: use Whole data, or set an X range shared by every worksheet.");
  }
  return item.range || !first?.range || items.length < 2 ? item : { ...item, range: first.range };
}
