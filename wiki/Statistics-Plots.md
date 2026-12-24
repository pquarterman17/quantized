# Statistics Plots

Distribution-style figures (box, violin, histogram, Q-Q and more) are drawn
by the **Stat Stage**, the statistics view of a plot window. Everything on
screen is what the export draws: **File ▸ Export** produces the same figure
as vector PDF or SVG, or PNG ([[Figures and Publication|Figures-and-Publication]]).

## Opening the Stat Stage

- **Plot ▸ Curves & legend ▸ Plot type…** opens the gallery; the
  **Statistical** group holds Box, Histogram, CDF, Marginal scatter,
  Ridgeline, Violin, Half violin, Paired before-after, Lollipop, Pareto
  chart, Bland-Altman and Parallel coordinates.
- **Plot ▸ Curves & legend ▸ Toggle statistics view** switches the active
  numeric column between its plot and its statistical views.
- A segmented control across the top of the stage switches the mode:
  **Box, Strip, Violin, Q-Q, Histogram, CDF, Marginal, Ridgeline,
  Half / split violin, Paired, Lollipop, Pareto, Bar**.
- The gallery also offers one-click variants, for example *Box + data
  points*, *Box + mean ± SD*, *Violin + median*, *Histogram + normal fit*,
  *CDF + 95% band*, *Scatter + box margins*, *Split violin*, *Raincloud*,
  *Paired by direction*, *Dot chart*, *Stacked histogram*,
  *100% stacked histogram*, *Ridgeline, each to its peak*.

## Plot types

| Plot | Shows | Notable options |
|---|---|---|
| **Box** | quartiles and whiskers per group | quartile rule, whisker rule and coefficient, box edges, raw points (all, outliers, none) with jitter, mean or median marker, error bars (SD, SE, 95 % CI), connect lines, distribution curve |
| **Strip** | raw points per group | same categorical axis as box, no box glyph |
| **Violin** | mirrored density per group | bandwidth, mean and rain marks, inner marks |
| **Half / split violin** | one side of each violin, or two levels of a second factor split left and right | side, raincloud variant with raw points |
| **Paired** | a line per row from one column to the next | direction colouring, no-change tolerance, mean ± CI |
| **Histogram** | distribution of one or more columns | bin rule, fixed bin width or count, begin / end, closed side, heights, cumulative line, fitted curves (normal, logistic, Laplace, uniform, lognormal, exponential, Weibull, gamma), stacked and 100 % stacked |
| **CDF** | empirical cumulative distribution | proportion or count, optional fit, DKW confidence band, rug marks |
| **Q-Q** | sample vs theoretical quantiles | distribution, theoretical or sample on X, line (least-squares, quartile, mean and SD), confidence band by order statistics or normal theory, statistics box, legend |
| **Marginal scatter** | Y against X with each axis's distribution beside it | box or rug margins, fixed bin width and start, one plot per facet level |
| **Ridgeline** | stacked density curves, one per group | overlap, shared or per-ridge scale, value window, extension, opacity, outline, colours from a colour map, legend, X title |
| **Lollipop** | a dot on a stem per category | caps, sorted, horizontal (dot chart) |
| **Pareto** | sorted categories with a cumulative-percent line on a right axis | count rows or sum a value column, Count / Percent / Cum % table, cut-off reference (default 80 %), line dash and colours, right-axis title |
| **Bar** | one bar per category | error bars, values on bars, stacks, legend |

A text column picked for colour or size is treated as categories, and a level
keeps the same colour in every facet panel. Rows with no category are left
out and counted.

## Grouping and facets

- **group by** and **then by** split the data into groups; **then by** nests
  a second factor so each cell gets its own box or violin, with two-tier
  labels and group brackets.
- **color by**, **layout** and long-label wrapping (up to three lines) are in
  the tray; numbers can be annotated above each group ("n").
- **facet by** a second categorical column draws small multiples, one panel
  per level. Panel titles and legends edit in place on double-click (one undo
  step).
- A per-group **summary table** is linked to the row selection.

## Significance marks

In the marks bar, **compare** is off by default. Turn it on for:

- **brackets** with stars for the significant pairs (optionally the exact p),
  or
- **letters** (a, b, c): groups sharing a letter do not differ.

The test is **Tukey HSD** over every pair, or **Dunnett** against a control
group you pick. The p-values are the tests' own multiplicity-adjusted ones at
familywise alpha 0.05, and the test, correction and star thresholds are
written under the plot and in the export. Marks use exactly the groups the
plot shows (excluded and filtered rows are left out), and the value axis
grows to hold them. Nothing is drawn, with the reason shown, when the
comparison would be ambiguous: letters with Dunnett, faceted plots, a group
with fewer than 2 values, fewer than 2 groups, or stacked and multi-series
bars.

You can also take significance from a post-hoc result (see
[[Analysis Tools|Analysis-Tools]]) or from a worksheet of p-values, and place a
bracket by hand between two groups.

## Axes, scales and legends

- **Log value axes** on violin, histogram, CDF and Q-Q (values at or below
  zero are left out, with a footnote), including a log count axis on a facet
  grid of histograms. Range and reversal work on marginal and lollipop plots.
- **Right-hand Y axis** for box and violin plots: the **Right axis** control
  puts some columns on a second axis with its own range, tick step and title.
- **Axis dialog**: typed ranges, tick steps and number formats apply on
  screen and in the export alike. Statistics plots take notes, shapes and
  the other drawing tools.
- **Y axis breaks** on half and split violin, paired, vertical lollipop, and
  histograms of several series or a lone histogram without a fit. X breaks
  are never applied, and facet grids refuse breaks
  ([contract](https://github.com/pquarterman17/quantized/blob/main/docs/stat_plot_breaks_contract.md)).
- **Magnifier inset** on box, violin, histogram and bar plots (the toolbar's
  inset button); other types, facet grids and nested category axes say why
  they are refused.
- **Legends** follow the plot's legend setting on screen and in the export;
  Q-Q and ridgeline legends are opt-in. Legend and title fonts reach the
  export.
- Imported Origin box, violin, half violin, paired, histogram, ridgeline,
  Q-Q, CDF, marginal and Pareto pages open as the matching Stat plot
  ([[Origin Interop|Origin-Interop]]).

## Exporting and placing

- **Export** in the stage opens the **File ▸ Export** dialog (format, style,
  DPI) for the statistics figure; **Copy figure** and **Send to report**
  use the same drawing.
- A statistics figure can sit on a **Figure Page** slot and is drawn as its
  statistics plot in preview, export and copy.
- Statistics figures are saved with the project, including their options.
  See [[Plotting]] for the line and scatter side and [[Analysis Tools|Analysis-Tools]]
  for the tests behind the marks.
