// The icon strips a collapsed Library and Inspector leave in their column.
// Each icon drops its panel (or one Inspector section) over the plot; the
// first button docks the panel back as a column. Nothing here resizes the
// plot: the strip is the same 36 px whether or not a drop-over is open.
// Looks are CSS classes (styles/panelStrips.css), so a restyle touches no code.

import { objectEditorIsPopup } from "../../lib/objectEditorMode";
import { inspectorSections } from "../../lib/inspectorSections";
import type { LibraryViewMode } from "../../lib/libraryViewPrefs";
import { closePanelOverlay, openPanelOverlay, usePanelOverlay } from "../../store/panelLayout";
import { useApp } from "../../store/useApp";
import { PanelPinButton } from "./PanelPinButton";

/** Drop the panel over the plot, or put it away when it is already there. */
function toggleOverlay(panel: "left" | "right", section: string | null, open: boolean): void {
  if (open) closePanelOverlay();
  else openPanelOverlay(panel, section);
}

const focusFilter = (): void => {
  // The panel turns visible one frame after the open; focus it then.
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[aria-label="Filter library"]')?.focus()));
};

interface LibraryStripProps {
  viewMode: LibraryViewMode;
  onViewMode: (mode: LibraryViewMode) => void;
}

function LibraryStrip({ viewMode, onViewMode }: LibraryStripProps) {
  const count = useApp((s) => s.datasets.length);
  const open = usePanelOverlay((o) => o.panel === "left");
  const tiles = viewMode === "tiles";
  return (
    <nav className="qzk-strip qzk-strip-left" aria-label="Library strip">
      <PanelPinButton panel="left" inStrip />
      <button
        type="button"
        className="qzk-strip-btn"
        aria-label="Library tree"
        aria-expanded={open && !tiles}
        aria-pressed={!tiles}
        title="Library tree: browse folders, workbooks and sheets"
        onClick={() => {
          if (tiles) onViewMode("tree");
          toggleOverlay("left", null, open && !tiles);
        }}
      >
        <span className="qzk-strip-glyph" aria-hidden="true">☰</span>
      </button>
      <button
        type="button"
        className="qzk-strip-btn"
        aria-label="Library tiles"
        aria-pressed={tiles}
        title="Library tiles: browse the Library in the main area"
        onClick={() => {
          closePanelOverlay();
          onViewMode("tiles");
        }}
      >
        <span className="qzk-strip-glyph" aria-hidden="true">▦</span>
      </button>
      <button
        type="button"
        className="qzk-strip-btn"
        aria-label="Search the Library"
        title={`Search the Library (${count} ${count === 1 ? "item" : "items"})`}
        onClick={() => {
          if (tiles) onViewMode("tree");
          openPanelOverlay("left");
          focusFilter();
        }}
      >
        <span className="qzk-strip-glyph" aria-hidden="true">⌕</span>
        {count > 0 && <span className="qzk-strip-badge" aria-label={`${count} ${count === 1 ? "item" : "items"}`}>{count > 99 ? "99+" : count}</span>}
      </button>
    </nav>
  );
}

function InspectorStrip() {
  const hasData = useApp((s) => s.datasets.length > 0);
  const stageTab = useApp((s) => s.stageTab);
  const overlay = usePanelOverlay();
  const ctx = hasData ? stageTab : "empty";
  const sections = inspectorSections(ctx, stageTab, objectEditorIsPopup());
  const open = overlay.panel === "right";
  return (
    <nav className="qzk-strip qzk-strip-right" aria-label="Format panel strip">
      <PanelPinButton panel="right" inStrip />
      {ctx === "empty" && (
        <button type="button" className="qzk-strip-btn" aria-label="Format panel" aria-expanded={open} title="Format panel" onClick={() => toggleOverlay("right", null, open)}>
          <span className="qzk-strip-glyph" aria-hidden="true">◧</span>
        </button>
      )}
      {sections.map((sec) => {
        const here = open && overlay.section === sec.id;
        return (
          <button
            key={sec.id}
            type="button"
            className="qzk-strip-btn"
            aria-label={sec.label}
            aria-expanded={here}
            title={sec.label}
            onClick={() => toggleOverlay("right", sec.id, here)}
          >
            <span className="qzk-strip-glyph" aria-hidden="true">{sec.glyph}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** One lazy entry for both strips (App mounts it only for a collapsed panel; the column is reserved by the grid, so nothing shifts while it loads). */
export default function PanelStrip({ side, viewMode, onViewMode }: { side: "left" | "right" } & LibraryStripProps) {
  return side === "left" ? <LibraryStrip viewMode={viewMode} onViewMode={onViewMode} /> : <InspectorStrip />;
}
