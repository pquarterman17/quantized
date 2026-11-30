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
  /** X values, inclusive. */
  x?: { lo: number; hi: number } | null;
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
    if (window.x && !(data.time[index]! >= window.x.lo && data.time[index]! <= window.x.hi)) continue;
    keep.push(index);
  }
  return sliceDataStruct(data, keep);
}
