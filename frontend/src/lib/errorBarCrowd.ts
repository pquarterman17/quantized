// Error bars on a dense curve. A curve of thousands of points binds an error to every point, so its bars stand a pixel
// or two apart and, drawn 1 px wide in full ink OVER the line, they bury it as one solid band (S18 A-4: the average of
// two 6913-row spectra). When the bars of a series stand closer than `CROWD_PX` apart they are drawn so that the line
// reads: under the curve, half as wide, without caps, lighter. The export applies the same rule
// (calc/figure_errorbars.py). A sparse series, and any series whose bars were styled on purpose (an Origin figure, the
// Inspector), is drawn as before, to the pixel.

import type uPlot from "uplot";

import type { ErrorBarPaint } from "./uplotErrorRange";

/** Bars closer than this many CSS px are crowded. */
export const CROWD_PX = 3;
/** A crowded bar's width and opacity, against the 1 px full-ink default. */
export const CROWD_WIDTH = 0.5;
export const CROWD_ALPHA = 0.35;

/** The series' own bar style, when one was set (a cap, width or colour): that is the user's, never thinned. */
function styledOnPurpose(e: ErrorBarPaint | undefined): boolean {
  return !!e && (!!e.color || (e.width ?? 0) > 0 || (e.cap ?? -1) >= 0);
}

/** Whether the bars of data column `col` stand closer than `CROWD_PX` across the plot width now drawn. */
export function crowdedBars(u: uPlot, col: number): boolean {
  const s = u.series[col] as (uPlot.Series & { qzErr?: ErrorBarPaint }) | undefined;
  if (styledOnPurpose(s?.qzErr)) return false;
  const xs = u.data[0];
  const ys = u.data[col];
  const min = u.scales?.x?.min;
  const max = u.scales?.x?.max;
  if (!ys || min == null || max == null) return false;
  let n = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (x != null && ys[i] != null && x >= min && x <= max) n++;
  }
  const cssWidth = u.bbox.width / (globalThis.devicePixelRatio || 1);
  return n > 0 && cssWidth / n < CROWD_PX;
}
