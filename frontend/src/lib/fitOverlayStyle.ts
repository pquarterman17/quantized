// How the Curve Fit panel's fit curve is drawn over its data, ONE rule for the
// canvas (lib/uplotSeries.ts) and the vector export (lib/figureSpecOverlays.ts),
// so screen and export agree. A solid fit line the same width as the data line
// sits exactly on top of it and hides it; instead:
//   * the fit is a thinner DASHED line, always a line (never the Scatter
//     default trace's dots), unless the user styled that series themselves;
//   * the DATA trace is never restyled by a fit existing (it used to gain
//     markers while a fit was shown, so the data silently changed look between
//     the first fit and a refit; `traceWithFit` is kept as the identity so the
//     canvas and the export still share one call).
// ONLY the Curve Fit panel's own overlay opts in (`FitOverlay.curveFit`, carried
// to the plot series as `fit`): Quick Fit, the peak envelope, reflectivity and
// an analysis result's plot share the `fitOverlay` slot and keep the plain look.

import type { DefaultTrace } from "./types";

// The size of the markers it promotes is `markerDensity.defaultMarkerSize`, the rule every default marker follows.

/** The canvas dash pattern (px on, px off) of a fit curve. */
export const FIT_DASH: number[] = [6, 4];

/** Kept for callers that still import it (no longer used by the data trace). */
export const FIT_MARKER_MAX_POINTS = 2000;

/** A fit curve's line width given the width a plain data line would get. */
export const fitLineWidth = (base: number): number => Math.max(1, base * 0.8);

/** The legend text of a Curve Fit curve: names the model ("fit: ExpDec1"). */
export const fitOverlayName = (model: string | undefined): string | undefined => (model ? `fit: ${model}` : undefined);

/** True for the Curve Fit's curve `withFitOverlay` appends (not a band edge). */
export const isFitSeries = (s: { fit?: boolean; band?: number }): boolean => !!s.fit && !s.band;

/** The default trace data series use while a Curve Fit curve is shown: the one they always have. */
export const traceWithFit = (trace: DefaultTrace | undefined, _fitShown: boolean, _rows = 0): DefaultTrace | undefined => trace;
