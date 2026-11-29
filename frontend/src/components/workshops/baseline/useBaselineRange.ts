// Baseline's subset range, as the estimate reads it (split out of useBaseline.ts). The range
// itself lives on the tool's own analysis-selection item and is edited by the shared range
// section (analysisselection/AnalysisRangeSection); this hook only
//   * gives the estimate a key of it, so an estimate made over other rows is stale;
//   * hands the run the item as it is NOW (after an async edge), never a captured one;
//   * restores the range a reopened result was estimated over, and refuses, with the reason,
//     when it no longer fits the worksheet (never widening to the whole data).
// Blank outside the range: a range-bounded estimate is full length with a null at every other
// row (placeOnSourceRows), so the overlay and the subtracted column line up by SOURCE row.

import { BASELINE_WORDS, type RecordedRange } from "../../../lib/baselineRangeReplay";
import { placeOnSourceRows } from "../../../lib/rangeColumnWrite";
import type { Dataset } from "../../../lib/types";
import { selectionItemForTool, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRestoredRange } from "../analysisselection/useRestoredRange";
import { hasBaselineSubset, type BaselineSubset } from "./baselineInput";

/** `values` (one per row of the range) placed on the worksheet's rows; null everywhere else. */
export function expandToRows(values: readonly (number | null)[], rows: readonly number[] | undefined, total: number): (number | null)[] {
  if (!rows) return [...values];
  return placeOnSourceRows(total, rows, values.map((v) => v ?? NaN)).map((v) => (Number.isNaN(v) ? null : v));
}

/** The range chosen for `datasetId` in Baseline, read fresh (null: the whole worksheet). */
export const currentBaselineSubset = (datasetId: string): BaselineSubset | null => {
  const item = selectionItemForTool("baseline", datasetId);
  return item && hasBaselineSubset(item) ? item : null;
};

/** The range a batch ("Apply to N selected") shares: an X range only. A row range or picked rows mean different
 *  points on each worksheet, so they are refused (a string is the reason), never applied to the wrong rows. */
export function sharedBatchSubset(activeId: string): BaselineSubset | null | string {
  const own = currentBaselineSubset(activeId);
  if (!own) return null;
  if (own.rowRange || own.rowIds || !own.range) {
    return "The baseline range is a set of worksheet rows, which mean different points on each selected worksheet. Use an X range, or Whole data, to apply to several.";
  }
  return { rowIds: null, rowRange: null, range: own.range };
}

export function useBaselineRange(active: Dataset | null, recorded: RecordedRange | null, xKey: number | null) {
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "baseline")?.items.find((entry) => entry.datasetId === active?.id) ?? null);
  const key = item && hasBaselineSubset(item) ? JSON.stringify([item.range, item.rowRange, item.rowIds]) : "";
  // Open in Baseline: the recorded range; one that no longer fits stays refused until another is chosen.
  const replayBlock = useRestoredRange("baseline", active, item, recorded, xKey, BASELINE_WORDS, key);
  // A refusal is part of what the estimate was computed under: releasing it ("Whole data") changes the key, so the old refusal is dropped at once.
  return { key: replayBlock ? `${key}#refused` : key, replayBlock };
}
