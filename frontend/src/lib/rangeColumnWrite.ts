// The new-column rule for a range-aware analysis (owner decision 3, 2026-11-29): a
// transform that writes a new column (smoothing, derivative, baseline subtraction)
// computes on the range's rows only and leaves every other row BLANK, placed by
// SOURCE worksheet row, never by position in the subset. Pure: no store, no React.
//
//   const rows = analysisSubsetRows(dataset, item);        // source rows the subset keeps
//   const out  = transform(subsetX, subsetY);              // one value per kept row
//   const col  = placeOnSourceRows(dataset.data.time.length, rows, out);
//
// A row the analysis view drops (excluded, filtered) is not in `rows`, so it stays
// blank too. Blank is NaN, the worksheet's own empty cell.

import type { AnalysisSelectionItem } from "./analysisSelection";
import { analysisView } from "./rowstate";
import type { Dataset } from "./types";

/** The source rows (0-based worksheet rows, ascending) that the item's subset keeps: the analysis
 *  view (exclusions and filter applied), then its row ids, row range and X range, exactly as
 *  `analysisSelectionData` slices them. */
export function analysisSubsetRows(dataset: Dataset, item: Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange" | "xKey">): number[] {
  const view = analysisView(dataset);
  const data = view.data ?? dataset.data;
  const rows = view.rowIds ?? data.time.map((_value, index) => index);
  const picked = item.rowIds === null ? null : new Set(item.rowIds);
  const x = item.xKey === null ? data.time : data.values.map((row) => row[item.xKey!]);
  const out: number[] = [];
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (picked && !picked.has(row)) continue;
    if (item.rowRange && (row < item.rowRange.from || row > item.rowRange.to)) continue;
    if (item.range && (!Number.isFinite(x[index]) || x[index] < item.range.lo || x[index] > item.range.hi)) continue;
    out.push(row);
  }
  return out;
}

/** A full-length column: `values[i]` at source row `sourceRows[i]`, `blank` (NaN) on every other row.
 *  Throws when the transform did not return one value per kept row, rather than mis-placing them. */
export function placeOnSourceRows(rowCount: number, sourceRows: readonly number[], values: readonly number[], blank = NaN): number[] {
  if (values.length !== sourceRows.length) {
    throw new Error(`The transform returned ${values.length} values for ${sourceRows.length} rows in the range.`);
  }
  const column = new Array<number>(rowCount).fill(blank);
  sourceRows.forEach((row, i) => {
    if (!Number.isInteger(row) || row < 0 || row >= rowCount) throw new Error(`Row ${row + 1} is not on the worksheet.`);
    column[row] = values[i];
  });
  return column;
}
