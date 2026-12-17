// The Stat Stage's Pareto canvas: bars of a count (or a sum) per category, sorted, with the
// cumulative-percent line on a right axis from 0 to 100 %, and optionally the Count / Percent /
// Cum % table under the axis. Every vertex comes from `lib/statPareto`, which
// `calc/statplots_pareto.py` mirrors for the matplotlib export (`calc/figure_pareto.py`); the
// wire fixture `stat_pareto.json` pins them. This file only maps data to pixels. Lazy only.

import { paretoGeometry, type ParetoSeries } from "../../lib/statPareto";
import { dashPattern } from "../../lib/dashList";
import type { QQDash } from "../../lib/statQQLooks";
import { seriesColor } from "../../lib/uplotOpts";
import type { BarValueLook } from "../../lib/statBarValueLook";
import { drawParetoValues } from "./statParetoValues";
import { drawParetoLabels, paretoLabelBottom, paretoLabelLayout } from "./statParetoLabels";
import { drawValueAxis, type Rect } from "./statRender";
import { axisDomain } from "./statAxisPaint";
import { clipToView } from "./statViewClip";
import { drawTableHead, paretoTableHead } from "./statParetoTable";
import { LEGACY_TEXT, figureFont, type TextSizes } from "../../lib/niceTicks";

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
  /** Opt-in, Origin's older ParetoBin layout (`ParetoLayout`): the sheet's category order, the line on the bar centres, the right axis top. */
  /** Opt-in dash kind of the cumulative line (`Dist2Extra.paretoLineDash`); absent = solid. */
  lineDash?: QQDash;
  keepOrder?: boolean;
  /** The data labels Origin drew on the bars (F-1470, `Dist2Extra.paretoBarValue`) and their colour; absent = none. */
  barValue?: BarValueLook;
  barValueColor?: string;
  centred?: boolean;
  rightMax?: number;
}

const MARGIN_RIGHT = 64; // the right axis' ticks and title (at the legacy text size)
const TABLE_ROW = 14;
export const rightMargin = (t: TextSizes): number => Math.max(MARGIN_RIGHT, Math.round(2.4 * t.tick + 7 + t.title + 12)); // never under the legacy room
const tableRow = (t: TextSizes): number => Math.round((TABLE_ROW * t.tick) / 10);

/** The plot's right and bottom margins: the right axis, and the table's three rows under the labels (or, with no
 *  table, room for names turned to fit: `plotW` is the width the canvas leaves left of the right margin). */
export function paretoMargins(d: ParetoDraw, bottom: number, plotW?: number, t: TextSizes = LEGACY_TEXT): { right: number; bottom: number } {
  const right = rightMargin(t);
  if (d.table && plotW !== undefined) { // the header grows to fit the names whole (`statParetoTable`)
    const head = paretoTableHead(d.series.labels, (plotW - right) / Math.max(1, d.series.labels.length), t.tick, tableRow(t));
    return { right, bottom: bottom + 2 * tableRow(t) + head.depth };
  }
  if (d.table || plotW === undefined) return { right, bottom: bottom + (d.table ? 3 * tableRow(t) : 0) };
  return { right, bottom: paretoLabelBottom(bottom, paretoLabelLayout(d.series.labels, plotW - right, t.tick), t.tick) };
}

/** The right axis: ticks 0 to 100 % every 20, the axis running to `max` (100 unless a ParetoBin page sets its top higher). */
export function drawRightAxis(ctx: CanvasRenderingContext2D, rect: Rect, ink: string, muted: string, title: string, max = 100) {
  const t = rect.t ?? LEGACY_TEXT;
  ctx.font = figureFont(t.tick);
  ctx.fillStyle = muted;
  ctx.strokeStyle = muted;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let v = 0; v <= 100; v += 20) {
    const y = rect.y + rect.h - (v / max) * rect.h;
    ctx.beginPath();
    ctx.moveTo(rect.x + rect.w, y);
    ctx.lineTo(rect.x + rect.w + 4, y);
    ctx.stroke();
    ctx.fillText(`${v}%`, rect.x + rect.w + 7, y);
  }
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = figureFont(t.title);
  ctx.translate(rect.x + rect.w + rightMargin(t) - 8, rect.y + rect.h / 2);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(title, 0, 0);
  ctx.restore();
}

export function drawPareto(ctx: CanvasRenderingContext2D, rect: Rect, d: ParetoDraw, ink: string, muted: string) {
  const geo = paretoGeometry(d.series, d.table, d.valueLabel, d.cutoff, { centred: d.centred, rightMax: d.rightMax });
  const sx = (v: number) => rect.x + ((v - geo.x_domain[0]) / (geo.x_domain[1] - geo.x_domain[0])) * rect.w;
  const yd = axisDomain("y", geo.y_domain); // the page's typed range and reversal
  const sy = (v: number) => rect.y + rect.h - ((v - yd[0]) / (yd[1] - yd[0])) * rect.h;
  const sy2 = (v: number) => rect.y + rect.h - (v / geo.y2_domain[1]) * rect.h;
  drawValueAxis(ctx, rect, yd, d.valueLabel, ink, muted);
  drawRightAxis(ctx, rect, ink, muted, d.rightTitle ?? "Cumulative %", geo.y2_domain[1]);

  const clipped = clipToView(ctx, rect, undefined); // a typed range cuts the bars at the frame
  const barColor = d.barColor ?? seriesColor(0);
  const lineColor = d.lineColor ?? seriesColor(1);
  ctx.fillStyle = barColor;
  for (const [x0, x1, y0, y1] of geo.bars) ctx.fillRect(sx(x0), sy(y1), sx(x1) - sx(x0), sy(y0) - sy(y1));

  ctx.strokeStyle = lineColor;
  ctx.fillStyle = lineColor;
  ctx.lineWidth = 1.5;
  ctx.setLineDash(d.lineDash ? (dashPattern(d.lineDash, undefined, 1.5) ?? []) : []);
  ctx.beginPath();
  geo.line.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy2(y)) : ctx.moveTo(sx(x), sy2(y))));
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [x, y] of geo.line) {
    ctx.beginPath();
    ctx.arc(sx(x), sy2(y), 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.lineWidth = 1;
  if (d.barValue) drawParetoValues(ctx, rect, geo.bars.map(([x0, x1, y0, y1]) => ({ cx: sx((x0 + x1) / 2), base: sy(y0), end: sy(y1), value: y1 - y0 })), d.barValue, d.barValueColor ?? ink, (rect.t ?? LEGACY_TEXT).tick);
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

  if (clipped) ctx.restore();

  // The category names under their bars: with no table, upright or turned and thinned to fit (`statParetoLabels`);
  // with it, the table's header (each name whole: `statParetoTable`), then its rows.
  const top = rect.y + rect.h + 6;
  if (!d.table) {
    drawParetoLabels(ctx, rect, d.series.labels, paretoLabelLayout(d.series.labels, rect.w, (rect.t ?? LEGACY_TEXT).tick), d.groupLabel, sx, ink, muted);
    return;
  }
  const t = rect.t ?? LEGACY_TEXT, rowH = tableRow(t);
  ctx.font = figureFont(t.tick);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const head = paretoTableHead(d.series.labels, rect.w / Math.max(1, d.series.labels.length), t.tick, rowH);
  drawTableHead(ctx, head, top, t.tick, sx, muted);
  const body = top + head.depth - rowH; // the rows start where one plain header row would have ended
  ctx.font = figureFont(t.tick);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = ink;
  d.series.labels.forEach((_, k) => geo.table?.cells.forEach((row, r) => ctx.fillText(row[k], sx(k), body + (r + 1) * rowH)));
  ctx.textAlign = "right";
  geo.table?.rows.forEach((name, r) => ctx.fillText(name, rect.x - 7, body + (r + 1) * rowH));
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.font = figureFont(t.title);
  ctx.fillText(d.groupLabel, rect.x + rect.w / 2, body + 4 * rowH);
}
