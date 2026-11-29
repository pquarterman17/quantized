# Axis breaks and insets on the statistics plots

What the Axis dialog's break rows do on the Stat Stage, and what they never do. Each refusal is ONE
predicate called by the canvas stamp, the controls' note and the export request, so a screen that
draws nothing never exports something else.

| Break | Where it applies | Predicate (Python / TS) |
|---|---|---|
| Y break, value axis | half / split violin, paired, a vertical lollipop, a histogram of several series, a lone histogram with NO fit | `calc.statplots_breaks.breaks_apply` / `lib/statBreaks.breaksApply` |
| Y break, refused | horizontal lollipop, a histogram with a distribution fit, any facet grid | same predicate; `yBreakRefusal` words it, `check_hist_breaks` is the 422 |
| X break | never | `x_break_refusal` / `xBreakRefusal` (same words as the 422; `tests/fixtures/wire/stat_x_breaks.json`) |

## Why

* **X break.** The Axis dialog's X rows break the line plot's X axis as separate frames (panels).
  A statistics plot has one frame. A category axis names groups: no numeric stretch to elide. A
  numeric X (histogram bins, CDF / Q-Q quantiles, the marginal's and ridgeline's samples) is binned
  or smoothed over the whole range, so a cut would draw a bar or a curve over the seam. The saved
  rows stay saved; the controls say they do not apply, and `x_breaks` on an export request is a 422.
* **Horizontal lollipop.** Its value axis is X. Reading the Y rows for an X-valued axis would be a
  surprise, and the X rows mean panels (above), so the value-axis break stays refused and named.
* **Lone histogram with a fit.** The fit turns the Y axis into a density and its curve would cross
  the seam. A lone histogram with no fit breaks its count axis exactly like a split one.
* **Facet grid.** Each panel draws alone; a break would need one shared gap across panels.

## Inset

A box, violin, histogram or bar plot takes the magnifier inset (the Plot toolbar's inset button). It reuses
the flat plot's saved model (`PlotView.inset`: `x`, `y`, `at`, `lines`): the plot's own painter is drawn again
over a window of its axes (`StatDrawData.view`, `Stage/StatInsetBox.tsx`) and pinned at `at`; the source
region is outlined on the plot and joined to the inset by the flat connector rule. A category plot
magnifies VALUES only (its x window is the whole axis); a histogram magnifies both axes. A drag on the inset
zooms its window, a double-click or the reset button returns to the opening window (the central 30 %).

Which plots take it is ONE predicate, `calc.statplots_inset.inset_refusal` / `lib/statInset.statInsetRefusal`;
the stage's note (`stat-inset-note`), the export request and the 422 say the same words
(`tests/fixtures/wire/stat_inset.json`). It refuses: strip, Q-Q, CDF, marginal, ridgeline, half / split
violin, paired and lollipop plots; any facet grid; a nested two-tier category axis; a histogram whose count
axis is broken.

Coordinates are the export axes' own: category `k` of a box or violin plot sits at `x = k + 1` (domain
`[0.5, n + 0.5]`), of a bar plot at `x = k` (`[-0.5, n - 0.5]`); a histogram's X is the data's. The request's
`inset` always names the window (`x`, `y`), the plot's full `domain` (the export sets its axes to it, so the
screen's frame and the figure's agree) and `at` / `lines`; the export draws the same draw function on a second
axes (`calc.figure_stat_inset`).

## Fonts

`PlotView.legendFont` / `titleFont` reach a flat Stat figure on screen (legend rows, the marginal's
corner key) and in the export (`text_fonts`, points = px x 0.75: every title and every drawn
legend, the corner key's included), as they already do on a facet grid. The flat canvas draws no
title, so the title font shows in the export only.
