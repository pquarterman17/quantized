// Error bars on a dense curve. A curve of thousands of points binds an error to every point, so its bars stand a pixel
// or two apart and, drawn 1 px wide in full ink OVER the line, they bury it as one solid band (S18 A-4: the average of
// two 6913-row spectra). When the bars of a series stand closer than `CROWD_PX` apart they are drawn so that the line
// reads: under the curve, as one light band, without caps. The export applies the same rule
// (calc/figure_errorbars.py). A sparse series, and any series whose bars were styled on purpose (an Origin figure, the
// Inspector), is drawn as before, to the pixel.

import type uPlot from "uplot";

import type { ErrorBarPaint } from "./uplotErrorRange";
import { plotRatio } from "./plotRatio";

/** Bars closer than this many CSS px are crowded. */
export const CROWD_PX = 3;
/** The opacity of the whole band of crowded bars (the export's `_CROWD_TOTAL`). The canvas does not stroke crowded
 *  bars one by one: thin strokes are composited one after another (14 bars to a pixel stack up to a solid slab; at a
 *  low opacity each they round to nothing in 8 bits). It paints the band they make as one fill, a pixel column at a
 *  time. */
export const CROWD_TOTAL = 0.3;

/** The span of every crowded bar per device pixel column, painted as one translucent band. */
export class CrowdBand {
  private cols = new Map<number, [number, number]>();

  /** One bar at device x `px`, from `a` to `b` (device y, either order). */
  add(px: number, a: number, b: number): void {
    if (!Number.isFinite(px) || !Number.isFinite(a) || !Number.isFinite(b)) return;
    const col = Math.round(px);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const cur = this.cols.get(col);
    if (cur) { if (lo < cur[0]) cur[0] = lo; if (hi > cur[1]) cur[1] = hi; } else this.cols.set(col, [lo, hi]);
  }

  /** Fill the band in the context's current stroke colour at `CROWD_TOTAL` (a single fill: no stacking). */
  paint(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.globalAlpha = CROWD_TOTAL;
    ctx.beginPath();
    for (const [col, [lo, hi]] of this.cols) ctx.rect(col - 0.5, lo, 1, Math.max(hi - lo, 1));
    ctx.fill();
  }
}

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
  const cssWidth = u.bbox.width / plotRatio(u);
  return n > 0 && cssWidth / n < CROWD_PX;
}
