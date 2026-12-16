// The DEFAULT marker size of a dense plot, ONE rule for the canvas (`uplotSeries`, `markers.markerDecision`) and for
// every export request (`exportDefaultTrace`, `exportStyles.toWireSeriesStyles`, the Curve Fit overlay in
// `figureSpecOverlays`), so screen and export agree. A 2000-point trace drawn with 5 pt dots is a solid blob that hides
// the line, the error bars and any fit drawn over it, so past DENSE_MARKER_FULL_POINTS rows the default shrinks as
// sqrt(200 / rows), floored at DENSE_MARKER_MIN (the smallest marker either side draws anyway: `markers.MIN_MARKER_PX`,
// `calc/figure.py` `_MIN_MARKER_PT`).
//
// ONLY the default shrinks: a size the user set (the Series card, a saved style, an imported Origin symbol size) is a
// number on the series' style and never passes through here. The export request carries the result verbatim as
// `marker_size`, so the backend needs no copy of the rule.

import { plotStyle } from "./plotStylePrefs";

/** Up to this many plotted rows the default marker keeps its preferred size. */
export const DENSE_MARKER_FULL_POINTS = 200;
/** The floor (px / pt) the default shrinks to. */
export const DENSE_MARKER_MIN = 2;

/** The size (px / pt) of a default marker from the preferred size `base` and the plotted row count. */
export const denseMarkerSize = (base: number, rows: number): number =>
  rows <= DENSE_MARKER_FULL_POINTS ? base : Math.min(base, Math.max(DENSE_MARKER_MIN, base * Math.sqrt(DENSE_MARKER_FULL_POINTS / rows)));

/** The default marker size over `rows` plotted rows at the Preferences marker size; the preferred size itself when the
 *  row count is not known. */
export const defaultMarkerSize = (rows?: number): number => (rows === undefined ? plotStyle.markerSize : denseMarkerSize(plotStyle.markerSize, rows));
