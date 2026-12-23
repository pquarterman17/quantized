// The per-series half of `buildOpts` (lib/uplotOpts.ts): uPlot's `series`
// array and the fill-between `bands`, from the payload and the per-series
// style args. Moved here verbatim so PlotViewport can re-resolve a LIVE
// instance's paint (colour, width, dash, fill colour, visibility) through the
// very code a rebuild runs, instead of tearing uPlot down for a display-only
// edit (docs/performance_envelope.md; see lib/uplotLivePaint.ts).

import type uPlot from "uplot";

import { resolveDrawColor } from "./contrastColor";
import { defaultMarkerSize } from "./markerDensity";
import { FIT_DASH, fitLineWidth, isFitSeries, traceWithFit } from "./fitOverlayStyle";
import { lineStyleSpec } from "./lineStyleSanitize";
import { logGaps } from "./logGaps";
import { seriesPoints, seriesTrace } from "./markers";
import type { PlotPayload } from "./plotdata";
import { offAutoscale } from "./overlayAutoscale";
import { DASH, resolveSeriesStyle, seriesColor } from "./seriesStyleCycle";
import { BAR_PATHS, FLOAT_LOW_PATHS, barPaths } from "./uplotBars";
import type { StepSeries } from "./uplotStepShape";
import { floatIsLow, floatLowColumn, stackedAreaPaths, stackedBelow, stackSignedOf } from "./uplotStack";
import { ensureMarks, marks, marksPending, usesMarks } from "./marksLoader";
import { regionDecor } from "./regionDecorLoader";
import { resolveFillBands, seriesFillProps, translucent } from "./uplotFill";
import type { ErrorBarPaint } from "./uplotErrorRange";
import type { BuildOptsArgs } from "./uplotOpts";
import { yScaleKey } from "./multiYModel";

/** The per-series style inputs `buildSeriesDefs` reads (all of them). */
export type SeriesDefArgs = Pick<
  BuildOptsArgs,
  | "seriesStyles"
  | "seriesCycle"
  | "hidden"
  | "colorByColumns"
  | "defaultTrace"
  | "baseLineWidth"
  | "plotted"
  | "steppedPaths"
  | "steppedPathsPre"
  | "steppedPathsMid"
  | "linearPaths"
  | "pointsPaths"
>;

/** The resolved plot colours a series' paint is derived from (the window's
 *  effective background, item 18 — see `resolvePlotBg`). */
export interface SeriesColors {
  accentColor: string;
  inkColor: string;
  inkDimColor: string;
  isDarkBg: boolean;
}

/** On-screen stroke width: a drawn line (width > 0) is at least ONE device
 *  pixel wide (uPlot widths are CSS px, so `1/devicePixelRatio`). Screen only:
 *  the export keeps its own widths ("screen px read as pt", exportStyles.ts),
 *  and a width of 0 (no line) stays 0. */
export function screenStrokeWidth(width: number, dpr?: number): number {
  if (!(width > 0)) return width;
  const ratio = dpr ?? (typeof window !== "undefined" ? window.devicePixelRatio : 1); // own-document: main-only (build-time floor of a line width: one device pixel of the main window; sub-pixel widths only)
  return Math.max(width, 1 / (ratio > 0 ? ratio : 1));
}

/** uPlot `series` (index 0 = x) and `bands` for `payload`. `labels[i]` is
 *  display series `i`'s resolved legend label (undefined leaves it unset). */
export function buildSeriesDefs(
  payload: PlotPayload,
  args: SeriesDefArgs,
  labels: readonly (string | undefined)[],
  xAscending: boolean,
  colors: SeriesColors,
): { series: uPlot.Series[]; bands: uPlot.Band[] } {
  const { seriesStyles } = args;
  ensureMarks(seriesStyles);
  const { accentColor, inkColor, inkDimColor, isDarkBg } = colors;
  // Non-monotonic x: wrap a path builder so it ignores uPlot's (collapsed)
  // index window and draws the full acquisition order. See `linearPaths` docs.
  // uPlot min/max-decimates a run of >= 4 points per pixel assuming ascending
  // x, collapsing a dense descending spectrum to one vertical line: draw in
  // runs short enough to stay exact, joined end to end. `bbox.width` is device
  // px rounded to a HALF pixel (x.5 at a 125 %/150 % display), so the run is
  // floored to a whole row count: a fractional run start reads undefined rows,
  // uPlot's non-null scan answers -1 and the run sweeps from row 0, decimated.
  // Gaps: uPlot breaks a line by CLIPPING the x interval a null run spans,
  // which assumes ascending x — on a loop it cut holes into whatever curve
  // crossed that interval (an overlay's block rows are all nulls). A loop
  // breaks the line by not drawing across a null (or a value a log axis cannot
  // place) and keeps no clip.
  // `own` (the linear builder): once the region-decor startup chunk has landed,
  // lib/uplotLoopLine.ts builds the stroke over the same runs, with a bounded
  // raster cost (its header), and the builder gives only the first run's fill
  // and band. Before that, every run is the builder's, as it always was.
  const fullLine = (b: uPlot.Series.PathBuilder, own = false): uPlot.Series.PathBuilder =>
    (u, sidx) => {
      const ys = u.data[sidx] as readonly (number | null | undefined)[];
      const last = u.data[0].length - 1;
      const run = Math.max(1, Math.ceil(u.bbox.width * 4) - 1); // whole rows, < 4 per pixel
      const log = (u.scales?.[u.series?.[sidx]?.scale ?? "y"]?.distr as number | undefined) === 3;
      const xs = u.data[0]; // a row with no x draws nothing (uPlot would place a null x at 0)
      const drawable = (i: number) => { const y = ys[i]; return Number.isFinite(y) && Number.isFinite(xs[i] as number) && !(log && (y as number) <= 0); };
      const ll = own ? regionDecor() : null;
      const ink = ll?.loopInk(u);
      let out: uPlot.Series.Paths | null = null;
      for (let s = 0; s <= last; s++) {
        if (!drawable(s)) continue;
        let e = s;
        while (e < last && drawable(e + 1)) e++;
        for (let i = s; ; i += run) {
          const i1 = Math.min(e, i + run);
          if (ink) ll!.strokeRows(u, sidx, i, i1, ink);
          const p: uPlot.Series.Paths | null = ink && out ? null : b(u, sidx, i, i1);
          if (p && out) (out.stroke as Path2D).addPath(p.stroke as Path2D);
          else if (p) out = { ...p, clip: null };
          if (i + run >= e) break;
        }
        s = e;
      }
      return !out ? b(u, sidx, 0, last) : ink ? ll!.finishLoop(out, ink, u, sidx) : out;
    };
  // Every window-honouring builder (bars, stacks, steps) gets the same treatment on an unsorted x: uPlot's own
  // index window is a binary search that assumes ascending x, so a zoom dropped the points in view (the bars of
  // an NMR stick plot vanished under a box zoom). Tiled in `fullLine`'s runs, a short column is one run.
  const rows = (b?: uPlot.Series.PathBuilder) => (xAscending || !b ? b : fullLine(b));
  /** Point-marker config for one series: the unsorted-x fix and the edge clip (lib/uplotPointClip.ts, in the
   *  region-decor chunk for the eager budget; a plot built before it lands is rebuilt when it settles). */
  const loopPoints = (p: uPlot.Series.Points): uPlot.Series.Points => regionDecor()?.loopPoints(p, xAscending, args.pointsPaths) ?? p;

  // Resolved stroke per display series, populated during the series build
  // below — captured here (rather than recomputed) so the post-loop band
  // resolution (`resolveFillBands`) can derive a band's fill colour from the
  // EXACT stroke its "from" series draws with, including the literal-colour
  // contrast substitution above.
  const strokes: string[] = [];
  // The data's default trace while the Curve Fit's curve is shown (markers, row-capped).
  const dataTrace = traceWithFit(args.defaultTrace ?? "Line", payload.series.some(isFitSeries), payload.data[0].length) ?? "Line";
  // ... and the DEFAULT marker size shrinks with the row count (lib/markerDensity.ts, the export's rule); a size the series sets is untouched.
  const dataMarker = defaultMarkerSize(payload.data[0].length);
  const seriesArr: uPlot.Series[] = [
    // x series: declare its sort order so uPlot autoscales correctly. Ascending
    // (the common case: temperature/2θ/time) keeps the fast endpoint path;
    // non-monotonic x (hysteresis loops, swept-back scans) must scan all points.
    { sorted: xAscending ? 1 : 0 },
    ...payload.series.map((s, i) => {
      // The EFFECTIVE style: this series' own, plus P3.3's auto dash/glyph at
      // this series' DISPLAY POSITION — but only for a caller that opted in by
      // passing `seriesCycle` (the identity function otherwise, returning the
      // caller's own reference). The SAME resolver, at the SAME position,
      // `lib/exportStyles.ts` calls — see `seriesStyleCycle.ts`'s header.
      const style = resolveSeriesStyle(seriesStyles?.[i], i, args.seriesCycle ?? null);
      // Literal per-series overrides (e.g. an Origin-imported figure's
      // saved line colour) are checked for contrast against THIS window's
      // effective background and swapped for the ink token when they'd be
      // invisible (a literal black stroke on our dark canvas, or literal
      // white on a "light" override) — never mutates the stored style, so
      // a theme/background switch re-resolves live. Default palette
      // colours (`--series-N`) pass through unchanged (already
      // theme-designed for contrast; see `resolveDrawColor`'s doc).
      const stroke = resolveDrawColor(seriesColor(i, style), isDarkBg, inkColor, style?.width ?? args.baseLineWidth ?? 1.5);
      strokes[i] = stroke;
      const label = labels[i];
      const scale = yScaleKey(s.axis); // y, y2, y3 ... (lib/multiY.ts)
      const show = !args.hidden?.[i]; // interactive legend visibility
      // Selected companion (#50 brush): accent, filled larger markers, no line.
      if (s.selected) {
        // The fill goes on the POINTS: a series fill shades the area under them.
        return { label, scale, stroke: accentColor, width: 0, points: loopPoints({ show: true, size: 7, fill: accentColor }), show };
      }
      // Muted "excluded" companion (grey mode): faint hollow markers, no line.
      if (s.muted) {
        return { label, scale, stroke: inkDimColor, width: 0, points: loopPoints({ show: true, size: 5 }), show };
      }
      // Fit band edge: faint dashes in its curve's colour (shaded below). A joint peak fit's peak (lib/peakComponents.ts) is the
      // same faint line, solid, in ITS fit's colour (told apart from the dashed composite); its baseline is dotted dim ink.
      if (s.band || s.part) {
        const base = s.partBase, c = (strokes[i] = base ? inkDimColor : strokes[i - (s.band || s.part!)]!);
        return { label, scale, stroke: base ? c : translucent(c, 60), width: 1, dash: base || s.band! > 2 ? [1, 3] : undefined, points: { show: false }, show }; // the confidence band's edges (1, 2) are solid, the prediction band's (3, 4) dotted: told apart, as the export draws them
      }
      // Peak markers: points only, no connecting line.
      if (s.kind === "points") {
        // The fill goes on the POINTS: a series fill shades the area under them, and on an axis that runs high to low
        // (an infrared spectrum's wavenumber) that joined the markers into one polygon.
        return { label, scale, stroke, width: 0, points: loopPoints({ show: true, size: 8, fill: stroke }), show };
      }
      // Colour-mapped scatter (MAIN #14): `colorScatterPlugin` (registered
      // above whenever `args.colorByColumns` is non-empty) draws every point
      // for this column itself, keyed to the z channel — so the native line
      // AND points are hidden entirely here to avoid double-drawing. No fill
      // (a fill-under/between a colour-mapped point cloud isn't meaningful).
      const cbSpec = args.colorByColumns?.get(i + 1);
      // Error-bar styling (gap audit 2 #6) rides on the series, where the error plugins
      // read it (`uplotErrorDraw.styleErrorDraw`); a colour is contrast-checked like the
      // stroke. Resolved BEFORE the early return below, so a colour-mapped or pending
      // series keeps its band (gap audit 4 review L4). A change rebuilds.
      const eb = style?.errorBar;
      const qzErr: ErrorBarPaint | undefined = eb && { ...eb, color: eb.color && resolveDrawColor(seriesColor(i, { color: eb.color }), isDarkBg, inkColor) };
      // A spline / size-by / drop-line series is hidden until its module has loaded: never a
      // straight stand-in that later jumps, nor default-size dots (see marksLoader).
      if ((cbSpec && !cbSpec.flat) || (usesMarks(style) && marksPending())) {
        return { label, scale, stroke, width: 0, points: { show: false }, show, ...(qzErr && { qzErr }) } as uPlot.Series;
      }
      // Default trace shape (Preferences) when the series has no explicit style:
      // Scatter = markers, no line; Line + markers = both; Step = stepped line.
      // A fit curve nobody styled is a thinner dashed LINE, and data nobody styled gets markers
      // while a fit is shown, so the fit cannot hide it (lib/fitOverlayStyle.ts; the export agrees).
      const fitCurve = isFitSeries(s) && !seriesStyles?.[i];
      const previewCurve = !!s.preview && !seriesStyles?.[i]; // dotted thin line, whatever the default trace
      const trace = seriesTrace(style, fitCurve || previewCurve ? "Line" : s.overlay ? (args.defaultTrace ?? "Line") : dataTrace); // an explicit style opts out
      const lineW = style?.width ?? (trace === "Scatter" ? 0 : (args.baseLineWidth ?? 1.5));
      const width = screenStrokeWidth(fitCurve || previewCurve ? fitLineWidth(lineW) : lineW);
      const dash = previewCurve ? DASH.dotted : fitCurve ? FIT_DASH : style?.line ? ((style.dash !== "origin" && DASH[style.line]) || marks()?.dashOf(style, lineW)) : undefined;
      // Markers: glyph + size for an explicit `marker` style, or the plain 5px
      // circle of the Scatter / Line + markers default trace —
      // `markers.seriesPoints` owns that decision now, and its doc records why
      // the two branches must NOT be merged (the export emits a marker only for
      // an explicit `marker`).
      // Gap audit 4 G10's symbol details ride the marks chunk (lib/symbolDetails.ts): a
      // series that sets one is hidden above until it lands. Colours contrast-checked like the stroke.
      const shaped = marks()?.symbolPoints(seriesPoints(style, trace, stroke, dataMarker), style, stroke,
        (c) => resolveDrawColor(seriesColor(i, { color: c }), isDarkBg, inkColor)) ?? seriesPoints(style, trace, stroke, dataMarker);
      // A line draws nothing for an ISOLATED point (a one-row file came up blank): where the style
      // chose no markers, mark just those points (the plain 5 px circle of the default Scatter trace; uPlot paints it in
      // the series colour, and no stroke/fill is set so a hidden marker stays "no marker" to the style readers).
      const points: uPlot.Series.Points = !shaped.show && !style?.bars && !("qzPaint" in shaped) ? { show: false, size: 5, filter: isolatedPoints } : shaped;
      // Fill-under (MAIN #13): uPlot's native `series.fill`/`fillTo`, derived
      // from this series' own resolved stroke. `{vs}` band fills are NOT a
      // per-series prop — see `resolveFillBands` below (opts.bands).
      // A log axis breaks the line at values it cannot place (lib/logGaps.ts).
      const def: uPlot.Series & { qzErr?: ErrorBarPaint } = {
        label, scale, stroke, width, dash, points: loopPoints(points), show,
        ...seriesFillProps(style?.fill, stroke),
        ...(xAscending ? { gaps: logGaps } : {}),
      };
      // A size-only series (N5): the plugin draws the points; the line stays.
      if (cbSpec?.flat || style?.vectors) def.points = { show: false };
      if (style?.vectors) { def.width = 0; delete def.fill; } // the arrows are drawn by `uplotVectors`
      if (qzErr) def.qzErr = qzErr;
      // Per-series step alignment (SeriesStyle.step, GAP_PLOTTYPES "step"
      // mark) — a MORE SPECIFIC override than the "Step" default-trace
      // preference below, so it's checked first: a step-marked series
      // renders correctly regardless of the ambient default trace.
      const axes = payload.series.map((p) => p.axis);
      if (floatIsLow(seriesStyles, axes, i)) {
        // A floating column's low series: the high series' bar spans it.
        def.paths = FLOAT_LOW_PATHS;
        def.points = { show: false };
      } else if (style?.bars) {
        // An Origin column / bar graph: bars from zero, filled with the stroke.
        const below = stackedBelow(seriesStyles, axes, i);
        const low = floatLowColumn(seriesStyles, axes, i) ?? undefined;
        def.paths = rows(low ? barPaths([], low) : style.hist ? marks()?.histPaths : below.length ? barPaths(below, undefined, stackSignedOf(style)) : BAR_PATHS);
        def.fill = translucent(stroke, 70);
        def.points = { show: false };
      } else if (style?.stack && style.fill === "under") {
        // Stacked area: the line at the running total, the fill between the two totals.
        def.paths = rows(stackedAreaPaths(stackedBelow(seriesStyles, axes, i)));
        def.fill = translucent(stroke);
      } else if (style?.connect && marks() && !(style.fill && typeof style.fill === "object")) {
        // N6 connect (spline, monotone, B-spline, segments; wins over a step shape; a fill-under follows it; a
        // fill-BETWEEN keeps the straight line, as in the export): the kind's curve (lib/connectCurve.ts), or the
        // row-order polyline where it is refused (X not monotonic for a spline, too many rows).
        def.paths = marks()!.connectPathsOf(style.connect);
      } else if (style?.step) {
        const builder =
          style.step === "pre" ? args.steppedPathsPre
          : style.step === "mid" ? args.steppedPathsMid
          : args.steppedPaths;
        if (builder) { def.paths = rows(builder); (def as StepSeries).qzStep = style.step; } // the click hit test follows the drawn steps
      } else if (trace === "Step" && !seriesStyles?.[i]?.line && args.steppedPaths) {
        // Stepped trace: apply the caller-supplied step-after path builder
        // (there's no per-series line-shape override, so it's a global default).
        // RAW list, not the resolved `style`: a P3.3 auto dash is a DEFAULT and
        // must not read as an explicit choice, or the pref would un-step this.
        def.paths = rows(args.steppedPaths);
        (def as StepSeries).qzStep = "post";
      } else if (!xAscending && width > 0 && args.linearPaths) {
        // Loop rendering: draw the line over every point in acquisition order,
        // with the stroke built by lib/uplotLoopLine.ts (bounded raster cost).
        def.paths = fullLine(args.linearPaths, true);
      }
      // Line transparency (plan item 55): the stroke only. Symbols keep the opaque stroke (uPlot would otherwise
      // inherit the series' translucent one), the fill above was made from the opaque colour.
      if (style?.lineAlpha != null && width > 0 && !style.bars) marks()?.fadeLine(def, style.lineAlpha, stroke);
      // Line polish (plan item 17): the gapped / doubled stroke, or a line drawn over its symbols.
      const polish = width > 0 && !fitCurve && !previewCurve ? lineStyleSpec(style) : null;
      if (polish && marks()) {
        def.paths = marks()!.lineStylePaths(def.paths ?? args.linearPaths, polish, xAscending);
        (def as { qzLine?: unknown }).qzLine = polish;
      }
      return def;
    }),
  ];
  // Fill-between (MAIN #13): a top-level uPlot Band per series requesting
  // `fill: {vs: channel}` — see uplotFill.resolveFillBands's doc for the
  // "vs must be currently plotted" fallback.
  // (a placeholder payload with fewer series than `plotted`, while a new dataset's rows arrive, must not name a series that is not there)
  const bands = resolveFillBands(args.plotted ?? [], seriesStyles ?? [], (i) => strokes[i] ?? accentColor, payload.data).filter((b) => b.series.every((k) => k < seriesArr.length));
  marks()?.applyLooks(seriesArr, bands, args, strokes, colors); // wave 50: fill, pattern, border, bar width
  marks()?.applyKinds(seriesArr, payload.series, seriesStyles, colors); // wave 52: baseline, 100 % stack, side by side
  // Analysis overlays stay out of the Y autoscale (lib/overlayAutoscale.ts).
  offAutoscale(payload.series, args.hidden).forEach((off, i) => {
    if (off) seriesArr[i + 1]!.auto = false;
  });
  const baseAt = payload.series.findIndex((q) => q.partBase); // a peak is shaded down to its fit's baseline (Origin's look)
  const dense = payload.series.some((q) => q.dense) ? regionDecor()?.denseSeries(payload) : undefined; // smooth fit curves (lib/fitDense.ts): drawn by their own plugin
  dense?.forEach((d, i) => Object.assign(seriesArr[i + 1]!, { paths: () => null, qzDense: d }));
  payload.series.forEach((s, i) => {
    const fill = s.band && s.band % 2 ? { color: translucent(strokes[i]!, s.band > 2 ? 10 : 20), to: i + 2 } : s.part && !s.partBase && baseAt >= 0 ? { color: translucent(strokes[i]!, 20), to: baseAt + 1 } : null;
    const d = dense?.get(i);
    if (d && fill) d.fill = fill;
    else if (fill) bands.push({ series: [fill.to, i + 1], fill: fill.color });
  });
  return { series: seriesArr, bands };
}

/** Row indices of finite points whose both neighbours are missing (null / NaN / ±Inf / the
 *  ends of the data): a line has nothing to join them to, so they would not be drawn at
 *  all (a one-row file, an Inf-bracketed value, a lone reading between gaps). null = none,
 *  uPlot's own "draw no points". */
export function isolatedPoints(u: uPlot, sidx: number): number[] | null {
  const x = u.data[0] as ArrayLike<number | null | undefined>;
  const y = u.data[sidx] as ArrayLike<number | null | undefined>;
  const ok = (k: number): boolean => k >= 0 && k < y.length && y[k] != null && Number.isFinite(y[k]) && Number.isFinite(x[k] as number);
  // An `undefined` neighbour is filler the line is drawn across (a curve's own rows, lib/measuredRows), not a gap: look past it.
  let out: number[] | null = null;
  let prev = -1; // the last row that is not filler
  let next = 0; // the first row at or after k + 1 that is not filler
  for (let k = 0; k < y.length; k++) {
    if (y[k] === undefined) continue;
    if (next <= k) for (next = k + 1; next < y.length && y[next] === undefined; next++);
    if (ok(k) && !ok(prev) && !ok(next)) (out ??= []).push(k);
    prev = k;
  }
  return out;
}
