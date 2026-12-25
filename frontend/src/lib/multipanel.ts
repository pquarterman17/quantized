// Pure helpers for the multi-panel (stacked) plot view. Splitting one
// PlotPayload into one-series-per-panel payloads and computing panel heights are
// the testable core; the uPlot-instance wiring lives in MultiPanelStage.

import { panelTimeFlags } from "./panelTimeFlags";
import type uPlot from "uplot";

import type { AxisFormat } from "./axisFormat";
import { legendRowOrder } from "./legendLookRead";
import type { NormalizedFrameRect } from "./originPanels";
import type { PlotPayload } from "./plotdata";
import { cyclesPastPalette, displayPositions, resolveSeriesStyle, type SeriesCycle } from "./seriesStyleCycle";
import type { ErrorBinding } from "./errorRoles";
import type { Annotation, RegionShade, SeriesStyle, Shape } from "./types";

/** One payload per plotted series: each keeps the shared x column + a single
 *  y-series, so each renders in its own stacked panel against the same x. */
export function splitPayload(p: PlotPayload): PlotPayload[] {
  const x = p.data[0];
  return p.series.map((s, i) => ({
    data: [x, p.data[i + 1]] as uPlot.AlignedData,
    series: [{ ...s, axis: 0 }], // one series per panel: a y2 tag would only move its axis right

    xLabel: p.xLabel,
    xUnit: p.xUnit,
    ...panelTimeFlags(p, s.axis), // a date X, and this curve's own date Y, as the whole plot reads them
    // A reduced payload names its rows (lib/stackBoxRows.ts selects through them): the panels keep what the payload says.
    ...(p.rowIds ? { rowIds: p.rowIds } : {}),
    ...(p.decimated ? { decimated: true } : {}),
  }));
}

/** Equal panel heights filling `total` px with `gap` px between panels (min 1). */
export function panelHeights(n: number, total: number, gap = 8): number[] {
  if (n <= 0) return [];
  const h = Math.max(1, Math.floor((total - (n - 1) * gap) / n));
  return new Array(n).fill(h);
}

/** One panel of a SPATIAL multi-panel view (decode-plan #36): unlike the
 *  plain stack mode (one panel per channel of the ACTIVE dataset, see
 *  `splitPayload`), each spatial panel owns its OWN dataset + channel
 *  selection + fixed axis state, and a grid cell (`row`/`col`) placing it
 *  the way the source page arranged it (`lib/originPanels.computePanelLayout`).
 *  Built by `originFigures.resolveFigurePanels`; consumed by
 *  `components/Stage/MultiPanelStage.tsx`. Generic — not Origin-specific in
 *  shape, so a future non-Origin multi-panel source could produce the same
 *  contract. */
export interface SpatialPanel {
  /** Origin figure-entry ids represented by this native panel, primary layer
   * first and an optional frame-coincident y2 overlay second. Audit/provenance
   * only; rendering never branches on these ids. */
  sourceFigureIds?: string[];
  datasetId: string;
  xKey: number | null;
  yKeys: number[];
  /** Set when this layer records curves but draws none (all left out, or
   *  none resolved): the cell keeps its place, plots nothing and shows this
   *  note (`originSpatialPanels.resolveFigurePanels`, ledger B-04 / R-36). */
  emptyNote?: string;
  xLim: [number, number];
  yLim: [number, number];
  xLog: boolean;
  yLog: boolean;
  /** `null` = Origin decoded an EXPLICITLY blank title for this layer (never
   *  synthesize one, item B); `undefined` = undecoded, derive from the data
   *  as before. See `uplotOpts.BuildOptsArgs.xAxisLabel`'s doc for the full
   *  contract. yAxisLabel keeps its plain `string | undefined` shape — item
   *  B scopes the shared-axis/title-fidelity work to x only ("keep y axes
   *  per-panel as-is"). */
  xAxisLabel?: string | null;
  yAxisLabel?: string;
  seriesStyles?: Record<number, SeriesStyle>;
  /** Per-channel legend-label overrides (Origin's decoded `legend_labels`,
   *  fix #4), same channel-index keying as `seriesStyles`. */
  seriesLabels?: Record<number, string>;
  /** Static legend metadata recovered for this panel's own Origin layer.
   *  `legendFrameXY` is the box top-left as a fraction of THIS panel's plot
   *  frame (not the page/window); absent means the position was not decoded
   *  and the renderer uses its ordinary north-east fallback. */
  legendTitle?: string;
  legendFrameXY?: [number, number];
  /** The channels in the order Origin's legend text lists them (F-872); a curve it does not name follows. Absent = drawing order. */
  legendOrder?: number[];
  /** Entries on one line of Origin's legend text (`legend_columns`): the legend's columns, filled row by row. */
  legendColumns?: number;
  /** This panel's Origin Y-error pairings (value channel -> error channel),
   *  from `originFigures.figureChannelSelection`'s dataset-level
   *  `errorbars.originErrKeys` — draws whiskers via `buildErrorColumns`
   *  instead of a bare series for the error column (item A fix: the spatial
   *  multi-panel path never applied error pairing at all). */
  errKeys?: Record<number, number>;
  /** This panel's Origin asymmetric / X error bars (lib/originCurveErrorRoles),
   *  drawn as spans on screen (`spatialPanelFetch`) and in the page export. */
  errors?: ErrorBinding[];
  /** This panel's Origin-hidden channels (`errorbars.originHiddenChannels`)
   *  — paired error / secondary-X columns Origin never draws as their own
   *  curve. Unlike the single-plot path (which keeps them in an interactive
   *  legend), a spatial panel's decoded legend is read-only, so
   *  `spatialPlottedChannels` drops them outright. */
  hiddenChannels?: number[];
  /** Origin's decoded major-tick increment for this panel's OWN x/y axes
   *  (see `fixedLogAxisSplits`'s doc) — null/absent = undecoded. */
  xStep?: number | null;
  yStep?: number | null;
  /** Per-panel overrides of the plot's axis formats, merged over them: an
   *  Origin layer's own tick-label "Divide by" (`lib/originTickDivide.ts`).
   *  `y2` is set whenever `y` is, so the right axis never inherits it. */
  fmt?: { x?: Partial<AxisFormat>; y?: Partial<AxisFormat>; y2?: Partial<AxisFormat> };
  /** This panel's OWN layer's floating text marks, in its own data coords
   *  (fix #5 — a multi-panel apply used to drop every layer's annotations). */
  annotations?: Annotation[];
  /** This panel's own decoded Origin rectangular bands in its data coords.
   *  Missing/empty means no proven band; renderers never synthesize one. */
  regionShades?: RegionShade[];
  /** This panel's own Origin reference lines, in its data units (`lib/originRefLines.ts`); a merged right-axis layer's on `y2`. */
  refLines?: import("./plotDecorTypes").RefLine[];
  /** This layer's text sizes in points of Origin's page (`figure.text_pt`, F-471): the page export draws them times the
   *  page scale. Absent = none decoded (the preset's sizes stay). */
  originText?: { x_title?: number; y_title?: number; y2_title?: number; legend?: number; tick?: number };
  /** The page's TRUE width in inches (`page.width / page.resx`, F-470); absent when its resolution did not decode, and
   *  then no export scales anything. */
  originWidthIn?: number;
  /** Lines the user drew on this panel's layer, in its data coords (`figure.drawn_shapes`). */
  shapes?: Shape[];
  /** Secondary (right) Y axis for THIS panel — set when a frame-coincident
   *  y2 overlay layer merged into it (decode-plan #36 residual: the
   *  PNR/S7/Book33 repro, where a 3-layer graph rendered as a bogus 1x3
   *  ordinal stack instead of 2 panels with the second carrying a right-Y
   *  overlay — see `originFigures.coincidentOverlayGroups`/`resolveSpatialPanels`).
   *  Mirrors the store's own single-plot double-Y apply fields
   *  (`y2Keys`/`y2Lim`/`y2Log`/`y2Step`/`y2AxisLabel`) but scoped to this one
   *  panel instead of the whole plot. Absent/null on an ordinary panel. */
  y2Keys?: number[] | null;
  y2Lim?: [number, number] | null;
  y2Log?: boolean | null;
  y2Step?: number | null;
  y2AxisLabel?: string;
  /** A statistics layer (an Origin violin on a multi-layer page, `lib/originStatLayer`): the cell hosts the Stat stage's own
   *  drawing of `picks` over `datasetId` instead of a uPlot, and the page export draws the same through the statplot figure. */
  stat?: { picks: import("./plotviewSanitize").StatPicks };
  /** This panel's own grid switch over the page's (`PlotView.panelViews`, lib/panelViews.ts); absent = the page's. */
  showGrid?: boolean;
  /** This panel's axes linked to other panels' (`PlotView.panelViews`, lib/panelLinks.ts); its `xLim`/`yLim` are then the linked range. */
  links?: { x?: import("./panelLinks").ResolvedLink; y?: import("./panelLinks").ResolvedLink };
  /** A frame of its own round this panel's plot area (`PanelView.frame`, lib/panelFrame.ts); absent = none. */
  frame?: import("./panelFrame").PanelFrame;
  /** `false`: this panel draws no legend (`PlotView.panelViews`); absent = the page's switch. */
  showLegend?: boolean;
  /** Set when `pageRect` is not Origin's: the user placed this panel (or its parent, for an inset) with Arrange panels (lib/panelPlace.ts). */
  placed?: true;
  row: number;
  col: number;
  /** Set when this layer is an INSET of another panel (its frame lies inside
   *  that panel's frame, `originInsets.insetParents`): `parent` indexes the
   *  `panels` array. An inset sits in its parent's `row`/`col`, takes no part
   *  in the shared-x wall logic, and is painted above its parent on an
   *  opaque background at its own frame rectangle. */
  inset?: { parent: number };
  /** Trusted decoded frame within the tiled frames' bounding box. Optional so
   *  ordinal/untrusted and non-Origin producers keep the equal-grid path. */
  frameRect?: NormalizedFrameRect;
  /** Aspect ratio of the recovered frame composition that `frameRect` is
   *  normalized to. */
  layoutAspect?: number;
  /** This layer's frame normalized to the FULL Origin PAGE (not the frames'
   *  bounding box) — the "page" fit places panels by this so a wide figure's
   *  real page margins/whitespace survive (#54 Stage 2). Absent when the page
   *  size didn't decode (then "page" fit falls back to "frames"). */
  pageRect?: NormalizedFrameRect;
  /** Aspect (width/height) of the full decoded page `pageRect` is normalized to
   *  — the letterbox aspect for "page" fit when the window has no `pageSetup`
   *  override yet. */
  pageAspect?: number;
  /** Origin page labels pinned to this panel (`lib/pageLabels`): drawn by the stage's page text layer and sent to the page
   *  export. Absent = none. */
  pageLabels?: import("./panelLayout").PageLabel[];
  /** The title Origin shows over this panel (`figure.plot_title`), with its size in points of Origin's page: placed by `lib/panelTitles`. */
  title?: { text: string; pt?: number; tick?: number };
}

/** The channels a spatial panel actually plots: its `yKeys` minus any
 *  Origin-hidden ones (item A fix, PNR.opj Book14 Graph11 repro — a
 *  "Y-error"-designated column like `dSA` rendered as a spurious point+line
 *  series because the spatial multi-panel path never dropped/paired it).
 *  Unlike the single-plot path (`usePlotPayload`'s `hidden` boolean array,
 *  which keeps a hidden channel in the legend for interactive toggling), a
 *  spatial grid cell's Origin legend is static and cannot toggle it back on,
 *  so it's
 *  simplest — and matches Origin's own rendering — to drop it outright
 *  rather than fetch+hide it. Pure so the mapping is unit-testable without a
 *  dataset/store. */
export function spatialPlottedChannels(panel: Pick<SpatialPanel, "yKeys" | "hiddenChannels">): number[] {
  const hidden = panel.hiddenChannels;
  return hidden && hidden.length > 0 ? panel.yKeys.filter((ch) => !hidden.includes(ch)) : panel.yKeys;
}

/** Grid dimensions spanned by a set of spatial panels (1x1 for an empty or
 *  malformed set, so callers always get a usable size). */
export function spatialGridSize(panels: readonly SpatialPanel[]): { rows: number; cols: number } {
  if (panels.length === 0) return { rows: 1, cols: 1 };
  return {
    rows: Math.max(...panels.map((p) => p.row)) + 1,
    cols: Math.max(...panels.map((p) => p.col)) + 1,
  };
}

// `facetGridSize` lives in the leaf lib/facetGrid.ts (bundle diet slice 12):
// the panel-window renderer (lib/panelwindow.ts) needs only it, the rest of
// this module only once a multi-panel stage renders. Re-exported so
// existing importers are unchanged.
export { facetGridSize } from "./facetGrid";

/** One CSS-grid cell's pixel size filling `width`x`height` with `gap` px
 *  between cells (min 1px each dimension) — the shared math MultiPanelStage's
 *  spatial AND facet modes both compute (initial layout and on every
 *  ResizeObserver tick), pulled out once here instead of inlined 4x. */
export function cellSize(
  width: number,
  height: number,
  grid: { rows: number; cols: number },
  gap = 8,
): { cellW: number; cellH: number } {
  return {
    cellW: Math.max(1, Math.floor((width - (grid.cols - 1) * gap) / grid.cols)),
    cellH: Math.max(1, Math.floor((height - (grid.rows - 1) * gap) / grid.rows)),
  };
}

/** Panel width across a ROW of `n` x-break panels (gap #21 residual) filling
 *  `width` px, with a fixed `glyphW`-px break-glyph gutter between each
 *  adjacent pair (`n - 1` of them, narrower than the plain panel `gap` so the
 *  diagonal break mark reads as a seam rather than another panel). Unlike
 *  `facetGridSize`'s sqrt-balanced grid, x-break panels always sit in ONE row
 *  left-to-right in x order (the conventional "broken axis" layout; there are
 *  usually only 2-3 segments). Never below 1px (mirrors `panelHeights`). */
export function breakPanelWidths(n: number, width: number, glyphW = 20): number[] {
  if (n <= 0) return [];
  const w = Math.max(1, Math.floor((width - (n - 1) * glyphW) / n));
  return new Array(n).fill(w);
}

/** A uPlot `hooks.setScale` callback that propagates an x-zoom/pan on one
 *  panel to every other panel `getPlots()` returns — the sync behaviour BOTH
 *  the plain per-channel stack and the facet grid want (the x axis means the
 *  same thing in every panel either way, unlike the independent spatial
 *  mode). Guards its own re-entrant `setScale` calls with a closed-over flag
 *  (one call → N-1 `setScale` calls on the others → would otherwise loop).
 *  `getPlots` is a thunk rather than a plain array so a caller can pass a
 *  live React ref's `.current` and always read the up-to-date panel list.
 *  `axis` "y" is the x-break's mirror image: its panels share y, not x. */
export function xZoomSyncHook(
  getPlots: () => readonly uPlot[],
  axis = "x",
): (self: uPlot, key: string) => void {
  let syncing = false;
  return (u, key) => {
    if (key !== axis || syncing) return;
    const { min, max } = u.scales[axis];
    if (min == null || max == null) return;
    syncing = true;
    for (const other of getPlots()) {
      if (other !== u) other.setScale(axis, { min, max });
    }
    syncing = false;
  };
}

/** Everything one SPATIAL cell is styled from, derived once so the cell's uPlot
 *  canvas, its legend swatches and `lib/spatialPageExport`'s request for the
 *  same panel cannot drift apart.
 *
 *  `autoSeriesStyles` is P3.3's opt-in (`lib/seriesStyleCycle.ts`). The spatial
 *  page is one of only two render paths that take it, and it can because the
 *  export builds its `series_styles` over this exact `spatialPlottedChannels`
 *  list — hidden channels already dropped on BOTH sides — so plain display
 *  order is a single shared position space. `legendEntries` carries the
 *  EFFECTIVE style: a key showing a solid line beside a dashed curve is the
 *  contradiction the cycle exists to remove. Past the palette's eight series the
 *  cycle engages without the preference (`cyclesPastPalette`), as on a flat
 *  plot; `pastPalette: false` is for a caller whose styles are already final. */
export function spatialCellStyling(
  panel: Pick<SpatialPanel, "yKeys" | "hiddenChannels" | "seriesStyles" | "seriesLabels" | "legendOrder">,
  autoSeriesStyles: boolean | number,
  pastPalette = true,
): {
  plottedChannels: number[];
  cellStyles: (SeriesStyle | undefined)[];
  cellLabels: (string | undefined)[];
  cellCycle: SeriesCycle;
  legendEntries: { label: string; style?: SeriesStyle; displayIndex: number }[];
} {
  const plottedChannels = spatialPlottedChannels(panel);
  const n = plottedChannels.length;
  const cellCycle = displayPositions(pastPalette ? cyclesPastPalette(autoSeriesStyles, n) : autoSeriesStyles, n);
  return {
    plottedChannels,
    cellCycle,
    // No size-by in a multi-panel cell (the page export omits it and warns): a sized series is an ordinary one.
    cellStyles: plottedChannels.map((ch) => {
      const s = panel.seriesStyles?.[ch];
      return s?.sizeBy != null ? { ...s, sizeBy: undefined } : s;
    }),
    cellLabels: plottedChannels.map((ch) => panel.seriesLabels?.[ch]),
    legendEntries: legendRowOrder(panel.legendOrder && { order: panel.legendOrder }, plottedChannels, plottedChannels.map((_, i) => i)).flatMap((displayIndex) => {
      const ch = plottedChannels[displayIndex];
      const label = panel.seriesLabels?.[ch];
      const style = resolveSeriesStyle(panel.seriesStyles?.[ch], displayIndex, cellCycle);
      return label ? [{ label, style, displayIndex }] : [];
    }),
  };
}
