# ParetoBin pages: what the Stat Pareto mode can and cannot draw (2026-12-11, F-912, F-913)

Follows [ordinal_ids_2026-12.md](ordinal_ids_2026-12.md) decision 2: MCM Graph1B / Graph2A bind
`Book1B@3` / `Book2B@3` (a Pareto bin sheet) but stay left out as `x_not_imported`. Question: can the Stat
Stage Pareto mode (F-165, F-181) draw them exactly as Origin does?

## Method

`tools/plot_corpus/paretobin_oracle.py` (owned `Origin.Application`, one instance, closed, none left): builds
specimens with Origin 2026b's own X-Function `plot_paretobin datarng:= countrng:= [combine:= threshold:=]
dest:=graph` and reads back, per variant, the derived sheet (every column), every (x, y) point each plot draws
(`qz_xyall.c`), both layers' axes, a PNG and the `.opju`. The same read-back runs on a COPY of the two MCM pages.

## Result 1: Origin 2026b's own ParetoBin page is the ParetoRaw shape (F-912)

Derived sheet `ParetoBin1`: A text categories, B Count (sorted descending by the X-Function), C a Cumulative
Frequency X column `0.5 .. n + 0.5`, D Cumulative Frequency with a leading 0. Layer 1 a column plot (203) of B at
x = 1..n, layer 2 a line+symbol (202) of D at x = 0.5 .. n + 0.5; axes 0 to total and 0 to 100. This is exactly
what the Stat Pareto mode draws, and the F-181 fold already opens it (specimens `sorted`, `unsorted` and
`combine_unsorted`: the plotted y values equal the sheet to 1e-12, the fold's proof holds). With `combine` the
merged bin "Other" is put LAST after the sort: when its sum is larger than the bin before it (`combine3`: 33 24 12 9
6 5 **11**) the sheet is not descending, the mode would sort it, so the fold refuses (left out, `x_not_imported`).
Correct, unchanged.

## Result 2: the MCM pages are NOT that shape (F-913)

Read back from Origin (Graph1B 11 bins, Graph2A 8 bins):

| | Origin's MCM page | Stat Pareto mode |
|---|---|---|
| Sheet | A text, B Count, C cumulative %, X = row index; no X edges, no leading 0 | A, B, X edges, D with a leading 0 |
| Cumulative line | plot 202 of C against the categories: points (1, 33), (2, 57) .. on the bar CENTRES, first at the first bar | points on each bar's RIGHT edge, starting at (-0.5, 0) |
| Extra plot | a second layer-2 plot (type 232, x = y = the cumulative %) | none |
| Left axis | 0 to 60 (both pages) | 0 to the total (100) |
| Right axis | 0 to 110, ticks as 0% .. 100% | 0 to 100 |
| Bar order | sheet order; Graph2A: 33 24 12 9 6 5 3 **8** ("Other" last, not descending) | sorted descending |
| Look | per-bar gradient fills, data labels on bars and line, square markers | single colour, no labels |

Bar heights equal the mode's for Graph1B (already descending) and NOT in order for Graph2A. The line, both axes
and the extra plot differ on both pages. Opening them as the Pareto mode would show a picture that differs from
Origin's, so they stay left out (nothing newly visible).

## What would unblock them (each a Stat Stage feature, none exists)

1. a "keep sheet order" switch for the bars (Graph2A);
2. a line-on-bar-centres option without the leading 0;
3. fixed axis ranges (left 0 to 60, right 0 to 110) taken from the figure;
4. the type-232 helper plot (what it draws is not decoded);
5. per-bar colours and data labels (F-246's colours are only the whole-series pair).

## Status after F-920 to F-922 (2026-12-11)

| Option | Status |
|---|---|
| 1. keep sheet order | WIRED (`keep_order` / `paretoKeepOrder`, "sheet order") |
| 2. line on the bar centres | WIRED (`centred` / `paretoCentreLine`, "line on bars") |
| 3. fixed axis ranges | left: the page's typed Y range already reached the stage (nothing added); right: WIRED as the top only (`right_max` / `paretoRightMax`, "right top %", 100 to 1000; the ticks stay 0 to 100 %) |
| 4. type-232 helper plot | NOT decoded. Left out because its points (X = Y = the running percent, 33 to 100) lie right of the layer's X range (0.5 to 8.5 / 11.5), so it draws nothing in the frame; the fold asks for exactly that (F-922) |
| 5. per-bar fills and data labels | NOT built (the stage has one bar colour and no value labels): a look difference, not a value one (as F-323), so the pages open without them |

Graph1B and Graph2A now open as the Stat Pareto (`opju_paretobin.py`, F-921). The `saved_preview` of Graph1B shows
what stays different: rainbow bars, the counts and running percents printed on bars and line, navy square markers,
the right title "Cumulative Frequency". No Origin COM run was made for this change; every number is the read-back
recorded above.

