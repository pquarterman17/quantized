// Curve Fit batch: the range every worksheet of a batch is fitted over. One shared X range (the first item's, the Fit range
// section's), or one row window by position ("rows 11 to 40" of each worksheet, lib/batchRowWindow: the batch shell has
// already carried it onto every item, so a sheet too short for it is refused by name).

import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { batchItemRange as shared } from "../analysisselection/batchRange";

/** `selection` with the batch's shared X range and row window. */
export const batchItemRange = (selection: AnalysisSelectionItem): AnalysisSelectionItem => shared("curvefit", selection);
