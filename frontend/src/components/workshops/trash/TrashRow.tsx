// One Trash row (extracted from TrashPanel.tsx to keep it under the .tsx
// component ceiling as P3.7 widened the panel to every entry kind — see
// TrashPanel.tsx's own header for the restore/purge asymmetry this keeps).

import { useState } from "react";

import { formatBytes } from "../../../lib/formatBytes";
import { purgeForever } from "../../../lib/datasetRemoval";
import { askConfirm } from "../../overlays/ConfirmDialog";
import ContextMenu from "../../overlays/ContextMenu";
import { trashAge } from "../../../lib/trashSummary";
import { trashEntryId, type TrashEntry } from "../../../store/trash";
import { useApp } from "../../../store/useApp";
import { Badge, Button } from "../../primitives";

/** Display name for any entry kind — the one thing every payload object has
 *  in common. */
function entryName(entry: TrashEntry): string {
  switch (entry.kind) {
    case "dataset": return entry.dataset.name;
    case "editableFigure": return entry.document.name;
    case "figureDoc": return entry.doc.name;
    case "page": return entry.page.name;
    case "report": return entry.report.name;
    case "folder": return entry.folders[0].name;
    case "analysisResult": return entry.result.name;
  }
}

const KIND_BADGE: Record<TrashEntry["kind"], string> = {
  dataset: "Data",
  editableFigure: "Figure",
  figureDoc: "Pub. figure",
  page: "Page",
  report: "Report",
  folder: "Folder",
  analysisResult: "Result",
};

export default function TrashRow({ entry, now }: { entry: TrashEntry; now: number }) {
  const restore = useApp((s) => s.restoreFromTrash);
  const setStatus = useApp((s) => s.setStatus);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const id = trashEntryId(entry);
  const name = entryName(entry);
  const deleteForever = async () => {
    if (!(await askConfirm(`Delete "${name}" permanently?`, "This removes it from the Trash. This cannot be undone.", "Delete permanently", true))) return;
    purgeForever([entry]);
    setStatus(`permanently deleted ${name}`);
  };

  const putBack = () => {
    restore(id)
      .then((result) => {
        setStatus(result.ok ? (result.note ? `restored ${name} — ${result.note}` : `restored ${name}`) : result.reason);
      })
      // The restore crosses a dynamic import (store/trashRestore.ts);
      // a stale tab after a rebuild or a dropped connection rejects
      // the chunk load, and a silent click is the wrong answer
      // (self-review on #292).
      .catch(() => setStatus(`could not restore ${name} — reload and try again`, "danger"));
  };

  return (
    <div
      className="qz-meta-row"
      style={{ display: "flex", alignItems: "center", gap: 6 }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation(); // not the panel's own menu
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <Badge>{KIND_BADGE[entry.kind]}</Badge>
      <span className="qzk-menu-trunc" style={{ flex: 1 }} title={name}>
        {name}
      </span>
      <span className="qz-shortcut">{formatBytes(entry.bytes)}</span>
      <span className="qz-shortcut">{trashAge(entry.at, now)}</span>
      <Button
        size="sm"
        onClick={putBack}
        title="Put this back where it was"
      >
        Restore
      </Button>
      <Button size="sm" variant="ghost" aria-label={`Delete permanently: ${name}`} onClick={() => void deleteForever()}>
        Delete permanently…
      </Button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          help={{ label: "the Trash", query: "library items" }} onClose={() => setMenu(null)}
          items={[
            { label: "Restore", run: putBack },
            { label: "Delete permanently…", danger: true, run: () => void deleteForever() },
          ]}
        />
      )}
    </div>
  );
}
