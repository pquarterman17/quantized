// What a legend-row drag can land on, armed (lazily) by the first legend drag: another ROW of the same legend (reorder the
// curves = draw order, with an insertion line) and, via `armMoveDrop`, another plot/panel window (move or copy the curve).
// The row is also a CHANNEL_DND source (a drop on an axis band re-axes it); a drop on a row carries `data-qz-row-drop` until
// the event has finished bubbling, which AxisDropZones reads to stand aside. The ▲/▼ buttons stay the keyboard path.
// One undo step: `setSeriesOrder` is one. Document-level (every window the app is shown in) so the eager bundle holds only the drag's state (lib/legendDrag).

import { armMoveDrop } from "./legendMoveDrop";
import { listenEachDocument } from "../lib/focusedDoc";
import { legendDrag } from "../lib/legendDrag";
import { moveInOrder } from "../lib/legendReorder";
import { useApp } from "./useApp";

let armed = false;
let marked: HTMLElement | null = null;

function unmark(): void {
  if (!marked) return;
  marked.removeAttribute("data-qz-row-drop");
  marked.style.boxShadow = "";
  marked = null;
}

/** The legend row under `e` that can take the dragged curve, and whether the pointer is in its lower half. */
function rowAt(e: DragEvent): { row: HTMLElement; channel: number; below: boolean } | null {
  const d = legendDrag();
  const row = (e.target as Element | null)?.closest?.<HTMLElement>(".qzk-legend .it[data-channel]");
  if (!d?.plotted || !row) return null;
  const channel = Number(row.dataset.channel);
  if (channel === d.channel || !d.plotted.includes(channel) || useApp.getState().activeId !== d.datasetId) return null;
  const r = row.getBoundingClientRect();
  return { row, channel, below: e.clientY > r.top + r.height / 2 };
}

export function armLegendDragTargets(): void {
  const d = legendDrag();
  if (d) d.windowId ??= useApp.getState().focusedWindowId ?? undefined; // the window whose legend this row is in: the focused one
  armMoveDrop();
  if (armed) return;
  armed = true;
  listenEachDocument<DragEvent>(
    "dragover",
    (e) => {
      const t = rowAt(e);
      if (!t) return unmark();
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (marked !== t.row) unmark();
      marked = t.row;
      t.row.setAttribute("data-qz-row-drop", "");
      t.row.style.boxShadow = `inset 0 ${t.below ? "-" : ""}2px 0 var(--accent)`;
    },
    true,
  );
  listenEachDocument<DragEvent>(
    "drop",
    (e) => {
      const t = rowAt(e);
      const d = legendDrag();
      if (t && d?.plotted) {
        e.preventDefault();
        const next = moveInOrder(d.plotted, d.channel, t.channel, t.below !== !!d.flip);
        if (next) useApp.getState().setSeriesOrder(next);
      }
      setTimeout(unmark, 0); // after AxisDropZones has read the mark
    },
    true,
  );
  listenEachDocument("dragend", unmark, true);
}
