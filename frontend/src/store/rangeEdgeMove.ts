// Dragging an edge line of the focused tool's range on the main plot. The plot's reference-line plugin commits a
// drag once, on release, and hands the line id and the new X here (store/rangeEdges.moveEdge). The drag moves that
// edge exactly as typing the X value would:
//   * the same write (writeRangeX) and the same refusal predicate (fitRangeShapeRefusal: From below To);
//   * the same plot-X rule: a tool that reads another X column, or an exchanged plot, draws no edge lines at all
//     (useAnalysisRange `edgesOff`), so there is nothing to drag; a row range's ends are drawn but not draggable.
// One drag is one step of the tool's own undo (the section's "Undo edge move" button): a range is a tool setting, not
// part of the document history Ctrl+Z walks, and typing a value has no history entry either. A refused drag moves
// nothing and records nothing; the status line says what moved, or why not.

import { create } from "zustand";

import type { AnalysisRangeSelection } from "../lib/analysisSelection";
import type { RowRange } from "../lib/rowRange";
import { fitRangeShapeRefusal } from "../lib/analysisRangeRule";
import { RANGE_EDGE_HI, RANGE_EDGE_LO, ROW_EDGE_HINT, RANGE_EDGE_PREFIX } from "../lib/uplotRegionShades";
import { selectionItemForTool, useAnalysisSelection } from "./analysisSelection";
import { useRangeEdges } from "./rangeEdges";
import { useApp } from "./useApp";
import { writeRangeX } from "./rangeXWrite";

interface EdgeMove {
  datasetId: string;
  before: { range: AnalysisRangeSelection | null; rowRange: RowRange | null };
  after: { lo: number; hi: number };
}

/** Each tool's drags, newest last (a bounded stack). */
export const useRangeEdgeUndo = create<{ byTool: Record<string, EdgeMove[]> }>(() => ({ byTool: {} }));

const fmt = (v: number): string => String(Number(v.toPrecision(6)));

/** The tool's last drag, when the range is still exactly where that drag left it (any other edit hides it). */
export function lastEdgeMove(toolId: string, range: AnalysisRangeSelection | null): EdgeMove | null {
  const top = useRangeEdgeUndo.getState().byTool[toolId]?.at(-1);
  return top && range && range.lo === top.after.lo && range.hi === top.after.hi ? top : null;
}

/** Put the range back as it was before the tool's last drag (one drag per call). */
export function undoRangeEdgeMove(toolId: string): void {
  const stack = useRangeEdgeUndo.getState().byTool[toolId] ?? [];
  const top = stack.at(-1);
  if (!top) return;
  useRangeEdgeUndo.setState((s) => ({ byTool: { ...s.byTool, [toolId]: stack.slice(0, -1) } }));
  useAnalysisSelection.getState().updateItem(top.datasetId, { range: top.before.range, rowRange: top.before.rowRange }, toolId);
  useApp.getState().setStatus(top.before.range ? `Range edge move undone: X ${fmt(top.before.range.lo)} to ${fmt(top.before.range.hi)}` : "Range edge move undone: whole data");
}

/** A drag of line `id` ended at plot X `value`. True when `id` is a range edge (whether or not the range moved). */
export function moveRangeEdge(id: string, value: number): boolean {
  if (!id.startsWith(RANGE_EDGE_PREFIX)) return false;
  const { focused, byTool } = useRangeEdges.getState();
  const entry = focused ? byTool[focused] : undefined;
  const status = useApp.getState().setStatus;
  if (!focused || !entry) return true;
  const { noun, datasetId } = entry;
  const item = selectionItemForTool(focused, datasetId);
  const range = item?.range;
  if ((id !== RANGE_EDGE_LO && id !== RANGE_EDGE_HI) || !range || item?.rowRange) {
    status(`${noun} not moved: ${ROW_EDGE_HINT}`, "warn");
    return true;
  }
  const edge = id === RANGE_EDGE_LO ? "From" : "To";
  const moved = Number(value.toPrecision(6)); // what a person would have typed
  const lo = id === RANGE_EDGE_LO ? moved : range.lo;
  const hi = id === RANGE_EDGE_HI ? moved : range.hi;
  const why = Number.isFinite(moved) ? fitRangeShapeRefusal({ range: { lo, hi } }, 0, noun.toLowerCase()) : `The ${noun.toLowerCase()} needs two numbers (From and To).`;
  if (why) {
    status(`${noun} not moved: ${why}`, "danger");
    return true;
  }
  if (lo === range.lo && hi === range.hi) return true;
  useRangeEdgeUndo.setState((s) => ({ byTool: { ...s.byTool, [focused]: [...(s.byTool[focused] ?? []), { datasetId, before: { range, rowRange: item?.rowRange ?? null }, after: { lo, hi } }].slice(-20) } }));
  writeRangeX(focused, datasetId, lo, hi, "dragged");
  status(`${noun}: ${edge} moved to ${fmt(moved)} (was ${fmt(id === RANGE_EDGE_LO ? range.lo : range.hi)})`);
  return true;
}
