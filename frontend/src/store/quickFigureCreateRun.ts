// The body of Quick Figure Builder's commit (bundle diet slice 39,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk. Its callers
// are the Quick Figure Builder workshop and the Quick Plot template apply, both
// lazy, and both read the boolean it returns on the first call, so both import
// store/moreActionsReady.ts. store/moreActionsLazy.ts is the eager proxy;
// store/quickFigureCreate.ts keeps the interface and the doc comments.
import { createFigureDocument } from "../lib/figureDocument";
import { dedupeWindowTitle } from "../lib/plotview";
import { quickFigureCommit } from "../lib/quickFigureCommit";
import { canCreateQuickFigure } from "../lib/quickFigureMapping";
import { quickFigureOverlayDataset } from "../lib/quickFigureSeriesX";
import { nextFigureId } from "./figureLifecycle";
import { nextDatasetId } from "./idSeq";
import type { QuickFigureCreateSlice } from "./quickFigureCreate";
import type { AppState } from "./useApp";
import { withPlotWindowDocument } from "./windowDocuments";
import { overlaysNow } from "./windowOverlaysLazy";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type QuickFigureCreateRun = QuickFigureCreateSlice;

export function createQuickFigureCreateRun(set: SliceSet, get: SliceGet): QuickFigureCreateRun {
  return {
    createQuickFigureFromMapping: (datasetId, mapping, style, look) => {
      const state = get();
      const dataset = state.datasets.find((d) => d.id === datasetId);
      if (!dataset) {
        set({ status: "Quick Figure Builder unavailable: dataset not found" });
        return false;
      }
      const gate = canCreateQuickFigure(dataset, mapping);
      if (!gate.ok) {
        set({ status: `Quick Figure Builder unavailable: ${gate.reason}` });
        return false;
      }
      // Minted first so the Label role's annotation group id is unique per figure.
      const id = nextFigureId();
      const pieces = quickFigureCommit(dataset, mapping, style, `quick-labels-${id}`, look);
      // Per-series X: the figure binds to a NEW overlay dataset
      // (lib/quickFigureSeriesX.ts). It joins `datasets` in the SAME set()
      // as the figure below, after createWindow's snapshot, so the one undo
      // removes it too; the source worksheet itself is never touched.
      const overlay = pieces.overlay && quickFigureOverlayDataset(nextDatasetId(), dataset, pieces.overlay);
      const boundId = overlay?.id ?? dataset.id;
      const name = dedupeWindowTitle(pieces.name, state.editableFigures.map((f) => f.name));
      const windowId = state.createWindow(boundId, pieces.view, name); // the gesture's one recordHistory
      // A saved result's fit (Build source figure) rides along only onto the very
      // worksheet it was evaluated on -- never onto a per-series-X overlay copy.
      // ...and only when the mapping the user confirmed still draws it (its Y
      // shown on its own X): a section never placed would only be "left out".
      const offered = state.quickFigureBuilderDatasetId === datasetId && boundId === datasetId
        ? state.quickFigureBuilderOverlays ?? undefined
        : undefined;
      const overlays = offered && overlaysNow()?.placedSection(offered, dataset, pieces.view);
      const document = createFigureDocument({
        id,
        name,
        datasetId: boundId,
        view: pieces.view,
        mark: pieces.mark,
        // Bindings-owned: the constructor drops `view.groupKey`, and the
        // window's view is re-projected from THIS document just below, so the
        // Grouping role must ride the explicit argument to reach the legend.
        groupKey: pieces.view.groupKey,
        errors: pieces.errors,
        overlays,
      });
      set((current) => ({
        ...(overlay ? { datasets: [...current.datasets, overlay] } : {}),
        editableFigures: [...current.editableFigures, document],
        plotWindows: current.plotWindows.map((w) =>
          w.id === windowId ? withPlotWindowDocument(w, document) : w,
        ),
        status: `created "${document.name}" from Quick Figure Builder`,
      }));
      get().focusWindow(windowId);
      return true;
    },
  };
}
