// Map as a plot type in a plot window (WORKSPACE_LAYOUT_PLAN P5). In windows
// mode a request for the classic Map stage tab opens the active dataset's MAP
// WINDOW instead: a plot-family window (`kind: "map"`, the classic item-17
// document window) whose body is MapStage, with the Map toolbar on the plot.
// Lazy: only the window-layout host (components/workshops/windowlayout/
// stageTabAdapter.ts) imports it.

import { canRenderMap, ensureMapGate, mapGateResolved } from "../lib/mapdata";
import { close, float, isOpen } from "../lib/windowLayout/ops";
import { plotRef } from "../lib/windowLayout/refs";
import { SMALL_SCREEN_PX } from "../lib/windowLayout/seed";
import { useApp } from "./useApp";
import { applyLayout, reopenRef } from "./windowLayoutActions";

/** Why a map request for `name` opened nothing: its data has no X/Y grid (a settled answer). */
export const notAMap = (name: string): string => `No map window was opened: "${name}" has no X/Y grid, so it cannot be drawn as a 2-D map.`;
/** Why it opened nothing when the grid check itself did not load (a retry may work). */
export const mapCheckFailed = (name: string): string => `No map window was opened for "${name}": the check for an X/Y grid did not load. Try again.`;
/** Why a map request with no active dataset opened nothing. */
export const NO_DATASET = "No map window was opened: no dataset is active. Click a 2-D map dataset in the Library first.";

/** Hide a plot window's pane without closing the window: the store keeps one plot window (`closeRef` refuses the last), so
 *  a heat-map page that opens its map hides the plot that showed the matrix by default; Window > reopen brings it back.
 *  Not a layout edit the template learns from. */
export function hidePlotPane(plotId: string): void {
  const ref = plotRef(plotId);
  applyLayout((l) => (isOpen(l, ref) ? close(l, ref) : l), false);
}

export type MapWindowResult = { id: string; name: string; existed: boolean } | { refused: string } | null;

/** Open the active dataset's map window, or bring its open one forward:
 *  - one already bound to the dataset comes forward (a minimized one is restored);
 *  - otherwise one is created, docked in the centre beside the other centre
 *    windows, or FLOATING on a screen under SMALL_SCREEN_PX (owner decision D6);
 *  - a dataset that cannot be drawn as a map (the classic Map tab's own rule,
 *    lib/mapdata canRenderMap) opens nothing and the status line says why.
 *  Null when the dataset went away while the grid test loaded. */
export async function openActiveMapWindow(): Promise<MapWindowResult> {
  return openMapWindowFor(useApp.getState().activeId);
}

/** `openActiveMapWindow` for an explicit dataset (a Library click on a map, which leaves `activeId` alone). `figureId` is the
 *  Origin page opening it: the window that shows THAT page comes forward, else one that names no page yet is given it, else
 *  the page gets a window of its own (a matrix several pages draw is one window per page, each in its own page's look). */
export async function openMapWindowFor(datasetId: string | null, figureId?: string): Promise<MapWindowResult> {
  const ds = datasetId ? useApp.getState().datasets.find((d) => d.id === datasetId) : undefined;
  if (!ds) {
    useApp.getState().setStatus(NO_DATASET, "warn");
    return { refused: NO_DATASET };
  }
  await ensureMapGate(ds.data); // lazy, memoised grid test (fail closed until it lands)
  const s = useApp.getState();
  const live = s.datasets.find((d) => d.id === ds.id);
  if (!live) return null;
  if (!canRenderMap(live.data)) {
    const refused = mapGateResolved(live.data) ? notAMap(live.name) : mapCheckFailed(live.name);
    s.setStatus(refused, "warn");
    return { refused };
  }
  const ofData = s.plotWindows.filter((w) => w.kind === "map" && w.datasetId === live.id);
  const existing = figureId === undefined ? ofData[0] : (ofData.find((w) => w.mapFigureId === figureId) ?? ofData.find((w) => w.mapFigureId === undefined));
  const id = existing?.id ?? s.createDocumentWindow("map", live.id);
  if (figureId !== undefined && existing?.mapFigureId !== figureId) useApp.setState((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === id ? { ...w, mapFigureId: figureId } : w)) }));
  const ref = plotRef(id);
  if (!existing && typeof window !== "undefined" && window.innerWidth < SMALL_SCREEN_PX) applyLayout((l) => float(l, ref), false);
  else reopenRef(ref, false); // opening a window is not a layout edit: the template does not learn from it
  useApp.getState().raiseWindow(id);
  return { id, name: live.name, existed: existing !== undefined };
}
