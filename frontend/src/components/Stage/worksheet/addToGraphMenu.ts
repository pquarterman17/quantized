// "Add to graph" on a column header's context menu: the keyboard/menu twin of
// dragging the column onto a plot (components/Stage/columnGraphDrop.ts).

import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import type { ContextMenuItem } from "../../overlays/ContextMenu";

/** A submenu of the open graphs; the columns join the one picked as new Y curves. */
export function addToGraphItems(ds: Dataset, targets: readonly number[]): ContextMenuItem[] {
  const cols = targets.filter((c) => c >= 0);
  if (cols.length === 0) return [];
  const s = useApp.getState();
  const graphs = s.plotWindows.filter((w) => w.kind === "plot" && w.datasetId);
  if (graphs.length === 0) return [{ label: "Add to graph", disabled: true, title: "No graph is open" }] as ContextMenuItem[];
  const name = (id: string | null) => s.datasets.find((d) => d.id === id)?.name ?? "Graph";
  return [
    {
      label: "Add to graph",
      title: "Add the selected column(s) as new curves on an open graph (or drag the header onto it)",
      submenu: graphs.map((w) => ({
        label: w.title || name(w.datasetId),
        run: () => {
          useApp.getState().focusWindow(w.id); // the graph to add to is the one picked
          void runLazy("Adding curves…", () => import("../columnGraphDrop")).then((m) => m.addDroppedColumns(w.datasetId!, { datasetId: ds.id, cols: [...cols] }, null, w.id), onLoadFailure);
        },
      })),
    },
  ];
}
