// Legend-row drag state and the pure reorder step. A dragover cannot read the dataTransfer payload, so a drag that
// starts on a legend row is also remembered here (set on dragstart, cleared on dragend): the drop targets that
// must decide early (is this a reorder, a re-axis, a move to another plot?) ask `legendDrag()`.

import { listenEachDocument } from "./focusedDoc";
import { ownerDoc } from "./ownDocument";
import { onLoadFailure, runLazy } from "./runLazy";

/** What a legend-row drag carries besides its CHANNEL_DND payload. */
export interface LegendDragState {
  datasetId: string;
  channel: number;
  /** The plot window the row belongs to (absent for a drag that has no window of its own). */
  windowId?: string;
  /** The legend's curves in draw order (the full permutation a reorder rewrites), and whether its rows list them reversed (waterfall). */
  plotted?: number[];
  flip?: boolean;
  /** The legend box the row is in and where on it the row was pressed: a drop on the plot puts the box there. */
  box?: HTMLElement;
  grab?: [number, number];
  /** The pointer is where a drop would move the legend (the axis bands stand aside). */
  moving?: boolean;
}

let current: LegendDragState | null = null;

let off = (): void => undefined;
const clear = () => {
  current = null;
  off();
};

export const legendDrag = (): LegendDragState | null => current;

const targets = () => import("../store/legendDragTargets");
type Mover = typeof import("../store/legendMove");
let mover: Mover | undefined;
const loadMover = () => import("../store/legendMove").then((m) => (mover = m));
/** Run `use` with the box mover: at once when it is here already, so a press is not late for the pointer. */
export const withLegendMove = (use: (m: Mover) => void): void => (mover ? use(mover) : void loadMover().then(use, onLoadFailure));
/** A press on the box: start its drag. A button let go before the mover arrived starts nothing. */
export function dragLegendBox(press: { x: number; y: number }, box: HTMLElement): void {
  if (mover) return mover.dragLegend(press, box);
  const doc = ownerDoc(box);
  let released = false;
  const up = () => (released = true);
  doc.addEventListener("mouseup", up, { once: true });
  withLegendMove((m) => {
    doc.removeEventListener("mouseup", up);
    if (!released) m.dragLegend(press, box);
  });
}
/** Fetch the drop targets and the box mover ahead of a drag, so a quick first drag still lands. */
export const preloadLegendDrag = (): void => void Promise.all([targets(), loadMover()]).catch(() => undefined);

export function beginLegendDrag(state: LegendDragState): void {
  off();
  current = state;
  off = listenEachDocument("dragend", clear); // a drag from a window of its own ends there
  void runLazy("Loading curve drop targets…", targets).then((m) => m.armLegendDragTargets(), onLoadFailure); // a row, or another window, can take the curve
}
export const endLegendDrag = clear;
