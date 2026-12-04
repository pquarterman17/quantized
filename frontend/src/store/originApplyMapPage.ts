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
import { dedupeWindowTitle, displayedWindowTitle, isDefaultWindowTitle } from "../lib/plotWindows";
import type { Dataset } from "../lib/types";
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

function nameMapWindow(set: SliceSet, get: SliceGet, id: string, name: string, dsName: string): void {
  const s = get();
  const win = s.plotWindows.find((w) => w.id === id);
  if (!win || (win.title !== "" && !isDefaultWindowTitle(win.title, dsName, s.originFigures))) return;
  const title = dedupeWindowTitle(name, s.plotWindows.filter((w) => w.id !== id).map((w) => displayedWindowTitle(w, s.datasets)));
  if (s.plotWindows.some((w) => w.id === id && w.title !== title)) set((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === id ? { ...w, title } : w)) }));
}

/** Open the dataset's map window, hide the plot pane that showed it by default and name the map window after the page. */
async function openAndName(
  m: typeof import("./windowLayoutMap"), set: SliceSet, get: SliceGet, layer: OriginFigureEntry, ds: Dataset, plotId: string | undefined,
): Promise<void> {
  const result = await m.openMapWindowFor(ds.id, layer.id);
  if (!result || "refused" in result) return;
  if (plotId) m.hidePlotPane(plotId);
  // The map window (the import opens one for a matrix book, this open may make another) carries the page's name
  // while its title is the computed one (the dataset's); a title the user typed is kept, and no plot window is
  // ever renamed for a map page.
  nameMapWindow(set, get, result.id, layer.figure.name || figureLabel(layer), ds.name);
}

/** The map layer and dataset a heat-map page `entry` opens, or null when `entry` is not such a page. */
export function mapPageTarget(get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs): { layer: OriginFigureEntry; ds: Dataset } | null {
  const layer = mapPageLayer(entry, get().originFigures);
  const ds = layer && get().datasets.find((d) => d.id === layer.datasetId);
  return layer && ds && libs.figureMapState(layer.figure, ds).stageTab === "map" ? { layer, ds } : null;
}

/** Apply the heat-map page `entry` belongs to; false (nothing done) when it is not one. The one undo step is the
 *  map window's own (`createDocumentWindow` records "create map window", as the menu's Open map window does): this
 *  records nothing in a windows layout, so a first Ctrl+Z never does nothing. Classic layout changes the active
 *  dataset and the stage tab, which is a step of its own. */
export function applyMapPage(set: SliceSet, get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs, label: string): boolean {
  const target = mapPageTarget(get, entry, libs);
  if (!target) return false;
  const { layer, ds } = target;
  const kind = layer.figure.map?.kind;
  set({ contourOn: kind === "contour" });
  if (get().layoutMode !== "windows") {
    get().recordHistory(label);
    get().setActive(ds.id); // classic: the one stage shows the Map tab
    set({ stageTab: "map" });
    return true;
  }
  const plot = get().plotWindows.find((w) => w.id === get().focusedWindowId && w.kind === "plot" && w.datasetId === ds.id);
  // windowLayoutMap is the one lazy module that reaches the layout: a static import of the layout ops here would put new
  // window-layout chunks on the eager preload list (bundle budget).
  void import("./windowLayoutMap").then((m) => openAndName(m, set, get, layer, ds, plot?.id)).catch(() => toast(`${figureLabel(layer)}: the map window did not open`, "info"));
  get().recordMacro(`Apply figure ${figureLabel(layer)}`, `qz.applyFigure(${lit(entry.id)})`);
  return true;
}
