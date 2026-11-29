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

A Stat plot has no inset: the magnifier inset of the flat plot re-plots a region of series through
uPlot, and the Stat painters take no domain override (every `statRender*` painter derives its own
domain from the draw). The inset stays saved but does not apply; it is not built.

## Fonts

`PlotView.legendFont` / `titleFont` reach a flat Stat figure on screen (legend rows, the marginal's
corner key) and in the export (`text_fonts`, points = px x 0.75: every title and every drawn
legend, the corner key's included), as they already do on a facet grid. The flat canvas draws no
title, so the title font shows in the export only.
