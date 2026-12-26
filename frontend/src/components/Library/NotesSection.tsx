// The Library's "Notes" group: the project's own free-text notes (lib/projectNotes.ts), one row each. Double-click or Enter opens a
// note in a window of its own; the row's menu (right-click or the "⋯" button) renames, duplicates, moves into a folder and deletes.
// A note moved into a folder is listed under that folder's name. The Library's search box filters the group by a note's name AND its
// text and shows the line that matched. LAZY: the group's chunk loads when the first note exists; the actions load on the first use.

import { useState } from "react";

import { noteMatches, noteSnippet } from "../../lib/projectNoteSearch";
import { folderPathLabel } from "../../lib/foldertree";
import type { FolderNode } from "../../lib/types";
import type { ProjectNote } from "../../lib/projectNotes";
import { runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenu";
import { askConfirm } from "../overlays/ConfirmDialog";
import { askParams } from "../overlays/ParamDialog";
import { nodeNote } from "../../lib/glyphs";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../lib/glyphPaths";
import { MORE } from "../../lib/glyphPathsPanels";

const actions = () => runLazy("Loading notes…", () => import("../../store/projectNotesRun"));

async function rename(note: ProjectNote): Promise<void> {
  const p = await askParams("Rename note", [{ key: "name", label: "Name", type: "text", default: note.name }], { confirmLabel: "Rename" });
  if (p && String(p.name).trim()) (await actions()).renameNote(note.id, String(p.name));
}

async function moveTo(note: ProjectNote, folders: FolderNode[]): Promise<void> {
  const labels: Record<string, string> = { "": "(top of the Notes group)" };
  for (const f of folders) labels[f.id] = folderPathLabel(folders, f.id) ?? f.name;
  const p = await askParams("Move note", [
    { key: "folder", label: "Into folder", type: "select", default: note.folderId ?? "", options: Object.keys(labels), optionLabels: labels },
  ], { confirmLabel: "Move" });
  if (p) (await actions()).moveNote(note.id, String(p.folder) || null);
}

async function remove(note: ProjectNote): Promise<void> {
  if (note.text.trim() && !(await askConfirm("Delete note", `Delete "${note.name}"? Undo brings it back.`, "Delete", true))) return;
  (await actions()).deleteNote(note.id);
}

function menuItems(note: ProjectNote, folders: FolderNode[]): ContextMenuItem[] {
  return [
    { label: "Open", run: () => void actions().then((m) => m.openNote(note.id)) },
    { label: "Rename…", run: () => void rename(note) },
    { label: "Duplicate", run: () => void actions().then((m) => m.duplicateNote(note.id)) },
    { label: "Move to folder…", run: () => void moveTo(note, folders) },
    { separator: true },
    { label: "Delete", danger: true, run: () => void remove(note) },
  ];
}

export default function NotesSection({ query = "" }: { query?: string }) {
  const notes = useApp((s) => s.projectNotes);
  const folders = useApp((s) => s.folders);
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; note: ProjectNote } | null>(null);
  if (notes.length === 0) return null;

  const searching = query.trim() !== "";
  const shown = searching ? notes.filter((n) => noteMatches(n, query)) : notes;
  if (searching && shown.length === 0) return null;
  const folderName = (id?: string): string => (id && folders.some((f) => f.id === id) ? folderPathLabel(folders, id) ?? "" : "");
  const groups = new Map<string, ProjectNote[]>();
  for (const n of shown) groups.set(folderName(n.folderId), [...(groups.get(folderName(n.folderId)) ?? []), n]);
  const heads = [...groups.keys()].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));

  return (
    <div className="qzk-lib-group" data-testid="notes-group">
      <button className="qzk-group-head" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>
        <span className="qzk-group-caret">{collapsed ? <Icon d={CHEVRON_RIGHT} /> : <Icon d={CHEVRON_DOWN} />}</span>
        <span className="qz-icon-glyph" aria-hidden="true">{nodeNote}</span>
        <span className="qzk-group-name">Notes</span>
        <span className="qzk-group-count">{shown.length}</span>
      </button>
      {!collapsed && heads.map((head) => (
        <div key={head || "top"}>
          {head && <div className="qzk-fig-meta" style={{ padding: "2px 10px" }}>in {head}</div>}
          {groups.get(head)!.map((n) => (
            <div
              key={n.id}
              className="qzk-fig-item"
              role="button"
              tabIndex={0}
              data-note-id={n.id}
              title={`open note "${n.name}" (double-click)`}
              onDoubleClick={() => void actions().then((m) => m.openNote(n.id))}
              onKeyDown={(e) => {
                if (e.key === "Enter") void actions().then((m) => m.openNote(n.id));
                else if (e.key === "F2") void rename(n);
              }}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, note: n }); }}
            >
              <span className="qzk-fig-name">
                <span className="qzk-ds-icon" aria-hidden="true">{nodeNote}</span>
                {n.name}
              </span>
              <span className="qzk-fig-meta">
                {searching ? noteSnippet(n, query) : n.source ? `copy of Origin note ${n.source}` : `${n.text.length.toLocaleString()} characters`}
              </span>
              <button
                className="qzk-menu-btn"
                aria-label={`Note menu: ${n.name}`}
                onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom, note: n }); }}
              ><Icon d={MORE} /></button>
            </div>
          ))}
        </div>
      ))}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.note, folders)} help={{ label: "notes", query: "library items" }} onClose={() => setMenu(null)} />}
    </div>
  );
}
