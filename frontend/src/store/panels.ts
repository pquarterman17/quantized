// Multi-dataset panel/overlay composite windows (MAIN_PLAN #19 v1): the
// Library's "Panel: side by side/stacked/grid" and "Panel: overlay (separate scales)"
// quick picks (>=2 selected rows) each open ONE new `kind:"panel"` window
// binding every selected dataset id + the picked layout. Composed into the
// ONE useApp store instance exactly like ./windows/./history/./reductions/
// ./reimport (read windows.ts's header first) — kept in its OWN file rather
// than added to windows.ts because that module sits AT its architecture.test.ts
// size-ratchet pin with zero headroom for a new action; `nextWindowId`/`maxZ`
// are exported from there so this slice places a panel window exactly like
// every other window-creating action does, with one shared id sequence.
//
// Dataset-removal pruning (item 19's "a removed dataset drops out of the
// panel") lives in `store/windowDocuments.ts`'s `pruneWindowDatasetRefs`, called from
// `store/useApp.ts`'s three removal sites (removeDataset/removeSelected/
// removeDatasets) — this file only builds the window, it never needs to
// prune one.
//
// Drag-to-rearrange follow-up: `reorderPanelDatasets` is the ONE mutation a
// cell-header drag drops into (`components/windows/PanelCell.tsx`); the pure
// splice lives in `lib/panelwindow.reorderPanelDatasetIds` so it's unit-
// testable without a store. `removeFromPanel` is the header ✕ chip's
// mutation, same shape.
//
// Undo: all three record ONE step before their `set()`, like every
// window-creating/-editing action in windows.ts (`plotWindows` is in the undo
// snapshot). A reorder/remove that would change nothing records nothing, so
// Ctrl+Z never lands on a phantom step.

import {
  dedupeWindowTitle,
  defaultPlotView,
  displayedWindowTitle,
  type PanelLayout,
  type PlotWindow,
} from "../lib/plotview";
import { channelAt, initialPanelCells, moveCell, removeCell, withoutSheets, type PanelCells } from "../lib/panelChannelCells";
import { panelWindowTitle } from "../lib/panelWindowModel";
import { newWindowGeometry } from "../lib/plotWindows";
import type { AppState } from "./useApp";
import { maxZ, nextWindowId } from "./windows";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

// Composite windows default larger than a plain plot window (`cascadeGeometry`'s
// 480x360) — they hold multiple sub-plots (or a merged overlay with a wider
// legend), so a sensible v1 default gives each panel real room immediately.
const PANEL_WIDTH = 760;
const PANEL_HEIGHT = 560;

export interface PanelsSlice {
  /** Open ONE new composite `kind:"panel"` window over `datasetIds` laid out
   *  per `layout` — the Library quick picks' + command-palette entries'
   *  shared entry point. Never focuses it (the caller does, same convention
   *  as `createWindow`); returns the new window's id. A no-op-ish call with
   *  an empty/1-item `datasetIds` still creates a window (the empty/
   *  single-panel placeholder renders instead of nothing) rather than
   *  silently failing — callers gate on ">=2 selected" themselves. */
  createPanelWindow: (datasetIds: string[], layout: PanelLayout) => string;
  /** Reorder-insert one cell within a composite panel window (drag-to-
   *  rearrange follow-up): splices the dataset id at `fromIndex` into
   *  `toIndex`'s slot (see `lib/panelwindow.reorderPanelDatasetIds`). A
   *  missing/non-panel window, a self-drop, or an out-of-range index is a
   *  no-op — never throws, never touches other windows. */
  reorderPanelDatasets: (windowId: string, fromIndex: number, toIndex: number) => void;
  /** Drop one dataset out of a composite panel window (the cell header's ✕
   *  chip) — the window tolerates shrinking down to a single cell or an
   *  empty panel (PanelPlotWindow's placeholder), same as dataset-removal
   *  pruning. A missing window/id is a no-op. */
  removeFromPanel: (windowId: string, datasetId: string) => void;
  /** Drop ONE cell (by index) of a panel window: the header's ✕ chip. Other cells of the same sheet stay. */
  removePanelCell: (windowId: string, index: number) => void;
}

export function createPanelsSlice(set: SliceSet, get: SliceGet): PanelsSlice {
  return {
    createPanelWindow: (datasetIds, layout) => {
      const id = nextWindowId();
      get().recordHistory("create panel window");
      set((s) => {
        const names = datasetIds
          .map((did) => s.datasets.find((d) => d.id === did)?.name)
          .filter((n): n is string => !!n);
        const title = dedupeWindowTitle(
          panelWindowTitle(layout, names),
          s.plotWindows.map((w) => displayedWindowTitle(w, s.datasets)),
        );
        const cells = initialPanelCells(datasetIds, s.datasets, layout); // one dataset: one panel per Y channel (F10)
        const win: PlotWindow = {
          id,
          kind: "panel",
          title,
          datasetId: null,
          geometry: newWindowGeometry(s, PANEL_WIDTH, PANEL_HEIGHT),
          z: maxZ(s.plotWindows) + 1,
          winState: "normal",
          view: defaultPlotView(), // unused by a panel window, like the item-17 document kinds
          bg: "theme",
          linkGroup: null, // cross-WINDOW link groups (item 13) are XY-plot-only
          pinned: false, // never a passive-retarget candidate anyway (kind-guarded)
          panel: { ...cells, layout },
        };
        return { plotWindows: [...s.plotWindows, win] };
      });
      return id;
    },
    reorderPanelDatasets: (windowId, fromIndex, toIndex) => {
      const panel = get().plotWindows.find((w) => w.id === windowId)?.panel;
      if (!panel) return;
      const next = moveCell(panel, fromIndex, toIndex); // a cell moves with its channel
      if (next === panel || sameCells(next, panel)) return;
      get().recordHistory("reorder panel");
      setPanelCells(set, windowId, next);
    },
    removeFromPanel: (windowId, datasetId) => {
      const panel = get().plotWindows.find((w) => w.id === windowId)?.panel;
      if (!panel?.datasetIds.includes(datasetId)) return;
      get().recordHistory("remove from panel");
      setPanelCells(set, windowId, withoutSheets(panel, new Set([datasetId])));
    },
    removePanelCell: (windowId, index) => {
      const panel = get().plotWindows.find((w) => w.id === windowId)?.panel;
      if (!panel || index < 0 || index >= panel.datasetIds.length) return;
      get().recordHistory("remove panel");
      setPanelCells(set, windowId, removeCell(panel, index));
    },
  };
}

const sameCells = (a: PanelCells, b: PanelCells): boolean =>
  a.datasetIds.length === b.datasetIds.length && a.datasetIds.every((id, i) => id === b.datasetIds[i] && channelAt(a, i) === channelAt(b, i));

function setPanelCells(set: SliceSet, windowId: string, cells: PanelCells): void {
  set((s) => ({
    plotWindows: s.plotWindows.map((w) => {
      if (w.id !== windowId || !w.panel) return w;
      const { cellChannels: _old, ...rest } = w.panel;
      void _old;
      return { ...w, panel: { ...rest, ...cells } };
    }),
  }));
}
