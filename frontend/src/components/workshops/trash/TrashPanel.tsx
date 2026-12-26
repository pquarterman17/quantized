// The Trash (MAIN_PLAN #32; the one place a delete can be made permanent, GUI_REDESIGN_PLAN 3.5). Restore is one
// click; "Delete permanently…" and "Empty Trash…" ask, with the destructive style and Cancel focused. It lists the
// open project's items only, is kept for this session, and says so.

import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { purgeForever } from "../../../lib/datasetRemoval";
import { purgePreviewLine, trashSummary } from "../../../lib/trashSummary";
import { trashSlices, visibleTrash } from "../../../lib/trashVisible";
import { TRASH_MAX_AGE_MS, TRASH_MAX_BYTES, TRASH_MAX_BATCHES, trashEntryId, type TrashEntry } from "../../../store/trash";
import { useApp } from "../../../store/useApp";
import { askConfirm } from "../../overlays/ConfirmDialog";
import ContextMenu from "../../overlays/ContextMenu";
import ToolWindow from "../../overlays/ToolWindow";
import { Button } from "../../primitives";
import TrashRow from "./TrashRow";

export default function TrashPanel() {
  const setOpen = useApp((s) => s.setTrashOpen);
  const slices = useApp(useShallow(trashSlices));
  const setStatus = useApp((s) => s.setStatus);
  const trash: TrashEntry[] = useMemo(() => visibleTrash(slices), [slices]);
  const now = Date.now();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const summary = trashSummary(trash, now);
  const days = Math.round(TRASH_MAX_AGE_MS / 86_400_000);
  const maxMiB = Math.round(TRASH_MAX_BYTES / (1024 * 1024));

  const emptyTrash = async () => {
    // Exactly the entries the dialog described: a delete that lands while it is open stays.
    const listed = trash;
    const ok = await askConfirm(
      "Empty Trash?",
      `This permanently deletes ${purgePreviewLine(summary, now)}. This cannot be undone.`,
      "Empty Trash",
      true,
    );
    if (!ok) return;
    purgeForever(listed);
    setStatus(`emptied Trash (${listed.length} item${listed.length === 1 ? "" : "s"})`);
  };

  return (
    <ToolWindow id="trash" title="Trash" width={500} onClose={() => setOpen(false)}>
      {trash.length === 0 ? (
        <div style={{ color: "var(--text-faint)" }}>
          The Trash is empty. Deleted items land here until you close the project.
        </div>
      ) : (
        // Right-click the list's background (a row opens its own menu).
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          <div className="qzk-ds-meta" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span>{purgePreviewLine(summary, now)}</span>
            <Button size="sm" variant="danger" onClick={() => void emptyTrash()}>
              Empty Trash…
            </Button>
          </div>
          {trash.map((entry) => (
            <TrashRow key={trashEntryId(entry)} entry={entry} now={now} />
          ))}
          <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--text-faint)" }}>
            <div>Emptied when you close the project. Source files are never touched.</div>
            <div>Keeps the last {TRASH_MAX_BATCHES} deletes, {days} days, {maxMiB} MiB at most.</div>
          </div>
          {menu && (
            <ContextMenu x={menu.x} y={menu.y} help={{ label: "the Trash", query: "library items" }} onClose={() => setMenu(null)} items={[{ label: "Empty Trash…", danger: true, run: () => void emptyTrash() }]} />
          )}
        </div>
      )}
    </ToolWindow>
  );
}
