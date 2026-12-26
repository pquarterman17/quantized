// The ONE builder that turns the live on-screen plot state into a backend
// FigureSpec (MAIN_PLAN #35): "Export figure…" and "Copy figure" both build this
// spec and post it to /api/export/figure, so a pasted figure and an exported one
// agree on fonts, line widths, ticks, limits, legend and multi-panel layout.
// Do NOT add a third rendering implementation — extend this one.
//
// F2.5b: `buildFigureSpec` derives from the live `PlotView` singleton, which
// cannot represent grouping, axis breaks or publication overrides/series styles;
// `buildFigureSpecFromDocument` renders a canonical `FigureDocument`, which
// carries all three (and, gap audit 5 lane C, its saved analysis overlays).
// Which of the two a Stage command gets is decided in lib/figureSpecStage.ts
// (BUG-016 round 5: routing there, building here).

import { xTimeSpec, yTimeSpec } from "./figureXTime";
import { axisFmtSpec, catSpec } from "./figureCatSpec";
import {
  resolveSecondaryAxis,
  secondaryAxisFromView,
  secondaryAxisIsLog,
  secondaryAxisWire, exportStep,
} from "./axisspec";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { figureDocumentToPlotView, type FigureDocument } from "./figureDocument";
import { resolveFigureDocumentData } from "./figureDocumentData";
export { resolveFigureDocumentData }; // its home moved to ./figureDocumentData
import { figureRows, withJoinedRows } from "./figureMeasuredRows";
import { resolveFacetsOrThrow, withFacetRows } from "./figureSpecFacets";
import {
  exportErrorSpans,
  resolveDisplaySeries,
  resolveSeriesCycle,
  resolveSeriesPresentation,
} from "./figureSpecSeries";
import {
  compactOverrides,
  gateY2Overrides,
  mergeFigureOverrides,
  type FigureOverrides,
} from "./figureOverrides";
import { withOriginFigure } from "./originPageScale";
import type { PlotView } from "./plotview";
import { canvasGroupCol } from "./plotGroupSplit";
import { encodingSplits, windowEncoding, type FigureEncoding } from "./plotEncodingBinding";
import { facetEncoding, figureEncodingWire } from "./plotEncodingWire";
import { droppedRows, hiddenOnPlot, pruneToLiveDataset } from "./rowstate";
import { breakCompositionFromData } from "./facet";
import { facetSplitChannels } from "./facetDomains";
import { pointLabelsOverride } from "./figurePointLabels";
import { marks } from "./marksLoader";
import { perSeriesXSpec } from "./figureSpecPerSeriesX"; import { topXPlan } from "./topXCurves"; import { topXHidden } from "./figureSpecTopX";
// The screen-parity override projection moved to lib/figureViewOverrides.ts to
// fund P3.3 against the 500-line ceiling. Imported, NOT re-exported (no barrel pulling it in).
import { pageViewOverrides } from "./figureViewOverrides";
import type { ErrorBinding } from "./errorRoles";
import type { Dataset, DataStruct, DefaultTrace, PeakOverlay } from "./types";
import { axisTitleLookWire, axisTitleWire, textFontsWire } from "./exportAxisTitles";
import { withDefaultTrace } from "./exportDefaultTrace"; import { categoryXTrace } from "./categoryXTrace";
import { withCanvasLineWidth } from "./exportLineWidth";
import { canvasLineWidth } from "./plotTemplates";
import { curveOffsetWire } from "./curveOffsets";
import { withFillOverride } from "./waterfallFill";
import { logOffsetWire } from "./logOffsetWire";
import { waterfallWire } from "./waterfallWire";
import { rampView } from "./seriesRampImpl";
import { exportExtraYAxes } from "./multiYWire";
import { withDocumentOverlays } from "./figureDocumentOverlaySpec";
import { polarDocumentSpec } from "./radarFigureSpec";

/** The render-time choices a caller supplies. Everything else about the spec
 *  is derived from live view state, so the two callers cannot diverge on it. */
export interface FigureRenderOpts {
  fmt: string;
  style: string;
  dpi: number;
  title: string;
  /** Blank/undefined = derive the label from the data column. */
  xLabel?: string;
  yLabel?: string;
  /** P3.3 print-safe export: forces every series to a grey ramp + a forced
   *  dash/marker cycle server-side (`lib/exportStyles.ts`'s own per-series
   *  colour/line/marker still ride the wire underneath -- greyscale is
   *  applied AFTER them, in `calc.figure_greyscale`). Undefined/false omits
   *  the wire field entirely, matching the backend's own default. */
  greyscale?: boolean;
  /** F4.2c (a): an export that chose "greyed" passes the transform that adds
   *  the canvas' "(left out)" companions for a live dataset's excluded and
   *  filter-dropped rows (`excludedRowsExport.withExcludedGhosts`) — injected,
   *  not imported, so its code stays in the lazy export chunks. Absent = those
   *  rows omitted, byte-identical to before. */
  greyExcluded?: ExcludedRowsGhoster;
  /** The Preferences default trace the canvas draws unstyled series in, laid
   *  over the request by `exportDefaultTrace.withDefaultTrace`. Absent = Line. */
  defaultTrace?: DefaultTrace;
  /** The Preferences default line width the canvas draws unstyled lines at
   *  under the Screen template (`plotTemplates.canvasLineWidth`; absent = its
   *  1.5 px), named on the request by `exportLineWidth.withCanvasLineWidth`. */
  defaultLineWidth?: number;
}

/** See `FigureRenderOpts.greyExcluded`. `facet` is the view's facet binding
 *  when the spec is faceted: the panels are re-sliced from the full rows. */
export type ExcludedRowsGhoster = (
  spec: FigureSpec, data: DataStruct, dropped: ReadonlySet<number>, facet?: ExcludedFacetBinding, hidden?: ReadonlySet<number>,
) => FigureSpec;
/** The facet column and Y binding a faceted spec's panels were resolved with. */
export interface ExcludedFacetBinding { col: number; yKeys: number[] | null }

/** Optional publication choices layered over a FigureDocument's saved output
 * settings. Labels and title default to the document's PlotView; `filename`
 * defaults to the document output filename, then the caller's export stem. */
export interface FigureDocumentRenderOpts extends Partial<FigureRenderOpts> {
  transparent?: boolean;
  filename?: string | null;
  /** P3.3: opt IN to the auto dash/marker cycle. Passed by the two producers
   *  that render a document WHOSE LIVE CANVAS IS ON SCREEN and cycling —
   *  `buildStageFigureSpec` (the focused window's Copy/Export) and the Figure
   *  Builder's preview + Export for a `window`-target session
   *  (`figurebuilder/canonicalSession.selectSessionCyclesSeriesStyles`). A
   *  document rendered with no canvas beside it (a Figure Page panel, a graph
   *  template, a saved Library figure) is uncycled — which is what keeps a saved
   *  document's styles the RAW user styles and stops it disagreeing with itself
   *  when the preference is later flipped. */
  autoSeriesStyles?: boolean | number;
  /** BUG-013 review round: the y-span the LIVE canvas measured its waterfall
   *  stagger from, when there is one on screen. Passed only by
   *  `buildStageFigureSpec`, which reads it from `waterfallOffset.
   *  readLiveWaterfallSpan`; absent everywhere else, and the step is then
   *  measured over the full DataStruct. See that module's header. */
  waterfallSpan?: number | null;
  /** The X twin (`readLiveWaterfallSpan(id, "xSpan")`): the X step's x-span. */
  waterfallXSpan?: number | null; waterfallLogSpan?: number | null; // the decade span of the log curves (lib/waterfallPlan.ts)
  /** The document's saved fit / baseline / peaks (lib/figureDocumentOverlaySpec).
   *  `false` = left off: the Stage export appends the canvas' live ones itself. */
  analysisOverlays?: false;
  onDroppedOverlays?: (labels: string[]) => void; // saved fit not carried (stale, refused, unreadable)
  staleFits?: readonly string[]; peakOverlay?: PeakOverlay | null; // datasets whose saved fit is out of date (never drawn); the peak dots on screen
}

/** Build the figure request for `ds` as it is currently displayed.
 *
 *  Throws when nothing is visible — callers surface that as an ordinary
 *  export/copy failure rather than posting an empty figure. */
export function buildFigureSpec(
  s: StoreGet,
  ds: Dataset,
  stem: string,
  o: FigureRenderOpts,
  extras: { autoSeriesStyles?: boolean | number; waterfallSpan?: number | null; waterfallXSpan?: number | null; waterfallLogSpan?: number | null } = {},
  view: PlotView = liveFigureView(s(), ds), // a caller that also reads the view passes the one it reads
): FigureSpec {
  return buildFigureSpecForView(view, ds.data, ds.channelRoles, ds.errorRoles, stem, o, {
    liveDataset: ds,
    autoSeriesStyles: extras.autoSeriesStyles,
    waterfallSpan: extras.waterfallSpan,
    waterfallXSpan: extras.waterfallXSpan, waterfallLogSpan: extras.waterfallLogSpan,
  });
}

/** The live view a spec for `ds` is built from. R7: a refocus mid-export can desync
 *  the singleton from `ds`, so facetKey is neutralized, never resolved against it. */
export function liveFigureView(raw: PlotView & { activeId: string | null }, ds: Dataset): PlotView {
  return raw.activeId === ds.id ? raw : { ...raw, facetKey: null };
}

/** Build the common export transport from a complete PlotView projection. The
 * legacy StoreGet entry point and the FigureDocument entry point both route
 * here, so export parity does not depend on duplicated field-by-field maps. */
function buildFigureSpecForView(
  st: PlotView,
  data: DataStruct,
  channelRoles: Dataset["channelRoles"] | undefined,
  errors: readonly ErrorBinding[] | undefined,
  stem: string,
  o: FigureRenderOpts,
  extras: {
    groupKey?: number | null;
    xBreaks?: readonly [number, number][];
    transparent?: boolean;
    filename?: string | null;
    publicationOverrides?: FigureOverrides | null;
    /** `undefined` derives from the canonical PlotView; `null` omits styles. */
    publicationSeriesStyles?: FigureSpec["series_styles"] | null;
    /** Preserve the valid canonical case where an explicitly selected channel
     * is deliberately used for both X and Y. */
    allowExplicitXAsY?: boolean;
    /** C2/flat-path fix: bound live `Dataset` (absent for frozen), used to
     * prune BOTH facets (via `resolveFacetsOrThrow`) and a flat export's own
     * `dataset`/`error_spans` (via `wireDataset` above) to its analysisData
     * view -- excluded rows and rows the Data Filter drops. */
    liveDataset?: Dataset | null;
    /** P3.3: opt IN to the auto dash/marker cycle for THIS request. Passed only
     *  by a producer whose LIVE canvas is on screen cycling the same series at
     *  the same positions — the focused window's Stage export and the Figure
     *  Builder's window-target preview/Export. Absent everywhere else on
     *  purpose — see `seriesCycle` below. */
    autoSeriesStyles?: boolean | number;
    /** BUG-013 review round: the LIVE canvas' measured waterfall y-span —
     * see `FigureDocumentRenderOpts.waterfallSpan`. */
    waterfallSpan?: number | null;
    waterfallXSpan?: number | null; waterfallLogSpan?: number | null;
    /** P1.4: the document's Color / Symbol / Label picks (`bindings.encoding`). */
    encoding?: FigureEncoding;
  } = {},
): FigureSpec {
  const textSrc = extras.liveDataset; // item 24: per-point texts number the SHEET's rows, before any window or per-series-X view
  [data, extras] = figureRows(st, data, extras, channelRoles); // the rows the canvas draws: the plot's row window, or each curve's own rows (lib/figureCurveRows.ts)
  // Gap audit 4 G1: the colour gradient first, on the SOURCE channels, as on screen.
  st = rampView(st, data, channelRoles, extras);
  const labelsCtx = { dataset: extras.liveDataset ?? null, data, roles: channelRoles, view: st, spec: st.pointLabels, groupKey: extras.groupKey, encoding: extras.encoding }; // point labels: the PRE-per-series-X view
  const sheetData = data;
  [st, data, extras] = perSeriesXSpec(st, data, channelRoles, extras); // gap-2 #2: each Y on its own X, as on screen
  const { pageSize, overrides } = pageViewOverrides(st); // #54 Stage 3: the window page (figureViewOverrides.ts)
  // BUG-012: x breaks ride the wire only when the screen's rule (>= 2 surviving panels) draws them;
  // the broken panels draw no fit overlays on screen, so none ride with them.
  const xBreaks = breakCompositionFromData(pruneToLiveDataset(data, extras.liveDataset), extras.xBreaks, st.xKey, st.yKeys, !!o.greyExcluded && data) && extras.xBreaks;
  const withBreaks = xBreaks
    ? (compactOverrides({ ...overrides, overlays: undefined, x_breaks: xBreaks.map((range) => [...range] as [number, number]) }) ?? undefined)
    : overrides;

  // Match the DISPLAY order, not the raw yKeys: seriesOrder and hidden legend
  // entries are both visible-state decisions. Multi-X Origin books also
  // require the live xKey instead of silently falling back to time. The
  // UNFILTERED display list, the hidden-filtered `y_keys`, and each survivor's
  // slot in the CANVAS' own index space are resolved together by
  // `lib/figureSpecSeries.ts` -- see `resolveDisplaySeries`' doc for why the
  // positions come from the canvas' list rather than this request's.
  const { canvasChannels, displayChannels, plotted, positions } = resolveDisplaySeries(data, {
    yKeys: st.yKeys,
    xKey: st.xKey,
    seriesOrder: st.seriesOrder,
    hiddenChannels: topXHidden(st, data !== sheetData, extras.groupKey, extras.encoding, extras.liveDataset, data),
    channelRoles,
    allowExplicitXAsY: extras.allowExplicitXAsY,
  });
  // Legend renames / decoded Origin captions are channel-keyed, and BUG-014
  // moved them off `dataset.labels` and onto their own per-series
  // presentation field (`series_styles[i].legend`, assembled below): the wire
  // dataset now carries the DATA's labels and units, so the backend can render
  // a rename verbatim instead of appending the channel's unit to it a second
  // time, and any data-table/CSV consumer of this same spec still sees the
  // real column names. FACETS are the one place a rename is still resolved
  // client-side -- a facet panel ships FINISHED series strings
  // (`FigureFacetSeries.label`) that no per-series field on this request can
  // reach -- so `st.seriesLabels` is handed to the panel builder itself and
  // applied by the SAME rule the flat path and the canvas use
  // (`figureSpecSeries.seriesDisplayLabel`: rename verbatim, no unit
  // re-appended). It used to arrive as a request-local relabelled copy of
  // `data`, which re-created BUG-014's own symptom inside the facet branch.
  //
  // F4.4: a durable facet binding renders the SAME grid Stage shows on
  // screen (built from st.xKey/yKeys, not plotted -- see resolveFacetsOrThrow's doc, C5/R4).
  // FEATURE-001: the channel-keyed styles ride each panel series too (one
  // style per channel, applied in every panel -- `figureSpecFacets`' doc).
  const facets = resolveFacetsOrThrow(
    data, st.facetKey, st.xKey, st.yKeys, extras.liveDataset, plotted.length, st.seriesLabels, st.seriesStyles,
  );

  // The flat-path counterpart to C2's facet fix (FIGURE_AUTHORING_WORKFLOW_PLAN,
  // "a pre-existing gap noted while fixing C2"): a FLAT export's wire `dataset`
  // used to be built straight off the raw, row-unpruned `data`, so an excluded
  // row or one the Data Filter drops could still reach a PNG/SVG/PDF/clipboard
  // export the on-screen plot never showed. `facets === undefined` is the
  // "genuinely flat" gate -- a faceted request's `dataset` field is already
  // documented (C7) as unused server-side beyond C4's column-level label
  // derivation, so it is left exactly as `resolveFacetsOrThrow` above computed
  // it (raw), matching the closed facet item byte-for-byte rather than
  // silently re-scoping it. `pruneToLiveDataset` is a no-op (`=== data`
  // fast-path) for a frozen/document-only call (`extras.liveDataset` absent),
  // so that case is byte-identical to before this fix. `wireDataset` is built
  // after the encoding gate below: an encoded request keeps every row.

  // P3.3 auto dash/marker cycle + the view it is decided from — resolved by
  // `figureSpecSeries.resolveSeriesCycle`, whose doc carries the whole rule.
  // `cycleView` is reused verbatim by the waterfall wire below, so the two
  // fields of this spec that depend on "is this canvas reproducible
  // series-for-series?" ask about one object rather than two.
  const { view: cycleView, cycle: seriesCycle } = resolveSeriesCycle(
    st,
    extras.groupKey,
    extras.autoSeriesStyles,
  );

  // See `plotGroupSplit.canvasGroupCol`'s own doc: degrades `group_col`
  // exactly like the canvas (BUG-013 round 5; round 4's throw for a REALLY
  // rendered y2 is gone). Called directly — NIT 9 deleted the one-line
  // `figureSpecGroup` wrapper, a second name for this one predicate. Reused
  // below AS the waterfall's resolved grouping, so the two never disagree.
  const groupCol = canvasGroupCol(extras.groupKey, st.y2Keys);
  // P1.4: the window's encodings through the SAME gate the Stage draws with
  // (`plotEncodingBinding.windowEncoding`: categorical colour/symbol only, off
  // with a secondary axis). The backend splits and styles (`calc/plotting_
  // encoded.py`, pinned to the frontend derivation by the shared wire fixture);
  // like the group split, an encoded figure carries no offsets or stagger. A
  // facet grid (residual 3) takes it less a gradient (`facetEncoding`) over
  // the explicit Y channels or, with none, the flat plot's default list
  // (`facetSplitChannels`, the same in every panel), as
  // `Stage/useFacetEncoding` draws it; its panels then name their rows so
  // the route re-splits each one.
  const gated = windowEncoding(extras.encoding, extras.liveDataset ?? { data }, groupCol, st.y2Keys);
  const facetYKeys = facets !== undefined && st.facetKey != null
    ? facetSplitChannels(pruneToLiveDataset(data, extras.liveDataset), st.xKey, st.yKeys) : null;
  const encoding = facets === undefined ? gated : facetYKeys ? facetEncoding(gated) : null;
  // Y3+ axes (gap audit 4 G11, lib/multiYWire.ts): none where the canvas draws none.
  const multiY = exportExtraYAxes(st, plotted, data, !!xBreaks || facets !== undefined || groupCol !== null || encoding !== null, extras.liveDataset, canvasChannels);
  // Secondary (right) Y axis (matplotlib twinx): y2Keys tags a SUBSET of
  // `plotted` — send y_keys = the FULL plotted list (the backend's y2_keys is a
  // subset marker, not a replacement), plus that subset in display order, so
  // the render shows the same dual-Y split the screen does. The split + the
  // scale/format inherit rules live in lib/axisspec.ts (#54 pass B). An x-break's
  // panels draw every channel on their one shared y, so it sends no y2 split.
  // A channel a Y3+ axis takes is never also sent as Y2 (the canvas' tie-break).
  const y2Axis = xBreaks ? null : resolveSecondaryAxis(plotted.filter((ch) => !multiY.taken.has(ch)), secondaryAxisFromView(st), {
    scale: st.yScale,
    fmt: st.yFmt,
  });
  // Group ALONE splits a facet grid too (`facetSplitEncoding`, the Stage's
  // rule): the panels then carry rows and channels for the route's split, and
  // the group rides `group_col` as ever -- `encoding` stays absent.
  const wireFacets = facets && facetYKeys && (encoding || groupCol !== null)
    ? withFacetRows(facets, data, st.facetKey as number, facetYKeys, extras.liveDataset, st.seriesLabels)
    : facets;
  // F4.2c (a): an encoded request is split server-side, so it keeps EVERY row
  // (the window takes the split's levels over all of them) and names the ones
  // the window does not draw as data in `excluded_rows` -- the backend blanks
  // them, or greys them (`excludedRowsExport.withExcludedGhosts`). This also
  // closes P1.4's "levels over full rows, export prunes" limit.
  const dropped = extras.liveDataset ? droppedRows(extras.liveDataset) : new Set<number>();
  const excludedRows = [...dropped].filter((r) => r >= 0 && r < data.time.length).sort((a, b) => a - b);
  const wireDataset = facets === undefined && encoding === null ? pruneToLiveDataset(data, extras.liveDataset) : data;
  // `overrides` was built before this function learned the plotted/y2 split —
  // gate the two fields that depend on it (a stale y2_lim; a log-scaled
  // secondary axis's minor ticks) now that the split is known.
  const publicationOverrides = mergeFigureOverrides(withBreaks, extras.publicationOverrides);
  const gatedOverrides = gateY2Overrides(publicationOverrides, {
    y2Plotted: y2Axis !== null,
    minorTicks: st.xScale === "log" || st.yScale === "log" || secondaryAxisIsLog(y2Axis) || multiY.log,
  });

  // The legend overrides, aligned 1:1 with `plotted` (= the wire's `y_keys`)
  // like every other per-series list here; `undefined` = not renamed (BUG-014).
  // The trailing `groupCol !== null` and the alignment pair are BUG-016
  // (round 4 re-cuts a PINNED array to `y_keys`) — see
  // `resolveSeriesPresentation`. The pair is the SAME `displayChannels` and
  // `hiddenChannels` `resolveDisplaySeries` filtered `plotted` with above, so
  // the re-cut cannot disagree with the list it is being cut to.
  const legends = plotted.map((ch) => st.seriesLabels[ch]);
  const seriesPresentation = resolveSeriesPresentation(
    plotted, st.seriesStyles, positions, seriesCycle, legends,
    extras.publicationSeriesStyles, groupCol !== null || (encoding !== null && encodingSplits(encoding)),
    { displayChannels, hiddenChannels: st.hiddenChannels }, groupCol === null && encoding === null && !facets ? { ds: extras.liveDataset, rows: wireDataset.time.length } : null, wireDataset.time.length, // G24 row states; the plotted row count (default marker density)
  );
  const spec: FigureSpec = {
    dataset: wireDataset,
    x_key: st.xKey ?? undefined,
    ...xTimeSpec(extras.liveDataset, st.xKey), // a date or time-of-day X column draws as one in every export
    y_keys: plotted,
    ...yTimeSpec(extras.liveDataset, plotted, st.y2Keys, multiY.taken), // a date or time-of-day Y column draws as one, on Y1 and Y2
    ...catSpec(st, extras.liveDataset, canvasChannels, !!xBreaks || facets !== undefined || groupCol !== null || encoding !== null, multiY.levelTaken), // a category X / Y / Y2
    x_scale: st.xScale,
    y_scale: st.yScale,
    ...axisFmtSpec(st, extras.liveDataset?.data, plotted),
    x_step: exportStep(st.xStep, st.xScale, st.xLim, st.xFmt),
    y_step: exportStep(st.yStep, st.yScale, st.yLim, st.yFmt),
    // y2Fmt/y2Scale null inherit yFmt/yScale on screen — `resolveSecondaryAxis`
    // applied that same inherit-default above, so the render matches the live
    // plot without this call site restating the rule.
    ...secondaryAxisWire(y2Axis),
    ...(multiY.wire ? { y_axes: multiY.wire } : {}),
    ...(groupCol === null ? {} : { group_col: groupCol }),
    ...(encoding === null ? {} : { encoding: figureEncodingWire(encoding) }),
    ...(encoding === null || facets || excludedRows.length === 0 ? {} : { excluded_rows: excludedRows }),
    ...(wireFacets === undefined ? {} : { facets: wireFacets }),
    fmt: o.fmt,
    style: o.style,
    dpi: o.dpi,
    width_in: pageSize?.width_in,
    height_in: pageSize?.height_in,
    title: o.title,
    x_label: o.xLabel || undefined,
    y_label: o.yLabel || undefined,
    // BUG-014: the legend renames are laid OVER whichever per-series list this
    // request carries — a built one, or a document's saved publication styles
    // — so a rename reaches the renderer on every branch, including the one
    // that otherwise omits `series_styles` entirely.
    ...(seriesPresentation === null ? {} : { series_styles: seriesPresentation }),
    // MAIN #36: the SAME spans the canvas draws, so a PDF cannot quietly
    // understate the uncertainty the screen showed. Built from `wireDataset`,
    // not the raw `data`, so a pruned row's magnitude can never outnumber
    // (and misalign with) the pruned `dataset`/`y_keys` rows above.
    ...(errors?.length
      ? { error_spans: exportErrorSpans(wireDataset, plotted, errors) }
      : {}),
    overrides: withFillOverride(pointLabelsOverride(gatedOverrides, labelsCtx, !!xBreaks), st, plotted, !!extras.transparent || !!encoding || !!xBreaks || !!wireFacets), // gap audit 8: laid out once, drawn by the export
    // The axis titles' Format + drag -- not on a facet grid, whose canvas draws plain titles.
    ...(wireFacets === undefined ? axisTitleWire(st, plotted, !xBreaks) : { ...textFontsWire(st), ...axisTitleLookWire(st) }), // a facet grid: the fonts and the titles' look, no drag
    ...(extras.transparent === undefined ? {} : { transparent: extras.transparent }),
    ...(o.greyscale ? { greyscale: true } : {}),
    // P2.3: the canvas' per-series decade offsets (log-y comparison) — see
    // lib/logOffset.ts; never together with the waterfall below.
    ...(encoding ? {} : logOffsetWire({ plotted, seriesStyles: st.seriesStyles, waterfall: st.waterfall, view: cycleView, groupCol })),
    ...(encoding ? {} : curveOffsetWire({ plotted, view: { ...st, topAff: topXPlan(st).aff }, cycle: cycleView, groupCol, perSeriesX: data !== sheetData })), // each curve's own offset and factor (lib/curveOffsets.ts)
    // BUG-013: the canvas' per-series waterfall stagger — see lib/waterfallOffset.ts.
    ...(encoding ? {} : waterfallWire({
      data,
      canvasChannels,
      positions,
      fraction: st.waterfall,
      view: cycleView,
      span: extras.waterfallSpan, logSpan: extras.waterfallLogSpan, scales: st,
      xFraction: st.waterfallDx, // Origin's waterfall X step
      xSpan: extras.waterfallXSpan,
      // The SAME degraded value this spec just emitted (or omitted) above as
      // `group_col` — REQUIRED (round 5), so this is the only place either
      // field can be resolved from, not a second, possibly-disagreeing read
      // of the view's raw binding.
      groupCol,
    })),
    filename: extras.filename ?? stem,
  };
  // F4.2c (a): greyed excluded rows ride as extra series on the pruned wire.
  const facet = st.facetKey != null ? { col: st.facetKey, yKeys: st.yKeys } : undefined;
  // A document whose publication styles are explicitly `null` asked for
  // matplotlib's own styling, so it keeps the preset's line width too.
  // Item 24: per-point texts, read from the sheet's rows (lazy: the marks chunk the canvas loaded to draw them).
  const texted = marks()?.withSpecTexts(spec, st, data, textSrc, extras.liveDataset, encoding !== null, !!facetYKeys && (encoding !== null || groupCol !== null), Boolean(o.greyExcluded) && !!extras.liveDataset && dropped.size > 0) ?? spec;
  const traced = withOriginFigure(withCanvasLineWidth(
    withDefaultTrace(texted, categoryXTrace(o.defaultTrace, data, st.xKey), st.seriesStyles),
    extras.publicationSeriesStyles === null ? undefined : canvasLineWidth(st.plotTemplate, o.defaultLineWidth),
  ), st.seriesStyles, plotted, st.annotations, st.shapes, st.pageSetup); // an imported Origin page at its own sizes (F-530)
  const joined = withJoinedRows(traced, st, data, extras.liveDataset, channelRoles); // "every n-th row" and a curve's own measured rows: the line joins the kept points (lib/figureMeasuredRows.ts)
  return o.greyExcluded && extras.liveDataset ? o.greyExcluded(joined, data, dropped, facet, hiddenOnPlot(extras.liveDataset)) : joined;
}

/** Derive an export request directly from the canonical document. Frozen
 * documents render their immutable data snapshot; live documents reject a
 * missing or mismatched dataset instead of exporting an accidental sibling.
 * FigureSpec has no transport fields for `mark` or Y/Y2 breaks; those remain
 * intact in the FigureDocument and are never flattened/deleted by this
 * adapter. X breaks do have a renderer field and are emitted. F4.4 (export
 * half, closed): `facetKey` now rides the wire too, as a resolved `facets`
 * panel list built by `buildFigureSpecForView`'s `buildFacetSpecs` call —
 * see that function's own doc. */
export function buildFigureSpecFromDocument(
  document: FigureDocument,
  dataset: Dataset | null | undefined,
  stem: string,
  overrides: FigureDocumentRenderOpts = {},
  view: PlotView = figureDocumentToPlotView(document), // as `buildFigureSpec`'s
): FigureSpec {
  const resolved = resolveFigureDocumentData(document, dataset);
  const radar = polarDocumentSpec(document, dataset, resolved.data, view, stem, overrides); // a saved polar or radar plot is not an XY plot
  if (radar) return radar;
  // `null` is an explicit "use this export's stem" override; only omitted
  // (`undefined`) inherits the saved document filename.
  const filename = overrides.filename === undefined ? document.output.filename : overrides.filename;
  const spec = buildFigureSpecForView(
    view,
    resolved.data,
    resolved.channelRoles,
    document.bindings.errors,
    stem,
    {
      fmt: overrides.fmt ?? document.output.format,
      style: overrides.style ?? document.output.stylePreset,
      dpi: overrides.dpi ?? document.output.dpi,
      title: overrides.title ?? view.plotTitle,
      xLabel: overrides.xLabel ?? view.xAxisLabel,
      yLabel: overrides.yLabel ?? view.yAxisLabel,
      greyscale: overrides.greyscale,
      greyExcluded: overrides.greyExcluded,
      defaultTrace: overrides.defaultTrace,
      defaultLineWidth: overrides.defaultLineWidth,
    },
    {
      groupKey: document.bindings.groupKey,
      xBreaks: document.plot.axisBreaks.x,
      transparent: overrides.transparent ?? document.output.transparent,
      filename,
      publicationOverrides: document.publication?.overrides,
      publicationSeriesStyles: document.publication?.seriesStyles,
      allowExplicitXAsY: true,
      autoSeriesStyles: overrides.autoSeriesStyles,
      // BUG-013 round 3: dropped for a FROZEN document, in the same place and
      // for the same reason `liveDataset` is — such a document renders its own
      // snapshot and "intentionally ignores any live dataset". Scaling its
      // stagger by the LIVE canvas' span flung the second curve 25x the
      // snapshot's own y-range off the figure, and only on the Stage export.
      waterfallSpan: document.data.mode === "frozen" ? null : overrides.waterfallSpan,
      waterfallXSpan: document.data.mode === "frozen" ? null : overrides.waterfallXSpan, waterfallLogSpan: document.data.mode === "frozen" ? null : overrides.waterfallLogSpan,
      liveDataset: document.data.mode === "frozen" ? null : (dataset ?? null), // C2
      encoding: document.bindings.encoding, // P1.4
    },
  );
  return overrides.analysisOverlays === false ? spec : withDocumentOverlays(spec, document, dataset, resolved.data, view, {
    defaultTrace: overrides.defaultTrace, defaultLineWidth: overrides.defaultLineWidth,
    greyed: Boolean(overrides.greyExcluded), onDropped: overrides.onDroppedOverlays, staleFits: overrides.staleFits, peakOverlay: overrides.peakOverlay,
  });
}
