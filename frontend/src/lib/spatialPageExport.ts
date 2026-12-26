// Spatial multi-panel "Export page…" (ORIGIN_FILE_DECODE_PLAN #54 residual):
// assembles a /api/export/figure-page request straight from the decoded
// SpatialPanel `pageRect` geometry (#54 Stage 2), instead of a user-composed
// grid (the Figure Page composer, lib/figurepage.ts + useFigurePage.ts).
// Pure: SpatialPanel[] + a resolved-dataset lookup + PageSetup in ->
// FigurePageSpec out, no store/DOM/fetch — the store-facing command
// (lib/exportPageCommand.ts) resolves each panel's dataset first (the #38
// lazy-book discipline every other export path follows) and calls this.
//
// Fail-closed (no silent fallback to the grid layout, per the #54 residual
// spec): null whenever ANY panel lacks a valid `pageRect`, there is no page
// model, or a panel's dataset can't be resolved. `pageValidRects` is the
// SAME guard the "page" fit mode's on-screen render already uses
// (lib/panelLayout.spatialPixelRects) — the toolbar affordance and this
// command can never disagree about which layouts are exportable.
//
// The decoded pageRect fractions already embed Origin's own page margins
// (they were computed from the frame quads inside the full page) — this
// NEVER adds a `margins` override to a panel's figure payload (unlike
// lib/exportFigureCommand.ts's single-figure path), or the real whitespace
// would be squeezed a second time.
//
// Secondary (right) Y axis (GUI_INTERACTION #12 slice 4c): the page endpoint
// now has a real twinx model (calc.figure_page._draw_panel ->
// figure_y2.render_with_secondary_axis, reused verbatim from the
// single-figure path), so a panel's y2 channels are no longer filtered out
// of `plotted`, and a panel made SOLELY of a y2 overlay no longer fails the
// whole export closed. As of #54 pass B `spatialPanelFigure` no longer
// MIRRORS lib/exportFigureCommand.ts's y2 derivation — both call the one
// shared resolver in lib/axisspec.ts, alongside the same `gateY2Overrides`
// two-pass gating — so a doubleY spatial panel (the PNR SLD graphs this
// residual exists for) exports exactly like its on-screen dual-Y render.
// (The mirror is what let this path silently omit `y2_fmt` while the
// single-figure path sent it; see lib/axisspec.ts's module doc.)
// Data-coordinate annotations pinned to the y2
// scale (`Annotation.axis === 1`) are no longer dropped either — the wire
// schema has no per-annotation axis tag (same as the single-figure path's
// own `liveViewOverrides`), so they render in the PRIMARY axes' data
// coordinates, an accepted pre-existing limitation this path now simply
// shares instead of being needlessly MORE conservative about.

import {
  resolveSecondaryAxis,
  secondaryAxisFromPanel,
  secondaryAxisIsLog,
  secondaryAxisWire,
} from "./axisspec";
import { inheritedAxisFormat } from "./axisFormat";
import { frameLegendWire } from "./legendHandWire";
import { withMeasuredRows } from "./figureMeasuredRows";
import { readNoteLook } from "./objectLookRead";
import { refLineLookWire } from "./refLineLookWire";
import { regionShadesWire } from "./regionShadeWire";
import { traceSeriesStyles } from "./exportDefaultTrace";
import { defaultMarkerSize } from "./markerDensity";
import { lineWidthSeriesStyles } from "./exportLineWidth";
import { buildExportStyles, toWireSeriesStyles, type ExportSeriesStyle } from "./exportStyles";
import { legacyErrorBindings } from "./figureDocument";
import { exportErrorSpans, withSeriesLegends } from "./figureSpecSeries";
import { annotationSizePt, compactOverrides, gateY2Overrides, type FigureOverrides } from "./figureOverrides";
import { spatialGridSize, spatialPlottedChannels, type SpatialPanel } from "./multipanel";
import { pageValidRects, suppressedXIndices } from "./panelLayout";
import { lookKeys } from "./legendLookWire";
import { legendRowOrder, readLegendLook } from "./legendLookRead";
import { originTextWire, withOriginSized, type OriginPageRef } from "./originPageScale";
import { withPageGreyscale } from "./pageGreyscale";
import { pageSizeInches } from "./pageGeometry";
import type { PageSetup } from "./pagesetup";
import { droppedRows, hiddenOnPlot } from "./rowstate";
import { cyclesPastPalette } from "./seriesStyleCycle";
import { axisFmtParam, type AxisFormat, type DataStruct, type Dataset, type DefaultTrace, type SeriesStyle } from "./types";
import type { ExcludedRowsGhoster } from "./figureSpec";
import type { FigurePageSpec, PagePanelSpec } from "./api";
import type { FigureSpec, StatplotFigureSpec } from "./api/figures";
import { FRAME_PT } from "./panelFrame";
import { statPanelKey } from "./statPanelExport";
import { withUnit } from "./unitDisplay";
import { LEGEND_FACE_ALPHA } from "./legendFaceAlpha";

/** One spatial panel's own dataset + channel selection -> the single-figure
 *  payload the page route embeds — the same field mapping the on-screen
 *  spatial render uses (`useMultiPanelStage.ts`'s per-cell `buildOpts` call):
 *  hidden-filtered `y_keys`, this panel's own log/step axis state, its own
 *  (possibly explicitly-blank) axis labels, and its per-channel styles in
 *  plotted order. */
export interface SpatialPageAppearance {
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  showGrid: boolean;
  showAxisBox: boolean;
  /** P3.3 auto dash/marker cycle (`lib/seriesStyleCycle.ts`) — the EXPORT half
   *  of the spatial pair. `useMultiPanelStage.ts` opts each cell canvas in from
   *  the same preference, and both index the cycle by plain display position
   *  over the same `spatialPlottedChannels(panel)` list, so a cell's curve and
   *  its page panel get the same dash. Absent/false = no cycle, byte-identical
   *  to before the cycle existed. */
  autoSeriesStyles?: boolean | number;
  /** The Preferences default trace each cell canvas draws unstyled series in
   *  (`exportDefaultTrace`); absent = Line. */
  defaultTrace?: DefaultTrace;
  /** The width each cell canvas draws a widthless line at
   *  (`plotTemplates.canvasLineWidth`, as `MultiPanelStage` passes it), sent on
   *  every such series (`exportLineWidth`); absent = the preset's `line_width`. */
  lineWidth?: number;
  /** PRIMARY_SOFTWARE_AUDIT_PLAN P3.3 residual close: one page-level "print
   *  safe" choice, applied to EVERY panel's own `FigureSpec.greyscale` (the
   *  backend's `PagePanel.greyscale` is genuinely per-panel, but this
   *  composer offers no per-panel UI — see `lib/exportPageCommand.ts`'s own
   *  doc). Omitted/false = today's coloured export, byte-identical, mirroring
   *  the single-figure dialog's own wire convention (`lib/figureSpec.ts`'s
   *  `...(o.greyscale ? { greyscale: true } : {})`). A facet panel would grey
   *  too (U2), though `spatialPanelFigure` below never emits `.facets`. */
  greyscale?: boolean;
  /** An imported Origin page drawn at Origin's sizes times the page scale (`lib/originPageScale.ts`, F-470): the
   *  reference the backend scales by. Absent = every size as before (a plot that is not Origin's, or a page without a
   *  proven size). */
  originRef?: OriginPageRef | null;
  /** The page's background colour (`PageSetup.background`); absent = none. */
  pageBackground?: string;
  /** The request body of each statistics panel (`lib/statPanelExport`), by panel key: such a panel is sent as `stat`, not as a figure. */
  statSpecs?: ReadonlyMap<string, StatplotFigureSpec>;
  /** The page's own legend look (`PlotView.legendLook`): its frame and background are the panels' legends' where it sets them. */
  legendLook?: unknown;
  /** A page label's own size and colour (`figure.page_notes[index]`), for a page that has an `originRef`. */
  pageNote?: (figureId: string, index: number) => { font?: number; color?: string } | undefined;
}

/** The look of a panel legend's box on the page: the page's own frame and background where it sets them, else the plot's background
 *  (`"axes"`, the face of the panel's axes) at the see-through face opacity (LEGEND_FACE_ALPHA) and no border. */
function legendFace(look: unknown): Record<string, unknown> {
  const own = readLegendLook(look);
  const keys = own ? lookKeys(own) : {};
  const pick = (k: string) => (keys[k] !== undefined ? { [k]: keys[k] } : {});
  const stated = keys.bg !== undefined || keys.bg_alpha !== undefined; // the user's face stays as set; the default one is the export's to make readable (`bg_auto`)
  return { bg: "axes", bg_alpha: LEGEND_FACE_ALPHA, frame_width: 0, ...(stated ? {} : { bg_auto: true }), ...pick("bg"), ...pick("bg_alpha"), ...pick("frame_color"), ...pick("frame_width") };
}

function panelOverrides(
  panel: SpatialPanel,
  appearance?: SpatialPageAppearance,
): FigureOverrides | undefined {
  const labels = panel.seriesLabels ?? {};
  const hasLegend = (Object.keys(labels).length > 0 || !!panel.legendTitle) && panel.showLegend !== false;
  const annotations = (panel.annotations ?? [])
    // GUI_INTERACTION #12 slice 4c: axis:1 (y2-pinned) annotations are no
    // longer dropped — see the module doc for why rendering them in the
    // primary axes' data coordinates is an accepted, pre-existing limitation
    // shared with the single-figure export path, not a new one.
    .filter((ann) => Number.isFinite(ann.x) && Number.isFinite(ann.y))
    .map((ann) => ({
      x: ann.x,
      y: ann.y,
      text: ann.text,
      // a size the user set is the user's; an imported note's is Origin's points, scaled by the backend (F-471)
      ...(ann.size ? { size: annotationSizePt(ann.size) } : readNoteLook(ann.look)?.pt && appearance?.originRef ? { size: readNoteLook(ann.look)!.pt, origin_pt: true } : {}),
      ...(readNoteLook(ann.look)?.color ? { color: readNoteLook(ann.look)!.color } : {}),
      ...(readNoteLook(ann.look)?.pulled ? { pulled: true as const } : {}),
      ...(ann.anchor === "page" ? { anchor: "page" as const } : {}),
      ...(ann.frame ? { frame: ann.frame } : {}),
      ...(ann.dot === false ? { dot: false as const } : {}),
      ...(ann.corner ? { corner: /^(tc|bc|cc|tr|bl|br)$/.test(ann.corner as string) ? ann.corner : (true as const) } : {}),
    }));
  // The lines drawn on this panel's layer (always finite data units): the window export's wire shape.
  const shapes = panel.shapes?.map(({ originWidth, ...s }) => ({
    ...s, id: undefined, anchor: undefined,
    ...(appearance?.originRef && originWidth != null && s.width === originWidth ? { origin_pt: true as const } : {}), // still Origin's width
  }));
  return compactOverrides({
    shapes,
    region_shades: panel.regionShades?.length ? regionShadesWire(panel.regionShades) : undefined, // the bands the cell draws (they were missing here)
    ref_lines: panel.refLines?.length ? panel.refLines.map((r) => ({ axis: r.axis, value: r.value, ...refLineLookWire(r) })) : undefined, // the layer's Origin reference lines
    legend: hasLegend
      ? {
          show: true,
          ...(panel.legendFrameXY ? frameLegendWire(panel.legendFrameXY) : { loc: "upper right" }),
          ...(panel.legendTitle ? { title: panel.legendTitle } : {}),
        }
      : { show: false },
    annotations,
    x_lim: panel.xLim,
    y_lim: panel.yLim,
    // GUI_INTERACTION #12 slice 4c: a fixed secondary range, mirroring
    // x_lim/y_lim above — gated (dropped if no y2 channel is actually
    // plotted) by `spatialPanelFigure`'s `gateY2Overrides` call, same
    // two-pass pattern as lib/exportFigureCommand.ts's liveViewOverrides/
    // runExportFigureCommand split.
    y2_lim: panel.y2Lim ?? undefined,
    grid: panel.showGrid ?? appearance?.showGrid,
    spines: appearance
      ? { top: appearance.showAxisBox, right: appearance.showAxisBox }
      : undefined,
    // Primary-axis-only condition (matches liveViewOverrides) — a log-scaled
    // y2 axis is folded in separately via gateY2Overrides' `minorTicks`.
    ticks: panel.xLog || panel.yLog ? { minor: "log" } : undefined,
  }) ?? undefined;
}

/** A panel's axis format on the wire: the page's own (none without an
 *  appearance) with the panel's override merged over it (`SpatialPanel.fmt`). */
function panelFmtParam(base: AxisFormat | undefined, own: Partial<AxisFormat> | undefined): AxisFormat | undefined {
  if (!base && !own) return undefined;
  return axisFmtParam({ ...(base ?? { mode: "auto", digits: 2 }), ...own });
}

/** The styles with the fields still Origin's listed (`origin_sized`), only on a page that has a scale (F-472). */
function withOriginedSizes(
  styles: (ExportSeriesStyle | null)[] | null | undefined,
  plotted: number[],
  own: Record<number, SeriesStyle>,
  scaled: boolean,
): (ExportSeriesStyle | null)[] | null | undefined {
  return scaled && styles ? withOriginSized(styles, plotted, own) : styles;
}

function spatialPanelFigure(
  panel: SpatialPanel,
  dataset: DataStruct,
  appearance?: SpatialPageAppearance,
): FigureSpec | null {
  // GUI_INTERACTION #12 slice 4c: the page endpoint now has a real twinx
  // model (calc.figure_page._draw_panel), so y2 channels stay in `plotted`
  // (full list, display order) — the resolved axis below tags the
  // secondary-axis subset.
  const plotted = spatialPlottedChannels(panel);
  if (plotted.length === 0) return null;
  // #54 pass B: the y2 split + the scale/format inherit rules now come from
  // the SHARED resolver (lib/axisspec.ts), not a hand-copy of the
  // single-figure path. Without a `fmt.y2` of its own a panel's
  // right axis has no format, so it inherits the page's primary Y format —
  // which is what the on-screen render has always done and what this path
  // previously dropped, leaving a formatted primary axis beside a
  // default-formatted secondary one.
  const pageY = appearance?.yFmt ?? { mode: "auto", digits: 2 };
  const y2Axis = resolveSecondaryAxis(plotted, {
    ...secondaryAxisFromPanel(panel),
    // A layer's own right axis (SpatialPanel.fmt: factor, hidden numbers, ticks and line) over what it inherits, as the screen.
    ...(panel.fmt?.y2 ? { fmt: { ...inheritedAxisFormat(pageY), ...panel.fmt.y2 } } : {}),
  }, {
    scale: panel.yLog ? "log" : "linear",
    // No appearance = no format at all on ANY axis here (see x_fmt/y_fmt
    // below, which are likewise `undefined` without one); "auto" is the
    // value `axisFmtParam` maps back to `undefined` on the wire, so the
    // no-appearance request stays byte-identical to before.
    fmt: pageY,
  });
  const y2Set = new Set(y2Axis?.keys ?? []);
  const decodedLabels = panel.seriesLabels ?? {};
  const hasLegend = (Object.keys(decodedLabels).length > 0 || !!panel.legendTitle) && panel.showLegend !== false;
  // BUG-014 review round: a decoded Origin caption is PRESENTATION, so it
  // rides `series_styles[i].legend` (used verbatim by
  // `calc.figure_labels.series_display_name`) instead of being written over
  // `dataset.labels` -- which is the same double-composition BUG-014 fixed on
  // the single-figure path ("Decoded caption" came back as "Decoded caption
  // (au)"). The wire dataset now keeps the DATA's own column names, which is
  // also what this function's own `fallbackYLabel` has always read.
  // Matplotlib suppresses labels beginning with "_": `_nolegend_` for a
  // channel the decode did NOT caption preserves ONLY proven entries instead
  // of inventing captions for the remaining curves.
  const legends = hasLegend ? plotted.map((ch) => decodedLabels[ch] ?? "_nolegend_") : [];
  // The single-channel Y-label fallback derives from the PRIMARY axis only
  // (mirrors calc.figure._figure_series' own `primary_only` derivation) — a
  // panel with exactly one primary channel plus a y2 overlay must not
  // borrow the y2 channel's name for the primary axis label.
  const primaryOnly = plotted.filter((ch) => !y2Set.has(ch));
  const only = primaryOnly.length === 1 ? primaryOnly[0] : null;
  const fallbackYLabel = only == null
    ? undefined
    : withUnit(dataset.labels[only], dataset.units[only]);
  const minorTicks = panel.xLog || panel.yLog || secondaryAxisIsLog(y2Axis);
  const errors = [...(panel.errors ?? []), ...legacyErrorBindings(panel.errKeys ?? {})];
  return {
    dataset,
    x_key: panel.xKey ?? undefined,
    y_keys: plotted,
    x_log: panel.xLog,
    y_log: panel.yLog,
    // null = Origin decoded an EXPLICITLY blank title (force blank, never
    // synthesize — see SpatialPanel.xAxisLabel's own doc); undefined = auto.
    x_label: panel.xAxisLabel === null ? "" : panel.xAxisLabel,
    y_label: panel.yAxisLabel ?? fallbackYLabel,
    x_fmt: panelFmtParam(appearance?.xFmt, panel.fmt?.x),
    y_fmt: panelFmtParam(appearance?.yFmt, panel.fmt?.y),
    x_step: panel.xStep,
    y_step: panel.yStep,
    // No `positions`: this `plotted` is `spatialPlottedChannels(panel)`, the
    // SAME hidden-filtered list the cell canvas draws from, so plotted order IS
    // display order here (unlike `figureSpec.ts` — BUG-015).
    // `?? undefined` is a type bridge only: `withSeriesLegends` propagates a
    // NULL base (a document that omits `series_styles`), and this path's base
    // is always `buildExportStyles`' array, so the branch is unreachable here.
    // `toWireSeriesStyles(..., false)` is this path's wire boundary: a spatial
    // page cell is never grouped (no `group_col` on this request), so its only
    // job here is removing the `colorDerived` provenance flag the builder
    // records (BUG-016 round 3). The colours themselves are untouched.
    series_styles:
      withSeriesLegends(
        withOriginedSizes(
          lineWidthSeriesStyles(
            traceSeriesStyles(
              toWireSeriesStyles(
                buildExportStyles(plotted, panel.seriesStyles ?? {}, null, cyclesPastPalette(appearance?.autoSeriesStyles ?? false, plotted.length)),
                false,
                dataset.time.length,
              ),
              plotted,
              appearance?.defaultTrace,
              panel.seriesStyles ?? {},
              defaultMarkerSize(dataset.time.length),
            ),
            plotted,
            appearance?.lineWidth,
          ),
          plotted,
          panel.seriesStyles ?? {},
          !!appearance?.originRef,
        ) ?? null,
        legends,
      ) ?? undefined,
    // a panel's legend sits on a background, so a row over a curve of its own colour stays readable (`legendFace`)
    ...((Object.keys(panel.seriesLabels ?? {}).length > 0 || panel.legendTitle) && panel.showLegend !== false ? { text_fonts: { legend: { ...legendFace(appearance?.legendLook), ...(panel.legendOrder ? { rows: legendRowOrder({ order: panel.legendOrder }, plotted, plotted.map((_, i) => i)) } : {}), ...(panel.legendColumns ? { columns: panel.legendColumns, by_row: true } : {}) } } } : {}),
    // The bars the cell canvas draws (`spatialPanelFetch`): Origin's
    // asymmetric / X spans and the symmetric `errKeys` whiskers.
    ...(errors.length ? { error_spans: exportErrorSpans(dataset, plotted, errors) } : {}),
    overrides: gateY2Overrides(panelOverrides(panel, appearance), {
      y2Plotted: y2Axis !== null,
      minorTicks,
    }),
    // Blank/undecoded y2_label is omitted by `secondaryAxisWire` so the
    // backend auto-derives it the same way it does for the single-figure
    // route (calc's _figure_series: a lone y2 series -> "label (unit)").
    ...secondaryAxisWire(y2Axis),
  };
}

/** True when the spatial view can export at true page coordinates right now:
 *  a page model exists AND every panel carries a valid, in-bounds `pageRect`.
 *  Pure/synchronous (no dataset resolution) so a toolbar button can call it
 *  directly on every render — the same fail-closed check
 *  `buildSpatialPageRequest` re-applies once datasets are resolved. */
export function canExportSpatialPage(
  panels: readonly SpatialPanel[] | null,
  pageSetup: PageSetup | null,
): boolean {
  return !!panels && panels.length > 0 && !!pageSetup && pageValidRects(panels) !== null;
}

/** Assemble a figure-page export request straight from the decoded spatial
 *  panels' page coordinates. `datasets` must already be resolved (full data,
 *  not a lazy-book preview — the #38 discipline lives in the caller). Returns
 *  null (fail-closed) when the page can't be exported faithfully: no panels,
 *  no page model, a panel missing/out-of-bounds `pageRect`, or a panel whose
 *  dataset isn't in `datasets`. `label_format: "none"` — this recreates the
 *  Origin page as-is, not a lettered journal figure. Never sets a `margins`
 *  override (see the module doc). */
export function buildSpatialPageRequest(
  panels: readonly SpatialPanel[],
  datasets: ReadonlyMap<string, DataStruct>,
  pageSetup: PageSetup | null,
  appearance?: SpatialPageAppearance,
  greyPanel?: (figure: FigureSpec, datasetId: string) => FigureSpec,
): FigurePageSpec | null {
  if (panels.length === 0 || !pageSetup) return null;
  const rects = pageValidRects(panels);
  if (!rects) return null;
  // The screen's shared-x decision (`useMultiPanelStage`), from the same function: those panels print no x numbers.
  const sharedX = suppressedXIndices(panels);
  const panelSpecs: PagePanelSpec[] = [];
  for (let i = 0; i < panels.length; i++) {
    const p = panels[i];
    const dataset = datasets.get(p.datasetId);
    if (!dataset) return null;
    const stat = p.stat ? appearance?.statSpecs?.get(statPanelKey(p)) : undefined;
    if (p.stat && !stat) return null; // a statistics panel without its request is no page: never an empty frame
    const drawn = stat ? ({} as FigureSpec) : spatialPanelFigure(p, dataset, appearance); // a stat panel's figure is not read
    // a SIMS element is drawn through its own measured points: the rows only filled for it are named in its `skip_rows`
    const built = drawn && !stat ? withMeasuredRows(drawn, { yKeys: (drawn.y_keys as number[] | undefined) ?? null, xKey: p.xKey, seriesStyles: p.seriesStyles ?? {}, seriesOrder: null }, dataset, null) : drawn;
    if (!built) return null;
    const figure = greyPanel && !stat ? greyPanel(built, p.datasetId) : built;
    const r = rects[i];
    panelSpecs.push({
      figure,
      ...(stat ? { stat } : {}),
      row: p.row,
      col: p.col,
      page_rect: [r.left, r.top, r.width, r.height],
      ...(sharedX.has(i) && !p.stat ? { hide_x: true } : {}), // a stat cell draws its own X axis on screen whatever the shared-axis rule says
      ...(p.frame ? { frame: { ...(p.frame.color ? { color: p.frame.color } : {}), width_pt: p.frame.width ?? FRAME_PT } } : {}),
      ...(p.title ? { panel_title: { ...p.title, ...(p.placed ? { held: true } : {}) } } : {}),
      ...(p.pageLabels?.length
        ? {
            page_labels: p.pageLabels.map(({ text, u, v, figureId, index }) => {
              const n = appearance?.originRef ? appearance.pageNote?.(figureId, index) : undefined;
              return { text, u, v, ...(n?.font ? { pt: n.font } : {}), ...(n?.color ? { color: n.color } : {}) };
            }),
          }
        : {}),
      ...(appearance?.originRef ? originTextWire(p) : {}),
    });
  }
  const { rows, cols } = spatialGridSize(panels);
  const { width_in, height_in } = pageSizeInches(pageSetup);
  const spec: FigurePageSpec = {
    ...(appearance?.pageBackground ? { background: appearance.pageBackground } : {}),
    rows,
    cols,
    panels: panelSpecs,
    label_format: "none",
    width_in,
    height_in,
    ...(appearance?.originRef ? { origin_page: { ref_width_in: appearance.originRef.refWidthIn, ref_frac: appearance.originRef.refFrac } } : {}),
  };
  // P3.3 residual close: the ONE construction site for the page-wide
  // greyscale choice (lib/pageGreyscale.ts's own doc) -- rather than this
  // path spreading the wire literal itself, which is how it and the two
  // PageDocument-rooted paths (panelResolve.ts, usePagePreviewExport.ts)
  // would drift.
  return withPageGreyscale(spec, appearance?.greyscale);
}

/** F4.2c (a): `figure` (built over `ds`'s analysis rows, as
 *  `buildSpatialPageRequest` is handed them) with `ds`'s excluded and
 *  filter-dropped rows added back as grey companions by `ghoster`, as the
 *  spatial grid draws them in grey mode (`Stage/spatialPanelFetch.ts`). The
 *  grid's legend is the decoded one and never lists a companion, so a
 *  companion is kept out of the exported legend too. */
export function withSpatialGhosts(figure: FigureSpec, ds: Dataset, ghoster: ExcludedRowsGhoster): FigureSpec {
  const grey = ghoster(figure, ds.data, droppedRows(ds), undefined, hiddenOnPlot(ds));
  const n = figure.y_keys?.length ?? 0;
  if (grey === figure || !grey.series_styles) return grey;
  return {
    ...grey,
    series_styles: grey.series_styles.map((st, i) => (i < n || !st?.legend ? st : { ...st, legend: "_nolegend_" })),
  };
}
