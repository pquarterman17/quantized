// The Library panel's background right-click menu items (UX menus audit N9).
// Lazy, via useLibraryBackgroundMenu: ContextMenu stays out of the entry chunk.

import { dataOnlyWorkbookIds } from "../../lib/originDataOnly";
import { runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import ContextMenu from "../overlays/ContextMenu";

export default function LibraryBackgroundMenu({ x, y, onNewFolder, onImport, onClose }: {
  x: number;
  y: number;
  onNewFolder: () => void;
  onImport: () => void;
  onClose: () => void;
}) {
  const hidden = dataOnlyWorkbookIds(useApp((s) => s.workbooks), useApp((s) => s.datasets)).size;
  const shown = useLibraryStore((s) => s.showHiddenData);
  return (
    <ContextMenu
      x={x}
      y={y}
      items={[
        { label: "New folder", run: onNewFolder },
        { label: "New note", run: () => void runLazy("Opening a new note…", () => import("../../store/projectNotesRun")).then((m) => m.newNote()) },
        { label: "Import data…", run: onImport },
        ...(hidden > 0
          ? [{ label: `Show hidden data (${hidden})`, checked: shown, run: () => useApp.setState({ showHiddenData: !shown }), title: "Origin graphs plot data whose workbook was deleted; it is kept here read-only." }]
          : []),
      ]}
      help={{ label: "the Library", query: "library items" }}
      onClose={onClose}
    />
  );
}
