// The figures-audit dialogs' OPEN FLAG (#6 axis dialog, #8 plot-type
// gallery) -- a dependency-free store (zustand only, the
// store/recodePanel.ts shape) so AppOverlays.tsx can gate the ONE lazy
// `FigureDialogs` chunk without importing any of it. Every behaviour lives
// in that chunk (components/overlays/figuredialogs/).

import { create } from "zustand";

export type AxisId = "x" | "y" | "y2";

/** The sections of the Axis popup; `labels` is its Tick labels tab, where a double-click on a number tick opens it. */
export type AxisTab = "scale" | "lines" | "labels";

/** `plotDetails` (gap audit 2 #8): one curve's colour, line, symbol and error
 *  bars, by dataset channel index — opened by double-clicking the curve or
 *  from its right-click menu. */
/** The tabs of the "Panels" window. */
export type PanelsTab = "Row range" | "Place" | "Grid";

export type FigureDialog =
  /** `scope`: one panel of an imported page (its key, lib/panelKey.ts); the popup then reads and writes that panel's own view. */
  | { kind: "axis"; axis: AxisId; scope?: { panel: string }; tab?: AxisTab }
  | { kind: "plotType" }
  | { kind: "plotDetails"; channel: number; scope?: { panel: string } } // `scope`: the curve of one panel of an imported page (lib/panelKey.ts)
  /** Gap audit 3 N1: the focused graph's curves — add, remove, reorder, re-bind. */
  | { kind: "layerContents" }
  /** Plan item 43: the role grid (X / Y / error / label per column) and the plot list. */
  | { kind: "plotSetup"; seed?: import("../lib/plotSetup").PlotSetupSeed }
  /** Gap audit 3 #15: one graph layer's properties (inset graph / image / table). */
  | { kind: "graphLayer"; id: string; draft?: import("../lib/graphLayers").GraphLayer }
  /** Gap audit 4 G1: the focused graph's colour gradient across its curves. */
  | { kind: "colorGradient" }
  | { kind: "stackCurves" }
  /** Audit 6 M: legend formatting, from a double-click on the legend box. */
  | { kind: "legend"; id?: string; scope?: { panel: string } } // `id`: a legend after the first (`PlotView.moreLegends`)
  /** The "Panels" window of a spatial page: its tab and, for the Row range and Place tabs, the panel by its key (lib/panelKey.ts; unset = the first). */
  | { kind: "panels"; tab: PanelsTab; key?: string }
  /** The 2-D map's colours and colour bar (double-click the colour bar, the map toolbar or its menu): the dataset it shows and, in a map window, the window. */
  | { kind: "colorMap"; datasetId: string; windowId?: string }
  /** Wave 53: one point's colour, shape and size, by dataset, plotted channel and SOURCE row (`store/pointFormat.ts`). */
  | { kind: "pointFormat"; datasetId: string; channel: number; row: number }
  /** Plan item 59: the Pie window's options: the chart's categories (in order), the colour each has without an override, and the slice that was double-clicked. */
  /** Plan item 59: the polar plot's options; `part` is the section the double-click landed on. */
  | { kind: "polar"; part: "angle" | "radius" }
  /** Plan item 59: the radar chart's options, and one radar curve's look (by dataset channel). */
  | { kind: "radar" }
  | { kind: "radarCurve"; channel: number }
  /** Plan item 59: the Smith chart's options, and its trace's look (the radar curve popup without the fill). */
  | { kind: "smith" }
  | { kind: "smithCurve"; channel: number }
  | { kind: "pie"; labels: string[]; keys: string[]; colors: string[]; slice: number | null }
  /** Plan item 56: one note's popup (text, font, colour, rotation, frame, pin); `conv` is its data<->page conversion where it was opened from the plot. */
  | { kind: "note"; id: string; conv?: { toPage: { x: number; y: number }; toData: { x: number; y: number } } }
  /** Plan item 56: one drawn shape's popup (line, heads, fill, pin); `conv` as for a note. */
  | { kind: "shape"; id: string; conv?: { toPage: { x1: number; y1: number; x2: number; y2: number }; toData: { x1: number; y1: number; x2: number; y2: number } } }
  /** Plan item 56: a reference line's popup (colour, width, dash, opacity, label) and a shaded region's (colour, opacity). */
  | { kind: "refLine"; id: string }
  | { kind: "regionShade"; id: string }
  /** Wave 50: the look (fill, pattern, border, colour) of one series of the Stat Stage's bar chart, by the series' name. */
  | { kind: "statBar"; series: string }
  | { kind: "statBox"; label: string }
  /** The look of a violin or a strip group (by its name), and of the paired plot (one look for the whole plot). */
  | { kind: "statViolin" | "statStrip"; label: string }
  | { kind: "statPaired" }
  /** The look of the significance brackets, stars and letters over a statistics plot of this type. */
  | { kind: "statSig"; mode: "box" | "violin" | "strip" | "bar" }
  /** One significance bracket placed by hand (its record's id): text, font, colour, line width, tip length, delete. */
  | { kind: "statSigHand"; mode: "box" | "violin" | "strip" | "bar"; id: string }
  | null;

/** `arrange`: the imported page is in Arrange panels (UI state, never saved; it lives here because the command that flips it is eager and this store already is). */
export const useFigureDialog = create<{ open: FigureDialog; arrange?: boolean }>(() => ({ open: null }));

export function openFigureDialog(dialog: FigureDialog): void {
  useFigureDialog.setState({ open: dialog });
}
