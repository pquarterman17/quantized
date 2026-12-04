// The figures-audit dialogs' OPEN FLAG (#6 axis dialog, #8 plot-type
// gallery) -- a dependency-free store (zustand only, the
// store/recodePanel.ts shape) so AppOverlays.tsx can gate the ONE lazy
// `FigureDialogs` chunk without importing any of it. Every behaviour lives
// in that chunk (components/overlays/figuredialogs/).

import { create } from "zustand";

export type AxisId = "x" | "y" | "y2";

/** `plotDetails` (gap audit 2 #8): one curve's colour, line, symbol and error
 *  bars, by dataset channel index — opened by double-clicking the curve or
 *  from its right-click menu. */
export type FigureDialog =
  | { kind: "axis"; axis: AxisId }
  | { kind: "plotType" }
  | { kind: "plotDetails"; channel: number }
  /** Gap audit 3 N1: the focused graph's curves — add, remove, reorder, re-bind. */
  | { kind: "layerContents" }
  /** Plan item 43: the role grid (X / Y / error / label per column) and the plot list. */
  | { kind: "plotSetup"; seed?: import("../lib/plotSetup").PlotSetupSeed }
  /** Gap audit 3 #15: one graph layer's properties (inset graph / image / table). */
  | { kind: "graphLayer"; id: string; draft?: import("../lib/graphLayers").GraphLayer }
  /** Gap audit 4 G1: the focused graph's colour gradient across its curves. */
  | { kind: "colorGradient" }
  /** Audit 6 M: legend formatting, from a double-click on the legend box. */
  | { kind: "legend" }
  /** Plan item 31 (ROW_RANGE_CONTRACT 3.6): one panel of a spatial page, by its key (lib/panelRowRanges) and place on the page. */
  | { kind: "panelCurve"; key: string; index: number }
  /** Plan item 59: the Pie window's options: the chart's categories (in order), the colour each has without an override, and the slice that was double-clicked. */
  | { kind: "pie"; labels: string[]; colors: string[]; slice: number | null }
  | null;

export const useFigureDialog = create<{ open: FigureDialog }>(() => ({ open: null }));

export function openFigureDialog(dialog: FigureDialog): void {
  useFigureDialog.setState({ open: dialog });
}
