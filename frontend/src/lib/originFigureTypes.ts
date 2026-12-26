// The Origin graph-window wire types (POST /api/import's `figures[]`): one recovered graph window and its decoded
// curve->column bindings. Moved verbatim out of lib/types.ts for its size pin and re-exported from there, so no
// importer changed.

import type {
  OriginCurveSheetNote,
  OriginCurveSheetOmission,
  OriginFigureFidelity,
  OriginSavedPreview,
} from "./originFidelityTypes";

/** One graph window recovered from an Origin project — a plot-state snapshot:
 *  axis ranges + log-scale heuristic, a loose source reference (Origin's graph
 *  windows don't carry an exact curve->column selector, see
 *  `docs/origin_re/opj_figures.md`), a curve count, and surviving annotation
 *  text (titles, peak labels). Matched to an imported dataset client-side
 *  (`lib/originFigures.resolveFigureDataset`). */
/** One decoded curve->column binding of an Origin graph (`.opju` only —
 *  opju_curves; 100% oracle-precision, partial recall, so a figure may carry
 *  fewer curves than it really plots, or none). Letters are Origin column
 *  short names ("A", "B", ...). */
export interface OriginCurve {
  book: string;
  x: string;
  y: string;
  /** A plot drawn from a formula, not from a worksheet (F-1667): its points, `book` and `x` empty, `y` Origin's name for it. */
  function?: { formula: string; x: number[]; y: (number | null)[] };
  /** Plot style decoded from the curve's style record: "line" (Origin
   *  plot:=200), "scatter" (plot:=201), or "line_symbol" (plot:=202).
   *  Absent when the importer cannot recover it from the record — the default
   *  trace then stands for any unrecognized plot type. */
  style?: "line" | "scatter" | "line_symbol" | "drops";
  /** Origin's drop lines (record byte 28 bit 0 = vertical, F-1040 / F-1068; bit 2 = horizontal, F-1120): each point's stick down to the X axis and / or left to the Y axis (`SeriesStyle.dropLines`). `style: "drops"`
   *  is a plot that draws the sticks and nothing else; `dropWidth` is their width in points where the record states one. */
  dropLines?: "vertical" | "horizontal" | "both";
  dropWidth?: number;
  /** The drop lines' own colour "#RRGGBB" where the record states one (F-1120); absent = the plot's colour. */
  dropColor?: string;
  /** Origin's plot color as "#RRGGBB", decoded from the curve style record
   *  (io/origin_project/curve_style_color.py: direct-RGB and classic-palette
   *  ocolors). Absent for "auto/increment" colors and anything undecodable —
   *  the palette default then stands, never a guessed color. */
  color?: string;
  /** Origin's symbol shape (gallery kinds 1-8 mapped to MarkerShape names:
   *  square/circle/triangle/...). Absent when the plot has no symbols or the
   *  kind is unmapped. */
  symbol?: string;
  /** Oracle-verified point sizes from the shared curve record's 1/500-pt
   *  fields (92/92 exact across both containers). */
  lineWidth?: number;
  symbolSize?: number;
  /** Where Origin DRAWS this curve above (or below) its data, in data units (curve_style_offset.py, F-450; never its data): the curve's own
   *  `SeriesStyle.yOffset`, set only on a linear Y axis (on a log axis Origin's unit is not proven). */
  yOffset?: number;
  /** How the curve looks beyond colour, width and shape (io/origin_project/curve_style_look.py,
   *  F-430 on): the line's dash (`"solid"` is stated only where proven), open or solid symbols, the
   *  symbol fill's opacity, and a symbol edge / fill colour that is not the line's. Each is the
   *  `SeriesStyle` field of the same name (`line` for `lineStyle`). */
  lineStyle?: "solid" | "dashed" | "dotted" | "dashdot" | "dashdotdot" | "shortdash" | "shortdot" | "shortdashdot";
  /** Origin's cubic Spline connect (record byte 17 = 9; F-451): the app's natural cubic spline. Other smooth connects are not read. */
  connect?: "spline";
  markerFill?: "solid" | "hollow";
  /** What a closed symbol shows inside (record byte 24 = 4 to 11, F-715): a plus, an X, a line or half in the other colour; 2 is Origin's
   *  dot centre, `smalldot` (F-1800). `markerFill` "hollow" is a symbol with NO body; an open one is "solid" with `markerFillColor`. */
  markerInterior?: "dot" | "smalldot" | "plus" | "cross" | "hline" | "vline" | "halfleft" | "halfright" | "halftop" | "halfbottom";
  /** The symbol's edge thickness in Origin's points where the record states one (byte 310, F-1800); absent = automatic. */
  markerEdgeWidth?: number;
  markerAlpha?: number;
  markerEdge?: string;
  markerFillColor?: string;
  /** The look of a column / bar plot (curve_style_bar.py, F-650 on): `color` is its FILL; `barFill` is "none" for no fill or "gradient" for a fill
   *  that is not one colour (no colour then); `barEdge` its border colour (or "none") and `barEdgeWidth` points; `barPattern` the number of a
   *  proven pattern (3 forward, 6 backward, 9 cross) with `barPatternColor` (absent = the border's) and `barPatternWidth` points;
   *  `barByPoint` a colour per point. */
  barFill?: "none" | "gradient";
  /** A bar filled with a colour map (`opju_bar_gradient.py`, F-1360): the direction (0 to 7) and the 256 colours as `rrggbb` hex digits. Only with `barFill: "gradient"`. */
  barGradient?: { dir: number; stops: string };
  barEdge?: string;
  barEdgeWidth?: number;
  barPattern?: number;
  barPatternColor?: string;
  barPatternWidth?: number;
  barByPoint?: true;
  /** The rows Origin plots of this curve's sheet (0-based, inclusive; `opju_curve_window.curve_rows`): the curve's own rows, `SeriesStyle.rows`. */
  rows?: { from: number; to: number };
  /** A column plot of a plot group: stands side by side with the other flagged plots of its layer (`SeriesStyle.barSide`, `opju_text_bars.py`). */
  barSide?: true;
  /** A bar plot of a STACKED sideways layer (`Stack/Offset` 1): stacked on the flagged plots before it, negatives apart (`SeriesStyle.stack` + `stackSigned`, `opju_text_bars.py`). */
  barStack?: true;
  /** The fill's opacity 0..1 (`/Global/PatternTransparency` as 1 - t / 100: record byte 286, F-659). */
  barAlpha?: number;
  /** A line filled to a later plot of its layer (`curve_style_fill_between.py`, `opju_fill_offset.py`, F-950): the colour of the region above / below this plot, the opacity 0..1, and the offset (0 or 1 = the next plot, k = the kth after it) and the `partner` plot it fills to, named by book and column because the layer plots a column twice where the curve list holds it once (F-1430). */
  fillBetween?: { above: string; below: string; alpha: number; offset: number; partner?: { book: string; y: string } };
  /** The cluster's share of its slot in percent, 10 to 100: Origin's `100 - Gap Between Bars` (record u16 282 / 50, F-795). Absent where the
   *  plot's overlap is not 0 or the gap is over 90. */
  barCluster?: number;
  /** The data labels Origin draws on a column / bar plot (`opju_data_labels.py`, F-1250 to F-1254): what, where (`end` = outside the bar's end), size in Origin points, colour, `#%` format,
   *  offsets in Origin's units. `refused: true` = labels are on but not provable: the page then draws none (`lib/originBarLabels.ts`). */
  dataLabels?: { refused?: true; what?: "y"; position?: "centre" | "end"; size?: number; color?: string; format?: string; offset?: [number, number] };
  /** Plot type beyond the line family: Origin's vertical "column", horizontal "bar",
   *  "histogram" (`.opj`, opj_curves.py `_PLOT_TYPES`); "area", "step" and "column" (`.opju`,
   *  opju_plot_kinds.py); "histogram", "box", "violin" or "strip" (`.opju`, a curve with
   *  no X column, `x` = "": opju_stat_plots.py). Absent for line/scatter and undecoded types. */
  plotType?: "column" | "bar" | "histogram" | "area" | "step" | "step_pre" | "step_mid" | "stacked_area" | "stacked_bar" | "box" | "violin" | "strip" | "half_violin" | "paired" | "ridgeline" | "marginal" | "qq" | "pareto" | "pie";
  /** F-255: a histogram layer of a multi-layer page whose bins are PROVEN (opju_layer_hist_bins.py): drawn as a histogram series (`SeriesStyle.hist`) on its panel. */
  histBins?: import("./seriesStyleTypes").HistBins;
  /** F-483: Origin draws this curve against the row number 1..n (record X id 0); `x` is empty. Only the overlay draws it (`lib/originRowNumbers`). */
  /** Item 55: a proven XYXY vector plot (`opju_float_vector._as_vector_curve`): the end columns of its own sheet and whether its head is open. The apply draws it as `SeriesStyle.vectors`. */
  vector?: { x2: string; y2: string; open?: true };
  xRows?: true;
  /** F-484: the column carries a sampling interval; the X is `xStart + i * xStep` (row i, 0-based) instead of the row number (absent = 1, 1). */
  xStart?: number;
  xStep?: number;
  rowFilter?: { column: string; op: ">" | "<"; value: number; inclusive: boolean }; sizeBy?: string; colorBy?: string; yErr?: string; xRecorded?: boolean; yErrPlus?: string; yErrMinus?: string; xErr?: string; xErrPlus?: string; xErrMinus?: string; errBand?: boolean; // bubble size / colour column (opju_plot_kinds.py); yErr: Y error-bar column, same sheet (opju_error_bars.py), and Origin's other error-bar plots on it: asymmetric Y halves, X bars, a filled Y band; xRecorded: the curve record (.opju token / .opj anchor) names the X, so it beats nearest-preceding-X (A2) ; rowFilter (B-37): the book's proven worksheet data filter, drawn as the curve's row subset (lib/originRowFilter.ts)
}

/** A box page's one look (`io/origin_project/opju_box_look.py`): every colour `#RRGGBB`, widths and symbol sizes in ORIGIN points (F-885, F-887),
 *  each only where the file states it (they scale with the page). `boxes` (F-955): boxes of different colours, the keys each box changes
 *  against the look above, one entry per curve in order. */
export interface BoxPageLook {
  /** `fill` and `alpha` are absent on a no-box or dots-only look (`style`): there is no rectangle to fill. */
  fill?: string; alpha?: number; edge: string; whisker: string; median: string; outliers: string;
  /** `none`: Origin's BoxStyle 0 (no rectangle, one whisker bar); `dots`: dots-only box type (`opju_box_bare_look.py`, F-1301, F-1303). */
  style?: "none" | "dots";
  /** A dots-only layer's raw points: spread as a share (`DataWidth` / 100), size in points, shape. */
  points?: { where: "over"; jitter: number; size: number; shape: string };
  /** The layer's connect line: `group` = Origin's automatic colour (each line in the colour of its first box). */
  connect?: { what: "mean" | "points"; color: string; width: number };
  /** `opacity` below 1: the symbol's Origin transparency (AutoAlpha 0, F-1160). */
  outlier_mark?: { shape: string; edge: string; fill: string; size?: number; opacity?: number };
  /** The symbol of the outliers beyond 3 IQR of the box, when Origin's Extreme node differs from the outlier one (F-1012). */
  extreme_mark?: { shape: string; edge: string; fill: string; size?: number; opacity?: number };
  mean?: { shape: string; edge: string; fill: string; size?: number };
  percentiles?: { p: 1 | 99 | "min" | "max"; shape: string; edge: string; fill: string; size?: number }[];
  widths?: { whisker?: number; caps?: number; median?: number; edge?: number };
  /** The automatic whisker cap (unset in the file) as a share of the category pitch: 0.1 x BoxWidth / 100 (`opju_box_cap.py`, F-1485). */
  cap_pitch?: number;
  /** The drawn box as a share of the category pitch: BoxWidth x (1 - Gap) (x (1 - Overlap) with SubgroupColLabel 3), only where the file proves it (`opju_box_spacing.py`, F-1500). */
  box_frac?: number;
  boxes?: Partial<Omit<BoxPageLook, "boxes" | "widths" | "style" | "points" | "connect">>[];
}

export interface OriginFigure {
  name: string;
  /** The axis lines the layer draws, said only when not all four (`opju_axis_lines.py`, F-1260). */
  axis_sides?: ("bottom" | "top" | "left" | "right")[];
  /** Tick-label decimal places Origin fixes per axis (`opju_axis_lines.py`, F-1262). */
  tick_decimals?: { x?: number; y?: number };
  /** F-480: Origin plots only these rows (0-based, inclusive) of every curve of this single-figure page (`opju_curve_window.py`); the apply sets `PlotView.rowRange` to it or refuses (`store/originApplyWindow`). */
  row_range?: { from: number; to: number };
  /** F-1604: one half of a layer split over its two Y scales (`opju_second_axis_fields.py`); `originDoubleY` keeps the halves together. */
  second_y_pair?: boolean;
  /** Origin lists this layer's bar group before its lines, so the lines lie over the bars (`lib/originPanelPairs.barsBeneath`). */
  bars_beneath_lines?: boolean;
  x_from: number;
  x_to: number;
  x_log: boolean;
  y_from: number;
  y_to: number;
  y_log: boolean;
  source_hint?: string;
  n_curves: number;
  coordinates?: "polar"; map?: import("./originMapSpec").OriginMapSpec; ternary?: import("./originMapSpec").OriginTernarySpec; bar_layout?: "grouped" | "stacked" | "percent"; bar_categories?: boolean; pie?: import("./originMapSpec").OriginPieSpec; // bar_layout: Origin's several column series side by side / stacked (to 100 %) per X, the Stat Stage bar chart (opju_bar_kinds.py)
  /** A heatmap's colour scale, its colour-bar layer (`map_colorbar_of`: the layer number of the map it is the bar of) and the
   *  bar's title (`map_colorbar_title`, on the map's layer); `opju_map_scale.py` / `opju_map_colorbar.py`. */
  /** A violin layer of a multi-layer page (`opju_stat_layer.py`, F-560): the page draws it as a statistics panel. Its curves stay in
   *  `curve_sheet_omitted`, so a reader without the panel draws the layer left out, as before. */
  stat_layer?: { kind: "violin"; book: string; ys: string[] };
  /** A refused stat layer whose plots sit on a right-hand Y (`opju_stat_right_y.py`, F-965): the columns on each axis. With the range below the Stat Stage draws the right axis (F-967). */
  stat_right_y?: { left: string[]; right: string[] };
  /** The right Y axis's own range of that refused layer (`opju_right_axis_range.py`, F-970); absent when it has none (the layer is then refused). */
  stat_right_y_range?: { from: number; to: number; step: number };
  map_scale?: import("./originMapSpec").OriginMapScale; map_colorbar_of?: number; map_colorbar_title?: string;
  annotations: string[];
  /** Positioned floating text (Origin Text objects) at DATA coordinates —
   *  the text box's top-left corner, multi-line text "\n"-joined. Only
   *  objects whose position decoded are listed (never guessed); the same
   *  text also appears (per line) in `annotations`. Applied to the store's
   *  plot `annotations` by applyOriginFigure. */
  annotation_marks?: {
    text: string; x: number; y: number; anchor?: "tc" | "bc" | "cc" | "tr" | "bl" | "br"; font?: number; color?: string;
    /** F-1150: Origin stores this note's corner outside the layer's frame (a caption under the axis, a tag above the frame) and the
     *  header box proves it, so it stands there: the apply never pulls it back inside (`clampIntoAxis`). */
    off_frame?: boolean;
    /** F-1001 to F-1005: the angle in degrees, counter-clockwise; the note's frame (`stroke`, `fill`, `opacity`) and its line width in points. */
    rot?: number; frame?: { stroke?: string; fill?: string; opacity?: number }; frame_pt?: number;
  }[];
  /** A box / violin / strip page's tick-label RULE (F-387): the row of a column's labels the category axis reads its text from,
   *  and the prefix put in front of it (absent when empty). The text itself is read live off the drawn columns. */
  stat_label_row?: "comments" | "long_name";
  stat_label_prefix?: string;
  /** F-1321: the names an axis takes from a worksheet dataset it does not plot, at the tick positions 1, 2, 3 ... (`x` / `y`). */
  tick_names?: { x?: string[]; y?: string[] };
  /** Labels the author typed on single ticks, as the app's typed ticks (F-1701). */
  typed_ticks?: { x?: { at: number[]; labels: string[] }; y?: { at: number[]; labels: string[] } };
  typed_ticks_not_drawn?: string[];
  number_format_not_drawn?: string[];
  /** "comments" when the page groups its plots by the Comments row: a run of equal comments is one group (F-388). */
  stat_group_row?: "comments";
  /** True when the page shows its TOP labels with the Comments row: the header band over the frame (F-1302, F-1480). */
  stat_header_band?: true;
  /** True when box k sits at x = k on this page, so notes in its units can be drawn on the box axis (F-386, F-389). */
  stat_boxes_at_k?: boolean;
  /** The pitch inside a group of boxes (in slots) when the page's bracket ends prove it (F-428); absent = the boxes sit at the integers. */
  stat_group_pitch?: number;
  /** A box / violin layer's own box settings from its `_BCO2` block, each present only when proven (F-600 to F-609): `whisker` is Origin's
   *  `WhiskerRange` (0 none, 4 SD, 5 SE, 6 coefficient x IQR, 7 min to max), `box_range` 2 = the 25 to 75 percent box, `whisker_coeff` the
   *  IQR coefficient, `outliers` whether Origin draws them, `box_type` 0 box / 1 dots / 2 box over dots / 3 and 4 dots beside it / 5 bar,
   *  `box_style` 0 none / 1 box / 2 I-shaped / 3 diamond / 4 notched, `mean` its mean marker (effective), `symbols` the other enabled percentile
   *  symbols, `symbol_size` their size in points, `quantile` "default" = Origin's own rule on every plot of the page. */
  /** One look for every box of the layer, set only where the file proves all of it (`io/origin_project/opju_box_look.py`): every colour `#RRGGBB`. */
  box_look?: BoxPageLook;
  hist_stacked?: boolean; // a multi-column histogram layer drawn stacked (layer record byte 104 bit 0x20, F-824): the stage's histStack
  hist_side?: boolean; // a multi-column histogram layer drawn side by side in each bin (grouped, page record byte 177 bit 0x80 clear, F-1130): the stage's histSide
  stat_box?: { whisker: number; box_range: number; whisker_coeff: number; outliers: boolean; box_type: number; box_style: number; mean: boolean; symbols?: string[]; symbol_size?: number; quantile?: "default"; connect_data?: boolean; data_width?: number | null };
  /** The page's visible significance brackets (F-427): two arms from `(x1, y1)` and `(x2, y2)` to the level `bar`, and the bar between them, data units. */
  stat_brackets?: { x1: number; y1: number; x2: number; y2: number; bar: number }[];
  /** F-366: labels Origin pins to the PAGE that no layer frame holds (the "(a)" above a panel), pinned to this panel:
   *  `u` / `v` are the box's top-left corner as fractions of THIS layer's frame (negative above / left of it). Drawn by the
   *  stage's page text layer. Absent = none. */
  page_notes?: { text: string; u: number; v: number; font?: number; color?: string }[];
  /** Origin's real axis titles, decoded from the graph's title text objects
   *  (io/origin_project/figures.py). "" / absent = none decoded (the plot then
   *  falls back to the data-derived label). Applied by applyOriginFigure. */
  x_title?: string;
  y_title?: string;
  /** Secondary-Y axis title (double-Y graphs); decoded but not yet wired. */
  y2_title?: string;
  /** `true`: Origin HIDES this axis title (its `show` = 0, proven by the title object's flag, F-330). Absent = not proven
   *  (undecoded, a `.opj`, an object with no flag), never "shown". A proven-hidden axis has no title text. */
  x_title_hidden?: boolean;
  y_title_hidden?: boolean;
  y2_title_hidden?: boolean;
  /** `true`: the title is Origin's own automatic one (`%(?X)` / `%(?Y)`), now the first curve's name in `*_title` (F-500). */
  x_title_auto?: boolean;
  y_title_auto?: boolean;
  y2_title_auto?: boolean;
  /** The plot's own title text object (a CDF page's "CDF Plot of B"; F-141), when the file proves it. */
  plot_title?: string;
  /** `false`: Origin's page draws no legend (a CDF page F-149, a layer with no shown Legend object F-501); absent = the file says nothing. */
  show_legend?: boolean;
  /** A dots-plus-a-line-per-row box page restored as a paired plot (F-1236): the connect line's width in points and colour (`opju_connected_pairs`). */
  pair_line?: { width: number; color: string };
  /** A marginal page's decoded histogram bins per strip (F-160): the top strip is X, the right strip Y. */
  /** A normal Q-Q page's Stat Stage options (F-170): sample on X, the mean-and-SD line, the normal-theory band. */
  qq?: { orientation?: string; line?: string; band?: { method: string; level: number }; stats?: string[]; pointColor?: string; lineColor?: string; bandColor?: string; lineDash?: string; bandDash?: string; legend?: string[] };
  bin_x?: { width: number; start: number };
  /** A folded marginal page's TOP strip kind (opju_marginal.py: `"box"` = both strips box, F-894); absent = histogram strips. */
  marginal_strip?: "box" | "histogram";
  /** The right strip's kind when it differs from the top's: a box and a histogram strip on one page (F-899). */
  marginal_strip_right?: "box" | "histogram";
  /** A one-layer histogram page's own bins (opju_hist_page_bins.py, F-805): Origin's begin, last edge and width. */
  hist_bins?: { begin: number; end: number; width: number };
  /** A ridgeline page's decoded styling (opju_ridgeline_style.py, F-241 to F-243): legend drawn, ridge fills, overlap in row spacings, a shown x title. */
  ridge?: { legend?: boolean; colors?: string[]; overlap?: number; title?: string; x_hidden?: boolean };
  /** A Pareto page whose own table object holds the Pareto mode's Count / Percent / Cum % cells (opju_pareto.py). */
  pareto_table?: boolean;
  /** The Pareto page's right axis title: the long name of the column proven to be its cumulative line (opju_pareto.py, F-196). */
  pareto_right_title?: string;
  /** The Pareto page's bar fill / cumulative line colour (`#rrggbb`) when the user changed it from Origin's default (opju_pareto_colors.py). */
  pareto_bar_color?: string;
  pareto_line_color?: string;
  /** The cumulative line's dash kind when the page's curve record states a non-solid one (F-930). */
  pareto_line_dash?: import("./statQQLooks").QQDash;
  /** A Pareto page's text sizes in points of Origin's page (`opju_pareto_text.py`, F-995): each key only when proven. `tick` is the left (value) axis' numbers, `tick_x` the bottom's, `tick_y2` the right's; `axis_title` the left title, `right_title` the right one. The Stage draws one tick size and one axis-title size (`lib/originStatText.ts`). */
  pareto_text_pt?: { tick?: number; tick_x?: number; tick_y2?: number; axis_title?: number; right_title?: number; plot_title?: number };
  /** An older ParetoBin page (opju_paretobin.py, F-920): the line on the bar centres, the sheet's category order kept (set only
   *  when the sort would reorder it), and the right axis top (set only above 100). */
  pareto_centre_line?: boolean;
  pareto_keep_order?: boolean;
  pareto_right_max?: number;
  bin_y?: { width: number; start: number };
  /** Per-curve legend labels (1-based curve order): either hand-edited
   *  literal text, or Origin's auto template (`%(n)`, optionally prefixed by
   *  a `\l(n)` swatch marker) — resolved to the bound curve's display name by
   *  `resolveLegendTemplate` before it reaches `seriesLabels`, in
   *  `figureChannelSelection` (curve-binding order, count-compatible prefix
   *  only — see its doc) and the cross-book overlay (`buildOverlayDataset`/
   *  `overlayCurveLabels`). */
  legend_labels?: string[];
  /** Indices of `curves` the layer's legend text does not name: each gets an empty caption, which the legend drops as a row (F-501). */
  legend_unlisted?: number[];
  /** The plots (0-based, as `legend_labels` counts them) in the order the layer's one legend text lists them (F-872); absent: plot order. `originLegendState` turns it into the legend's row order. */
  legend_order?: number[];
  /** Set when Origin draws the legend ABOVE the frame: how it aligns on the frame (0 left, 0.5 centre, 1 right). */
  legend_above?: number;
  /** The legend entries on one line of Origin's legend text, when more than one. */
  legend_columns?: number;
  /** The layer's legend boxes told apart (F-750): each box's plots (0-based, as `legend_labels` counts them) and its top-left in data coordinates, the first box first. Absent: one merged legend. */
  legend_boxes?: { plots: number[]; pos: { x: number; y: number } }[];
  /** The Legend object's own TITLE — its non-swatch header line(s) (decode
   *  #52; `io/origin_project/figure_text._parse_legend_title`). "" / absent =
   *  the legend carries no title line. Strictly the Legend object's OWN text,
   *  never a nearby floating `Text` annotation (those stay in
   *  `annotation_marks` at their own decoded position). `applyOriginFigure`
   *  threads it to `PlotView.legendTitle`; the static legend draws it as a
   *  bold header. */
  legend_title?: string;
  /** Origin's decoded major-tick increment for this axis
   *  (`io/origin_project/figures.py`/`figures_opju.py`, oracle-verified). On a
   *  LOG axis this is a LINEAR value step, not a log10/decade multiplier
   *  (verified against PNR.opj Graph50: y in [0.7139, 1.2732], y_step 0.1 ->
   *  ticks 0.8/0.9/1.0/1.1/1.2). null/absent = undecoded; `fixedLogAxisSplits`
   *  then falls back to a "nice number" linear step. */
  x_step?: number | null;
  y_step?: number | null;
  /** The Origin legend box's top-left corner at DATA coordinates (same
   *  position model as annotation_marks; log axes decoded in log10 space).
   *  null/absent = no legend or position not decoded (never guessed).
   *  applyOriginFigure maps it to the nearest legend corner preset. */
  legend_pos?: { x: number; y: number } | null;
  /** Decoded curve bindings, when the importer recovered any. */
  curves?: OriginCurve[];
  /** 1-based layer index within the graph window (multi-layer .opj windows
   *  emit one figure per layer; absent/1 = single-layer or unknown). */
  layer?: number;
  /** This layer's frame rect on the page, in Origin page units
   *  (`figure_geometry.opj_layer_frame`/`opju_layer_frame`). null/absent =
   *  undecoded (older/composite/embedded layer variants) — never guessed.
   *  Drives the spatial multi-panel apply (`lib/originPanels.ts`). */
  frame?: { left: number; top: number; right: number; bottom: number } | null;
  /** True when the layer lies wholly outside its page (`figure_geometry.layer_off_page`, F-370):
   *  Origin shows and prints nothing of it, so it is no panel of the page. */
  off_page?: boolean;
  /** The page's other layers whose axis record could not be read (`opju_unread_layers.py`, F-1669): named, not drawn. */
  layers_not_read?: number[];
  /** The layer holds a heatmap or contour whose data could not be bound (`opju_map_plots.py`): its curves draw without it. */
  map_plot_not_decoded?: boolean;
  /** App-side: the numbers of the layers read as this one (`lib/originSharedAxes`). */
  layers_joined?: number[];
  /** App-side: the curve whose X names the automatic X title, where layers read as one do not all show a title. */
  x_title_curve?: number;
  /** The graph page's (width, height) in the SAME page units as `frame`
   *  (`figure_geometry.opj_page_size`, `opju_page_record`). null/absent = not
   *  decoded/implausible — never guessed. Shared by every layer of one page. */
  page?: { width: number; height: number; resx?: number; resy?: number } | null;
  /** The font size, in points of the page, of this layer's axis titles and legend (`x_title`, `y_title`, `y2_title`, `legend`; F-471) and title (`plot_title`; F-1614).
   *  A key is there only when its object states a size. Origin's unit: `text_pt` over the page's `resx` is the text's true size. */
  text_pt?: { x_title?: number; y_title?: number; y2_title?: number; legend?: number; plot_title?: number; tick?: number; tick_y?: number; tick_y2?: number };
  /** Filled region-shape objects (`Rect*` bands, decode-plan #41) at DATA
   *  coordinates, `.opj` only (`opj_shapes.py`). `fill` is "#RRGGBB" or null
   *  (undecoded: skipped by `originRegionShades`, never guessed). */
  region_shades?: { x1: number; x2: number; y1: number; y2: number; fill?: string | null }[];
  /** The reference lines the layer draws at a typed value (Axis dialog > Reference Lines; `opju_ref_lines.py`, F-1560): the axis,
   *  the value in that axis' data units, and the look the file states (`width` in points); `edge`: the axis begin ("from") or end ("to"), a
   *  line on the frame's own edge, with no value of its own. `lib/originRefLines.ts` applies them. */
  ref_lines?: { axis: "x" | "y"; value?: number; color?: string; width?: number; dash?: "solid" | import("./objectLookRead").DashKind; edge?: "from" | "to" }[];
  /** What of the layer's reference lines is NOT drawn: "label" (a line's text), "formula" (placed by a formula), "fill" (a filled band), "unread", "layer" (a layer the plot cannot carry). */
  ref_lines_not_drawn?: string[];
  /** `arrow` marks carry the decoded arrowhead (`head`, Origin's units: not drawn yet). */
  data_marks?: {
    kind: "rect" | "arrow"; x1: number; y1: number; x2: number; y2: number; stroke?: string; width?: number;
    head?: { length: number; angle: number; open: boolean };
  }[];
  /** Lines, arrows, rectangles and ellipses drawn on the page, in this layer's data units, with the style the
   *  file states (`opju_drawn_shapes`); an arrow's head is at its end (x2, y2). */
  drawn_shapes?: {
    kind: "line" | "arrow" | "rect" | "ellipse" | "curve"; x1: number; y1: number; x2: number; y2: number; name?: string;
    /** A curved arrow (F-1006): 24 points of Origin's Bezier, drawn as the app's smooth line, its heads in `look.hd`. */
    pts?: [number, number][];
    stroke?: string; width?: number; dash?: boolean; fill?: string; opacity?: number;
    /** "both": heads at the start and the end (the app draws both: `Shape.look.hd`). */
    head?: "both";
    /** A line whose ends are Origin's cross bars (F-760): `hd` the ends and `hk: "bar"`, as the shape popup writes them. */
    look?: import("./types").Shape["look"];
  }[];
  /** Drawn objects left out, by reason (`outside`, `head_outside`, `curve`, ...): never drawn, never guessed. */
  drawn_shapes_refused?: Record<string, number>;
  /** Origin's scale type of an axis that is neither linear nor log10 and that the app draws (`opju_scale_wire.py`, F-831); the axis opens on the matching scale (`lib/originScaleType.ts`). */
  x_scale_type?: OriginScaleType;
  y_scale_type?: OriginScaleType;
  /** Axes whose type the app cannot draw (`"y offset_reciprocal"`): drawn linear / log as before, listed as an omission. */
  axis_scale_not_drawn?: string[];
  /** Objects placed by a fraction of the axis (marks, shapes, legend) left out because the axis is not linear / log10 (count). */
  scale_marks_not_drawn?: number;
  /** Conservative decoder coverage assessment. `exact` is reserved for a
   *  future saved-preview/oracle comparison gate; current imports normally
   *  report `best_effort` with explicit omissions. */
  fidelity?: OriginFigureFidelity;
  /** Original CRC-validated PNG bytes saved inside this exact Origin graph
   *  page. Shared by every layer of the page; never recompressed. */
  saved_preview?: OriginSavedPreview;
  /** `.opj` only, present only when non-empty: see `OriginCurveSheetNote`. */
  curve_sheet_notes?: OriginCurveSheetNote[];
  /** `.opju` only, present only when non-empty: see `OriginCurveSheetOmission`. */
  curve_sheet_omitted?: OriginCurveSheetOmission[];
}

/** The scale types the importer sends (`opju_scale_type.SCALE_NAMES`, those `opju_scale_wire.DRAWN` lists). */
export type OriginScaleType = "probability" | "probit" | "reciprocal" | "logit" | "ln" | "log2";
