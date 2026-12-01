// Reopen a saved Time series result on the X window it read (lib/savedXRange.ts). Pure: no store, no React.
//
// FAIL CLOSED, like the recorded row range (lib/recordedRangeNav.ts): the window is a number span over the worksheet's X
// column, only meaningful while the source is the one the result was saved from. So the reopen is refused, with the
// reason, when the result is not current (the source changed or was re-imported), when its worksheet is missing or still
// loading, or when the worksheet's X column is no longer the one it was read on. Nothing is ever read on another span.

import type { AnalysisResult } from "./analysisResult";
import { analysisDataFingerprint } from "./analysisResultFreshness";
import { isCommittedOutputResult } from "./committedOutputGraph";
import { recordedComputedOn } from "./committedOutputReopen";
import { readSourceRows } from "./readRowsView";
import { X_RANGE_ROWS_PARAM, readXWindowRowsFingerprint, xWindowRowsFingerprint } from "./recordedXWindowRows";
import { readRecordedXRange, recordedXRangeLabel, X_RANGE_PARAM, type RecordedXRange } from "./savedXRange";
import { sameFingerprint } from "./textFingerprint";
import type { Dataset } from "./types";

export type RecordedXPlan =
  | { ok: true; datasetId: string; sourceName: string; range: RecordedXRange; label: string }
  | { ok: false; reason: string };

/** The plan for `result`'s recorded X window, or null when it recorded none. `current` is `recordedRowsCurrent`. */
export function planRecordedXRange(result: AnalysisResult, datasets: readonly Dataset[], current: boolean): RecordedXPlan | null {
  const raw = result.parameters?.[X_RANGE_PARAM];
  if (raw === undefined) return null;
  const no = (reason: string): RecordedXPlan => ({ ok: false, reason });
  const range = readRecordedXRange(raw);
  if (!range) return no("Its recorded X range cannot be read, so the tool is not reopened on it.");
  const label = recordedXRangeLabel(range);
  const source = datasets.find((d) => d.id === result.sources[0]?.datasetId);
  if (!source) return no(`The source worksheet no longer exists, so ${label} cannot be put back.`);
  if (source.pending) return no(`“${source.name}” is still loading: open it, then try again.`);
  if (range.col !== undefined && range.col >= 0) {
    // A window on a chosen column (Fit model's predictor): that column, by index AND name, must still be there.
    const now = source.data.labels[range.col];
    if (now === undefined || (range.xName && now !== range.xName)) {
      return no(`The column this X range was read on (${range.xName ? `“${range.xName}”` : `column ${range.col + 1}`}) is no longer column ${range.col + 1} of “${source.name}”${now === undefined ? "" : ` (it is “${now}”)`}, so ${label} would be other points.`);
    }
  } else {
    const xName = source.data.metadata?.["x_column_name"];
    if (range.xName && typeof xName === "string" && xName !== range.xName) {
      return no(`The X column of “${source.name}” is now “${xName}”, not “${range.xName}” as when this result was saved, so ${label} would be other points.`);
    }
  }
  // The window's OWN rows decide (owner decision 2026-12-01): an output that recorded the rows it read is refused exactly when
  // those rows (their source row, values and row state) differ now, whatever else in the sheet changed, an exclusion or Data
  // Filter change outside the window included. An exclusion, un-exclusion or filter change INSIDE it still differs.
  const committed = isCommittedOutputResult(result);
  const recorded = committed ? readXWindowRowsFingerprint(result.parameters?.[X_RANGE_ROWS_PARAM]) : null;
  if (recorded !== null) {
    if (!sameFingerprint(recorded, xWindowRowsFingerprint(source, range))) {
      return no(`The rows of “${source.name}” inside ${label} (their values, or whether they are excluded or filtered out) are not the ones this result read when it was saved, so ${label} would be other rows. Run the analysis again.`);
    }
    return { ok: true, datasetId: source.id, sourceName: source.name, range, label };
  }
  if (!current) return no(`“${source.name}” has changed since this result was saved, so ${label} may now be other points. Run the analysis again.`);
  // An output saved before the window's rows were recorded keeps the stricter rule: its own freshness (`current`) is the raw
  // source fingerprint and cannot see an exclusion or a Data Filter change, while a window is read on the analysis VIEW. So the
  // view must be the one the output was computed on, anywhere in the sheet.
  if (committed && !sameFingerprint(recordedComputedOn(result), analysisDataFingerprint(source))) {
    return no(`The rows of “${source.name}” that count (exclusions, Data Filter) or its data changed since this result was saved, so ${label} would be other rows. Run the analysis again.`);
  }
  return { ok: true, datasetId: source.id, sourceName: source.name, range, label };
}

export type RecordedXRowsPlan =
  | { ok: true; datasetId: string; sourceName: string; rows: number[]; label: string }
  | { ok: false; reason: string };

/** "Go to source rows" for a saved OUTPUT worksheet that read an X window: the source rows the tool read, or why not. The one
 *  predicate above decides (same refusals as a snapshot's reopen: the source changed, its X column moved); the rows are then
 *  the analysis view's rows inside the window, exactly `readRowsView`'s (excluded and filtered rows were never read). Null when
 *  the result recorded no X window. */
export function planRecordedXRows(result: AnalysisResult, datasets: readonly Dataset[], current: boolean): RecordedXRowsPlan | null {
  const plan = planRecordedXRange(result, datasets, current);
  if (!plan || !plan.ok) return plan;
  const source = datasets.find((d) => d.id === plan.datasetId)!;
  const rows = readSourceRows(source, { x: plan.range });
  if (!rows.length) return { ok: false, reason: `No row of “${plan.sourceName}” lies in ${plan.label} now, so there is nothing to select.` };
  return { ok: true, datasetId: plan.datasetId, sourceName: plan.sourceName, rows, label: plan.label };
}
