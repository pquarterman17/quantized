// The per-series STYLE vocabulary of a plot — line style, marker shape, step
// alignment, the default-trace preference and the per-channel `SeriesStyle`
// override itself. Moved verbatim out of lib/types.ts (its .ts module-size
// pin, architecture.test.ts) as one self-contained leaf block when audit
// P2.3 added `SeriesStyle.logOffset`; re-exported from types.ts, so no
// importer changed.

import type { ColormapName } from "./colormap";
import type { ColorScaleLook } from "./colorScale";

/** The fill patterns of a bar or an area (one list for the canvas, the export and the legend). */
export type FillPattern = "none" | "forward" | "backward" | "cross" | "horizontal" | "vertical" | "grid" | "dots";

/** Per-channel line style: Origin's dash kinds and `"custom"` (the list in `SeriesStyle.dash`) — a uPlot dash array.
 *  The lengths of every kind are `lib/dashList.ts`. */
export type LineStyle = "solid" | "dashed" | "dotted" | "dashdot" | "dashdotdot" | "shortdash" | "shortdot" | "shortdashdot" | "custom";

/** The app-wide default-trace preference's four values (`store/prefs.ts`'s
 *  `TRACES`, which sanitizes the persisted blob against exactly this list).
 *  Beside `LineStyle`/`MarkerShape` rather than travelling as a bare `string`:
 *  `markers.markerDecision` and `uplotOpts.buildOpts` branch on it BY VALUE. */
export type DefaultTrace = "Line" | "Line + markers" | "Scatter" | "Step";

/** Stepped-line alignment (GAP_PLOTTYPES — Graph Builder "step" mark), the
 *  same three-way vocabulary as matplotlib's `drawstyle` ("steps-pre"/
 *  "steps-post"/"steps-mid") and uPlot's `paths.stepped({align})`:
 *  "post" (uPlot `align: 1`) holds a point's Y value until the NEXT x, then
 *  jumps — the honest default for a right-continuous profile (an XRD
 *  occupancy/SLD layer's value holds from its own x through the next);
 *  "pre" (uPlot `align: -1`) jumps immediately at each point's OWN x, then
 *  holds; "mid" jumps at the x-midpoint between two points (matplotlib
 *  `steps-mid`; uPlot has no built-in "mid" align, so the interactive Stage
 *  uses a small hand-rolled path builder — see `lib/uplotPaths.ts`). */
export type StepMode = "pre" | "post" | "mid";
/** The values of `SeriesStyle.connect` (`lib/connectKinds.ts` lists them with their names). */
export type ConnectKind = "spline" | "monotone" | "bspline" | "segments2" | "segments3";
/** The compound kinds of a double line, left stroke first (the left of the direction of travel). */
export type DoubleKind = "thin-thin" | "thick-thin" | "thin-thick";
export type MarkerShape =
  | "circle"
  | "square"
  | "triangle"
  | "downtriangle"
  | "diamond"
  | "plus"
  | "cross"
  | "star";
/** The shapes Origin has beyond `MarkerShape` (`lib/symbolGeometry.ts`): stored in `SeriesStyle.markerKind`, beside a
 *  `markerShape` that holds the nearest older glyph for a release that does not know them. */
/** What a closed symbol shows inside (item 55, Origin's Symbol > Interior): a dot, a plus, an X, a line across it or half of it in the
 *  FILL colour (the other half in the edge colour). Plain (unset) is `markerFill`'s solid or open. */
export type MarkerInterior = "dot" | "smalldot" | "plus" | "cross" | "hline" | "vline" | "halfleft" | "halfright" | "halftop" | "halfbottom";
export type MarkerKind = "hbar" | "vbar" | "lefttriangle" | "righttriangle" | "hexagon" | "pentagon" | "fivestar";

/** A per-channel styling override for the plot. Keyed in the store by the
 *  dataset *channel index* (stable across show/hide). Any field left unset
 *  falls back to the default (palette color by display position, 1.5 px,
 *  solid). `color` is either a token name (`"--series-3"`, re-themeable) or a
 *  literal hex (`"#ff8800"`, from the custom picker). */
import type { CurveLabels } from "./curveLabels";

export interface SeriesStyle {
  color?: string;
  width?: number;
  line?: LineStyle;
  /** The custom dash list (`line: "custom"`): on / off lengths in points, 1 to 8 of them (`lib/dashList.ts`); or, on a
   *  `dashed` / `dotted` line, the marker `"origin"`: Origin's own lengths of that kind at the line's width (an imported curve). */
  dash?: number[] | "origin";
  marker?: boolean; // draw markers at each data point
  markerSize?: number; // marker diameter in px (default 5); only when marker
  markerShape?: MarkerShape; // marker glyph (default circle); only when marker
  /** The width of the symbol's edge, points (Origin's Symbol > Edge Thickness); unset = auto, today's 1 pt line. */
  markerEdgeWidth?: number;
  /** The inside of a closed symbol (`MarkerInterior`); `lib/symbolPainter.ts` draws it (and the jitter), `markerFill` stays its older fallback. */
  markerInterior?: MarkerInterior;
  /** Jitter (item 55, Origin's Symbol > Jitter): each symbol moves by a seeded random share of the plot's width / height, up to this
   *  fraction (0 to 0.25); the line and the data stay. The same row always moves the same way (`symbolPainter.jitterUnit`). */
  jitterX?: number;
  jitterY?: number;
  /** One of Origin's other shapes (`MarkerKind`); wins over `markerShape`, which then holds its fallback glyph. */
  markerKind?: MarkerKind;
  /** Fill under/between curves (MAIN #13). `"none"`/undefined = no fill
   *  (default). `"under"` fills from the line down to a ZERO y baseline —
   *  uPlot's native `series.fill`/`fillTo` on screen, matplotlib
   *  `fill_between(x, y, 0)` on export. `{vs: <channel>}` fills the band
   *  BETWEEN this series and another plotted channel — uPlot's native
   *  `opts.bands` on screen, `fill_between(x, y, other)` on export. `vs` is
   *  always a dataset *channel index* (the same space `errKeys`/`colorBy`
   *  use); a channel not currently plotted silently drops the band (both
   *  uPlot bands and the export resolver can only fill between two DRAWN
   *  series). Fill colour is always derived from the series' own resolved
   *  stroke colour at a fixed translucency — never a separate stored colour,
   *  unless `above` / `below` (`#rrggbbaa`, the opacity in the colour: the region
   *  above / below THIS series) are given: an imported Origin fill between two plots (F-950). */
  fill?: "none" | "under" | { vs: number; above?: string; below?: string };
  /** Colour-mapped scatter (MAIN #14): colour each plotted point by a THIRD
   *  channel's value instead of a flat series colour. A dataset *channel
   *  index* (any channel, not required to be otherwise plotted) or
   *  null/undefined = off (the normal flat-colour line/marker rendering).
   *  When set, the line AND native points are hidden — a dedicated draw-hook
   *  plugin (`uplotOverlays.colorScatterPlugin`) paints coloured points
   *  keyed to this series' displayed x/y + the channel's values; the export
   *  path draws matplotlib `scatter(c=z, cmap=...)` + a colourbar instead of
   *  `ax.plot`. */
  colorBy?: number | null;
  /** The colour scale of `colorBy` beyond the four colormaps (wave 53, `lib/colorScale.ts`): palette, own stops, fixed range, levels, colours
   *  above, below and for missing values, the key's title and visibility. Absent = the older named-colormap rule, to the pixel. */
  colorScale?: ColorScaleLook;
  /** "Use row states" (G24): draw this series' points in the dataset's per-row
   *  colours and markers (`Dataset.rowStyle`, lib/rowStyle.ts). Absent/false =
   *  as before (the default, so existing figures never change silently). Canvas
   *  `lib/rowStyleSpecs.ts`; export wire `row_colors` / `row_markers`
   *  (`lib/rowStyleExport.ts`, `calc/figure_row_states.py`). */
  rowStates?: boolean;
  /** Colormap for `colorBy` (`lib/colormap.ts`'s named maps — viridis/magma/
   *  gray). Only consulted when `colorBy` is set; default `"viridis"`. */
  colormap?: ColormapName;
  /** Stepped-line alignment (GAP_PLOTTYPES Graph Builder "step" mark) — see
   *  `StepMode`'s doc. Undefined = an ordinary straight-line connector (today's
   *  behavior). Composes with `line` (dash pattern) and `marker`/`width`
   *  (there is still no `line: "none"` sentinel here — a zero `width` is
   *  what draws a marker-only series; `step` only changes the SHAPE of a
   *  nonzero-width connector). */
  step?: StepMode;
  /** Decade offset for a log-y comparison (audit P2.3): the series is DRAWN
   *  at y · 10^k (a whole number k, |k| ≤ 30) and its legend says " ×10^k";
   *  the data are untouched. `lib/logOffset.ts` owns the rule. */
  logOffset?: number;
  /** An offset and a factor of THIS curve, in X and in Y (wave 53, Origin's Offset tab): drawn at `v * factor + offset`; on a log axis the offset
   *  is a number of DECADES (`v * factor * 10^offset`). The data are untouched (the cursor, fits, statistics and exports read the true values).
   *  A waterfall or the SIMS `logOffset` of the same curve is in charge instead. `lib/curveOffsets.ts` owns the rule; wire `curve_offsets`. */
  xOffset?: number;
  yOffset?: number;
  xFactor?: number;
  yFactor?: number;
  /** Read this curve's X on the SECOND (top) X axis: drawn at the bottom coordinate of its top value (`lib/topXCurves.ts`). */
  topX?: boolean;
  /** Draw the series as bars from zero at each X (an Origin column / bar
   *  graph, `OriginCurve.plotType`): `lib/uplotBars.ts` on the canvas,
   *  `calc/figure_bars.py` on export. Markers and the connector are off.
   *  `"horizontal"` (an Origin bar graph) also turns the plot on its side:
   *  X runs up the left axis (`lib/uplotOrient.ts`, `calc/figure_orient.py`). */
  bars?: boolean | "horizontal";
  /** Stack on the running total of the stacked series plotted before this one
   *  on the same Y axis (Origin's stacked column / bar / area): bars start at
   *  that total, a `fill: "under"` area is drawn between it and the new total.
   *  `lib/uplotStack.ts` on the canvas, `calc/figure_bars.stacked_series` on export. */
  stack?: boolean;
  /** On a BAR `stack` series: stack the negative values apart from the positive ones (Origin's, Excel's and matplotlib's diverging stack):
   *  positives climb from zero upward (rightward on horizontal bars), negatives from zero downward (leftward), each on its own running total,
   *  so a mixed-sign stack never overlaps or cancels. Absent = one running total, as before (a file saved earlier keeps its picture); a new
   *  stack and an Origin import set it. All-positive data is drawn identically either way. A 100 % stack and an area ignore it.
   *  `lib/uplotStack.ts` (`stackSignedOf`), `calc/figure_bars.stacked_series` (wire `stack_signed`), `tests/fixtures/wire/bar_signed_stack.json`.
   *  Gated (NEW_SINCE_V050) only where it changes the picture: a negative value in a flagged column (`workspaceValueGates.STACK_SIGNED`). */
  stackSigned?: boolean;
  /** Label the running total at this STACKED series' top edge (plan item 24, Origin's stack "total"):
   *  set it on the top series to total the stack. Canvas `lib/uplotStackTotals.ts`, export
   *  `calc/figure_stack_totals.py` (wire `stack_total`). */
  stackTotal?: boolean;
  /** Where a `fill: "under"` area ends (wave 52, `lib/barKinds.ts`): `"axis"` = the bottom of the axis, a number = that Y value;
   *  absent = zero, as ever. A stacked area keeps its two totals. A log axis cannot draw a baseline at or below zero: the fill then
   *  runs to the bottom of the axis. Canvas `lib/uplotBarKinds.ts`, export `calc/figure_bar_kinds.py` (wire `fill_base`). */
  fillBase?: "axis" | number;
  /** On a `stack` series: draw the whole stack on its Y axis as shares of the stack's sum at each row, 0 to 100 (the data stay the
   *  true values: the cursor reads them). One flagged series makes its axis a share. A row with a negative value or a sum of zero
   *  draws nothing; a log axis draws the stack plain. Wire `stack_percent`. */
  stackPercent?: boolean;
  /** A bar series stands side by side with the other flagged bar series on its axis inside one slot (wave 52, Origin's grouped
   *  columns); the group fills the FIRST member's `barWidth` of the slot and its bars are `barGap` (0..1 of a bar's width) apart.
   *  Absent = bars overlap at one X, as before. Wire `bar_side`, `bar_gap`. */
  barSide?: boolean;
  barGap?: number;
  /** The value written on each bar of a bar curve (wave 52, Origin's data labels of a column), off when absent: beyond the end of the bar
   *  (`"outside"`), inside the end, in the centre or at the foot. A stacked bar shows its OWN value (the total is `stackTotal`), a floating bar
   *  its length, a 100 % stack the true value or, with `barValueShare`, the percent. A label that does not fit inside moves outside, one that
   *  has no room there is left out (`lib/barValues.placeLabel`). Canvas `lib/uplotBarValues.ts`, export `calc/figure_bar_values.py`
   *  (wire `bar_value` ... `bar_value_share`). */
  barValue?: "outside" | "inside" | "centre" | "foot";
  /** The number format of the label (absent = auto: 6 significant figures), its decimals 0 to 8, size in points (4 to 72, default 9),
   *  colour (token or hex, absent = the ink), whether it is turned to run along a vertical bar, and `"percent"` for the share of a 100 % stack. */
  barValueFmt?: "auto" | "fixed" | "sci";
  barValueDigits?: number;
  barValueSize?: number;
  barValueColor?: string;
  barValueTurn?: boolean;
  barValueShare?: "percent";
  /** The data labels Origin drew on this bar plot (F-1270, `lib/barValueOrigin.ts`): position (the text starts at the bar's end, or is centred), the size
   *  as a ratio to Origin's tick size, Origin's label offsets in its units and the `#%` percent format. Read only where `barValue` is absent. Wire `bar_value_origin`. */
  barValueOrigin?: { position: "outside" | "centre"; ratio: number; dx: number; dy: number; percent?: true };
  /** Floating column (Origin's FloatCol): `"high"` on a bar series that directly
   *  follows a `"low"` one on the same Y axis draws each bar from the low
   *  series' value to its own (instead of from zero); the low series draws
   *  nothing itself. An unpaired flag does nothing. `lib/uplotStack.floatLowColumn`
   *  on the canvas, `calc/figure_bars.floating_series` on export. */
  float?: "low" | "high";
  /** A COMPLETE style (a Graph Builder mark, `plotspec.markSeriesStyle`): the
   *  Preferences default trace fills nothing, so an unset `width` draws a line,
   *  an unset `marker` none and an unset `step` a straight line. Absent (every
   *  older saved style) = the default trace fills what is unset, as before.
   *  Read through `markers.seriesTrace` on the canvas, legend and export. */
  explicit?: boolean;
  /** Marker interior (gap audit 2 #6): `"hollow"` draws an open symbol (no
   *  fill, edge in the series colour — matplotlib `markerfacecolor="none"`);
   *  `"solid"` fills it with the series colour, the plain circle included.
   *  Absent = as before (closed glyphs filled, uPlot's white-filled circle).
   *  Open glyphs (plus, cross, star) have no interior either way. */
  markerFill?: "solid" | "hollow";
  /** Symbol details (gap audit 4 G10), all on the closed glyphs a series draws
   *  with `marker` (canvas `markers.seriesPoints`, export `calc/figure_symbols`):
   *  the EDGE colour and the FILL colour (a token or hex; absent = the series
   *  colour), the fill's opacity 0..1 (absent = opaque; the edge stays opaque),
   *  and "symbol every N points": a symbol on every Nth drawn point of the
   *  series in row order (absent or 1 = every point; the line is unchanged). */
  markerEdge?: string;
  markerFillColor?: string;
  markerAlpha?: number;
  markerEvery?: number;
  /** Text symbol (plan item 24, Origin's "Symbol > Unicode"): each drawn point is this 1-3 character
   *  string instead of a glyph, in the series colour, whatever `marker` says. `markerTextSize` is its
   *  font size in pt (4-72, default 10). `markerEvery` still thins it. Canvas `lib/uplotTextSymbols.ts`
   *  (marks chunk), export `calc/figure_text_symbols.py` (wire `marker_text`, `marker_text_size`). */
  markerText?: string;
  markerTextSize?: number;
  /** The look of a text symbol (item 55): its colour (#rrggbb; unset = the series colour), bold, and a generic font
   *  family (`sans-serif` default). Canvas `lib/uplotTextSymbols.ts`, export `calc/figure_text_symbols.py`. */
  markerTextColor?: string;
  markerTextBold?: boolean;
  markerTextFont?: "sans-serif" | "serif" | "monospace";
  /** Per-point text source (plan item 24): "letters" marks the points A, B, C... (AA after Z) and "rows" with
   *  the 1-based SOURCE worksheet row, whatever the filter hides; a number is a channel and `{ name }` a text
   *  column, whose text on that row is the symbol (blank = none). It wins over `markerText`; the size and
   *  `markerEvery` still apply. `lib/markerTextRows.ts` resolves it. */
  markerTextFrom?: "letters" | "rows" | number | { name: string };
  /** DERIVED, never stored: a curve's rank in its graph's colour gradient
   *  (gap audit 4 G1), set by `seriesRampImpl.rampSeriesStyles` so a
   *  greyscale export greys the curves in the gradient's order (wire key
   *  `ramp_rank`, `calc.figure_greyscale`). */
  rampRank?: number;
  /** Error-bar styling for this series' bars (gap audit 2 #6). */
  errorBar?: ErrorBarStyle;
  /** Marker SIZE from a column (gap audit 3 N5): a dataset channel index whose
   *  finite range maps linearly onto `sizeRange` px — `lib/sizescatter.ts`
   *  on the canvas (`colorScatterPlugin`), `calc/figure_sizes.py` on export.
   *  Independent of `colorBy`; the points are drawn whether or not `marker` is
   *  on, and the connecting line (if any) is the series' own. */
  sizeBy?: number | null;
  /** `[min, max]` marker diameter for `sizeBy`; default `DEFAULT_SIZE_RANGE`. */
  sizeRange?: [number, number];
  /** A FIXED column range for `sizeBy` (wave 53): `sizeMin` / `sizeMax` stand for the column's own minimum / maximum, a value outside is
   *  clamped to the end size; `sizeScale: "sqrt"` maps the position along the range through a square root (so the AREA grows with the value).
   *  Absent = the column's own range, linear, as ever. Canvas `lib/sizescatter.ts`, export `calc/figure_sizes.py` (wire `size_min` / `size_max` / `size_scale`). */
  sizeMin?: number;
  sizeMax?: number;
  sizeScale?: "sqrt";
  /** Drop lines (gap audit 3 N6): `"x"` runs each point DOWN to the X axis,
   *  `"y"` LEFT to the Y axis, `"both"` does both. Canvas:
   *  `uplotOverlays.dropLinesPlugin`; export: `calc/figure_marks.apply_drop_lines`. */
  dropLines?: DropLines;
  /** The look of the drop lines (wave 53; absent = today's thin dotted line in the curve's colour, under the curves in the export): colour
   *  (`#rrggbb`), width (0.25 to 8; screen px read as export pt), dash (`DROP_DASHES`) and "every n-th point" (2 and more). Any of them
   *  also draws the export's drop lines over the curves, as the canvas does. Rules `lib/symbolSanitize.ts`, `calc/figure_drop_look.py`. */
  dropColor?: string;
  dropWidth?: number;
  dropDash?: "dotted" | "solid" | "dashed" | "dashdot";
  dropEvery?: number;
  /** The labels on this curve's points (wave 53): what, which rows, format, place, size, font, colour, angle (`lib/curveLabels.ts`). Absent = the
   *  plot-wide setting of an older file (`PlotView.pointLabels`), if any. Layout `lib/pointLabelLayout.ts`, export `calc/figure_point_labels.py`. */
  labels?: CurveLabels;
  /** How the points are joined (gap audit 3 N6, plan item 55's Line tab; absent = straight, a step is `step`):
   *  `"spline"` a natural cubic spline through the points and `"monotone"` a PCHIP curve through them (no
   *  overshoot): both only where X is strictly monotonic, else straight in row order; `"bspline"` a clamped
   *  cubic B-spline over the points as control points (it does not pass through them; any X order);
   *  `"segments2"` / `"segments3"` join the rows only within their group of 2 or 3 (rows 0-1, 2-3 ...). Every
   *  kind breaks at a gap. One rule for the canvas and the export: `lib/connectCurve.ts`, `calc/figure_connect.py`. */
  connect?: ConnectKind;
  /** Rug marks (plan item 20): a short tick per point on the X axis, the Y
   *  axis or both; `rugLength` is a fraction of the plot (0.01-0.25, default
   *  0.04), `rugOpacity` 0.05-1 (default 0.5). Canvas: `uplotRug`; export:
   *  `calc/figure_series_rug.py`. */
  rug?: DropLines;
  rugLength?: number;
  rugOpacity?: number;
  /** Gap to symbol (plan item 17, Origin's Plot Details › Line): the connecting line stops this many
   *  points short of each symbol's edge, so the symbols read cleanly. Absent = the line runs into
   *  them. A symbol skipped by `markerEvery` leaves no gap. Only on a plain line: not bars, stacks,
   *  steps, a spline, or a size / colour map. Canvas `lib/uplotLineStyle.ts`, export
   *  `calc/figure_line_style.py` (wire key `symbol_gap`). */
  symbolGap?: number;
  /** Draw the line IN FRONT of the symbols (wire `line_front`). Absent / false = behind them, today's order. */
  lineFront?: boolean;
  /** Line transparency (plan item 55, Origin's Line > Transparency): the stroke's opacity, 0..1 (absent = opaque).
   *  The line only: symbols, fills and error bars keep their own opacity. Canvas `lib/uplotSeries.ts`, legend
   *  swatch `Stage/LegendSample.tsx`, export `calc/figure_line_alpha.py` (wire `line_alpha`). */
  lineAlpha?: number;
  /** Double line (Origin's compound line): two parallel strokes this many points apart (wire
   *  `double_line`). Absent = one stroke. */
  doubleLine?: number;
  /** How the two strokes of a double line differ (Origin's compound kinds; absent = `"thin-thin"`, two equal strokes).
   *  A thick stroke is two strokes of the line width `THICK_SPREAD` widths apart. Only with `doubleLine`. */
  doubleKind?: DoubleKind;
  /** A histogram series (F-255): the series bins its OWN Y column on these explicit edges and draws edge-to-edge
   *  bars from zero (`lib/histSeries.ts`, export `calc/figure_hist.py`; one rule, `calc/hist_bins.py`). */
  hist?: HistBins;
  /** The look of a BAR or an AREA (wave 50, Origin's Plot Details > Pattern; `lib/barLook.ts` on the canvas, `calc/figure_bar_look.py`
   *  on export, wire keys `fill_color` ... `bar_width`). `color` stays the curve's identity colour; these sit beside it and all are
   *  absent for a figure saved before them (drawn as ever). `fillColor`: a token or `#rrggbb`, or `"none"` (absent = the curve's
   *  colour); `fillAlpha` 0..1 (absent = a bar's 0.7, an area's 0.25); `fillPattern` one of `FILL_PATTERNS` with `patternColor`,
   *  `patternWidth` (pt) and `patternGap` (pt, 2 to 12); `edgeColor` (or `"none"`) and `edgeWidth` (pt) of the border (absent = the
   *  curve's colour and line width, for a bar; an area has none); `barWidth` the share of the slot a bar fills (0.05 to 1, absent 0.6). */
  fillColor?: string;
  /** A colour-map fill (Origin's Pattern > Fill > colour map, F-1360), drawn per bar by the Stat Stage (`lib/barGradient.ts`, export `calc/figure_bar_look.py`, wire `fill_gradient`): `dir` 0 to 7, `stops` 256 colours as `rrggbb` hex digits. Absent = a plain fill. */
  fillGradient?: { dir: number; stops: string };
  fillAlpha?: number;
  fillPattern?: FillPattern;
  patternColor?: string;
  patternWidth?: number;
  patternGap?: number;
  edgeColor?: string;
  edgeWidth?: number;
  barWidth?: number;
  /** The sizes an imported Origin curve was drawn with, in points of ITS page (F-472), kept beside the live ones so an
   *  export can tell them from a size the user set afterwards: a field is Origin's while it still equals this one, and
   *  the page export draws it times the page scale (`calc/figure_page_scale.py`); an edit replaces the live value and
   *  that size is the user's, drawn as typed. Absent = the sizes are the user's (every plot that is not from Origin). */
  originPt?: { width?: number; markerSize?: number; symbolSize?: number; markerEdgeWidth?: number; page?: OriginPageInfo };
  // `symbolSize` is the number Origin's own dialog shows for the symbol (before the shape's size ratio);
  // the curve popup shows and edits it while `markerSize` still equals `originPt.markerSize`. Absent in a file saved before.
  /** The rows this curve draws and analyses (plan item 55, audit row C61): worksheet rows by POSITION, 0-based inclusive, shown 1-based
   *  everywhere. It wins over the plot-wide window (`PlotView.rowRange`) for this curve. ONE resolver, `lib/curveRows.ts`, answers
   *  for the screen, the export and every analysis; its header lists the readers. Absent = as before. Gated at v11. */
  rows?: CurveRows;
  /** The curve is drawn as ARROWS from its (X, Y) points (plan item 55, Origin's Vector plots): `lib/vectorGeometry.ts`
   *  validates it where it is read, `lib/uplotVectors.ts` draws it on the canvas, `calc/figure_vectors.py` in the export. */
  vectors?: VectorSpec;
}

/** One vector curve (`SeriesStyle.vectors`). The columns are channel indices of the curve's dataset. XYXY: an arrow from
 *  (X, Y) to (`x2`, `y2`). XYAM: `angle` and `mag` columns; the angle runs counter-clockwise from +X in `unit` (default
 *  degrees) and, with `space` "screen" (Origin's rule, F-232) the arrow is `mag` x `factor` POINTS long whatever the axes
 *  scale; with "data" it is a displacement in data units. `factor` is a number or "auto" (screen only: the longest arrow
 *  is 40 pt); `anchor` is the point of the arrow that sits on (X, Y). Sizes are points. `colorBy`: a column that colours each
 *  arrow through `cmap` (absent: the curve's colour). */
export interface VectorSpec {
  form: "xyxy" | "xyam";
  x2?: number;
  y2?: number;
  angle?: number;
  mag?: number;
  unit?: "deg" | "rad";
  space?: "screen" | "data";
  factor?: number | "auto";
  anchor?: "start" | "centre" | "end";
  width?: number;
  head?: "tri" | "bar" | "sq" | "ci" | "di";
  headLen?: number;
  headWid?: number;
  open?: boolean;
  colorBy?: number;
  cmap?: "viridis" | "magma" | "gray" | "rdbu";
}

/** A curve's own rows: `from` (default the first row), `to` (default the last; one past the end is clamped to the last row, a
 *  `from` past the end draws and analyses nothing) and `every` (every n-th row counting from `from`; default 1). */
export interface CurveRows { from?: number; to?: number; every?: number }

/** The page an imported single-panel Origin figure came from (F-530), kept beside the sizes it scales: its true size in
 *  inches (`w`, `h`) and the font sizes of its axis titles and legend in points of that page. The figure export sends
 *  them (`origin_page`) so the page comes out at Origin's sizes at any size; read from any series of the plot. */
export interface OriginPageInfo {
  w: number;
  h: number;
  text?: { x_title?: number; y_title?: number; y2_title?: number; legend?: number; tick?: number; tick_y?: number; tick_y2?: number };
  /** The layer's frame as fractions of the page: left, top, right, bottom. Absent = not decoded. */
  frame?: [number, number, number, number];
  /** The plot is one layer of a page of several, drawn on its own (`lib/originLayerAlone.ts`, F-1650): it is exported as the
   *  screen shows it (filling the figure, Origin's sizes as stated), not as the page. Absent = the whole page, as before. */
  part?: true;
}

/** The bin spec of a histogram series, as Origin's histogram layer stores it (begin, end, width) plus what its file
 *  has to say about the three open questions, each an EXPLICIT parameter (no hidden default). `closed`: which
 *  side owns a value on an interior edge ("left" = [a, b), the last bin also takes its right edge; "right" = (a, b],
 *  the first also takes its left edge). `lastBin`, when (end - begin) / width is not whole: "full" draws the last bin
 *  at a full width past `end`, "clip" ends it at `end`, "whole" keeps only whole bins. `norm`: heights as "count"
 *  (default), "probability" (Origin's relative frequency: count / n) or "density" (count / (n * bin width); Origin has no percent). A value outside the edges refuses the series. */
export interface HistBins {
  begin: number;
  end: number;
  width: number;
  closed: "left" | "right";
  lastBin: "full" | "clip" | "whole";
  norm?: "count" | "probability" | "density";
}

/** Which axis a drop line runs to (see `SeriesStyle.dropLines`). */
export type DropLines = "x" | "y" | "both";

/** One series' error-bar look, shared by the canvas (`uplotErrorRange.
 *  styleErrorDraw`) and the export (`calc/figure_errorbars.py`, as the wire
 *  keys `error_cap`/`error_width`/`error_color`). Unset = the defaults both
 *  sides already used: matplotlib `capsize=2`, `elinewidth=1`, series colour. */
export interface ErrorBarStyle {
  /** Cap half-length in points (matplotlib `capsize`); 0 = no caps. */
  cap?: number;
  /** Bar line width in points (matplotlib `elinewidth`). */
  width?: number;
  /** A token (`"--series-3"`) or literal hex; absent = the series colour. */
  color?: string;
  /** Draw the Y error as a translucent band from y - minus to y + plus instead
   *  of bars (gap audit 4 G8), in the error colour at the fill translucency.
   *  The band follows ROW order, one quad per drawn segment, so a descending X
   *  or a hysteresis loop is shaded along the curve, never sorted. X error
   *  bars, if any, are still drawn as bars. */
  band?: boolean;
  /** Draw a point's X and Y errors together as a RECTANGLE (plan item 24, Origin's error "Box"):
   *  a translucent fill with a solid edge in the error colour, in place of crossbars. Needs both an
   *  X and a Y error bound; with only one the bars are kept. Canvas `lib/uplotErrorBox.ts`, export
   *  `calc/figure_errorbars.py` (wire `error_box`). A box wins over `band` when both are set. */
  box?: boolean;
}
