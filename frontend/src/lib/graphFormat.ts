// Graph FORMAT -- the style-only half of a plot, the way Origin's "Copy
// Format" / graph templates mean it (figures-audit B2). It carries how a
// graph LOOKS -- axis scales, tick formats, grid/frame/legend chrome, the
// plot template, axis-title fonts, and one series style per plotted
// POSITION -- and never what it shows: no channel bindings, no limits, no
// titles, no data-anchored decorations. That is what lets it travel to any
// other graph, of any dataset, plain CSV included: series styles land on the
// target's first, second, ... plotted series in order.
//
// Pure. Callers (store-side commands, the Publication preview's template
// hook) supply the plotted channel order (`effectiveChannels`) and decide how
// to commit the returned patch.

import { portableTitleStyles } from "./titleLookCss";
import { isAxisScale } from "./plotviewAxis";
import type { LegendPos, PlotView } from "./plotview";
import type { ExportSeriesStyle } from "./publicationStyles";
import type { SeriesStyle } from "./seriesStyleTypes";
import { type SeriesRamp } from "./seriesRamp";
import { sanitizeSeriesRamp } from "./seriesRampRead";
import { validDash } from "./dashList";
import { validLineAlpha } from "./lineAlpha";
import { validDoubleKind, cleanLineStyle, validLength } from "./lineStyleSanitize";
import { cleanSymbols, dropFromWire, validAlpha, validEvery, validText, validTextSize } from "./symbolSanitize";
import { copyLook } from "./symbolLook";
import { sanitizeExtras, type FormatExtras } from "./graphFormatExtras";
import { captureMultiY, multiYPatch, sanitizeMultiY, type GraphFormatMultiY } from "./graphFormatMultiY";
import { captureStatLook, sanitizeStatLook, statLookPatch, type StatLookFormat } from "./graphFormatStat";
import type { AxisFormat, AxisScale } from "./types";
import { sanitizeAxisExtras } from "./axisFormatRead";

export const GRAPH_FORMAT_VERSION = 1;

/** The view fields a format copies verbatim (everything but the per-series
 *  styles, which are re-keyed by position). */
export type GraphFormatFields = Pick<
  PlotView,
  | "xScale" | "yScale" | "y2Scale" | "xReversed"
  | "xFmt" | "yFmt" | "y2Fmt"
  | "showGrid" | "showAxisBox" | "showLegend" | "legendPos" | "legendStatic"
  | "plotTemplate" | "axisLabelStyles"
>;

/** `GraphFormatMultiY`: the Y3+ axes' looks and per-position assignment (gap audit 4 G11). */
export interface GraphFormat extends GraphFormatFields, GraphFormatMultiY {
  version: typeof GRAPH_FORMAT_VERSION;
  /** One style per plotted series POSITION (null = that position uses the
   *  automatic style). */
  series: (SeriesStyle | null)[];
  /** The graph's colour gradient (gap audit 4 G1): null clears the target's;
   *  absent (a format saved before gradients existed) leaves it as it is. */
  seriesRamp?: SeriesRamp | null;
  /** Limits, the legend's free placement and the page background (`lib/graphFormatExtras.ts`): only a
   *  paste or theme that ticks their part applies them. Absent = never captured. */
  extras?: FormatExtras;
  /** The look of each statistics plot type (`lib/graphFormatStat`, P96); absent = the graph had none. */
  statLook?: StatLookFormat;
}

/** Strip the fields of a series style that name a dataset CHANNEL
 *  (`colorBy`, a fill band's `vs`): a format is data-free, and a channel
 *  index from one dataset means nothing on another. */
export function portableStyle(style: SeriesStyle | undefined): SeriesStyle | null {
  if (!style) return null;
  const { colorBy: _colorBy, colorScale: _scale, colormap: _colormap, sizeBy: _sizeBy, sizeMin: _smin, sizeMax: _smax, sizeScale: _sscale, labels: _labels, vectors: _vectors, rows: _rows, fill, ...rest } = style;
  void _vectors; // item 55: it names columns
  void _rows; // a curve's own rows are one sheet's positions (lib/curveRows.ts): a format never carried a row window either
  void _labels; // a label column is one sheet's layout (wave 53), like the plot-wide `pointLabels`, which a format never carried
  void [_colorBy, _scale, _smin, _smax, _sscale]; // wave 53: the colour scale and the fixed size range belong to the column
  void _colormap;
  void _sizeBy;
  const out: SeriesStyle = cleanLineStyle(cleanSymbols({ ...rest })); // gap audit 4 L5, plan item 17
  if (fill === "under") out.fill = "under";
  return Object.keys(out).length > 0 ? out : null;
}

/** An axis format without its `breaks`: they are `[lo, hi]` stretches in
 *  the SOURCE data's units, data-anchored like a limit. */
function portableFmt(fmt: AxisFormat): AxisFormat {
  const { breaks: _breaks, ...rest } = fmt;
  void _breaks;
  return rest;
}

/** `fmt` with the target's own breaks (`keep`) put back, if it had any. */
function withBreaksOf(fmt: AxisFormat, keep: AxisFormat | null | undefined): AxisFormat {
  return keep?.breaks ? { ...fmt, breaks: keep.breaks.map(([lo, hi]) => [lo, hi] as [number, number]) } : { ...fmt };
}

/** Capture the format of `view`, whose plotted series are `plotted` (in
 *  display order). */
export function captureGraphFormat(
  view: GraphFormatFields & Pick<PlotView, "seriesStyles"> & Partial<Pick<PlotView, "seriesRamp" | "yAxes" | "yAxisOf" | "statMarks">>,
  plotted: readonly number[],
): GraphFormat {
  const statLook = captureStatLook(view.statMarks);
  return {
    version: GRAPH_FORMAT_VERSION,
    xScale: view.xScale,
    yScale: view.yScale,
    y2Scale: view.y2Scale,
    xReversed: view.xReversed,
    xFmt: portableFmt(view.xFmt),
    yFmt: portableFmt(view.yFmt),
    y2Fmt: view.y2Fmt ? portableFmt(view.y2Fmt) : null,
    showGrid: view.showGrid,
    showAxisBox: view.showAxisBox,
    showLegend: view.showLegend,
    legendPos: view.legendPos,
    legendStatic: view.legendStatic,
    plotTemplate: view.plotTemplate,
    axisLabelStyles: portableTitleStyles(view.axisLabelStyles),
    series: plotted.map((ch) => {
      const style = portableStyle(view.seriesStyles[ch]);
      return style ? structuredClone(style) : null;
    }),
    seriesRamp: view.seriesRamp ? { ...view.seriesRamp } : null,
    ...captureMultiY(view, plotted),
    ...(statLook ? { statLook } : {}),
  };
}

/** The view patch that applies `format` to a graph whose plotted series are
 *  `plotted`. Series styles REPLACE the target's styles for those channels
 *  (a format paste is a restyle, not a merge); channels past the format's
 *  last position keep their current style. Nothing the format does not carry
 *  (bindings, limits, titles, decorations, axis breaks) is touched: `current`
 *  is the target's view, whose own axis breaks the pasted formats keep. */
export function graphFormatPatch(
  format: GraphFormat,
  plotted: readonly number[],
  currentStyles: Readonly<Record<number, SeriesStyle>>,
  current?: Pick<PlotView, "xFmt" | "yFmt" | "y2Fmt"> & Partial<Pick<PlotView, "yAxes" | "yAxisOf" | "y2Keys" | "statMarks">>,
): Partial<PlotView> {
  const seriesStyles: Record<number, SeriesStyle> = { ...currentStyles };
  plotted.forEach((ch, position) => {
    if (position >= format.series.length) return;
    const style = format.series[position];
    if (style) seriesStyles[ch] = structuredClone(style);
    else delete seriesStyles[ch];
  });
  return {
    xScale: format.xScale,
    yScale: format.yScale,
    y2Scale: format.y2Scale,
    xReversed: format.xReversed,
    xFmt: withBreaksOf(portableFmt(format.xFmt), current?.xFmt),
    yFmt: withBreaksOf(portableFmt(format.yFmt), current?.yFmt),
    // A format whose Y2 inherits Y's still leaves the target's own Y2 breaks
    // in place (on an own Y2 format carrying the inherited look).
    y2Fmt: format.y2Fmt || current?.y2Fmt?.breaks ? withBreaksOf(portableFmt(format.y2Fmt ?? format.yFmt), current?.y2Fmt) : null,
    showGrid: format.showGrid,
    showAxisBox: format.showAxisBox,
    showLegend: format.showLegend,
    legendPos: format.legendPos,
    legendStatic: format.legendStatic,
    plotTemplate: format.plotTemplate,
    axisLabelStyles: portableTitleStyles(format.axisLabelStyles),
    seriesStyles,
    ...(format.seriesRamp === undefined ? {} : { seriesRamp: format.seriesRamp ? { ...format.seriesRamp } : null }),
    ...multiYPatch(format, plotted, current ?? {}),
    ...statLookPatch(format.statLook, current ?? {}),
  };
}

const LEGEND_POSITIONS: readonly LegendPos[] = ["auto", "ne", "nw", "se", "sw"];

function isFmt(v: unknown): v is AxisFormat {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.mode === "string" && typeof o.digits === "number" && Number.isFinite(o.digits);
}

/** Validate an untrusted (localStorage / imported) format; null when it is
 *  not recognizably one. Field-level fallbacks keep a partly damaged record
 *  useful rather than dropping it. */
export function sanitizeGraphFormat(v: unknown): GraphFormat | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  // Any version up to this build's: the field-level fallbacks below read an older
  // format; a NEWER one (fields this build cannot know) is refused.
  if (typeof o.version !== "number" || !(o.version >= 1 && o.version <= GRAPH_FORMAT_VERSION) || !Array.isArray(o.series)) return null;
  const scale = (x: unknown): AxisScale => (isAxisScale(x) ? x : "linear");
  const bool = (x: unknown, d: boolean): boolean => (typeof x === "boolean" ? x : d);
  const fmt = (x: unknown): AxisFormat => (isFmt(x) ? sanitizeAxisExtras(x) : { mode: "auto", digits: 2 });
  return {
    version: GRAPH_FORMAT_VERSION,
    xScale: scale(o.xScale),
    yScale: scale(o.yScale),
    y2Scale: isAxisScale(o.y2Scale) ? o.y2Scale : null,
    xReversed: bool(o.xReversed, false),
    xFmt: fmt(o.xFmt),
    yFmt: fmt(o.yFmt),
    y2Fmt: isFmt(o.y2Fmt) ? sanitizeAxisExtras(o.y2Fmt) : null,
    showGrid: bool(o.showGrid, true),
    showAxisBox: bool(o.showAxisBox, true),
    showLegend: bool(o.showLegend, true),
    legendPos: LEGEND_POSITIONS.includes(o.legendPos as LegendPos) ? (o.legendPos as LegendPos) : "auto",
    legendStatic: bool(o.legendStatic, false),
    plotTemplate: typeof o.plotTemplate === "string" ? o.plotTemplate : "screen",
    axisLabelStyles: typeof o.axisLabelStyles === "object" && o.axisLabelStyles !== null
      ? portableTitleStyles(o.axisLabelStyles as PlotView["axisLabelStyles"])
      : {},
    series: o.series.map((s) => (typeof s === "object" && s !== null ? portableStyle(s as SeriesStyle) : null)),
    ...(o.seriesRamp === undefined ? {} : { seriesRamp: sanitizeSeriesRamp(o.seriesRamp) }),
    ...(o.extras === undefined ? {} : { extras: sanitizeExtras(o.extras) }),
    ...(sanitizeStatLook(o.statLook) ? { statLook: sanitizeStatLook(o.statLook) } : {}),
    ...sanitizeMultiY(o, isFmt),
  };
}

/** The interactive series style a publication (export-wire) style stands for
 *  -- how a graph template saved in the Publication preview, which carries
 *  only export styles, restyles a Stage graph. */
export function seriesStyleFromExport(style: ExportSeriesStyle | null): SeriesStyle | null {
  if (!style) return null;
  const out: SeriesStyle = {};
  if (typeof style.color === "string" && style.colorDerived !== true) out.color = style.color;
  if (typeof style.width === "number") out.width = style.width;
  if (style.line === "none") out.width = 0;
  else if (style.line) out.line = style.line;
  if (validDash(style.line, style.dash)) out.dash = style.dash;
  if (typeof style.marker === "boolean") out.marker = style.marker;
  if (typeof style.marker_size === "number") out.markerSize = style.marker_size;
  if (typeof style.marker_shape === "string") out.markerShape = style.marker_shape as SeriesStyle["markerShape"];
  copyLook(style, out, "in"); // item 55
  if (style.step) out.step = style.step;
  if (style.fill === "under") out.fill = "under";
  if (style.marker_fill) out.markerFill = style.marker_fill;
  // N5/N6: size-by is channel-bound (not restored); drop lines and the spline connect are.
  if (style.drop_lines) Object.assign(out, { dropLines: style.drop_lines }, dropFromWire(style));
  if (style.rug) Object.assign(out, { rug: style.rug, rugLength: style.rug_length, rugOpacity: style.rug_opacity });
  if (style.connect) out.connect = style.connect;
  // Sanitized on load (`sanitizeExportSeriesStyles`): only real values remain.
  const { error_cap: cap, error_width: width, error_color: color } = style;
  if (cap != null || width != null || color || style.error_band || style.error_box) out.errorBar = { cap, width, color, ...(style.error_band ? { band: true } : {}), ...(style.error_box ? { box: true } : {}) };
  if (style.marker_edge) out.markerEdge = style.marker_edge; // gap audit 4 G10
  if (style.marker_face) out.markerFillColor = style.marker_face;
  if (validAlpha(style.marker_alpha)) out.markerAlpha = style.marker_alpha;
  if (validEvery(style.marker_every)) out.markerEvery = style.marker_every;
  if (validText(style.marker_text)) Object.assign(out, { markerText: style.marker_text, ...(validTextSize(style.marker_text_size) ? { markerTextSize: style.marker_text_size } : {}) }); // item 24
  if (style.marker_text_from) out.markerTextFrom = style.marker_text_from; // item 24 (a bad value draws no text: `textSourceOf`)
  if (validLength(style.symbol_gap)) out.symbolGap = style.symbol_gap; // plan item 17
  if (validLength(style.double_line)) out.doubleLine = style.double_line;
  if (style.line_front === true) out.lineFront = true;
  if (validDoubleKind(style.double_kind)) out.doubleKind = style.double_kind;
  if (validLineAlpha(style.line_alpha)) out.lineAlpha = style.line_alpha;
  return Object.keys(out).length > 0 ? out : null;
}
