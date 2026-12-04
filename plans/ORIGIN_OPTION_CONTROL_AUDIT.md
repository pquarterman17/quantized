# Origin options and their controls: audit

**Status:** Evidence appendix. **Parent:** `ORIGIN_FEATURE_GAP_PLAN.md` (items 52 to 61 book every gap; its Owner
gates hold the defaults taken).
**Created:** 2026-12-03, at the owner's request: every option the decoder knows from Origin files should have an equal
control in quantized, as Origin's line width has one.
**Baseline:** `origin/main` at `c382498df`

---

## How to read this file

One row is one option that an Origin file can hold, as the decoder, its ledger (`docs/origin_re/ledger/`) or Origin's own
property tree names it. The question is not whether the importer draws it, but whether a user can make the same thing on
their own data with a control in quantized.

| Verdict | Meaning | Rows |
|---|---|---|
| Have | A control with the same reach | 109 |
| Partial | A control with a smaller range, or in only some places | 101 |
| Import only | An imported page draws it; no control sets it | 20 |
| Missing | No control and, in most cases, no drawing | 74 |
| Unsure | Origin has to be asked first | 2 |
| Not applicable | Nothing a user would set | 5 |
| **All** | | **311** |

Rows closed since are marked Have with their PR and the counts follow them; the text above each table is that of 2026-12-03.

How it was checked: the code was read for every row (the search words stand in the notes of the missing ones). In the
running app, on a plain CSV, the curve, axis and legend popups, the worksheet menus, the statistics view, the polar view,
the note and arrow menus and the plot type gallery were opened and compared with these rows. The two largest findings were
measured there: a statistics plot is the same picture, to the pixel, before and after a new range, a log scale, the grid
and both axis titles are set, and again after a note, a rectangle and a reference line are added; and two bar curves are drawn over each other, with the first and last bar cut at the frame.
Export behaviour was read from the code, not run. Paths are relative to `frontend/src/` unless they start with `src/` or
`docs/`; line numbers are those of the baseline. "PD" is the Plot details popup that a double-click on a curve opens,
"Stat" the statistics view (Plot > Curves & legend > Toggle statistics view), "W/" `components/Stage/worksheet/`.

---

## Curves on an X-Y plot

28 have, 23 partial, 3 import only, 11 missing.

### Line

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C2 | Line > Color list / increment by curve | Partial | 55 | located (F-545: group record not decoded; tree `LineColorList`, `Increment/*`) | Plot > "Color gradient..." (`commands/plotStyleCommands.ts:24`, also graph right-click `plotMenu.ts:373`) -> `ColorGradientDialog.tsx` | Spreads ONE of 6 maps (viridis, plasma, magma, cividis, coolwarm, turbo) over the N curves, optional reverse / order by number in legend. No user colour list, no Origin palettes, no "by first".; Default colours are the fixed 8 `--series-n` tokens. |
| C4 | Line > Style (dash) | Partial | 55 | yes (`lineStyle`; F-430) | PD > Line > "Line style" segmented, `LineTab.tsx:89` | solid, dashed, dotted. Origin: 7 dash kinds + custom list (101).; F-430/F-435: dash-dot kinds are drawn dashed, 101 solid. |
| C5 | Group increment: dash list, symbol list (stepped by curve) | Partial | 55 | located (F-545; tree `LineStyleList`, `ShapeList`, `CustomLineStyleList`) | Preferences > Plot > "Vary dash and marker" + "Subgroup size", `components/overlays/PlotStylePrefRows.tsx:47,51` | One fixed cycle: dash `solid, dashed, dotted`, 8 marker shapes (`lib/seriesStyleCycle.ts:86,100`). No user-defined list, no "increment by first".; Switch is a preference, not on the curve or the graph. |
| C6 | Line > Connect: Spline | Partial | 55 | yes (`connect:"spline"`, F-451) | PD > Marks > "Connect", `SeriesMarkMapControls.tsx:144`; preset "Spline + symbol" `lib/plotTypePresets.ts:37,154` | Natural cubic only, X strictly ascending, <= 20,000 pts. Origin also has B-spline, Bezier, monotone (F-451 not mapped).; The control sits on the Marks tab, not the Line tab. |
| C7 | Line > Connect: Step (pre / mid / post) | Partial | 55 | yes (`plotType` step, step_pre, step_mid) | (a) Figure Builder > Series > "mode: Step" + "step align" `workshops/figurebuilder/SeriesPropertiesPanel.tsx:93,105`; (b) Plot > Plot type... preset "Step line" `plotTypePresets.ts:35,152` (post only, all curves); (c) Graph Builder step mark `workshops/graphbuilder/GraphBuilderPanel.tsx:162` | pre / mid / post all exist.; Not in Plot Details: a user who double-clicks a curve cannot set step or its alignment. |
| C9 | Line > Connect: segments (2-pt, 3-pt, "connect by subset") | Missing | 55 | located (F-046: values 2/3 not read; tree `Line/ConnectBySubset`) | none | Search: `segment`, `ConnectBySubset`, `connect`, `subset` over components, store, lib, commands: only spline notes and unrelated hits. |
| C12 | Line > Double (compound) line | Partial | 55 | located (tree `LineCompoundStyleList`) | PD > Line > "double", `SeriesLineStyleControls.tsx:53` | Two parallel strokes, one separation in pt. Origin has several compound kinds (thick-thin etc.).; Not read from Origin. |
| C13 | Line > Transparency | Missing | 55 | located (tree `LineTransparency`: 25, 65, 70 percent used) | none | Search: `lineAlpha`, `line opacity`, `line transparency`, `strokeAlpha`, `Transparency` over components, store, lib, commands: nothing for lines (only symbol fill opacity). |

| ID | Option | Verdict | Control |
|---|---|---|---|
| C1 | Line > Color | Have | PD > Line > "Color" chips + "Custom color" well, `LineTab.tsx:56-78`; also right-click curve > named colors, `plotMenu.ts:259` |
| C3 | Line > Width | Have | PD > Line > "Width", `LineTab.tsx:83` (pt, >= 0, no max) |
| C8 | Line > Connect: No line | Have | PD > Line > "Trace" = Scatter, `LineTab.tsx:52` (writes `width:0`, `marker:true`) |
| C10 | Line > Gap to symbol | Have | PD > Line > "gap", `Inspector/SeriesLineStyleControls.tsx:44` |
| C11 | Line > Line in front / behind symbols | Have | PD > Line > "Order", `SeriesLineStyleControls.tsx:63` |

### Symbols

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C14 | Symbol > Shape | Partial | 55 | yes (`symbol`, kinds 1-8) | PD > Symbol > "Symbol shape", `SymbolTab.tsx:31` | 8 shapes: circle, square, triangle, down triangle, diamond, plus, cross, asterisk (`lib/markerShapes.ts`). Origin's oracle shows kinds 9-20, 23, 30, 67, 101 on about 360 plots; none mapped (`curve_style_color.py:161`).; UNSURE which Origin shape each kind > 8 is (hexagon, pentagon, left/right triangle ...): not looked up. |
| C16 | Symbol > Interior (solid / open / dotted-centre ...) | Partial | 55 | yes (`markerFill` solid, hollow; F-432) | PD > Symbol > "Symbol fill" segmented Auto / solid / open, `Inspector/SeriesSymbolErrorControls.tsx:154` | 2 interiors. Origin has 9 (also dot, plus, X centre, half-filled). F-432: values 8, 11 map to nothing. |
| C20 | Symbol > Edge thickness | Missing | 55 | located (F-473 "symbol-edge widths not decoded"; tree `Symbol/EdgeWidth`, 255 = auto, 30 / 40 seen) | none | Search: `edgeWidth`, `edge width`, `markeredgewidth`, `edge thickness`, `mew` over frontend and `src/quantized`: the only hits are stat-mark and shape code, none for series symbols. |
| C22 | Symbol > Text symbol (Unicode / character) | Partial | 55 | located (tree `Symbol/Character`, 1 plot) | PD > Symbol > "Text symbol" field + source + size, `SeriesSymbolErrorControls.tsx:191-209`, `SeriesTextSourceControls.tsx` | 1-3 characters, letters A, B, C ..., worksheet row numbers, or a text column; size 4-72 pt. Drawn in the series colour: no font face, no own colour. |
| C23 | Symbol > Size from a column | Partial | 55 | yes (`sizeBy`) | PD > Marks > "Size by" + column + min/max, `SeriesMarkMapControls.tsx:80-110` | Linear map of the column's finite range onto a pt range. No way to fix the column range or use another scale.; Not drawn in x-break panels, facet grids; size-by not in multi-panel cells (notice at `:44-48`). |
| C24 | Symbol > Color from a column (colour map + scale) | Partial | 55 | yes (`colorBy`) | PD > Fill and bars > "Color by" + column + "Colormap", `SeriesFillColorControls.tsx:256-278` | 4 maps (viridis, magma, gray, rdbu; `lib/colormap.ts:59`). Origin: many palettes, level count, set min/max, above / below / missing colours (tree `ColorMap/*`).; Turning it on hides the curve's line and native points (`seriesStyleTypes.ts` doc of `colorBy`). |
| C25 | Symbol > Colour by point (per-point format) | Partial | 55 | located (tree `Points/PointN/Symbol/*`, 37 plots) | Worksheet column menu > "Color or mark by column..." (`components/Stage/worksheet/rowStyleDialog.ts:61`, mounted in `WorksheetMenus.tsx`) + PD > Fill and bars > "Use row states", `SeriesFillColorControls.tsx:285` | A colour and/or marker per row from a column; no click-a-point-and-format. |
| C26 | Symbol > Jitter | Missing | 55 | located (tree `Symbol/Jitter`, all 0 in the oracle) | none on an X-Y curve (jitter exists only in the Stat Stage strip / box marks) | Search: `jitter` over components, lib: only Stat code and unrelated UI jitter comments. Low value. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| C15 | Symbol > Size | Have | PD > Symbol > "Symbol size", `SymbolTab.tsx:41` |
| C17 | Symbol > Edge colour | Have | PD > Symbol > "edge" colour well, `SeriesSymbolErrorControls.tsx:165` |
| C18 | Symbol > Fill colour | Have | same row, "fill" well, `:166` |
| C19 | Symbol > Fill opacity (transparency) | Have | same row, "%" field, `:167` |
| C21 | Symbol > Show every N-th point | Have | PD > Symbol > "every", `SeriesSymbolErrorControls.tsx:177` |

### Fill (area)

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C27 | Fill area under the curve | Partial | 55 | yes (`plotType` area) | PD > Fill and bars > "Fill" = Under (to zero), `SeriesFillColorControls.tsx:225-244` | Baseline is always y = 0. Origin can fill to the axis bottom, to a value, or to the next curve. |
| C29 | Fill colour | Missing | 55 | located (tree `FillColorList`, `Global/PatternColor`) | none | Always the curve's own colour at a fixed translucency (`seriesStyleTypes.ts` doc of `fill`).; Search: `fillColor`, `fill colour`, `fillAlpha`, `fillOpacity` over components, store, lib: only symbol fill (`lib/symbolDetails.ts`). An imported Origin fill colour is lost. |
| C30 | Fill transparency and pattern | Missing | 55 | located (tree `PatternTransparency`, `FillStyle`, `PatternStyleList`) | none | Search: `pattern`, `hatch`, `fillPattern`, `PatternTransparency`: nothing for series. |
| C31 | Fill border (line round the area / bar) | Missing | 55 | located (tree `BorderColor`, `BorderWidth`, `BorderStyle`) | none | Same search. Bars: see "being built" row below. |
| C32 | Stacked area | Partial | 55 | yes (`plotType` stacked_area) | Plot > Plot type... "Stacked Area" tile (`plotCommands.ts:378`, `lib/plotTypes.ts:54,169`) | Sets `stack` on every plotted curve. No per-curve stack switch, no percent stacked area. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| C28 | Fill between two curves | Have | same Select = "Between..." + "Fill against", `:230,245` |

### Columns and bars

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C34 | Grouped (side by side per X) | Partial | 55 | yes (`bar_layout` grouped) | Stat Stage: Plot > Plot type... "Column / Bar" (categorical bars of the X column's levels). On the X-Y stage nothing offsets several bar curves. | X-Y bar curves are drawn on top of each other at the same X: `lib/uplotBars.ts:28-47` has one width and no offset. |
| C36 | 100 % stacked | Partial | 55 | yes (`bar_layout` percent) | Plot type... preset "100% stacked column" `plotTypePresets.ts:39,85` | Categorical Stat bars only. X-Y stacked bars and areas have no percent mode. |
| C38 | Bar fill colour, border colour and width, pattern, bar width | Missing | 55 | located (tree `BorderColor`, `FillStyle`, ...) | none today (series colour fills; width fixed at 0.6 of the smallest X gap, `uplotBars.ts:14`; no border) | **being built** (lane `bar-looks`); verdict as of this tree. |
| C39 | Gap between bars / overlap | Missing | 55 | no | none | Origin: gap and overlap in percent. App: fixed 0.6.; Search: `barGap`, `barWidth`, `gapWidth`, `overlap`, `dodge` over components, lib, `src/quantized/calc`. Part of the `bar-looks` area ("width"), UNSURE whether that lane includes gap and overlap. |
| C40 | Labels on bars (value on top) | Partial | 55 | no | Right panel > "Point labels" > "Label column", `Inspector/PointLabelsCard.tsx:42` | A label column is printed at points; no "show the Y value" choice.; UNSURE: whether the label layout places text at the top of a bar series (not traced). |

| ID | Option | Verdict | Control |
|---|---|---|---|
| C33 | Column / bar, vertical or horizontal | Have | PD > Fill and bars > "Bars" None / Vertical / Horizontal, `SeriesBarsControl.tsx:346`; tiles "Column per X row", "Horizontal Bar" |
| C35 | Stacked columns / bars | Have | Plot type... "Stacked Column" (Stat) / "Stacked Column per X row", "Horizontal Stacked Bar" (X-Y, `plotTypes.ts:175`) |
| C37 | Floating column | Have | PD > Fill and bars > "Floats from the series above", `SeriesBarsControl.tsx:365`; tile "Floating Column" |
| C41 | Stack total | Have | PD > Marks > "Stack total" (shown when the curve is stacked), `SeriesMarkMapControls.tsx:153` |

### Error bars

| ID | Option | Verdict | Control |
|---|---|---|---|
| C42 | Y error bars from a column | Have | PD > Error bars > "Show error bars" + "Error column", `ErrorBarsTab.tsx:24-40` |
| C43 | X error bars | Have | Right panel > "Error columns" card > "+ X error" button `Inspector/ErrorRolesCard.tsx:205`, direction x/y select `:171-179` |
| C44 | Plus-only / minus-only (asymmetric) | Have | Error columns card > "side" select (symmetric, +, -) `ErrorRolesCard.tsx:182`, asymmetric pair button `:211` |
| C45 | Error from a rule (percent, constant, sqrt, SD, SEM) | Have | Error columns card > "Computed error" row, `Inspector/ComputedErrorRow.tsx:17-23` |
| C46 | Error bar cap size | Have | PD > Error bars > "cap", `SeriesSymbolErrorControls.tsx:228` |
| C47 | Error bar line width | Have | same, "width", `:235` |
| C48 | Error bar colour | Have | same, colour well, `:244` |
| C49 | Error as a filled band | Have | same card, "Error bars" = Band, `:218` |
| C50 | Error as a box (X and Y together) | Have | same, "Box", `:218` |

### Drop lines, labels, offsets, vectors

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C51 | Drop lines | Partial | 55 | located (tree `DropLines/DisplCtrl/*` on 5,354 plots) | PD > Marks > "Drop lines", `SeriesMarkMapControls.tsx:114` | To X, to Y, both. No colour, width or dash of its own; no start / skip / count. |
| C52 | Data labels on points | Partial | 55 | no | Right panel > "Point labels" card, `PointLabelsCard.tsx:42-74` | One label column for the whole plot (not per curve); all / selected rows / top N; "Avoid overlaps" + leader lines. No position, offset, font, rotation.; Refused on a waterfall and with a log offset (`lib/pointLabelLayout.ts:60,94`). |
| C53 | Offsets: stacked by offset (waterfall, "Stack Lines") | Partial | 55 | located (F-450; tree `Stack/Offset`, `Groups/All/Offset/*`) | Right panel > "Channels" card > "Waterfall" slider and "X offset", `Inspector/ChannelsCard.tsx:321,338` | One % of range for Y, one % of the X range for X; every next curve steps by the same amount.; Origin's per-curve offsets are decoded (F-450) but not drawn: `curve_offset_not_drawn`. |
| C54 | Own X / Y offset and scale of one curve (Offset tab, increments) | Missing | 55 | yes in the importer for Y (`yOffset`, F-450, not on the TS wire type); tree `XOffset`, `YOffset`, `XScale`, `YScale` | none per curve | Search: `yOffset`, `xOffset`, `curve offset`, `YScale`: only `Inspector/CorrectionsCard.tsx:234` "Y offset" (changes the data, not a plot offset) and the waterfall. |
| C55 | Log offset (decade steps for log-y) | Partial | 55 | no | `SeriesStyle.logOffset` set only in the SIMS Compare workshop, `workshops/sims/SimsOffsets.tsx:33` (mounted `SimsCompareView.tsx:96`) | whole number of decades, from -30 to 30; No control on a general plot. |
| C56 | Vector XYXY (start and end columns) | Import only | 55 | yes (`data_marks` kind arrow, F-116) | none to make one. "Vector field..." (`commands/analysisCommands.ts:146`, `workshops/fieldplot`) takes X, Y, U, V on a regular grid. | Search: `vector`, `quiver`, `XYAM`, `XYXY` over components, lib, store, commands. |
| C57 | Vector XYAM (angle, magnitude), head size and width | Missing | 55 | no (F-116: head not decoded) | none (the field workshop is U, V, a different thing) | Same search. |

### Curve management

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| C61 | Plot only some rows (row range) | Partial | 55 | yes (`row_range`, F-480) | Worksheet: select rows > "Plot only these rows" (`components/Stage/worksheet/rowSelectionMenu.ts:31`, `WorksheetRowSelectionGroup.tsx:42`); clear: plot chip `Stage/PlotRowRangeChip.tsx:30`; follow a named range `store/plotRowRangeSet.ts` `linkPlotRowRange` | One contiguous block for the whole plot. Origin sets a range per curve. |
| C62 | Plot only rows that pass a filter | Partial | 55 | yes (`rowFilter`, `>` only, B-37) | Data > "Data filter..." (`commands/dataCommands.ts:194`, `workshops/datafilter/DataFilterPanel.tsx`); mask points with the Select Rows / lasso tools (`lib/plotPointMask.ts`) | Dataset-wide, not per curve.; UNSURE whether Data filter hides the points on the live canvas or only in analysis (the file header says analysis view). |
| C63 | Plot against row number | Import only | 55 | yes (`xRows`, F-483) | none. Channels card X select offers the default X or a column, `ChannelsCard.tsx:163-170`. | Search: `row number`, `row index`, `Index` over components, lib, store. The default X reads "Index" only when the sheet has no X column. |
| C64 | Sampling interval as X (x0 + i*dx) | Import only | 60 | yes (`xStart`, `xStep`, F-484) | none | Search: `sampling interval`, `xinc`, `xinit`, `xStep` (the hits are axis tick step): nothing for a column. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| C58 | Plot type of a curve; change after creation | Have | Plot > Plot type... gallery (`commands/plotCommands.ts:378`, `PlotTypeGallery.tsx`) for the whole plot; per curve in PD: Trace (Line), Bars, Fill, Marks |
| C59 | Order of the curves | Have | Plot objects card up / down buttons, `PlotObjectsCard.tsx:225`; Plot > "Layer contents..." (`plotCommands.ts:327`, `LayerContentsDialog.tsx`) |
| C60 | Hide a curve | Have | Plot objects card eye button, `PlotObjectsCard.tsx:218`; Channels card role per column |
| C65 | Second Y axis for a curve | Have | Channels card "Y axis" select Y1, Y2, Y3 ..., `ChannelsCard.tsx:221`; Plot objects card "Y / Y2" button `PlotObjectsCard.tsx:227`; Plot type "Double-Y" |

---

## Axes, titles, legend, notes, shapes and the page

35 have, 34 partial, 6 import only, 20 missing, 1 not applicable.

### Axes

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P4 | Scale type Probability | Partial | 54 | no (oracle `y_type` 3 on 158 layers, not read; I did not verify that 3 is Probability) | Type "Probability (0–1)" / "Probability (%)", `AxisDialog.tsx:40-41` | normal-quantile axis, fraction or percent; Origin's separate "Probit" scale (probit units) has no entry. Linear-based only: `fmt.prob` requires a linear axis (`lib/axisScales.ts`). |
| P5 | Scale type Probit, Logit, Offset reciprocal | Missing | 54 | no | none | Search: `logit`, `offset reciprocal`, `offsetReciprocal` over `components`, `lib`, `store`, `commands`: 0 hits. |
| P6 | Scale type Discrete / category axis | Partial | 54 | partly (text X column -> `metadata.x_category_labels`, F-076) | none to choose; automatic when the X column is text (`lib/categoricalTickFormatter` in `lib/categoricalTicks.ts`, `PlotPayload.xCategories`) | X only, text columns; No Type entry "Category", no category Y axis. |
| P12 | Tick direction in / out / both / none | Partial | 54 | no (F-473) | Axis popup > Direction `AxisDialog.tsx:205` (Out, In, In & out); Preferences > Plot default direction (`lib/plotStylePrefs.ts`) | no "None"; major and minor share it; Figure Builder offers only in / out (`components/workshops/figurebuilder/PropertyPanels.tsx` "tick direction"). Search `ticks: "none"`, "no ticks": none. |
| P13 | Tick length and width | Partial | 54 | no (F-473) | Figure Builder > Axes & ticks > "tick length" (`PropertyPanels.tsx`, `FigureOverrides.ticks.len`) | length only, export only; Live plot: no control. Width: none. Search `tickLen`, `tick width`, `tickWidth`: only that panel. |
| P14 | Axis line width and colour (also frame) | Missing | 54 | no (F-473) | none | Search: `axisLineWidth`, `axis line`, `axisColor`, `axis colour`, `frameWidth` over `components`, `lib`, `store`, `commands`: only comments and the 3-D map renderer. Ink colour is the theme's. |
| P15 | Opposite axis shown (top / right line, ticks, labels) | Partial | 54 | no | "Axis box (frame)" tick box, `components/Inspector/AxesCard.tsx:72` (all four sides together); Figure Builder "top spine" / "right spine" (`PropertyPanels.tsx`, `FigureOverrides.spines`) | frame on/off; spines export only; Opposite axis ticks and labels cannot be turned on separately from the frame. |
| P16 | Axis breaks | Partial | 54 | no (ledger has no row) | Y / Y2: Axis popup > Break from / to `AxisDialog.tsx:197-198` (one stretch edited); X: menu Plot > Layout > "Break x-axis at gaps…" (`commands/plotCommands.ts:257`) as side-by-side panels; Figure Builder x-axis breaks | up to `MAX_AXIS_BREAKS = 4` (`lib/axisFormat.ts:123`), dialog edits the first; no gap size, no scale change after the break; X break is panels, not one axis. |
| P18 | Grid colour and dash | Partial | 54 | no | Axis popup > Grid color, Grid dash `AxisDialog.tsx:235-236` | one colour and one dash (solid / dash / dot) for major AND minor; Origin keeps major and minor separate. |
| P19 | Grid width | Missing | 54 | no | none | `lib/axisStyleExtras.ts:66` fixes `width: 1`. Search `gridWidth`: 0 hits. |
| P21 | Tick labels on / off | Missing | 54 | no | none | Search `showTickLabels`, `hideTickLabels`, `tick labels off`, `labels: false`: 0 hits. A blank typed label keeps the number. |
| P22 | Tick label font and size | Partial | 54 | no | Axis popup > Label size (pt) `AxisDialog.tsx:226`; Figure Builder "tick label size" and global "font name" (`figurebuilder/TypographyPanel.tsx`) | size per axis; family one for the whole figure, export only |
| P23 | Tick label colour | Missing | 54 | no | none | Search `tickColor`, `labelColor`, `tick label colo`: 0 hits. |
| P24 | Tick label rotation | Partial | 54 | no | Axis popup > Rotation (°) `AxisDialog.tsx:227` | X only, -90..90; Y labels cannot be rotated. |
| P25 | Number format decimal / scientific / engineering | Partial | 54 | no | Axis popup > Number format + Digits `AxisDialog.tsx:220-221`; Axes card "Tick format" | Auto, Decimal, Scientific, Engineering; Origin's thousands separator, percent, custom format: none. |
| P26 | Date and time axes | Partial | 54 | no | same Number format list; adds date, time, datetime, clock only when the X column is timestamps (`lib/axisDialogParity.ts:60-66`) | 3 date modes + clock, X only; Origin offers many date formats; a Y date axis is not offered. |
| P29 | Tick labels from a column or a label row | Missing | 54 | no | none (typed list only, A30) | Search `labelFrom`, `label row`, `tick labels from`: 0 hits for axes. |
| P30 | Special ticks (own positions and labels) | Partial | 54 | no | Axis popup > Tick positions / Tick labels `AxisDialog.tsx:206-207` | typed list, at most `MAX_CUSTOM_TICKS = 50`; no per-tick style |
| P31 | Second X axis | Partial | 54 | no (F-081 infers a linear top axis for a two-layer page) | Axis popup X > Top axis `AxisDialog.tsx:241-247` (1/x, d-spacing, linear, expression) | a transform of X, not independent data; No own scale/range/ticks. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P1 | Scale type Linear / Log10 | Have | Axis popup > Type, `components/overlays/figuredialogs/AxisDialog.tsx:164` |
| P2 | Scale type Ln, Log2 | Have | same Type list, `AxisDialog.tsx:37-38` |
| P3 | Scale type Reciprocal (1/x) | Have | same Type list, `AxisDialog.tsx:39` |
| P7 | From / To | Have | Axis popup From / To, `AxisDialog.tsx:169-170` (half-open allowed); also Axes card limits, "Set X limits…", zoom |
| P8 | Reversed axis | Have | Axis popup > Reverse, `AxisDialog.tsx:171` |
| P9 | Axes exchanged (X-Y swapped) | Have | menu Plot > "Exchange X–Y axes" (`commands/plotCommands.ts:180`, `lib/plotMenu.ts:370`) |
| P10 | Major step (increment) | Have | Axis popup > Major increment `AxisDialog.tsx:202`; "Anchor ticks at" `:203` |
| P11 | Number of minor ticks | Have | Axis popup > Minor ticks, `AxisDialog.tsx:204` |
| P17 | Grid lines major / minor on or off | Have | Axes card "Grid lines" `AxesCard.tsx:68`; Axis popup > Grid lines `AxisDialog.tsx:232` (plot / none / major / minor / both, per axis) |
| P20 | Axis at a position (axis at zero) | Have | Axis popup > "Cross Y at" / "Cross X at" `AxisDialog.tsx:231` |
| P27 | Divide by factor | Have | Axis popup > Divide by `AxisDialog.tsx:222` |
| P28 | Label prefix / suffix | Have | Axis popup `AxisDialog.tsx:223-224` |
| P32 | Second Y axis with its own settings | Have | Axis popup Y2 tab, `AxisDialog.tsx:132-146`; put curves on Y2 in Channels |
| P33 | Further Y axes (Y3, Y4 …) | Have | Axes card "Y3+ axes…" `AxesCard.tsx:38-45`, `lib/multiYCommands.ts` |

### Cross-kind lines for axes (the same control on another page kind)

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P34 | Axis range, scale type, step of one panel of an imported (spatial) page | Import only | 57 | yes (per layer) | none. The popup writes view fields; `MultiPanelStage.tsx:123-124` reads `xLim`/`yLim` only for facet, break and stack (`useMultiPanelStage.ts:145-155`), spatial cells take `p.xLim`/`p.yLim`/`xLog`/`yLog`/`xStep` from the import (`spatialPanelOpts.ts`). Shift-drag box in a panel sets a ROW range (`panelBoxSelect.ts`), not an axis range. | Search: `setPanelFrame`, `panelFrames`, `movePanel`, `resizePanel` over lib/store/components: only `panelWindowModel` list reorder. Shared view fields that DO reach spatial cells: tick format (`xFmt`/`yFmt`), grid, frame, legend show, fonts. |
| P35 | Any axis setting on the Stat stage | Missing | 53 | partly (`valueRange`, titles for some stat kinds via `lib/originStatAxes`) | none: `StatStage.tsx` reads `titleFont`, `legendFont`, `showLegend`, `plotTitle`, `yFmt.breaks`, `xFmt.breaks`, `insetMode` and nothing else of the view (grep for `xLim`, `yScale`, `xFmt`, `showGrid`, `legendPos`, `annotations`, `shapes`, `pageSetup`, `plotTemplate` over `components/Stage/stat*`, `Stat*`, `useStat*`: no hits except the two break reads) | The Axes card and the axis menu entries stay enabled in Stat mode (`commands/menuAvailability.ts` blocks them only for plots2/polar), so they write fields the Stat plot never reads. |
| P36 | Axis, title, legend, decoration settings in a panel window (row / column / grid / overlay) | Missing | 57 | no | none: `components/windows/PanelCell.tsx` hard-wires `defaultPlotView()`; no export (header comment of `PanelCell.tsx`) | Reorder cells by dragging the header only. Use Figure page or Stage stack/facet instead. |

### Titles

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P38 | Title hidden (oracle `show` = 0; `x_title_hidden`) | Import only | 54 | yes (F-330) | no switch. A blank title means "auto" (`placeholder "auto"`). A single space is the hidden marker (`lib/sharedAxisTitle.ts:63`) and `setXAxisLabel` does not trim, so typing one space probably hides it | UNSURE: I did not confirm that `RichLabelInput` keeps a lone space on commit. No checkbox "Show title" anywhere (search `showTitle`, `hideTitle`, `titleHidden` in components: 0). |
| P42 | Title font name | Partial | 54 | no (F-473: "face of the text") | Figure Builder > Text & fonts > "font name" `TypographyPanel.tsx` (one family for the whole figure, export only) | installed families; Not per title, not on the live plot. |
| P43 | Title colour | Missing | 54 | no | none | Search `titleColor`, `labelColor`: 0. |
| P44 | Title rotation | Missing | 54 | no | none | Search `titleRotate`, `rotation` for titles: 0 (only tick-label rotation exists, A24). |
| P45 | Title position | Partial | 54 | no | axis titles: drag in pointer tool (`useAxisLabelEdit.ts`, `axisLabelOffsets`, "Reset position"); plot title: none | px offset; Plot title is always centred. |
| P47 | Rich text: colour, font, size, underline inside one text | Missing | 54 | no | none | `lib/richtext.ts` node kinds: text, sub, sup, frac, sqrt, … no colour or size node. |
| P48 | Titles on the Stat stage | Import only | 53 | partly (some stat kinds seed `xTitle`/`yTitle`) | plot title: yes (T4). Axis titles: none; `titledLabels` (`components/Stage/statAxisLabels.ts`) takes only the imported `dist2Extra.xTitle`/`yTitle` | Search `xTitle`, `yTitle` over `components/*.tsx`: no control writes them. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P37 | Axis title text X / Y / Y2 | Have | Axis popup > Title `AxisDialog.tsx:163` (`AxisTitleField.tsx`); Titles & labels card X / Y / Y2 label `components/Inspector/TitlesCard.tsx:61-64` |
| P39 | Automatic title from the column | Have | blank title = auto (label + unit of the column) |
| P40 | Plot (graph) title text | Have | Titles & labels card > Title `TitlesCard.tsx:59` |
| P41 | Title size, bold, italic | Have | Plot title: `TitleFontRow.tsx` -> `FontFields.tsx` (size pt, Bold, Italic). Axis title: Axis popup > Title size `AxisDialog.tsx:228`; right-click an axis title > Format > Size / Italic / Bold (`components/Stage/useAxisLabelEdit.ts:54-65`, pointer tool only) |
| P46 | Rich text: sub / superscript, Greek, italic, bold | Have | `$…$` markup in every title, note and legend text, Ω palette button (`components/primitives/RichLabelInput.tsx`) |

### Legend

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P51 | Legend title | Import only | 56 | yes (`legend_title`) | none on the live plot (`legendTitle` has no setter in `store/plotViewSettings.ts`). Figure Builder > Legend > "title" `PropertyPanels.tsx` | Search `setLegendTitle`, `legendTitle` over components/store/lib: only draw, wire and apply sites plus the Figure Builder export field. |
| P53 | Hide one legend entry | Partial | 56 | yes (`legend_unlisted`, F-501) | click the row swatch or Alt-click (`PlotLegend.tsx:280`); row menu Hide | per curve; This hides the CURVE too, not only its row: no "curve drawn, no legend row" control. Origin can delete a legend line and keep the curve. |
| P54 | Legend entry order | Partial | 56 | no | row arrows "Move earlier / later" (`PlotLegend.tsx:327`) | order = draw order; Cannot order the legend independently of the drawing order. |
| P56 | Legend font name and colour | Missing | 56 | no | font name: Figure Builder global only (T6); colour: none | - |
| P57 | Legend frame and background | Partial | 56 | no | Figure Builder > Legend > "frame" `PropertyPanels.tsx` (export only); live legend: none | frame on/off, no background colour, no frame colour or width; Search `legendFrame`, `legendBg`, `legendBackground`: 0 on the live plot. |
| P58 | Legend in columns / horizontal | Missing | 56 | no | none | Search `legendColumns`, `legendHorizontal`, `ncol`: 0. |
| P59 | Two legends on one page | Missing | 56 | no | none (one legend per plot; spatial panels each carry their own, import only) | - |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P49 | Legend shown / hidden | Have | Legend popup "Show legend" (`components/overlays/figuredialogs/LegendDialog.tsx:70`); Axes card "Legend" tick box; command "Toggle legend" |
| P50 | Legend position | Have | Legend popup > Position (`LegendPositionField.tsx`: Auto, 4 corners); drag the box in pointer tool (`useLegendBox.ts`); resize handles (`LegendResizeHandles.tsx`) |
| P52 | Legend entry text | Have | Legend popup "Entries" `LegendDialog.tsx:79-90`; double-click a row label (`PlotLegend.tsx:143`) |
| P55 | Legend font size, bold, italic | Have | Legend popup > `FontFields` (size pt, Bold, Italic) `LegendDialog.tsx:78` |

### Text notes

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P62 | Note text colour | Import only | 56 | yes (`color`) | none (`Annotation.look.color` is set only by the Origin apply) | Search `annotation.*color`, `updateAnnotation(... color` over components: 0. |
| P63 | Note font name, bold, italic | Missing | 56 | no | none (bold / italic only through `$\mathbf{}$` markup) | - |
| P64 | Note rotation | Missing | 56 | no (oracle `rotate` read; rotated notes are skipped, F-339) | none | Search `rotat` in `lib/plotDecorTypes.ts`, `uplotOverlays.ts`, objectMenus: 0. |
| P65 | Note background and frame | Partial | 56 | no | right-click > Frame > None / Subtle / Solid + Opacity 25-100 % (`objectMenus.tsx:66-90`); Figure Builder `AnnotationEditor.tsx` (frame fill, stroke, opacity, padding) | live: 3 presets, fixed surface colour; builder: free colours |
| P67 | Label outside the frame, "(a)" | Partial | 56 | yes (`page_notes`, F-366) | single plot: a page-pinned text note dragged to the margin. Figure page: Panel labels format and position (`components/workshops/figurepage/FigurePageView.tsx:230-243`: "(a)", "a)", "a.", "(A)", "A)", "A.", none; nw / ne / outside) and per-panel text `:282`. Spatial imported page: move, edit, delete only (`components/Stage/PageTextLayer.tsx`) | Spatial page: no way to ADD a page label (`lib/pageLabelEdit.ts` has edit and delete only). UNSURE whether a page-pinned note can be dragged outside the plot frame on a single plot. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P60 | Note text and position | Have | Insert > "Text box" (`commands/plotCommands.ts:462`), "Add text here…" on right-click; Annotations card X / Y / text `components/Inspector/AnnotationsCard.tsx:60-100`, edit X/Y per row `:106-130`; right-click > Edit text… (`annotationShapeActions.ts:148`) |
| P61 | Note font size | Have | Annotations card "Size (px)" `AnnotationsCard.tsx:136`; menu Size + / − |
| P66 | Note anchored to data or to the page | Have | right-click > "Pin to page / Pin to data" (`annotationShapeActions.ts:165`) |

### Drawn objects

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P69 | Arrow: one or two heads, head size | Missing | 56 | partly (`drawn_shapes` arrow: head at end only; double head refused `double_head`; `data_marks.head` read, "not drawn yet") | none: one fixed head, `8 + 2 × width` px (`lib/uplotShapes.ts:111`, `lib/arrowhead.ts`) | Search `doubleHead`, `headSize`, `arrowhead`, `head_length`: only the one drawing routine. |
| P70 | Stroke colour | Partial | 56 | yes (`stroke`) | right-click shape > Stroke swatches (10 series colours + ink) `objectMenus.tsx:145-165`; Figure Builder `ShapePropertiesPanel.tsx` colour field (free colour) | live: palette only |
| P71 | Stroke width | Partial | 56 | yes (`width`) | right-click > Width 1 / 2 / 3 pt (`objectMenus.tsx:164`); Figure Builder numeric | live: three values |
| P72 | Stroke dash | Partial | 56 | yes (`dash`, boolean) | right-click > "Dashed" toggle (`annotationShapeActions.ts:286`) | solid or one dash; Origin has seven dashes (F-430 for curves). |
| P73 | Fill colour | Partial | 56 | yes (`fill`) | right-click > Fill swatches (rect, ellipse only) `objectMenus.tsx:152`; Figure Builder | live: palette |
| P74 | Opacity | Partial | 56 | yes (`opacity`) | right-click > Opacity 25 / 50 / 75 / 100 % (`objectMenus.tsx:156`); Figure Builder numeric 0-1 | live: four steps |
| P75 | Curve, polygon, freehand, polyline | Missing | 56 | no (`drawn_shapes_refused.curve`) | none on a graph (polygon exists only as a map ROI, `MapPolygonOverlay.tsx`) | `Shape.kind` is arrow / line / rect / ellipse / 4 measures (`lib/plotDecorTypes.ts:140`). |
| P76 | Region shades / bands | Partial | 56 | yes (`region_shades`, `.opj`) | Inspector > Region shades card `components/Inspector/RegionShadesCard.tsx` (x1 x2 y1 y2, fill colour `:99`, axis `:109`, full height) | opacity fixed; The Origin `Rect` fill transparency is undecoded and the render alpha is fixed (`lib/plotDecorTypes.ts:39-41`). |
| P77 | Reference lines | Partial | 56 | no | Inspector > Reference lines card, axis X/Y + value (`components/Inspector/RefLinesCard.tsx:57-76`) | position only; Fixed 1 px solid in the ink colour (`lib/uplotOverlays.ts:24-26`): no colour, width, dash, label (label only on generated XRD lines). Primary axes only. |
| P78 | Brackets and significance marks | Partial | 53 | yes (`stat_brackets`, F-427; `stat_box`) | Stat stage only: `components/Stage/StatSigControls.tsx` ("p-values from": a statistics result or a worksheet) | S: none (draw lines plus text by hand). |
| P79 | Any drawn object on the Stat stage | Missing | 53 | - | none (see K2) | - |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P68 | Line, arrow, rectangle, ellipse | Have | Insert > Arrow / Line / Rectangle / Ellipse (`commands/plotCommands.ts:436-460`), toolbar dock; edit coordinates in Shapes card `components/Inspector/ShapesCard.tsx:105-108`; drag handles (`useShapeEdit.ts`) |

### The page

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P82 | Page background colour | Partial | 57 | no | window title button cycles theme / light / dark (`components/windows/WindowTitleButtons.tsx:171`, `lib/plotview.ts` `PlotBg`) | 3 values, screen only; Export colour is the style preset plus Preferences > Export "transparent" (`lib/exportPrefs.ts:37`); no `win.bg` read in the export modules. |
| P84 | Free position and size of each panel (layer frame, oracle layer `left\|top\|width\|height`) | Import only | 57 | yes (`frame`, `page`, `off_page`) | none. Imported frames drive the spatial page (`lib/originPanels.ts`); a user cannot move or resize a panel. Figure page is a rows × cols grid, no spans (`lib/pageDocument.ts` `PagePanel` has only `figureId`, `label`, `title`) | Search: `setPanelFrame`, `panelFrame`, `resizePanel`, `colSpan`, `rowSpan` over lib/store/components: 0 controls. Closest: inset layers (P8), "Multi-panel fit" (frames / window / page, `commands/plotCommands.ts:211`). |
| P85 | Build a multi-panel page from one's own data | Partial | 57 | n/a | Plot > Export > "Multi-panel export…" (`fileCommands.ts:273`): grid up to 4 × 4 (`PAGE_MAX_GRID`), row / column gap `FigurePageView.tsx:195`, resize mode, style, format; Stage: "Toggle stacked layout", "Facet by column…" | Panels are saved figures or plot windows, one per slot. |
| P86 | Linked / shared axes | Partial | 57 | no | Figure page "Link X / Link Y axes" `:213`, "Align labels" `:221`; stack mode shares X; plot windows: "Link X axis with…" (`lib/plotMenu.ts:374`) | Windows link by zoom sync only. |
| P90 | Panel labels | Partial | 57 | yes (`page_notes`) | Figure page (N8); spatial page: edit / move / delete only | fixed list of 6 label styles |
| P91 | Frame around a panel | Partial | 54 | no | "Axis box (frame)" `AxesCard.tsx:72`, plot-wide | No per-panel frame, no frame colour or width. |
| P92 | Layer width and height inside the page | Partial | 57 | yes (`frame`) | Figure Builder > Page & canvas "axes box margins" left / right / top / bottom (`CanvasPanel.tsx`, `FigureOverrides.margins`); Page setup margins | figure fractions, export only; Live plot fills its window. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P80 | Page size in cm / inch | Have | menu Plot > Layout > "Page setup…" (`commands/plotCommands.ts:218`, `lib/pageSetupCommand.ts`); Figure Builder > Page & canvas `CanvasPanel.tsx`; Export dialog |
| P81 | Resolution (dpi) | Have | Export dialog "DPI (raster)" (`lib/exportFigureCommand.ts:74`); Figure page "DPI" `FigurePageView.tsx:259`; Preferences > Export |
| P83 | Page margins | Have | Page setup "Margin left / right / top / bottom" (`pageSetupCommand.ts`) |
| P87 | Panels over each other, insets | Have | Insert > "Inset graph…" / "Image…" / "Table…" (`commands/plotCommands.ts:468-470`) -> `GraphLayerDialog.tsx:48-55` position and size as % of the plot frame; inset has its own From / To / scale / step / title (`InsetLayerFields.tsx:25-46`); "Magnifier inset" (`:232`) |
| P88 | Colour bar as its own panel | Not applicable | the map stage draws its own bar inside the map (`components/Stage/mapColorbar.ts`) |
| P89 | Panel order | Have | Figure page: drag a filled tile or Shift+Arrow (`FigurePageView.tsx` header F3.5); panel window: drag the cell header (`PanelCell.tsx`) |

### Copying the look

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| P96 | Copy the look of a Stat stage plot (colours, box looks, marks) | Missing | 53 | no | none: `formatParts.ts` header lists plot modes and data bindings as "never" carried | T only. Search `statMarks`, `statPicks` in `lib/graphFormat*.ts`: not captured (UNSURE only in detail: I read the header, not every field). |

| ID | Option | Verdict | Control |
|---|---|---|---|
| P93 | Save a template, apply it, set as default for new graphs | Have | Plot > Display > "Save graph template…", "Apply graph template…", "Set as default for new graphs…" (`commands/plotCommands.ts:387-406`); Axes card "Plot template" (7 fixed presets, `lib/plotTemplates.ts`) |
| P94 | Apply only some parts of a format (Origin's theme / paste format advanced) | Have | "Paste format (choose parts)…" (`lib/plotMenu.ts:372`, `lib/formatParts.ts`: fonts, colours, symbols, lines, scales, legend, frame, limits) |
| P95 | Apply one graph's format to many graphs | Have | "Paste format to graphs…", "Apply graph template to graphs…" (`commands/plotCommands.ts:425,432`) |

---

## Statistics plots, maps, pie, polar and the rest

29 have, 24 partial, 6 import only, 33 missing, 1 not applicable.

### Box plot (Origin plot 206, template Box)

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S1 | Whisker rule (none, percentile pairs, SD, SE, coefficient x IQR, min to max) | Have | 53 | yes `stat_box.whisker` (F-600, F-602) | Statistics toolbar of a box plot > "Whiskers" (2026-12-04, #1464): factor x IQR, minimum to maximum, a percentile pair, mean ± SD, mean ± SE, none; on screen and in every export; the import seeds it | closed |
| S2 | Whisker coefficient | Have | 53 | yes `stat_box.whisker_coeff` | The factor beside "Whiskers" (2026-12-04, #1464) | closed |
| S3 | Quartile (percentile) rule | Have | 53 | yes, "default" only (`stat_box.quantile`, F-603) | Statistics toolbar of a box plot > "Quartiles" (2026-12-04, #1464): linear, averaged ranks (Origin's default), nearest rank, empirical, Weibull, (n - 1); the import seeds it | closed |
| S4 | Box range (25-75 or other percentile pair) | Missing | 53 | yes `stat_box.box_range` | none | 25-75 only; 2 (25-75) on 670 of 670 corpus plots, so low use |
| S5 | Box style: box, I-shaped, diamond, notched | Missing | 53 | yes `stat_box.box_style` | none for box | plain box only; Read, but not drawn for a box layer (F-604 "box style other than a plain box, 22 plots"); used only to turn a violin's inner box on or off (`violinInnerSeed`). Searched `notch`, `boxStyle`, `diamondBox` |
| S6 | Box width (percent) | Missing | 53 | located (F-605 byte 5 of the 147-byte plot header; oracle `BoxChart/BoxWidth` 30, 50, 80) | none | fixed; Searched `boxWidth`, `box width`, `halfWidth` (only the draw routines `statRenderBox.ts:242`, `statRender.ts:420`) |
| S7 | Gap between boxes / groups, overlap, sub-group gap | Missing | 53 | located (oracle `Spacing/Gap` 20-38, `Overlap`, `SubgroupGap`; F-386) | none | fixed slots; `groupPitch` below is only the pitch an imported page proves |
| S8 | Pitch of boxes inside a group | Import only | 53 | yes `stat_group_pitch` (F-428, F-460) | none (set only by import, `lib/originStatAxes.ts:42-44`) | `lib/statGroupPositions.ts` draws it on an imported page |
| S10 | Outlier symbol shape, size, colour | Missing | 53 | located (oracle `Outliers/Extreme/{Shape,Size,FillColor,EdgeColor}`, `OutlierSub/*`) | none | flier radius 2.5 px fixed (`statDotSize.ts:4`) |
| S12 | Data points beside the box (types 3, 4) | Missing | 53 | yes `box_type` 3, 4 | none for box (raincloud only on a half violin: "rain points", `StatDist3Controls.tsx:81-86`) | 19 corpus plots use types 3 or 4 |
| S14 | Mean marker | Partial | 53 | yes `stat_box.mean` | "summary" = mean (`StatMarksControls.tsx:144`) | diamond only; one of none / mean / median; Origin has shape (oracle `ShapeMean` 1, 2, 3, 9), edge width, colour. Mean is drawn without bars only by import (`boxMarksSeed`) |
| S15 | Median line / median symbol, its colour, width, extend | Missing | 53 | located (F-605 byte 77; oracle `Lines/Median*`, `Percentile/ShapeMedian`) | "summary" = median draws a 7 px square (`statRenderBox.ts:95-117`); the median line in the box is fixed | - |
| S16 | Other percentile symbols (1, 99, min, max) and their size | Missing | 53 | yes `stat_box.symbols`, `symbol_size` | none | Size in points read from `_BCO2` byte 108 |
| S17 | Fill, border, whisker, median colours | Partial | 53 | located (F-605, F-429; oracle `Patterns/*`, `Lines/*Color`) | only "color by" (a colour per level of one factor, `StatStage.tsx:268`); theme palette | no colour picker; You cannot choose a colour for a box. Origin colour indices are not mapped to RGB (F-605) |
| S18 | Border width, whisker line width, cap length | Missing | 53 | located (oracle `Patterns/All/Border/Width`, `Lines/WhiskerCaps*`) | none | - |
| S19 | Connect lines through means / medians / percentiles / data | Partial | 53 | located (oracle `ConnectLine/*`) | "connect means" checkbox (`StatMarksControls.tsx:171`), box and strip with a group | means only; no style, width, colour; Median / percentile / data lines missing |
| S20 | Distribution curve beside the box (normal, KDE) | Missing | 53 | located (oracle `Histogram/Distribution/{CurveType,KDEBandwidth,Filling,StayWithBox}`) | none (violin is a separate mode; no box + curve) | No ledger row names it |
| S22 | Label row under the axis (Comments or Long name) and prefix | Import only | 53 | yes `stat_label_row`, `stat_label_prefix` (F-387) | none (set only by import, `statAxisSeed`) | Drawn live by `statLiveText.ts` on an imported page. The Channels card "legend labels from header row" (`ChannelsCard.tsx:95`) feeds series labels, not these ticks |
| S23 | Category label rotation, wrapping | Partial | 53 | located (axis tick label options) | "labels" 0 / 45 / 90 degrees and "wrap" (`StatMarksControls.tsx:228,240`) | 3 angles; wrap 12 characters, 3 lines; Origin takes any angle |
| S24 | Two-tier group labels / group brackets under the axis | Partial | 53 | partial (`groupRow`) | nested axis when "then by" is set | Not a free bracket; follows the factor |
| S25 | Significance brackets and stars from a test | Partial | 53 | yes `stat_brackets`, annotation stars (F-422, F-461) | "compare" off / brackets / letters, "test" Tukey HSD or Dunnett, "control", "exact p" (`StatMarksControls.tsx:178-210`); "p-values from" a result or three worksheet columns, thresholds, "show p", "show ns" (`StatSigControls.tsx:96-139`) | brackets placed by the app; Cannot place, drag or add one bracket by hand. Imported stars: only hide or delete (`StatPageMarksControls.tsx:16-30`) |
| S27 | Bracket or star font, line width, colour | Missing | 53 | located (ledger F-422 notes; no oracle leaf) | none | - |
| S28 | Value-axis range and axis titles (box, violin, bar) | Import only | 53 | yes `y_from/y_to`, `x_title`, `y_title` (`valueRange`, `dist2Extra.xTitle/yTitle`) | none (set only by import; `StatPicks.valueRange` has no writer outside `originStatAxes.ts`, `originBarState.ts`) | Searched `valueRange`, `yTitle`, `xTitle`, `yLim` in components/store: no Stat control. The ridgeline x title and Pareto right title do have fields (see 1C, 1D) |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S9 | Outliers shown or hidden | Have | Statistics toolbar > "points": all / outliers / none (`StatMarksControls.tsx:116`) |
| S11 | Data points over the box (box + dots), jittered | Have | "points" = all, with "jitter" off or 25-100 percent (`StatMarksControls.tsx:116,128`) |
| S13 | Dots only (type 1), bar (type 5) | Have | Strip mode (mode strip, `StatStage.tsx:224`), Bar mode |
| S21 | Sub-groups: second factor | Have | "then by" (`StatStage.tsx:244`) |
| S26 | Star text and cut-offs | Have | threshold rows, editable mark text (`StatSigControls.tsx:54-80`) |
| S29 | Per-box count captions, empty levels, summary table | Not applicable | "n", "empty levels", "summary" (`StatStage.tsx:303-313`) |

### Violin, half / split violin, strip, paired, ridgeline

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S30 | Violin kernel bandwidth | Partial | 53 | located (oracle `Distribution/KDEBandwidth`; `stat_marks` bandwidth variants "not exercised", F-247) | half / split violin and ridgeline: "bandwidth" scott / silverman / factor (`StatBandwidth.tsx:17`, used `StatDist3Controls.tsx:89`); plain violin: none | factor 0.001-100; Plain violin has no bandwidth control (only 2 call sites of `BandwidthPicker`) |
| S31 | Violin inner marks (none, median, quartiles, both), inner box | Partial | 53 | yes (`box_style` -> `violinMarks`, F-604) | half / split violin "inner marks" (`StatDist3Controls.tsx:78`); plain violin: fixed box | 4 choices; The import seed `violinMarks` / `violinMean` is inert on a plain violin: `withDist3` stamps them only on `sideviolin` (`statDist3Stamp.ts:33-36`) |
| S32 | Violin mean marker | Partial | 53 | yes `box.mean` | half / split "mean" (`StatDist3Controls.tsx:81`); plain violin: "summary" = mean | diamond |
| S35 | Strip (column scatter) | Partial | 53 | yes (`plotType strip`) | mode Strip: points all / outliers / none, jitter, summary + error bars | point radius 2 px fixed (`statDotSize.ts:6`); No point size or symbol control |
| S36 | Paired plot lines on or off | Missing | 53 | located (`paired_lines_off`, `ShowDataLine`; F-247 "not built into the Stat paired mode") | none | Paired controls: before, after, mean +- CI, "by direction", tolerance (`StatDist3Controls.tsx:130-160`) |
| S37 | Paired plot line colours (by direction) | Partial | 53 | yes (`paired` kind) | "by direction" (`StatDist3Controls.tsx:140`) | increase / decrease / same; No colour picker |
| S39 | Ridgeline colours | Partial | 53 | yes `ridge.colors` | per-ridge colour pickers with "back to palette" (`StatDist2ExtraControls.tsx`, `RidgeStyleControls` line 114) | at most 8; Origin "fill colormap" (oracle `ridgeline/fill_colormap`) has no control |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S33 | Half violin, left or right, split | Have | "side" right half / left half / split (`StatDist3Controls.tsx:75`), "then by" with two levels for split |
| S34 | Raw points with the violin | Have | "points" and "jitter" on violin (`StatMarksControls.tsx:116`); "rain points" on a half violin |
| S38 | Ridgeline overlap | Have | "overlap" number field (`StatDist2Controls.tsx:41`) |
| S40 | Ridgeline bandwidth | Have | "bandwidth" (`StatDist2Controls.tsx:47`) |
| S41 | Ridgeline legend, x title, value range, extension, opacity, outline | Have | `StatDist2ExtraControls.tsx:94-104,228,247-259` |

### Histogram, distribution plots, CDF, Q-Q, marginal, Pareto

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S42 | Histogram bin width, begin, end (Stat Stage histogram) | Missing | 53 | yes only for a histogram layer of a multi-layer page (`curve.histBins`, F-255, F-283) and marginal strips (`bin_x`, `bin_y`); not for a one-layer Stat page | "bins" rule select: fd, sturges, scott, rice, sqrt, auto (`StatDistControls.tsx:86`, list `lib/plotviewSanitize.ts:143`) | rule only; Fixed width and start exist only for marginal strips (`StatDist2ExtraControls.tsx:29-37`). Searched `binWidth`, `histBins`, `binStart` in components |
| S43 | Histogram series on an imported multi-layer page (begin, end, width, closed side, last bin, norm) | Import only | 53 | yes `histBins` | none: `SeriesStyle.hist` is written only by the importer (`lib/originCurveText.ts:76`) | Searched `hist:` writers over lib, store, components: only the importer. Closed side ("left" / "right") and last-bin rule have no control anywhere |
| S44 | Counts, probability, density | Missing | 53 | yes (`HistBins.norm`, `DataHeight`) | none on the Stat histogram: counts by default; density only while a fit is on; 100 percent when split and stacked | Y-axis caption in `statRenderHist.ts:46` |
| S45 | Cumulative histogram (counts and cumulative percent on a right axis) | Partial | 53 | yes (HISTPROB pairing, `plot_kinds.md` "Histogram + probabilities") | CDF mode (Proportion / Count, `StatDistControls.tsx:95`) is a separate plot | A user cannot build the combined two-axis page that import draws |
| S46 | Distribution curve over the histogram | Partial | 53 | located (oracle `Distribution/CurveType` 0, 2, 8) | "fit" none / norm / logistic / laplace / uniform (`StatDistControls.tsx:58`) | 4 curves; No lognormal, exponential, Weibull |
| S50 | Q-Q statistics box (Mean, SD, N, AD, P) and legend | Missing | 53 | located (`ParamTable`; F-201, F-245) | none | - |
| S51 | Marginal plot: margin kind, bin rule, bin width and start, split, colour and size by | Partial | 53 | yes (`plotType marginal`, `bin_x`, `bin_y`, F-160) | `StatDist2Controls.tsx:93-118`, `StatDist2ExtraControls.tsx:29-52` | margins histogram / box / rug; Origin also draws density / violin margins (oracle `marginal/*` names) |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S47 | Distribution plot of several columns together | Have | "columns" picker, "stack", "100 %" (`HistColumnsPicker.tsx`, `StatDist3Controls.tsx:63-72`); CDF takes several columns too |
| S48 | CDF: proportion or count, band, fit, rug | Have | `StatDistControls.tsx:95-105,44-50` |
| S49 | Q-Q: orientation, reference line, confidence band, level | Have | `StatQQControls.tsx:24-58` |
| S52 | Pareto: bar colour, line colour, right title, table, reference line | Have | `StatParetoControls.tsx:42-80`, `StatParetoColors.tsx:30` |

### Column statistics charts (Stat mode Bar)

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S53 | Mean with SD, SE or CI from the raw values | Partial | 53 | n/a (Origin keeps error columns; read as `yErr`) | "error bars" none / SD / SE / 95% CI, plus "from column" (`StatMarksControls.tsx:156`) | CI level fixed 95 percent; Origin's `CIProbability` is settable; not here |
| S57 | Group table under the axis | Partial | 53 | no | "summary" opens a side dock (`StatStage.tsx:312`, `StatSummaryTable.tsx`); "n" captions (`StatStage.tsx:307`) | Pareto alone has a table under the axis |
| S58 | Bar fill, border, pattern, width, gap | Missing | 53 | partial (`bar_marks_not_decoded`) | none on the Stat bar | - |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S54 | Stacked and 100 percent | Have | "layout" Grouped / Stacked / 100 % (`StatStage.tsx:280`) |
| S55 | Categories from a text column | Have | "group by" lists text columns (`StatStage.tsx:229`, `withTextGroupChannels`) |
| S56 | Order of categories | Have | worksheet column menu "Reorder levels..." (`components/Stage/worksheet/WorksheetMenus.tsx:202`, panel `workshops/levelorder/LevelOrderPanel.tsx`) |

### Maps: heat map, contour, image, colour bar, XYZ gridding, 3D, profiles

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S59 | Palette choice | Partial | 58 | yes for a framed heat map (`map_scale.colors`) | Map tab toolbar "map" select (`components/Stage/MapToolbar.tsx:247-253`) | viridis, magma, gray, rdbu (`lib/colormap.ts:59`); Origin has many palettes |
| S60 | Custom colour list | Import only | 58 | yes `map_scale` colours and range (`lib/mapPageView.ts:61-64`) | none | Searched `customColormap`, `cmapColors`, `palette` writers: only `mapPageView` reads it |
| S61 | Flip (reverse) palette | Missing | 58 | no | none | Searched `reverse`, `flip` with colormap: none |
| S62 | Number of levels | Partial | 58 | no (`map_scale_not_decoded`) | Inspector > 2-D map > Contour lines > "Levels" (`components/Inspector/MapCard.tsx:97`), only while "Contour lines" is on | 4, 6, 8, 12, 16, 20; Heat map itself is continuous |
| S63 | Level values (custom levels, minor levels) | Missing | 58 | no | none | The export route accepts a list (`src/quantized/calc/figure_map.py:72-78`); no UI sends one |
| S66 | Colour above and below the range, missing-value colour | Missing | 58 | no | none | Limits saturate; empty cells are blank |
| S67 | Filled contour, contour lines only, heat map | Partial | 58 | yes (`figure.map.kind`) | toolbar "Contours" toggle (`MapToolbar.tsx:264`) adds lines over the heat map | heat map or heat map + lines; Route has line contour with labels (`figure_map.py` `kind contour`, `label_contours`); UI never sends them |
| S68 | Contour line labels | Missing | 58 | no | none on the map; the ternary contour has "line labels" (`TernaryFieldControls.tsx:114-119`) | - |
| S69 | Contour line colours, width, style | Missing | 58 | no | none | - |
| S70 | Colour bar shown or hidden | Missing | 58 | yes, as a colour-bar layer (read only for its title: `map_colorbar_of`) | none: always drawn (`MapStage.tsx:329`, `mapColorbar.ts`) | - |
| S71 | Colour bar title | Import only | 58 | yes `map_colorbar_title` | none on the 2-D map: text is channel label, unit and " - log" (`mapColorbar.ts:60-62`) | Only the 3D panel has a "Z label" field (`Map3dPanel.tsx:93`) |
| S72 | Colour bar tick labels, size, position | Missing | 58 | no | none: 14 px bar on the right, round ticks (`mapColorbar.ts:23-52`) | - |
| S73 | Image (plot 220) | Partial | 58 | yes (opens as heat map) | gallery "Contour / Heatmap", palette gray | No true-colour (RGB) image display found |
| S75 | Matrix from a worksheet range | Missing | 58 | yes (matrix books import) | none found: a map needs X, Y, Z columns on a grid; "Map gridding..." makes a map from XYZ | Searched `to matrix`, `convert to matrix`, `matrix sheet`: none (UNSURE 3) |
| S76 | 3D surface, 3D scatter, bars, vectors, waterfall (map views) | Partial | 58 | no (3D out of scope in the parity plan) | Map tab "3D" button (`MapToolbar.tsx:274`), panel kind select, elevation, azimuth, style, labels (`Map3dPanel.tsx:75-103`), extra fields (`Map3dExtFields.tsx`) | 5 kinds; Origin 3D options not decoded, so equality is unknown |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S64 | Log colour scale | Have | toolbar "log" (`MapToolbar.tsx:255`); contour spacing linear / log (`MapCard.tsx:106`) |
| S65 | Colour limits, min and max | Have | toolbar colour-limit fields (`MapToolbarColorLimits.tsx`) and Inspector (`MapColorLimits.tsx`) |
| S74 | XYZ contour with gridding | Have | channel X / Y / Z selects (`MapToolbar.tsx:240`), Inspector "Grid method" (7 methods, `MapCard.tsx:58`), "Resolution", Plot > Layout "Contour from scattered XYZ..." (`plotCommands.ts:122`), Analyze > Transform & signal > "Map gridding..." (`analysisCommands.ts:93`) |
| S77 | Line profiles (H, V, free segment) | Have | Map toolbar cut tools with width (`MapToolbarCutTools.tsx`) |

### Pie, polar, ternary, vector, bubble, waterfall, radar, Smith chart

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| S78 | Pie slice colours | Missing | 59 | no (`pie_marks_not_decoded`) | none: theme palette (`workshops/pie/usePie.ts:61`) | `PiePanel.tsx` has Labels, Values / Ring, Hole, "+ Ring" only |
| S79 | Pie labels and percent | Missing | 59 | no | none: percent printed on a single pie for wedges of 3 percent or more, names in the legend (`src/quantized/calc/figure_pie.py:33,114`) | Not switchable |
| S80 | Pie pull-out (explosion) | Missing | 59 | no | none | - |
| S82 | Pie start angle | Missing | 59 | yes, but only 90 is accepted (F-111) | none (fixed 90, clockwise, `figure_pie.py:110`) | - |
| S84 | Polar angle units (degrees / radians) | Missing | 59 | no (only `coordinates: polar`) | none: X is degrees (`lib/polar.ts:6,31`) | Polar mode has only two toolbar buttons (`PolarStage.tsx:47-53`) |
| S85 | Polar direction, zero position | Missing | 59 | no | none: counter-clockwise, 0 east (`lib/polarFigureSpec.ts:11`) | - |
| S86 | Polar radius scale and range | Missing | 59 | no | none: auto shared range (`polarFigureSpec.ts:46`) | linear |
| S88 | Vector plots (XYXY end points, XYAM) | Partial | 55 | partial: 218 as arrow marks with head size, angle, open (F-116, F-231); 208 not drawn | Plot > Create > "Vector field..." takes X, Y, U, V on a grid (quiver or streamline), 3D vectors (`Map3dExtFields.tsx:143-179`) | Imported arrows are "data marks" with no control (import only); no end-point (XYXY) or angle / magnitude (XYAM) form for user data |
| S91 | Waterfall (2D offset) | Partial | 55 | located (F-222 `XOffset`, `YOffset`; page left out) | Plot > Layout > "Waterfall..." and the Channels card slider (`commands/waterfallCommand.ts`), 3-D waterfall window (`workshops/waterfall/Waterfall3dSection.tsx`) | one offset fraction of the Y span; No separate X offset or fill |
| S92 | Radar (spider) | Missing | 59 | no | none | `plans/ORIGIN_STUDENT_GAP_FINDINGS.md:424`; not scheduled (`plans/ORIGIN_FEATURE_GAP_PLAN.md:584`) |
| S93 | Smith chart | Missing | 59 | no | none | `plans/ORIGIN_STUDENT_GAP_FINDINGS.md:425` |

| ID | Option | Verdict | Control |
|---|---|---|---|
| S81 | Pie hole (doughnut) | Have | "Hole" slider (`PiePanel.tsx:62`) |
| S83 | Several rings, values from X-label column | Have | "+ Ring", "Ring k", "Labels" (`PiePanel.tsx:41,51,74`); opened from the gallery tile "Pie / Doughnut" (`figureDialogActions.ts:55`) |
| S87 | Ternary: scatter, line, contour, heat map, vector, colour map, levels, lines, line labels, Z limits, path colour, width, dash, markers | Have | Ternary diagram workshop (`workshops/ternary/TernaryFieldControls.tsx:83-119`, `TernaryPathControls.tsx`), opened by Plot > Create > "Ternary diagram..." (`analysisCommands.ts:141`) |
| S89 | Bubble: size column | Have | curve popup > Plot details > Marks > "Size by" (`components/overlays/figuredialogs/curve/MarksTab.tsx`, field `Inspector/SeriesMarkMapControls.tsx:81`) |
| S90 | Colour-mapped scatter: colour column | Have | "Color by" (`Inspector/SeriesFillColorControls.tsx:77`, tab `FillBarsTab.tsx`) |

---

## Worksheets, books and stored analysis

17 have, 20 partial, 5 import only, 10 missing, 3 not applicable, 2 unsure.

### Worksheet columns

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| W1 | Column short name (A, B, ...) | Missing | 60 | yes (`origin_column_names`, `windows.py` 0x12) | none. Letters are derived from position (`W/GridHeader.tsx:125`). | Origin lets you rename the short name; formulas use it; Search: `short name`, `shortName`, `renameColumn`, `rename column` over components, store, lib, commands: only read-side hits. The column-list editor (`components/workshops/sheetstructure/ColumnList.tsx`) edits the long name, not a short name. Low value. |
| W4 | Comments | Partial | 60 | yes (`column_comments`; label rows from the third on are joined, F-491) | same editor, field "Comments" | Origin's cell is multi-line; the editor field is a single-line `<input>` (`HeaderEditor.tsx:110`); An imported multi-line comment shows with its line breaks removed in the one-line field. UNSURE: whether the grid header keeps the `\n` display. |
| W5 | User-defined label rows (user parameters) | Partial | 60 | yes, but folded into the comment (docs line 1252: rows below Comments "not distinguished from further comment lines") | `HeaderEditor.tsx:170` ("New parameter" name and value per column, remove button), `lib/userParams.ts`; used by "Legend label from parameters..." and "Order curves by parameter..." (`W/worksheetEditMenus.ts:63-65`), "Sort columns by label" (`:90`) | one value per parameter per column; no row-height or visibility toggle; Imported user rows arrive as comment lines, so they are not turned into parameters. |
| W6 | Sampling interval (x0, dx; "Set Sampling Interval") | Import only | 60 | yes (curve fields `xStart`/`xStep`, `opju_column_interval.py`; sampling name/unit NOT decoded) | none as a column property. An imported page draws it (`lib/originOverlayFigure.ts:165` `rowNumberView`). Equivalent by hand: "Fill column with > linear sequence" Start/Step (`W/worksheetEditMenus.ts:56`, `W/worksheetDialogs.ts:75`) which writes an explicit X column. | Search: `sampling`, `xStart`, `xStep` (only axis tick step and the importer hit), `x increment`, `row number`. A user cannot plot a column "against its own index with x0 and dx" without an X column. |
| W8 | Designation group, subject | Import only | 60 | yes (`windows.py:72-73`, codes 7 and 8) | none: `SET_AS_CHOICES` (`lib/setAsChoices.ts:10-18`) lists only seven entries. The store accepts them (`store/columnDesignationActions.ts:36`) and plots skip them (`lib/selectionplot.ts:87`, `lib/plotSetup.ts:85`). | Search: `"group"`, `"subject"`, `Set As` over components/store/lib. Smallest fix: add two entries to `SET_AS_CHOICES`. |
| W10 | Column width | Partial | 60 | located (docs line 1219: u32 at 0x00 "display width", not decoded) | drag the header edge, double-click to autofit (`W/GridHeader.tsx:222-229`, `W/useColResize.ts`) | pixels; no numeric field; session state only (`W/useWorksheetView.ts:236`, comment "widths are SESSION state only"); Not saved in `.dwk`. |
| W12 | Number format (decimal places, scientific, engineering, thousands separators, custom) | Partial | 60 | located (docs line 1225: 0x1E high nibble 0 decimal, 1 sci, 2 engineering, 3 with separators, 5 custom; not surfaced) | right-click header > "Number format..." (`W/worksheetEditMenus.ts:61` > `W/worksheetDialogs.ts:54`): Auto, Decimal places, Scientific, Significant digits, one Digits field | decimals 0-17, sci 0-17, sig 1-17. Missing: engineering, thousands separators, custom, per-column currency; Imported formats are not applied either. |
| W13 | Column type: Numeric / Text / Text & Numeric | Partial | 60 | yes (`origin_text_columns`, offset 30 low nibble, F-571) | none to convert a column's storage type. Cells commit only numbers (`W/useCellEdit.ts` `commit`: "false when it is not a number"). Text columns arise from import, "Recode..." (`W/WorksheetMenus.tsx:201`) and "Text to columns..." (`:80`). The corner "Modeling type" select (`W/ColumnTypeSelect.tsx`, `W/columnTypeMenu.ts`) is continuous / ordinal / nominal for statistics, not storage. | no Text & Numeric (mixed) column; A user cannot type a label into a numeric column. |
| W14 | Date and Time column formats (Date, Time) | Missing | 60 | yes (`origin_column_formats`, `opj_books.py:42`, written at `:372`) but NO consumer: `origin_column_formats` appears nowhere in `frontend/src` or in the routes | none per column. Only the X column: timestamps (`metadata.time_is_datetime`) draw as `YYYY-MM-DD HH:MM:SS` (`W/cellFormat.ts:103`) and a time-of-day X (`time_is_clock`). Global "Date format" pref (`components/overlays/PrefsNumbersPane.tsx:76`): browser locale or ISO. | Read but never applied: an imported Date column shows Julian day numbers (hint says `unix_epoch_day` 2440587). Search: `column_formats`, `unix_epoch_day`, `"datetime"`, `date format`, `dateFormat`. Smallest fix: apply the hint when the grid formats a value column. |
| W15 | Date display string (date only, with time, 0x1F sub-format) | Missing | 60 | located (docs line 1226, "not decoded") | none (see row 14) | - |
| W16 | Month and weekday formats | Missing | 60 | yes (kind `month`, `day_of_week`; weekday numbering "not established") | none | Same gap as row 14. |
| W17 | Categorical column with level order | Partial | 60 | located (docs line 1093: "a Text column's category map" not interpreted) | right-click header on a categorical column: "Recode..." and "Reorder levels..." (`W/WorksheetMenus.tsx:201-202` > `components/workshops/levelorder/LevelOrderPanel.tsx`) | only offered when the column already has levels (`lib/categorical.ts:173`); Origin's saved category order is not applied on import. |
| W18 | Column formula F(x)= (Set Column Values) | Partial | 60 | no | right-click header > "Set column values..." (`W/worksheetEditMenus.ts:54` > `W/SetColumnValuesDialog.tsx`); toolbar "New column from formula" (`W/worksheetMenuModel.ts:176`) | a formula on a new or computed column recalculates (`Dataset.formulas`); on a data column the dialog writes values only (dialog header text); Origin recalculates a formula on any column (Auto/Manual). Unread on import, so imported F(x) columns are plain values. |
| W19 | Cell formulas (typed `=...` in a cell) | Missing | 60 | no | none: a cell edit must be a number or a date | Search: `cell formula`, `cellFormula`, `spreadsheet formula`: no hit. |
| W20 | Sparklines (per-column inline mini plots) | Missing | 60 | located (embedded graphs without a stored header, 528 of them, `docs/origin_re/opju_embedded_graphs.md:21`; the label row is part of the comment, docs line 1252) | none in the worksheet. The Library row draws an automatic preview (`components/Library/Sparkline.tsx`), which is not a column option. | Search: `sparkline` over components, store, lib, commands. |
| W21 | Column colour (font, background) | Partial | 60 | no | partial stand-ins: right-click header > "Conditional format..." (`W/cellRulesDialog.ts:103`: two value rules, one statistic rule, 2- or 3-colour scale) and row colour and marker (`W/rowStyleDialog.ts:56`) | no fixed fill or font colour per column; Search: `column colour`, `columnColor`, `colCol`. |
| W22 | Missing-value rule (a code such as -9999 treated as missing) | Missing | 60 | no | none. Only transform tools: "Drop rows with a missing value" (`components/workshops/transformPreview/ReshapeCleanFields.tsx:70`) | Search: `sentinel`, `-9999`, `na_values`, `nodata`, `as missing`, import wizard files. |
| W23 | Complex column | Partial | 60 | yes (`.opj`: `origin_complex_imaginary`; `.opju`: real part only, loss `complex_imaginary_omitted`) | "Set column values..." complex expression writes a real/imaginary pair (`W/SetColumnValuesDialog.tsx:293`); "Argand plot" and "Nyquist plot" (`W/complexPairMenu.ts:18`) | two real columns, not one complex column |

| ID | Option | Verdict | Control |
|---|---|---|---|
| W2 | Long name | Have | Double-click the column header (`W/WorksheetPane.tsx:359` opens `W/HeaderEditor.tsx`, field "Long Name" at `HeaderEditor.tsx:110`), or Shift+F2, or right-click > "Edit Long Name / Units / Comments..." (`W/worksheetEditMenus.ts:53`). Also `Column list...` (`W/sheetViewItems.ts:28`). |
| W3 | Units | Have | same editor, field "Units" |
| W7 | Designation X, Y, Z, Y error, X error, label, disregard | Have | Right-click header > "Set As" (`W/worksheetMenuModel.ts:66`, list `lib/setAsChoices.ts:10`); setter `store/columnDesignationActions.ts` |
| W9 | Column order | Have | right-click header > "Move column" left / right / first / last (`W/worksheetEditMenus.ts:77`); "Sort columns by label..." (`:90`); insert and delete column (`:67-70`) |
| W11 | Hidden columns | Have | right-click header > "Hide column" / "Show all columns" / "Hidden columns" (`W/columnViewMenu.ts:46`); also toolbar "Columns" menu |

### Rows and cells

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| W25 | Masked cells (one cell) | Import only | 60 | yes (`origin_masked_cells`, F-551) | none. Only whole rows can be masked. | Search: `maskCell`, `mask cell`, `cellMask`, `masked cell` over components, store, lib: only `originOverlayMask`/`rowSidecars` read it. B-38 is a provisional owner decision. The worksheet itself shows the cell unmasked. |
| W26 | Worksheet data filter (column conditions) | Partial | 60 | yes, only the `>` strict operator is proven (F-119, B-37); `<` and `<=` left out | two controls. (a) filter bar above the grid, one column + one operator + 1 or 2 values (`W/WorksheetFilterBar.tsx:6-14`, mounted `W/WorksheetPane.tsx:255`), session state (`W/useWorksheetView.ts:231`). (b) palette "Data filter..." (`commands/dataCommands.ts:197` > `components/workshops/datafilter/DataFilterPanel.tsx`): range per continuous column, level checklist per categorical column, ANDed, saved on the dataset. | Missing: OR between columns, text "contains / starts with" in the panel, a free expression, strict versus inclusive bound; An imported filter is applied only to imported page curves (B-37), not to the worksheet or the dataset `filter`. |
| W27 | Hidden rows (Row > Hide) | Missing | 60 | no | none; filter and Exclude do the same job without a manual hide | Search: `hide row`, `hiddenRows`, `hidden row`. Row menu lists Mask, Exclude, Keep only, Use as row range, Plot only these rows, Extract, Insert, Delete, Move (`W/worksheetMenuModel.ts`, `W/rowSelectionMenu.ts`, `W/worksheetEditMenus.ts:112-127`). |
| W28 | Row labels | Unsure | 60 | no | none as an object. Stand-ins: the "label" designation (row 7) feeding "Point labels" (`components/Inspector/PointLabelsCard.tsx`) | UNSURE: I did not confirm that Origin has a separate row-label feature beyond a Label-designated column; if not, this row is `n/a`. Owner or Origin check needed. |
| W29 | Cell text formatting (font, bold, colour, alignment) | Missing | 60 | no | none; conditional format only (row 21) | Cell notes exist (`W/cellNoteMenu.ts`) but are comments, not formatting. |
| W30 | Merged cells | Unsure | 60 | no | none | UNSURE: I could not confirm Origin merges data cells in a worksheet. No hit for `merge cells`, `mergeCells` outside Stat axes. |
| W31 | Frozen rows or columns | Partial | 60 | no | right-click header > "Freeze through column" / "Unfreeze columns" (`W/columnViewMenu.ts:67,75`); saved as `Dataset.frozenCols` | columns only; no frozen rows (no `frozenRows`) |

| ID | Option | Verdict | Control |
|---|---|---|---|
| W24 | Masked rows (whole row) | Have | right-click a row number > "Mask row" / "Unmask all rows" (`W/worksheetMenuModel.ts:241,247`); row selection > "Exclude" / "Keep only" (`W/rowSelectionMenu.ts:22-23`) |
| W32 | Sorting | Have | right-click header "Sort ascending / descending" (`W/worksheetMenuModel.ts:100,106`, data sort), "Sort worksheet..." (`W/worksheetEditMenus.ts:93` > `W/worksheetDialogs.ts:25`: up to three keys, each up or down) |

### Sheets, books and project objects

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| W33 | Several sheets per book | Partial | 61 | yes (`origin_book` with `@N`, `origin_books`) | File > "Import as sheets of one workbook..." (`commands/fileCommands.ts:88`); "Combine workbooks" dialog (`components/overlays/CombineWorkbooksDialog.tsx`); "Extract rows... to a new sheet" (`W/rowSelectionMenu.ts:36-37`). Sheet tabs under the grid (`W/SheetTabs.tsx`) are keyed on Origin metadata (`lib/grouping.originSheetGroups`). | no "Add sheet" to an existing workbook found; UNSURE: whether sheet tabs show for a user-made multi-sheet workbook (the header comment says Origin families only). Search: `Add sheet`, `New sheet`, `New worksheet`. |
| W35 | Book long name (and short name) | Partial | 61 | yes (`origin_book_long`) | Library workbook right-click > "Rename..." (`lib/workbookContextActions.ts:152`); "Properties" dialog is read-only (`components/Library/WorkbookPropertiesDialog.tsx`) | one name; Origin has short name plus long name |
| W37 | Matrix book: dimensions, X and Y coordinates | Partial | 58 | yes (`origin_matrix`: rows, cols, `x_range`, `y_range`, `coordinates_recovered`) | the matrix arrives as a flat X, Y, Z worksheet (`src/quantized/io/origin_project/opj_matrix.py:138-158`); no matrix object, no "Set X/Y values". User route: type X, Y, Z columns, then "Map gridding..." (`commands/analysisCommands.ts:93`) or the scatter-to-map button (`components/Stage/ScatterMapButton.tsx:11`); a grid map opens through "Open map" (`lib/datasetContextActions.ts:44`) | no matrix window with image view and editable coordinates; Search: `matrix`, `virtual`, `Matrix from` over commands, components, store, lib. |
| W38 | Several matrix objects (matrix sheets) | Partial | 58 | yes | same as row 33 (each sheet is a dataset) | - |
| W39 | Convert worksheet <-> matrix | Partial | 58 | n/a (action) | XYZ to grid: "Map gridding..." (`commands/analysisCommands.ts:93`); matrix to worksheet: nothing to do, the map already is X, Y, Z columns | Origin has direct convert commands and a "Convert to XYZ" |
| W40 | Virtual matrix (map over a worksheet range) | Import only | 58 | located (`VM...` records, 195 to 206, reported undecoded, docs line 1078) | none. import only, no new controls (2026-12-04, #1465: 54 of 59 map plots of virtual matrices open) | As of this tree they are not read, so "import only" means "will be, no control". Nearest control: row 37 route. |
| W41 | Embedded graph in a sheet or cell | Missing | 61 | located (`opju_embedded_pages.py`; `FitLine*` and `Residual*` graphs and 39 stored sparklines have headers, 528 sparklines have none) | none: a graph is its own page; no way to embed one in a sheet | Search: `embedded graph`, `in-cell`, `incell`, `graph in cell`. |
| W42 | Report sheets (fit report with `cell://` links) | Partial | 61 | yes (`origin_report_sheets`) | read only in Inspector (`components/Inspector/OriginProvenanceCard.tsx:135`). A user's own fit report: Curve fit > "Fit report" (`components/workshops/curvefit/FitReportSection.tsx`) and result books (`components/workshops/resultbook/`) | no live-linked report sheet |
| W44 | Notes windows | Partial | 61 | yes (`origin_notes`, `src/quantized/io/origin_project/notes.py`) | imported text is read only (`OriginProvenanceCard.tsx:127`). The user's own: one free-text box per dataset (Inspector card, `components/Inspector/NotesCard.tsx`); File "New note" does not exist (Search: `new note`, `createNote`, `notes window`). | no separate note windows, no rich text |
| W45 | Results log | Import only | 61 | yes (`origin_results_log`, `origin_results_log_records`) | imported log is read only with a copy button (`OriginProvenanceCard.tsx:131,310`). No log of the user's own operations. Saved analysis results are objects instead (`components/workshops/analysisresults/AnalysisResultPanel.tsx`). | Search: `results log`, `resultsLog`, `session log`, `activity log`. |
| W48 | Project and folder comments | Partial | 61 | no | folder right-click "Properties..." has a notes field and an accent colour (`folderRowMenu.ts:82`, `lib/types.ts` `FolderNode.notes`) | folders yes; no project-level comment; Not read on import. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| W34 | Sheet names | Have | Library right-click > "Rename..." (`lib/datasetContextActions.ts:89`) |
| W36 | New empty workbook | Have | File > "New workbook" (`commands/fileCommands.ts:72` > `store/newWorkbook.ts`): X + one Y, 32 blank rows |
| W43 | Link tables (`cell://` tables) | Not applicable | none needed: grouped in the Library under "Origin link tables" (`lib/libraryLinkTables.ts`) |
| W46 | Folders: create, rename, move | Have | Library toolbar "New folder" (`components/Library/Library.tsx:250`); folder right-click "New subfolder", "Rename...", "Properties...", "Move to ..." (`components/Library/folderRowMenu.ts:75,81,82,172`); drag and drop (`components/Library/dnd.ts`) |
| W47 | Project dates (created, modified) | Not applicable | none; no consumer except the raw metadata card. The app keeps its own `importedAt`. |
| W49 | Window title (name versus long name) | Have | Library "Rename..." on the dataset, workbook, figure (`components/Library/artifactContextActions.ts:102`) |
| W50 | Graph preview (saved PNG) | Not applicable | n/a: the app draws its own thumbnails (`components/Library/useThumbnail.ts`) and shows Origin's saved picture to compare (`components/Library/OriginSavedPreviewWindow.tsx`) |

### Stored analysis (can a user make the same?)

| ID | Option | Verdict | Item | Read from a file | Control today | What differs |
|---|---|---|---|---|---|---|
| W56 | Recalculation (Auto, Manual, None) | Partial | 61 | no | saved fit result: "Recalculate" button (`analysisresults/AnalysisResultToolbar.tsx:61`), stale dot on the Library row (`components/Library/DatasetRowParts.tsx:96`); "Freeze" (`analysisresults/AnalysisResultFreeze.tsx`) | manual only; no per-fit Auto/Manual/None switch; UNSURE: whether "Freeze" matches Origin's "None" lock; I read only its imports. |

| ID | Option | Verdict | Control |
|---|---|---|---|
| W51 | Nonlinear or linear fit session (function plus fitted parameters) | Have | palette "Curve fit..." (`commands/analysisCommands.ts:90` > `components/workshops/curvefit/CurveFitPanel.tsx`); an imported fit has "Open in Curve Fit" (`components/Inspector/OriginFitSessions.tsx`) |
| W52 | Fixed parameters | Have | Curve fit > "Start values & bounds" disclosure (`curvefit/FitParamsSection.tsx:43`), checkbox "Hold <name> fixed" (`:97`); also in global fit (`curvefit/GlobalFitSection.tsx:124`) |
| W53 | Weights | Have | Curve fit > "Weighting" select (`curvefit/WeightingSection.tsx:27-33`): none, Y error column, Poisson, manual error column, direct weight column |
| W54 | Bounds | Have | same disclosure `FitParamsSection.tsx:43` (start values and bounds) |
| W55 | Input range | Have | Curve fit > "Fit range" (`curvefit/FitRangeSection.tsx:29` > `analysisselection/AnalysisRangeSection.tsx`): X from / to and row range; per series override (`curvefit/FitRangeOverrides.tsx`) |
| W57 | Fit curves and reports tied to their data | Have | a saved result keeps its source and is marked "Out of date" when the source changes (caption in `AnalysisResultPanel.tsx:329`); fit overlay on the plot (`components/Inspector/FitOverlaysCard.tsx`) |
