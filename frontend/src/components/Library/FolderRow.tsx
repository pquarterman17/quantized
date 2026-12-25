// A folder header in the Library tree (project-organization plan item 3).
// L0.25 (PR #139 review): the caret is the ONLY expand/collapse target; a
// body click selects (librarySelection, visible highlight); a body
// double-click toggles (a folder's "open"); double-click on the NAME renames
// inline (stopPropagation wins over the row open); the count chip is
// the folder's whole-subtree dataset count. It's also a drop target — dragging a
// WORKBOOK row onto it moves that workbook (and every member worksheet's
// folderId with it) into this folder (whole-row target, no split). Context
// menu: New subfolder, Rename, Delete (reparent — a delete re-homes contents,
// never destroys datasets). Indent is inline (depth * step).
//
// PR C review fix: the worksheet→folder drag (a lone DatasetRow dropped
// here) is RETIRED — the tree places a worksheet by its WORKBOOK
// (lib/libraryHierarchy.ts), not its own `folderId`, so a dataset-only
// folderId move was invisible in the tree (visual snap-back) and diverged
// from the workbook's real placement. Moving a single worksheet to another
// workbook/folder is the split-workbook workflow (PR J), not a drag here.
//
// Folder headers ADDITIONALLY accept a dragged folder (plan item 3b): the thin
// top/bottom edge bands reposition the dragged folder as a SIBLING of this one
// (before/after, same parent); the wide middle band reparents it INTO this one.
// See lib/foldertree's dropZoneAt for the pure 3-zone hit-testing. Dropping a
// folder into its own descendant is a silent no-op — `moveFolder` (the store
// action → lib/foldertree's pure `moveFolder`) already guards that cycle via
// `isSelfOrDescendant`, so this component doesn't need to re-check it.
//
// GUI_INTERACTION_PLAN #13: the drag GESTURE now starts only from the grip
// handle (`.qzk-drag-handle`) — the rest of the header keeps its plain
// expand/collapse click and never arms a drag. This changes the drag SOURCE
// affordance only; the onDragOver/onDrop 3-zone drop-target logic below is
// untouched. A folder's `color` (Properties, sub-item 4) tints the caret
// glyph — resolved from the shared `ACCENT_SWATCHES` fixed-paint table
// (store/prefs.ts), the same palette the Preferences accent swatches use.
//
// GUI_INTERACTION #8: the header is now a keyboard-reachable context-menu
// target (ContextMenu key / Shift+F10, matching DatasetRow) with a "⋯"
// resting-cue button coexisting with the drag handle; the menu itself is
// built by `folderRowMenu.ts` from the shared `lib/contextActions.ts`
// registry instead of an inline array.
//
// GUI_INTERACTION #3 sub-item 2b + 3: while ANY dataset/folder drag is in
// flight (`activeDrag`, store/libraryPanel.ts), every folder that's a legal
// drop target gets a subtle resting "candidate" outline — not only the one
// the pointer happens to be over — and the hovered row additionally floats a
// small label near the pointer naming the exact outcome ("Move inside X" /
// "Place before X" / "Place after X"), updated on every dragover.

import { useState, useRef } from "react";

import { plural } from "../../lib/plural";
import { FOLDER_DND, WORKBOOK_DND } from "./dnd";
import FigureHint from "./FigureHint";
import { buildFolderRowMenu } from "./folderRowMenu";
import { useRenameRequest } from "../../lib/renameActive";
import { LIBRARY_NODE_GLYPH, LIBRARY_NODE_LABEL } from "./nodeIcons";
import ContextMenu from "../overlays/ContextMenu";
import { isContextMenuKeyEvent } from "../../lib/contextActions";
import {
  childFolders,
  dropZoneAt,
  isSelfOrDescendant,
  resolveDropBeforeId,
  type DropZone3,
} from "../../lib/foldertree";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import type { FolderNode } from "../../lib/types";
import { ACCENT_SWATCHES } from "../../store/accentSwatches";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { innerTabIndex, type TreeItemProps } from "../../lib/libraryTreeNav";

/** The floating drop-outcome label's text for the given zone (sub-item 3). */
function dropLabelText(zone: DropZone3, name: string): string {
  if (zone === "into") return `Move inside ${name}`;
  return zone === "above" ? `Place before ${name}` : `Place after ${name}`;
}

interface Props {
  folder: FolderNode;
  depth: number;
  count: number;
  expanded: boolean;
  /** The tree node of this folder: its subtree is where a collapsed row counts its graph pages (FigureHint). */
  hintNode?: LibraryNode;
  onFocus?: () => void;
  /** Set inside LibraryTree: treeitem semantics + the roving tab stop (U5). */
  treeItem?: TreeItemProps;
}

export default function FolderRow({ folder, depth, count, expanded, hintNode, onFocus, treeItem }: Props) {
  const toggle = useApp((s) => s.toggleFolderExpanded);
  const selection = useLibraryStore((s) => s.librarySelection);
  const renameFolder = useApp((s) => s.renameFolder);
  const moveWorkbookToFolder = useApp((s) => s.moveWorkbookToFolder);
  const moveFolder = useApp((s) => s.moveFolder);
  const activeDrag = useLibraryStore((s) => s.activeDrag);
  const setActiveDrag = useLibraryStore((s) => s.setActiveDrag);
  const [rename, setRename] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // Unified drop indicator: "into" for a whole-row dataset-drop OR a folder
  // dropped in the middle band; "above"/"below" for a folder dropped near an
  // edge (reposition as a sibling). Null = no drag currently over this row.
  const [dropZone, setDropZone] = useState<DropZone3 | null>(null);
  // Pointer position for the floating drop-outcome label (sub-item 3) — only
  // meaningful while `dropZone` is set (this row is the one being hovered).
  const [dropPointer, setDropPointer] = useState<{ x: number; y: number } | null>(null);
  // Resting "candidate" highlight (sub-item 2b): true for every OTHER legal
  // drop target the instant a drag starts, not only the one under the
  // pointer. A workbook drag accepts any folder; a folder drag excludes
  // itself and its own descendants (moveFolder's own cycle guard, mirrored
  // here so the resting highlight never advertises a drop it would silently
  // reject). A dataset drag is NOT a candidate (PR C review fix: worksheet
  // placement follows its workbook, never a direct folder drop). Folders
  // don't change mid-drag, so a one-time getState() read is enough — only
  // `activeDrag` needs to be reactive.
  const isDropCandidate =
    activeDrag != null &&
    (activeDrag.kind === "workbook" ||
      (activeDrag.kind === "folder" &&
        activeDrag.id !== folder.id &&
        !isSelfOrDescendant(useApp.getState().folders, activeDrag.id, folder.id)));
  // Folder Properties (sub-item 4): a fixed paint value for the picked accent
  // name, or undefined for the neutral default look.
  const folderColorCss = ACCENT_SWATCHES.find((a) => a.id === folder.color)?.c;

  const selected = selection?.kind === "folder" && selection.id === folder.id;
  const commit = () => {
    if (rename != null) renameFolder(folder.id, rename);
    fresh.current = undefined; // only the box that opened on a just-made folder may undo it
    setRename(null);
  };
  // F2 and "New folder" (lib/renameActive.ts). Escape on a just-made folder undoes it.
  const fresh = useRef<number | undefined>(undefined);
  useRenameRequest(`folder:${folder.id}`, (ask) => {
    fresh.current = ask.fresh ? useApp.getState().history.at(-1)?.seq : undefined;
    setRename(folder.name);
  });
  const cancelRename = () => {
    setRename(null);
    const s = useApp.getState();
    if (fresh.current !== undefined && s.history.at(-1)?.seq === fresh.current) s.undo();
    fresh.current = undefined;
  };
  const expand = () => {
    if (!expanded) toggle(folder.id);
  };
  // L0.46: selection marks this folder "current" for import targeting.
  const select = () => useApp.getState().setLibrarySelection({ kind: "folder", id: folder.id });

  // GUI_INTERACTION #8: every item's label/gating/run now lives in the
  // shared `lib/contextActions.ts` folder registry — rebuilt on every render
  // (matching the pre-registry cost profile) since it's cheap and only
  // actually shown while `menu` is set.
  const menuItems = buildFolderRowMenu(folder, count, () => setRename(folder.name), expand, onFocus);

  // Keyboard path (matches DatasetRow): the ContextMenu key / Shift+F10, or
  // the "⋯" resting-cue button, opens the identical menu anchored at the
  // triggering element (no cursor position to anchor a keyboard open to).
  const onHeaderKeyDown = (e: React.KeyboardEvent) => {
    if (!isContextMenuKeyEvent(e)) return;
    e.preventDefault();
    select(); // context-menu key selects first, same as right-click
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ x: r.left + 8, y: r.bottom });
  };
  const openMenuAt = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setMenu({ x: r.left, y: r.bottom });
  };

  return (
    <div
      className={`qzk-folder-head${selected ? " selected" : ""}${dropZone === "into" ? " dropinto" : ""}${
        dropZone === "above" || dropZone === "below" ? ` drop-${dropZone}` : ""
      }${isDropCandidate && !dropZone ? " drop-candidate" : ""}`}
      style={{ paddingLeft: 6 + depth * 14 }}
      data-lib-row={`folder:${folder.id}`}
      tabIndex={0}
      {...treeItem}
      // L0.25 (PR #139 review): a body click SELECTS only — disclosure is
      // the caret's alone (below, same isolation as WorkbookRow's); a body
      // double-click is the folder's "open" (toggle). Right-click selects
      // BEFORE showing its menu so the menu always acts on the highlighted
      // row. The name span's own double-click rename stopPropagation()s and
      // wins over the row-level open, matching its visible affordance.
      onClick={select}
      onDoubleClick={() => toggle(folder.id)}
      onKeyDown={onHeaderKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        select();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(WORKBOOK_DND)) {
          e.preventDefault();
          if (dropZone !== "into") setDropZone("into");
          setDropPointer({ x: e.clientX, y: e.clientY });
        } else if (e.dataTransfer.types.includes(FOLDER_DND)) {
          e.preventDefault();
          const zone = dropZoneAt(e.currentTarget.getBoundingClientRect(), e.clientY);
          if (zone !== dropZone) setDropZone(zone);
          setDropPointer({ x: e.clientX, y: e.clientY });
        }
      }}
      onDragLeave={() => {
        setDropZone(null);
        setDropPointer(null);
      }}
      onDrop={(e) => {
        const zone = dropZone ?? dropZoneAt(e.currentTarget.getBoundingClientRect(), e.clientY);
        setDropZone(null);
        setDropPointer(null);
        // Review round (Details' identical hole): a drop onto the container
        // the node is ALREADY in must not reach a store action — both actions
        // record their undo step BEFORE doing anything, so a no-op move would
        // leave a do-nothing entry on the history stack.
        if (e.dataTransfer.types.includes(WORKBOOK_DND)) {
          const id = e.dataTransfer.getData(WORKBOOK_DND);
          if (!id) return;
          const workbook = useApp.getState().workbooks.find((w) => w.id === id);
          if (!workbook || (workbook.folderId ?? null) === folder.id) return;
          e.preventDefault();
          e.stopPropagation();
          moveWorkbookToFolder(id, folder.id);
          expand();
          return;
        }
        if (e.dataTransfer.types.includes(FOLDER_DND)) {
          const draggedId = e.dataTransfer.getData(FOLDER_DND);
          if (!draggedId || draggedId === folder.id) return; // no-op: dropped onto itself
          e.preventDefault();
          e.stopPropagation();
          if (zone === "into") {
            // Already this folder's child: nothing to reparent.
            if (useApp.getState().folders.find((f) => f.id === draggedId)?.parentId === folder.id) {
              expand();
              return;
            }
            moveFolder(draggedId, folder.id); // reparent — becomes a new child, appended
            expand();
          } else {
            // Reposition as a SIBLING of this folder, under ITS parent.
            const siblingIds = childFolders(useApp.getState().folders, folder.parentId).map((f) => f.id);
            const beforeId = resolveDropBeforeId(siblingIds, folder.id, zone);
            moveFolder(draggedId, folder.parentId, beforeId);
          }
        }
      }}
    >
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} help={{ label: "folders", query: "library folders" }} onClose={() => setMenu(null)} />}
      {/* Floating drop-outcome label (sub-item 3) — one cheap absolutely-
       *  positioned element, updated on every dragover while THIS row is the
       *  one being hovered; `pointer-events: none` (shell.css) so it never
       *  steals the drop itself. */}
      {dropZone && dropPointer && (
        <div className="qzk-drop-label" style={{ left: dropPointer.x + 14, top: dropPointer.y + 14 }}>
          {dropLabelText(dropZone, folder.name)}
        </div>
      )}
      {/* Dedicated drag handle (plan #13 sub-item 1) — the ONLY draggable
       *  element, so a drag only ever starts here; renaming still suppresses
       *  it (a native drag would fight the input's own text-selection). */}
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
          e.dataTransfer.setData(FOLDER_DND, folder.id);
          e.dataTransfer.effectAllowed = "move";
          setActiveDrag({ kind: "folder", id: folder.id });
        }}
        onDragEnd={() => setActiveDrag(null)}
        onClick={(e) => e.stopPropagation()}
      >
        ⠿
      </span>
      {/* Resting cue (GUI_INTERACTION #8): reveals on row hover/focus, opens
       *  the identical menu the header's own right-click does. */}
      <button
        className="qzk-menu-btn"
        tabIndex={innerTabIndex(treeItem)}
        title="More actions"
        aria-label="More actions"
        onClick={(e) => {
          e.stopPropagation();
          select(); // the "⋯" menu acts on the highlighted row, like right-click
          openMenuAt(e.currentTarget);
        }}
      >
        ⋯
      </button>
      {/* L0.25: the caret is the ONLY expand/collapse click target — it
       *  toggles without selecting or opening (stopPropagation on both). */}
      <span
        className="qzk-group-caret"
        role="button"
        tabIndex={-1}
        aria-label={expanded ? "Collapse folder" : "Expand folder"}
        style={folderColorCss ? { color: folderColorCss } : undefined}
        onClick={(e) => {
          e.stopPropagation();
          toggle(folder.id);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {expanded ? "▾" : "▸"}
      </span>
      {/* UX-R3: a distinct per-kind glyph, matching WorkbookRow's own
       *  `qzk-workbook-icon` — the tree's items were otherwise "similarly
       *  weighted" with nothing but the caret and indent telling a folder
       *  apart from a workbook at a glance. The mark itself now comes from
       *  `nodeIcons.ts` (UX-004), the one place any Library view may declare
       *  a node-type glyph; it was ▦ here, which also meant Figure page,
       *  Worksheet and two different commands elsewhere. Tinted with the
       *  same `folderColorCss` swatch as the caret above (F5 review fix) — a
       *  folder's Properties color should read consistently across both
       *  glyphs, not just the caret. The tint is decoration ON TOP of an
       *  already-distinct shape: colour is never the only channel. */}
      <span
        className="qzk-folder-icon"
        aria-hidden="true"
        title={LIBRARY_NODE_LABEL.folder}
        style={folderColorCss ? { color: folderColorCss } : undefined}
      >
        {LIBRARY_NODE_GLYPH.folder}
      </span>
      {rename != null ? (
        <input
          className="qz-input qzk-folder-rename"
          aria-label={`Rename "${folder.name}"`}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          value={rename}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setRename(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") cancelRename();
          }}
        />
      ) : (
        <span
          className="qzk-group-name"
          title={`${folder.name} — double-click to rename`}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setRename(folder.name);
          }}
        >
          {folder.name}
        </span>
      )}
      {hintNode && <FigureHint node={hintNode} expanded={expanded} treeItem={treeItem} />}
      {/* UX-001 tree-wide icon/badge audit: matches WorkbookRow's own
       *  worksheet-count chip, which already carried a title explaining what
       *  the bare number means — this one didn't. */}
      <span className="qzk-group-count" title={`${count} dataset${plural(count)} in this folder (including subfolders)`}>
        {count}
      </span>
    </div>
  );
}
