# What Origin calls things: specimens of wave 52 (`origin-names`)

Evidence only: no importer or app change. Every table below was produced by
`tools/plot_corpus/names_w52.py` (one owned `Origin.Application` instance, a NEW graph of our own per
question, Origin 2026b Student, LabTalk build 10.35): the command that was sent, Origin's read-back (LabTalk
and the plot's format tree through `qz_names.c`), and a PNG Origin exported itself. Numbers in points are
measured on 600 dpi exports (1 pixel = 0.12 pt, so a length has about +-0.12 pt). Pictures and specimens stay
in the local `origin_specimens_w52` folder and are never committed. The byte study of section 6 is
`tools/plot_corpus/names_w52_numfmt.py` (a pure reader).

A plot that sits in a group takes its shape, interior and colour from the group's lists, whatever `set` was
told; the specimens therefore call `GraphLayer::UngroupPlots` on their own new layer first (ledger F-545/F-626
describe the group lists).

## 1. Symbol shape: LabTalk `set %C -k N` (audit C14)

Read-back of `layer.plotN.symbol.kind` equals N for N = 0 to 110. What Origin DRAWS (size 20, black edge, grey
fill, one point per graph, contact sheets `kinds/sheet_kinds_0.png` and `_1.png`):

| N | shape | tree `Symbol/Type` | corpus plots (14,125 plots, 8,744 with a symbol) |
|---|---|---|---|
| 0 | no symbol | 0 | 5,381 (line only) |
| 1 | square | 0 | 2,863 |
| 2 | circle | 0 | 2,580 |
| 3 | triangle up | 0 | 2,214 |
| 4 | triangle down | 0 | 48 |
| 5 | diamond | 0 | 628 |
| 6 | plus (+), unfilled lines | 0 | 19 |
| 7 | cross (x), unfilled lines | 0 | 21 |
| 8 | asterisk (four crossing lines) | 0 | 8 |
| 9 | horizontal bar | 0 | 4 |
| 10 | vertical bar | 0 | 162 |
| 11 | the row number as text ("1" at the first point) | 3 | 4 |
| 12 | upper-case letter series ("A" at the first point) | 2 | 1 |
| 13 | lower-case letter series ("a" at the first point) | 2 | 0 |
| 14 | arrow pointing right | 0 | 0 |
| 15 | triangle left | 0 | 20 |
| 16 | triangle right | 0 | 14 |
| 17 | hexagon | 0 | 35 |
| 18 | five-point star, filled | 0 | 27 |
| 19 | pentagon | 0 | 22 |
| 20 | sphere (shaded ball; its shading ignores the fill colour) | 0 | 53 |
| 21 to 110 | nothing drawn (23, 30, 67 and 101, which the corpus holds, draw nothing here) | 0 | 23: 2, 30: 8, 67: 8, 101: 1 |
| 44, 100 | a filled square (like 1) | 0 (100 and 101 also write a `Symbol/Shape` leaf: 100 + 2^32 and 101 + 2 x 2^32) | 0 |
| 54 | a thin dark-red vertical line with one short horizontal tick | 0 | 0 |
| 58 | a black dashed vertical line | 0 | 0 |

Facts that follow: the importer's table (`curve_style_color._SYMBOL_SHAPES`, 1 to 8) is right for all eight
entries, 4 to 8 included (the comment says 4-8 were "ported from the documented order": they are now seen);
the frontend's `star` is the asterisk of kind 8, not the filled star of 18. Kinds 9 to 20 (342 corpus plots on
90 pages of 33 projects) are drawn by Origin and unknown to the app; 23, 30, 67, 101 and 524543 (21 plots) are not
drawn by this Origin. Kinds 54 and 58 draw something that is not a symbol and is not explained (no tree leaf
changes but the colour index): treat every kind outside 0 to 20 as "no symbol".

## 2. Symbol interior: `set %C -kf N` (audit C16)

Tree leaf `Symbol/Interior` equals N; `layer.plotN.symbol.interior` reads N back. Square and circle look the
same (sheet `interiors/sheet_interiors.png`); grey = the symbol's fill colour, black = its edge colour:

| N | interior | corpus plots with a symbol |
|---|---|---|
| 0 | solid in the EDGE colour (all black here) | 4,577 with the leaf (the 3,800 without one are 0 too) |
| 1 | solid in the fill colour (grey) | 244 |
| 2 | the same picture as 1 (one pixel of difference, in the legend) | 7 |
| 3 | open (white inside) | 0 |
| 4 | divided in four by a plus | 0 |
| 5 | crossed by an X | 0 |
| 6 | one horizontal line across | 0 |
| 7 | one vertical line across | 0 |
| 8 | top half black, bottom half grey | 49 |
| 9 | left half grey, right half black | 0 |
| 10 | top half grey, bottom half black | 0 |
| 11 | left half black, right half grey | 2 |
| 12 and up | nothing drawn | 0 |

## 3. Symbol edge thickness: `set %C -kh N` (audit C20)

Tree leaf `Symbol/EdgeWidth` equals N (255 stays 255). Square, grey fill, black edge, edge measured at 600 dpi
(`edges/sheet_edges.png`):

| N | size 3 | size 9 | size 20 |
|---|---|---|---|
| 0 | 0.12 pt (one pixel, a hairline) | 0.12 | 0.12 |
| 10 | 0.12 | 0.48 | 1.08 |
| 20 | 0.36 | 0.96 | 2.04 |
| 40 | 0.60 | 1.80 | 4.08 |
| 60 | 0.96 | 2.76 | 6.12 |
| 100 | whole symbol | whole symbol | whole symbol |
| 255 (auto) | 0.24 | 0.72 | 1.56 |

The unit: edge width = size x N / 200, that is N percent of the symbol's half size (size 20, N 10 is 1.0 pt;
the fit is within the 0.12 pt pixel for every cell with N from 20 to 60). N = 100 is half the size, which
fills the symbol. Auto (255) is about 0.079 x size (0.24, 0.72 and 1.56 for 3, 9 and 20), equal to N of about
16. Outer width is the size (20.5 pt measured for 20: edge included). Corpus plots with a symbol: 255 on 4,518,
30 on 195 (0.15 x size), 40 on 123, 20 on 22, 0 on 4, 25, 35, 50 and 60 on one each.

## 4. Scale codes: `layer.y.type = N` (audit P4, P5)

Method: nine points, once as 0.01 to 0.99 and once as 1 to 99 (the range set to 0.005 to 0.995 and 0.5 to
99.5), the position of each symbol on the frame measured, each candidate transform fitted with the read-back
`from`/`to` (largest position error, in frame fractions; the fit decides, the tick labels in the pictures
`scales/sheet_scales_*.png` confirm). Origin reads Probability, Probit, Logit and Weibull values as PERCENT
(0.01 is 0.01 %).

| N | scale | fit error | what the pictures show |
|---|---|---|---|
| 0 | accepted, reads back 1: linear | | |
| 1 | Linear | 0.010 | 0.2, 0.4, 0.6 ... |
| 2 | Log10 | 0.012 | 0.01, 0.1 |
| 3 | **Probability** (normal quantile, percent) | 0.002 | ticks 0.5, 1, 10, 40, 70, 95, 99.5 |
| 4 | **Probit** (the same positions, labels are z + 5) | 0.002 | ticks 3, 4, 5, 6, 7 |
| 5 | Reciprocal (1 / y) | 0.014 | crowded near 0.2 |
| 6 | Offset reciprocal, 1 / (y + c) with c about 300 for the 0.5 to 99.5 range (the offset is not read) | 0.010 | looks linear, curves a little above 50 |
| 7 | Logit | 0.003 | the range snaps its start to 0.1 for the 0.005 data |
| 8 | Ln (natural log) | 0.012 | ticks at e^-5 ... e^-1 (0.00674, 0.01832, 0.04979, 0.13534, 0.36788) |
| 9 | Log2 | 0.012 | ticks 0.00781, 0.01563 ... 0.5 |
| 10 | Weibull, ln(-ln(1 - p)) (complementary log-log) | 0.003 | ticks 0.5, 10, 99 |
| 11 | looks linear (fit error 0.010 on both data sets); name not found | | linear ticks |
| 12 | Discrete: the points are spaced equally in data order | 0.037 | |
| 13 | log-like, no tick labels; name not found | 0.012 | |

So the corpus' 158 layers with `y_type` 3 are PROBABILITY (percent), not probit; Probit is 4. The app's
"Probability (0-1)" / "(%)" entries map to 3 only.

## 5. Dash kinds: `set %C -d N` (audit C4)

Codes 8 to 12 give the tree style 0 to 4 again: there are eight kinds, 0 to 7 (corpus: 0 on 6,911, 1 on 223,
2 on 22, 3 on 7, 4 on 2, 5 on 82, 6 on 4, 7 on 9, and a custom list, 101, on one). Lengths in points along a
2 pt, 4 pt and 1 pt line (the first "on" is the dash or dot, "off" the gap), cap included as drawn:

| N | kind | width 1 pt | width 2 pt | width 4 pt |
|---|---|---|---|---|
| 0 | solid | | | |
| 1 | dash | 5.6 on, 4.6 off | 11.2 on, 10.3 off | 21.7 on, 19.9 off |
| 2 | dot | 2.0 on, 4.1 off | 3.5 on, 9.4 off | 6.8 on, 18.0 off |
| 3 | dash dot | dot 2.0, off 2.1, dash 6.6, off 2.0 | dot 3.5, off 5.2, dash 13.2, off 5.2 | dot 6.8, off 10.0, dash 25.7, off 10.0 |
| 4 | dash dot dot | dots 2.0, off 2.0, dash 5.2 | dots 3.5, off 5.2, dash 10.1 | dots 6.8, off 10.0, dash 19.7 |
| 5 | short dash | 3.0 on, 1.7 off | 5.5 on, 4.2 off | 10.8 on, 8.0 off |
| 6 | short dot | 1.6 on, 0.7 off | 2.2 on, 2.2 off | 4.1 on, 4.1 off |
| 7 | short dash dot | dash 4.4, off 1.2, dot 1.6, off 1.1 | dash 8.5, off 3.1, dot 2.2, off 3.2 | dash 16.7, off 6.0, dot 4.1, off 6.1 |

The lengths GROW with the width: from 2 pt to 4 pt every length becomes 1.9 to 2.0 times as long (dash 11.2 to
21.7). At 1 pt they are not half of the 2 pt ones (a floor of about 2 pt for dots and short dashes). A dash
kind therefore is a pattern in units of the line width, as matplotlib's dash tuples in `linewidth` units are.
(`runs_on_line` takes the first runs inside a window around the frame centre, away from the axes.)

## 6. Worksheet number formats (audit W12): `wks.colN.subformat` and the `.opju` column record

LabTalk, with what `col(2)[i]$` shows for 12345.6789, 0.000123456, 1234567.891, -42.5, 7:

| `subformat` | display | shown |
|---|---|---|
| 1 | decimal | 12345.6789, 1.23456E-4, 1234567.891, -42.5, 7 |
| 2 | scientific | 1.23457E+4, 1.23456E-4, 1.23457E+6, -4.25E+1, 7E+0 |
| 3 | engineering | 12.34568k, 123.456µ, 1.23457M, -42.5, 7 |
| 4 | decimal with 1,000 separators | 12,345.6789, 1.23456E-4, 1,234,567.891, -42.5, 7 |
| 5 | scientific as "x10^n" | 1.23457 x 10^4 ... |
| 0 | refused: it stays 1 | |

`wks.colN.digitMode` = 2 with `digits` n is "n decimal places" (n = 0 reads back as mode 0), `digitMode` 1 with
`digits` d is "d significant digits"; with places the scientific and decimal displays share the count.

**The record** (one book per variant, identical but for column B; the expanded record of
`opju_column_fixed.expand_record`, offsets 0 to 179; control = a fresh numeric column, byte 30 = 0x09; the
untouched column C is identical in every file: NEG; each cell below is a change against the control):

| variant | offset 6 | offset 30 | offset 31 |
|---|---|---|---|
| decimal (subformat 1) | no change | no change | no change |
| scientific (2) | 0x0b -> 0x8b | 0x09 -> 0x49 | |
| engineering (3) | 0x8b | 0x09 -> 0x29 | |
| decimal with separators (4) | 0x8b | 0x09 -> 0x39 | |
| scientific x10^n (5) | 0x8b | 0x09 -> 0x19 | |
| scientific, 2 places | 0x8b | 0x49 | 0x82 |
| decimal, n places (n = 0, 1, 3, 5, 8) | 0x8b | no change | 0x80 + n (0x80, 0x81, 0x83, 0x85, 0x88) |
| decimal, d significant (d = 1, 3, 6, 8, 10) | 0x8b | no change | d + 3 (0x04, 0x06, 0x09, 0x0b, 0x0d) |
| column made Text | 0x8b | 0x09 -> 0x00 | and offset 37 0x21 -> 0x01, 38 0x61 -> 0x60 |

So: the numeric DISPLAY is the HIGH nibble of byte 30 (the low nibble stays the column Format, F-571): 0 decimal,
1 scientific x10^n, 2 engineering, 3 decimal with separators, 4 scientific (E form). Byte 31 holds the digits:
0 = automatic, 0x80 + n = n decimal places, d + 3 = d significant digits. Bit 0x80 of byte 6 is set once any
column property was changed. Not what `docs/origin_project_format.md` (the `.opj` block) lists: there 1 is
"scientific", 4 is absent and 5 is "custom"; this build writes 4 for the common E form and 1 for the x10^n
form, so the `.opj` table needs its own specimens. DIST over 359 corpus `.opju` files (224,000 numeric and
text-and-numeric columns): high nibble 0 on 224,045; 1 on 2, 2 on 2, 3 on 7, 5 on 9 and unreadable values 6 to 15
(about 120, mostly 8) on columns whose byte 30 is not a plain numeric format; byte 31 is 0 on 223,633 and a
digits setting on about 540. A reader of the display is therefore worth little in this corpus and is not built.

## 7. Row labels and merged cells (audit W28, W30), from Origin's documentation

| question | answer | source |
|---|---|---|
| W28: a row-label object besides a Label-designated column? | NO separate user object found. The worksheet has a "Show Row Labels" switch (Worksheet Properties > View) next to "Show Headers"; the documentation only shows it in a screenshot and `wks.rhw` sets the row-heading width, so it is the row header (the numbers 1, 2, 3 ...), not editable labels. User-assigned names for rows come from a column designated Label (`wks.colN.type = 4`) or from column label rows (Long Name, Units, Comments, F(x), user parameters) which are column properties. Row-heading meaning of "Show Row Labels" is an inference; not tested in a live session. | docs.originlab.com origin-help wksproperties-dialog-view-tab; labtalk ref wks-obj, column-label-row-characters |
| W30: can Origin merge DATA cells? | YES. The worksheet toolbar's Merge Cells button merges a block, showing the upper-left value; "Dynamic Merge" (Worksheet Properties > Format) merges adjacent cells holding the same value or text. Programmatic: Origin C `Grid::MergeCells(r1, c1, r2, c2, bLabel)` with `bLabel` false for data cells, PyOrigin `Worksheet.MergeCells`. Whether the merge reaches the `.opju` and what the record looks like was not tested. | docs.originlab.com quick-help worksheet-formatting; originc examples worksheet-merge-cells; originc ref grid-mergecells |

## 8. Text symbols and drop lines (audit C22, C51)

Text symbol: `set %C -ka <code>` draws the character with that CODE (66 B, 81 Q, 90 Z, 97 a; 945 draws the
plus-minus sign, the low byte 0xB1). A quoted string is ignored (the shape stays as it was). Tree: `Symbol/Type` 1,
`Symbol/Character` = code - 33 (66 -> 33, 81 -> 48, 90 -> 57, 97 -> 64, 177 -> 144); the kinds 12 and 13 write
Type 2 and Character -33 and -32. `set %C -ki 1` sets `Symbol/Font/Italic`; `-ku` underlines. `-kn <font>` is
accepted but `Symbol/Font/Face` stayed 0 and the pictures did not change in three tries, so the unit and the
name of the font choice is NOT settled. The symbol's size is `-z` (points), as for every symbol. Corpus: the one
plot with a character has Character -32 (lower-case series).

Drop lines (`-lv` the vertical ones, `-lh` the horizontal ones; a "1" shows them): width `-lvw` / `-lhw` is in
POINTS, not points x 500 as `-w` is: 1, 2, 5, 10 and 20 draw 0.96, 2.04, 5.04, 9.96 and 20.04 pt and the tree
leaf is the same number; 0.5 is stored as 1 (integers only) and widths from 50 up are cut at about 36 pt.
Style `-lvs` / `-lhs` takes the line's dash codes (4 and 5 measured at 2 pt: the same patterns as section 5;
the other codes were not read by the column sample). Colour `-lvc` / `-lhc`; tree leaves under
`/DropLines/`: `Vertical` (0 or 1), `VerticalColor` (-9 = automatic), `VerticalStyle`, `VerticalWidth`,
`VerticalArrow/{Style, Width (5), Length (10), Offset}`, and the `Horizontal*` twins. The `DropLines/DisplCtrl/*`
leaves counted in audit C51 are the DISPLAY-control (skip) settings, a different object.

Where the number is already read: `curve_style_color.py` reads kinds 1 to 8 only. Once the app draws kinds 9 to 20
(interior and edge as above), 342 corpus plots (171 of kinds 9 to 12, 171 of 15 to 20) on 90 pages of 33 projects change;
kinds 21 and up (21 plots) should draw nothing.
