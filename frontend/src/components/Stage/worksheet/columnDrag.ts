// Dragging worksheet column header(s): the drag SOURCE (a plot window or the
// stage takes the drop: components/Stage/columnGraphDrop.ts) and the header row
// as a reorder TARGET (drop between two headers -> store/worksheetColumns).
//
// Native HTML5 drag: the browser's own few-pixel threshold keeps a plain click
// (select) and the right-edge resize handle working. `live` carries the payload
// for dragover, where dataTransfer data is not readable.

import { COLUMN_DND } from "../../Library/dnd";
import { reorderPerm, type DropSide } from "../../../lib/columnReorder";
import { moveColumn, reorderColumns } from "../../../store/worksheetColumns";
import { useApp } from "../../../store/useApp";

interface Live { datasetId: string; cols: number[] }
let live: Live | null = null;
let blocked = false; // the press began on a control inside the header (resize handle, type chip)
let marked: HTMLElement | null = null;

function mark(cell: HTMLElement | null, side?: DropSide): void {
  if (marked && marked !== cell) delete marked.dataset.drop;
  marked = cell;
  if (cell && side) cell.dataset.drop = side;
}

/** Props that make a value-column header a drag source. `labels` name the ghost. */
export function columnDragSource(datasetId: string, col: number, selected: ReadonlySet<number>, labels: readonly string[]) {
  return {
    draggable: true,
    onPointerDown: (e: React.PointerEvent) => {
      blocked = !!(e.target as Element).closest?.(".qzk-col-resize, select, input, button");
    },
    onDragStart: (e: React.DragEvent) => {
      const refuse = blocked;
      blocked = false; // one press, one verdict
      if (refuse) return void e.preventDefault();
      const cols = (selected.has(col) ? [...selected].filter((c) => c >= 0).sort((a, b) => a - b) : [col]);
      live = { datasetId, cols };
      e.dataTransfer.setData(COLUMN_DND, JSON.stringify(live));
      const names = cols.map((c) => labels[c] ?? `col ${c + 1}`);
      const ghost = document.createElement("div");
      ghost.textContent = names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", ");
      ghost.style.cssText = "position:fixed;top:-100px;left:0;padding:3px 8px;border-radius:4px;font:12px sans-serif;background:var(--accent);color:#fff;white-space:nowrap";
      document.body.append(ghost);
      e.dataTransfer.setDragImage(ghost, 8, 10);
      setTimeout(() => ghost.remove());
      useApp.getState().setActiveDrag({ kind: "column", id: datasetId });
      const end = (): void => {
        live = null;
        mark(null);
        useApp.getState().setActiveDrag(null);
        document.removeEventListener("dragend", end, true);
        document.removeEventListener("drop", later, true);
      };
      const later = (): number => window.setTimeout(end); // after the drop handlers have read `live`
      document.addEventListener("dragend", end, true);
      document.addEventListener("drop", later, true);
    },
  };
}

/** The header row's reorder-drop handlers (`baseCount`: computed columns follow
 *  their formulas and are not drop targets). */
export function columnReorderTarget(datasetId: string, baseCount: number) {
  const where = (e: React.DragEvent): { cell: HTMLElement; col: number; side: DropSide } | null => {
    const cell = (e.target as Element).closest?.("[data-col]") as HTMLElement | null;
    const l = live;
    if (!cell || !l || l.datasetId !== datasetId) return null;
    const col = Number(cell.dataset.col);
    if (!(col >= 0 && col < baseCount) || l.cols.includes(col)) return null;
    const r = cell.getBoundingClientRect();
    return { cell, col, side: e.clientX < r.left + r.width / 2 ? "before" : "after" };
  };
  return {
    onDragOver: (e: React.DragEvent) => {
      const at = where(e);
      mark(at?.cell ?? null, at?.side);
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) mark(null);
    },
    onDrop: (e: React.DragEvent) => {
      const at = where(e);
      mark(null);
      if (!at || !live) return;
      e.preventDefault();
      e.stopPropagation();
      const moved = live.cols.filter((c) => c < baseCount);
      const perm = reorderPerm(baseCount, moved, at.col, at.side);
      if (!perm) return void useApp.getState().setStatus("columns are already in that order");
      if (moved.length === 1) moveColumn(datasetId, moved[0], perm.indexOf(moved[0]));
      else reorderColumns(datasetId, perm, "move columns");
    },
  };
}
