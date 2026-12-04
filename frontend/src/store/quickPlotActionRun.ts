// The body of the Quick Plot action (bundle diet slice 39,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk. Its one
// caller, store/quickPlotRun.ts, reads the boolean it returns on the first call,
// so it imports store/moreActionsReady.ts. store/moreActionsLazy.ts is the eager
// proxy; store/quickPlotAction.ts keeps the interface and the doc comments.
import { createFigureDocument } from "../lib/figureDocument";
import { dedupeWindowTitle } from "../lib/plotview";
import { quickPlotAvailability, quickPlotFigureSeed } from "../lib/quickPlot";
import { quickFigureOverlayDataset } from "../lib/quickFigureSeriesX";
import { nextFigureId } from "./figureLifecycle";
import { nextDatasetId } from "./idSeq";
import type { QuickPlotActionSlice } from "./quickPlotAction";
import type { AppState } from "./useApp";
import { withPlotWindowDocument } from "./windowDocuments";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type QuickPlotActionRun = QuickPlotActionSlice;

export function createQuickPlotActionRun(set: SliceSet, get: SliceGet): QuickPlotActionRun {
  return {
    quickPlotDataset: (datasetId, withhold, seriesX) => {
      const state = get();
      const dataset = state.datasets.find((d) => d.id === datasetId);
      if (!dataset) {
        set({ status: "Quick Plot unavailable: dataset not found" });
        return false;
      }
      const availability = quickPlotAvailability(dataset);
      if (!availability.available) {
        set({ status: `Quick Plot unavailable for "${dataset.name}": ${availability.reason}` });
        return false;
      }
      const seed = seriesX ?? quickPlotFigureSeed(dataset, state.techniqueViewMemory, withhold);
      // The overlay joins `datasets` in the SAME set() as the figure, after
      // createWindow's snapshot, so the one undo removes it too.
      const overlay = seriesX ? quickFigureOverlayDataset(nextDatasetId(), dataset, seriesX.overlay) : null;
      const boundId = overlay?.id ?? dataset.id;
      const name = dedupeWindowTitle(seed.name, state.editableFigures.map((f) => f.name));
      const windowId = state.createWindow(boundId, seed.view, name); // the gesture's one recordHistory
      const id = nextFigureId();
      const document = createFigureDocument({ id, name, datasetId: boundId, view: seed.view, errors: seed.errors });
      set((current) => ({
        ...(overlay ? { datasets: [...current.datasets, overlay] } : {}),
        editableFigures: [...current.editableFigures, document],
        plotWindows: current.plotWindows.map((w) =>
          w.id === windowId ? withPlotWindowDocument(w, document) : w,
        ),
        status: `created "${document.name}" from Quick Plot`,
      }));
      get().focusWindow(windowId);
      return true;
    },
  };
}
