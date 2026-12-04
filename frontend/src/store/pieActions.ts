// The Pie popup's one write: `PlotView.pie` (lib/pieOptions.ts) with its undo
// entry. Kept out of the components so they never call `useApp.getState()`.
// LAZY: imported only by the Pie popup and the Pie workshop.

import type { PieOptions } from "../lib/pieOptions";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

/** Save `pie` (empty = the plain pie) as one undo entry. */
export function commitPieOptions(pie: PieOptions): void {
  asOneEditStep(useApp.getState, "pie options", () => {
    useApp.getState().recordHistory("pie options");
    useApp.setState({ pie: Object.keys(pie).length ? pie : undefined });
  });
}

/** The saved options as they are now (Export reads them at click time). */
export const savedPieOptions = (): PieOptions | undefined => useApp.getState().pie;
