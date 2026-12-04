// The Polar popup's one write: `PlotView.polar` (lib/polarOptions.ts) and the plot's grid switch, as one undo entry. Kept out of the
// components so they never call `useApp.getState()`. LAZY: imported only by the Polar popup.

import type { PolarOptions } from "../lib/polarOptions";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

/** Save `polar` (empty = the plain polar plot) and `showGrid` as one undo entry. */
export function commitPolarOptions(polar: PolarOptions, showGrid: boolean): void {
  asOneEditStep(useApp.getState, "polar options", () => {
    useApp.getState().recordHistory("polar options");
    useApp.setState({ polar: Object.keys(polar).length ? polar : undefined, showGrid });
  });
}
