# Open symbols, the symbol edge, and columns beside other plots (2026-12-24)

Lane origin-marks. Ledger rows F-1800 to F-1805 in [ledger/plot_kind_rows.md](ledger/plot_kind_rows.md).

## 1. What an open symbol shows (F-1800)

The interior byte (record byte 24, `Symbol/Interior`) was read as 0 solid, 1 open, and an open symbol
was drawn with no fill; 2 and 3 said nothing, so those plots drew solid symbols. Origin's own pictures
say otherwise. Specimens: `tools/plot_corpus/variant_recipes_symbol_fill.py`, family `symbol_fill`,
21 projects (Origin 2026b, `Origin.Application`). One line + symbol plot, a circle of 22 pt on a 5 pt
blue line that runs behind every symbol, ONE setting changed per specimen, every leaf read back.

| interior | fill colour | Origin draws | specimens |
|---|---|---|---|
| 0 solid | automatic, None or red | the body in the EDGE colour; the fill colour and the edge thickness change nothing | `control`, `fill_red`, `fill_none`, `edge_red`, `fill_red_edge_width_40` |
| 1 open | automatic (-9) | a WHITE body that hides the line, an outline in the edge colour | `interior_1`, `interior_1_fill_auto`, `interior_1_edge_red` |
| 1 open | None (-4) | no body: the line shows through | `interior_1_fill_none` |
| 1 open | red | a red body, an outline in the edge colour | `interior_1_fill_red` |
| 2 dot centre | as 1 | the same as 1 plus a dot in the edge colour at the centre, 10 by 7 pixels on a symbol 107 wide | `interior_2`, `interior_2_fill_red`, `interior_2_fill_none` |
| 3 hollow | automatic, None or red | no body, whatever the fill colour | `interior_3`, `interior_3_fill_red`, `interior_3_fill_none`, `interior_3_edge_red` |

The app's names: `markerFill` is `hollow` only where Origin draws no body; a body of its own colour is
`solid` with `markerFillColor` (`#FFFFFF` for the automatic fill); the dot is `markerInterior`
`smalldot`, 8 % of the size (the app's own `dot` is 30 %). The shaded sphere (kind 20) ignores the
interior (F-715) and stays solid. A fill dword that is not one colour (`0x00080066`, a colour per
point, 3 plots) draws no body, as before.

The canvas turned a near-white FILL into the ink colour (the contrast rule of a line), so a white
body would have been drawn black on a light canvas: the body of an edged symbol is now drawn as
stored, on the canvas and in the legend sample.

## 2. The edge thickness is byte 310 (F-1801)

Byte 310 was called "the restyled-record marker" ([curve_colors.md](curve_colors.md)). It is
`Symbol/EdgeWidth`: 255 automatic, else N percent of the symbol's half size. Census over the COM
read-back of the whole corpus (`curve_style_oracle`, 14,125 plots, group members by their own
read-back): the byte equals the tree leaf for 1,567 of 1,567 plots with shown symbols (255 on 1,455,
40 on 73, 30 on 35, 25, 35, 50 and 60 on one each). Origin's pictures of the specimens: N = 0 a
hairline, 20 and 60 an edge of 9 and 28 pixels on a symbol of 108 (the rule of F-692, drawn inside
the size, F-1539). The importer sends `markerEdgeWidth` = size x N / 200 points for a symbol whose
edge is seen (not a solid one); N = 0 is sent as 0.25 pt. The canvas draws an edge that is still
Origin's inside the size, as the export does, and the export scales it with the page.

## 3. Two colours in every layout (F-1802)

For the 885 line + symbol plots with a read-back of their own, the line colour (dword 362) equals
`get %C -c` and the edge colour (dword 306) equals the tree's `SymbolEdgeColor`, in records with an
edge thickness of their own (63 plots) and with an open or hollow interior alike. The split of
F-434 refused both; it is made for every plot now. A solid body takes the edge colour where its
fill is automatic or None, as before (F-542); with a fill colour of its own nothing is claimed.

## 4. Proof over the corpus

`tools/plot_corpus/curve_style_compare.py` (7,601 compared plots), before and after:

| field | equal | different | not decoded |
|---|---|---|---|
| `marker_fill` (the table of section 1) | 1,525 then 1,534 | 0 | 2 |
| `marker_face` (new: the body's colour) | 220 | 0 | 2 |
| `marker_inside` | 2 then 9 | 0 | 0 |
| `marker_edge` | 116 | 0 | 0 |
| `marker_edge_width` (new) | 72 | 0 | 0 |

The old run judged interior 1 against "no fill", the old reading. The `.opj` projects (their own
read-back, 1,203 compared plots): `marker_fill` 381 equal, `marker_face` 11, `marker_inside` 6,
`marker_edge_width` 3, 0 different. Not judged: a group member whose page did not ungroup
pixel-identically (its read-back is the group's).

Corpus change (363 projects imported before and after): 116 curves on 36 pages of 16 projects gain
a body where the app drew none, 12 that drew solid are open or hollow (10 with the dot), 132 curves
gain an edge thickness, 3 heads of groups take their line colour; nothing else moves.

## 5. Columns beside other plots (F-1803), a histogram under a line (F-1804)

See [plot_kinds.md](plot_kinds.md) "Lane origin-marks".

## 6. Not done

- Bars on a layer's second Y scale (`SOP_meas` Graph51: `layer.y2` 0 to 6 against `layer.y` 0 to
  130): the bars are drawn as bars but against the first scale. The split of a layer's second scale
  is lane origin-axis2's.
- An exchanged-axes layer on a page of several layers (`SOP_meas` Graph14 L6, Graph40 L9, Graph55 L5,
  Graph65 L5) stays `plot_type_not_drawn`: the panel code is not this lane's.
- Column plots on two or more X columns, in two or more groups, or beside a plot on another X stay
  as before (drawn as lines): 12 layers of 6 projects.
- The interior of a plot in a GROUP that steps it (the record holds the head's value, F-1023).
- Symbol colour, shape or size from a column (per point): not looked at.
- The line colour of a group that steps it (`cleaned_data` Graph3: 129 members keep black).
- Origin's bar colours on the Stat Stage histogram of F-1804.
- The dot's size under an edge thickness of its own was not measured (drawn 8 % of the size).
- The opacity of an open, dot-centre or hollow symbol is not read (F-433 proved it for solid ones).
- On a page whose size is not decoded the edge is drawn outside the size, on screen and in the
  export alike (the export has no page scale there).
