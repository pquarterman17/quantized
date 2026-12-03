// Edit > Cut / Copy / Delete (UX9-J). Thin dispatchers onto the EXISTING
// per-focus behaviour — nothing here re-implements an edit:
//   cells         -> the worksheet's block ops (the Ctrl+C / Ctrl+X / Delete
//                    handlers' own functions, published by lib/editTargets)
//   plot object   -> the annotation / shape context-menu Delete action
//   Library items -> lib/datasetRemoval (the global Delete key's request path,
//                    so the "confirm before removing" preference still applies)
// Lazy-list only (appCommands.ts), so they carry their own description/keywords
// instead of a commandDocs entry (that table is for the eager core list).
// Each is disabled WITH a reason when nothing applies. The menu is evaluated
// when it opens, so the predicates read live state.

import { deleteDisabledReason, deleteLabel, deleteSelection, deleteTarget } from "../lib/deleteSelection";
import { sheetBlockOps } from "../lib/editTargets";
import type { StoreGet } from "../lib/exportActive";
import type { Action } from "../store/commands";

const NO_CELLS = "Select worksheet cells first (Copy figure copies the plot)";

export function buildEditClipboardCommands(s: StoreGet): Action[] {
  return [
    {
      id: "edit-cut",
      group: "Edit",
      label: "Cut",
      description: "Copy the selected worksheet cells, then blank them (undoable).",
      keywords: "cut cells clipboard block worksheet",
      shortcut: "⌘X",
      disabled: () => sheetBlockOps() === null,
      disabledReason: NO_CELLS,
      run: () => sheetBlockOps()?.cutBlock(),
    },
    {
      id: "edit-copy",
      group: "Edit",
      label: "Copy",
      description: "Copy the selected worksheet cells to the clipboard (no header; pastes back cleanly).",
      keywords: "copy cells clipboard block worksheet",
      shortcut: "⌘C",
      disabled: () => sheetBlockOps() === null,
      disabledReason: NO_CELLS,
      run: () => sheetBlockOps()?.copyBlock(),
    },
    {
      id: "edit-delete",
      group: "Edit",
      label: "Delete",
      // The menu names what Delete will act on right now (UX10 P2-16): the key runs the same resolver.
      labelFn: () => deleteLabel(deleteTarget(s())),
      description: "Acts on the current selection (the menu label says which): worksheet cells are cleared, else the selected plot object is deleted, else the selected Library datasets are removed (undoable). A selected curve, legend or axis has no delete and is never read as the dataset.",
      keywords: "delete remove clear cells annotation shape library selection",
      shortcut: "Delete",
      danger: true,
      disabled: () => deleteDisabledReason(deleteTarget(s())) !== undefined,
      disabledReason: () => deleteDisabledReason(deleteTarget(s())),
      run: () => deleteSelection(s()),
    },
  ];
}
