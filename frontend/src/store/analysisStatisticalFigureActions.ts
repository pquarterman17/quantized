import type { AnalysisResultTable } from "../lib/analysisResult";
import { createFigureDocument } from "../lib/figureDocument";
import { dedupeWindowTitle } from "../lib/plotview";
import type { StatisticalResultFigureDraft } from "../lib/statisticalResultFigures";
import { nextFigureId } from "./figureLifecycle";
import { statisticalFigureSource } from "./statisticalFigureSource";
import { useApp } from "./useApp";
import { withPlotWindowDocument } from "./windowDocuments";

/** Materialize one saved statistical table view as a normal editable frozen figure. */
export function createAnalysisStatisticalFigure(
  resultId: string,
  draft: StatisticalResultFigureDraft,
  expectedTables?: AnalysisResultTable[],
): string | null {
  const state = useApp.getState();
  const gate = statisticalFigureSource(resultId, draft, expectedTables);
  if (!gate) return null;
  const { result, freshness } = gate;
  const id = nextFigureId();
  const name = dedupeWindowTitle(draft.name, state.editableFigures.map((figure) => figure.name));
  // Construct before mutating the store: an unexpected invalid snapshot must
  // not strand a blank window. createWindow then owns the gesture's single
  // history snapshot and every later mutation joins that same undo unit.
  const snapshot = { ...draft.data, metadata: {
    ...draft.data.metadata,
    snapshotResultState: freshness,
    sourceDatasetId: result.sources[0]?.datasetId ?? null,
    sourceFingerprint: result.sourceFingerprint ?? null,
  } };
  const document = createFigureDocument({
    id,
    name,
    datasetId: null,
    view: draft.view,
    mark: draft.mark,
    errors: draft.errors,
    data: { mode: "frozen", snapshot, frozenAt: new Date().toISOString() },
  });
  const windowId = state.createWindow(null, draft.view, name);
  useApp.setState((current) => ({
    editableFigures: [...current.editableFigures, document],
    plotWindows: current.plotWindows.map((window) =>
      window.id === windowId ? withPlotWindowDocument(window, document) : window),
    status: `created editable figure "${name}" from ${result.name}`,
  }));
  useApp.getState().focusWindow(windowId);
  return windowId;
}
