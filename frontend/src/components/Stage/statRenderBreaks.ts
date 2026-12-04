// The broken value axis of the Stat Stage's half / split violin, paired and vertical lollipop
// canvases (`lib/statBreaks`): its ticks, its caption and the two diagonal marks at each break.
// The matplotlib twin is `calc.axis_breaks.apply_y_breaks` (`calc/figure_dist3.py`). Lazy only.

import { valuePosition, valueTicks, type BrokenValueAxis } from "../../lib/statBreaks";
import { fmt, type Rect } from "./statRender";

/** A value's pixel row on `rect`: its fraction of the broken axis when there is one, else linear. */
export function rowOf(rect: Rect, domain: readonly [number, number], axis: BrokenValueAxis | null, v: number): number {
  const f = axis ? valuePosition(axis, v) : (v - domain[0]) / (domain[1] - domain[0]);
  return rect.y + rect.h - f * rect.h;
}

import { LEGACY_TEXT, monoFont, sansFont } from "../../lib/niceTicks";
import { yTitleX } from "./statTextLayout";

export function drawBrokenValueAxis(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  axis: BrokenValueAxis,
  caption: string,
  ink: string,
  muted: string,
) {
  const t = rect.t ?? LEGACY_TEXT;
  ctx.font = monoFont(t.tick);
  ctx.strokeStyle = muted;
  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const v of valueTicks(axis)) {
    const y = rect.y + rect.h - valuePosition(axis, v) * rect.h;
    ctx.beginPath();
    ctx.moveTo(rect.x - 4, y);
    ctx.lineTo(rect.x, y);
    ctx.stroke();
    ctx.fillText(fmt(v), rect.x - 7, y);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.25;
  for (const [lo, hi] of axis.breaks) {
    for (const v of [lo, hi]) {
      const f = valuePosition(axis, v);
      if (!(f >= 0 && f <= 1)) continue; // a break outside the plot's own domain draws no mark
      const y = rect.y + rect.h - f * rect.h;
      ctx.beginPath();
      ctx.moveTo(rect.x - 5, y + 2.5);
      ctx.lineTo(rect.x + 5, y - 2.5);
      ctx.stroke();
    }
  }
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = monoFont(t.title);
  ctx.translate(yTitleX(t), rect.y + rect.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(caption, 0, 0);
  ctx.restore();
}

/** The one-line note over the plot's top-left corner (in the canvas' top margin) naming the
 *  plotted values inside an elided stretch; nothing when there is none. */
export function drawCutNote(ctx: CanvasRenderingContext2D, rect: Rect, note: string | null, muted: string) {
  if (!note) return;
  ctx.save();
  ctx.font = sansFont((rect.t ?? LEGACY_TEXT).note + 1, "italic ");
  ctx.fillStyle = muted;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(note, rect.x, rect.y - 6);
  ctx.restore();
}
