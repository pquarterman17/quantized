// The gate shared by "Create editable figure" and "Add to report" for a saved statistical figure draft.

import type { AnalysisResult, AnalysisResultTable } from "../lib/analysisResult";
import { snapshotResultState, type SnapshotResultState } from "../lib/analysisResultFreshness";
import type { StatisticalResultFigureDraft } from "../lib/statisticalResultFigures";
import { useApp } from "./useApp";

/** The saved result a statistical figure draft may be made from, with its freshness, or null (the reason
 *  is on the status line). The table-array identity is an optimistic-concurrency token: notes may change
 *  during lazy loading, but changed scientific output refuses. Shared by "Create editable figure" and
 *  "Add to report" (store/analysisResultReportFigure.ts), so the two cannot disagree on what is current. */
export function statisticalFigureSource(
  resultId: string,
  draft: StatisticalResultFigureDraft,
  expectedTables?: AnalysisResultTable[],
): { result: AnalysisResult; freshness: SnapshotResultState } | null {
  const state = useApp.getState();
  const result = state.analysisResults.find((item) => item.id === resultId);
  if (!result || (expectedTables !== undefined && result.tables !== expectedTables)) {
    state.setStatus("can't create statistical figure: the saved result changed while loading; reopen the result and try again", "danger");
    return null;
  }
  const freshness = snapshotResultState(result, state.datasets, state.analysisResults);
  if (result.stale || freshness === "out-of-date") {
    state.setStatus(`can't create a figure from ${result.name}: run the analysis again from its source first`, "danger");
    return null;
  }
  if (freshness === "pending") {
    state.setStatus(`can't create a figure from ${result.name}: load the full source worksheet first`, "danger");
    return null;
  }
  if (draft.data.metadata?.analysisResultId !== result.id) {
    state.setStatus("can't create statistical figure: the saved figure data is unavailable", "danger");
    return null;
  }
  return { result, freshness };
}
