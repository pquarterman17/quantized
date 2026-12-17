// One bar of the Stat Stage's bar chart, with the look of its series (wave 50, `bar-looks`): fill colour and opacity, pattern, border.
// With no look it is the bar the stage always drew (a 0.75 fill and a 1 px stroke in the series colour). The look is the same
// `lib/barLook.ts` the X-Y bars use, and the export reads the same keys (`calc/figure_bar_look.py`).

import { cleanGradient, paintGradientRect } from "../../lib/barGradient";
import { barLookSpec, barPaint } from "../../lib/barLook";
import { seriesColor } from "../../lib/uplotOpts";
import type { SeriesLook } from "../../lib/statSeriesLooks";

const BAR_ALPHA = 0.75; // the stage's plain bar fill, and `calc.figure_stat_colors.BAR_ALPHA`

/** Fill and outline the rect `(x, y, w, h)`: `color` is the series colour the bar is drawn in, `look` the series' look (or none). */
export function paintStatBar(ctx: CanvasRenderingContext2D, color: string, look: SeriesLook | undefined, x: number, y: number, w: number, h: number): void {
  const spec = barLookSpec(look);
  const gradient = cleanGradient(look?.fillGradient);
  if (gradient) { // a colour-map fill (F-1360): the ramp over this bar's own box; the border is the series' own
    paintGradientRect(ctx, gradient, x, y, w, h);
    const hatch = spec?.pattern ? barPaint({ ...spec, fill: "none" }, color, 1, { resolve: (c) => seriesColor(0, { color: c }), guard: (c) => c, alpha: BAR_ALPHA }) : null;
    if (hatch?.tile) { // the pattern's lines over the ramp, no plain fill under them
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const pattern = ctx.createPattern(hatch.tile(dpr), "repeat");
      if (pattern && typeof DOMMatrix !== "undefined") pattern.setTransform(new DOMMatrix().scale(1 / dpr));
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h));
      }
    }
    const edge = spec ? barPaint(spec, color, 1, { resolve: (c) => seriesColor(0, { color: c }), guard: (c) => c, alpha: BAR_ALPHA }) : null;
    if (edge && edge.width > 0) {
      ctx.strokeStyle = edge.stroke;
      ctx.lineWidth = edge.width;
      ctx.strokeRect(x, y, w, h);
    }
    return;
  }
  if (!spec) {
    ctx.globalAlpha = BAR_ALPHA;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    return;
  }
  const p = barPaint(spec, color, 1, { resolve: (c) => seriesColor(0, { color: c }), guard: (c) => c, alpha: BAR_ALPHA });
  if (p.tile) {
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1; // the stage's context is scaled by it: tile in device px, map back to points
    const pattern = ctx.createPattern(p.tile(dpr), "repeat");
    if (pattern && typeof DOMMatrix !== "undefined") pattern.setTransform(new DOMMatrix().scale(1 / dpr));
    ctx.fillStyle = pattern ?? "transparent";
  } else {
    ctx.fillStyle = typeof p.fill === "string" ? p.fill : "transparent";
  }
  ctx.fillRect(x, y, w, h);
  if (p.width > 0) {
    ctx.strokeStyle = p.stroke;
    ctx.lineWidth = p.width;
    ctx.strokeRect(x, y, w, h);
  }
}
