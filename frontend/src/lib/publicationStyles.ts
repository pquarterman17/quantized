/** Publication wire styles plus their persistence sanitizer. Kept separate from
 * `lib/exportStyles.ts` so FigureDocument persistence never pulls the export's
 * COLOUR RESOLUTION — `color.resolveToHex` and the palette lookup — into the
 * store's import graph.
 *
 * Stated that precisely on purpose: this file's claim used to be the broader
 * "never pulls screen colour code in", and the import below makes that false.
 * `MARKER_SHAPE_VALUES` lives in `lib/seriesStyleCycle.ts`, which also holds
 * `cssVar`/`SERIES_VARS`/`seriesColor`, so persistence does reach a module with
 * colour in it. It is imported anyway rather than restated because the set is
 * DERIVED from the marker cycle and the two sanitizers (this one for the wire
 * style, `plotspec2.ts` for the view style) must not drift about which glyphs
 * exist — and splitting that module in two to make the old wording true would
 * buy a comment with eager bytes. The separation that carries weight is the one
 * from `exportStyles`, and it holds.
 *
 * ROUND 5 restored that separation where round 4 breached it. Round 4 ran a
 * palette COMPARISON here, at load, to give a pre-provenance array a
 * `colorDerived` flag — which put `lib/color.resolveToHex` and `seriesColor`
 * on the persistence path. The comparison read the LIVE palette, because the
 * palette a pin was taken under is recorded in no `.dwk`, FigureDoc,
 * FigureDocument or graph template; a document opened under a theme other than
 * the one it was saved under was therefore classified wrong, and round 4's
 * next save froze that answer permanently. The ambiguity is genuine and
 * unrecoverable from the stored data, so this file does not guess: an
 * unflagged colour stays unflagged and the wire boundary fails closed on it.
 * See `sanitizeExportSeriesStyles` below and BUG-016 round 5. */
import type { ConnectKind, DoubleKind, LineStyle } from "./seriesStyleTypes";
import { validLength } from "./lineStyleSanitize";
import { MARKER_SHAPE_VALUES } from "./seriesStyleCycle";

/** Every line kind this build draws (`dashListUi.DASH_KINDS`, a test holds them together) and the point-only `none`. */
const LINE_KIND = /^(none|solid|custom|dotted|dash(ed|dot(dot)?)|short(dash(dot)?|dot))$/;

export interface ExportSeriesStyle {
  color?: string;
  width?: number;
  /** `none` is the publication-renderer representation of point-only scatter. */
  line?: LineStyle | "none";
  /** The custom dash list when `line` is `"custom"` (points; `calc.figure_dash`), or `"origin"` on a dashed / dotted line. */
  dash?: number[] | "origin";
  marker?: boolean;
  marker_size?: number;
  /** The wire form of `SeriesStyle.markerShape`, mapped to a matplotlib marker
   *  code by `calc.figure._MARKER`. Before this existed the backend hardcoded
   *  `"o"`, so all eight on-screen shapes exported as filled circles while the
   *  canvas drew them correctly (`uplotOpts.ts`'s `markerPaths`). An
   *  unrecognized value falls back to a circle rather than raising, matching
   *  `line`/`step`'s existing degrade-gracefully contract. */
  marker_shape?: string;
  /** One of Origin's other shapes (`SeriesStyle.markerKind`); `marker_shape` then holds its older fallback glyph. */
  marker_kind?: string;
  /** The symbol edge width, points (`SeriesStyle.markerEdgeWidth`). */
  marker_edge_width?: number;
  /** The look of a text symbol (`SeriesStyle.markerTextColor` / `markerTextBold` / `markerTextFont`). */
  marker_text_color?: string;
  marker_text_bold?: boolean;
  marker_text_font?: string;
  /** What a closed symbol shows inside, and the jitter of the symbols (`SeriesStyle.markerInterior` / `jitterX` / `jitterY`). */
  marker_interior?: string;
  jitter_x?: number;
  jitter_y?: number;
  /** `SeriesStyle.markerFill` (gap audit 2 #6): `"hollow"` → matplotlib
   *  `markerfacecolor="none"` (`calc.figure._plot_kwargs`). */
  marker_fill?: "solid" | "hollow";
  /** `SeriesStyle.errorBar` (gap audit 2 #6) → `calc.figure_errorbars`'
   *  `capsize` / `elinewidth` / `ecolor` (points, points, hex). */
  error_cap?: number;
  error_width?: number;
  error_color?: string;
  /** Gap audit 4 G8: the Y error as a band (`calc.figure_errorbars`). */
  error_band?: boolean;
  /** Plan item 24: X and Y errors as a rectangle (`calc.figure_errorbars`). */
  error_box?: boolean;
  /** Plan item 24: label the running total at a stacked series' top edge (`calc.figure_stack_totals`). */
  stack_total?: boolean;
  /** Gap audit 4 G10 symbol details (`calc.figure_symbols`): edge and fill
   *  colours (hex), the fill's opacity 0..1, a symbol every Nth point. */
  marker_edge?: string;
  marker_face?: string;
  marker_alpha?: number;
  marker_every?: number;
  /** Plan item 24 text symbol (`calc.figure_text_symbols`): 1-3 characters per point, font size in points. */
  marker_text?: string;
  marker_text_size?: number;
  /** Per-point text source a graph template keeps (`portableTextFrom`); the export carries the resolved `marker_texts` instead. */
  marker_text_from?: "letters" | "rows" | { name: string };
  /** Plan item 17 line polish (`calc.figure_line_style`): the gap between the line and each symbol
   *  (points), the line drawn over its symbols, and the separation of a double line (points). */
  symbol_gap?: number;
  line_front?: boolean;
  double_line?: number;
  /** The compound kind of a double line: `"thick-thin"` / `"thin-thick"` (absent = two equal strokes; `calc.figure_line_style`). */
  double_kind?: DoubleKind;
  /** Line transparency: the stroke's opacity 0..1 (`calc.figure_line_alpha`); symbols keep theirs. */
  line_alpha?: number;
  /** Row positions of the request's dataset a plain LINE curve leaves out (its "every n-th row"): the line joins the kept points
   *  (`calc.figure_skip_rows`). Wire only, added where the request is built (`lib/figureCurveRows.withSkipRows`), never saved. */
  skip_rows?: number[];
  /** Gap audit 4 G1: the curve's rank in its graph's colour gradient, so a
   *  greyscale export keeps the order (`calc.figure_greyscale`). */
  ramp_rank?: number;
  /** `vs` and `color_by` remain dataset channel indices on the wire. */
  fill?: "under" | { vs: number; above?: string; below?: string };
  color_by?: number;
  colormap?: string;
  /** Gap audit 3 N5: marker size from a channel (`SeriesStyle.sizeBy`, a
   *  dataset channel index like `color_by`) mapped onto `size_range` points
   *  (`calc.figure_sizes`). */
  size_by?: number;
  size_range?: [number, number];
  /** Wave 53: the fixed column range and the square-root map of `size_by` (`calc.figure_sizes`), and the colour scale of `color_by`
   *  (`lib/colorScale.colorScaleWire`, `calc.figure_color_scale`); each is validated where it is drawn. */
  size_min?: number;
  size_max?: number;
  size_scale?: "sqrt";
  color_scale?: Record<string, unknown>;
  /** Gap audit 3 N6: drop lines to the X axis / Y axis (`calc.figure_marks.
   *  apply_drop_lines`) and the spline connect (`calc.figure_marks.spline_dense`). */
  drop_lines?: "x" | "y" | "both";
  /** Wave 53: the look of the drop lines (`calc.figure_drop_look`). */
  drop_color?: string;
  drop_width?: number;
  drop_dash?: "dotted" | "solid" | "dashed" | "dashdot";
  drop_every?: number;
  connect?: ConnectKind;
  /** Item 20: rug ticks on an axis (`calc.figure_series_rug`); length and opacity optional. */
  rug?: "x" | "y" | "both";
  rug_length?: number;
  rug_opacity?: number;
  /** Stepped-line alignment (GAP_PLOTTYPES Graph Builder "step" mark) —
   *  the wire form of `SeriesStyle.step`/`StepMode`; mapped to matplotlib's
   *  `drawstyle` by `calc.figure._plot_kwargs`. */
  step?: "pre" | "post" | "mid";
  /** Wave 50, the look of a bar or an area (`SeriesStyle.fillColor` ... `barWidth`; `calc.figure_bar_look`, `calc.figure_patterns`). */
  fill_color?: string;
  fill_alpha?: number;
  fill_pattern?: string;
  pattern_color?: string;
  pattern_width?: number;
  pattern_gap?: number;
  edge_color?: string;
  edge_width?: number;
  bar_width?: number;
  /** Wave 52 (`calc.figure_bar_kinds`): the baseline of a fill-under, a 100 % stack, and bars side by side. */
  fill_base?: "axis" | number;
  stack_percent?: boolean;
  bar_side?: boolean;
  bar_gap?: number;
  /** Wave 52, the value written on each bar (`calc.figure_bar_values`). */
  bar_value?: "outside" | "inside" | "centre" | "foot";
  bar_value_fmt?: "fixed" | "sci";
  bar_value_digits?: number;
  bar_value_size?: number;
  bar_value_color?: string;
  bar_value_turn?: boolean;
  bar_value_share?: "percent";
  /** F-1270, the labels an imported Origin bar plot carried (`calc.figure_bar_value_origin`). */
  bar_value_origin?: { position: "outside" | "centre"; ratio: number; dx: number; dy: number; percent?: boolean };
  /** `SeriesStyle.bars`: drawn by `calc.figure_bars` as bars from zero. */
  bars?: boolean | "horizontal";
  /** `SeriesStyle.stack`: stacked on the series before it (`calc.figure_bars.stacked_series`). */
  stack?: boolean;
  /** `SeriesStyle.float`: a floating column's low / high end (`calc.figure_bars.floating_series`). */
  float?: "low" | "high";
  /** BUG-014: this series' legend text, used VERBATIM by the renderer
   *  (`calc.figure_labels.series_display_name`) — unit included or not,
   *  exactly as the user typed it, which is the on-screen rule
   *  (`uplotOpts`'s `args.seriesLabels?.[i] ?? "label (unit)"`). Absent = the
   *  renderer derives "label (unit)" from the DATA's own label and unit, which
   *  is every series of every request that predates BUG-014.
   *
   *  DERIVED AT EXPORT TIME, never persisted: `lib/figureSpecSeries.ts`'s
   *  `withSeriesLegends` lays it over whichever style list a request carries,
   *  reading `view.seriesLabels` — which is where a rename actually lives in a
   *  saved document. `sanitizeExportSeriesStyles` below deliberately DROPS it
   *  for that reason: a legend restored from a stale `publication.seriesStyles`
   *  could otherwise outvote the rename the user can still see and edit. */
  legend?: string;
  /** PROVENANCE for `color`, and the ONE key here that is not a wire field
   *  (BUG-016 round 3). `true` = `color` is the PALETTE slot `seriesColor`
   *  produced for this series' display position, a colour the user never
   *  chose; `false` = the user chose it (a swatch pick or a literal).
   *
   *  ABSENT = UNVOUCHED (round 5): an array pinned by a build that predates
   *  this key, where nothing in the document says which of the two its colours
   *  are. Nothing infers it — the palette the pin was taken under is persisted
   *  nowhere, so any comparison is against the palette the READER happens to
   *  have installed, which is a different question (round 4 made that
   *  comparison at load and then froze its answer on the next save; see this
   *  module's header). `toWireSeriesStyles` instead fails closed on a GROUPED
   *  request and omits the colour: an unvouched colour sent to a grouped
   *  export paints every level one hue (round 1's regression), while omitting
   *  it falls back to matplotlib's own cycle, which is what the pre-BUG-016
   *  export did. FLAT requests keep it. Re-pinning the figure — any action
   *  that runs `exportStyles.buildExportStyles` again — records the real
   *  answer and retires the residual for that document.
   *
   *  It exists because a pinned array outlives the state it was resolved
   *  against. Round 2 recovered "derived vs chosen" by re-resolving the live
   *  palette at export time, which is wrong the moment the theme, the palette
   *  preset or the request's display positions move since the pin — and then
   *  a grouped export ships the channel's one hue to every LEVEL, which is
   *  the regression BUG-016 round 1 created. Recording the answer at the
   *  producer (`exportStyles.buildExportStyles`) makes it independent of all
   *  three.
   *
   *  CAMEL-CASED on purpose: every other key here is the snake_case wire
   *  spelling, so this one reads as what it is — document-only. It is removed
   *  at the single wire boundary, `exportStyles.toWireSeriesStyles`, which
   *  every producer of a request's `series_styles` runs its array through --
   *  `figureSpecSeries.ts`, `figurebuilder/legacyFigure.ts` and
   *  `spatialPageExport.ts`. Each of the three has a test asserting no entry
   *  of the request it builds carries this key. */
  colorDerived?: boolean;
}

const object = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

/** Safely restore exact publication-series wire styles from persisted input.
 *
 *  It does NOT infer provenance (BUG-016 round 5). A boolean `colorDerived`
 *  beside a colour is the document's own word and passes through; anything
 *  else — a string, a number, `null`, or the key's absence altogether —
 *  leaves the entry UNVOUCHED, which `exportStyles.toWireSeriesStyles` reads
 *  as "this colour must not reach a grouped export". DROPPING a malformed flag
 *  rather than coercing it is the round-4 fix that stands: `colorDerived: "no"`
 *  is truthy and `null` is falsy, so coercion let a hand-edited or foreign blob
 *  flip provenance in either direction (review F3, measured on the `.dwk` path,
 *  which reached no sanitizer at all before round 4).
 *
 *  Every persistence path that can carry a pinned style array runs through
 *  here: `figuredoc.migrateConfig` for a `.dwk` FigureDoc's `config`,
 *  `figuredoc.loadGraphTemplates` for the saved graph-template store,
 *  `figureDocument` for a canonical document's `publication`, and
 *  `nameKeyedRecipes` for an imported template FILE. None of them reads the
 *  theme, so the SAME stored bytes sanitize identically under every palette —
 *  the property round 4's load-time comparison could not offer, and the reason
 *  re-saving a pre-provenance document can no longer freeze a wrong guess
 *  into it. */
export function sanitizeExportSeriesStyles(value: unknown): (ExportSeriesStyle | null)[] | null {
  if (value === null) return null;
  if (!Array.isArray(value)) return null;
  return value.map((entry): ExportSeriesStyle | null => {
    if (entry === null) return null;
    const raw = object(entry);
    if (!raw) return null;
    const style: ExportSeriesStyle = {};
    if (typeof raw.color === "string") style.color = raw.color;
    // Restored only ALONGSIDE a colour (BUG-016 round 3): the flag describes
    // `color` and says nothing on its own, and letting a lone `colorDerived`
    // through would turn an otherwise empty entry into a non-null one below.
    // A non-boolean is DROPPED rather than coerced or inferred — see this
    // function's doc and the flag's own on `ExportSeriesStyle`.
    if (style.color !== undefined && typeof raw.colorDerived === "boolean") {
      style.colorDerived = raw.colorDerived;
    }
    if (typeof raw.width === "number" && Number.isFinite(raw.width) && raw.width >= 0) style.width = raw.width;
    // A custom list is validated by its readers.
    if (typeof raw.line === "string" && LINE_KIND.test(raw.line)) style.line = raw.line as ExportSeriesStyle["line"];
    if (typeof raw.marker === "boolean") style.marker = raw.marker;
    // Restored alongside `marker`: without this a saved FigureDocument's exact
    // publication styles came back shape-less and every marker reverted to a
    // circle on re-export — the same parity break `marker_shape` was added to
    // close, one layer down (the sanitizer was missed when the field landed).
    // Value-checked like `line`/`step` two lines away, against the SAME set the
    // view-style sanitizer uses: a persisted junk shape must not reach the
    // backend's `_MARKER` table to be silently downgraded there.
    if (typeof raw.marker_shape === "string" && MARKER_SHAPE_VALUES.has(raw.marker_shape)) {
      style.marker_shape = raw.marker_shape;
    }
    if (typeof raw.marker_size === "number" && Number.isFinite(raw.marker_size) && raw.marker_size >= 0) style.marker_size = raw.marker_size;
    if (raw.marker_fill === "hollow" || raw.marker_fill === "solid") style.marker_fill = raw.marker_fill;
    for (const k of ["error_cap", "error_width"] as const) {
      const v = raw[k];
      if (typeof v === "number" && v >= 0 && v <= 100) style[k] = v;
    }
    if (typeof raw.error_color === "string") style.error_color = raw.error_color;
    if (raw.fill === "under") style.fill = raw.fill;
    else {
      const fill = object(raw.fill);
      if (fill && Number.isInteger(fill.vs) && (fill.vs as number) >= 0) {
        // an Origin fill between two plots (F-950): the colours and opacity pass as stored, `calc.figure_fill_apply._two_colours` validates them
        style.fill = fill as { vs: number };
      }
    }
    if (Number.isInteger(raw.color_by) && (raw.color_by as number) >= 0) style.color_by = raw.color_by as number;
    if (typeof raw.colormap === "string") style.colormap = raw.colormap;
    // N5/N6 marks pass through as stored: the backend validates each one (`calc.figure_marks`,
    // `calc.plotting.resolve_style_channels`), and an invalid one draws nothing, never a 500.
    // So do gap audit 4's error band and symbol details (`calc.figure_errorbars`, `calc.figure_symbols`).
    for (const k of ["size_by", "size_range", "drop_lines", "drop_color", "drop_width", "drop_dash", "drop_every", "rug", "rug_length", "rug_opacity", "connect", "error_band", "error_box", "stack_total", "marker_edge", "marker_face", "marker_alpha", "marker_every", "marker_text", "marker_text_size", "marker_text_from", "marker_kind", "marker_edge_width", "marker_text_color", "marker_text_bold", "marker_text_font", "marker_interior", "jitter_x", "jitter_y", "dash", "line_alpha", "double_kind"] as const) {
      if (raw[k] != null) (style as Record<string, unknown>)[k] = raw[k];
    }
    for (const k in raw) if (/^(fill_[cap]|pattern_|edge_|bar_w|size_[ms]|color_sc)/.test(k) && raw[k] != null) (style as Record<string, unknown>)[k] = raw[k]; // wave 50: the look of a bar / an area
    if (validLength(raw.symbol_gap)) style.symbol_gap = raw.symbol_gap; // plan item 17
    if (validLength(raw.double_line)) style.double_line = raw.double_line;
    if (raw.line_front === true) style.line_front = true;
    if (raw.stack === true) style.stack = true;
    if (raw.fill_base === "axis" || (typeof raw.fill_base === "number" && Number.isFinite(raw.fill_base))) style.fill_base = raw.fill_base;
    if (raw.stack_percent === true) style.stack_percent = true;
    if (raw.bar_side === true) style.bar_side = true;
    for (const k in raw) if (/^bar_value/.test(k) && raw[k] != null) (style as Record<string, unknown>)[k] = raw[k]; // wave 52: validated where drawn (`calc.figure_bar_values`)
    if (typeof raw.bar_gap === "number" && raw.bar_gap >= 0 && raw.bar_gap <= 1) style.bar_gap = raw.bar_gap;
    if (raw.float === "low" || raw.float === "high") style.float = raw.float;
    if (raw.step === "pre" || raw.step === "post" || raw.step === "mid") style.step = raw.step;
    // `legend` is NOT restored -- see its own doc on ExportSeriesStyle above:
    // a rename persists in `view.seriesLabels` and is re-laid on every export.
    return Object.keys(style).length ? style : null;
  });
}
