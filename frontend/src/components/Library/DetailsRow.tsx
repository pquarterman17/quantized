// One <tr> of the Library's flat table (the Library browser, and the column's
// search results): select / open / context menu / rename / Delete, and the
// Tree's own whole-row drag (useRowDrag.tsx).
//
// Menus come from `buildLibraryTileMenu`, so every kind has the same rows here,
// on a tile and in the Tree. Rename is inline; the editor's key and draft live
// in LibraryDetails because this row unmounts when it scrolls out of the
// window. A multi-selection is the app-wide `selectedIds` (Ctrl/Shift-click,
// Ctrl+Space, Ctrl+A), so the selection bar and bulk menu items apply.

import { useState, type CSSProperties } from "react";

import { deleteRow } from "./libraryTreeDelete";
import { buildLibraryTileMenu } from "./libraryTileMenu";
import { afterLibraryRule } from "./useResultOutOfDate";
import { isSelected, openLibraryNode } from "./libraryOpen";
import { selectLibraryNode } from "../../lib/librarySelect";
import { LIBRARY_NODE_GLYPH, libraryNodeLabel } from "./nodeIcons";
import { renameLibraryNode } from "../../lib/libraryRename";
import { useRowDragSource, useRowDrop } from "./useRowDrag";
import RowAddButton from "./RowAddButton";
import { isContextMenuKeyEvent } from "../../lib/contextActions";
import { useRenameRequest } from "../../lib/renameActive";
import { stateNow } from "../../store/importNow";
import type { LibraryDetailsRow } from "../../lib/libraryDetails";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenu";
import { isDeleteKey } from "../../lib/deleteKey";
import type { PageInfo } from "../../lib/libraryPagesViews";
import { togglePage } from "./usePageRows";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT, LOCATE } from "../../lib/glyphPaths";

/** A genuine text-editing control, whose Delete/Backspace/Enter/arrows are
 *  native editing keys no row or table handler may touch. Mirrors
 *  LibraryTree.tsx's identically-named guard — the Tree learned this the
 *  hard way (its P2 "keyboard hijack" fix), and an inline rename input in a
 *  Details row is the exact same hazard: `.closest("[data-lib-row]")`
 *  resolves a nested `<input>` to its ancestor row, so without this a
 *  Backspace while renaming would delete the row being renamed. */
export function isTextEditorTarget(el: Element | null): boolean {
  return el != null && el.matches("input, textarea, select, [contenteditable='true']");
}

interface Column {
  key: string;
  className?: string;
}

/** The table's one open inline editor: which row owns it, and the live draft.
 *  Held by LibraryDetails so it outlives this row's unmount. */
export interface DetailsRenameState {
  key: string;
  draft: string;
}

interface Props {
  row: LibraryDetailsRow;
  columns: readonly Column[];
  /** Absolute 1-based position in the FULL model (header row = 1), or null
   *  when the table is not virtualized and the DOM already tells the truth. */
  ariaRowIndex: number | null;
  selectedIdSet: ReadonlySet<string>;
  selection: { kind: string; id: string } | null;
  /** The single row currently in the Tab order. */
  rovingKey: string | null;
  indent: number;
  searching: boolean;
  /** This row's rename draft when IT owns the table's open editor, else null. */
  renameDraft: string | null;
  /** Open (with the node's current name), update, or close that editor. */
  onRenameChange: (next: DetailsRenameState | null) => void;
  /** The rows are in manual order and unfiltered, so a drop can reorder. */
  reorderable: boolean;
  /** Worksheet ids in the order on screen (Shift-click). */
  orderIds: () => string[];
  onOpen?: (node: LibraryNode) => void;
  onStageReturn?: () => void;
  onFocusRow: (key: string) => void;
  onShowInLibrary?: (node: LibraryNode) => void;
  /** Set on the ONE row of a multi-layer Origin page (lib/libraryPagesViews.ts); the row stands for layer 1. */
  page?: PageInfo;
}

export default function DetailsRow({
  row,
  columns,
  ariaRowIndex,
  selectedIdSet,
  selection,
  rovingKey,
  indent,
  searching,
  renameDraft,
  onRenameChange,
  reorderable,
  orderIds,
  onOpen = openLibraryNode,
  onStageReturn,
  onFocusRow,
  onShowInLibrary,
  page,
}: Props) {
  const node = row.node;
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const movable = node.kind === "folder" || node.kind === "workbook" || node.kind === "worksheet";
  const source = useRowDragSource(
    { kind: node.kind === "worksheet" ? "dataset" : node.kind === "folder" ? "folder" : "workbook", id: node.entityId },
    renameDraft != null,
  );
  const drop = useRowDrop(node.key, movable, undefined, !reorderable);
  // An expanded page row is not selected: its own layer-1 row below it is (as in the Tree).
  const selected = isSelected(node, selectedIdSet, selection) && !page?.expanded;
  const isRoving = node.key === rovingKey;

  useRenameRequest(node.key, () => onRenameChange({ key: node.key, draft: node.name }));
  const commitRename = (): void => {
    const next = renameDraft?.trim();
    onRenameChange(null);
    // Blank reverts (an inline editor's empty field means "I changed my
    // mind", not "name this nothing"); an unchanged name records no history.
    if (next && next !== node.name) renameLibraryNode(node, next);
  };

  // Right-click / menu key acts on what is highlighted, but never COLLAPSES
  // an existing selection this row is already part of (see the header note).
  const selectForMenu = (): void => {
    if (!selected) selectLibraryNode(node);
  };

  // Built ONCE PER OPEN and parked in `menu`, never rebuilt while showing:
  // `buildLibraryTileMenu` reads the store and, for a worksheet, scans
  // `datasets` for the row's index, so rebuilding it on every render of an
  // open menu would cost O(datasets) per render for a list that cannot change
  // under the user's cursor anyway.
  const buildMenu = (): ContextMenuItem[] =>
    buildLibraryTileMenu(node, {
      // No `browse`: a flat table has nowhere to navigate into.
      open: () => onOpen(node),
      stageReturn: () => onStageReturn?.(),
      // The table already lists every descendant, so a new subfolder shows.
      expandFolder: () => {},
      rename: () => onRenameChange({ key: node.key, draft: node.name }),
    });

  const toggle = (range: boolean): void => {
    if (node.kind !== "worksheet") return selectLibraryNode(node);
    const s = stateNow();
    if (range) s.selectRange(node.entityId, orderIds());
    else s.toggleSelected(node.entityId);
  };

  const openMenuAt = (x: number, y: number): void => afterLibraryRule(node.kind === "analysis-result" ? node.entity : null, () => setMenu({ x, y, items: buildMenu() })); // an X-window output waits for its rule (#1373)

  const onKeyDown = (event: React.KeyboardEvent): void => {
    // The rename input owns every key while it is open.
    if (isTextEditorTarget(event.target as Element)) return;
    if (isContextMenuKeyEvent(event)) {
      event.preventDefault();
      selectForMenu();
      const rect = event.currentTarget.getBoundingClientRect();
      openMenuAt(rect.left + 8, rect.bottom);
      return;
    }
    if (event.key === "F2" && node.kind !== "origin-figure" && node.kind !== "origin-group") {
      event.preventDefault();
      onRenameChange({ key: node.key, draft: node.name });
      return;
    }
    // Right opens and Left closes a page (the one disclosure this flat table has); not while a search lists layers.
    if (page && !searching && (event.target as Element).closest("tr") === event.currentTarget
      && ((event.key === "ArrowRight" && !page.expanded) || (event.key === "ArrowLeft" && page.expanded))) {
      event.preventDefault();
      togglePage(node);
      return;
    }
    if (isDeleteKey(event)) {
      event.preventDefault();
      // The Tree's own Delete: same targets, same confirms.
      const { librarySelection, selectedIds: ids, folders, datasets } = stateNow();
      deleteRow({ node } as Parameters<typeof deleteRow>[0], { selection: librarySelection, selectedIds: ids, folders, datasets });
      return;
    }
    if (event.key === " " && (event.ctrlKey || event.metaKey) && (event.target as Element).closest("tr") === event.target) {
      event.preventDefault();
      toggle(false);
      return;
    }
    if (event.key === "Enter") {
      // D2: Enter on the focused reveal BUTTON is the button's own
      // activation — let the native click fire instead of opening the row.
      if ((event.target as Element).closest(".qzk-details-reveal")) return;
      event.preventDefault();
      onOpen(node);
    }
  };

  return (
    <tr
      className={`${selected ? "selected" : ""}${drop.dropClass}`.trim() || undefined}
      data-lib-row={node.key}
      {...(ariaRowIndex != null ? { "aria-rowindex": ariaRowIndex } : {})}
      data-ds-id={node.kind === "worksheet" ? node.entityId : undefined}
      // A page row stands for layer 1: its key, always (the Tree/Details switch), and as the alias a collapsed page
      // answers to (Show in Library, closing Tiles) — as the Tree's page row does.
      data-lib-lead={page?.leadKey}
      data-lib-wb={page && !page.expanded ? page.leadKey : undefined}
      tabIndex={isRoving ? 0 : -1}
      aria-selected={selected}
      title={`${node.name} — ${row.type}; ${row.location}; ${row.dimensions}; ${row.source}`}
      onFocus={() => onFocusRow(node.key)}
      onClick={(event) => (event.shiftKey || event.ctrlKey || event.metaKey ? toggle(event.shiftKey) : selectLibraryNode(node))}
      onDoubleClick={() => onOpen(node)}
      onContextMenu={(event) => {
        event.preventDefault();
        selectForMenu();
        openMenuAt(event.clientX, event.clientY);
      }}
      onKeyDown={onKeyDown}
      {...(movable ? source : {})}
      {...drop.dropProps}
    >
      {drop.cue}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} help={{ label: "Library items", query: "library items" }} onClose={() => setMenu(null)} />}
      <td className="qzk-details-name" style={{ paddingLeft: indent } as CSSProperties}>
        {page && !searching && (
          <button
            type="button"
            className="qzk-details-caret"
            tabIndex={-1}
            aria-expanded={page.expanded}
            aria-label={`${page.expanded ? "Collapse" : "Expand"} ${node.name} layers`}
            onClick={(event) => { event.stopPropagation(); togglePage(node); }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            {page.expanded ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}
          </button>
        )}
        <span className="qzk-ds-icon" aria-hidden="true" title={libraryNodeLabel(node)}>
          {LIBRARY_NODE_GLYPH[node.kind]}
        </span>
        {renameDraft != null ? (
          <input
            className="qz-input qzk-folder-rename"
            autoFocus
            aria-label={`Rename "${node.name}"`}
            value={renameDraft}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onChange={(event) => onRenameChange({ key: node.key, draft: event.target.value })}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitRename();
              if (event.key === "Escape") onRenameChange(null);
            }}
          />
        ) : (
          <span className="qzk-details-label">{node.name}</span>
        )}
        {(node.kind === "worksheet" || node.kind === "workbook") && renameDraft == null && (
          <RowAddButton
            ids={(s) => (node.kind === "worksheet" ? [node.entityId] : s.datasets.filter((d) => d.workbookId === node.entityId).map((d) => d.id))}
            name={node.name}
            tabIndex={-1} // the row is the table's one tab stop; the menu has the same command
          />
        )}
        <small>{row.location} · {row.dimensions}{page?.matches ? ` · ${page.matches} match` : ""}</small>
      </td>
      {/* PR L (L0.56): generic over the user's selected columns — `columns`
       *  always starts with the Name column, rendered specially above. */}
      {columns.slice(1).map((col) => (
        <td key={col.key} className={col.className}>
          {row[col.key as Exclude<keyof LibraryDetailsRow, "node" | "manualIndex">]}
        </td>
      ))}
      {searching && (
        <td className="qzk-details-actions">
          {/* Rides the roving row's tab stop: reachable by Tab only from the
           *  focused row (one extra stop while searching). */}
          <button
            type="button"
            className="qzk-details-reveal"
            aria-label="Show in Library"
            title="Show in Library"
            tabIndex={isRoving ? 0 : -1}
            onClick={(event) => {
              event.stopPropagation(); // never also select/open the row
              onShowInLibrary?.(node);
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            {/* Compact glyph at narrow container widths, full text at ≥300px —
             *  the accessible name lives on the button either way. */}
            <span className="qzk-reveal-glyph" aria-hidden="true"><Icon d={LOCATE} /></span>
            <span className="qzk-reveal-text">Show in Library</span>
          </button>
        </td>
      )}
    </tr>
  );
}
