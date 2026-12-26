// Origin's PERCENT tick numbers (Axis dialog > Tick Labels > Display > Custom, the string `#%`, F-1700) on an imported
// graph: the numbers read value x 100 with a "%" (-0.2 draws -20%). The backend decodes the axes in that format as
// `tick_number_format` (`io/origin_project/opju_tick_labels.py`, F-1150); the screen and the export draw it through the
// axis format's own decimal `percent` look (`lib/tickFormats.ts`, `calc/number_pattern.py`), so nothing new is drawn.
//
// Applying a page is a whole-view command (`lib/originTickLabels.ts` resets the hidden numbers the same way): a page
// without the format drops an earlier page's percent, so a plain axis is never left reading percent.

import type { AxisFormat } from "./axisFormat";
import type { OriginFigure } from "./types";

/** The plot's axes whose numbers Origin writes in percent. */
export interface PercentAxes {
  x?: boolean;
  y?: boolean;
}

const percentOf = (fig: OriginFigure): Record<string, string> => (fig as OriginFigure & { tick_number_format?: Record<string, string> }).tick_number_format ?? {};

/** The percent axes of a layer. A right axis is never percent: its numbers follow the format of that layer's RIGHT side,
 *  which is not read (`tick_number_format` is the left / bottom sides only, F-1700). */
export function figurePercent(main: OriginFigure): PercentAxes {
  const own = percentOf(main);
  const out: PercentAxes = {};
  if (own.x === "percent") out.x = true;
  if (own.y === "percent") out.y = true;
  return out;
}

/** `fmt` in Origin's Percent format, or (when `percent` is not true) without the percent look an earlier page set. */
export function originPercentFmt(fmt: AxisFormat, percent: boolean | undefined): AxisFormat {
  if (percent) return fmt.mode === "fixed" && fmt.percent === true && fmt.pattern === undefined ? fmt : { ...fmt, mode: "fixed", digits: 0, percent: true };
  if (fmt.mode !== "fixed" || fmt.percent !== true || fmt.pattern !== undefined) return fmt;
  const { percent: _percent, ...rest } = fmt;
  return { ...rest, mode: "auto" };
}
