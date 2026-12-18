// The range a drag on the plot is holding right now, before it is committed: the plot's range handles
// (lib/uplotRangeHandles) publish it on every move, the range section's From / To boxes show it, and Curve Fit
// marks its result out of date from it. Null when no drag is under way or the drag has not moved the range.
// Nothing saves it: the range itself is written once, on release (store/rangeEdgeMove).

import { create } from "zustand";

export interface RangeLive {
  toolId: string;
  lo: number;
  hi: number;
}

/** `handled`: the plot in view carries the range handles, so its edge lines are not dragged as plain lines. */
export const useRangeDrag = create<{ live: RangeLive | null; handled: boolean }>(() => ({ live: null, handled: false }));

export const setRangeLive = (live: RangeLive | null): void => useRangeDrag.setState({ live });
