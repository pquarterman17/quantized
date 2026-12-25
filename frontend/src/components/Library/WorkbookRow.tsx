// A workbook header in the Library tree (LIBRARY_WORKBOOK_UX_PLAN PR C,
// L0.1/L0.5/L0.6). Modeled on FolderRow.tsx's header shape (same classes,
// same disclosure-caret convention) but with workbook-specific interaction:
//
//   L0.5 — the disclosure ARROW toggles expansion and does nothing else. It
//   stops propagation on both click and double-click so it can never select
//   or open the workbook underneath it.
//   L0.6 — a single click on the row body SELECTS (librarySelection);
//   double-click or Enter OPENS the remembered child, falling back to the
//   first worksheet for a workbook with no remembered child yet
//   (libraryOpen.ts's openLibraryNode owns that dispatch).
//
// Rename has no dedicated gesture on the row (double-click is reserved for
// open, unlike FolderRow) — it's reached only through the context menu's
// "Rename…", which opens the same inline input FolderRow uses.
//
// PR C review fix: the row is now a WORKBOOK_DND drag SOURCE (FolderRow.tsx
// is the drop target) — the replacement for the retired worksheet→folder
// drag, since folder placement is owned by the workbook, not any one
// worksheet's own `folderId`. Same grip-handle-only convention as
// FolderRow/DatasetRow (GUI_INTERACTION #13 sub-item 1): the drag can only
// start from `.qzk-drag-handle`, never the row body's select/open click.

import { useState } from "react";
import { plural } from "../../lib/plural";

import FigureHint from "./FigureHint";
import { WORKBOOK_DND } from "./dnd";
import { openLibraryNode } from "./libraryOpen";
import { LIBRARY_NODE_GLYPH, LIBRARY_NODE_LABEL } from "./nodeIcons";
import { useRenameRequest } from "../../lib/renameActive";
import { buildWorkbookRowMenu } from "./workbookRowMenu";
import { isContextMenuKeyEvent } from "../../lib/contextActions";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { innerTabIndex, type TreeItemProps } from "../../lib/libraryTreeNav";
import ContextMenu from "../overlays/ContextMenu";

interface Props {
  node: Extract<LibraryNode, { kind: "workbook" }>;
  depth: number;
  expanded: boolean;
  hasChildren: boolean;
  onFocus?: () => void;
  /** Set inside LibraryTree: treeitem semantics + the roving tab stop (U5). */
  treeItem?: TreeItemProps;
}

export default function WorkbookRow({ node, depth, expanded, hasChildren, onFocus, treeItem }: Props) {
  const workbook = node.entity;
  const toggle = useLibraryStore((s) => s.toggleWorkbookExpanded);
  const selection = useLibraryStore((s) => s.librarySelection);
  const renameWorkbook = useApp((s) => s.renameWorkbook);
  const setActiveDrag = useLibraryStore((s) => s.setActiveDrag);
  const [rename, setRename] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const selected = selection?.kind === "workbook" && selection.id === workbook.id;
  const worksheetCount = node.children.filter((c) => c.kind === "worksheet").length;

  const commitRename = () => {
    if (rename != null) renameWorkbook(workbook.id, rename);
    setRename(null);
  };
  useRenameRequest(node.key, () => setRename(workbook.name));
  const select = () => useApp.getState().setLibrarySelection({ kind: "workbook", id: workbook.id });

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!isContextMenuKeyEvent(e)) return;
    e.preventDefault();
    select();
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ x: r.left + 8, y: r.bottom });
  };
  const openMenuAt = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setMenu({ x: r.left, y: r.bottom });
  };

  const menuItems = buildWorkbookRowMenu(node, () => setRename(workbook.name), undefined, undefined, undefined, onFocus);

  return (
    <div
      className={`qzk-folder-head qzk-workbook-row${selected ? " selected" : ""}`}
      style={{ paddingLeft: 6 + depth * 14 }}
      data-lib-row={node.key}
      tabIndex={0}
      {...treeItem}
      onClick={select}
      onDoubleClick={() => openLibraryNode(node)}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        select();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} help={{ label: "workbooks", query: "library workbooks" }} onClose={() => setMenu(null)} />}
      {/* Dedicated drag handle (mirrors FolderRow/DatasetRow) — the ONLY
       *  draggable element, so a drag only ever starts here. */}
      <span
        className="qzk-drag-handle"
        draggable={rename == null}
        // A drag can't be started from the keyboard: never a tree tab stop.
        tabIndex={treeItem ? -1 : 0}
        role="button"
        aria-label="Drag to move"
        title="Drag to move"
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.setData(WORKBOOK_DND, workbook.id);
          e.dataTransfer.effectAllowed = "move";
          setActiveDrag({ kind: "workbook", id: workbook.id });
        }}
        onDragEnd={() => setActiveDrag(null)}
        onClick={(e) => e.stopPropagation()}
      >
        ⠿
      </span>
      <button
        className="qzk-menu-btn"
        tabIndex={innerTabIndex(treeItem)}
        title="More actions"
        aria-label="More actions"
        onClick={(e) => {
          e.stopPropagation();
          select();
          openMenuAt(e.currentTarget);
        }}
      >
        ⋯
      </button>
      {/* L0.5: the disclosure caret is the ONLY expand/collapse gesture and
       *  must never select or open — both click and double-click stop here. */}
      <span
        className="qzk-group-caret"
        role="button"
        tabIndex={-1}
        aria-label={expanded ? "Collapse workbook" : "Expand workbook"}
        onClick={(e) => {
          e.stopPropagation();
          if (hasChildren) toggle(workbook.id);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {hasChildren ? (expanded ? "▾" : "▸") : "·"}
      </span>
      <span className="qzk-workbook-icon" aria-hidden="true" title={LIBRARY_NODE_LABEL.workbook}>
        {LIBRARY_NODE_GLYPH.workbook}
      </span>
      {rename != null ? (
        <input
          className="qz-input qzk-folder-rename"
          aria-label={`Rename "${workbook.name}"`}
          autoFocus
          value={rename}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setRename(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") setRename(null);
          }}
        />
      ) : (
        <span
          className="qzk-group-name"
          title={`${workbook.name}${workbook.originBook ? ` (Origin book "${workbook.originBook}")` : ""} — double-click to open`}
        >
          {workbook.name}
        </span>
      )}
      {workbook.originBook && (
        <span className="qzk-origin-kind" title={`Origin workbook "${workbook.originBook}"`}>
          Origin book
        </span>
      )}
      <FigureHint node={node} expanded={expanded} treeItem={treeItem} />
      <span
        className="qzk-group-count"
        title={`${worksheetCount} worksheet${plural(worksheetCount)}`}
      >
        {worksheetCount}
      </span>
    </div>
  );
}
