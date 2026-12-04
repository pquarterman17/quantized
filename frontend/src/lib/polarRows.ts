// The rows a polar plot draws: the dataset's analysis view (manual exclusions and Data Filter failures omitted), narrowed to the
// plot's row window when it has one. ONE function for the canvas, the export and the popup's range hints.

import { rangedAnalysisView } from "./rangedView";
import { analysisData } from "./rowstate";
import type { RowRange } from "./rowRange";
import type { Dataset, DataStruct } from "./types";

export function polarRows(dataset: Dataset | null, rowRange?: RowRange | null): DataStruct | null {
  const { from, to } = rowRange ?? {}; // by value: a window's view is a fresh object
  return (from === undefined ? null : rangedAnalysisView(dataset, { from, to: to! }).data) ?? analysisData(dataset);
}
