// The two edge lines Curve Fit draws on the main plot while its window is open
// (the fit range's ends). Screen only: PlotStage hands them to uPlot beside
// the user's own reference lines and nothing else reads them, so no export
// (figure spec, SVG, PDF) and no saved project ever carries them. The Curve Fit
// window fills the store (components/workshops/curvefit/fitRangeEdgeLines).

import { create } from "zustand";

import type { RefLine } from "../lib/plotDecorTypes";

export const useFitRangeEdges = create<{ datasetId: string | null; lines: RefLine[] }>(() => ({ datasetId: null, lines: [] }));
