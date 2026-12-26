// The server-side figure SPEC the Stat Stage exports — the same groups the
// screen drew, restated as a `routes/export_statplots` request.
//
// Extracted from `useStatStage.ts` (Group R) as the second half of funding the
// nested second factor: that hook sits on a hard line pin and this is its
// largest piece that touches no React at all. Pure in / pure out, so every
// branch unit-tests standalone.
//
// IMPORTED EAGERLY, and the dynamic `import()` that was here is gone — it was
// built, measured, and reverted, which is the second time this repo has had to
// learn that (see check-bundle-size.mjs's BUG-009 block).
//
// The bundle gate refused this PR over budget, and its guidance names exactly
// this shape: "anything only needed after a user action can be a dynamic
// import()". Export IS only needed after a click, and the split is safe here in
// a way the BUG-009 one was not — nothing below reads live state, every input
// arrives as an argument, so WHEN it loads cannot change WHAT it returns. It
// still lost: splitting it made the EAGER total WORSE, 895.2 kB -> 895.6 kB.
// Rollup pulled 1.93 kB into a `statStageExport` chunk and the plumbing plus
// the shared modules it could no longer fold in cost more than that back. The
// lesson is the measurement, not the reasoning: try it, read the number.
//
// `finiteOf` and `colValues` still went to `lib/statstage.ts` rather than
// living here — the Q-Q and histogram branches call them synchronously during
// render, so they were never export-only to begin with.
//
// It needs no nesting parameter of its own, and that is the point: box/violin/
// strip export is PRE-AGGREGATED (`data: number[][]` + `labels: string[]`), so
// a nested plot exports by handing over the nested groups and their composite
// `lot = 1 / wafer = 3` labels. The number of boxes and what each one is called
// are the only things the backend needs to know.

import {
  exportCategoricalFigure,
  exportStatplotFigure,
  type CategoricalFacetSpec,
  type CategoricalFigureSpec,
  type StatplotFacetSpec,
  type StatplotFigureSpec,
} from "../../lib/api/figures";
import type { BarChartData } from "../../lib/barlayout";
import { resolveRug, rugWire, type CdfY, type RugPick } from "../../lib/statCdf";
import type { StatExportOut, StatStageRequest } from "../../lib/statStageBridge";
import { axisStyleWire, categoricalErrorWire, errorHalfWidth, nestedTiers, type ResolvedStatMarks } from "../../lib/statMarks";
import type { GroupSpec } from "../../lib/statschooser";
import { finiteOf, type IndexedGroupSpec, type StatMode } from "../../lib/statstage";
import type { Annotation, DataStruct, Shape } from "../../lib/types";
import { comparisonWire } from "./statExportDomain";
import { barLegendWire } from "./statBarLegendPlace";
import { barMarksWire } from "./statBarMarks";
import { cdfExportSpec } from "./statCdfExport";
import { dist2ExportSpec } from "./statDist2Draw";
import { dist3ExportSpec } from "./statDist3Draw";
import { withLegendOff } from "./statLegendWire";
import { variantFacetSpec } from "./statFacetVariantExport";
import { rightAxisWire } from "./statRightSpace";
import type { InsetView } from "../../lib/plotview";
import { statInsetFragment } from "./statInsetDomain";
import { bracketTiers, ciWire, colorWire, levelsWire, looksWire, noteWire, paletteWire } from "./statExportWire";
import { groupHistogramSpec, histogramColumns, multiHistogramSpec, stackWire } from "./statHistMulti";
import { qqExportFields, type QQOpts } from "../../lib/statQQOpts";
import type { StatDrawData } from "./statRender";
import type { FacetDraw } from "./useStatStageCompute";

export { canvasYDomain } from "./statExportDomain";
import { barYDomain } from "./statExportDomain";
export { onAxis } from "./statOnAxis";
import { onAxis } from "./statOnAxis";
import { statNoteExport } from "./statNoteWire";
import { withResolvedAxes } from "./statAxisPaint";
import { canvasYDomain } from "./statExportDomain";
import { axisTextOf } from "./statDrawMarks";
import { facetTiers } from "../../lib/tierBrackets";
import { withTable } from "./statAxisTable";
import { withBandAxes } from "./statHeaderBand";

/** Review finding 4: `draw.nestLabel` when `draw` carries one (box/violin/
 *  strip/bar all share `CategoryAxisMarks`), else null — never guessed from
 *  the draw's labels. */
function nestLabelOf(draw: StatDrawData | null): string | null {
  return draw && "nestLabel" in draw ? draw.nestLabel ?? null : null;
}

export function buildExportSpec(
  mode: StatMode,
  data: DataStruct,
  groups: GroupSpec[],
  valueCol: number,
  valueLabel: string,
  groupLabel: string,
  dist: string,
  bins: string,
  fit: string | null,
  fmt: string,
  showPoints = false,
  pointRowIndices: number[][] | null = null,
  showMeanCI = false,
  showConnectMeans = false,
  /** P2.6 box 1: the resolved marks the screen draws with. When given they
   *  are posted as `points` / `jitter_width` / `summary` / `error_bars`
   *  (and connect-means), superseding the legacy flags above. */
  marks: ResolvedStatMarks | null = null,
): StatplotFigureSpec | null {
  if (mode === "box" || mode === "violin" || mode === "strip") {
    const finiteGroups = groups.filter((g) => g.values.length > 0);
    if (!finiteGroups.length) return null;
    // Violin has neither mark (JMP_GAP J5 is a box/strip feature) — omit
    // rather than send `false`/`null` no-ops on every violin export. Strip's
    // points overlay is always on (no toggle for it -- it's the whole plot),
    // so `show_points` is forced true there regardless of the (box-only)
    // `showPoints` toggle state.
    const legacy =
      mode === "violin"
        ? {}
        : {
            show_points: mode === "strip" ? true : showPoints,
            point_row_indices: pointRowIndices,
            show_mean_ci: showMeanCI,
            show_connect_means: showConnectMeans,
          };
    const wire = marks ? marksWire(mode, marks, pointRowIndices) : legacy;
    return {
      kind: mode,
      data: finiteGroups.map((g) => g.values),
      labels: finiteGroups.map((g) => g.label),
      fmt,
      x_label: groupLabel,
      y_label: valueLabel,
      filename: `${mode}_${valueLabel}`,
      ...wire,
    };
  }
  const values = finiteOf(data, valueCol);
  if (mode === "qq") {
    if (values.length < 3) return null;
    return {
      kind: "qq",
      data: values,
      dist,
      fmt,
      x_label: `Theoretical quantiles (${dist})`,
      y_label: `Sample quantiles (${valueLabel})`,
      filename: `qq_${valueLabel}`,
    };
  }
  if (values.length < (fit ? 2 : 1)) return null;
  return {
    kind: "histogram",
    data: values,
    bins,
    fit,
    fmt,
    x_label: valueLabel,
    y_label: fit ? "density" : "count",
    filename: `histogram_${valueLabel}`,
  };
}

/** The marks as the export request carries them (P2.6 box 1) — the SAME
 *  resolved object the canvas draws with. Points, the summary marker and its
 *  error bars for all three (violin's since P2.6's second pass); the legacy
 *  flags and connect-means are box / strip only. */
function marksWire(mode: StatMode, m: ResolvedStatMarks, rows: number[][] | null) {
  const pts = {
    points: m.points, jitter_width: m.jitterWidth, point_row_indices: rows, summary: m.summary, error_bars: categoricalErrorWire(m.errorBars), box_rule: m.boxRule, ...ciWire(m),
  };
  if (mode === "violin") return pts;
  return {
    ...pts, show_points: m.points === "all", show_mean_ci: m.summary === "mean", show_connect_means: m.connectMeans,
  };
}

/** Everything `exportFacetedFigure` used to close over as a method on the
 *  hook. Passed explicitly so the whole export path can live out here.
 *  (Review finding 4: this said "and be loaded on demand", which the same
 *  commit had already falsified — the dynamic import was reverted, see the
 *  module header.) */
export interface FacetedExportInputs {
  drawFacets: FacetDraw[] | null;
  mode: StatMode;
  barStack: boolean;
  groupLabel: string;
  barValueLabel: string;
  valueLabel: string;
  /** The histogram bin rule (a faceted split histogram). */
  bins?: string;
  /** P2.6 box 2: the per-group n annotation and the small-n / unbalanced
   *  caveat, exactly as the screen shows them. */
  showN?: boolean;
  caveat?: string | null;
  /** P2.6 box 1: the marks the screen draws with (null: legacy request). */
  marks?: ResolvedStatMarks | null;
  /** P2.6 box 1: the error-bar footnote the screen shows under the plot
   *  (`statErrorNote.figureErrorNote`), posted verbatim as `error_note`. */
  errorNote?: string | null;
}

/** A bar matrix on the wire: NaN means become null (JSON has no NaN; the
 *  route draws no bar for them), and `counts` rides only when n is shown.
 *  `errors` are the half-widths of the error-bar kind on screen (P2.6 box 1:
 *  `lib/statMarks.errorHalfWidth`, SEM unless the marks pick SD / 95% CI /
 *  none) — the export draws exactly the whiskers the canvas does. GROUPED
 *  bars, flat or one facet panel, also carry their points / summary marker
 *  (`statBarMarks.barMarksWire`; `marksOn` false for stacked). */
function barWire(d: BarChartData, showN: boolean, m: ResolvedStatMarks | null = null, marksOn = false) {
  const kind = m?.errorBars ?? "se";
  const half = (s: { sem: number; n: number; err?: number }) => errorHalfWidth(kind, s.sem, s.n, s.err, m?.ciLevel);
  return {
    groups: d.groups.map((g) => g.label),
    series: d.seriesLabels,
    values: d.groups.map((g) => g.series.map((s) => (Number.isFinite(s.mean) ? s.mean : null))),
    errors: d.groups.map((g) => g.series.map((s) => (Number.isFinite(half(s)) ? half(s) : null))),
    counts: showN ? d.groups.map((g) => g.series.map((s) => s.n)) : null,
    ...barMarksWire(d, m, marksOn),
  };
}

/** The label options on the wire for these tick labels (null: none set).
 *  `nestLabel` (review finding 4) is the STRUCTURAL "is this axis nested"
 *  signal (`StatDrawData.nestLabel`) — null for bar/facet call sites that
 *  never nest. */
function axisWire(
  m: ResolvedStatMarks | null | undefined,
  labels: readonly string[],
  nestLabel: string | null | undefined = null,
  cells: readonly string[] | null | undefined = null,
) {
  return m ? bracketTiers(axisStyleWire(m, labels, nestLabel, cells), m, cells) : null;
}

/** Hand one built request to `out.deliver` (the app commands' copy / report,
 *  lib/statStageBridge.ts), or download it — with the caller's style / DPI. */
function deliver(req: StatStageRequest, signal: AbortSignal | undefined, out: StatExportOut): Promise<void> {
  const fonts = out.textFonts ? { text_fonts: out.textFonts } : {}; // the legend's and the title's font: a flat figure and a facet grid both take them
  const o = { ...(out.style ? { style: out.style } : {}), ...(out.dpi ? { dpi: out.dpi } : {}), ...fonts };
  // A bar (categorical) figure's series legend and a statplot's own legend (split histogram / violin, paired, lollipop)
  // follow the plot's own legend setting; on is the route's default, so a request that is on is byte-identical to one before.
  const legend = out.showLegend === false ? { show_legend: false } : {};
  const title = out.title ? { title: out.title } : {}; // the plot's title: a flat figure and a facet grid both draw it
  const axes = out.statAxes ? { stat_axes: out.statAxes } : {}; // the page's axis settings, as the canvas drew them (lib/statAxisView)
  const notes = out.statNotes ? { stat_notes: out.statNotes } : {}; // the plot's notes and shapes (statNoteWire)
  const r: StatStageRequest =
    req.route === "statplot" ? { route: req.route, spec: { ...(out.showLegend === false ? withLegendOff(req.spec) : req.spec), ...o, ...title, ...axes, ...notes } } : { route: req.route, spec: { ...req.spec, ...o, ...title, ...legend, ...axes, ...notes } };
  if (out.deliver) return out.deliver(r, signal);
  return r.route === "statplot" ? exportStatplotFigure(r.spec, signal, out.save) : exportCategoricalFigure(r.spec, signal, out.save);
}

/** Rebuilds a `facets[]` wire payload from `drawFacets` and renders one
 *  faceted figure — the SAME ceil(sqrt(n)) grid the screen shows (gap
 *  #21's shared `calc.figure_facets` layout). Bar facets reuse
 *  `draw.data` directly (already the full category x series matrix,
 *  computed synchronously with no possible per-slice degrade); box/violin
 *  facets reuse the raw `rawGroups` values `computeFacetGroupDraws`
 *  attached, paired with each facet's OWN resolved `draw.mode` for
 *  per-slice degrade fidelity — a violin facet that fell back to box on
 *  screen (its own /api/statplots/violin call failed) exports as box, not
 *  a fresh (and maybe now-successful) violin recompute. */
export async function exportFacetedFigure(
  fmt: string,
  o: FacetedExportInputs,
  signal?: AbortSignal,
  out: StatExportOut = {},
): Promise<void> {
  const { drawFacets, mode, barStack, groupLabel, barValueLabel, valueLabel } = o;
  const showN = o.showN ?? false;
  const caveat = o.caveat ?? null;
  const m = o.marks ?? null;
  if (!drawFacets || drawFacets.length === 0) return;
  if (mode === "sideviolin" || mode === "paired" || mode === "lollipop" || mode === "histogram" || mode === "ridgeline" || mode === "marginal") {
    const v = variantFacetSpec(drawFacets, o.bins ?? "fd", fmt); // item 20: each panel as the plot is drawn alone
    if (v) await deliver({ route: "statplot", spec: { ...v, ...paletteWire(), ...noteWire(o.errorNote) } }, signal, out); // the footnote: a log axis' left-out values
    return;
  }
  if (mode === "bar") {
    const facets: CategoricalFacetSpec[] = [];
    for (const f of drawFacets) {
      const draw = f.draw;
      if (draw.mode !== "bar") continue;
      facets.push({ label: f.label, ...barWire(draw.data, showN && !barStack, m, !barStack), ...levelsWire(draw.colorLevels) });
    }
    if (!facets.length) return;
    const spec: CategoricalFigureSpec = {
      groups: facets[0].groups,
      series: facets[0].series,
      values: facets[0].values,
      errors: facets[0].errors,
      stacked: barStack,
      fmt,
      x_label: groupLabel,
      y_label: barValueLabel,
      filename: `bar_${barValueLabel}_faceted`,
      facets,
      caveat,
      ...noteWire(o.errorNote),
      axis_style: axisWire(m, facets.flatMap((f) => f.groups)),
      ...paletteWire(), ...looksWire(m, facets[0].series),
    };
    await deliver({ route: "categorical", spec }, signal, out);
    return;
  }
  if (mode !== "box" && mode !== "violin" && mode !== "strip") return;
  // Review finding 4: every panel shares the SAME nest column (a single
  // `useStatStage` compute, stamped uniformly by `computeFacetGroupDraws`),
  // so its `nestLabel` is read once, off the first panel, for the SHARED
  // `tiered` flag below; each panel's own [outer, inner] PAIRS still come
  // from ITS OWN labels (`StatplotFacetSpec.tiers`'s doc — a panel's pairs
  // are not the flattened cross-panel list a shared field would carry).
  const nestLabel = nestLabelOf(drawFacets[0]?.draw ?? null);
  const facets: StatplotFacetSpec[] = [];
  for (const f of drawFacets) {
    if (!f.rawGroups || f.rawGroups.length === 0) continue;
    const d = f.draw;
    const slots = d.mode === "box" || d.mode === "violin" || d.mode === "strip" ? d.slots : null;
    const axis = onAxis(slots, f.rawGroups.map((g) => g.values), []);
    const labels = axis ? axis.labels : f.rawGroups.map((g) => g.label);
    const right = rightAxisWire(d, (per, empty) => onAxis(slots, per, empty)?.values ?? [...per]); // F-985: this panel's right-hand Y
    // JMP_GAP J5 residual: the panel's points' ORIGINAL rows (index-aligned
    // with `rawGroups`), when it draws any — the jitter hash's row, as flat.
    const pts = (d.mode === "box" || d.mode === "violin" || d.mode === "strip") && m?.points !== "none" ? d.points : null;
    const rows = pts?.length ? pts.map((g) => g.points.map((p) => p.rowIndex)) : null;
    facets.push({
      label: f.label,
      kind: d.mode === "violin" || d.mode === "strip" ? d.mode : "box",
      data: axis ? axis.values : f.rawGroups.map((g) => g.values),
      labels,
      ...(rows ? { point_row_indices: axis ? onAxis(slots, rows, [])?.values ?? rows : rows } : {}),
      // The panel's connect-means line lifts where a hidden empty level sat, as flat.
      ...(m?.connectMeans && axis?.breaks.some(Boolean) ? { connect_breaks: axis.breaks } : {}),
      ...levelsWire(axis && "colorLevels" in d && d.colorLevels ? onAxis(slots, d.colorLevels, null)?.values : null),
      // Review finding 2: this panel's OWN canvas domain, under its OWN
      // facet-adjusted marks (`statStageMarks.facetMarks`, already stamped
      // on `f.draw.marks`) — each panel autoscales independently, on screen
      // and in the export alike.
      y_domain: canvasYDomain(f.draw, null),
      ...(right ? { right } : {}),
      tiers: facetTiers(nestedTiers(labels, nestLabel)?.pairs, m?.tierBrackets === true),
    });
  }
  if (!facets.length) return;
  const style = axisWire(m, facets.flatMap((f) => f.labels ?? []), nestLabel);
  const spec: StatplotFigureSpec = {
    kind: mode,
    data: facets[0].data,
    labels: facets[0].labels,
    fmt,
    x_label: groupLabel,
    y_label: valueLabel,
    filename: `${mode}_${valueLabel}_faceted`,
    facets,
    show_n: showN,
    caveat,
    ...noteWire(o.errorNote),
    ...(m ? { summary: m.summary, error_bars: categoricalErrorWire(m.errorBars), points: m.points, jitter_width: m.jitterWidth, box_rule: m.boxRule, ...ciWire(m) } : {}),
    ...(m?.connectMeans ? { show_connect_means: true } : {}),
    ...paletteWire(),
    // `tiered` (whether nesting is active) is shared; `tiers` itself is
    // NOT — dropped here so it can never be applied, uniformly and wrongly,
    // to every panel's own different label set (each panel's pairs ride
    // its own `StatplotFacetSpec.tiers` above instead).
    axis_style: style
      ? { rotation: style.rotation, wrap: style.wrap, tiered: style.tiered, ...(style.fit ? { fit: style.fit } : {}), ...(style.brackets ? { brackets: true } : {}) }
      : null,
  };
  await deliver({ route: "statplot", spec }, signal, out);
}

/** Everything the stage's "Export" button needs — moved out of
 *  `useStatStage.exportFigure` (P2.6 box 2 funded its line pin with it). The
 *  draws are the DECORATED ones (`statStageLevels.applyLevels`), so the export
 *  reads the same axis, empty slots and caveat the screen shows. */
export interface StatStageExportInputs extends FacetedExportInputs {
  data: DataStruct;
  draw: StatDrawData | null;
  groups: GroupSpec[];
  indexedGroups: IndexedGroupSpec[];
  valueCol: number;
  dist: string;
  bins: string;
  fit: string | null;
  /** Extra histogram columns binned with `valueCol` (shared edges). */
  histCols?: readonly number[];
  /** CDF plot options and the histogram / CDF rug (see `statCdfExport`). */
  cdfY?: CdfY;
  cdfBand?: boolean;
  rug?: RugPick;
  /** Q-Q only: the orientation, reference line and band (`lib/statQQOpts`). */
  qq?: QQOpts;
  /** The CURRENT grouping's nest column label (null: not nested). The draw
   *  can lag a "then by" change (it is null while recomputing), so the
   *  nested-axis flag comes from here when given, never from a pending draw. */
  nestLabel?: string | null;
  /** The plot's notes and drawn shapes (the store's `annotations` / `shapes`), drawn in a flat figure as on the stage. */
  notes?: { annotations: readonly Annotation[]; shapes: readonly Shape[]; raw?: boolean; xLim?: readonly [number, number] };
  /** The magnifier inset when it is on (the saved window and placement); absent = off. */
  inset?: { saved: InsetView | null } | null;
}

/** `signal` (P3.4): the stage's StatusBar Cancel; every render request
 *  below takes it, so a cancelled export saves nothing. `out`: style / DPI and
 *  where the request goes (default: downloaded). */
export async function exportStatStage(
  fmt: string, o: StatStageExportInputs, signal?: AbortSignal, out: StatExportOut = {},
): Promise<void> {
  const { mode, draw } = o;
  const axes = (draw ?? o.drawFacets?.[0]?.draw)?.axes; // ONE object: what the painters were given, with the axes as they drew them
  out = { ...out, statAxes: axes ? withResolvedAxes(axes, !!o.drawFacets?.length) : undefined };
  const notes = o.drawFacets?.length ? null : statNoteExport(draw, o.notes?.annotations ?? [], o.notes?.shapes ?? [], out.statAxes, !!o.notes?.raw, o.notes?.xLim);
  if (notes) out = { ...out, statAxes: notes.axes, statNotes: notes.notes }; // the figure spans the screen's axis and draws what the canvas draws
  if (!o.drawFacets?.length) out = withBandAxes(out, draw); // an Origin page's header band over the frame (F-1480)
  const showN = o.showN ?? false;
  const caveat = o.caveat ?? null;
  const inset = statInsetFragment(mode, draw, o.inset, false); // a facet grid refuses it (below: never sent)
  // Faceted export (GUI_INTERACTION #12 slice 4b): drawFacets is set for
  // exactly the modes that facet (box/violin/strip/bar). Checked first.
  if (o.drawFacets && o.drawFacets.length > 0) {
    await exportFacetedFigure(fmt, o, signal, out);
    return;
  }
  if (mode === "bar") {
    if (!draw || draw.mode !== "bar" || draw.data.groups.length === 0) return;
    await deliver({ route: "categorical", spec: {
      ...barWire(draw.data, showN && !o.barStack, o.marks ?? null, !o.barStack),
      ...colorWire(draw.colorLevels), ...looksWire(o.marks, draw.data.seriesLabels),
      axis_style: axisWire(o.marks, draw.data.groups.map((g) => g.label)),
      stacked: o.barStack,
      ...barYDomain(draw), // an Origin layer's fixed Y, or the room a value on the bars needs
      caveat,
      ...noteWire(o.errorNote),
      ...comparisonWire(draw), ...barLegendWire(draw),
      ...inset,
      fmt,
      x_label: o.groupLabel,
      y_label: o.barValueLabel,
      filename: `bar_${o.barValueLabel}`,
    } }, signal, out);
    return;
  }
  if (mode === "cdf" || mode === "marginal" || mode === "ridgeline" || mode === "sideviolin" || mode === "paired" || mode === "lollipop" || mode === "pareto") {
    const s = mode === "cdf" ? cdfExportSpec(draw, o, fmt) : dist2ExportSpec(draw, o.bins, fmt) ?? dist3ExportSpec(draw, fmt);
    if (s) await deliver({ route: "statplot", spec: { ...s, ...paletteWire(), ...(mode === "cdf" && o.errorNote ? { error_note: o.errorNote } : {}) } }, signal, out);
    return;
  }
  const rug = mode === "histogram" ? rugWire(resolveRug(o.rug)) : {};
  const hc = mode === "histogram" ? histogramColumns(o.valueCol, o.histCols ?? [], o.data.labels.length) : [];
  const byGroup = groupHistogramSpec(draw, o.bins, fmt);
  if (byGroup || hc.length > 1) {
    const s = byGroup ?? multiHistogramSpec(o.data, hc, hc.map((c) => o.data.labels[c] ?? ""), o.bins, fmt, o.valueLabel);
    const stack = stackWire(draw);
    if (s) await deliver({ route: "statplot", spec: { ...s, ...rug, ...stack, ...paletteWire(), ...inset, ...(o.errorNote ? { error_note: o.errorNote } : {}) } }, signal, out);
    return;
  }
  // Box's points overlay (JMP_GAP J5 #1) and Strip mode (#3, which always
  // shows points) both need each group's ORIGINAL dataset row indices --
  // `point_row_indices` (parallel to the values `buildExportSpec` sends)
  // so the export scatters points in the SAME relative spot the screen
  // does (identical deterministic-jitter hash, both sides).
  // Whatever raw points the stage resolved for its marks (`statStageMarks.
  // needsPoints`) are exactly the ones the export needs.
  const m = o.marks ?? null;
  let pointRowIndices: number[][] | null = null;
  if (o.indexedGroups.length && m && (m.points !== "none" || m.boxLooks?.["*"]?.connect?.what === "points")) {
    const finiteIndexed = o.indexedGroups.filter((g) => g.points.length > 0);
    pointRowIndices = finiteIndexed.map((g) => g.points.map((p) => p.rowIndex));
  }
  const drawnAs = mode === "violin" && draw?.mode === "box" ? "box" : mode; // a violin with no density is DRAWN as boxes (`computeViolinDraw`)
  const spec = buildExportSpec(
    drawnAs, o.data, o.groups, o.valueCol, o.valueLabel, o.groupLabel, o.dist, o.bins, o.fit, fmt,
    m?.points === "all", pointRowIndices, m?.summary === "mean", m?.connectMeans ?? false, m,
  );
  if (!spec) return;
  if (mode === "qq") Object.assign(spec, qqExportFields(o.qq, o.dist, o.valueLabel)); // the screen's own options and axis titles
  Object.assign(spec, rug, mode === "histogram" ? stackWire(draw) : {}, paletteWire(), inset); // Q-Q / histogram too: the canvas' seriesColor(0); a lone histogram's count-axis break
  if (o.errorNote && (mode === "histogram" || mode === "qq")) spec.error_note = o.errorNote; // the footnote the screen shows (a log axis' left-out values)
  if (mode === "box" || mode === "violin" || mode === "strip") {
    const slots = draw && (draw.mode === "box" || draw.mode === "violin" || draw.mode === "strip") ? draw.slots : null;
    const axis = onAxis(slots, spec.data as number[][], []);
    if (axis) {
      spec.data = axis.values;
      spec.labels = axis.labels;
      if (pointRowIndices) spec.point_row_indices = onAxis(slots, pointRowIndices, [])?.values ?? null;
      // Only when a HIDDEN empty level must break the line (visible empties
      // travel as `[]` groups and break it on their own).
      if (m?.connectMeans && axis.breaks.some(Boolean)) spec.connect_breaks = axis.breaks;
      if (draw && "colorLevels" in draw) Object.assign(spec, colorWire(draw.colorLevels && onAxis(slots, draw.colorLevels, null)?.values));
    }
    if (draw) spec.labels = axisTextOf(draw, spec.labels ?? []); // an Origin page's own tick text, when it names every slot
    spec.show_n = showN;
    spec.caveat = caveat;
    if (o.errorNote) spec.error_note = o.errorNote;
    Object.assign(spec, comparisonWire(draw));
    spec.axis_style = axisWire(m, spec.labels ?? [], o.nestLabel !== undefined ? o.nestLabel : nestLabelOf(draw), draw && "tickMerge" in draw && draw.tickMerge && "tickText" in draw ? draw.tickText : null);
    withTable(spec.axis_style, draw);
    // Review finding 2: send the canvas's own y-domain so matplotlib's
    // autoscale-to-drawn-artists can never disagree with it (points/fliers
    // hidden by the current marks would otherwise narrow the export's range).
    spec.y_domain = canvasYDomain(draw, m);
  }
  await deliver({ route: "statplot", spec }, signal, out);
}
