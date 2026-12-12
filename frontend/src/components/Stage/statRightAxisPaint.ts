// The right-hand value axis of a box / violin plot (F-967): ticks and numbers from its own span, and its title turned
// to read downward, as Origin draws it. Called after the plot's own painter (`statRender.paintMode`); the room for it is
// the plot's right margin (`statRender.plotRect`). Lazy only.

import { LEGACY_TEXT, figureFont, niceTicks } from "../../lib/niceTicks";
import { rightTicks, type RightAxisDraw } from "../../lib/statRightAxis";
import { rightMargin } from "./statRenderPareto";
import { fmt, type Rect } from "./statRender";

export function drawRightValueAxis(ctx: CanvasRenderingContext2D, rect: Rect, right: RightAxisDraw, ink: string, muted: string) {
  const t = rect.t ?? LEGACY_TEXT;
  const [lo, hi] = right.lim;
  ctx.save();
  ctx.font = figureFont(t.tick);
  ctx.fillStyle = muted;
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const v of rightTicks(right.lim, right.step, niceTicks)) {
    const y = rect.y + rect.h - ((v - lo) / (hi - lo)) * rect.h;
    ctx.beginPath();
    ctx.moveTo(rect.x + rect.w, y);
    ctx.lineTo(rect.x + rect.w + 4, y);
    ctx.stroke();
    ctx.fillText(fmt(v), rect.x + rect.w + 7, y);
  }
  if (right.title) {
    ctx.fillStyle = ink;
    ctx.font = figureFont(t.title);
    ctx.translate(rect.x + rect.w + rightMargin(t) - 8, rect.y + rect.h / 2);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(right.title, 0, 0);
  }
  ctx.restore();
}
