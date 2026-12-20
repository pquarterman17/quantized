// Pure helpers of the shared batch shell (AnalysisBatchControls.tsx), kept out of the component for its 400-line ceiling.

import type { AnalysisSelection, AnalysisSelectionIssue } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";

/** The "statistics" input contract over a selection: analysis-view rows, no
 *  plot roles (every channel a candidate; the tool reads its columns by name). */
export function statisticsSelection(selection: AnalysisSelection, datasets: readonly Dataset[]): AnalysisSelection {
  const width = new Map(datasets.map((dataset) => [dataset.id, dataset.data.labels.length]));
  return {
    ...selection,
    items: selection.items.map((item) => ({
      ...item, xKey: null, yKeys: Array.from({ length: width.get(item.datasetId) ?? 0 }, (_v, index) => index),
      errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: null, roi: null, columnBinding: undefined,
    })),
  };
}


/** The worksheets refused because a column the batch reads (the first worksheet's X / Y / error) is missing, doubled
 *  or in another unit there (lib/analysisSelectionBind.ts): worksheet id -> the reason. They are listed as Failed
 *  rows with it and do NOT stop the others. */
export function bindingRefusals(selection: AnalysisSelection, issues: readonly AnalysisSelectionIssue[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const issue of issues) {
    if (issue.severity === "error" && selection.items.some((i) => i.datasetId === issue.datasetId && i.columnBinding?.refusal === issue.message)) out.set(issue.datasetId, issue.message);
  }
  return out;
}
