// What a legend-row drag can land on, armed (lazily) by the first legend drag: another ROW of the same legend (reorder the
// curves = draw order, with an insertion line); the PLOT itself (move the legend box there, previewed as an outline; the
// same snapping and clamping as dragging the box, store/legendMove); and, via `armMoveDrop`, another plot/panel window
// (move or copy the curve). The axis bands lie along the stage's edges and win over a legend move.
// A drop that moved the box or re-plotted the curve says which in the status line.
// The row is also a CHANNEL_DND source (a drop on an axis band re-axes it); a drop on a row carries `data-qz-row-drop` until
// the event has finished bubbling, which AxisDropZones reads to stand aside. The ▲/▼ buttons stay the keyboard path.
// One undo step: `setSeriesOrder` is one. Document-level (every window the app is shown in, so a graph in a desktop
// window of its own takes the drag too) so the eager bundle holds only the drag's state (lib/legendDrag).

import { commitLegendPlace, type Held, legendPlaceAt, settle } from "./legendMove";
import { armMoveDrop } from "./legendMoveDrop";
import { resolveAxisZone } from "../lib/dragaxis";
import { listenEachDocument } from "../lib/focusedDoc";
import { legendDrag } from "../lib/legendDrag";
import { ownerDoc } from "../lib/ownDocument";
import { moveInOrder } from "../lib/legendReorder";
import { turnedOf } from "../lib/uplotOrient";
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

let outline: HTMLElement | null = null;

const hideOutline = (): void => {
  outline?.remove();
  outline = null;
};

/** How the box is held in a drag by one of its rows: it stays where it is until the drop. */
function heldBy(grip: [number, number], box: HTMLElement): Held {
  const r = box.getBoundingClientRect();
  return { grip, wide: Math.ceil(r.width), from: [r.left, r.top] };
}

/** The legend's new place when the pointer of `e` is on the stage clear of the axis bands. The bands are drawn over the
 *  edge of the plot, and a drop on one re-plots the curve, so they come first. Pointer tool only, as for a drag of the box. */
function moveAt(e: DragEvent): ReturnType<typeof legendPlaceAt> {
  const d = legendDrag();
  const box = d?.box;
  const stage = box?.parentElement;
  const s = useApp.getState();
  if (!d?.grab || !box || !stage || s.plotTool !== "pointer" || !stage.contains(e.target as Node)) return null;
  const r = stage.getBoundingClientRect();
  if (resolveAxisZone(r, { x: e.clientX - r.left, y: e.clientY - r.top }, turnedOf(s))) return null;
  return legendPlaceAt(box, e.clientX - d.grab[0], e.clientY - d.grab[1], undefined, undefined, heldBy(d.grab, box));
}

function showOutline(at: Element, rect: { left: number; top: number; width: number; height: number }): void {
  if (!outline) {
    const doc = ownerDoc(at); // the window the legend is shown in
    outline = doc.createElement("div");
    outline.className = "qzk-legend-drop-outline";
    outline.setAttribute("aria-hidden", "true");
    doc.body.appendChild(outline);
  }
  Object.assign(outline.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
}

/** Say in the status line what a row drop did, since one gesture can move the legend or re-plot the curve. `was` is
 *  the state before any drop handler ran. */
function sayDrop(d: { datasetId: string; channel: number }, was: ReturnType<typeof useApp.getState>): void {
  const s = useApp.getState();
  const name = s.datasets.find((x) => x.id === d.datasetId)?.data.labels[d.channel] ?? "The curve";
  const did =
    s.xKey !== was.xKey ? `${name} is now the X axis`
    : s.y2Keys?.includes(d.channel) && !was.y2Keys?.includes(d.channel) ? `${name} is now plotted on Y2`
    : s.yKeys !== was.yKeys ? `${name} is now plotted on Y`
    : s.legendPos !== was.legendPos || s.legendXY !== was.legendXY || s.legendFrameXY !== was.legendFrameXY ? "Legend moved"
    : null;
  if (did) s.setStatus(`${did} (Ctrl+Z undoes it)`);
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
      const d = legendDrag();
      const to = t ? null : moveAt(e);
      if (d) d.moving = !!to;
      if (to) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        showOutline(d!.box!, to.rect);
      } else hideOutline();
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
      const to = t ? null : moveAt(e);
      const was = useApp.getState();
      hideOutline();
      if (to) {
        e.preventDefault();
        e.stopPropagation(); // not an axis band's drop as well
        const [left, top] = [e.clientX - d!.grab![0], e.clientY - d!.grab![1]], held = heldBy(d!.grab!, d!.box!);
        commitLegendPlace(to.patch);
        settle(() => legendPlaceAt(d!.box!, left, top, undefined, undefined, held)?.patch); // the box leaves the outside column: place it again
      }
      if (t && d?.plotted) {
        e.preventDefault();
        const next = moveInOrder(d.plotted, d.channel, t.channel, t.below !== !!d.flip);
        if (next) useApp.getState().setSeriesOrder(next);
      }
      // After AxisDropZones has read the mark and done its own drop.
      setTimeout(() => {
        unmark();
        if (d && !t) sayDrop(d, was);
      }, 0);
    },
    true,
  );
  listenEachDocument("dragend", () => (unmark(), hideOutline()), true);
}
