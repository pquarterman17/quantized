// An Origin heat-map PAGE opens as ONE window: the map (F-378).
//
// A decoded matrix map (`OriginFigure.map`, no x/y/z) is not a line plot: the page's axes, titles, notes and colour scale
// belong to the map window, which reads them from the figure itself (`lib/mapPageView.ts`). So applying such a page
//  - never installs its axes, titles or notes on the XY plot window (they drew the matrix's Z column as a zigzag);
//  - opens (or brings forward) the dataset's map window and hides the plot window that showed the same data by default
//    (its record stays: the store keeps one plot window, and Window > reopen brings the pane back);
//  - treats the page's colour-bar layer (`map_colorbar_of`) as part of the map layer, never as a panel of its own.
// A page with any other layer (curves, a second real map) is not this case and keeps what it did before.
// Lazy: loaded with the Origin apply chunk, never eagerly.

import { lit } from "../lib/macro";
import { figureLabel, figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import type { OriginApplyLibs } from "./originApplyLibs";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The map layer `entry` stands for when its page is a heat-map page, else null. */
export function mapPageLayer(entry: OriginFigureEntry, all: OriginFigureEntry[]): OriginFigureEntry | null {
  const family = figureLayerFamily(entry, all);
  const maps = family.filter((m) => m.figure.map && m.figure.map.z === undefined && !m.figure.curves?.length && m.figure.map_colorbar_of === undefined);
  const bars = family.filter((m) => m.figure.map_colorbar_of !== undefined);
  if (maps.length !== 1 || maps.length + bars.length !== family.length) return null;
  return bars.every((b) => b.figure.map_colorbar_of === maps[0].figure.layer) ? maps[0] : null;
}

/** Apply the heat-map page `entry` belongs to; false (nothing done) when it is not one. */
export function applyMapPage(set: SliceSet, get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs): boolean {
  const layer = mapPageLayer(entry, get().originFigures);
  const ds = layer && get().datasets.find((d) => d.id === layer.datasetId);
  if (!layer || !ds || libs.figureMapState(layer.figure, ds).stageTab !== "map") return false;
  const kind = layer.figure.map?.kind;
  set({ contourOn: kind === "contour" });
  if (get().layoutMode !== "windows") {
    get().setActive(ds.id); // classic: the one stage shows the Map tab
    set({ stageTab: "map" });
    return true;
  }
  const plot = get().plotWindows.find((w) => w.id === get().focusedWindowId && w.kind === "plot" && w.datasetId === ds.id);
  // windowLayoutMap is the one lazy module that reaches the layout: a static import of the layout ops here would put new
  // window-layout chunks on the eager preload list (bundle budget).
  void import("./windowLayoutMap")
    .then(async (m) => {
      const result = await m.openMapWindowFor(ds.id);
      if (result && !("refused" in result) && plot) m.hidePlotPane(plot.id);
    })
    .catch(() => toast(`${figureLabel(layer)}: the map window did not open`, "info"));
  get().recordMacro(`Apply figure ${figureLabel(layer)}`, `qz.applyFigure(${lit(entry.id)})`);
  return true;
}
