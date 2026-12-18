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
}

let current: LegendDragState | null = null;

const clear = () => {
  current = null;
};

export const legendDrag = (): LegendDragState | null => current;

export function beginLegendDrag(state: LegendDragState): void {
  current = state;
  document.addEventListener("dragend", clear, { once: true });
  void runLazy("Loading curve drop targets…", () => import("../store/legendDragTargets")).then((m) => m.armLegendDragTargets(), onLoadFailure); // a row, or another window, can take the curve
}
export const endLegendDrag = clear;
