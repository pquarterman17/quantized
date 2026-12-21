// A dataset's analysis view cut to the measured rows of a SIMS element (see measuredRows.ts). Kept apart from it so the plot's
// eager path does not pull the row-state and split code in.

import { sliceDataStruct } from "./datasetsplit";
import { curvePointRows, measuredRows } from "./measuredRows";
import { analysisRowIds } from "./rowstate";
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
