// Why a saved fit's subset cannot be replayed (a saved fit's re-run and
// recalculation, a recorded pipeline step): the same predicate the interactive
// fit modes call (lib/analysisRangeRule), over what the recipe recorded. A fit that
// recorded no subset has nothing to refuse here. Pure.

import { fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import { ROWS_MOVED_REASON, recordedRowsMoved } from "./recordedRangeShift";
import type { Dataset, FitSpec } from "./types";

/** The reason the recorded subset no longer applies to `ds`, or null. `points` (the finite
 *  pairs the replay resolved) adds the "fewer than the free parameters" check. */
export function fitReplayRefusal(ds: Dataset, spec: FitSpec, points?: number): string | null {
  const chosen = spec.fitRange;
  if (!chosen && spec.rowIds === undefined) return null;
  const rows = ds.data.time.length;
  if (recordedRowsMoved(chosen)) return `The saved fit's range cannot be replayed: ${ROWS_MOVED_REASON}.`;
  const shape = fitRangeShapeRefusal({
    range: chosen?.x ? { lo: chosen.x[0], hi: chosen.x[1] } : null,
    rowRange: chosen?.rows ? { from: chosen.rows[0], to: chosen.rows[1] } : null,
  }, rows);
  if (shape) return `The saved fit's range cannot be replayed: ${shape}`;
  if (spec.sourceRowCount !== undefined && spec.sourceRowCount !== rows) {
    return `The saved fit's rows no longer match the worksheet (${rows.toLocaleString()} rows now, ${spec.sourceRowCount.toLocaleString()} when fitted). Rows it fitted were deleted, or the sheet was sorted or replaced, so the curve is out of date: fit again to refresh it.`;
  }
  if (points === undefined) return null;
  const free = (spec.p0?.length ?? spec.params?.length ?? 0) - (spec.fixed?.filter(Boolean).length ?? 0) - (spec.constraints?.filter(Boolean).length ?? 0);
  const few = tooFewPoints(points, free);
  return few ? `The saved fit's range cannot be replayed: ${few}` : null;
}
