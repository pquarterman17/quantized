// The data labels an imported Origin page carried, on the bars of a STATISTICS bar chart (F-1270): the Stat Stage's twin of `lib/uplotBarValueOrigin.ts`,
// with the same text, size (Origin's ratio to the tick size, here the plot's tick text), offsets, gap and the one no-collision rule (text off text and
// off the frame). The bars are the Stat Stage's own (`statBarValueBars`): upright columns, canvas pixels. The export is `calc/figure_stat_bar_values.py`.
import { PAD_EM, keepLabel, originAnchor, originValueText, textBox, type Box } from "../../lib/barValueOrigin";
import { resolveToHex } from "../../lib/color";
import { figureFont } from "../../lib/figureFont";
import { seriesColor } from "../../lib/seriesStyleCycle";
import type { BarWrite } from "./statBarValueBars";
import type { Rect } from "./statRender";

/** Write the Origin labels among `writes` (the ones whose spec carries an `origin` look); `tickPx` is the plot's tick text in canvas px. */
export function drawStatOriginValues(ctx: CanvasRenderingContext2D, rect: Rect, writes: readonly (BarWrite | null)[], tickPx: number, ink: string): void {
  const area: Box = { x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
  const kept: Box[] = [];
  const edge = Math.max(1, tickPx / 12);
  ctx.save();
  for (const w of writes) {
    const origin = w?.spec.origin;
    if (!w || !origin) continue;
    const fontPx = origin.ratio * tickPx;
    const at = originAnchor(origin, fontPx, { across: w.cx, from: w.baseV, to: w.endV, value: w.value }, false);
    if (!at) continue;
    ctx.font = figureFont(fontPx);
    const text = originValueText(w.value, origin);
    const box = textBox(at.x, at.y, ctx.measureText(text).width, fontPx, at.ha, at.va);
    if (!keepLabel(box, area, kept, edge, PAD_EM * fontPx)) continue;
    ctx.fillStyle = w.spec.color ? resolveToHex(seriesColor(0, { color: w.spec.color })) ?? ink : ink;
    ctx.textAlign = at.ha;
    ctx.textBaseline = at.va;
    ctx.fillText(text, at.x, at.y);
  }
  ctx.restore();
}
