// What a picture of a graph in a sheet (lib/cellGraphs.ts) shows: the graph named by its id, looked up in the live store and drawn by the
// SAME function the Library tiles draw their plot previews with (`plotSvgBody`, lib/thumbnailSvg.ts), so it is redrawn whenever the graph,
// its data or its columns change. Pure over a state slice; the component subscribes to the slices it reads.

import type { CellGraph } from "./cellGraphs";
import type { FigureDocument } from "./figureDocument";
import type { PlotWindow } from "./plotview";
import { displayedWindowTitle } from "./plotWindows";
import { plotSvgBody, svgResult } from "./thumbnailSvg";
import type { DataStruct, Dataset } from "./types";
import { plotWindowDatasetId, plotWindowView } from "../store/windowDocuments";

/** The slice of the store a picture reads. `activeId`, `xKey` and `yKeys` are the FOCUSED window's live dataset and columns. */
export interface GraphSlice {
  datasets: readonly Dataset[];
  plotWindows: readonly PlotWindow[];
  editableFigures: readonly FigureDocument[];
  focusedWindowId: string | null;
  activeId: string | null;
  xKey: number | null;
  yKeys: number[] | null;
}

/** The sheet's own colours for the preview (concrete values: an image in a data URL cannot read CSS variables). Absent: the Library tile's light drawing. */
export interface GraphInk {
  bg: string;
  axis: string;
  text: string;
}

/** The colours `plotSvgBody` draws its page, axes and empty-plot note with (lib/thumbnailSvg.ts), swapped for the sheet's in dark. */
function inked(body: string, ink: GraphInk | undefined): string {
  return ink ? body.replaceAll("#ffffff", ink.bg).replaceAll("#f4f6f9", ink.bg).replaceAll("#a9b3c1", ink.axis).replaceAll("#d6dce5", ink.axis).replaceAll("#6d7785", ink.text) : body;
}

export interface GraphPicture {
  /** The graph's own name (a window's title, a figure's name). */
  name: string;
  /** The preview image (a data URL of the Library tile's SVG), or null when there is nothing to draw. */
  url: string | null;
  width: number;
  height: number;
}

/** The picture for `g`, or null when the graph no longer exists ("graph removed"). */
export function graphPicture(g: Pick<CellGraph, "kind" | "id">, s: GraphSlice, ink?: GraphInk): GraphPicture | null {
  let name: string;
  let data: DataStruct | undefined;
  let x: number | null;
  let y: number[] | null;
  if (g.kind === "window") {
    const w = s.plotWindows.find((p) => p.id === g.id && p.kind === "plot");
    if (!w) return null;
    const live = w.id === s.focusedWindowId;
    const view = plotWindowView(w);
    const dsId = live ? s.activeId : plotWindowDatasetId(w);
    name = displayedWindowTitle(w, s.datasets);
    data = s.datasets.find((d) => d.id === dsId)?.data;
    [x, y] = live ? [s.xKey, s.yKeys] : [view.xKey, view.yKeys];
  } else {
    const f = s.editableFigures.find((d) => d.id === g.id);
    if (!f) return null;
    name = f.name;
    data = f.data.mode === "frozen" ? f.data.snapshot : s.datasets.find((d) => d.id === f.bindings.datasetId)?.data;
    [x, y] = [f.bindings.xKey, f.bindings.yKeys];
  }
  return { name, ...svgResult(inked(plotSvgBody(data, x, y), ink), name) };
}

/** The graphs a sheet can show: the open plot windows and the saved figures, by id and name. */
export function graphChoices(s: Pick<GraphSlice, "datasets" | "plotWindows" | "editableFigures">): { kind: CellGraph["kind"]; id: string; name: string }[] {
  return [
    ...s.plotWindows.filter((w) => w.kind === "plot").map((w) => ({ kind: "window" as const, id: w.id, name: displayedWindowTitle(w, s.datasets) })),
    ...s.editableFigures.map((f) => ({ kind: "figure" as const, id: f.id, name: f.name })),
  ];
}
