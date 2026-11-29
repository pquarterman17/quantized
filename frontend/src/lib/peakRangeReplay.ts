// Replaying the subset range a saved peak table was found and fitted on (a saved
// result's "Edit / Re-fit…"). The table records the range the user chose
// (`PeakTableProvenance.fitRange`); the replay is refused, with the reason, when it no
// longer fits the worksheet, and is never widened to the whole data. Pure.

import type { AnalysisSelectionItem } from "./analysisSelection";
import { fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import type { PeakTable } from "./peakTable";
import { peakTableMatchesData } from "./peakTableFreshness";
import { analysisSubsetRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

/** The fewest points the peak finder reads. */
export const MIN_PEAK_POINTS = 5;

export type PeakRangeReplay =
  | { ok: true; patch: Pick<AnalysisSelectionItem, "range" | "rowRange" | "rowIds"> | null }
  | { ok: false; reason: string };

/** The range to reopen Peaks on for `table` over `ds` (`patch` null: the table recorded no subset),
 *  or why it cannot be replayed. `xKey` is the X column the rerun will read. */
export function peakRangeReplay(ds: Dataset, table: PeakTable | null | undefined, xKey: number | null): PeakRangeReplay {
  const chosen = table?.provenance.fitRange;
  if (!table || !chosen) return { ok: true, patch: null };
  const range = chosen.x ? { lo: chosen.x[0], hi: chosen.x[1], source: "typed" as const } : null;
  const rowRange = chosen.rows ? { from: chosen.rows[0], to: chosen.rows[1] } : null;
  const no = (why: string): PeakRangeReplay => ({ ok: false, reason: `The saved peak range cannot be replayed: ${why}` });
  const shape = fitRangeShapeRefusal({ range, rowRange }, ds.data.time.length, "peak range");
  if (shape) return no(shape);
  if (!peakTableMatchesData(table, ds)) return no("the data it was fitted on has changed.");
  const points = analysisSubsetRows(ds, { rowIds: null, range, rowRange, xKey }).length;
  const few = tooFewPoints(points, MIN_PEAK_POINTS, "peak range", "points");
  return few ? no(few) : { ok: true, patch: { range, rowRange, rowIds: null } };
}
