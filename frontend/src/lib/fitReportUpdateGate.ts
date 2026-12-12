// Can a linked fit report be updated from where it is? The worksheet export's "Update report" offers itself only
// when this says null; otherwise it names the reason beside the disabled choice. Pure: the same state the report's
// banner reads (lib/fitReportSheet.ts), no network.

import type { AnalysisResult } from "./analysisResult";
import { replaceBlockedReason } from "./committedOutputReopen";
import { FIT_REPORT_PRODUCER } from "./fitReportSheet";
import type { Dataset } from "./types";

/** The report result whose output is worksheet `id`, or undefined for any other sheet. */
export const reportResultOf = (results: readonly AnalysisResult[], id: string): AnalysisResult | undefined =>
  results.find((r) => r.producer.id === FIT_REPORT_PRODUCER.id && r.outputs.some((o) => o.datasetId === id));

/** The saved-fit result (a `fitSpec` reference) of worksheet `sourceId`: the recalculation route's handle. */
export const fitResultOf = (results: readonly AnalysisResult[], sourceId: string): AnalysisResult | undefined =>
  results.find((r) => r.settingsRef?.field === "fitSpec" && r.settingsRef.datasetId === sourceId);

/** Why report sheet `id` cannot be updated, in plain words; null when it can. */
export function reportUpdateBlocker(results: readonly AnalysisResult[], datasets: readonly Dataset[], id: string): string | null {
  const report = reportResultOf(results, id);
  if (!report) return "it is not a linked fit report";
  const sourceId = report.sources[0]?.datasetId;
  const source = datasets.find((d) => d.id === sourceId);
  if (!source) return "the worksheet this fit was made on is gone";
  const spec = source.fitSpec;
  if (!spec) return `"${source.name}" has no saved fit to recalculate`;
  if (spec.xKey === undefined || spec.yKey === undefined) return "its saved fit is a legacy one that does not record its X and Y channels; use Edit / Re-fit first";
  if (!sourceId || !fitResultOf(results, sourceId)) return `the fit of "${source.name}" is not in the results list, so there is nothing to recalculate`;
  const edited = replaceBlockedReason(report, datasets.find((d) => d.id === id));
  return edited ? `updating would add a new sheet instead of replacing this one (${edited})` : null;
}
