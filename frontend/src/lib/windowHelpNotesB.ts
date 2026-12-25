// Window help topics: map windows, graph browser, ellipse fit, math extras and related windows. Assembled with the other topic files in
// windowHelp.ts; docs/window-notes.md carries the same text.

import type { WindowNote } from "./windowHelpTypes";

export const WINDOW_NOTES_B: readonly WindowNote[] = [
  {
    id: "fit-model-leverage",
    window: "fit-model",
    windowTitle: "Fit model",
    topic: "Leverage plots",
    detail:
      "A leverage plot shows one effect of the model. The solid line is the fitted effect and the dashed line is no effect. The tighter the points hug the solid line rather than the dashed one, the stronger the effect. The caption gives the effect's Prob > F.",
  },
  {
    id: "fit-y-by-x-small-group",
    window: "fit-y-by-x",
    windowTitle: "Fit Y by X",
    topic: "Sub-test not run: small group",
    detail:
      "A sub-test such as Tukey HSD or Levene does not run when a group has fewer observations than it needs. Every group needs at least the stated number of observations, and one group has fewer (see n in the group table). Exclude or merge that level to run the test.",
  },
  {
    id: "fit-y-by-x-centred-form",
    window: "fit-y-by-x",
    windowTitle: "Fit Y by X",
    topic: "Powers of x cannot rebuild this curve",
    detail:
      "When X is far from zero (years, timestamps), a polynomial written in powers of x needs coefficients so large that they cancel almost exactly, and rounding makes the equation useless even though the fitted curve is right. The fit is solved in a centred, scaled variable u = (x - x0) / s instead, and the window gives the equation in u with full-precision coefficients. Use that form to reproduce the curve elsewhere.",
  },
  {
    id: "graph-browser-keys",
    window: "graph-browser",
    windowTitle: "Graph browser",
    topic: "Stepping columns and sheets",
    detail:
      "Alt+Up and Alt+Down step the plotted column; Alt+Shift steps the sheet. The first step makes the graph a live graph.",
  },
  {
    id: "graph-browser-scroll",
    window: "graph-browser",
    windowTitle: "Graph browser",
    topic: "Scrolling the zoomed window",
    detail:
      "The scroller moves the zoomed window across the data, in the axis' own coordinates: a log axis moves in decades, a reciprocal axis in 1/x, and a probability axis in quantiles. One drag is one Back-view step.",
  },
  {
    id: "graph-browser-pick",
    window: "graph-browser",
    windowTitle: "Graph browser",
    topic: "Picking points",
    detail:
      "A click picks the nearest point of any plotted curve, and the list names the curve each point came from. Values come from the source rows, with the source row recorded. Masked points cannot be picked.",
  },
  {
    id: "ellipse-fit-methods",
    window: "ellipse-fit",
    windowTitle: "Ellipse fit",
    topic: "Geometric and algebraic fits",
    detail:
      "The geometric fit minimises the distance from each point to the curve and gives standard errors. The algebraic fit is the quick starting estimate and is biased on short arcs.",
  },
  {
    id: "ellipse-fit-short-arc",
    window: "ellipse-fit",
    windowTitle: "Ellipse fit",
    topic: "Short arcs and convergence",
    detail:
      "If the refinement stops before converging, treat the result with care. When the points cover only part of the ellipse, a short arc fits many ellipses almost equally well, so trust the standard errors, not just the fitted values.",
  },
  {
    id: "importwizard-metadata",
    window: "importwizard",
    windowTitle: "Import with options",
    topic: "Repeated metadata keys",
    detail:
      "When the file preamble repeats a metadata key, the last value in the file is used.",
  },
  {
    id: "importwizard-binary",
    window: "importwizard",
    windowTitle: "Import with options",
    topic: "Not a text file",
    detail:
      "This window reads delimited text saved as UTF-8. A file that holds binary data, such as an instrument's own format, a spreadsheet or an image, has nothing to preview here. Use File > Import data for instrument formats, or export the data as text first.",
  },
  {
    id: "level-order-order",
    window: "level-order-workshop",
    windowTitle: "Reorder levels",
    topic: "Display order",
    detail:
      "Move levels up or down to set the display order used everywhere this column is grouped, faceted, or axis-labeled. The underlying codes never change. For a categorical channel, double-click a name to rename it.",
  },
  {
    id: "map-analysis-peaks",
    window: "map-analysis",
    windowTitle: "Map analysis",
    topic: "Peak finding",
    detail:
      "The tool finds the brightest local maxima, then fits each with a 2-D peak model. Volume is the model's integral above its background. The threshold is a fraction of the smoothed map's range. An unreadable peak stays in the table, marked failed.",
  },
  {
    id: "map-analysis-xyz",
    window: "map-analysis",
    windowTitle: "Map analysis",
    topic: "Worksheets without a map grid",
    detail:
      "A worksheet of plain X, Y, Z columns has no map grid. Open map in window can draw it, but a map analysis needs a gridded map. Grid it first with Map gridding, then select the new map.",
  },
  {
    id: "map-grid-kriging",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Kriging",
    detail:
      "Ordinary kriging uses the 32 nearest points, and the model is fitted to the empirical variogram. The surface passes through every data point (variance 0 there).",
  },
  {
    id: "map-grid-shepard",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Shepard options",
    detail:
      "The radius is a fraction of the data extent; leave it empty to adapt to the local point spacing. With quadratic nodal functions off, the result is the classic modified Shepard value blend.",
  },
  {
    id: "map-grid-renka",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Renka-Cline",
    detail:
      "Renka-Cline is a C1 cubic over a Delaunay triangulation (the Clough-Tocher interpolant). It is not the same as natural neighbour.",
  },
  {
    id: "map-grid-edges",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Blank cells and refused input",
    detail:
      "Cells outside the convex hull of the points stay blank unless you fill them. Fewer than three points, or points on one line, are refused. A log-spaced map is not uniform, so crop and FFT map operations will refuse it.",
  },
  {
    id: "map-grid-formula",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Map formula",
    detail:
      "In a map formula, x and y are each cell's coordinates and z is its value. Operators: + - * / // % ^ **. Constants: pi, e, nan. Functions: sin, cos, exp, log, log10, sqrt, abs, atan2, hypot, min, max. Comparisons, conditionals and column names are refused. The result is a new map; the original is untouched.",
  },
  {
    id: "map-grid-sample",
    window: "map-grid",
    windowTitle: "Map gridding",
    topic: "Sampling maps at a location",
    detail:
      "Bilinear interpolation is used between the four surrounding cells, in the order listed. A location outside a map, or next to a blank cell, gives a blank value for that map, never a guess.",
  },
  {
    id: "map-ops-fft",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "FFT",
    detail:
      "The FFT gives a centered spectrum on frequency axes in cycles per axis unit (1/nm for nm axes). It needs evenly spaced axes and no blank cells. Phase is measured from the first cell.",
  },
  {
    id: "map-ops-fft-filter",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "FFT filter",
    detail:
      "Radial cutoffs are in reciprocal axis units (the 2-D FFT axes). Edge softness is a Gaussian transition width in the same units; 0 is a hard edge. The map is treated as periodic, so edges can ring. X and Y units must match.",
  },
  {
    id: "map-ops-filters",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "Image filters",
    detail:
      "Filter sizes are in pixels (scipy.ndimage). Blank cells are refused. Sobel and Laplacian results are per pixel and unnormalized.",
  },
  {
    id: "map-ops-wavelet",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "Wavelet denoise and smooth",
    detail:
      "Denoise shrinks every detail band (horizontal, vertical, diagonal) of every level, never the approximation. The automatic threshold is sigma x sqrt(2 ln N), with sigma = median |finest diagonal band| / 0.6745 and N the number of cells; a typed threshold is in the map's value unit, and 0 changes nothing. Smooth zeroes the chosen detail levels (1 is the finest). Wavelets need PyWavelets (pip install quantized-lab[wavelets]) and no blank cells.",
  },
  {
    id: "map-ops-plane",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "Plane subtraction",
    detail:
      "A least-squares plane is fitted over the finite cells and subtracted. The fitted tilt is recorded on the result.",
  },
  {
    id: "map-ops-arithmetic",
    window: "map-ops",
    windowTitle: "Map operations",
    topic: "Map arithmetic grids",
    detail:
      "Without interpolation the two maps must be on the same grid; otherwise nothing is created. Cells of A outside B come out blank.",
  },
  {
    id: "map-stack-fit-stack",
    window: "map-stack-fit",
    windowTitle: "Map stack fit",
    topic: "Choosing the stack",
    detail:
      "A stack needs at least 3 maps on the same grid, for example a series at different temperatures, times or fields. Load them, then open this tool again. Tick the maps of the stack, one per value of the variable.",
  },
  {
    id: "map-stack-fit-equation",
    window: "map-stack-fit",
    windowTitle: "Map stack fit",
    topic: "Equation and start values",
    detail:
      "In the equation, x is the variable of each map and every other name is a fitted parameter. The equation is parsed safely and never executed. Leave Start blank to start each pixel from its own auto-guess; blank bounds use the model's own.",
  },
  {
    id: "map-stack-fit-weights",
    window: "map-stack-fit",
    windowTitle: "Map stack fit",
    topic: "Error and weight maps",
    detail:
      "Pick, for each ticked map, the map holding its errors or weights (on the same grid). A map named like the layer plus _err, _sigma or d is picked for you when it is the only one; change any pick. A pixel whose error is missing, zero or negative fails and is counted.",
  },
  {
    id: "math-extras-polygon",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Polygon area",
    detail:
      "The curve is joined from its last point back to its first by a straight edge. The area is the polygon through the points in order.",
  },
  {
    id: "math-extras-trace",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Resampling along a path",
    detail:
      "The curve is a path in the (X, Y) plane, so X may double back. Points are equal steps of arc length from the first point to the last.",
  },
  {
    id: "math-extras-spline",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Smoothing spline",
    detail:
      "Smoothing 0 passes through every point; above 0 it is the largest allowed sum of squared residuals. Repeated X values are averaged.",
  },
  {
    id: "math-extras-xyz",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Scattered points to a map",
    detail:
      "Every row with numbers in all of the chosen columns is one point. The worksheet is recorded as a source of the result. Duplicate points are averaged. Linear leaves points outside the data blank; thin-plate spline extrapolates smoothly (up to 5,000 points).",
  },
  {
    id: "math-extras-correlation",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Map cross-correlation",
    detail:
      "Subtracting each map's mean is on by default; off matches Origin's corr2 (plain correlation over the whole-map norms). Blank cells are left out, never an error, and offsets overlapping fewer cells than the smallest overlap are blank in the result. Both maps need the same cell size. The result is a new map of the correlation against the offset, with the peak and its offset in the card.",
  },
  {
    id: "math-extras-root",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Root in a bracket",
    detail:
      "The expression language is the same as the custom fit: x is the unknown and any other name needs a value above. Every root in the bracket is listed; a jump across a pole is not a root.",
  },
  {
    id: "math-extras-minimum",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Minimum over a box",
    detail:
      "Every name in the expression, x included, is a variable and needs bounds. Several starting points are tried from a fixed seed, so a rerun gives the same answer.",
  },
  {
    id: "math-extras-system",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "System of equations",
    detail:
      "Write one equation per line, as lhs = rhs (or an expression meaning = 0). There must be as many equations as unknown names, and each unknown needs a starting value. The tool reports the residual norm and says when it did not converge. Another start can reach another solution.",
  },
  {
    id: "math-extras-constraints",
    window: "math-extras",
    windowTitle: "Area, interpolation and solver",
    topic: "Constrained minimisation",
    detail:
      "A constraint is lhs <= rhs, lhs >= rhs or lhs = rhs. A name with bounds and no starting value starts mid-bounds. The result lists which constraints are active (binding) at the solution.",
  },
];
