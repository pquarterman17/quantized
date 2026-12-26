# Plotting

Plots draw on a fast canvas and can be edited almost entirely by pointing at
the thing you want to change: double-click an axis, a curve, the legend or any
piece of text. This page covers windows, plot types, axes, popups, annotations
and the tools around them. Statistical plots (box, violin, histogram and the
rest) are covered on [[Statistics Plots|Statistics-Plots]]; saving and
publishing on [[Figures and Publication|Figures-and-Publication]].

## Plot windows

Quantized starts in the **window layout** (the default since 0.46): each plot
is its own movable, resizable window over the stage, with the Library, Inspector
and tool windows around it. Switch layouts under **Preferences ▸ Interaction ▸
Window layout** or **View ▸ Layout ▸ Docked windows**.

| Command | What it does |
|---|---|
| **Plot in new window** (Library right-click) / **Window ▸ New graph window** | Open the active dataset in another window to compare or restyle it |
| **Window ▸ Duplicate window**, **Window ▸ Open in window ▸ Snapshot of this graph** | Clone a window, or freeze its current picture |
| **Window ▸ Arrange ▸ Tile**, **Cascade** | Arrange; the same flyout has **Graph and worksheet side by side**, **Dock all** and **Float all**, and **View ▸ Layout ▸ Reset layout…** restores the default |
| **Window ▸ This window ▸ Pin window** | Pin the focused window |
| **Window ▸ This window**, then a **Link window group** | Windows in the same group share a crosshair and X zoom/pan, so you can compare them point by point |

## Tools on the plot toolbar

**Pointer** selects and arranges plot objects (drag and resize notes and shapes,
move the legend). Beside it: **Zoom** (drag a box), **Pan**, **Data cursor**,
**Measure** (Δx, Δy, slope), **Region stats**, **Select rows** and **Lasso mask**
(mask points; right-click to mask), and **Pick points** (collect clicked points
into a worksheet). **Reset view** and **Smart auto-scale** restore the range;
**Plot ▸ View ▸ Previous view / Next view** step through view
history (Alt+Left / Alt+Right).

**Gadgets** are drag-a-range tools that read the plotted curve: **Integrate**,
**Peak / FWHM**, **Live fit / quick analysis**, and an FFT gadget. See
[[Curve Fitting|Curve-Fitting]] and [[Analysis Tools|Analysis-Tools]] for the
full tools they hand off to. **View ▸ Toolbar labels** adds
captions to the icons.

## Plot types

**Plot ▸ Plot type ▸ Change plot type…** opens a gallery grouped by family:

| Family | Types |
|---|---|
| Line and symbol | Line, Scatter, Line + Symbol, Area, Stacked Area, Double-Y, Waterfall, Stacked panels |
| Column and bar | Column / Bar, Stacked Column, Column per X row, Horizontal Bar, stacked and floating variants, Pie / Doughnut |
| Statistical | Box, Histogram, CDF, Marginal scatter, Ridgeline, Violin, Half violin, Paired, Lollipop, Pareto, Bland-Altman, Parallel coordinates |
| Density and contour | Contour / Heatmap, Hexbin density, 2-D density (KDE) |
| Polar and ternary | Polar, Polar map / pole figure, Radar chart, Smith chart, Ternary, Ternary map |

A type that the data cannot draw is greyed out with the reason. More ways to
build plots:

- **Plot ▸ More plot types ▸ Waterfall**; **Plot ▸ Panels and overlays ▸ Facet by column…**
  and **Offset curves…**; **Plot ▸ Axes ▸ Break x-axis at gaps…** and **Break y-axis…**.
- **Plot ▸ New plot ▸ Function plot…** and **Graph builder…**;
  **Plot ▸ More plot types ▸ Contour from XYZ…**, **Ternary…** and **Vector field…**.
- **Colour map…** (maps and contours) has 12 palettes, your own colours, colour
  bar looks and contour levels and labels.
- Maps and 3-D: 3-D bars, vectors and scatter (with colour-by and error bars)
  draw on screen and in export.
- **Plot ▸ Insert ▸ Inset graph…** (also **Image…**, **Table…**) and the **Magnifier
  inset** toolbar button.

## Several datasets in one view

Select two or more datasets in the Library, then use **Plot ▸ Panels and overlays**:

- **Overlay in one graph**: one live graph with a curve per dataset; it follows
  edits and re-imports of its sources. **Add curve
  from…** (from **Ctrl+K**) adds another, and **Plot ▸ Graph data…** lists, reorders and re-binds
  curves.
- **Panels side by side / stacked / Panel grid**: aligned panels in one window.
- **Overlay with separate Y scales**: one shared X axis, with automatic dual
  Y by unit. The first unit family keeps the left axis and the second goes on
  the right; a third collapses back to the left with a one-time warning.

**Plot ▸ Plot setup…** is the role grid: choose X, Y, error and label
columns and see every plot with its columns and rows. **Plot ▸ View ▸ Graph browser** steps
a graph through columns and sheets.

## Axes

**Plot ▸ Axes ▸ Format axes…** (or double-click an axis)
opens the **Axis popup** with three tabs: **Scale & text**, **Line & ticks**
and **Labels**. A double-click on a number tick label lands on **Labels**.

- **Scales**: Linear, Log10, Ln, Log2, Reciprocal (1/x, for Arrhenius plots),
  Probability (0–1 and %), Probit, Logit, Offset reciprocal, and **Category**
  (the column's levels as tick labels). Date and time axes work on X, Y and
  further axes.
- **Tick labels**: Auto, Decimal, Scientific, Engineering, plus thousands,
  percent and custom-pattern formats. Tick direction, length, width, grid look,
  label angle and special ticks are on **Line & ticks** and **Labels**.
- **Top X axis**: none, reciprocal (1/T), d-spacing from 2θ, linear or any
  expression of x such as `1240/x`. It can have its own step and decimals, and
  curves can be drawn against it.
- **Right and further Y axes**: a right Y (Y2) and Y3 and up, each with its own
  scale, range, title and colour; choose which curves use them in the plot setup.
- **Breaks**: a table of breaks per axis with gap, share and own step.
- **Link axes**: **Plot ▸ Axes ▸ Link X axis with…** / **Link Y axis with…**;
  **Exchange X–Y axes** swaps them.

## Curves

Double-click a curve (or right-click ▸ **Properties…**) for **Format curves**,
one popup for the whole curve with tabs **Line**, **Symbol**, **Error bars**,
**Fill and bars**, **Marks**, **Labels**, **Vectors**, **Offset** and **Rows**.
It covers connect kinds (straight, spline, steps and more), dashes, transparency,
symbol shape and edge, fills, bars, vectors from columns (XYXY or angle and
magnitude), an offset and factor per curve, and a row window per curve (from,
to, every n-th row). In the Inspector's **Series style** card, **Color by** and
**Size by** map a column onto colour or marker size.
**Plot ▸ Format ▸ Color gradient…** spreads a colormap across curves.

## Legend

Double-click the legend, or **Plot ▸ Format ▸ Format legend…**: tabs **Box**, **Text**
and **Rows** set position, frame, fonts and the entry text, and a second legend
can hold its own rows. **Toggle legend** shows or hides it.

## Editing text in place

Double-click an axis title, the plot title, a legend row, a note, a panel label
or a text tick label and type where it is drawn. **Enter** (or clicking away)
commits as one undo step, **Escape** cancels, **Shift+Enter** starts a new line
(plot title, note, panel label; also the Format panel's title field), and
the **More…** button opens the full popup. Labels accept Origin-style markup:
`cm\+(-3)` superscript, `T\-(c)` subscript, `\g(q)` Greek, `\b(…)` bold,
`\i(…)` italic, and `$…$` maths. **Help ▸ Text formatting** lists them.

## Notes, shapes and reference lines

- **Plot ▸ Insert ▸ Arrow, Line, Rectangle, Ellipse, Text, Significance bracket**
  draw on the plot. The toolbar's shape menu adds Slope, Distance, Angle, Scale
  bar, Polyline, Polygon, Curve and Freehand.
- Right-click the plot ▸ **Add note here…** or **Add text here…**. Notes can be
  anchored to the page or to the data.
- **Reference lines** and **region shades** are Inspector cards (axis plus
  value), and can sit on the second Y axis.
- **Delete** removes the selected note or shape (one undo step).

## Undo, redo and formats

**Ctrl/Cmd+Z** and **Ctrl/Cmd+Shift+Z** undo and redo app-wide; **Edit ▸
History** jumps back to any of the last 20 edits. **Plot ▸ Templates** and **Plot ▸ Format**
saves and applies graph templates, copies and pastes formatting (also to other
graphs), and sets a default for new graphs.

Next: [[Worksheets]], [[Curve Fitting|Curve-Fitting]],
[[Figures and Publication|Figures-and-Publication]].
