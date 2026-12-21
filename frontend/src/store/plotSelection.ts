// UX-A: the plot object the Pointer tool has selected — a curve, an axis or
// the legend — beside the annotation / shape selections that already live in
// useApp (`selectedAnnotationId`, `selectedShapeId`). A dependency-light
// zustand store (the store/figureDialogs.ts shape) rather than a useApp
// field: selection is VIEW state only, so it must never reach a `.dwk`, and a
// store of its own cannot be snapshotted, hydrated or serialized by accident.
// Only the lazy Inspector and the lazy on-canvas selection layer import it.
//
// One selection at a time, like Figma: picking a plot object clears the
// annotation / shape selection, and the Inspector clears this one when an
// annotation or shape becomes selected (`useExclusiveSelection`).

import { create } from "zustand";

import type { AxisId } from "./figureDialogs";

/** `channel` is the DATASET channel index (the `plotDetails` convention), not
 *  the display position, so the selection survives a series reorder. */
export type PlotSelection =
  | { kind: "series"; channel: number }
  | { kind: "axis"; axis: AxisId }
  | { kind: "legend" };

/** `onCanvas`: a plot that can pick and highlight a selection is mounted
 *  (PlotSelectionLayer sets it). Polar, statistics and multi-panel views have
 *  none, so the Inspector's picker offers no plot objects there. */
export const usePlotSelection = create<{ sel: PlotSelection | null; onCanvas: boolean }>(() => ({
  sel: null,
  onCanvas: false,
}));

/** A stable string for a selection (effect deps, `<select>` values). */
export function selectionKey(sel: PlotSelection | null): string {
  if (!sel) return "";
  if (sel.kind === "series") return `series:${sel.channel}`;
  if (sel.kind === "axis") return `axis:${sel.axis}`;
  return "legend";
}
