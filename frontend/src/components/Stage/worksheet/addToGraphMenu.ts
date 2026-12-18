// "Add to graph" on a column header's context menu: the keyboard/menu twin of
// dragging the column onto a plot (store/columnGraphDrop.ts).

import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";
import { openGraphs } from "../../../store/graphWindowChoices";
import type { ContextMenuItem } from "../../overlays/ContextMenu";

/** A submenu of the open graphs; the columns join the one picked as new Y curves. */
export function addToGraphItems(ds: Dataset, targets: readonly number[]): ContextMenuItem[] {
  const cols = targets.filter((c) => c >= 0);
  if (cols.length === 0) return [];
  const graphs = openGraphs();
  if (graphs.length === 0) return [{ label: "Add to graph", disabled: true, title: "No graph is open", run: () => {} }];
  return [
    {
      label: "Add to graph",
      title: "Add the selected column(s) as new curves on an open graph (or drag the header onto it)",
      submenu: graphs.map((g) => ({
        label: g.label,
        run: () => void runLazy("Adding curves…", () => import("../../../store/columnGraphDrop")).then((m) => m.addColumnsToWindow(g.id, ds.id, cols), onLoadFailure),
      })),
    },
  ];
}
