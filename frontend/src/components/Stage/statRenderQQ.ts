// The Stat Stage's Q-Q canvas: the sample quantiles against the theoretical ones, with the reference
// line and (opt-in) the confidence band, either way round. Split out of `statRender.ts` (its ceiling).
// The vertices come from `qqGeometry` (`lib/statQQOpts`), the twin of the export's `calc/figure_qq.py`.

import { MARK_PT, QQ_LINE_DASH, markScale } from "../../lib/statMarkRule";
import { finiteDomain } from "../../lib/statstage";
import { qqGeometry, type Vertex } from "../../lib/statQQOpts";
import { seriesColor } from "../../lib/uplotOpts";
import { cssVar, drawNumericXAxis, drawValueAxis, type Rect, type StatDrawData } from "./statRender";
import { axisDomain, axisFrac } from "./statAxisPaint";
import { qqStatsLines } from "../../lib/statQQBox";
import { dashPattern } from "../../lib/dashList";
import { LEGACY_TEXT, figureFont } from "../../lib/niceTicks";

export function drawQQ(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  d: Extract<StatDrawData, { mode: "qq" }>,
  ink: string,
  muted: string,
) {
  if (!d.theo.length) return;
  // the line runs the data's theoretical range (the first to the last quantile), as the export's does
  const g = qqGeometry(d);
  const all = [g.points, g.line, ...(g.lower && g.upper ? [g.lower, g.upper] : [])].flat();
  const xDomain = axisDomain("x", finiteDomain([all.map((v) => v[0])]), all.map((v) => v[0]));
  const yDomain = axisDomain("y", finiteDomain([all.map((v) => v[1])]), all.map((v) => v[1]));
  const theory = `Theoretical quantiles (${d.dist})`;
  const sample = `Sample quantiles (${d.valueLabel})`;
  const onX = d.orientation === "data";
  drawNumericXAxis(ctx, rect, xDomain, onX ? sample : theory, ink, muted);
  drawValueAxis(ctx, rect, yDomain, onX ? theory : sample, ink, muted);

  const [fx, fy] = [axisFrac("x", xDomain), axisFrac("y", yDomain)]; // linear unless the sample axis has a log scale
  const sx = (v: number) => rect.x + fx(v) * rect.w;
  const sy = (v: number) => rect.y + rect.h - fy(v) * rect.h;
  const stroke = (vs: Vertex[], dash: number[], color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    vs.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
    ctx.setLineDash([]);
  };

  const lk = d.qqLooks; // the opt-in colours and dashes (`lib/statQQLooks`); absent = the plot as it was
  stroke(g.line, lk?.lineDash ? (dashPattern(lk.lineDash, undefined, 1) ?? []) : QQ_LINE_DASH, lk?.lineColor ?? muted); // solid unless asked, as the export's (`lib/statMarkRule`)
  if (g.lower && g.upper) {
    const dash = lk?.bandDash ? (dashPattern(lk.bandDash, undefined, 1) ?? []) : [2, 3];
    stroke(g.lower, dash, lk?.bandColor ?? muted);
    stroke(g.upper, dash, lk?.bandColor ?? muted);
  }

  const color = lk?.pointColor ?? seriesColor(0);
  ctx.fillStyle = color;
  for (const [x, y] of g.points) {
    ctx.beginPath();
    ctx.arc(sx(x), sy(y), (MARK_PT.qqPoint * markScale(rect.w)) / 2, 0, 2 * Math.PI);
    ctx.fill();
  }

  if (d.qqLegend?.length) drawQQLegend(ctx, rect, d, ink, muted, color);
  if (d.stats?.length) drawStatsBox(ctx, rect, qqStatsLines(d.obs, d.stats, d.dist), ink, muted);
}

/** The statistics box in the upper left corner of the plot (the export's `qq-stats` text sits at the same corner). */
function drawStatsBox(ctx: CanvasRenderingContext2D, rect: Rect, lines: string[], ink: string, muted: string) {
  const px = (rect.t ?? LEGACY_TEXT).legend;
  const lh = px * 1.3;
  const pad = 6;
  ctx.save();
  ctx.font = figureFont(px);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 2 * pad;
  const h = lines.length * lh + 2 * pad - (lh - px);
  const x = rect.x + rect.w * 0.03;
  const y = rect.y + rect.h * 0.03;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = cssVar("--axes-bg", "#fff");
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = muted;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + i * lh));
  ctx.restore();
}

/** The opt-in legend in the lower right corner (the export's `legend(loc="lower right")`): a swatch and the name per row drawn. */
function drawQQLegend(ctx: CanvasRenderingContext2D, rect: Rect, d: Extract<StatDrawData, { mode: "qq" }>, ink: string, muted: string, pointColor: string) {
  const lk = d.qqLooks;
  const rows = [
    { name: d.qqLegend![0], color: pointColor, dash: null as number[] | null },
    { name: d.qqLegend![1], color: lk?.lineColor ?? muted, dash: lk?.lineDash ? (dashPattern(lk.lineDash, undefined, 1) ?? []) : [] },
    ...(d.band ? [2, 3].map((i) => ({ name: d.qqLegend![i], color: lk?.bandColor ?? muted, dash: lk?.bandDash ? (dashPattern(lk.bandDash, undefined, 1) ?? []) : [2, 3] })) : []),
  ];
  const px = (rect.t ?? LEGACY_TEXT).legend, lh = px * 1.4, pad = 6, sw = 22;
  ctx.save();
  ctx.font = figureFont(px);
  const w = Math.max(...rows.map((r) => ctx.measureText(r.name ?? "").width)) + sw + 3 * pad;
  const h = rows.length * lh + 2 * pad - (lh - px);
  const x = rect.x + rect.w - w - rect.w * 0.03, y = rect.y + rect.h - h - rect.h * 0.03;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = cssVar("--axes-bg", "#fff");
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = muted;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  rows.forEach((r, i) => {
    const cy = y + pad + i * lh + px / 2;
    ctx.strokeStyle = r.color;
    ctx.fillStyle = r.color;
    if (r.dash === null) {
      ctx.beginPath();
      ctx.arc(x + pad + sw / 2, cy, (MARK_PT.qqPoint * markScale(rect.w)) / 2, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.setLineDash(r.dash);
      ctx.beginPath();
      ctx.moveTo(x + pad, cy);
      ctx.lineTo(x + pad + sw, cy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = ink;
    ctx.fillText(r.name ?? "", x + 2 * pad + sw, cy);
  });
  ctx.restore();
}
