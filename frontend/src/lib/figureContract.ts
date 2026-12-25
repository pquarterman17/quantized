/**
 * Characterization-only census for the figure-authoring models.
 *
 * This is deliberately not a converter or a new persistence schema. It freezes
 * the current top-level contracts before F1 introduces FigureDocument. The
 * `satisfies` clauses make a model change fail type-checking until its ownership
 * is classified here.
 */
import type { FigureSpec } from "./api/figures";
import type { FigureConfig, FigureDoc } from "./figuredoc";
import type { PlotSpec } from "./plotspec";
import type { PlotView } from "./plotview";

export type FigureFieldClass =
  | "canonical"
  | "interactive-only"
  | "recipe-only"
  | "export-only"
  | "derived"
  | "unsupported";

export interface FigureFieldContract {
  classification: FigureFieldClass;
  /** Intended FigureDocument path, or null when the field must not be stored there. */
  mapsTo: string | null;
  reason: string;
}

type FieldContractMap<T> = { [K in keyof T]-?: FigureFieldContract };

const field = (
  classification: FigureFieldClass,
  mapsTo: string | null,
  reason: string,
): FigureFieldContract => ({ classification, mapsTo, reason });

const canonical = (mapsTo: string, reason = "Persist the editable value losslessly.") =>
  field("canonical", mapsTo, reason);
const interactive = (mapsTo: string, reason: string) => field("interactive-only", mapsTo, reason);
const recipe = (mapsTo: string, reason = "Apply as a reusable construction rule, not document identity.") =>
  field("recipe-only", mapsTo, reason);
const derived = (mapsTo: string | null, reason = "Generate from canonical document state.") =>
  field("derived", mapsTo, reason);
const output = (mapsTo: string, reason = "Persist only as an output preference.") =>
  field("export-only", mapsTo, reason);
const unsupported = (reason: string) => field("unsupported", null, reason);

/** PlotView is the richest current editable state and the starting canonical owner. */
export const PLOT_VIEW_FIELD_CONTRACT = {
  yScale: canonical("axes.y.scale"),
  xScale: canonical("axes.x.scale"),
  showGrid: canonical("axes.grid.visible"),
  showLegend: canonical("legend.visible"),
  legendPos: canonical("legend.presetPosition"),
  legendXY: canonical("legend.plotPosition"),
  legendSize: interactive(
    "legend.pixelSize",
    "Persist DOM legend geometry for interactive reuse; CSS pixels do not map reliably to production export dimensions, whose legend remains content-fitted.",
  ),
  legendFrameXY: canonical("legend.framePosition"),
  legendStatic: canonical("legend.static"),
  legendTitle: canonical("legend.title"),
  axisLabelOffsets: canonical("axes.labelOffsets"),
  axisLabelStyles: canonical("axes.labelStyles"),
  legendFont: canonical("legend.font", "The legend's text size, bold and italic."),
  moreLegends: canonical("legend.more", "The legends after the first: place, title, look and the curves each lists."),
  legendLook: canonical("legend.look", "The legend box: frame, background, text family and colour, columns, swatch, row gap, and which rows it lists in what order."),
  titleFont: canonical("plot.titleFont", "The graph title's text size, bold and italic."),
  plotTemplate: canonical("style.templateId", "Keep the selected template identity without reapplying it over later edits."),
  showAxisBox: canonical("axes.box.visible"),
  xReversed: canonical("axes.x.reversed"),
  exchangeXY: canonical("axes.exchangeXY", "Swap which axis runs vertically; each axis keeps its own title, scale, limits, direction and format."),
  stackMode: canonical("plot.stack.enabled"),
  insetMode: canonical("plot.inset.enabled"),
  inset: canonical("plot.inset.geometry"),
  layers: canonical("decor.layers", "Inset graphs of other data, images and tables: placement, curve bindings, axes, cells."),
  polarMode: canonical("plot.coordinateSystem", "Represent the current polar mode as an explicit coordinate system."),
  statMode: canonical("plot.statMode"),
  statHideEmptyLevels: canonical("plot.stat.hideEmptyLevels"),
  statShowGroupN: canonical("plot.stat.showGroupN"),
  statShowSummary: canonical("plot.stat.showSummary"),
  statMarks: canonical("plot.stat.marks"),
  statPicks: canonical(
    "plot.stat.picks",
    "Plot type, columns (saved as [index, label] and re-checked against the dataset on read) and Q-Q/histogram/bar options.",
  ),
  xLim: canonical("axes.x.limits"),
  yLim: canonical("axes.y.limits"),
  xStep: canonical("axes.x.step"),
  yStep: canonical("axes.y.step"),
  xFmt: canonical("axes.x.format"),
  yFmt: canonical("axes.y.format"),
  y2Fmt: canonical("axes.y2.format"),
  plotTitle: canonical("title.text"),
  xAxisLabel: canonical("axes.x.label"),
  yAxisLabel: canonical("axes.y.label"),
  xKey: canonical("bindings.x.channel"),
  yKeys: canonical("bindings.y.channels"),
  groupKey: canonical(
    "bindings.group.channel",
    "P1.5: the live facade's own copy of the durable group-split binding -- see figureDocument.ts's figureDocumentToPlotView/updateFigureDocumentFromPlotView.",
  ),
  facetKey: canonical(
    "bindings.facet.channel",
    "F4.4: the live facade's own copy of the durable facet-by-column binding, same mirrored pattern as groupKey -- see figureDocument.ts's figureDocumentToPlotView/updateFigureDocumentFromPlotView and lib/facet.ts's facetCompositionFromBinding.",
  ),
  y2Keys: canonical("bindings.y2.channels"),
  y2Lim: canonical("axes.y2.limits"),
  y2Scale: canonical("axes.y2.scale"),
  y2Step: canonical("axes.y2.step"),
  y2AxisLabel: canonical("axes.y2.label"),
  yAxes: canonical("axes.yExtra", "Y3, Y4, ... settings (gap audit 4 G11, lib/multiY.ts)."),
  yAxisOf: canonical("series.yAxis", "Channel -> extra Y axis number; an orphan is kept and drawn on Y1 with a note."),
  refLines: canonical("decor.referenceLines"),
  annotations: canonical("decor.annotations"),
  regionShades: canonical("decor.regionShades"),
  shapes: canonical("decor.shapes"),
  seriesStyles: canonical("series.styles"),
  seriesRamp: canonical("series.colorRamp"),
  overlays: canonical("plot.overlays", "Line of fit / smoother / density ellipse options (gap audit 8); null = off."),
  pointLabels: canonical("plot.pointLabels", "Point labels from a column (gap audit 8); null = off."),
  seriesLabels: canonical("series.labels"),
  errKeys: canonical("bindings.errors"),
  seriesOrder: canonical("series.order"),
  hiddenChannels: canonical("series.hiddenChannels"),
  waterfall: canonical("plot.waterfall.verticalOffset"),
  waterfallDx: canonical("plot.waterfall.horizontalOffset"),
  waterfallFill: canonical("plot.waterfall.fill"),
  plotFrame: canonical("plot.frame", "A frame of its own round the plot area (colour, width in points; lib/panelFrame.ts); a panel or a cell of a window holds the same record as its `frame`."),
  axesParked: canonical("plot.axesParked"),
  rowRange: canonical("plot.rowRange", "Worksheet row positions the graph draws (ROW_RANGE_CONTRACT 3.3); null = every row."),
  panelViews: canonical("plot.panelViews", "Each imported panel's own range, scale, step, titles, tick format and grid over the import's, by panel key (docs/panels_own_contract.md)."),
  panelRowRanges: canonical("plot.panelRowRanges", "Each panel's own worksheet row window on a page of panels (ROW_RANGE_CONTRACT 3.6), by panel key."),
  chart: canonical("plot.chart"),
  polar: canonical("plot.polar", "The polar view's options (lib/polarOptions.ts), kept in the document's view like the pie's."),
  pie: canonical("plot.pie", "The Pie window's options (lib/pieOptions.ts), kept in the document's view like the stat options."),
  panelFit: canonical("page.panelFit"),
  pageSetup: canonical("page.setup"),
} satisfies FieldContractMap<PlotView>;

/** PlotSpec remains a reusable recipe whose blocks populate a FigureDocument. */
export const PLOT_SPEC_FIELD_CONTRACT = {
  version: derived(null, "Schema metadata is owned by the recipe serializer."),
  zones: recipe("bindings"),
  mark: recipe("plot.mark"),
  stepMode: recipe(
    "series",
    "Baked into each Y series' `step` override when the spec commits (useGraphBuilder's markSeriesStyle), not stored as separate document identity.",
  ),
  showMarkers: recipe(
    "series",
    "Baked into each Y series' `marker` override when the spec commits (useGraphBuilder's markSeriesStyle), not stored as separate document identity.",
  ),
  display: recipe("series"),
  axes: recipe("axes"),
  page: recipe("page"),
  decor: recipe("decor"),
} satisfies FieldContractMap<PlotSpec>;

/** FigureConfig is a legacy publication projection, not a second authority. */
export const FIGURE_CONFIG_FIELD_CONTRACT = {
  xKey: derived("bindings.x.channel"),
  yKeys: derived("bindings.y.channels"),
  groupCol: derived("bindings.group.channel"),
  xScale: derived("axes.x.scale"),
  yScale: derived("axes.y.scale"),
  title: derived("title.text"),
  xLabel: derived("axes.x.label"),
  yLabel: derived("axes.y.label"),
  style: output("output.stylePreset"),
  fmt: output("output.format"),
  dpi: output("output.dpi"),
  overrides: derived(null, "Flatten canonical axes, legend, decor, and page state only at render time."),
  seriesStyles: derived("series.styles"),
  errors: derived(
    "bindings.errors",
    "Graph Builder's Y-error/X-error wells, threaded into FigureDocument.bindings.errors when opening Publication Preview -- independent of Dataset.errorRoles, since the wells may not be committed to the dataset yet.",
  ),
} satisfies FieldContractMap<FigureConfig>;

/** Preserve FigureDoc identity/freeze semantics while its config becomes a projection. */
export const FIGURE_DOC_FIELD_CONTRACT = {
  id: canonical("id", "Stable identity for save, update, links, and page references."),
  name: canonical("name"),
  datasetId: canonical("bindings.datasetId"),
  config: derived(null, "Legacy FigureConfig is generated from the canonical document during migration."),
  live: canonical("data.mode", "Preserve whether bindings are live or frozen."),
  dataSnapshot: canonical("data.snapshot", "A frozen document must remain renderable without its source dataset."),
} satisfies FieldContractMap<FigureDoc>;

/** FigureSpec is a one-way backend request assembled from document + output options. */
export const FIGURE_SPEC_FIELD_CONTRACT = {
  dataset: derived(null, "Resolve or snapshot bound data when building the render request."),
  x_key: derived("bindings.x.channel"),
  x_time: derived(null, "From the X column format, at request time."),
  x_cat: derived(null, "From the X column's levels, at request time."),
  y_cat: derived(null, "From the left Y columns' levels, at request time."),
  y2_cat: derived(null, "From the second Y axis' columns' levels, at request time."),
  y_time: derived(null, "From the Y columns' format, at request time."),
  y2_time: derived(null, "From the Y2 columns' format, at request time."),
  y_keys: derived("bindings.y.channels"),
  x_log: unsupported("Legacy wire fallback; derive x_scale instead of storing a duplicate boolean."),
  y_log: unsupported("Legacy wire fallback; derive y_scale instead of storing a duplicate boolean."),
  x_scale: derived("axes.x.scale"),
  y_scale: derived("axes.y.scale"),
  x_fmt: derived("axes.x.format"),
  y_fmt: derived("axes.y.format"),
  x_step: derived("axes.x.step"),
  y_step: derived("axes.y.step"),
  y2_keys: derived("bindings.y2.channels"),
  y2_label: derived("axes.y2.label"),
  y2_scale: derived("axes.y2.scale"),
  y2_fmt: derived("axes.y2.format"),
  y2_step: derived("axes.y2.step"),
  x_step_hint: derived(null, "The focused canvas' drawn increment, read at request time (lib/liveTickStepsSpec)."),
  y_step_hint: derived(null, "The focused canvas' drawn increment, read at request time (lib/liveTickStepsSpec)."),
  y2_step_hint: derived(null, "The focused canvas' drawn increment, read at request time (lib/liveTickStepsSpec)."),
  x_ticks_at: derived(null, "The canvas' drawn date / probability tick positions, read at request time (lib/liveTickStepsSpec)."),
  y_ticks_at: derived(null, "The canvas' drawn date / probability tick positions, read at request time (lib/liveTickStepsSpec)."),
  y2_ticks_at: derived(null, "The canvas' drawn date / probability tick positions, read at request time (lib/liveTickStepsSpec)."),
  y_axes: derived("axes.yExtra", "Y3+ axes resolved against the drawn series (lib/multiYWire.ts), with series.yAxis membership."),
  group_col: derived("bindings.group.channel"),
  encoding: derived(
    null,
    "P1.4: built at request time from a Graph Builder spec's color/symbol/label zones (lib/plotEncodingExport.ts). No FigureDocument binding owns it yet -- the editable plot does not carry the encodings.",
  ),
  facets: derived(
    "bindings.facet.channel",
    "F4.4 (export half): the resolved per-panel row partition of bindings.facet.channel, built at render time by lib/figureSpec.ts's buildFacetSpecs -- not a second source of the binding itself.",
  ),
  polar: derived(
    null,
    "Built at request time from the live polar view (lib/polarFigureSpec.ts): the canvas' angle convention, radial range and rings. PlotView.polarMode is the only state; nothing here is stored on the document.",
  ),
  plots2: derived(
    null,
    "G15: built at request time by the Plot stage's own picks (workshops/plots2/plots2Request.ts); a screen-only view (lib/plots2Mode.ts), nothing stored on the document.",
  ),
  excluded_rows: derived(
    null,
    "F4.2c (a): the live dataset's excluded and filter-dropped rows, read at render time from its row state (lib/rowstate.droppedRows) for an encoded request only -- the document stores no row mask.",
  ),
  grey_excluded: unsupported(
    "F4.2c (a): chosen at every export (grayed or omitted, lib/excludedRowsChoice.ts), like grayscale -- never saved with the document.",
  ),
  fmt: output("output.format"),
  style: output("output.stylePreset"),
  dpi: output("output.dpi"),
  transparent: output("output.transparent"),
  error_spans: derived("bindings.errors"),
  width_in: output("output.widthIn"),
  height_in: output("output.heightIn"),
  title: derived("title.text"),
  x_label: derived("axes.x.label"),
  y_label: derived("axes.y.label"),
  series_styles: derived("series.styles"),
  waterfall_offsets: derived(
    "plot.waterfall.verticalOffset",
    "BUG-013: the per-series stagger RESOLVED at render time (lib/waterfallOffset.ts) from the canonical fraction above plus the display list -- Y data units, not a second source of the fraction itself. Nothing here is stored on the document.",
  ),
  waterfall_slots: derived("plot.waterfall.verticalOffset"), // the decade waterfall's slot per series, resolved at render time (lib/waterfallPlan.ts); nothing is stored
  waterfall_x_offsets: derived(
    "plot.waterfall.horizontalOffset",
    "Origin's waterfall X step, RESOLVED at render time (lib/waterfallOffset.ts) from the canonical fraction above plus the display list -- X data units, laid out one x block per series by the backend. Nothing here is stored on the document.",
  ),
  log_offsets: derived(
    "series.styles",
    "P2.3: each plotted series' whole-decade offset, read at render time from its canonical series style (SeriesStyle.logOffset, lib/logOffset.ts) -- not a second copy of it. Nothing here is stored on the document.",
  ),
  curve_offsets: derived("series.styles"), // wave 53: resolved at render time from the styles (lib/curveOffsets.ts); nothing is stored
  analysis_overlays: derived(
    "overlays",
    "Gap audit 6 lane K: which appended series are analysis overlays (fit, band, baseline, peaks), set by lib/figureSpecOverlays when it appends them, so they never feed an auto Y title. Nothing here is stored on the document.",
  ),
  overrides: derived(null, "Flatten canonical axes, legend, decor, and page state only at render time."),
  axis_label_styles: derived("axes.labelStyles"),
  axis_label_offsets: derived("axes.labelOffsets"),
  text_fonts: derived("legend.font"),
  filename: output("output.filename"),
  greyscale: unsupported(
    "P3.3 review (F9): unlike its closest analogue transparent (also export-only, but classified output/output.transparent above), grayscale is deliberately kept OUT of FigureDocument.output -- re-chosen every export rather than saved with the document, so a print-safe PDF and the coloured screen view it came from never disagree about which one 'the' figure is. This is a deliberate CHOICE not to add an output.grayscale field, not an inherent property of export-only fields in general -- reclassify as output('output.grayscale') if that choice is ever revisited.",
  ),
  svg_text_as_paths: unsupported(
    "PR #492: a per-request transport choice made by Copy Figure for its clipboard SVG (glyphs as outlines so the paste needs no installed font). Not a figure property and never stored on the document -- file exports keep editable SVG text.",
  ),
  rasterize_dense_markers: unsupported(
    "A per-export choice made in the export dialog (off by default; vector stays the default): never stored on the document.",
  ),
  origin_page: derived(null, "F-530: from SeriesStyle.originPt.page at request time."),
} satisfies FieldContractMap<FigureSpec>;

export const FIGURE_FIELD_CONTRACTS = {
  PlotView: PLOT_VIEW_FIELD_CONTRACT,
  PlotSpec: PLOT_SPEC_FIELD_CONTRACT,
  FigureConfig: FIGURE_CONFIG_FIELD_CONTRACT,
  FigureDoc: FIGURE_DOC_FIELD_CONTRACT,
  FigureSpec: FIGURE_SPEC_FIELD_CONTRACT,
} as const;
