// The Library panel's background right-click menu items (UX menus audit N9,
// GUI_REDESIGN_PLAN section 5). Lazy, via useLibraryBackgroundMenu: ContextMenu
// stays out of the entry chunk.

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import ContextMenu from "../overlays/ContextMenu";
import type { TreeFolding } from "./useLibraryBackgroundMenu";

export default function LibraryBackgroundMenu({ x, y, folding, onNewFolder, onImport, onClose }: {
  x: number;
  y: number;
  /** The tree's Expand all / Collapse all (the same pair as the buttons over the list). */
  folding?: TreeFolding;
  onNewFolder: () => void;
  onImport: () => void;
  onClose: () => void;
}) {
  // Counted inline: importing lib/originDataOnly here would pull it into the eager bundle (it loads lazily).
  const datasets = useApp((s) => s.datasets);
  const hidden = new Set(datasets.filter((d) => d.data.metadata?.origin_data_only === true).map((d) => d.workbookId)).size;
  const shown = useLibraryStore((s) => s.showHiddenData);
  const paste = useApp((s) => s.pasteDataFromClipboard);
  const selectIds = useApp((s) => s.selectIds);
  const setTrashOpen = useApp((s) => s.setTrashOpen);
  return (
    <ContextMenu
      x={x}
      y={y}
      items={[
        { label: "Import data…", run: onImport },
        { label: "Paste data", run: () => void paste() },
        { separator: true },
        { label: "New folder", run: onNewFolder },
        { label: "New workbook", run: () => void runLazy("Opening a new workbook…", () => import("../../store/newWorkbook")).then((m) => m.newWorkbook(), onLoadFailure) },
        { label: "New note", run: () => void runLazy("Opening a new note…", () => import("../../store/projectNotesRun")).then((m) => m.newNote()) },
        ...(hidden > 0
          ? [{ label: `Show hidden data (${hidden})`, checked: !!shown, run: () => useApp.setState({ showHiddenData: !shown }), title: "Origin graphs plot data whose workbook was deleted; it is kept here read-only." }]
          : []),
        { separator: true },
        ...(folding
          ? [
              { label: "Expand all", run: folding.expandAll, disabled: !folding.canExpand, title: folding.canExpand ? undefined : "Nothing to expand." },
              { label: "Collapse all", run: folding.collapseAll, disabled: !folding.canCollapse, title: folding.canCollapse ? undefined : "Nothing to collapse." },
              { separator: true as const },
            ]
          : []),
        { label: "Select all", run: () => selectIds(datasets.map((d) => d.id)), disabled: datasets.length === 0, title: datasets.length ? undefined : "No datasets to select" },
        { label: "Trash…", run: () => setTrashOpen(true) },
      ]}
      help={{ label: "the Library", query: "library items" }}
      onClose={onClose}
    />
  );
}
