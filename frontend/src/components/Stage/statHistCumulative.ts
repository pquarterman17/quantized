// The Stat histogram's cumulative-percent line (item 53, S45): one line per series with a point at the first edge (0)
// and at every bin's right edge, on a right axis from 0 to 100 (`calc/figure_hist_opts.py` draws the same). Several
// series: each line takes its series' colour; one series: the next palette colour (`seriesColor(1)`), so the line
// never hides in the bars' colour. A stacked draw has none (the server refuses it).

import { seriesColor } from "../../lib/uplotOpts";
import { legendRowHeight } from "./statLegendFont";
import type { Rect, StatDrawData } from "./statRender";
import { drawRightAxis } from "./statRenderPareto";

type Hist = Extract<StatDrawData, { mode: "histogram" }>;
export const CUM_TITLE = "Cumulative %";

/** The row of room the legend takes above the frame while a cumulative line is drawn and the plot shows a legend (else none). */
export const legendRoom = (d: Hist): number => (cumulativeOf(d) && d.showLegend !== false ? legendRowHeight() : 0);

/** The lines to draw: absent for no option or a stacked draw. */
export const cumulativeOf = (d: Hist) => (d.cumulative && !d.stack && !d.side ? d.cumulative : null);

/** The legend row of the lines: ONE entry "Cumulative %" (a lone histogram's line in its own colour; several series' lines each take their
 *  series' colour, so the one key is neutral) keeps the one-row legend short. The export's twin is `figure_hist_opts.draw_extras`. */
export function cumulativeRows(d: Hist, neutral: string): { label: string; color: string }[] {
  const cum = cumulativeOf(d);
  return cum ? [{ label: CUM_TITLE, color: cum.names.length > 1 ? neutral : seriesColor(1) }] : [];
}

export function drawCumulative(
  ctx: CanvasRenderingContext2D, rect: Rect, d: Hist, sx: (v: number) => number, barColors: readonly string[], ink: string, muted: string,
): void {
  const cum = cumulativeOf(d);
  if (!cum) return;
  drawRightAxis(ctx, rect, ink, muted, CUM_TITLE);
  const sy = (p: number) => rect.y + rect.h - (p / 100) * rect.h;
  cum.lines.forEach((line, k) => {
    ctx.strokeStyle = cum.lines.length > 1 ? barColors[k] : seriesColor(1);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    line.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(d.edges[0]), sy(p)) : ctx.lineTo(sx(d.edges[i]), sy(p))));
    ctx.stroke();
    line.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(sx(d.edges[i]), sy(p), 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  });
}
