// The Library browser: the whole project in the stage, as a sortable table or
// as tiles. The Library column beside it stays the Tree. Both layouts consume
// the same hierarchy, menus and open/select dispatchers as the Tree, and
// browsing never changes the plot.

import { useCallback, useMemo, useRef, useState } from "react";

import { useEscapeSurface } from "../../lib/escapeStack";
import { filterLibraryHierarchy, type LibraryContentFilter } from "../../lib/libraryExplorer";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { loadLibraryBrowserLayout, saveLibraryBrowserLayout, type LibraryBrowserLayout } from "../../lib/libraryViewPrefs";
import { useLibraryBrowser } from "../../store/libraryBrowser";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";
import LibraryBrowserTiles from "./LibraryBrowserTiles";
import LibraryDetails from "./LibraryDetails";
import { openLibraryNode, opensInStage } from "./libraryOpen";
import { deriveSelectedKey } from "./librarySelectedKey";
import { useLibraryHierarchyModel } from "./useLibraryHierarchyRows";
import Icon from "../primitives/Icon";
import { ARROW_LEFT } from "../../lib/glyphPathsPanels";

const LAYOUTS: { id: LibraryBrowserLayout; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "tiles", label: "Tiles" },
];

export default function LibraryWorkspace({ onClose }: { onClose?: () => void }) {
  const setOpen = useLibraryBrowser((s) => s.setOpen);
  const { hierarchy } = useLibraryHierarchyModel();
  const [layout, setLayout] = useState<LibraryBrowserLayout>(loadLibraryBrowserLayout);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<LibraryContentFilter>("all");
  const sectionRef = useRef<HTMLElement>(null);
  const shown = useMemo(() => filterLibraryHierarchy(hierarchy, kind), [hierarchy, kind]);
  // A filter is answered by the table: tiles browse one location at a time.
  const table = layout === "table" || query.trim() !== "" || kind !== "all";

  const close = useCallback((): void => {
    // An event handler, not render: a fresh getState() read is correct.
    const st = useApp.getState();
    const key = deriveSelectedKey(st.librarySelection, st.selectedIds);
    if (key) st.requestReveal(key);
    setOpen(false);
    onClose?.();
    if (!key) return;
    let attempts = 0;
    const restoreFocus = (): void => {
      const row = document.querySelector(`[data-lib-row="${CSS.escape(key)}"], [data-lib-wb="${CSS.escape(key)}"], [data-ds-id="${CSS.escape(key.replace(/^worksheet:/, ""))}"]`) as HTMLElement | null;
      if (row) row.focus();
      else if (++attempts < 5) requestAnimationFrame(restoreFocus);
    };
    requestAnimationFrame(restoreFocus);
  }, [setOpen, onClose]);

  // Escape belongs to the whole browser session, not only its descendants:
  // focus may still be on the column's button or a tree row. It takes its
  // place in the ordered registry (lib/escapeStack.ts) at the `workspace`
  // layer, so a floating window in front claims the key first.
  useEscapeSurface("workspace", () => {
    close();
    return true;
  });

  const pick = (next: LibraryBrowserLayout): void => {
    saveLibraryBrowserLayout(next);
    setLayout(next);
    // Tiles show one location, so they drop a filter; the table keeps it.
    if (next === "table") return;
    setQuery("");
    setKind("all");
  };
  const openFromTable = (node: LibraryNode): void => {
    openLibraryNode(node);
    // As on a tile: an open that shows on the plot leaves the browser.
    if (opensInStage(node)) close();
  };
  const showInLibrary = (node: LibraryNode): void => {
    setQuery("");
    useApp.getState().requestReveal(node.key);
  };

  return (
    <section className="qzk-library-workspace" aria-label="Library browser" ref={sectionRef}>
      <header className="qzk-library-workspace-head">
        <h1>Library browser</h1>
        <div className="qzk-library-browser-tools">
          <div role="group" aria-label="Library browser layout">
            {LAYOUTS.map((l) => (
              <Button key={l.id} type="button" size="sm" aria-pressed={(table ? "table" : "tiles") === l.id} onClick={() => pick(l.id)}>
                {l.label}
              </Button>
            ))}
          </div>
          <input
            className="qz-input"
            aria-label="Filter Library browser"
            placeholder="⌕ Filter… (tag:… format:…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Escape clears the filter; a second Escape leaves the box.
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              if (query) setQuery("");
              else e.currentTarget.blur();
            }}
          />
          <select className="qz-select" aria-label="Show kind" value={kind} onChange={(e) => setKind(e.target.value as LibraryContentFilter)}>
            <option value="all">All kinds</option>
            <option value="data">Data</option>
            <option value="figures">Graphs and figures</option>
            <option value="reports">Reports</option>
          </select>
        </div>
        <button type="button" className="qzk-library-return" onClick={close} title="Return to the unchanged active graph (Esc)">
          <span><Icon d={ARROW_LEFT} /> Back to plot</span> <kbd>Esc</kbd>
        </button>
      </header>
      {table ? (
        <LibraryDetails
          hierarchy={shown}
          searchQuery={query}
          filtered={kind !== "all"}
          onShowInLibrary={showInLibrary}
          onOpen={openFromTable}
          onStageReturn={close}
          panelRef={sectionRef}
        />
      ) : (
        <LibraryBrowserTiles onClose={close} scrollRef={sectionRef} />
      )}
    </section>
  );
}
