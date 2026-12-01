// ONE freshness state for a committed single-source output, read by the result dialog's "Out of date" badge, its Diagnostics and
// (through `recordedRowsCurrent` + the computed-on view fingerprint) the replay actions (pass 29 C2).
//
// `staleDatasets` is a sticky session mark: a mask followed by "Unmask all rows" puts the source back exactly as the output was
// computed on, yet the mark stayed, so the badge said "Out of date" and listed a diagnostic while "Go to source rows" and
// "Open in tool" were enabled and correct. The output IS current when its source's analysis view is the one it was computed on
// and nothing else marked it (a re-run flag, a moved named range), so the mark is read through this. Pure: no store, no React.

import type { AnalysisResult } from "./analysisResult";
import { analysisDataFingerprint } from "./analysisResultFreshness";
import { isCommittedOutputResult } from "./committedOutputGraph";
import { recordedComputedOn } from "./committedOutputReopen";
import { recordedRowsCurrent } from "./recordedRangeNav";
import { planRecordedXRange } from "./recordedXRangeReplay";
import { X_RANGE_ROWS_PARAM } from "./recordedXWindowRows";
import { sameFingerprint } from "./textFingerprint";
import type { Dataset } from "./types";

export function committedOutputCurrent(result: AnalysisResult, datasets: readonly Dataset[]): boolean {
  if (!isCommittedOutputResult(result) || result.sources.length !== 1) return false;
  const source = datasets.find((dataset) => dataset.id === result.sources[0]!.datasetId);
  // An X-window output that holds the rows it read reads ONLY those rows: it is current exactly when the replay predicate
  // says so (a change outside the window leaves it Current, one inside makes it Out of date), so badge and replay never differ.
  if (result.parameters?.[X_RANGE_ROWS_PARAM] !== undefined && source && !source.pending) {
    const plan = planRecordedXRange(result, datasets, recordedRowsCurrent(result, datasets));
    if (plan) return plan.ok;
  }
  const computedOn = recordedComputedOn(result);
  if (!source || source.pending || computedOn === null) return false;
  return recordedRowsCurrent(result, datasets) && sameFingerprint(computedOn, analysisDataFingerprint(source));
}
