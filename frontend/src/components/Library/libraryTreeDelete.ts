// The Tree's Delete / Backspace (LibraryTree.tsx, which consumes the key for
// every row kind). The preventDefault there is the documented protocol
// (useGlobalShortcuts.ts) that keeps the global dataset handler off the same
// keystroke.

import { deleteArtifactConfirmed, isArtifactNode } from "./artifactContextActions";
import { deleteCollapsedWorkbook } from "./collapsedWorkbook";
import { folderDeleteActions } from "./folderRowMenu";
import { runContextAction } from "../../lib/contextActions";
import { requestDatasetRemoval } from "../../lib/datasetRemoval";
import { subtreeCount } from "../../lib/foldertree";
import type { FlatLibraryNode } from "../../lib/libraryHierarchy";
import type { Dataset, FolderNode } from "../../lib/types";
import { workbookDeleteActions } from "../../lib/workbookContextActions";
import type { LibrarySelection } from "../../store/libraryPanel";

export function deleteRow(
  row: FlatLibraryNode,
  at: { selection: LibrarySelection | null; selectedIds: readonly string[]; folders: FolderNode[]; datasets: Dataset[] },
): void {
  const { node } = row;
  const sel = at.selection;
  const { folders, datasets } = at;
  // A folder or workbook row runs its OWN confirmed delete, only while the
  // selection still names that row: the global fallback would otherwise remove
  // an unrelated, still-selected worksheet.
  if (sel?.kind === "workbook" && node.kind === "workbook" && sel.id === node.entityId) {
    // The menu's own gate (L0.45): a keystroke never confirms and then no-ops.
    const del = workbookDeleteActions[0];
    const target = { node, onRename: () => {} };
    if (del.enabled?.(target) !== false) runContextAction(del, target);
  } else if (sel?.kind === "folder" && node.kind === "folder" && sel.id === node.entityId) {
    runContextAction(folderDeleteActions[0], {
      folder: node.entity,
      count: subtreeCount(folders, datasets, node.entityId),
      onRename: () => {},
      onExpand: () => {},
    });
  } else if (node.kind === "worksheet") {
    // Roving focus moves without changing the selection, so the FOCUSED row is
    // the target; a focused member of a multi-selection deletes it all.
    const targets = at.selectedIds.includes(node.entityId) ? [...at.selectedIds] : [node.entityId];
    // A lone collapsed single-sheet row deletes the WORKBOOK, as its menu does.
    if (row.workbook && targets.length === 1) deleteCollapsedWorkbook(row.workbook);
    else requestDatasetRemoval(targets);
  } else if (isArtifactNode(node)) {
    // The lifecycle menu's action, with its confirm and `enabled` gate.
    deleteArtifactConfirmed(node);
  }
}
