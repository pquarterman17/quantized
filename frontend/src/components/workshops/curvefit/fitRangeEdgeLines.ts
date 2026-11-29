// Fills store/fitRangeEdges: the fit range's two ends as vertical reference lines
// (screen only; see that store).

import { useFitRangeEdges } from "../../../store/fitRangeEdges";

/** Show the range's ends `ends` (X values) on `datasetId`'s plot; null hides them. */
export function setFitRangeEdges(datasetId: string, ends: readonly [number, number] | null): void {
  useFitRangeEdges.setState(ends
    ? { datasetId, lines: ends.map((value, i) => ({ id: `__fit-range-${i ? "hi" : "lo"}`, axis: "x" as const, value })) }
    : { datasetId: null, lines: [] });
}
