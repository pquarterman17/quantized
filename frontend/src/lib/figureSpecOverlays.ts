// The canvas' ANALYSIS overlays — a fit curve, an estimated baseline, peak
// markers — on the figure export.
//
// WHY. `lib/plotdata.composeDisplayPayload` splices the fit / baseline / peak
// overlays onto the drawn payload after the plotted channels, each with a
// legend entry ("fit", "baseline", "peaks"). The export request never carried
// them, so a Peak analyzer model fit, a peak-find result or a reflectivity fit
// exported as bare data (round-3 plot audit: an XRD pattern with 14 peak
// markers and a legend entry on screen, none of either in the SVG). The ROI
// differentiate preview (`derivOverlay`, a secondary-axis gadget preview) is
// deliberately NOT exported: it is a transient tool readout, not a result.
//
// HOW. Each overlay rides as one more dataset column + `y_keys` entry on a
// FLAT request — the same additive shape `excludedRowsExport.withExcludedGhosts`
// uses — so log axes, limits and legend placement treat it exactly like data.
// Its style mirrors `uplotSeries.buildSeriesDefs`: the palette slot at its
// DISPLAY position (after every plotted channel, and after the grey
// "(left out)" companions when those draw), the canvas line width and default
// trace for the two lines, and size-8 markers with no line for the peaks. Its
// values are scaled by the decade offset of the Y it is bound to (the first
// plotted channel's when unbound), as `Stage/usePlotPayloadLogOffsets` does,
// and are never waterfall-shifted.
// The Curve Fit's confidence/prediction band (`FitOverlay.band`) rides with its
// curve: each edge is one more column right after the fit, solid (confidence) or dotted (prediction) in the fit's
// own colour, and every LOWER edge is filled up to its upper edge (`fill:
// {vs}`, the renderer's `fill_between`) — what `uplotSeries` shades on screen.
// Without it the canvas showed a shaded band and the SVG/PDF a bare curve.
// Grouped, encoded, faceted and polar requests are returned unchanged: their
// rows are re-split server-side, so a row-aligned column has no place there.
// A per-series-X request (lib/figureSpecPerSeriesX) carries the blocks x n
// view rows; each overlay is placed into its bound X's block by
// lib/overlayPlacement -- the placement the canvas draws -- and the wire's X
// must match the view's X row for row, or nothing is appended (fail closed).
// Every decision here (the shown curves, the blocks, the offsets gate, the
// palette position) is read from `view`, which MUST be the very PlotView the
// spec was built from (lib/figureSpecStage.buildStageFigureSpec, the one
// builder Export, Copy and Send-to-report share); and the spec's
// own curve list must agree with it, or nothing is appended -- an overlay
// never rides a request that does not draw its curve (I2, lib/overlayPlacement).
// Imported only by lazily-loaded export modules.

import type { FigureSpec } from "./api/figures";
import { resolveToHex } from "./color";
import { traceSeriesStyles } from "./exportDefaultTrace";
import { lineWidthSeriesStyles } from "./exportLineWidth";
import { canvasLineWidth } from "./plotTemplates";
import type { ExportSeriesStyle } from "./publicationStyles";
import { curveXOn, overlayAffine } from "./curveOffsets";
import { topXPlan } from "./topXCurves";
import { exportLogOffsetsApply } from "./logOffsetWire";
import { effectiveChannels } from "./plotdata";
import type { PlotView } from "./plotview";
import { droppedRows, hiddenOnPlot } from "./rowstate";
import { seriesColor } from "./seriesStyleCycle";
import { overlayAxisFields } from "./figureOverlayAxes";
import { overlayLayout, placeOverlay, type OverlayLayout } from "./overlayPlacement";
import { ownRowsOn } from "./figureCurveRows";
import { windowOverlayInputs } from "./figureRowRange";
import { denseRows, exportDenseCurves } from "./figureDenseRows";
import type { DenseCurve } from "./fitDense";
import { FIT_SERIES_LABEL, specCanCarryOverlays } from "./overlaySpecShape";
import { fitLineWidth, traceWithFit } from "./fitOverlayStyle";
import { defaultMarkerSize } from "./markerDensity";
import { perSeriesXDataset } from "./perSeriesX";
import { shownCurves } from "./shownCurves";
import { peakOverlayEmpty } from "./peakOverlayEmpty";
import type { BaselineOverlay, Dataset, DefaultTrace, FitOverlay, OverlayBinding, PeakOverlay } from "./types";


/** The view fields the overlays are decided from: a slice of the SAME PlotView
 *  the spec was built from -- never re-assembled from two sources. */
export type OverlayView = Pick<
  PlotView,
  | "xKey" | "yKeys" | "seriesOrder" | "hiddenChannels" | "seriesStyles" | "waterfall"
  | "groupKey" | "facetKey" | "stackMode" | "polarMode" | "statMode" | "plotTemplate"
  | "waterfallDx" | "xScale" | "yScale" | "y2Scale" | "y2Keys" // a curve's own offset reads its axes (lib/curveOffsets.ts)
> & Partial<Pick<PlotView, "rowRange" | "xFmt" | "exchangeXY">>;

/** What is not view state: the analysis overlays (store state the canvas reads
 *  too) and the Preferences trace / line width the spec builder was handed. */
export interface OverlaySources {
  fitOverlay: FitOverlay | null;
  baselineOverlay: BaselineOverlay | null;
  peakOverlay: PeakOverlay | null;
  defaultLineWidth?: number;
  defaultTrace?: DefaultTrace;
}

/** The rows the overlays align to: `ds` itself, or on a per-series-X sheet the
 *  same blocks x n view the canvas and the request are built from. */
function overlayTarget(ds: Dataset, view: OverlayView): { target: Dataset; layout: OverlayLayout } {
  const shown = shownCurves(ds.data, view, ds.channelRoles);
  const v = perSeriesXDataset(ds, view.xKey, shown);
  return { target: v?.dataset ?? ds, layout: overlayLayout(ds, view.xKey, v?.blocks, shown) };
}

/** The request draws exactly the curves `view` shows: its source channels
 *  (ghost companions sit past them) less an explicit X-as-Y, which the canvas
 *  never draws. Anything else means the spec and the view disagree. */
function drawsShownCurves(keys: readonly number[], ds: Dataset, view: OverlayView, shown: readonly number[]): boolean {
  const listed = new Set(keys.filter((k) => k < ds.data.labels.length && k !== view.xKey));
  const drawn = new Set(shown); // as sets: a repeated channel is one curve
  return listed.size === drawn.size && [...drawn].every((c) => listed.has(c));
}

/** Same X, row for row (NaN = NaN): the wire really is `target`'s rows. */
function sameX(spec: FigureSpec, target: Dataset, rows: readonly number[]): boolean {
  const t = target.data.time;
  return rows.every((r, i) => {
    if (r < 0) return true;
    const a = spec.dataset.time[i];
    const b = t[r];
    return a === b || (Number.isNaN(Number(a)) && Number.isNaN(Number(b)));
  });
}

/** A peak fit's baseline: the canvas' dim ink (`--ink-dim-on-light`) as a hex, and its components' line width (the canvas' 1 px; a peak at 60 % opacity, as the canvas' band edges). */
const PART_GREY = "#5a5a60";
const PART_PX = 1;
/** Peak markers' size on the canvas (`uplotSeries`: `points.size: 8`). */
const PEAK_MARKER_PX = 8;
/** A fit-band edge's line width on the canvas (`uplotSeries`: `width: 1`). */
const BAND_EDGE_PX = 1;

/** Original row index of each wire row, or null when the wire rows cannot be
 *  matched to `ds` (then nothing is appended). Ghost rows map to -1. */
function wireRows(spec: FigureSpec, ds: Dataset, grey: boolean): number[] | null {
  const n = ds.data.time.length;
  const len = spec.dataset.time.length;
  const dropped = droppedRows(ds);
  const kept: number[] = [];
  for (let r = 0; r < n; r++) if (!dropped.has(r)) kept.push(r);
  if (dropped.size === 0) return len === n ? kept : null;
  if (len === kept.length) return kept;
  // `withExcludedGhosts` re-orders the rows as [...kept, ...lost]; `lost` leaves out the rows the Data filter hides on the plot.
  const ghosts = dropped.size - hiddenOnPlot(ds).size;
  if (grey && len === kept.length + ghosts) return [...kept, ...new Array<number>(ghosts).fill(-1)];
  return null;
}

/** Where greyed "(left out)" companions are drawn: `screen` on the canvas
 *  (they shift the overlays' palette slots), `wire` in this request (they
 *  re-order its rows — `withExcludedGhosts`). */
export interface OverlayGrey {
  screen: boolean;
  wire: boolean;
}

/** `spec` with the canvas' analysis overlays for `ds` appended as extra
 *  series, or `spec` itself when there are none it can carry. `view` is the
 *  PlotView `spec` was built from (see the module header). */
export function withAnalysisOverlays(
  spec: FigureSpec,
  ds: Dataset,
  view: OverlayView,
  sources: OverlaySources,
  grey: OverlayGrey = { screen: false, wire: false },
): FigureSpec {
  return placeAnalysisOverlays(spec, ds, view, sources, grey).spec;
}

/** The wire labels of the overlays the CANVAS draws for `ds` on `view`: this
 *  dataset's, placed by lib/overlayPlacement (a hidden bound curve, another X
 *  or another dataset's overlay is drawn nowhere, so is never "dropped"). */
export function drawnOverlayLabels(ds: Dataset, view: OverlayView, sources: OverlaySources): string[] {
  const all: [string, FitOverlay | null][] = [
    [FIT_SERIES_LABEL, sources.fitOverlay], ["baseline", sources.baselineOverlay], ["peaks", peakOverlayEmpty(sources.peakOverlay) ? null : sources.peakOverlay],
  ];
  const mine = all.filter(([, o]) => o?.datasetId === ds.id);
  if (!mine.length) return [];
  const { target, layout } = overlayTarget(ds, view);
  const n = target.data.time.length;
  return mine.flatMap(([label, o]) => ((placeOverlay(o, layout)?.y.length ?? 0) >= n ? [label] : []));
}

/** `withAnalysisOverlays`, plus `dropped`: the overlays the canvas draws that
 *  this figure does NOT carry (it fails closed when the spec and its view
 *  disagree) -- so Export / Copy can say so instead of dropping them silently. */
export function placeAnalysisOverlays(
  spec: FigureSpec,
  ds: Dataset,
  view: OverlayView,
  sources: OverlaySources,
  grey: OverlayGrey = { screen: false, wire: false },
): { spec: FigureSpec; dropped: string[] } {
  // A row window: the figure holds the window's rows (lib/figureRowRange.ts), so the overlays are cut to them, as the
  // screen hides an overlay outside the window. `ds` stays the whole sheet for what the SCREEN decides (its grey
  // companions, the palette positions); the cut copy answers what the wire holds.
  const windowed = ownRowsOn(view.seriesStyles) ? null : windowOverlayInputs(view.rowRange, ds, sources); // curves with rows of their own: nothing was cut (lib/figureCurveRows.ts)
  const out = windowed ? appendOverlays(spec, windowed.ds, view, windowed.sources, grey, ds) : appendOverlays(spec, ds, view, sources, grey);
  if (out === spec) return { spec, dropped: drawnOverlayLabels(ds, view, sources) };
  const carried = new Set(out.dataset.labels.slice(spec.dataset.labels.length));
  return { spec: out, dropped: drawnOverlayLabels(ds, view, sources).filter((label) => !carried.has(label)) };
}

function appendOverlays(
  spec: FigureSpec,
  ds: Dataset,
  view: OverlayView,
  sources: OverlaySources,
  grey: OverlayGrey,
  screenDs: Dataset = ds,
): FigureSpec {
  if (!specCanCarryOverlays(spec)) return spec;
  const keys = spec.y_keys;
  if (!keys?.length || keys.some((k) => typeof k !== "number")) return spec;
  const mine = (o: { datasetId: string } | null) => o?.datasetId === ds.id;
  if (!mine(sources.fitOverlay) && !mine(sources.baselineOverlay) && !(mine(sources.peakOverlay) && !peakOverlayEmpty(sources.peakOverlay))) return spec; // none to place
  const { target, layout } = overlayTarget(ds, view);
  if (!drawsShownCurves(keys as number[], ds, view, layout.shown)) return spec; // fail closed
  const n = target.data.time.length;
  const candidates: [string, FitOverlay | null | undefined, boolean][] = [
    [FIT_SERIES_LABEL, placeOverlay(sources.fitOverlay, layout), false],
    // A lean preview (its display column) is never exported: it reports as
    // dropped (drawnOverlayLabels still lists it) unless upgraded first.
    ["baseline", sources.baselineOverlay?.lean ? null : placeOverlay(sources.baselineOverlay, layout), false],
    ["peaks", peakOverlayEmpty(sources.peakOverlay) ? null : placeOverlay(sources.peakOverlay, layout), true],
  ];
  // `band` is `PlotSeriesSpec.band`: how many series back the edge's curve is
  // (0 = not a band edge); an odd value is a lower edge.
  // The bound Y's offset: the canvas' rule (lib/logOffset.overlayDecadesFromStyles),
  // read from the series styles by CHANNEL. Whether offsets apply at all is the
  // SAME predicate `logOffsetWire` asked for this spec (`exportLogOffsetsApply`,
  // same view, the spec's `group_col`), NOT the presence of
  // `spec.log_offsets` (omitted when no LISTED channel is offset).
  const offsetsApply = exportLogOffsetsApply(view, null); // group_col: null (a grouped spec returned above)
  if (offsetsApply && curveXOn({ ...view, topAff: view.xFmt ? topXPlan({ exchangeXY: false, ...view, xFmt: view.xFmt }).aff : null }, layout.shown)) return spec; // a curve with an X part: the canvas draws no analysis curves either
  const affFor = (o: { binding?: OverlayBinding | null }): [number, number] =>
    offsetsApply ? overlayAffine(o.binding, view, layout.shown, []) : [1, 0];
  type Present = { of?: number; label: string; legend: string; y: (number | null)[]; points: boolean; band: number; fit: boolean; aff: [number, number]; part?: { back: number; base: boolean }; dense?: DenseCurve };
  const present = candidates.flatMap<Present>(([label, o, points]) => {
    if (!o || o.y.length < n) return []; // placement already dropped another dataset's
    const edges = (o.band ?? []).every((e) => e.y.length >= n) ? (o.band ?? []) : [];
    // The fit's smooth curve (lib/fitDense.ts): its columns ride on appended grid rows (lib/figureDenseRows.ts), and only on a flat view.
    const dn = label === FIT_SERIES_LABEL && target === ds ? exportDenseCurves(o, ds, view.xKey, edges.length) : null;
    return [
      { of: o.binding?.yKey, label, legend: label === FIT_SERIES_LABEL && o.name ? o.name : label, y: o.y, points, band: 0, fit: label === FIT_SERIES_LABEL && !!o.curveFit, aff: affFor(o), ...(dn && { dense: dn.get(-1) }) },
      ...edges.map((e, k) => ({
        of: o.binding?.yKey, label: e.label, legend: e.legend ?? e.label, y: e.y, points: false, band: e.part ? 0 : k + 1, fit: false, aff: affFor(o), ...(dn && { dense: dn.get(k) }),
        ...(e.part ? { part: { back: k + 1, base: e.part === "base" } } : {}), // a peak fit's component curve (lib/fitBandOverlay.ts)
      })),
    ];
  });
  if (present.length === 0) return spec;
  const rows = wireRows(spec, target, grey.wire);
  if (!rows || (target !== ds && !sameX(spec, target, rows))) return spec; // a view: its X, row for row

  const width = spec.dataset.labels.length;
  const dataValues = spec.dataset.values.map((row, i) => [
    ...row.slice(0, width),
    ...present.map((o) => {
      const v = rows[i] < 0 || o.dense ? null : o.y[rows[i]]; // a smooth curve has no value on the data rows
      return v == null || !Number.isFinite(v) ? Number.NaN : v * o.aff[0] + o.aff[1];
    }),
  ]);
  const head = present.find((o) => o.label === FIT_SERIES_LABEL && o.band === 0 && !o.part)?.dense;
  const grid = head && denseRows(width, present.map((o) => o.dense), present.map((o) => o.aff), typeof view.xKey === "number" ? view.xKey : null, head);
  const values = grid ? [...dataValues, ...grid.values] : dataValues;
  // The canvas colours each display series by its position: channels, then
  // their grey companions when any row is greyed, then the overlays. The channel
  // count is the canvas' plotted list (`usePlotPayload.fetchChannels`), hidden ones included.
  const canvasSeries = effectiveChannels(ds.data, view.yKeys, view.xKey, ds.channelRoles, view.seriesOrder).length;
  const before = canvasSeries * (grey.screen && droppedRows(screenDs).size > hiddenOnPlot(screenDs).size ? 2 : 1);
  const lineKeys = present.map((_p, i) => width + i);
  const baseAt = present.findIndex((o) => o.part?.base); // a peak is shaded down to its fit's baseline, as the canvas does
  const base: ExportSeriesStyle[] = present.map(({ legend, points, band, part }, i) => {
    // A band edge or a peak curve takes its curve's colour (the canvas does the same), though
    // it still occupies its own display position for whatever follows it.
    const color = part?.base ? PART_GREY : resolveToHex(seriesColor(before + i - band - (part?.back ?? 0)));
    return {
      ...(color ? { color } : {}),
      ...(part ? { line: part.base ? ("dotted" as const) : ("solid" as const), width: PART_PX, ...(part.base ? {} : { line_alpha: 0.6, ...(baseAt >= 0 ? { fill: { vs: width + baseAt } } : {}) }) } : {}),
      // "" = no legend entry (a band's upper edge): matplotlib drops it.
      legend,
      ...(points ? { line: "none" as const, marker: true, marker_size: PEAK_MARKER_PX } : {}),
      ...(band ? { line: (band >= 3 ? "dotted" : "solid") as "solid" | "dotted", width: BAND_EDGE_PX, ...(band % 2 ? { fill: { vs: width + i + 1 }, fill_alpha: band > 2 ? 0.1 : 0.2 } : {}) } : {}),
    };
  });
  // The two LINES take the canvas' default trace and line width, as an
  // unstyled channel does; the markers and band edges are fully specified.
  const traced = traceSeriesStyles(base, lineKeys, sources.defaultTrace, {}) ?? base;
  const widened =
    lineWidthSeriesStyles(traced, lineKeys, canvasLineWidth(view.plotTemplate, sources.defaultLineWidth)) ?? traced;
  // The fit is a thinner DASHED line whatever the default trace (lib/fitOverlayStyle: the canvas' rule).
  const fitWidth = fitLineWidth(canvasLineWidth(view.plotTemplate, sources.defaultLineWidth));
  const styles = widened.map((st, i) =>
    present[i].fit ? { ...base[i], line: "dashed" as const, width: fitWidth }
      : present[i].points || present[i].band || present[i].part ? base[i] : st);
  // ... and while it is shown, data without a style of its own gets markers, as on the canvas.
  const own = spec.series_styles ?? keys.map(() => null);
  const dataStyles = traceWithFit(sources.defaultTrace, present.some((o) => o.fit), spec.dataset.values.length) !== sources.defaultTrace
    ? traceSeriesStyles(own, keys, "Line + markers", view.seriesStyles, defaultMarkerSize(spec.dataset.values.length)) ?? own
    : own;
  const pad = <T>(list: T[] | undefined, v: T): T[] | undefined => (list ? [...list, ...present.map(() => v)] : undefined);
  return {
    ...spec,
    dataset: {
      ...spec.dataset,
      ...(grid ? { time: [...spec.dataset.time, ...grid.time] } : {}),
      values,
      labels: [...spec.dataset.labels, ...present.map((o) => o.label)],
      units: [...spec.dataset.units, ...present.map(() => "")],
    },
    y_keys: [...keys, ...lineKeys],
    ...overlayAxisFields(spec, lineKeys, present.map((o) => o.of)), // a right-axis curve's fit is drawn on that axis
    series_styles: [...dataStyles, ...styles],
    // Lane K: the overlays never feed the automatic Y title (the canvas titles
    // its axis from the plotted channels alone).
    analysis_overlays: [...(spec.analysis_overlays ?? keys.map(() => false)), ...present.map(() => true)],
    ...(spec.error_spans ? { error_spans: pad(spec.error_spans, null) } : {}),
    ...(spec.waterfall_offsets ? { waterfall_offsets: pad(spec.waterfall_offsets, 0) } : {}),
    ...(spec.waterfall_x_offsets ? { waterfall_x_offsets: pad(spec.waterfall_x_offsets, 0) } : {}),
    ...(spec.log_offsets ? { log_offsets: pad(spec.log_offsets, 0) } : {}),
    ...(spec.waterfall_slots ? { waterfall_slots: pad(spec.waterfall_slots, 0) } : {}), // an overlay is not part of a stack
  };
}
