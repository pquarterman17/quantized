// A folder header in the Library tree (project-organization plan item 3).
// L0.25 (PR #139 review): the caret is the ONLY expand/collapse target; a
// body click selects (librarySelection, visible highlight); a body
// double-click toggles (a folder's "open"); double-click on the NAME renames
// inline (stopPropagation wins over the row open); the count chip is
// the folder's whole-subtree dataset count. Context menu: New subfolder, Rename,
// Delete (reparent — a delete re-homes contents, never destroys datasets).
// Indent is inline (depth * step). A folder's `color` (Properties) tints the
// caret glyph, from the shared `ACCENT_SWATCHES` fixed-paint table.
//
// Drag and drop (useRowDrag.tsx, lib/libraryMove.ts): the whole row is the handle; a
// workbook or folder dropped on the middle goes inside, and on an edge goes
// before or after where that order is real. While such a drag is in flight,
// every legal folder gets a subtle resting "candidate" outline (#3 2b).
//
// GUI_INTERACTION #8: the header is a keyboard-reachable context-menu target
// (ContextMenu key / Shift+F10, matching DatasetRow) with a "⋯" resting-cue
// button; the menu is built by `folderRowMenu.ts` from the shared
// `lib/contextActions.ts` registry.

import { useState, useRef } from "react";

import { plural } from "../../lib/plural";
import FigureHint from "./FigureHint";
import { buildFolderRowMenu } from "./folderRowMenu";
import { useRowDragSource, useRowDrop } from "./useRowDrag";
import { useRenameRequest } from "../../lib/renameActive";
import { LIBRARY_NODE_GLYPH, LIBRARY_NODE_LABEL } from "./nodeIcons";
import ContextMenu from "../overlays/ContextMenu";
import { isContextMenuKeyEvent } from "../../lib/contextActions";
import { isSelfOrDescendant } from "../../lib/foldertree";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import type { FolderNode } from "../../lib/types";
import { ACCENT_SWATCHES } from "../../store/accentSwatches";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { innerTabIndex, type TreeItemProps } from "../../lib/libraryTreeNav";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../lib/glyphPaths";
import { MORE } from "../../lib/glyphPathsPanels";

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
  const activeDrag = useLibraryStore((s) => s.activeDrag);
  const [rename, setRename] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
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
  const drag = useRowDragSource({ kind: "folder", id: folder.id }, rename != null);
  const drop = useRowDrop(`folder:${folder.id}`, true, expand);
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
      className={`qzk-folder-head${selected ? " selected" : ""}${drop.dropClass}${isDropCandidate && !drop.dropClass ? " drop-candidate" : ""}`}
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
      {...drag}
      {...drop.dropProps}
    >
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} help={{ label: "folders", query: "library folders" }} onClose={() => setMenu(null)} />}
      {drop.cue}
      <span className="qzk-drag-handle" aria-hidden="true">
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
        <Icon d={MORE} />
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
        {expanded ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}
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
