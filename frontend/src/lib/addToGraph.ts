// "Add to current graph" (GUI_REDESIGN_PLAN section 5): overlay datasets on the focused graph as linked curves,
// the same add a Library drag onto the plot makes, without dragging. One undo step, with an Undo toast.

import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { onLoadFailure, runLazy } from "./runLazy";

/** The dataset the focused graph window plots (classic layout: the active one). */
export function currentGraphTarget(): string | null {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const id = (win?.kind === "plot" ? win.datasetId : null) ?? s.activeId;
  return s.datasets.some((d) => d.id === id) ? id : null;
}

/** An empty workbook, or data deleted meanwhile. */
export const NOTHING_TO_ADD = "There is no data here to add.";

/** Why `ids` cannot be added, or null. */
export function addToGraphBlock(ids: readonly string[]): string | null {
  const target = currentGraphTarget();
  if (!target) return "No graph is open.";
  if (ids.length === 0) return NOTHING_TO_ADD;
  return ids.some((id) => id !== target) ? null : "Already on the graph.";
}

export function addToCurrentGraph(ids: readonly string[]): void {
  const target = currentGraphTarget();
  const add = ids.filter((id) => id !== target);
  if (!target || add.length === 0) return void toast(addToGraphBlock(ids) ?? "Already on the graph.", "info");
  void runLazy("Adding curves…", () => import("../store/layerContentsApply")).then(async (m) => {
    if (!(await m.addDatasetsToGraph(target, add))) return; // it said why
    const s = useApp.getState();
    const seq = s.history.at(-1)?.seq;
    const what = add.length === 1 ? (s.datasets.find((d) => d.id === add[0])?.name ?? "1 dataset") : `${add.length} datasets`;
    toast(`Added ${what} to the graph`, "ok", { action: { label: "Undo", onClick: () => { if (useApp.getState().history.at(-1)?.seq === seq) useApp.getState().undo(); } } });
  }, onLoadFailure);
}
