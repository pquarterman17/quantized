// A dataset's analysis view cut to the measured rows of a SIMS element (see measuredRows.ts). Kept apart from it so the plot's
// eager path does not pull the row-state and split code in.

import { sliceDataStruct } from "./datasetsplit";
import { curvePointRows, measuredRows } from "./measuredRows";
import { rangedAnalysisView, type RangedView } from "./rangedView";
import type { RowRange } from "./rowRange";
import { analysisRowIds, analysisView } from "./rowstate";
import type { DataStruct, Dataset } from "./types";

/** `view` (a dataset's analysis view) cut to the measured rows of `channels`, with their positions in `view` (null = whole);
 *  throws the refusal. */
export function measuredCut(ds: Dataset, view: DataStruct, channels: readonly (number | null)[]): { data: DataStruct; positions: number[] | null } {
  const { positions, refusal } = measuredViewPositions(ds.data, analysisRowIds(ds), channels);
  if (refusal) throw new Error(refusal);
  return { data: positions ? sliceDataStruct(view, positions) : view, positions };
}

/** The positions of an analysis view's rows that are measured points of `channels`, for a reader that takes the view
 *  (`analysisData`) and not the shared resolver. `rowIds` maps the view's rows to the sheet's (null = the view is the sheet).
 *  `positions` null = keep every row (no SIMS record for these channels); a refusal is the reason two elements cannot be read
 *  together. Fails closed like `curvePointRows`, whose mask it reads. */
export function measuredViewPositions(
  full: DataStruct | null | undefined,
  rowIds: readonly number[] | null,
  channels: readonly (number | null)[],
): { positions: number[] | null; refusal: string | null } {
  const { mask, refusal } = curvePointRows(full, channels);
  if (refusal || !mask) return { positions: null, refusal };
  const n = rowIds ? rowIds.length : mask.length;
  const positions: number[] = [];
  for (let i = 0; i < n; i++) if (mask[rowIds ? rowIds[i] : i]) positions.push(i);
  return { positions, refusal: null };
}

/** The refusal for a tool that reads WHOLE columns of a sheet, row for row (signal operations, resampling, a batch over
 *  worksheets), when one of `channels` (default: every column) is a SIMS element with its own depths: such a tool cannot narrow
 *  to measured points without changing what it writes or compares, and reading the filled rows would treat them as measurements.
 *  Null when no such element is read. */
export function wholeColumnsRefusal(data: DataStruct | null | undefined, channels?: readonly number[]): string | null {
  const masks = measuredRows(data);
  if (!masks || !data) return null;
  const hit = [...masks.keys()].filter((c) => !channels || channels.includes(c));
  if (hit.length === 0) return null;
  const names = hit.map((c) => data.labels[c] || `Column ${c + 1}`).join(", ");
  return `${names}: measured at depths of its own, so the rows between are filled, not measured. This tool reads every row: use Curve Fit or the SIMS window.`;
}


const blanked = new WeakMap<DataStruct, DataStruct>();

/** `view` (rows `rowIds` of `full`, null = all of them) with every cell of a SIMS element that was only FILLED between its own
 *  depths left blank (NaN, a missing cell). The same object when no column has such a record. */
export function blankFilledCells(full: DataStruct, view: DataStruct, rowIds: readonly number[] | null): DataStruct {
  const masks = measuredRows(full);
  if (!masks) return view;
  const hit = rowIds === null ? blanked.get(view) : undefined;
  if (hit) return hit;
  const values = view.values.map((row, i) => {
    const source = rowIds ? rowIds[i] : i;
    let next: number[] | null = null;
    for (const [c, mask] of masks) {
      if (mask[source] || Number.isNaN(row[c])) continue;
      next ??= [...row];
      next[c] = NaN;
    }
    return next ?? row;
  });
  const out = { ...view, values };
  if (rowIds === null) blanked.set(view, out);
  return out;
}

/** THE data a tool reads values from: the analysis view (excluded and filtered-out rows left out) with the cells a SIMS element
 *  never measured left blank, so a tool that skips missing cells reads the element's own points and no filled row is a
 *  measurement. A tool that picks columns and needs one row set for all of them reads `measuredCut` instead. Drawing code keeps
 *  `analysisData` (the plot joins the measured points across the filled rows). Guarded by `measuredReaders.test.ts`. */
export function measuredAnalysisData(ds: Dataset | null | undefined): DataStruct | null {
  if (!ds) return null;
  const view = analysisView(ds);
  return view.data ? blankFilledCells(ds.data, view.data, view.rowIds) : null;
}

/** The positions of `view`'s rows (rows `rowIds` of `full`, null = all) that are only FILLED for `channel`; empty when it has no record. */
export function filledPositions(full: DataStruct, rowIds: readonly number[] | null, channel: number): Set<number> {
  const mask = measuredRows(full)?.get(channel);
  const out = new Set<number>();
  if (!mask) return out;
  const n = rowIds ? rowIds.length : mask.length;
  for (let i = 0; i < n; i++) if (!mask[rowIds ? rowIds[i] : i]) out.add(i);
  return out;
}

/** The labels of the SIMS elements of `data` that have their own depths (the cells `blankFilledCells` leaves blank); empty for an ordinary sheet. */
export function filledElementNames(data: DataStruct | null | undefined): string[] {
  const masks = measuredRows(data);
  if (!masks || !data) return [];
  return [...masks.keys()].filter((c) => data.values.some((row, r) => !masks.get(c)![r] && Number.isFinite(row[c]))).map((c) => data.labels[c] || `Column ${c + 1}`);
}

/** `rangedAnalysisView` (the analysis view inside a row window) with the cells a SIMS element never measured left blank, for a tool
 *  that reads the rows itself (Tabulate, the radar and Smith charts). */
export function measuredRangedView(dataset: Dataset | null | undefined, range: RowRange | null | undefined): RangedView {
  const view = rangedAnalysisView(dataset, range);
  return dataset && view.data ? { ...view, data: blankFilledCells(dataset.data, view.data, view.rowIds) } : view;
}
