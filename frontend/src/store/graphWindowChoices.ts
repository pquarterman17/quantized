// The graph windows a worksheet column can be added to (the column menu's
// "Add to graph", components/Stage/worksheet/addToGraphMenu.ts).

import { useApp } from "./useApp";

/** Every open plot window bound to data: its id and the name the menu shows. */
export function openGraphs(): { id: string; label: string }[] {
  const s = useApp.getState();
  return s.plotWindows
    .filter((w) => w.kind === "plot" && w.datasetId)
    .map((w) => ({ id: w.id, label: w.title || s.datasets.find((d) => d.id === w.datasetId)?.name || "Graph" }));
}
