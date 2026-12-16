// The data labels an imported Origin bar plot carried, on the canvas (F-1270). Rules of text, size, offset and placement: `lib/barValueOrigin.ts`;
// the export's twin is `calc/figure_bar_value_origin_draw.py`. Drawn together for ALL series, so one no-collision rule keeps text off text and off the
// frame (Origin lets labels overlap; the app never does, owner rule): the first label written wins.

import type uPlot from "uplot";

import { alignment } from "./barValues";
import { PAD_EM, keepLabel, originShift, originValueText, textBox, type Box } from "./barValueOrigin";
import { figureFont } from "./figureFont";
import { DEFAULT_TICK_PX, tickPxOf } from "./pointLabelMetrics";
import type { ValueSeries } from "./uplotBarValues";

/** Draw the Origin labels of `series` (the shown ones with `qzBars` and an `origin` look); `k` is the device pixel ratio. */
export function drawOriginValues(u: uPlot, series: readonly ValueSeries[], turned: boolean, k: number): void {
  // A turned plot's draw hooks get an UPRIGHT VIEW (`lib/uplotTurnView.ts`: swapped bbox, transformed context). The bars were recorded in plain canvas
  // pixels, and so are the labels: they are drawn on the real context in canvas pixels, text upright, with the plot's own canvas rectangle.
  const { left, top, width, height } = u.bbox;
  const area: Box = turned ? { x0: left, y0: top, x1: left + height, y1: top + width } : { x0: left, y0: top, x1: left + width, y1: top + height };
  const ctx = u.ctx.canvas.getContext("2d") as CanvasRenderingContext2D;
  const tickPx = tickPxOf(u.axes?.[0]?.font, DEFAULT_TICK_PX * k);
  const kept: Box[] = [];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "alphabetic";
  for (const s of series) {
    const v = s.qzValue;
    const origin = v?.origin;
    if (!v || !origin || !s.qzBars) continue;
    const fontPx = origin.ratio * tickPx;
    ctx.font = figureFont(fontPx);
    ctx.fillStyle = v.ink;
    for (const b of s.qzBars) {
      const shift = originShift(origin, fontPx, b.value, turned);
      if (!shift) continue;
      const text = originValueText(b.value, origin);
      // the bar's direction in pixels (a zero bar points up or right, as a positive one)
      const dir = Math.sign(b.to - b.from) || (turned ? 1 : -1);
      const along = origin.position === "outside" ? b.to : (b.from + b.to) / 2;
      const [right, up] = shift;
      const x = turned ? along + right : b.across + right;
      const y = turned ? b.across - up : along - up; // up is up the screen on a horizontal bar and along a positive column
      const away = origin.position === "outside" ? dir : 0; // +1 right or down, -1 left or up, in pixels
      const [ha, va] = alignment(turned ? away : -away, !turned, false);
      const box = textBox(x, y, ctx.measureText(text).width, fontPx, ha, va);
      if (!keepLabel(box, area, kept, k, PAD_EM * fontPx)) continue;
      ctx.textAlign = ha;
      ctx.textBaseline = va;
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
}
