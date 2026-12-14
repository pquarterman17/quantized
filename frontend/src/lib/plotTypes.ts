// The Plot ▸ "Plot type…" gallery's model (figures-audit #8): the plot types
// the existing renderers actually draw, when each is available for the
// active dataset, and the view patch that switches a graph to it. Pure (no
// store import) so every rule is unit-testable; lib/figureDialogActions.ts
// commits.
//
// Where each type renders -- nothing here is a new renderer:
//   Line / Scatter / Line + Symbol / Area  the XY uPlot stage, through the
//                                          per-series style fields the Series
//                                          card already edits (`seriesModePatch`)
//   Column / Stacked column / Box /        the Stat Stage (`statMode`, the
//   Histogram                              `statPicks.mode`/`barStack` picks)
//   Contour / Heatmap                      the Map tab with its contour overlay
//   Violin                                 the Stat Stage, `statPicks.mode` violin
//   Double-Y / Polar                       the XY stage's `y2Keys` / `polarMode`
//   Waterfall / Stacked panels / Ternary   their existing commands (gap-audit-2
//                                          #17: the gallery lists what the app
//                                          draws; `figureDialogActions` routes)

import { seriesModePatch, type SeriesMode } from "./seriesMode";
import * as GLYPHS from "./glyphs";
import { canRenderMap, MAP_GATE_CHECKING, mapGateResolved } from "./mapdata";
import type { PlotView } from "./plotview";
import type { StatPicks } from "./plotviewSanitize";
import type { StatMode } from "./statstage";
import type { Dataset, SeriesStyle } from "./types";

export type PlotTypeId =
  | "line" | "scatter" | "lineSymbol" | "area"
  | "column" | "stackedColumn" | "columnX" | "barH" | "stackedColumnX" | "stackedBarH" | "stackedArea" | "floatColumn" | "box" | "histogram" | "cdf" | "marginal" | "ridgeline" | "sideViolin" | "paired" | "lollipop"
  | "contour"
  | "violin" | "doubleY" | "polar" | "polarMap" | "radar" | "smith" | "waterfall" | "stacked" | "ternary" | "ternaryMap" | "pie"
  | "parallel" | "hexbin" | "kde2d" | "pareto" | "blandAltman";

export interface PlotTypeDef {
  id: PlotTypeId;
  label: string;
  /** A Unicode glyph for the gallery tile (no emoji, design-system rule). */
  glyph: string;
  description: string;
}

export const PLOT_TYPES: readonly PlotTypeDef[] = [
  { id: "line", label: "Line", glyph: GLYPHS.plotLine, description: "Connected lines through every point." },
  { id: "scatter", label: "Scatter", glyph: GLYPHS.plotScatter, description: "Markers only, no connecting line." },
  { id: "lineSymbol", label: "Line + Symbol", glyph: GLYPHS.plotLineSymbol, description: "Connected lines with a marker at each point." },
  { id: "area", label: "Area", glyph: GLYPHS.plotArea, description: "Lines filled down to zero." },
  { id: "column", label: "Column / Bar", glyph: GLYPHS.plotColumn, description: "One bar per category (the X column's levels), side by side per series." },
  { id: "stackedColumn", label: "Stacked Column", glyph: GLYPHS.plotStackedColumn, description: "Bars stacked per category, one segment per series." },
  { id: "columnX", label: "Column per X row", glyph: GLYPHS.plotColumnX, description: "One bar per row at its X value, one series per Y column; the Series card color fills the bars." },
  { id: "barH", label: "Horizontal Bar", glyph: GLYPHS.plotBarH, description: "Bars from zero at each X, turned on their side (X up the left axis)." },
  { id: "stackedColumnX", label: "Stacked Column per X row", glyph: GLYPHS.plotStackedColumnX, description: "Per-row bars, each Y column stacked on the ones before it." },
  { id: "stackedBarH", label: "Horizontal Stacked Bar", glyph: GLYPHS.plotStackedBarH, description: "Per-row bars on their side, each Y column stacked on the ones before it." },
  { id: "stackedArea", label: "Stacked Area", glyph: GLYPHS.plotStackedArea, description: "Each Y column filled on top of the ones before it." },
  { id: "floatColumn", label: "Floating Column", glyph: GLYPHS.plotFloatColumn, description: "Each bar spans two Y columns, low to high; further columns pair up the same way." },
  { id: "box", label: "Box", glyph: GLYPHS.plotBox, description: "Box-and-whisker per category." },
  { id: "histogram", label: "Histogram", glyph: GLYPHS.plotHistogram, description: "Distribution of one column's values." },
  { id: "cdf", label: "CDF", glyph: GLYPHS.plotCdf, description: "Cumulative distribution of one or more columns, with an optional fit and confidence band." },
  { id: "marginal", label: "Marginal scatter", glyph: GLYPHS.plotMarginal, description: "Y against X, with each axis's distribution beside it." },
  { id: "ridgeline", label: "Ridgeline", glyph: GLYPHS.plotRidgeline, description: "Stacked density curves, one per group." },
  { id: "sideViolin", label: "Half violin", glyph: GLYPHS.plotSideViolin, description: "One side of each violin; split by a second factor." },
  { id: "paired", label: "Paired before-after", glyph: GLYPHS.plotPaired, description: "A line per row from one column to the next." },
  { id: "lollipop", label: "Lollipop", glyph: GLYPHS.plotLollipop, description: "A dot on a stem per category." },
  { id: "contour", label: "Contour / Heatmap", glyph: GLYPHS.plotContour, description: "Color map with contour lines from X/Y/Z columns." },
  { id: "violin", label: "Violin", glyph: GLYPHS.plotViolin, description: "Distribution shape per category, mirrored." },
  { id: "doubleY", label: "Double-Y", glyph: GLYPHS.plotDoubleY, description: "The second column on a right-hand Y axis." },
  { id: "polar", label: "Polar", glyph: GLYPHS.plotPolar, description: "Angle (X, degrees) against radius (Y)." },
  { id: "polarMap", label: "Polar map / pole figure", glyph: GLYPHS.plotPolarMap, description: "Heatmap or contour of intensity over tilt (radius) and azimuth (angle); equal-area or stereographic." },
  { id: "radar", label: "Radar chart", glyph: GLYPHS.plotRadar, description: "A spoke per row, a polygon per column." },
  { id: "smith", label: "Smith chart", glyph: GLYPHS.plotSmith, description: "Reflection coefficient of R and X, or of S11." },
  { id: "waterfall", label: "Waterfall", glyph: GLYPHS.plotWaterfall, description: "Curves offset vertically so overlapping traces separate." },
  { id: "stacked", label: "Stacked panels", glyph: GLYPHS.stackedPanels, description: "Each curve in its own panel, sharing one X axis." },
  { id: "ternary", label: "Ternary", glyph: GLYPHS.plotTernary, description: "Three composition columns on a triangle." },
  { id: "ternaryMap", label: "Ternary map", glyph: GLYPHS.plotTernaryMap, description: "A value column as a filled contour or heatmap over the composition triangle." },
  { id: "pie", label: "Pie / Doughnut", glyph: GLYPHS.plotPie, description: "Wedges by value; a hole makes a doughnut." },
  { id: "parallel", label: "Parallel coordinates", glyph: GLYPHS.plotParallel, description: "One axis per column, one line per row; color rows by a column." },
  { id: "hexbin", label: "Hexbin density", glyph: GLYPHS.plotHexbin, description: "Counts of X-Y points per hexagon." },
  { id: "kde2d", label: "2-D density (KDE)", glyph: GLYPHS.plotKde2d, description: "Smoothed density contours of X-Y points." },
  { id: "pareto", label: "Pareto chart", glyph: GLYPHS.plotPareto, description: "Categories sorted by size, with a cumulative-percent line." },
  { id: "blandAltman", label: "Bland-Altman", glyph: GLYPHS.plotBlandAltman, description: "Difference of two methods against their mean, with limits of agreement." },
];

/** The gallery's headings, in display order, with the types under each (UX
 *  menus audit M2: a flat 30-tile grid had no structure). Origin groups plot
 *  types by family the same way. Every id appears exactly once (tested). */
const GALLERY_GROUPS: readonly { label: string; ids: readonly PlotTypeId[] }[] = [
  { label: "Line and symbol", ids: ["line", "scatter", "lineSymbol", "area", "stackedArea", "doubleY", "waterfall", "stacked"] },
  { label: "Column and bar", ids: ["column", "stackedColumn", "columnX", "barH", "stackedColumnX", "stackedBarH", "floatColumn", "pie"] },
  { label: "Statistical", ids: ["box", "histogram", "cdf", "marginal", "ridgeline", "violin", "sideViolin", "paired", "lollipop", "pareto", "blandAltman", "parallel"] },
  { label: "Density and contour", ids: ["contour", "hexbin", "kde2d"] },
  { label: "Polar and ternary", ids: ["polar", "polarMap", "radar", "smith", "ternary", "ternaryMap"] },
];

export function plotTypeGroups(): { label: string; types: PlotTypeDef[] }[] {
  return GALLERY_GROUPS.map((g) => ({ label: g.label, types: g.ids.map((id) => PLOT_TYPES.find((t) => t.id === id)!) }));
}

/** Types that open an existing tool rather than restyle the graph. */
export const PLOT_TYPE_COMMANDS: ReadonlySet<PlotTypeId> = new Set(["waterfall", "stacked", "ternary", "ternaryMap", "pie"]);

/** Why a type cannot draw this dataset, or null when it can. */
export function plotTypeUnavailable(id: PlotTypeId, dataset: Dataset | null): string | null {
  if (!dataset) return "Select a dataset first.";
  if (id === "contour" && !canRenderMap(dataset.data)) {
    // The grid gate is lazy (lib/mapdata.ts): before it has run, "no" means
    // "not known yet", never "unavailable" (the gallery warms it and re-renders).
    if (!mapGateResolved(dataset.data)) return MAP_GATE_CHECKING;
    return "Needs X, Y, Z on a grid; else Plot > Contour from scattered XYZ.";
  }
  const columns = dataset.data.labels.length;
  if ((id === "doubleY" || id === "waterfall" || id === "stacked" || id === "floatColumn") && columns < 2) return "Needs at least two Y columns.";
  // The X column counts: an A,B,C sheet imports A as X and B, C as channels.
  if (id === "polarMap" && columns + 1 < 3) return "Needs tilt, azimuth and intensity columns.";
  if ((id === "parallel" || id === "hexbin" || id === "kde2d" || id === "pareto" || id === "blandAltman") && columns + 1 < 2) return "Needs at least two columns.";
  if (id === "parallel" && columns + 1 < 3) return "Needs at least three columns.";
  if (id === "radar" && dataset.data.time.length < 3) return "Needs at least three rows (one spoke each).";
  if (id === "smith" && columns < 2) return "Needs two columns (R and X, or real and imaginary part).";
  if (id === "ternary" && columns + 1 < 3) return "Needs three composition columns.";
  if (id === "ternaryMap" && columns + 1 < 4) return "Needs three composition columns and a value column.";
  return null;
}

const XY_MODE: Partial<Record<PlotTypeId, SeriesMode>> = {
  line: "line",
  scatter: "scatter",
  lineSymbol: "lineSymbol",
  area: "line",
  columnX: "line",
  barH: "line",
  stackedColumnX: "line",
  stackedBarH: "line",
  stackedArea: "line",
  floatColumn: "line",
};

const STAT_MODE_OF: Partial<Record<PlotTypeId, StatMode>> = {
  column: "bar", stackedColumn: "bar", box: "box", violin: "violin", cdf: "cdf", marginal: "marginal", ridgeline: "ridgeline",
  sideViolin: "sideviolin", paired: "paired", lollipop: "lollipop",
};

/** The picks a mode's save ALWAYS carries (never sparse), so a build that does not
 *  know the mode refuses the file instead of showing a box plot
 *  (`workspaceForwardCompat`); a saved pick wins. Used by the gallery tile and
 *  by the stage's own mode switch. */
export const MODE_SEED: Partial<Record<StatMode, StatPicks>> = {
  cdf: { cdfY: "proportion" },
  marginal: { marginal: "histogram" },
  ridgeline: { ridgeOverlap: 1, ridgeBw: "scott" },
  sideviolin: { violinSide: "half", ridgeBw: "scott" },
  paired: { pairedCi: false },
  lollipop: { lollipopStat: "mean", lollipopSort: "none" },
  pareto: { paretoSum: false },
};

/** The view patch for an XY or Stat Stage type (contour switches tabs
 *  instead -- the caller handles it). `plotted` are the graph's plotted
 *  channels; only their styles change. */
export function plotTypePatch(
  id: PlotTypeId,
  view: Pick<PlotView, "seriesStyles" | "statPicks">,
  plotted: readonly number[],
): Partial<PlotView> {
  if (id === "polar" || id === "polarMap") return { statMode: false, polarMode: true };
  if (id === "smith") return { statMode: false, polarMode: true, chart: { kind: "smith" } };
  if (id === "radar") return { statMode: false, polarMode: true, chart: { kind: "radar" } };
  // The SECOND plotted column moves to the right axis, the rest stay left
  // (Origin's DOUBLEY template; the same as "the last" only with two columns).
  if (id === "doubleY") return { statMode: false, polarMode: false, y2Keys: plotted.length > 1 ? [plotted[1]] : null };
  const mode = XY_MODE[id];
  if (mode) {
    const seriesStyles: Record<number, SeriesStyle> = { ...view.seriesStyles };
    for (const ch of plotted) {
      const current = seriesStyles[ch] ?? {};
      const next: SeriesStyle = { ...current, ...seriesModePatch(mode, current) };
      if (id === "area" || id === "stackedArea") next.fill = "under";
      else if (next.fill === "under") delete next.fill;
      // Bar types draw bars from zero (their fill is the bars' own); every
      // other XY type leaves bar mode, so Column per X row -> Line switches.
      // Stacked types sit each series on the running total of the earlier ones.
      if (id.startsWith("stacked") && id !== "stacked") next.stack = true;
      else delete next.stack;
      // Floating Column: the plotted columns pair up (low, high), each bar spans
      // its pair; an odd last column stays an ordinary bar from zero.
      const at = plotted.indexOf(ch);
      if (id === "floatColumn" && at < plotted.length - (plotted.length % 2)) next.float = at % 2 ? "high" : "low";
      else delete next.float;
      if (id === "columnX" || id === "barH" || id === "stackedColumnX" || id === "stackedBarH" || id === "floatColumn") {
        next.bars = id === "barH" || id === "stackedBarH" ? "horizontal" : true;
        delete next.fill;
        next.marker = false;
      } else delete next.bars;
      // A NEW stacked bar keeps its negatives apart from its positives (`lib/uplotStack.stackSignedOf`); a stacked area keeps one outline.
      if (next.stack && next.bars) next.stackSigned = true;
      else delete next.stackSigned;
      seriesStyles[ch] = next;
    }
    return { statMode: false, polarMode: false, seriesStyles };
  }
  const statMode = STAT_MODE_OF[id] ?? "histogram";
  return {
    statMode: true,
    polarMode: false,
    statPicks: {
      ...MODE_SEED[statMode],
      ...view.statPicks,
      mode: statMode,
      ...(statMode === "bar" ? { barStack: id === "stackedColumn" } : {}),
    },
  };
}
