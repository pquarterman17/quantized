// Insert > Graph into sheet…: a picture of an open graph or a saved figure over a block of cells of the active sheet, anchored at its selected cell
// (`sheetCursor` in the store). The body loads on first use (store/worksheetGraphs.ts). Registered with the menu-only commands (commands/menuOnlyCommands.ts).

import { onLoadFailure, runLazy } from "../lib/runLazy";
import type { Action } from "../store/commands";
import { useApp } from "../store/useApp";

export const sheetGraphCommand: Action = {
  id: "insert-sheet-graph",
  group: "Insert",
  label: "Insert graph into sheet…",
  description: "A live picture of an open graph or saved figure over a block of cells of the active worksheet.",
  keywords: "embed picture cell sheet thumbnail",
  run: () => {
    const id = useApp.getState().activeId;
    if (!id) return useApp.getState().setStatus("select a worksheet first", "danger");
    void runLazy("Loading graphs…", () => import("../store/worksheetGraphs")).then((m) => m.insertGraphIntoSheet(id), onLoadFailure);
  },
};
