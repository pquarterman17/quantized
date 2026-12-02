// An axis Origin draws right to left (its reverse switch, or a stored from > to) in the plot's own
// view state: ASCENDING limits, a positive step, and the reversed flag of that axis. The flag
// (`PlotView.xReversed` for X, `AxisFormat.reverse` for Y and Y2) is what survives a zoom, the wheel,
// Autoscale and Reset: all of them write ascending limits (or none), and a descending pair would
// come back mirrored. Lazy: only the Origin apply paths (`store/originApplyRun.ts`) import it.

import type { AxisFormat } from "./axisFormat";
import type { OriginFigure } from "./types";

interface Fmts {
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  y2Fmt: AxisFormat | null;
}

const ascending = (a: number, b: number): [number, number] => (a > b ? [b, a] : [a, b]);
const magnitude = (step: number | null | undefined): number | null => (step == null ? null : Math.abs(step));

/** `fmt` with its reverse flag set to `on` (an earlier figure's flag is removed, never inherited). */
function withReverse(fmt: AxisFormat, on: boolean): AxisFormat {
  if (on) return { ...fmt, reverse: true };
  if (!fmt.reverse) return fmt;
  const { reverse: _reverse, ...rest } = fmt;
  return rest;
}

/** The store patch for one layer's X and Y (and the right axis of `upper`, a merged or double-Y layer),
 *  on top of `fmts`, the formats the "Divide by" patch produced. Every flag is set explicitly, so
 *  opening a forward figure after a reversed one starts forward. */
export function originDirection(main: OriginFigure, upper: OriginFigure | null | undefined, fmts: Fmts) {
  const yRev = main.y_from > main.y_to;
  const y2Rev = !!upper && upper.y_from > upper.y_to;
  // A null y2Fmt inherits yFmt, reverse flag included: it must say so when the two axes differ.
  const y2Fmt = fmts.y2Fmt || (upper && yRev !== y2Rev) ? withReverse(fmts.y2Fmt ?? fmts.yFmt, y2Rev) : fmts.y2Fmt;
  return {
    xLim: ascending(main.x_from, main.x_to),
    yLim: ascending(main.y_from, main.y_to),
    xStep: magnitude(main.x_step),
    yStep: magnitude(main.y_step),
    xReversed: main.x_from > main.x_to,
    xFmt: fmts.xFmt,
    yFmt: withReverse(fmts.yFmt, yRev),
    y2Fmt: upper ? y2Fmt : fmts.y2Fmt ? withReverse(fmts.y2Fmt, false) : fmts.y2Fmt,
    ...(upper ? { y2Lim: ascending(upper.y_from, upper.y_to), y2Step: magnitude(upper.y_step) } : {}),
  };
}

/** A spatial page keeps each panel's own descending pair, so the plot-level flags start forward: a previous
 *  single plot's reversed X / Y must not leak into the panels (they read the plot's formats). */
export function forwardDirection(fmts: Fmts) {
  return { xReversed: false, xFmt: fmts.xFmt, yFmt: withReverse(fmts.yFmt, false), y2Fmt: fmts.y2Fmt && withReverse(fmts.y2Fmt, false) };
}
