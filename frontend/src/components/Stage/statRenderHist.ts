// The Stat Stage's histogram canvas (split out of `statRender.ts`): bars in the
// first series colour with an optional distribution-fit curve, or, for several
// columns (`StatDrawData.series`, shared bin edges), one translucent bar set
// per column in its own series colour with a name legend (stacked or side by side when picked). The export draws the
// same (`calc/figure_hist_multi.py`).

import { LEGACY_TEXT } from "../../lib/niceTicks";
import { cutNote } from "../../lib/axisBreakCut";
import { stackGeometry } from "../../lib/statDist3";
import { sideGeometry } from "../../lib/statHistSide";
import { histogramTops, valueAxis } from "../../lib/statBreaks";
import { finiteDomain, zeroBasedDomain } from "../../lib/statstage";
import { seriesColor } from "../../lib/uplotOpts";
import { cumulativeRows, drawCumulative } from "./statHistCumulative";
import { drawHistNote } from "./statHistNote";
import { drawLegendKey, drawLegendRow } from "./statLegendFont";
import { drawRug } from "./statRenderCdf";
import { drawNumericXAxis, drawValueAxis, type Rect, type StatDrawData } from "./statRender";
import { drawBrokenValueAxis, drawCutNote, rowOf } from "./statRenderBreaks";
import { clipToView } from "./statViewClip";
import { axisDomain, axisFrac } from "./statAxisPaint";


/** The histogram's full ranges: X is the bin edges, Y the count (a density, a percent) axis. The
 *  painter and the Stat inset (`statInsetDomain`) read the same function. */
export function histogramDomain(d: Extract<StatDrawData, { mode: "histogram" }>): { x: [number, number]; y: [number, number] } {
  const sets = d.series ?? [{ label: "", counts: d.counts }];
  const stack = d.stack && sets.length > 1 ? stackGeometry(d.edges, sets.map((s) => s.counts), !!d.percent) : null;
  const y: [number, number] = stack && d.percent ? [0, 105] : zeroBasedDomain(stack ? [[stack.y_max]] : [...sets.map((s) => s.counts), d.fit?.pdf ?? []]);
  return { x: finiteDomain([d.edges]), y };
}

export function drawHistogram(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  d: Extract<StatDrawData, { mode: "histogram" }>,
  ink: string,
  muted: string,
) {
  if (!d.counts.length) return;
  const sets = d.series ?? [{ label: "", counts: d.counts }];
  // Stacked (item 20): series k sits on the running total of 0..k-1 (`lib/statDist3.stackGeometry`).
  const stack = d.stack && sets.length > 1 ? stackGeometry(d.edges, sets.map((s) => s.counts), !!d.percent) : null;
  const percent = !!stack && !!d.percent;
  // Side by side: each bin holds the k bars next to each other (`lib/statHistSide`), on the baseline.
  const side = !stack && d.side && sets.length > 1 ? sideGeometry(d.edges, sets.map((s) => s.counts)) : null;
  const full = histogramDomain(d);
  const xDomain = d.view?.x ?? axisDomain("x", full.x, d.edges); // the Stat inset's window, else the whole plot
  const yDomain = d.view?.y ?? axisDomain("y", full.y);
  // The count axis' break (several series only: `lib/statBreaks.breaksApply`), sized from the bars' own final domain.
  const tops = histogramTops(sets, stack ? stack.bars : null);
  const axis = valueAxis(d.yBreaks, yDomain);
  const caption = percent ? "percent" : d.yCaption ?? (d.density ? "density" : "count");
  drawNumericXAxis(ctx, rect, xDomain, d.valueLabel, ink, muted);
  if (axis) {
    drawBrokenValueAxis(ctx, rect, axis, caption, ink, muted);
    drawCutNote(ctx, rect, cutNote(tops, d.yBreaks), muted);
  } else drawValueAxis(ctx, rect, yDomain, caption, ink, muted);

  const fx = axisFrac("x", xDomain); // linear unless the page set a log scale on the value axis
  const sx = (v: number) => rect.x + fx(v) * rect.w;
  const sy = (v: number) => rowOf(rect, yDomain, axis, v);
  const clipped = clipToView(ctx, rect, d.view);

  sets.forEach((set, k) => {
    const color = seriesColor(d.colorLevels?.[k] ?? k);
    for (let i = 0; i < set.counts.length; i++) {
      const x0 = sx(side ? side.bars[k][i][0] : d.edges[i]);
      const x1 = sx(side ? side.bars[k][i][1] : d.edges[i + 1]);
      const yTop = sy(stack ? stack.bars[k][i][3] : set.counts[i]);
      const barX = Math.min(x0, x1);
      const barW = Math.abs(x1 - x0);
      const barH = (stack ? sy(stack.bars[k][i][2]) : rect.y + rect.h) - yTop;
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.fillRect(barX, yTop, barW, barH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, yTop, barW, barH);
    }
  });

  const barColors = sets.map((_, k) => seriesColor(d.colorLevels?.[k] ?? k));
  drawCumulative(ctx, rect, d, sx, barColors, ink, muted);
  const lines = cumulativeRows(d, muted);
  const multi = !!d.series && d.series.length > 1;
  if ((multi || lines.length) && d.showLegend !== false) {
    const named = multi ? d.series! : [{ label: d.valueLabel }]; // a lone histogram's bars take its column's name beside the line
    const rows = [...named.map((set, k) => ({ label: set.label, color: barColors[k] })), ...lines];
    if (lines.length) drawLegendRow(ctx, rect, rows, ink); // a cumulative line ends in the upper right corner: the legend is one row above the frame
    else drawLegendKey(ctx, rect, rows, ink);
  }

  if (d.fit && d.fit.x.length) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    d.fit.x.forEach((v, i) => {
      const px = sx(v);
      const py = sy(d.fit!.pdf[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  if (d.rug) drawRug(ctx, rect, d.rug, xDomain);
  if (clipped) ctx.restore();
  drawHistNote(ctx, rect, d.note, rect.canvasW ?? rect.x + rect.w + 20, rect.t ?? LEGACY_TEXT, muted); // under the X title, in the room `plotRect` left
}
