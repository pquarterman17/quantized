// Reopen a saved Time series result on the X window it read (lib/savedXRange.ts). Pure: no store, no React.
//
// FAIL CLOSED, like the recorded row range (lib/recordedRangeNav.ts): the window is a number span over the worksheet's X
// column, only meaningful while the source is the one the result was saved from. So the reopen is refused, with the
// reason, when the result is not current (the source changed or was re-imported), when its worksheet is missing or still
// loading, or when the worksheet's X column is no longer the one it was read on. Nothing is ever read on another span.

import type { AnalysisResult } from "./analysisResult";
import { readRecordedXRange, recordedXRangeLabel, X_RANGE_PARAM, type RecordedXRange } from "./savedXRange";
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
  const xName = source.data.metadata?.["x_column_name"];
  if (range.xName && typeof xName === "string" && xName !== range.xName) {
    return no(`The X column of “${source.name}” is now “${xName}”, not “${range.xName}” as when this result was saved, so ${label} would be other points.`);
  }
  if (!current) return no(`“${source.name}” has changed since this result was saved, so ${label} may now be other points. Run the analysis again.`);
  return { ok: true, datasetId: source.id, sourceName: source.name, range, label };
}
