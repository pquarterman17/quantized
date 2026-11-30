// The rows a ranged tool READ, as a DataStruct: the analysis view (exclusions and the Data Filter applied), then
// the row window and the X window. A saved result records these as its inputs (`recordedInputs` `views`), so
// "rows included" counts what the tool read and not the whole view. Pure: no store, no React.

import { sliceDataStruct } from "./datasetsplit";
import type { RowRange } from "./rowRange";
import { analysisView } from "./rowstate";
import type { DataStruct, Dataset } from "./types";

/** An inclusive X window over the worksheet's own X column (its time axis). */
export interface ReadWindow {
  /** Source rows, 0-based inclusive. */
  rows?: Pick<RowRange, "from" | "to"> | null;
  /** X values, inclusive, on the worksheet X, or on value column `col` (-1 = the worksheet X) when one is named. */
  x?: { lo: number; hi: number; col?: number } | null;
}

/** The analysis view of `dataset` narrowed to `window`; the view itself when there is none. */
export function readRowsView(dataset: Dataset, window: ReadWindow): DataStruct {
  const view = analysisView(dataset);
  const data = view.data ?? dataset.data;
  if (!window.rows && !window.x) return data;
  const sourceRows = view.rowIds;
  const keep: number[] = [];
  for (let index = 0; index < data.time.length; index++) {
    const row = sourceRows ? sourceRows[index]! : index;
    if (window.rows && (row < window.rows.from || row > window.rows.to)) continue;
    if (window.x) {
      const at = window.x.col !== undefined && window.x.col >= 0 ? data.values[index]?.[window.x.col] : data.time[index];
      if (!(at! >= window.x.lo && at! <= window.x.hi)) continue;
    }
    keep.push(index);
  }
  return sliceDataStruct(data, keep);
}
