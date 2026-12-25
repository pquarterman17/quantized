// Legend resize writers. Only the lazy resize handles
// (components/Stage/LegendResizeHandles.tsx) import this module, so these stay
// off the eager bundle; as store-slice actions they would load with the store.

import type { LegendXY } from "../lib/legendHand";
import { settle } from "./legendMove";
import { useApp } from "./useApp";

/** Commit a resize and its placement as one undoable edit. Also clears
 *  an Origin frame anchor, as `setLegendXY` does. */
export function commitLegendBounds(place: () => LegendXY, size: [number, number]): void {
  useApp.getState().recordHistory("resize legend");
  useApp.setState({ legendXY: place(), legendFrameXY: null, legendSize: size });
  // A box resized out of the outside column re-lays the plot: its place is worked out again.
  settle(() => ({ legendPos: useApp.getState().legendPos, legendXY: place(), legendFrameXY: null }));
}

/** Return to content-driven sizing, as one undoable edit. */
export function fitLegendToContents(): void {
  useApp.getState().recordHistory("fit legend to contents");
  useApp.setState({ legendSize: null });
}
