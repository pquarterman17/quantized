# Reference lines of a layer (F-1560)

Origin's Axis dialog has a Reference Lines tab: lines at typed values, at the axis begin and end,
or at a value Origin computes from a formula, each with its own colour, width and dash, an
optional label and an optional filled band to another line. The import drew none of them.

## Where they are stored (`.opju`)

The layer's `_cart_object` attachment (an LZ4 block, `opju_right_axis_range`) is a tree of items:
a root, one group per axis (X, Y), two leaves per group. Every item is

    0a|0d 04 <N> <N flag bytes> <values>

and the flag bytes are a run-packed BITMAP (`opju_blocks.rle_expand`): one bit per field that is
not at its default; the values of exactly those fields follow, in bit order, each in the stored
form of its field (a varint, a value-spec of `opju_values`, one byte, a length-prefixed text).

The GROUP item of an axis holds the axis' reference lines as one table,
`<n> ( <len varint> <entry item> ) x n`, entry k being Origin's `RefLine<k>`. Fields of an entry:

| bit | stored | meaning (format tree node under `RefLine<k>`) |
|---|---|---|
| 2 | varint | switches; `0x40000` = the line is drawn (`Line/Show`) |
| 38 | varint | `Line/Color`: 0-based palette index, `0x01BBGGRR`, or -9 (automatic) |
| 39 | varint | `Line/Thickness` in 1/500 pt |
| 40 | varint | `Line/Style` 0 solid, 1 dash, 2 dot, 3 dash dot, 4 dash dot dot, 5 to 7 short forms |
| 194 | value-spec | `Value`; absent = 0; the missing value when a formula places the line |
| 227 | varint | fill switch: 1 none; 2, 4, 8 = a band from this line (`Fill/Next` 1, 2, 4) |
| 228, 229 | byte, varint | the band's opacity (255 = opaque) and colour |
| 230 | varint | `Type` x 2: 0 at `Value`, 2 the axis begin, 4 the axis end |
| 231 | varint | `LabelPos` |
| 248 | text | `Formula` (`Mean(plotdata(6, Y))`), empty for a typed value |
| 249 | text | `ShowOnPanel` (`All`) |
| 126, 165, 176, 192, 195, 258 | varint | not identified (0 on every entry but 195) |

Every layer has a table: Origin keeps the axis begin and end as entries 1 and 2, not drawn until
the user turns them on. For such an entry the format tree reports the GRID's look
(`AllRefLines/Line/Show` = 1, the grid's colour and dash, on a layer with major grid lines): that
is not a reference line and nothing is drawn for it.

The group's fields in front of the table are not decoded, so the table is found by its form: a
count in front of that many length-prefixed items whose bitmaps unpack exactly and hold bit 230.
Other sub-items of an axis (SOP_meas `Graph58` layer 7 holds one) do not hold bit 230. A count
read inside a table (an unstyled begin entry ends in its type, 2) is that table's own tail.

Where the user typed a list of values, the group keeps that text right behind the table
(`1432`, `3.5 7.5`): an independent copy of the values inside the file, used by the realdata test.

The label of line k is the layer's text object `RLX<k>` / `RLY<k>` (`$(v)` by default, hidden
unless the user turns the label on).

## Evidence

- COM: Origin 2026b's format tree of every layer of every corpus project (`GraphLayer.GetFormat`,
  444 of 464 projects load; the 290 `.opju` among them outside the specimen folders hold 6,698
  axes). 391 axes hold a table; 883 entries: count, type, value,
  drawn switch, formula and fill agree on all; colour on 134 of 134 drawn or styled, width 134 of
  134 (the tree rounds a thickness to two digits), dash 132 of 132. 0 wrong, 0 tables missed, no
  table found on an axis where Origin lists no line.
- PREV: Origin's own exports of `model implementation 5 kN` `G-13g` (a dashed line at 1200),
  `BD_TC_all` `BD_TC_S` (solid at 0.2934, dashed at 0.224), `割值频率图` `Graph2` (a dashed
  vertical line in each of four panels) beside the app's screen and export.
- An automatic colour (-9) is drawn `#808080` in both exports that hold one (pixel read).
- NEG: 6,307 axes without a table read nothing; the 747 entries whose switch is off (the begin
  and end nobody turned on, a line the user hid) draw nothing.

## What is drawn, and what is said instead

Drawn: a line Origin draws at a typed value or at the axis begin / end, at its value, with its
colour, width (points) and dash: on a single plot, on each panel of a page, on the right axis for
the Y lines of a layer merged as a right axis, screen and export (`ref_lines`).

Not drawn, named in the fidelity panel (`ref_lines_not_drawn`):

- a line placed by a formula (1 corpus layer, 3 lines);
- the filled band between two lines (4 corpus layers);
- the LABEL of a drawn line (10 corpus lines: 8 typed texts, one `$(v)`, one on a formula line).
  It is the text object `RLX<k>` / `RLY<k>` of the layer, hidden on a line without a label:
  the record's hidden flag and text equal Origin's `show` and text on 883 of 883 label objects.
  Its place is free (an offset from the line), so it is not drawn as the line's own label yet;
- a table with a field, type, colour or dash this reader has no rule for, or a drawn line that
  states no colour or width (0 in the corpus).

Not drawn and said by a notice when the page opens: a line across a statistics panel or the Stat
Stage (box, violin, a single histogram page opens on the X-Y plot and draws its lines). A line
on the frame's own edge (`edge`: the axis begin or end) is not named there: the 28 statistics
panels of the corpus that hold a line all hold only the axis begin line, under the boxes.

A line's width is the file's, in points. Origin scales a layer's sizes with the page ("Scale
elements", F-1540); whether a reference line follows that factor is not measured, so on a small
page the line can look thinner than in Origin.

Not read at all (open):

- `.opj`: the lines are not in a `_cart_object` tree there (its `_cart_object` is a 52-byte
  storage record). MnN_Diffusion_PNR `Graph22` draws four dashed lines on each of two layers
  that the import leaves out;
- a layer with X and Y exchanged keeps its lines out (0 in the corpus).

## Legend plot numbers (F-1561)

Found by the same census (Origin's Legend text and plot list of every layer against the
import's captions, plot by plot).

- **A legend that skips plot numbers.** `\l(1) Male` / `\l(3) Female` on a layer of four plots
  (bars and their error bars) lists two plots. The 2026b-frame reader read no caption at all
  for such a legend (the rule predates `legend_unlisted`, F-501), so the plot showed four rows
  with default names. It now gives the named plots their caption and the others no row, as the
  routed reader and the `.opj` reader always did.
- **A column plotted twice, or a hidden plot.** `\l(n)` and `%(n)` count every plot of Origin's
  plot list; the curve list holds a drawn column once. Each curve therefore takes the caption of
  its own plot number (`opju_plot_numbers`), never of its position. A plot written in another
  form beside a token of the same column used to be missed altogether (`Figure2-c` `Graph2`:
  column D hidden as plot 2 and drawn as plot 3, so the green curve took "IQE"); it is numbered
  now and, hidden, noted `hidden_in_origin`. The reader's plot list equals Origin's in 3,428 of
  3,483 corpus layers (COM); the others are the fit-curve graphs kept inside worksheets, which
  the import leaves out.
- **Where the numbers are not known** (an unreadable token before the first plot and a legend
  that decides nothing: 0 corpus layers) no caption is read and the figure says
  `legend_unmatched`.
- Entries past the last plot are stale and draw nothing, as in Origin.

Second judge (every drawn curve of the 464 corpus projects COM loads, `.opj` and `.opju`,
against Origin's legend text): 3,825 -> 3,827 curves right, 25 -> 24 flagged different,
94 -> 93 on the default name, 8 extra rows before and after, 0 worse. The 24 left are text the
comparison cannot match (superscripts, `\q(..)` math, unit suffixes) or typed captions of the
readers above; none is a plot number. `.opj` numbers every plot by construction (no change).

Judge: 61 legends change on 52 pages of 20 projects; 39 were wrong and are right, 10 more are
proven right, 9 go from wrong to unproven (a `%(n,@LG)` or similar template beside the fixed
rows), 0 entries get worse. Before the second fix the first one alone exposed three wrong
captions on one project (`figures.opju`, a column plotted twice): they are gone.

Still wrong or unproven after this (counts of legends Origin shows, 1,445): 84 differ (typed
captions the import does not show: a legend with a title line, dotted `\l(layer.plot)` entries
of another layer, a caption of two lines, `\l(1,1)` point entries), 364 show a template the
import resolves by its own rule (`%(n,@LG)`, `%(1X, @V, n)` on a pie: not compared with Origin's
expanded text).
