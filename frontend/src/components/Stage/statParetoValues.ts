// The data labels an imported Origin Pareto page drew on its bars (F-1470): the text, size, offsets, gap and no-collision rule of every other Origin
// bar label (`lib/barValueOrigin.ts`), on the Pareto's own bars. The export's twin is `calc/figure_pareto.py` (`record_series`). Lazy with the Pareto draw.
import { PAD_EM, keepLabel, originAnchor, originValueText, textBox, type Box } from "../../lib/barValueOrigin";
import { figureFont } from "../../lib/figureFont";
import type { BarValueLook } from "../../lib/statBarValueLook";
import type { Rect } from "./statRender";

export interface ParetoBarPx { cx: number; base: number; end: number; value: number }

/** Write each bar's value; `tickPx` is the plot's tick text in canvas px (Origin's label size is a ratio of it). */
export function drawParetoValues(ctx: CanvasRenderingContext2D, rect: Rect, bars: readonly ParetoBarPx[], look: BarValueLook, color: string, tickPx: number): void {
  const area: Box = { x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
  const kept: Box[] = [];
  const edge = Math.max(1, tickPx / 12);
  const fontPx = look.ratio * tickPx;
  const full = { position: look.position, ratio: look.ratio, dx: look.dx, dy: look.dy, percent: look.percent === true };
  ctx.save();
  ctx.font = figureFont(fontPx);
  ctx.fillStyle = color;
  for (const b of bars) {
    const at = originAnchor(full, fontPx, { across: b.cx, from: b.base, to: b.end, value: b.value }, false);
    if (!at) continue;
    const text = originValueText(b.value, full);
    const box = textBox(at.x, at.y, ctx.measureText(text).width, fontPx, at.ha, at.va);
    if (!keepLabel(box, area, kept, edge, PAD_EM * fontPx)) continue;
    ctx.textAlign = at.ha;
    ctx.textBaseline = at.va;
    ctx.fillText(text, at.x, at.y);
  }
  ctx.restore();
}
