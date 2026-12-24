// Legend-row drag state and the pure reorder step. A dragover cannot read the dataTransfer payload, so a drag that
// starts on a legend row is also remembered here (set on dragstart, cleared on dragend): the drop targets that
// must decide early (is this a reorder, a re-axis, a move to another plot?) ask `legendDrag()`.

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

const clear = () => {
  current = null;
};

export const legendDrag = (): LegendDragState | null => current;

const targets = () => import("../store/legendDragTargets");
/** Fetch the drop targets ahead of a drag (the pointer is on a legend), so a quick first drag still lands. */
export const preloadLegendDrag = (): void => void targets().catch(() => undefined);

export function beginLegendDrag(state: LegendDragState): void {
  current = state;
  document.addEventListener("dragend", clear, { once: true });
  void runLazy("Loading curve drop targets…", targets).then((m) => m.armLegendDragTargets(), onLoadFailure); // a row, or another window, can take the curve
}
export const endLegendDrag = clear;
