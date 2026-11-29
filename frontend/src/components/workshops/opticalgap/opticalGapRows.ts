// The spectrum rows one Tauc fit reads, over the tool's own subset range (shared range section,
// toolId "optical-gap"). The range's X values are read on the picked X column (the spectrum's
// energy or wavelength), not the plot's. One refusal for the panel's Fit and its batch: the range
// must fit the sheet and hold the points the fit needs (5 to detect the edge, 3 for a typed window).

import { fitRangeRefusal } from "../../../lib/analysisRangeRule";
import { analysisSelectionData, type AnalysisSelectionItem } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { finiteColumns } from "../analysisextras/columnPicks";

export const TAUC_RANGE_NOUN = "optical gap range";

/** The fewest points the fit reads: 3 for a typed window, 5 to detect the edge (calc.optical_gap). */
export const taucMinPoints = (typedWindow: boolean): number => (typedWindow ? 3 : 5);

/** `item` re-aimed at the picked columns, so its X range reads the spectrum's own X. */
export const itemOnPicks = (item: AnalysisSelectionItem, xCol: number, yCol: number): AnalysisSelectionItem =>
  ({ ...item, xKey: xCol < 0 ? null : xCol, yKeys: [yCol] });

/** The finite (X, Y) rows of `ds` inside `item`'s subset, or throws the reason the range is refused. */
export function taucSubsetColumns(ds: Dataset, item: AnalysisSelectionItem, xCol: number, yCol: number, typedWindow: boolean): number[][] {
  const on = itemOnPicks(item, xCol, yCol);
  const shape = fitRangeRefusal(on, ds.data.time.length, undefined, TAUC_RANGE_NOUN);
  if (shape) throw new Error(shape);
  const columns = finiteColumns(analysisSelectionData(ds, on), [xCol, yCol]);
  const few = fitRangeRefusal(on, ds.data.time.length, { points: columns[0]?.length ?? 0, free: taucMinPoints(typedWindow), need: "points" }, TAUC_RANGE_NOUN);
  if (few) throw new Error(few);
  return columns;
}
