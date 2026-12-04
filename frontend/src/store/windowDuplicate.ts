// The copy `duplicateWindow` appends (moved out of store/windows.ts under its size ceiling, unchanged).

import { newWindowGeometry } from "../lib/plotWindows";
import type { PlotWindow, PlotView } from "../lib/plotview";
import type { AppState } from "./useApp";
import { createPlotWindowDocument, plotWindowDatasetId } from "./windowDocuments";
import { maxZ } from "./windowFocus";

/** `src` duplicated as window `newId` with `view` and `title`. */
export function duplicateOf(s: AppState, src: PlotWindow, newId: string, view: PlotView, title: string): PlotWindow {
  const dup: PlotWindow = {
    id: newId,
    // Item 11: duplicating a snapshot window yields another snapshot
    // (kind + frozen bundle carried over) - never a live plot window
    // conjured from frozen data.
    kind: src.kind,
    title,
    datasetId: plotWindowDatasetId(src),
    geometry: newWindowGeometry(s),
    z: maxZ(s.plotWindows) + 1,
    winState: "normal",
    view,
    bg: src.bg,
    // Item 13: a duplicate joins the source's link group (matching how it
    // inherits `bg` - "clone this window" includes its comparison links).
    linkGroup: src.linkGroup,
    ...(src.linkYGroup != null ? { linkYGroup: src.linkYGroup } : {}),
    // A duplicate starts UNPINNED (item 14): pin is per-window protection
    // intent, not display config - inheriting it would silently grow an
    // all-pinned set where every Library click spawns a new window.
    pinned: false,
    ...(src.snapshot ? { snapshot: src.snapshot } : src.panel ? { panel: src.panel } : {}),
    ...(src.mapFigureId ? { mapFigureId: src.mapFigureId } : {}),
  };
  if (dup.kind === "plot") {
    dup.document = createPlotWindowDocument(newId, title, plotWindowDatasetId(src), view, {
      previous: src.document,
      freshIdentity: true, // else Save on the copy overwrites the ORIGINAL saved figure
    });
  }
  return dup;
}
