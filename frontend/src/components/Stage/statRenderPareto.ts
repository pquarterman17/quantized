// The Stat Stage's Pareto canvas: bars of a count (or a sum) per category, sorted, with the
// cumulative-percent line on a right axis from 0 to 100 %, and optionally the Count / Percent /
// Cum % table under the axis. Every vertex comes from `lib/statPareto`, which
// `calc/statplots_pareto.py` mirrors for the matplotlib export (`calc/figure_pareto.py`); the
// wire fixture `stat_pareto.json` pins them. This file only maps data to pixels. Lazy only.

import { paretoGeometry, type ParetoSeries } from "../../lib/statPareto";
import { seriesColor } from "../../lib/uplotOpts";
import { drawParetoLabels, paretoLabelBottom, paretoLabelLayout } from "./statParetoLabels";
import { drawValueAxis, type Rect } from "./statRender";

export interface ParetoDraw {
  mode: "pareto";
  series: ParetoSeries;
  /** What the export re-derives the series from: one category per row, and one value per row (null: count the rows). */
  rows: { labels: string[]; values: number[] | null };
  /** Rows of the view with no category (in no bar); the status line counts them (`paretoLeftOutNote`). */
  leftOut: number;
  /** The Count / Percent / Cum % table under the axis. */
  table: boolean;
  valueLabel: string;
  groupLabel: string;
  /** Opt-in: the cumulative-percent reference (dashed, from the right axis to the line and down to the category axis). */
  cutoff?: number;
  /** Opt-in: the right axis title (default "Cumulative %"). */
  rightTitle?: string;
  /** Opt-in series colours (`#rrggbb`); absent = the theme's (`seriesColor`). */
  barColor?: string;
  lineColor?: string;
}

export const MARGIN_RIGHT = 64; // the right axis' ticks and title
const TABLE_ROW = 14;

/** The plot's right and bottom margins: the right axis, and the table's three rows under the labels (or, with no
 *  table, room for names turned to fit: `plotW` is the width the canvas leaves left of the right margin). */
export function paretoMargins(d: ParetoDraw, bottom: number, plotW?: number): { right: number; bottom: number } {
  if (d.table || plotW === undefined) return { right: MARGIN_RIGHT, bottom: bottom + (d.table ? 3 * TABLE_ROW : 0) };
  return { right: MARGIN_RIGHT, bottom: paretoLabelBottom(bottom, paretoLabelLayout(d.series.labels, plotW - MARGIN_RIGHT)) };
}

export function drawRightAxis(ctx: CanvasRenderingContext2D, rect: Rect, ink: string, muted: string, title: string) {
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.fillStyle = muted;
  ctx.strokeStyle = muted;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let v = 0; v <= 100; v += 20) {
    const y = rect.y + rect.h - (v / 100) * rect.h;
    ctx.beginPath();
    ctx.moveTo(rect.x + rect.w, y);
    ctx.lineTo(rect.x + rect.w + 4, y);
    ctx.stroke();
    ctx.fillText(`${v}%`, rect.x + rect.w + 7, y);
  }
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = "11px 'JetBrains Mono', monospace";
  ctx.translate(rect.x + rect.w + MARGIN_RIGHT - 8, rect.y + rect.h / 2);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(title, 0, 0);
  ctx.restore();
}

export function drawPareto(ctx: CanvasRenderingContext2D, rect: Rect, d: ParetoDraw, ink: string, muted: string) {
  const geo = paretoGeometry(d.series, d.table, d.valueLabel, d.cutoff);
  const sx = (v: number) => rect.x + ((v - geo.x_domain[0]) / (geo.x_domain[1] - geo.x_domain[0])) * rect.w;
  const sy = (v: number) => rect.y + rect.h - ((v - geo.y_domain[0]) / (geo.y_domain[1] - geo.y_domain[0])) * rect.h;
  const sy2 = (v: number) => rect.y + rect.h - (v / 100) * rect.h;
  drawValueAxis(ctx, rect, geo.y_domain, d.valueLabel, ink, muted);
  drawRightAxis(ctx, rect, ink, muted, d.rightTitle ?? "Cumulative %");

  const barColor = d.barColor ?? seriesColor(0);
  const lineColor = d.lineColor ?? seriesColor(1);
  ctx.fillStyle = barColor;
  for (const [x0, x1, y0, y1] of geo.bars) ctx.fillRect(sx(x0), sy(y1), sx(x1) - sx(x0), sy(y0) - sy(y1));

  ctx.strokeStyle = lineColor;
  ctx.fillStyle = lineColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  geo.line.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy2(y)) : ctx.moveTo(sx(x), sy2(y))));
  ctx.stroke();
  for (const [x, y] of geo.line) {
    ctx.beginPath();
    ctx.arc(sx(x), sy2(y), 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.lineWidth = 1;
  if (geo.cutoff) {
    ctx.save();
    ctx.strokeStyle = muted;
    ctx.setLineDash([4, 4]);
    for (const seg of [geo.cutoff.horizontal, geo.cutoff.vertical]) {
      ctx.beginPath();
      seg.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy2(y)) : ctx.moveTo(sx(x), sy2(y))));
      ctx.stroke();
    }
    ctx.restore();
  }

  // The category names under their bars: with no table, upright or turned and thinned to fit (`statParetoLabels`);
  // with it, the table's header (cut to the slot), then its rows.
  const top = rect.y + rect.h + 6;
  if (!d.table) {
    drawParetoLabels(ctx, rect, d.series.labels, paretoLabelLayout(d.series.labels, rect.w), d.groupLabel, sx, ink, muted);
    return;
  }
  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const room = Math.max(3, Math.floor(rect.w / Math.max(1, d.series.labels.length) / 6));
  d.series.labels.forEach((s, k) => {
    ctx.fillStyle = muted;
    ctx.fillText(s.length > room ? `${s.slice(0, room - 1)}…` : s, sx(k), top);
    ctx.fillStyle = ink;
    geo.table?.cells.forEach((row, r) => ctx.fillText(row[k], sx(k), top + (r + 1) * TABLE_ROW));
  });
  ctx.textAlign = "right";
  geo.table?.rows.forEach((name, r) => ctx.fillText(name, rect.x - 7, top + (r + 1) * TABLE_ROW));
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.font = "11px 'JetBrains Mono', monospace";
  ctx.fillText(d.groupLabel, rect.x + rect.w / 2, top + 4 * TABLE_ROW);
}
