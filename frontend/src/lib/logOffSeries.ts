// Series a log axis leaves with nothing to draw: every point they have is <= 0 on a log X or a log Y (the Y2 axis
// inherits Y's Type by default, so an all-negative right-axis curve vanishes). The legend marks those rows, so the
// disappearance is explained where the eye is, not only in the status bar. Pure; early-exits at the first drawable point.

import type { PlotPayload } from "./plotdata";

export interface LogOffView {
  xScale: string;
  yScale: string;
  y2Scale: string | null | undefined;
  y2Keys: readonly number[] | null | undefined;
}

/** Legend text for a series a log axis cannot draw at all. */
export const LOG_OFF_NOTE = "hidden: non-positive on log";
export const LOG_OFF_TITLE =
  "Every point of this curve is zero or negative, which a log axis cannot draw. Set the axis Type to Linear (a right axis set to \"Same as Y\" follows Y).";

/** Per display series (1:1 with `payload.series`): true when it has points but none a log axis can place. */
export function logOffSeries(payload: PlotPayload | null, plotted: readonly number[], view: LogOffView): boolean[] | null {
  if (!payload || payload.data.length < 2) return null;
  const logX = view.xScale === "log";
  const xs = payload.data[0] as (number | null)[];
  let any = false;
  const out: boolean[] = [];
  for (let k = 1; k < payload.data.length; k++) {
    const ys = payload.data[k] as (number | null)[];
    const onY2 = view.y2Keys?.includes(plotted[k - 1]) ?? false;
    const logY = (onY2 ? (view.y2Scale ?? view.yScale) : view.yScale) === "log";
    let has = false;
    let drawable = false;
    if (logX || logY) {
      for (let i = 0; i < ys.length; i++) {
        const y = ys[i];
        if (y == null || !Number.isFinite(y)) continue;
        has = true;
        const x = xs[i];
        if ((!logY || y > 0) && (!logX || (x != null && x > 0))) {
          drawable = true;
          break;
        }
      }
    }
    const off = has && !drawable;
    if (off) any = true;
    out.push(off);
  }
  return any ? out : null;
}
