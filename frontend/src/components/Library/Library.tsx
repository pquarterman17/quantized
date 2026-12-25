// Left Project Explorer: imports, folder/workbook/worksheet hierarchy,
// selection, search/reveal, view switching, and session-only browse focus.
// The canonical structure remains lib/libraryHierarchy; this component only
// composes its presentation and the panel-level interaction surfaces.

import "../../store/moreActionsWarm";
import { useLibraryBackgroundMenu } from "./useLibraryBackgroundMenu";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { lazyRegion } from "../../lib/lazyRegion";
import LibrarySections from "./LibrarySections";
import LibraryFocusBar from "./LibraryFocusBar";
import LibraryExplorerControls from "./LibraryExplorerControls";
import { LIBRARY_NODE_GLYPH } from "./nodeIcons";
import LibraryViewSelector from "./LibraryViewSelector";
import { useLibraryHierarchyModel } from "./useLibraryHierarchyRows";
import { useLibraryFocus } from "./useLibraryFocus";
import { libraryResizeKeys, useLibraryResize } from "./useLibraryResize";
import { LIBRARY_PANEL_WIDTH_MAX, LIBRARY_PANEL_WIDTH_MIN } from "../../store/prefs";
import { useRevealImported } from "./useRevealImported";
import { PanelPinButton } from "../Shell/PanelPinButton";
import { usePanelOverlay } from "../../store/panelLayout";
import { expandLibraryAncestors } from "../../lib/libraryReveal";
import { useLibraryViewTransition } from "./useLibraryViewTransition";
import { useFileDropTarget } from "../../lib/fileDrop";
import { folderPath } from "../../lib/foldertree";
import { originSheetGroups, originSheetNumber } from "../../lib/grouping";
import { runImportEntry } from "../../lib/importEntry";
import { matchesQuery, parseQuery } from "../../lib/smartfolders";
import type { LibraryViewMode } from "../../lib/libraryViewPrefs";
import { libraryNodeCount, type LibraryContentFilter } from "../../lib/libraryExplorer";
import type { LibraryNode, LibraryNodeKey } from "../../lib/libraryHierarchy";
import { selectLibraryNode } from "../../lib/librarySelect";

// Bundle diet slice 4 (plans/BUNDLE_HEADROOM.md): the multi-select action bar
// renders null below two selected rows, so its chunk waits for the second row
// the user picks. The flat sections are deferred the same way, one gate each,
// inside LibrarySections.tsx.
const MultiSelectBar = lazyRegion(() => import("./MultiSelectBar"), "Library");
// PR C: LibraryTree pulls in WorkbookRow/ArtifactRows/the workbook menu
// registry/FolderRow — lazy like the sections (MAIN_PLAN #29's
// eager-bundle budget; the pure hierarchy build itself stays eager via
// useLibraryHierarchyRows since `rows.length` drives inTree/HomeScreen).
const LibraryTree = lazyRegion(() => import("./LibraryTree"), "Library");
const LibraryTrashRow = lazyRegion(() => import("./LibraryTrashRow"), "Library");
const LibraryDetails = lazyRegion(() => import("./LibraryDetails"), "Library");
// The resume/start surface exists only for a genuinely empty Library. Keep it
// out of every established project's startup bundle. Like the other optional
// Library bodies it has no Suspense fallback: an empty Library shows nothing
// below the header for the one localhost chunk fetch, then Home.
const HomeScreen = lazyRegion(() => import("./HomeScreen"), "Library");
// Bundle diet slice 6 (plans/BUNDLE_HEADROOM.md): the flat-list fallback body
// (query empty, hierarchy empty) — see LibraryFlatRows.tsx's own header for
// why this is the only static edge that kept DatasetRow.tsx eager.
const LibraryFlatRows = lazyRegion(() => import("./LibraryFlatRows"), "Library");
import { useApp } from "../../store/useApp";
// Lazy: the click is the first time it is needed.
const newFolder = () => void runLazy("Loading folder actions…", () => import("../../lib/libraryNewFolder")).then((m) => m.newLibraryFolder(), onLoadFailure);
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { askParams } from "../overlays/ParamDialog";
import { IconButton } from "../primitives/IconButton";


interface LibraryProps {
  /** App owns this while the wide Tiles workspace is available. Tests and
   *  embedded harnesses may omit it and retain the original local behavior. */
  viewMode?: LibraryViewMode;
  onViewModeChange?: (mode: LibraryViewMode) => void;
}

export default function Library({ viewMode: controlledViewMode, onViewModeChange }: LibraryProps = {}) {
  const libraryPanelWidth = useApp((s) => s.libraryPanelWidth);
  // A strip Library is hidden and inert, except while a strip icon has dropped it over the plot.
  const strip = useApp((s) => s.leftCollapsed);
  const droppedOver = usePanelOverlay((o) => o.panel === "left");
  const collapsed = strip && !droppedOver;
  const datasets = useApp((s) => s.datasets);
  const trashed = useApp((s) => s.trash.length > 0);
  const activeId = useApp((s) => s.activeId);
  const selectedIds = useApp((s) => s.selectedIds);
  const importFiles = useApp((s) => s.importFiles);
  const folders = useApp((s) => s.folders);
  const addSmartFolder = useApp((s) => s.addSmartFolder);
  const addCollection = useApp((s) => s.addCollection);
  const toggleFolderExpanded = useApp((s) => s.toggleFolderExpanded);
  const revealTarget = useLibraryStore((s) => s.revealTarget);
  const clearReveal = useLibraryStore((s) => s.clearReveal);
  const requestReveal = useLibraryStore((s) => s.requestReveal);
  const startResize = useLibraryResize();
  // E-c3 large-Library safeguard: the ONE real scrolling ancestor for both
  // Tree and Details — header/search/sections and the row list share this
  // one scrollbar (shell.css's `.qzk-library { overflow-y: auto }`), so
  // their virtualization hooks must measure/scroll THIS element, not their
  // own row container.
  const panelRef = useRef<HTMLElement>(null);
  const { hierarchy, rows: allRows } = useLibraryHierarchyModel();
  const [query, setQuery] = useState("");
  const [contentFilter, setContentFilter] = useState<LibraryContentFilter>("all");
  const { dragging, props: dropProps } = useFileDropTarget((f) => importFiles(f));
  const { viewMode, changeViewMode, rememberLibraryFocus } = useLibraryViewTransition({
    controlledMode: controlledViewMode, onModeChange: onViewModeChange,
    hierarchy, rows: allRows,
  });
  const libraryFocus = useLibraryFocus(hierarchy, allRows, contentFilter);
  useRevealImported(datasets, activeId, libraryFocus.hierarchy, requestReveal);

  // "Show in Library" (plan #13 sub-item 2; PR C adds the workbook step;
  // PR D2 generalizes it to EVERY hierarchy node kind for L0.26's search
  // reveal): the target posted to `revealTarget` — a canonical
  // `kind:id` LibraryNodeKey, or a bare dataset id (the pre-D2 callers) —
  // clears the filter, expands every collapsed ancestor folder/workbook,
  // selects the node per the L0.25 contract, and scrolls its row into view,
  // then clears the signal. A stale/unknown target just clears silently.
  const reveal = useEffectEvent((revealTarget: string) => {
    const key = (revealTarget.includes(":") ? revealTarget : `worksheet:${revealTarget}`) as LibraryNodeKey;
    clearReveal();
    const node = hierarchy.byKey.get(key);
    if (!node) return;
    libraryFocus.clearFocus();
    if (!libraryFocus.projectHierarchy.byKey.has(key)) setContentFilter("all"); // the type filter would hide it
    setQuery("");
    expandLibraryAncestors(hierarchy, key);
    // Compatibility half (the pre-D2 contract): a legacy worksheet with a
    // folderId but no workbook sits at the hierarchy ROOT (nesting is
    // workbook-driven), so its folder ancestors don't appear in the parent
    // walk above — expand them from the folder tree exactly as before.
    if (node.kind === "worksheet") {
      for (const f of folderPath(folders, node.entity.folderId ?? null)) {
        if (!useApp.getState().expandedFolders.includes(f.id)) toggleFolderExpanded(f.id);
      }
    }
    selectLibraryNode(node);
    // The row may be inside a lazy renderer that only mounts after the
    // query clears — retry across a few frames like the focus-restore
    // effect above rather than introducing timers.
    let attempts = 0;
    const tryScroll = (): void => {
      const target = document.querySelector(
        `[data-lib-row="${CSS.escape(key)}"], [data-ds-id="${CSS.escape(node.entityId)}"], [data-lib-wb="${CSS.escape(key)}"]`,
      );
      if (target) target.scrollIntoView?.({ block: "nearest" }); // absent in jsdom
      else if (++attempts < 5) requestAnimationFrame(tryScroll);
    };
    requestAnimationFrame(tryScroll);
  });
  useEffect(() => {
    if (revealTarget) reveal(revealTarget);
  }, [revealTarget]);

  // MAIN #31: routes through the shared entry point so a desktop shell gets a
  // NATIVE dialog (paths -> source.path) and a browser gets today's picker.
  const onImport = () => void runImportEntry(useApp.getState());

  // Filter through the shared smart-folder grammar (lib/smartfolders): a bare
  // term matches the dataset name OR any tag (the historical behavior — a tag
  // chip click still just sets the query), while tag:/name:/format: terms
  // narrow to one field. The SAME matcher powers saved smart folders, so a
  // query proven here can be saved as one via the ☆ button (item 9).
  const terms = parseQuery(query);
  const shown = datasets.filter((d) => matchesQuery(d, terms));
  // Reorder is the flat manual-order tool; it operates on the global list, so it
  // only makes sense when the list isn't filtered or organized into folders (the
  // tree has its own drag reorder — item 3b — plus its menu ordering).
  const canReorder = query.trim() === "" && folders.length === 0;

  // Non-first sheets of a multi-sheet Origin pseudo-book get a subtle indent +
  // "sheet N" chip in the row so the parent/child relation reads at a glance —
  // but ONLY as a fallback for un-foldered legacy datasets (a pre-item-4 .dwk):
  // once folders exist, the real nesting from `planOriginFolders` already
  // conveys the same relationship, so the chip would just be a redundant
  // decoration on top of it (item 4/6 — retire as the primary indicator).
  // Computed off the full library (not `shown`) so filtering doesn't change it.
  const sheetOf = new Map<string, number>();
  if (folders.length === 0) {
    for (const g of originSheetGroups(datasets)) {
      for (const member of g.members) {
        const n = originSheetNumber(member);
        if (n > 1) sheetOf.set(member.id, n);
      }
    }
  }

  const searchActive = query.trim() !== "";
  // Search uses the project-wide Details surface; otherwise render the
  // current Tree/Details explorer projection.
  const rows = libraryFocus.rows;
  const browseHierarchy = libraryFocus.hierarchy;
  const inHierarchy = query.trim() === "" && allRows.length > 0;
  const showInLibrary = (node: LibraryNode): void => {
    setQuery("");
    useApp.getState().requestReveal(node.key);
  };
  let body: React.ReactNode;
  if (query.trim() !== "") {
    body = (
      <LibraryDetails hierarchy={libraryFocus.projectHierarchy} searchQuery={query} onShowInLibrary={showInLibrary} panelRef={panelRef} />
    );
  } else if (inHierarchy && rows.length === 0) {
    const emptyLabel = contentFilter === "data" ? "data" : contentFilter;
    body = <div className="qzk-library-filter-empty"><span>No {emptyLabel} in this view.</span><button type="button" onClick={() => setContentFilter("all")}>Show all items</button></div>;
  } else if (inHierarchy && viewMode === "details") {
    body = <LibraryDetails hierarchy={browseHierarchy} panelRef={panelRef} />;
  } else if (inHierarchy) {
    // Tiles owns the main workspace; the narrow Library deliberately remains
    // an Origin-like tree navigator while that workspace is open (L0.15).
    body = <LibraryTree rows={rows} onFilterTag={setQuery} panelRef={panelRef} onFocusContainer={libraryFocus.focusOn} />;
  } else if (shown.length > 0) {
    // This branch is unreachable in today's app (PR C: `rows.length === 0`
    // implies `datasets.length === 0`, which implies `shown.length === 0`
    // too — see LibraryFlatRows.tsx's own header), but the gate is kept
    // explicit and cheap rather than assumed. `shown` is already computed
    // above, for the same reason `HomeScreen`'s own `rows.length === 0`
    // check, one line below, is already free — no new derived state. Without
    // this gate, mounting the branch on `rows.length === 0` alone would
    // fetch LibraryFlatRows' chunk (and DatasetRow/datasetRowMenu/Sparkline
    // with it) on every cold start to render zero rows — a real, avoidable
    // round trip on exactly the surface this seam's cost argument rests on
    // being free.
    body = (
      <LibraryFlatRows
        shown={shown}
        datasets={datasets}
        activeId={activeId}
        selectedIds={selectedIds}
        canReorder={canReorder}
        sheetOf={sheetOf}
        onFilterTag={setQuery}
      />
    );
  } else {
    body = null;
  }

  const sections = (
    <LibrarySections
      inHierarchy={inHierarchy}
      searchActive={searchActive}
      query={query}
      hierarchy={hierarchy}
      onFilterTag={setQuery}
      onShowInLibrary={showInLibrary}
      onStageOpen={() => changeViewMode("tree")}
      focusActive={libraryFocus.focusActive || contentFilter !== "all"}
    />
  );
  const background = useLibraryBackgroundMenu(newFolder, onImport, libraryFocus, { hierarchy: searchActive ? libraryFocus.projectHierarchy : browseHierarchy, query });
  return (
    <aside
      ref={panelRef}
      className={`qzk-library${dragging ? " dragover" : ""}`}
      aria-label="Library"
      inert={collapsed || undefined} // a strip (Ctrl+B): nothing in it may take focus
      {...dropProps}
      onFocusCapture={rememberLibraryFocus}
      onContextMenu={background.onContextMenu}
    >
      {background.node}
      <div className="qzk-lib-head">
        <span className="qzk-lib-title">Library</span>
        <LibraryViewSelector mode={viewMode} onChange={changeViewMode} />
        <div style={{ display: "flex", gap: 4 }}>
          <PanelPinButton panel="left" />
          <IconButton
            label="New folder"
            onClick={newFolder}
          >
            {/* UX-004 (the ONLY change this file takes: this command names a
             *  node kind, so it wears that kind's mark from `nodeIcons.ts`
             *  instead of a literal ▦ that no longer means "folder"). */}
            {LIBRARY_NODE_GLYPH.folder}
          </IconButton>
          <IconButton label="Import data" description="Import data…" onClick={onImport}>
            ⊞
          </IconButton>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4 }}>
        <input
          className="qz-input"
          style={{ flex: 1 }}
          aria-label="Filter library"
          onKeyDown={(e) => {
            // Escape clears the filter; a second Escape leaves the box.
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            if (query) setQuery("");
            else e.currentTarget.blur();
          }}
          placeholder="⌕ Filter… (tag:… format:…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query.trim() !== "" && (
          <IconButton
            label="Save smart folder"
            description="Save this filter as a smart folder…"
            onClick={() => {
              void askParams("Save filter as smart folder", [
                { key: "name", label: "Name", type: "text", default: query.trim() },
              ], { confirmLabel: "Save" }).then((p) => {
                if (p && String(p.name).trim()) addSmartFolder(String(p.name), query);
              });
            }}
          >
            ☆
          </IconButton>
        )}
        {/* PR L (L0.48/L0.49/L0.56): "a configured filter can be saved as a
         *  virtual Collection" — the SAME query grammar/box as the smart-
         *  folder save above, saved into the new hierarchy-scoped store
         *  instead (see lib/collections.ts / CollectionsSection.tsx). */}
        {query.trim() !== "" && (
          <IconButton
            label="Save collection"
            description="Save this filter as a Collection…"
            onClick={() => {
              void askParams("Save filter as Collection", [
                { key: "name", label: "Name", type: "text", default: query.trim() },
              ], { confirmLabel: "Save" }).then((p) => {
                if (p && String(p.name).trim()) addCollection(String(p.name), query);
              });
            }}
          >
            ⊙
          </IconButton>
        )}
      </div>

      <LibraryFocusBar
        focusedNode={libraryFocus.focusedNode}
        focusPath={libraryFocus.focusPath}
        searching={searchActive}
        onFocus={libraryFocus.focusOn}
        onShowAll={libraryFocus.clearFocus}
      />

      {allRows.length > 0 && (
        <LibraryExplorerControls
          filter={contentFilter}
          count={libraryNodeCount(searchActive ? libraryFocus.projectHierarchy : browseHierarchy, !searchActive && viewMode !== "details")}
          canExpand={libraryFocus.canExpand}
          canCollapse={libraryFocus.canCollapse}
          searching={searchActive}
          focusActive={libraryFocus.focusActive}
          focusedKey={libraryFocus.focusedNode?.key ?? null}
          candidateNode={libraryFocus.candidateNode}
          onFilterChange={setContentFilter}
          onFocus={libraryFocus.focusOn}
          onExpandAll={libraryFocus.expandAll}
          onCollapseAll={libraryFocus.collapseAll}
        />
      )}

      {selectedIds.length > 1 && <MultiSelectBar />}

      {!inHierarchy && sections}
      {body}
      {inHierarchy && sections /* the tree's rows come first: LibrarySections.tsx (re-audit #9) */}
      {/* MAIN #38: an empty Library is the most common launch state, so it
       *  gets the resume-work surface. `rows.length === 0` (nothing at all —
       *  no dataset/folder/workbook/figure/page/report) is the only way to
       *  reach here with no active search, since any dataset always yields
       *  at least a root worksheet row. */}
      {query.trim() === "" && allRows.length === 0 && <HomeScreen onImport={onImport} />}
      {(allRows.length > 0 || trashed) && <LibraryTrashRow />}
      {/* Panel-width drag-resize (plan #13 sub-item 5) — a thin strip at the
       *  right edge; drag streams --lw live, release persists to qz.prefs. */}
      <div
        className="qzk-lib-resizer"
        onPointerDown={startResize}
        {...libraryResizeKeys}
        role="separator"
        tabIndex={0}
        aria-valuenow={libraryPanelWidth}
        aria-valuemin={LIBRARY_PANEL_WIDTH_MIN}
        aria-valuemax={LIBRARY_PANEL_WIDTH_MAX}
        aria-orientation="vertical"
        aria-label="Resize Library panel"
      />
    </aside>
  );
}
