// The rows a polar plot draws: the dataset's analysis view (manual exclusions and Data Filter failures omitted), narrowed to the
// plot's row window when it has one. ONE function for the canvas, the export and the popup's range hints.
//
// A SIMS element is drawn through its own measured points: the rows that exist only because another element was measured there
// are `filled` for it (lib/measuredRows), not points of its curve and not part of the radial range. The canvas joins the measured
// points across them and the export names them in the curve's `skip_rows`, as the XY plot does.

import { filledPositions } from "./measuredCut";
import { measuredRows } from "./measuredRows";
import { rangedAnalysisView } from "./rangedView";
import { analysisView } from "./rowstate";
import type { RowRange } from "./rowRange";
import type { Dataset, DataStruct } from "./types";

export interface PolarView {
  data: DataStruct | null;
  /** Channel -> positions in `data` that are only filled for it (absent: every row is a point). */
  filled: ReadonlyMap<number, ReadonlySet<number>>;
}

const NO_FILLED: ReadonlyMap<number, ReadonlySet<number>> = new Map();

export function polarView(dataset: Dataset | null, rowRange?: RowRange | null): PolarView {
  const { from, to } = rowRange ?? {}; // by value: a window's view is a fresh object
  const ranged = from === undefined ? null : rangedAnalysisView(dataset, { from, to: to! });
  const view = ranged?.data ? ranged : analysisView(dataset);
  if (!dataset || !view.data) return { data: view.data, filled: NO_FILLED };
  const masks = measuredRows(dataset.data);
  if (!masks) return { data: view.data, filled: NO_FILLED };
  const filled = new Map<number, ReadonlySet<number>>();
  for (const channel of masks.keys()) {
    const rows = filledPositions(dataset.data, view.rowIds, channel);
    if (rows.size) filled.set(channel, rows);
  }
  return { data: view.data, filled };
}

export function polarRows(dataset: Dataset | null, rowRange?: RowRange | null): DataStruct | null {
  return polarView(dataset, rowRange).data;
}
