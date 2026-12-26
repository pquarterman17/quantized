// The plot's right-click menus (GUI_REDESIGN_PLAN section 5): one short list per
// clicked object, at most 14 rows, holding only that object's commands. This
// module is the shared context type, the colour row and the dispatcher; each
// object has its own builder under components/Stage/plotmenu/. Pure over the context, so every list is unit-tested without a
// canvas; PlotContextMenu.tsx builds the context from the hit test and the store.

import type { ContextMenuItem } from "../components/overlays/ContextMenu";
import type { DrawnSeriesStyle } from "./drawnSeriesStyle";
import type { AxisZone } from "./plotHitTest";
import { areaMenu } from "../components/Stage/plotmenu/areaMenu";
import { axisMenu } from "../components/Stage/plotmenu/axisMenu";
import { curveMenu } from "../components/Stage/plotmenu/curveMenu";
import type { PlotRange } from "./plotRangeSelection";
import type { AxisScale, DefaultTrace, LineStyle, MarkerShape, SeriesStyle, TickMode } from "./types";

export type LegendCorner = "auto" | "ne" | "nw" | "se" | "sw";
export type MenuAxis = "x" | "y" | "y2";
/** Draw-order moves: to the top / bottom of the stack, or one step. */
export type OrderMove = "front" | "back" | "forward" | "backward";

/** The hit-tested series under the cursor (null → clicked empty plot space). */
export interface MenuSeries {
  /** Dataset channel index (stable across show/hide). */
  channel: number;
  /** Display label already resolved (custom rename or default). */
  label: string;
  /** Current per-series override (possibly empty). */
  style: SeriesStyle;
  /** What the canvas DRAWS (P3.3 auto cycle resolved); absent → `style`. */
  drawn?: DrawnSeriesStyle;
  hidden: boolean;
  onY2: boolean;
}

export interface PlotMenuContext {
  series: MenuSeries | null;
  zone: AxisZone;
  /** Whether another visible curve remains if this one is hidden. */
  canHide: boolean;

  // ── axes ──
  scale: Record<MenuAxis, AxisScale>;
  tickMode: Record<MenuAxis, TickMode>;
  reversed: Record<MenuAxis, boolean>;
  setScale: (axis: MenuAxis, v: AxisScale) => void;
  setTickMode: (axis: MenuAxis, v: TickMode) => void;
  toggleReverse: (axis: MenuAxis) => void;
  autoscaleAxis: (axis: MenuAxis) => void;
  setLimits: (axis: MenuAxis) => void;
  /** The Axis dialog on that axis. */
  axisSettings: (axis: MenuAxis) => void;
  /** "Link with…" (X and Y); absent without a second graph window. */
  linkAxis?: (axis: "x" | "y") => void;
  /** "Break…" (X: side-by-side panels; Y: the Axis dialog's break table). */
  breakAxis?: (axis: "x" | "y") => void;

  // ── graph ──
  showGrid: boolean;
  showLegend: boolean;
  setShowGrid: (v: boolean) => void;
  setShowLegend: (v: boolean) => void;
  resetView: () => void;
  /** Alt+Left; absent when there is no earlier view. */
  previousView?: () => void;
  copyFigure: () => void;
  /** Absent where the browser won't take SVG. */
  copyFigureSvg?: () => void;
  copyImage: () => void;
  copyData: () => void;
  exportFigure?: () => void;
  sendToReport?: () => void;
  /** Only offered inside the plot area (a data position). */
  addTextHere?: () => void;
  insert: { title?: () => void; refLine?: () => void; shade?: () => void; arrow: () => void; inset?: () => void };
  formatAxes: () => void;
  legendFormat?: () => void;
  colorGradient?: () => void;
  exchange?: { on: boolean; blocker?: string; toggle: () => void };
  pasteFormatParts?: () => void;
  layerContents?: () => void;
  analyze: { curveFit: () => void; findPeaks: () => void; baseline: () => void; integrate: () => void; regionStats: () => void };

  // ── points and ranges ──
  /** The x-range "Fit peaks in this range" fits (lib/plotRangeSelection), or null. */
  peakRange: PlotRange | null;
  fitPeakRange: () => void;
  /** The brushed rows of the active dataset and its excluded rows. */
  pointMask?: {
    selected: number;
    excludedSelected: number;
    excluded: number;
    exclude: () => void;
    include: () => void;
    includeAll: () => void;
  };
  /** The Select rows box's Keep only / Extract / filter entries. */
  sliceItems?: ContextMenuItem[];
  /** The data point under the right-click. */
  pointUnder?: { row: number; excluded: boolean; toggle: () => void; refused?: string; format?: () => void };

  // ── curve ──
  /** The Preferences default trace, for the Line / Scatter radio. */
  defaultTrace: DefaultTrace;
  setColor: (channel: number, color: string) => void;
  setStyle: (channel: number, patch: Partial<SeriesStyle>) => void;
  setLine: (channel: number, line: LineStyle) => void;
  setMarker: (channel: number, marker: boolean, shape?: MarkerShape) => void;
  resetStyle: (channel: number) => void;
  toggleHidden: (channel: number) => void;
  rename: (channel: number) => void;
  toggleY2: (channel: number) => void;
  order: (channel: number, move: OrderMove) => void;
  /** Whether a one-step move in `dir` (-1 under, +1 over) would do anything. */
  canMoveSeries: (channel: number, dir: -1 | 1) => boolean;
  /** components/Stage/curveRebindMenu.ts: Change Y / X / Worksheet, Hide others, Show all. */
  curveExtras?: ContextMenuItem[];
  fitCurve: (channel: number) => void;
  /** Absent for a curve this graph cannot drop (its only one). */
  removeCurve?: (channel: number) => void;
  openDetails?: (channel: number) => void;
}

/** The hit-tested series' colour row: the 8 re-themeable `--series-N` tokens + black/white/grey. */
export const PALETTE: readonly { key: string; title: string; value: string }[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ key: `s${i + 1}`, title: `Series ${i + 1}`, value: `--series-${i + 1}` })),
  { key: "black", title: "Black", value: "#000000" },
  { key: "grey", title: "Gray", value: "#808080" },
  { key: "white", title: "White", value: "#ffffff" },
];

/** The menu for the given cursor position: an axis gutter wins over a nearby curve. */
export function buildPlotMenu(ctx: PlotMenuContext): ContextMenuItem[] {
  if (ctx.zone === "x" || ctx.zone === "y" || ctx.zone === "y2") return axisMenu(ctx, ctx.zone);
  return ctx.series ? curveMenu(ctx, ctx.series) : areaMenu(ctx);
}
