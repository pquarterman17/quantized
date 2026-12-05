// The graph-in-a-sheet commands (lib/cellGraphs.ts): put a picture of an open graph or a saved figure over a block of cells, resize it, remove it,
// and go to the graph. DISPLAY only, like the merges: values, plots and formulas never read a picture, so there is no `touchDataset`; only the
// private sidecar moves, in ONE undo step. Refused on a re-derived sheet and deferred on a lazy (pending) book, as a cell edit is. Lazy: the
// worksheet's cell menu and the Insert command load it on first use.

import { DEFAULT_GRAPH_COLS, DEFAULT_GRAPH_ROWS, graphsOf, withGraph, withoutGraph, type CellGraph, type GraphResult } from "../lib/cellGraphs";
import { graphChoices } from "../lib/cellGraphSource";
import { readSheetCursor } from "../lib/sheetCursor";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import type { Dataset } from "../lib/types";
import { askParams } from "./paramDialog";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";

const get = useApp.getState;
const find = (id: string): Dataset | undefined => get().datasets.find((d) => d.id === id);

function apply(id: string, label: string, run: (ds: Dataset) => GraphResult, again: () => void, done: string): boolean {
  const ds = find(id);
  if (!ds) return false;
  if (isRederived(ds)) {
    get().setStatus(editRefusalNotice(ds), "danger");
    return false;
  }
  if (resolvePendingEdit(get, ds, "placing a graph", again)) return false;
  const res = run(ds);
  if (res.refused) get().setStatus(`graph not placed: ${res.refused}`, "danger");
  if (!res.changed) return false;
  get().recordHistory(label);
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: res.metadata } } : d)) }));
  get().setStatus(done);
  return true;
}

/** Place graph `g` (its anchor, size and target) on sheet `id`. */
export function placeGraph(id: string, g: CellGraph): boolean {
  return apply(id, "place graph in sheet", (ds) => withGraph(ds.data.metadata ?? {}, g, ds.data.time.length, ds.data.labels.length), () => void placeGraph(id, g), "graph placed in the sheet — display only, every cell keeps its value");
}

/** Remove the picture anchored at (`row`, `col`). */
export function removeGraph(id: string, row: number, col: number): boolean {
  return apply(id, "remove graph from sheet", (ds) => withoutGraph(ds.data.metadata ?? {}, row, col), () => void removeGraph(id, row, col), "graph removed from the sheet");
}

/** Resize the picture anchored at (`row`, `col`) to `rows` x `cols` cells. */
export function resizeGraph(id: string, row: number, col: number, rows: number, cols: number): boolean {
  const g = graphsOf(find(id)?.data.metadata).find((x) => x.row === row && x.col === col);
  return g ? apply(id, "resize graph in sheet", (ds) => withGraph(ds.data.metadata ?? {}, { ...g, rows, cols }, ds.data.time.length, ds.data.labels.length), () => void resizeGraph(id, row, col, rows, cols), "graph resized") : false;
}

/** Open the graph a picture shows: a window is brought forward (restored when minimized), a saved figure opens as its window. */
export function goToGraph(g: Pick<CellGraph, "kind" | "id">): boolean {
  const s = get();
  if (g.kind === "figure") {
    if (!s.editableFigures.some((f) => f.id === g.id)) return false;
    s.openEditableFigure(g.id);
    s.setStageTab("plot");
    return true;
  }
  const w = s.plotWindows.find((p) => p.id === g.id);
  if (!w) return false;
  if (w.winState === "minimized") s.restoreWindow(w.id);
  s.focusWindow(w.id);
  s.setStageTab("plot");
  return true;
}

/** Ask which graph and how big, then place it at (`row`, `col`); the anchor defaults to the sheet's selected cell, else its first cell. */
export async function insertGraphIntoSheet(id: string, at?: { row: number; col: number }): Promise<void> {
  const ds = find(id);
  if (!ds) return;
  const choices = graphChoices(get());
  if (!choices.length) {
    get().setStatus("no graph to place: open or save a graph first", "danger");
    return;
  }
  const anchor = at ?? readSheetCursor(id) ?? { row: 0, col: 0 };
  const labels = Object.fromEntries(choices.map((c, i) => [String(i), `${c.kind === "window" ? "Graph" : "Saved figure"}: ${c.name}`]));
  const colName = anchor.col < 0 ? "X" : (ds.data.labels[anchor.col] ?? `column ${anchor.col + 1}`);
  const fitRows = Math.max(1, Math.min(DEFAULT_GRAPH_ROWS, ds.data.time.length - anchor.row)); // the default size is what fits from the anchor down and right
  const fitCols = Math.max(1, Math.min(DEFAULT_GRAPH_COLS, ds.data.labels.length - anchor.col));
  const p = await askParams(
    "Graph into sheet",
    [
      { key: "graph", label: "Graph", type: "select", default: "0", options: Object.keys(labels), optionLabels: labels },
      { key: "rows", label: "Rows", type: "number", default: fitRows },
      { key: "cols", label: "Columns", type: "number", default: fitCols },
    ],
    { confirmLabel: "Place", message: `The picture covers a block of cells from ${colName}, row ${anchor.row + 1}. Every cell keeps its value; double-click the picture to open the graph.` },
  );
  const choice = p ? choices[Number(p.graph)] : undefined;
  if (p && choice) placeGraph(id, { row: anchor.row, col: anchor.col, rows: Math.round(Number(p.rows)), cols: Math.round(Number(p.cols)), kind: choice.kind, id: choice.id });
}

/** Ask for a new size for the picture anchored at (`row`, `col`). */
export async function askResizeGraph(id: string, row: number, col: number): Promise<void> {
  const g = graphsOf(find(id)?.data.metadata).find((x) => x.row === row && x.col === col);
  if (!g) return;
  const p = await askParams(
    "Resize graph",
    [
      { key: "rows", label: "Rows", type: "number", default: g.rows },
      { key: "cols", label: "Columns", type: "number", default: g.cols },
    ],
    { confirmLabel: "Resize" },
  );
  if (p) resizeGraph(id, row, col, Math.round(Number(p.rows)), Math.round(Number(p.cols)));
}
