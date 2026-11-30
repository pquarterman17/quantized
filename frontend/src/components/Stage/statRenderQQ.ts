// The Stat Stage's Q-Q canvas: the sample quantiles against the theoretical ones, with the fitted
// reference line. Split out of `statRender.ts` (its ceiling).

import { finiteDomain } from "../../lib/statstage";
import { seriesColor } from "../../lib/uplotOpts";
import { drawNumericXAxis, drawValueAxis, type Rect, type StatDrawData } from "./statRender";

export function drawQQ(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  d: Extract<StatDrawData, { mode: "qq" }>,
  ink: string,
  muted: string,
) {
  if (!d.theo.length) return;
  const xDomain = finiteDomain([d.theo]);
  const lineVals: [number, number] = [
    d.slope * xDomain[0] + d.intercept,
    d.slope * xDomain[1] + d.intercept,
  ];
  const yDomain = finiteDomain([d.obs, lineVals]);
  drawNumericXAxis(ctx, rect, xDomain, `Theoretical quantiles (${d.dist})`, ink, muted);
  drawValueAxis(ctx, rect, yDomain, `Sample quantiles (${d.valueLabel})`, ink, muted);

  const sx = (v: number) => rect.x + ((v - xDomain[0]) / (xDomain[1] - xDomain[0])) * rect.w;
  const sy = (v: number) => rect.y + rect.h - ((v - yDomain[0]) / (yDomain[1] - yDomain[0])) * rect.h;

  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(sx(xDomain[0]), sy(lineVals[0]));
  ctx.lineTo(sx(xDomain[1]), sy(lineVals[1]));
  ctx.stroke();
  ctx.setLineDash([]);

  const color = seriesColor(0);
  ctx.fillStyle = color;
  for (let i = 0; i < d.theo.length; i++) {
    ctx.beginPath();
    ctx.arc(sx(d.theo[i]), sy(d.obs[i]), 2.5, 0, 2 * Math.PI);
    ctx.fill();
  }
}
