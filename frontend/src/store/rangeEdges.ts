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
  byTool: Record<string, { datasetId: string; noun: string; lines: RefLine[] }>;
  /** A drag of an edge line ends here (the range section installs it, so the plot imports none of the range code);
   *  true = the line was one of ours, whether or not the range moved. */
  moveEdge: ((id: string, value: number) => boolean) | null;
  /** A drag of the range handles ends with the range at `lo`..`hi` (both edges, or the whole range moved). */
  moveRange: ((lo: number, hi: number) => boolean) | null;
}

export const useRangeEdges = create<RangeEdges>(() => ({ focused: null, byTool: {}, moveEdge: null, moveRange: null }));
