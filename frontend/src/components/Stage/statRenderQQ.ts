// The Stat Stage's Q-Q canvas: the sample quantiles against the theoretical ones, with the reference
// line and (opt-in) the confidence band, either way round. Split out of `statRender.ts` (its ceiling).
// The vertices come from `qqGeometry` (`lib/statQQOpts`), the twin of the export's `calc/figure_qq.py`.

import { MARK_PT, QQ_LINE_DASH, markScale } from "../../lib/statMarkRule";
import { finiteDomain } from "../../lib/statstage";
import { qqGeometry, type Vertex } from "../../lib/statQQOpts";
import { seriesColor } from "../../lib/uplotOpts";
import { drawNumericXAxis, drawValueAxis, type Rect, type StatDrawData } from "./statRender";
import { axisDomain } from "./statAxisPaint";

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
  const xDomain = axisDomain("x", finiteDomain([all.map((v) => v[0])]));
  const yDomain = axisDomain("y", finiteDomain([all.map((v) => v[1])]));
  const theory = `Theoretical quantiles (${d.dist})`;
  const sample = `Sample quantiles (${d.valueLabel})`;
  const onX = d.orientation === "data";
  drawNumericXAxis(ctx, rect, xDomain, onX ? sample : theory, ink, muted);
  drawValueAxis(ctx, rect, yDomain, onX ? theory : sample, ink, muted);

  const sx = (v: number) => rect.x + ((v - xDomain[0]) / (xDomain[1] - xDomain[0])) * rect.w;
  const sy = (v: number) => rect.y + rect.h - ((v - yDomain[0]) / (yDomain[1] - yDomain[0])) * rect.h;
  const stroke = (vs: Vertex[], dash: number[]) => {
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    vs.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
    ctx.setLineDash([]);
  };

  stroke(g.line, QQ_LINE_DASH); // solid, as the export's (`lib/statMarkRule`)
  if (g.lower && g.upper) {
    stroke(g.lower, [2, 3]);
    stroke(g.upper, [2, 3]);
  }

  const color = seriesColor(0);
  ctx.fillStyle = color;
  for (const [x, y] of g.points) {
    ctx.beginPath();
    ctx.arc(sx(x), sy(y), (MARK_PT.qqPoint * markScale(rect.w)) / 2, 0, 2 * Math.PI);
    ctx.fill();
  }
}
