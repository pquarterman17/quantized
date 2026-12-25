// A recorded fit keeps the X extent of the points it used (`range`). Replayed on a file that reaches further, the
// extent still limits the fit: said, so those points are never left out silently. A range the user chose
// (`fitRange`, picked rows) is not this: it is what they asked for.

import { dropGapRows } from "./api/finitePairs";
import { measuredAnalysisData } from "./measuredCut";
import type { Dataset, FitSpec } from "./types";

export function fitWindowNote(ds: Dataset, spec: FitSpec): string | null {
  const data = measuredAnalysisData(ds); // a filled SIMS row is not a point
  if (!data || !spec.range || spec.fitRange || spec.rowIds !== undefined || spec.yKey === undefined) return null;
  const x = spec.xKey == null ? data.time : data.values.map((row) => row[spec.xKey!]);
  const [lo, hi] = spec.range;
  const out = dropGapRows(x, data.values.map((row) => row[spec.yKey!])).x.filter((v) => v < lo || v > hi).length;
  return out ? `${out} point${out === 1 ? "" : "s"} outside the recorded fit window (X ${lo} to ${hi}) left out` : null;
}
