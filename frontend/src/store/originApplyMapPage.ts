// An Origin heat-map PAGE opens as ONE window: the map (F-378).
//
// A decoded matrix map (`OriginFigure.map`, no x/y/z) is not a line plot: the page's axes, titles, notes and colour scale
// belong to the map window, which reads them from the figure itself (`lib/mapPageView.ts`). So applying such a page
//  - never installs its axes, titles or notes on the XY plot window (they drew the matrix's Z column as a zigzag);
//  - opens (or brings forward) the dataset's map window and hides the plot window that showed the same data by default
//    (its record stays: the store keeps one plot window, and Window > reopen brings the pane back);
//  - treats the page's colour-bar layer (`map_colorbar_of`) as part of the map layer, never as a panel of its own.
// A page of several maps opens one map window per map layer, each in its own layer's look. A page with any other layer
// (curves) is not this case and keeps what it did before.
// Lazy: loaded with the Origin apply chunk, never eagerly.

import { lit } from "../lib/macro";
import { figureLabel, figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import { windowShowsPage } from "../lib/originSamePage";
import type { OriginApplyLibs } from "./originApplyLibs";
import { startOriginView } from "./originApplyReset";
import { dedupeWindowTitle, displayedWindowTitle, isDefaultWindowTitle } from "../lib/plotWindows";
import type { Dataset } from "../lib/types";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The map layers of `entry`'s page when every layer of it is a heat map (or the colour bar of one), else none: a page of
 *  four maps is four map layers, a page with a curve layer among them is not this case. */
export function mapPageLayers(entry: OriginFigureEntry, all: OriginFigureEntry[]): OriginFigureEntry[] {
  const family = figureLayerFamily(entry, all);
  const maps = family.filter((m) => m.figure.map && m.figure.map.z === undefined && !m.figure.curves?.length && m.figure.map_colorbar_of === undefined);
  const bars = family.filter((m) => m.figure.map_colorbar_of !== undefined);
  if (!maps.length || maps.length + bars.length !== family.length) return [];
  return bars.every((b) => maps.some((m) => m.figure.layer === b.figure.map_colorbar_of)) ? maps : [];
}

/** The one map layer `entry`'s page is, when it is a one-map heat-map page, else null. */
export const mapPageLayer = (entry: OriginFigureEntry, all: OriginFigureEntry[]): OriginFigureEntry | null => {
  const maps = mapPageLayers(entry, all);
  return maps.length === 1 ? maps[0] : null;
};

function nameMapWindow(set: SliceSet, get: SliceGet, id: string, name: string, dsName: string): void {
  const s = get();
  const win = s.plotWindows.find((w) => w.id === id);
  if (!win || (win.title !== "" && !isDefaultWindowTitle(win.title, dsName, s.originFigures))) return;
  const title = dedupeWindowTitle(name, s.plotWindows.filter((w) => w.id !== id).map((w) => displayedWindowTitle(w, s.datasets)));
  if (s.plotWindows.some((w) => w.id === id && w.title !== title)) set((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === id ? { ...w, title } : w)) }));
}

/** Open the dataset's map window, hide the plot pane that showed it by default and name the map window after the page. */
async function openAndName(
  m: typeof import("./windowLayoutMap"), set: SliceSet, get: SliceGet, layer: OriginFigureEntry, ds: Dataset, plotId: string | undefined, many: boolean,
): Promise<void> {
  const result = await m.openMapWindowFor(ds.id, layer.id);
  if (!result || "refused" in result) return;
  if (plotId) m.hidePlotPane(plotId);
  // The map window (the import opens one for a matrix book, this open may make another) carries the page's name
  // while its title is the computed one (the dataset's); a title the user typed is kept, and no plot window is
  // ever renamed for a map page.
  nameMapWindow(set, get, result.id, many ? figureLabel(layer) : layer.figure.name || figureLabel(layer), ds.name); // a page of several maps names each after its layer
}

/** One undo step for a page of several maps: each new map window records its own "create map window" step, so the steps
 *  from index `from` on are folded into the first of them (its snapshot is the state before the page opened anything).
 *  Only that label is touched; a step of any other kind stays where it is. */
function foldWindowSteps(set: SliceSet, from: number): void {
  set((s) => {
    const mine = (e: AppState["history"][number]): boolean => e.label === "create map window";
    const keep = s.history.slice(0, from);
    const rest = s.history.slice(from);
    const first = rest.findIndex(mine);
    return first < 0 ? {} : { history: [...keep, ...rest.filter((e, i) => i <= first || !mine(e))] };
  });
}

/** The map layers and datasets a heat-map page `entry` opens (one per map layer), or none when `entry` is not such a page
 *  or any of its layers cannot be drawn as a map (all or nothing: a half-opened page is worse than the XY apply). */
export function mapPageTargets(get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs): { layer: OriginFigureEntry; ds: Dataset }[] {
  const out: { layer: OriginFigureEntry; ds: Dataset }[] = [];
  for (const layer of mapPageLayers(entry, get().originFigures)) {
    const ds = get().datasets.find((d) => d.id === layer.datasetId);
    if (!ds || libs.figureMapState(layer.figure, ds).stageTab !== "map") return [];
    out.push({ layer, ds });
  }
  return out;
}

/** The first map layer and dataset of a heat-map page `entry`, or null when `entry` is not such a page. */
export const mapPageTarget = (get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs): { layer: OriginFigureEntry; ds: Dataset } | null =>
  mapPageTargets(get, entry, libs)[0] ?? null;

/** Apply the heat-map page `entry` belongs to; false (nothing done) when it is not one. The one undo step is the
 *  map window's own (`createDocumentWindow` records "create map window", as the menu's Open map window does): this
 *  records nothing in a windows layout, so a first Ctrl+Z never does nothing. Classic layout changes the active
 *  dataset and the stage tab, which is a step of its own. */
export function applyMapPage(set: SliceSet, get: SliceGet, entry: OriginFigureEntry, libs: OriginApplyLibs, label: string): boolean {
  const targets = mapPageTargets(get, entry, libs);
  if (!targets.length) return false;
  const { layer, ds } = targets[0];
  const kind = layer.figure.map?.kind;
  set({ contourOn: kind === "contour" });
  if (get().layoutMode !== "windows") {
    get().recordHistory(label);
    const page = new Set(figureLayerFamily(entry, get().originFigures).map((m) => m.id));
    startOriginView(set, get, ds.id, windowShowsPage(get(), page)); // classic: the one stage shows the Map tab, its Plot tab starts plain
    set({ stageTab: "map" });
    return true;
  }
  const plot = get().plotWindows.find((w) => w.id === get().focusedWindowId && w.kind === "plot" && w.datasetId === ds.id);
  // windowLayoutMap is the one lazy module that reaches the layout: a static import of the layout ops here would put new
  // window-layout chunks on the eager preload list (bundle budget).
  const many = targets.length > 1;
  const from = get().history.length;
  void import("./windowLayoutMap")
    .then(async (m) => {
      for (const [i, t] of targets.entries()) await openAndName(m, set, get, t.layer, t.ds, i === 0 ? plot?.id : undefined, many);
      if (many) foldWindowSteps(set, from);
    })
    .catch(() => toast(`${figureLabel(layer)}: the map window did not open`, "info"));
  get().recordMacro(`Apply figure ${figureLabel(layer)}`, `qz.applyFigure(${lit(entry.id)})`);
  return true;
}
