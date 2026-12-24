// The frame ("axis box") with some of its lines left out: an axis whose own line, or whose opposite side's line, is
// turned off (`AxisFormat.lines.line.show` / `.opposite.line` = false) has no line there on the export
// (`calc/axis_lines.py` hides that spine), so the canvas' box must not draw one either. An imported Origin page says
// which sides it draws (`lib/originTickMarks.ts`, F-1527).
//
// Lazy: `axisExtras.ts` calls it with the box plugin the eager `uplotOpts` made, whose draw hook is clipped here to the
// sides that stay. A frame with every side is not touched.

import type uPlot from "uplot";

import { cleanLines } from "./axisLines";
import { plotRatio } from "./plotRatio";
import type { AxisFormat } from "./types";

export type FrameSide = "bottom" | "top" | "left" | "right";

type Fmt = AxisFormat | null | undefined;

/** The sides whose line an axis turns off. `y2` is the right axis' format, absent when the plot has none. An axis that
 *  crosses the other keeps its own look, as in the export. */
export function hiddenFrameSides(x: Fmt, y: Fmt, y2: Fmt | undefined): Set<FrameSide> {
  const out = new Set<FrameSide>();
  const lines = (f: Fmt) => (f && typeof f.cross !== "number" ? cleanLines(f.lines) : undefined);
  const [lx, ly, l2] = [lines(x), lines(y), lines(y2)];
  if (lx?.line?.show === false) out.add("bottom");
  if (lx?.opposite?.line === false && !x?.top) out.add("top");
  if (ly?.line?.show === false) out.add("left");
  if (y2 === undefined ? ly?.opposite?.line === false : l2?.line?.show === false) out.add("right");
  return out;
}

/** Limit what the box plugin draws to the sides not in `hidden`. */
export function limitFrame(box: uPlot.Plugin, hidden: ReadonlySet<FrameSide>): void {
  const full = box.hooks.draw as ((u: uPlot) => void) | undefined;
  if (!hidden.size || !full) return;
  box.hooks.draw = (u: uPlot) => {
    if (hidden.size === 4) return;
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    const w = Math.ceil(plotRatio(u)) + 1; // the line's width and the half pixel it may fall on either side
    ctx.save();
    ctx.beginPath();
    if (!hidden.has("top")) ctx.rect(left - w, top - w, width + 2 * w, 2 * w);
    if (!hidden.has("bottom")) ctx.rect(left - w, top + height - w, width + 2 * w, 2 * w);
    if (!hidden.has("left")) ctx.rect(left - w, top - w, 2 * w, height + 2 * w);
    if (!hidden.has("right")) ctx.rect(left + width - w, top - w, 2 * w, height + 2 * w);
    ctx.clip();
    full(u);
    ctx.restore();
  };
}
