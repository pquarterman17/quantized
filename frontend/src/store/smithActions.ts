// The Smith popup's one write: `PlotView.chart` (kind "smith", lib/chartView.ts) and the plot's grid switch, as one undo entry.
// LAZY: imported only by the Smith popup.

import type { SmithOptions } from "../lib/smithOptions";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

export function commitSmithOptions(options: SmithOptions, showGrid: boolean): void {
  asOneEditStep(useApp.getState, "smith options", () => {
    useApp.getState().recordHistory("smith options");
    useApp.setState({ chart: { kind: "smith", ...options }, showGrid });
  });
}
