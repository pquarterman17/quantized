// The picture of a graph over its block of cells (lib/cellGraphs.ts): a live thumbnail drawn by the Library tiles' own plot preview, redrawn when
// the graph or its data change. It sits inside the one cell of the row that draws the block, outside that cell's clipping, and covers the cells
// below and beside it, which show no text through it (they are `covered`, as under a merged block). Double-click opens the graph; right-click
// offers go to graph, resize and remove. A graph that no longer exists says so.

import { useMemo, useState } from "react";

import { graphsOf } from "../../../lib/cellGraphs";
import { graphPicture, type GraphInk } from "../../../lib/cellGraphSource";
import { askResizeGraph, goToGraph, removeGraph } from "../../../store/worksheetGraphs";
import { useApp } from "../../../store/useApp";
import ContextMenu from "../../overlays/ContextMenu";
import type { MergeDraw } from "./useCellMerges";

export interface CellGraphBoxProps {
  box: NonNullable<MergeDraw["box"]>;
  sheet: { id: string; metadata: Record<string, unknown> | undefined };
}

/** In the dark theme the preview takes the sheet's own background and ink; in light it stays the Library tile's drawing. */
function sheetInk(): GraphInk | undefined {
  const root = document.documentElement;
  if (root.dataset.theme !== "dark") return undefined;
  const css = getComputedStyle(root);
  const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { bg: read("--surface-0", "#14161a"), axis: read("--text-dim", "#8b93a1"), text: read("--text-dim", "#8b93a1") };
}

export default function CellGraphBox({ box, sheet }: CellGraphBoxProps) {
  const anchor = box.picture;
  const g = useMemo(() => graphsOf(sheet.metadata).find((x) => x.row === anchor?.row && x.col === anchor?.col), [sheet.metadata, anchor?.row, anchor?.col]);
  const datasets = useApp((s) => s.datasets);
  const plotWindows = useApp((s) => s.plotWindows);
  const editableFigures = useApp((s) => s.editableFigures);
  const focusedWindowId = useApp((s) => s.focusedWindowId);
  const theme = useApp((s) => s.theme);
  const activeId = useApp((s) => s.activeId);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const ink = useMemo(() => sheetInk(), [theme]); // eslint-disable-line react-hooks/exhaustive-deps -- the theme switch re-reads the sheet's colours
  const pic = useMemo(
    () => (g ? graphPicture(g, { datasets, plotWindows, editableFigures, focusedWindowId, activeId, xKey, yKeys }, ink) : null),
    [g, datasets, plotWindows, editableFigures, focusedWindowId, activeId, xKey, yKeys, ink],
  );
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  if (!g || !anchor) return null;
  const open = () => void goToGraph(g);
  const label = pic ? `Graph in the sheet: ${pic.name}` : "Graph in the sheet: graph removed";
  return (
    <div
      className="qzk-cellgraph"
      role="img"
      aria-label={label}
      tabIndex={0}
      data-cell-graph={`${anchor.col}:${anchor.row}`}
      data-graph-removed={pic ? undefined : "true"}
      title={pic ? `${pic.name}: double-click to open the graph, right-click for more` : "This graph was removed: right-click to remove the picture"}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (pic) open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && pic) open();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      style={{ position: "absolute", left: -1, top: -1, width: box.width, height: box.height, zIndex: 1, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", border: "1px solid var(--border)", background: "var(--surface-0)", color: "var(--text-dim)", fontSize: "var(--font-size-xs)" }}
    >
      {pic?.url ? <img src={pic.url} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} /> : <span>graph removed</span>}
      {menu && (
        <span onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
        <ContextMenu
          x={menu.x}
          y={menu.y}
          help={{ label: "worksheets", query: "worksheet" }}
          onClose={() => setMenu(null)}
          items={[
            { label: "Go to graph", disabled: !pic, title: pic ? undefined : "This graph was removed", run: open },
            { label: "Resize…", title: "Change how many rows and columns the picture covers", run: () => void askResizeGraph(sheet.id, g.row, g.col) },
            { separator: true },
            { label: "Remove picture", title: "Take the picture off the sheet; the graph itself is not touched", run: () => void removeGraph(sheet.id, g.row, g.col) },
          ]}
        />
        </span>
      )}
    </div>
  );
}
