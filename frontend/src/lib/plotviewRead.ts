// A persisted plot view, read back field by field (moved verbatim from lib/plotview.ts, bundle diet slice 42): only the
// workspace reader and the figure-document sanitizer call it, both loaded on demand, so it must be imported by this path.

import { readChartView } from "./chartView";
import { sanitizePanelViews } from "./panelViewsSanitize";
import { PANEL_FITS, type PanelFit } from "./panelFit";
import { sanitizePageSetup } from "./pagesetup";
import { boolViewFields, sanitizeLegendSize, sanitizeRegionShades, sanitizeStatMarksByMode, sanitizeStatPicks, uniqueIds } from "./plotviewSanitize";
import { axisScaleOrDefault, y2ScaleOrDefault } from "./plotviewAxis";
import { frameOf } from "./panelFrame";
import { LEGEND_POS, fontStyleOrNull, isRange, legendFrameXYOrNull, legendPlaceOrNull, sanitizeAnnotations, sanitizeRefLines, sanitizeShapes } from "./plotviewDecor";
import { axisLabelOffsetsOrDefault, axisLabelStylesOrDefault, sanitizeInset } from "./plotviewDecorRead";
import type { LegendLook } from "./legendLookRead";
import type { MoreLegend } from "./moreLegends";
import { sanitizeRowRange } from "./rowRangeSanitize";
import type { RowRange } from "./rowRange";
import type { ParkedAxes } from "./statAxisFields";
import { isString, keyedRecord } from "./sanitizeRecord";
import { sanitizePlotOverlays } from "./plotOverlaysRead";
import { sanitizePointLabels } from "./pointLabels";
import { sanitizeSeriesRamp } from "./seriesRampRead";
import { sanitizeHalfLim } from "./axisLimRead";
import type { AxisFormat, SeriesStyle, TickMode } from "./types";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { sanitizeYAxes, sanitizeYAxisOf } from "./multiYRead";
import { defaultPlotView, num, strOrDefault, type LegendPos, type PlotView } from "./plotview";

const VALID_TICK_MODES: readonly TickMode[] = ["auto", "fixed", "sci", "eng", "date", "time", "datetime", "clock"];

/** A saved legend look, kept as an object and read key by key WHEN USED (`readLegendLook`, in the marks chunk: every legend that draws a
 *  look, and the export wire, start that load; this module is also the .dwk worker's, which must not import the loader). */
const legendLookOrUndefined = (v: unknown): LegendLook | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as LegendLook) : undefined);

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function isAxisFormat(v: unknown): v is AxisFormat {
  if (typeof v !== "object" || v === null) return false;
  const candidate = v as { mode?: unknown; digits?: unknown };
  return typeof candidate.mode === "string"
    && (VALID_TICK_MODES as readonly string[]).includes(candidate.mode)
    && typeof candidate.digits === "number"
    && Number.isFinite(candidate.digits);
}

/** Validate a persisted view (or drop back to `defaultPlotView()` field by
 *  field) — the same per-field-fallback discipline as `loadPrefs`/
 *  `sanitizeFigureDocs`. Never throws on malformed input. */
export function sanitizePlotView(v: unknown): PlotView {
  const fb = defaultPlotView();
  if (typeof v !== "object" || v === null) return fb;
  const o = v as Record<string, unknown>;
  return {
    yScale: axisScaleOrDefault(o.yScale, o.yLog, fb.yScale),
    xScale: axisScaleOrDefault(o.xScale, o.xLog, fb.xScale),
    ...boolViewFields(o, fb),
    statMarks: sanitizeStatMarksByMode(o.statMarks), statPicks: sanitizeStatPicks(o.statPicks),
    legendPos: LEGEND_POS.includes(o.legendPos as LegendPos) ? (o.legendPos as LegendPos) : fb.legendPos,
    legendXY: legendPlaceOrNull(o.legendXY),
    legendSize: sanitizeLegendSize(o.legendSize),
    // Same fraction shape + clamp-not-drop convention as `legendXY` (decode #52).
    legendFrameXY: legendFrameXYOrNull(o.legendFrameXY),
    legendTitle: typeof o.legendTitle === "string" ? o.legendTitle : null,
    // Graph layers: every reader validates each in full (lib/graphLayers.sanitizeLayers).
    inset: sanitizeInset(o.inset), layers: Array.isArray(o.layers) ? o.layers : [],
    axisLabelOffsets: axisLabelOffsetsOrDefault(o.axisLabelOffsets),
    axisLabelStyles: axisLabelStylesOrDefault(o.axisLabelStyles),
    legendFont: fontStyleOrNull(o.legendFont), legendLook: legendLookOrUndefined(o.legendLook), moreLegends: Array.isArray(o.moreLegends) ? (o.moreLegends as MoreLegend[]) : undefined, titleFont: fontStyleOrNull(o.titleFont),
    plotTemplate: strOrDefault(o.plotTemplate, fb.plotTemplate),
    xLim: sanitizeHalfLim(o.xLim), yLim: sanitizeHalfLim(o.yLim), // half-open survives reopen
    xStep: numOrNull(o.xStep),
    yStep: numOrNull(o.yStep),
    xFmt: isAxisFormat(o.xFmt) ? sanitizeAxisExtras(o.xFmt) : fb.xFmt, // #6 extras validated
    yFmt: isAxisFormat(o.yFmt) ? sanitizeAxisExtras(o.yFmt) : fb.yFmt,
    y2Fmt: isAxisFormat(o.y2Fmt) ? sanitizeAxisExtras(o.y2Fmt) : fb.y2Fmt,
    plotTitle: strOrDefault(o.plotTitle, fb.plotTitle),
    xAxisLabel: strOrDefault(o.xAxisLabel, fb.xAxisLabel),
    yAxisLabel: strOrDefault(o.yAxisLabel, fb.yAxisLabel),
    xKey: numOrNull(o.xKey),
    yKeys: Array.isArray(o.yKeys) ? o.yKeys.filter((n): n is number => typeof n === "number") : null,
    groupKey: numOrNull(o.groupKey),
    facetKey: numOrNull(o.facetKey),
    y2Keys: Array.isArray(o.y2Keys) ? o.y2Keys.filter((n): n is number => typeof n === "number") : null,
    y2Lim: isRange(o.y2Lim) ? o.y2Lim : null,
    y2Scale: y2ScaleOrDefault(o.y2Scale, o.y2Log),
    y2Step: numOrNull(o.y2Step),
    y2AxisLabel: strOrDefault(o.y2AxisLabel, fb.y2AxisLabel),
    yAxes: sanitizeYAxes(o.yAxes, isAxisFormat), yAxisOf: sanitizeYAxisOf(o.yAxisOf), // an orphan is kept, drawn on Y1 + reported
    refLines: uniqueIds(sanitizeRefLines(o.refLines)),
    annotations: uniqueIds(sanitizeAnnotations(o.annotations)),
    regionShades: uniqueIds(sanitizeRegionShades(o.regionShades)),
    shapes: uniqueIds(sanitizeShapes(o.shapes)),
    seriesStyles:
      typeof o.seriesStyles === "object" && o.seriesStyles !== null
        ? (o.seriesStyles as Record<number, SeriesStyle>) // symbol values: `graphLayersSanitize.withValidLayers` (.dwk)
        : {},
    seriesRamp: sanitizeSeriesRamp(o.seriesRamp), overlays: sanitizePlotOverlays(o.overlays), pointLabels: sanitizePointLabels(o.pointLabels), // additive: an older .dwk has none -> null
    // Values VALIDATED, not cast — see `lib/sanitizeRecord.ts` (BUG-014 r4).
    seriesLabels: keyedRecord<string, number>(o.seriesLabels, isString),
    errKeys:
      typeof o.errKeys === "object" && o.errKeys !== null ? (o.errKeys as Record<number, number>) : {},
    seriesOrder: Array.isArray(o.seriesOrder) ? o.seriesOrder.filter((n): n is number => typeof n === "number") : null,
    hiddenChannels: Array.isArray(o.hiddenChannels)
      ? o.hiddenChannels.filter((n): n is number => typeof n === "number")
      : [],
    waterfall: num(o.waterfall, fb.waterfall),
    waterfallDx: num(o.waterfallDx, fb.waterfallDx), // additive: an older .dwk has none -> 0
    waterfallFill: o.waterfallFill === true || undefined,
    plotFrame: frameOf(o.plotFrame),
    panelRowRanges: typeof o.panelRowRanges === "object" && o.panelRowRanges !== null ? (o.panelRowRanges as Record<string, RowRange>) : undefined, // each entry validated where it is read (lib/panelRowRanges)
    chart: readChartView(o.chart),
    panelViews: sanitizePanelViews(o.panelViews),
    polar: typeof o.polar === "object" && o.polar !== null && !Array.isArray(o.polar) ? (o.polar as PlotView["polar"]) : undefined,
    pie: typeof o.pie === "object" && o.pie !== null && !Array.isArray(o.pie) ? (o.pie as PlotView["pie"]) : undefined,
    rowRange: sanitizeRowRange(o.rowRange), // additive: none -> every row
    axesParked: o.axesParked as ParkedAxes | undefined, // validated where it is read (lib/statAxisFields.sanitizeParked)
    // Unknown/absent (a pre-#54 .dwk) -> "frames", the PR #47 letterbox default.
    panelFit: PANEL_FITS.includes(o.panelFit as PanelFit) ? (o.panelFit as PanelFit) : fb.panelFit,
    // null (absent = today's no-page behaviour) or a clamped page model.
    pageSetup: sanitizePageSetup(o.pageSetup),
  };
}
