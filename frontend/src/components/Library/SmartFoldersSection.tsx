// Smart folders (project-organization plan item 9) — saved tag/name/format
// queries rendered as cross-cutting Library sections layered over the folder
// tree. Membership is derived per render (lib/smartfolders.smartFolderMembers)
// so a dataset can appear in several smart folders AND in its containment
// folder — these are saved searches, deliberately secondary to the tree.
// Hidden until the first smart folder exists (create one from the Library
// filter's ☆ button, or ＋ here afterwards).

import { useRef, useState } from "react";

import DatasetRow from "./DatasetRow";
import { absorbStrayDeleteOnContainer, removeRowSafely } from "../../lib/focusGuard";
import { folderPathLabel } from "../../lib/foldertree";
import { smartFolderMembers } from "../../lib/smartfolders";
import { useApp } from "../../store/useApp";
import { askParams } from "../overlays/ParamDialog";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT, STAR } from "../../lib/glyphPaths";
import { PENCIL, TRASH } from "../../lib/glyphPathsPanels";

interface Props {
  /** Click a tag chip inside a member row to filter the library to it. */
  onFilterTag: (tag: string) => void;
}

const QUERY_HINT = "terms AND'ed; bare = name/tag, or tag:… name:… format:…";

/** Shared name+query prompt (create + edit). Returns null on cancel. */
async function promptSmartFolder(
  title: string,
  name: string,
  query: string,
): Promise<{ name: string; query: string } | null> {
  const p = await askParams(title, [
    { key: "name", label: "Name", type: "text", default: name },
    { key: "query", label: "Query", type: "text", default: query, hint: QUERY_HINT },
  ], { confirmLabel: "Save" });
  if (!p || !String(p.name).trim()) return null;
  return { name: String(p.name), query: String(p.query) };
}

export default function SmartFoldersSection({ onFilterTag }: Props) {
  const smartFolders = useApp((s) => s.smartFolders);
  const datasets = useApp((s) => s.datasets);
  const activeId = useApp((s) => s.activeId);
  const selectedIds = useApp((s) => s.selectedIds);
  const folders = useApp((s) => s.folders);
  const addSmartFolder = useApp((s) => s.addSmartFolder);
  const updateSmartFolder = useApp((s) => s.updateSmartFolder);
  const removeSmartFolder = useApp((s) => s.removeSmartFolder);
  // Collapsed by default — a broad query can match much of the library, and
  // the count chip already answers "how many" at a glance.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  // Retrospective-audit P1 fix: the × button unmounts its own row on click —
  // without the focusGuard pair, focus dropped to <body> and the next
  // Delete/Backspace removed the active DATASET (focusGuard.ts's incident
  // class, unwired here).
  const containerRef = useRef<HTMLDivElement>(null);

  if (smartFolders.length === 0) return null;

  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="qzk-lib-group" ref={containerRef} tabIndex={-1} onKeyDown={absorbStrayDeleteOnContainer}>
      <div style={{ display: "flex", alignItems: "stretch" }}>
        <span className="qzk-lib-title" style={{ flex: 1, padding: "4px 6px" }}>
          Smart folders
        </span>
        <Button variant="ghost" size="sm"
          aria-label="New smart folder"
          title="New smart folder…"
          onClick={() => {
            void promptSmartFolder("New smart folder", "", "").then((r) => {
              if (r) addSmartFolder(r.name, r.query);
            });
          }}
        >
          ＋
        </Button>
      </div>
      {smartFolders.map((sf) => {
        const members = smartFolderMembers(datasets, sf);
        const open = openIds.has(sf.id);
        return (
          <div key={sf.id}>
            <div style={{ display: "flex", alignItems: "stretch" }}>
              <button
                className="qzk-group-head"
                // minWidth 0 lets the name span shrink + ellipsize inside the
                // flex row instead of pushing the ✎/× buttons out of it (a
                // real-layout bug jsdom can't surface — caught by tools/visual).
                style={{ flex: 1, minWidth: 0 }}
                title={sf.query ? `query: ${sf.query}` : "empty query — matches everything"}
                onClick={() => toggle(sf.id)}
              >
                <span className="qzk-group-caret">{open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}</span>
                <span className="qzk-group-name"><Icon d={STAR} /> {sf.name}</span>
                <span className="qzk-group-count">{members.length}</span>
              </button>
              <Button variant="ghost" size="sm"
                aria-label="Edit smart folder"
                title="Edit smart folder…"
                onClick={() => {
                  void promptSmartFolder("Edit smart folder", sf.name, sf.query).then((r) => {
                    if (r) updateSmartFolder(sf.id, r.name, r.query);
                  });
                }}
              >
                <Icon d={PENCIL} />
              </Button>
              <Button variant="ghost" size="sm"
                aria-label="Delete smart folder"
                title="Delete smart folder (datasets are untouched)"
                onClick={() => removeRowSafely(containerRef.current, () => removeSmartFolder(sf.id))}
              >
                <Icon d={TRASH} />
              </Button>
            </div>
            {open &&
              members.map((d) => (
                <DatasetRow
                  key={d.id}
                  dataset={d}
                  active={d.id === activeId}
                  selected={selectedIds.includes(d.id)}
                  showReorder={false}
                  canMoveUp={false}
                  canMoveDown={false}
                  onFilterTag={onFilterTag}
                  depth={1}
                  folderCaption={folderPathLabel(folders, d.folderId)}
                />
              ))}
            {open && members.length === 0 && (
              <div className="qzk-ds-meta" style={{ padding: "2px 20px" }}>
                no matches
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
