// The Library panel's background right-click menu items (UX menus audit N9).
// Lazy, via useLibraryBackgroundMenu: ContextMenu stays out of the entry chunk.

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
  // Counted inline: importing lib/originDataOnly here would pull it into the eager bundle (it loads lazily).
  const datasets = useApp((s) => s.datasets);
  const hidden = new Set(datasets.filter((d) => d.data.metadata?.origin_data_only === true).map((d) => d.workbookId)).size;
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
          ? [{ label: `Show hidden data (${hidden})`, checked: !!shown, run: () => useApp.setState({ showHiddenData: !shown }), title: "Origin graphs plot data whose workbook was deleted; it is kept here read-only." }]
          : []),
      ]}
      help={{ label: "the Library", query: "library items" }}
      onClose={onClose}
    />
  );
}
