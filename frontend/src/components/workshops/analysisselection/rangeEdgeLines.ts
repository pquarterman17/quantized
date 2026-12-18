// Fills store/rangeEdges: each range tool's two ends as vertical reference lines
// (screen only; see that store), and tracks which tool window is focused so only
// its lines are drawn.

import { RANGE_EDGE_PREFIX } from "../../../lib/rangeEdgeIds";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { moveRange, moveRangeEdge } from "../../../store/rangeEdgeMove";

/** Show `toolId`'s range ends (X values) on `datasetId`'s plot; null takes its lines off (the range was cleared).
 *  `fromRows`: the ends are the X span of a ROW range, drawn but not draggable (ids `rows-lo` / `rows-hi`).
 *  A drag of an X range's edge ends in `moveRangeEdge`, installed here with the first lines. */
export function setRangeEdges(toolId: string, datasetId: string, ends: readonly [number, number] | null, noun = "Range", fromRows = false): void {
  useRangeEdges.setState((state) => {
    const { [toolId]: _gone, ...rest } = state.byTool;
    const lines = ends?.map((value, i) => ({ id: `${RANGE_EDGE_PREFIX}${fromRows ? "rows-" : ""}${i ? "hi" : "lo"}`, axis: "x" as const, value }));
    const byTool = lines ? { ...rest, [toolId]: { datasetId, noun, lines } } : rest;
    return { byTool, focused: state.focused ?? toolId, moveEdge: moveRangeEdge, moveRange };
  });
}

/** The tool's window closed: its lines go, and the focus falls to another open range tool, if any. */
export function releaseRangeTool(toolId: string): void {
  useRangeEdges.setState((state) => {
    const { [toolId]: _gone, ...byTool } = state.byTool;
    return { byTool, focused: state.focused === toolId ? Object.keys(byTool).pop() ?? null : state.focused };
  });
}

/** The window of `toolId` was clicked or typed in: it owns the shared selection slot and the edge lines. */
export function focusRangeTool(toolId: string): void {
  useAnalysisSelection.getState().focusTool(toolId);
  if (useRangeEdges.getState().focused !== toolId) useRangeEdges.setState({ focused: toolId });
}

/** Test seam: forget every tool's lines. */
export function resetRangeEdges(): void {
  useRangeEdges.setState({ focused: null, byTool: {} });
}
