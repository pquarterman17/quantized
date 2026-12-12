// Can a linked fit report be updated from where it is? The worksheet export's "Update report" offers itself only
// when this says null; otherwise it names the reason beside the disabled choice. Pure: the same state the report's
// banner reads (lib/fitReportSheet.ts), no network.

import type { AnalysisResult } from "./analysisResult";
import type { Dataset } from "./types";

/** `FIT_REPORT_PRODUCER.id` (lib/fitReportSheet.ts), restated so this file pulls in none of that module; a test pins them equal. */
export const REPORT_PRODUCER_ID = "curvefit-report";

/** The report result whose output is worksheet `id`, or undefined for any other sheet. */
export const reportResultOf = (results: readonly AnalysisResult[], id: string): AnalysisResult | undefined =>
  results.find((r) => r.producer.id === REPORT_PRODUCER_ID && r.outputs.some((o) => o.datasetId === id));

/** The saved-fit result (a `fitSpec` reference) of worksheet `sourceId`: the recalculation route's handle. */
export const fitResultOf = (results: readonly AnalysisResult[], sourceId: string): AnalysisResult | undefined =>
  results.find((r) => r.settingsRef?.field === "fitSpec" && r.settingsRef.datasetId === sourceId);

/** What an update needs: the report's result and the fit's result (the recalculation route's handle). */
export interface ReportUpdateTarget { reportResultId: string; fitResultId: string }

/** The handles to update report sheet `id` with, or why it cannot be updated, in plain words. */
export function reportUpdateTarget(results: readonly AnalysisResult[], datasets: readonly Dataset[], id: string): ReportUpdateTarget | { blocked: string } {
  const report = reportResultOf(results, id);
  if (!report) return { blocked: "it is not a linked fit report" };
  const sourceId = report.sources[0]?.datasetId;
  const source = datasets.find((d) => d.id === sourceId);
  if (!source) return { blocked: "the worksheet this fit was made on is gone" };
  const spec = source.fitSpec;
  if (!spec) return { blocked: `"${source.name}" has no saved fit to recalculate` };
  if (spec.xKey === undefined || spec.yKey === undefined) return { blocked: "its saved fit is a legacy one that does not record its X and Y channels; use Edit / Re-fit first" };
  const fit = sourceId ? fitResultOf(results, sourceId) : undefined;
  if (!fit) return { blocked: `the fit of "${source.name}" is not in the results list, so there is nothing to recalculate` };
  return { reportResultId: report.id, fitResultId: fit.id };
}

/** Why report sheet `id` cannot be updated; null when it can. */
export function reportUpdateBlocker(results: readonly AnalysisResult[], datasets: readonly Dataset[], id: string): string | null {
  const t = reportUpdateTarget(results, datasets, id);
  return "blocked" in t ? t.blocked : null;
}
