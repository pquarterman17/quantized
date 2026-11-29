// Curve Fit batch: the range every worksheet of a batch is fitted over. One
// shared X range (the first item's, the Fit range section's); a row range is
// worksheet-specific, so a batch of several worksheets refuses one instead of
// applying it to a single sheet and fitting the rest whole.

import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";

/** `selection` with the batch's shared X range, or throws why the batch cannot run. */
export function batchItemRange(selection: AnalysisSelectionItem): AnalysisSelectionItem {
  const state = useAnalysisSelection.getState();
  const items = toolSelectionOf(state, "curvefit")?.items ?? [];
  const first = items[0];
  if (items.length >= 2 && first?.rowRange) {
    throw new Error("A row range applies to one worksheet, not a batch: use Whole data, or set an X range shared by every worksheet.");
  }
  return selection.range || !first?.range || items.length < 2 ? selection : { ...selection, range: first.range };
}
