// The two edge lines each open analysis draws on the main plot for its subset
// range (the range's ends). Screen only: PlotStage hands the FOCUSED tool's lines
// to uPlot beside the user's own reference lines and nothing else reads them, so no
// export (figure spec, SVG, PDF) and no saved project ever carries them. The range
// section fills the store (components/workshops/analysisselection/rangeEdgeLines).
// Only the focused window's lines show: the analysis window last clicked or typed in.

import { create } from "zustand";

import type { RefLine } from "../lib/plotDecorTypes";

export interface RangeEdges {
  /** The analysis window last clicked or typed in. */
  focused: string | null;
  /** Every open range tool's lines, by tool id. */
  byTool: Record<string, { datasetId: string; lines: RefLine[] }>;
}

export const useRangeEdges = create<RangeEdges>(() => ({ focused: null, byTool: {} }));
