// "Graph into sheet…" of the cell menu (lib/cellGraphs.ts): puts a picture of an open graph or a saved figure over a block of cells starting at the
// clicked cell. Pure builder; the writes are store/worksheetGraphs.ts (loaded on first use).

import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";

export function graphItems(ds: Dataset, row: number, col: number): ContextMenuItem[] {
  const reason = isRederived(ds) ? editRefusalNotice(ds) : undefined;
  return [
    {
      label: "Graph into sheet…",
      title: reason ?? "Show an open graph or a saved figure as a live picture over a block of cells from here; every cell keeps its value",
      disabled: reason !== undefined,
      run: () => void runLazy("Loading graphs…", () => import("../../../store/worksheetGraphs")).then((m) => m.insertGraphIntoSheet(ds.id, { row, col }), onLoadFailure),
    },
  ];
}
