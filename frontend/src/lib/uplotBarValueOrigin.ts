// The data labels an imported Origin bar plot carried, on the canvas (F-1270). Rules of text, size, offset and placement: `lib/barValueOrigin.ts`;
// the export's twin is `calc/figure_bar_value_origin_draw.py`. Drawn together for ALL series, so one no-collision rule keeps text off text and off the
// frame (Origin lets labels overlap; the app never does, owner rule): the first label written wins.

import type uPlot from "uplot";

import { PAD_EM, keepLabel, originAnchor, originValueText, textBox, type Box } from "./barValueOrigin";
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
  // the size follows the tick text of the VALUE axis (the one the series is drawn against), as Origin's label size is judged against it
  const tickOfSeries = (s: ValueSeries): number => tickPxOf((u.axes?.find((a) => a.scale === (s.scale ?? "y")) ?? u.axes?.[0])?.font, DEFAULT_TICK_PX * k);
  const kept: Box[] = [];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "alphabetic";
  for (const s of series) {
    const v = s.qzValue;
    const origin = v?.origin;
    if (!v || !origin || !s.qzBars) continue;
    const fontPx = origin.ratio * tickOfSeries(s);
    ctx.font = figureFont(fontPx);
    ctx.fillStyle = v.ink;
    for (const b of s.qzBars) {
      const at = originAnchor(origin, fontPx, b, turned);
      if (!at) continue;
      const { x, y, ha, va } = at;
      const text = originValueText(b.value, origin);
      const box = textBox(x, y, ctx.measureText(text).width, fontPx, ha, va);
      if (!keepLabel(box, area, kept, k, PAD_EM * fontPx)) continue;
      ctx.textAlign = ha;
      ctx.textBaseline = va;
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
}
