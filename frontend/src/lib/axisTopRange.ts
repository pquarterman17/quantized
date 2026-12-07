// A top X axis whose typed From / To is resolved by each renderer against the bottom range it DRAWS (item 54). With the bottom X limits typed the
// range is solved once into `factor` / `shift` (lib/axisTopDraft.ts); with the bottom axis autoscaled there is nothing to solve against at Apply, and
// the screen (uPlot) and the export (matplotlib) autoscale on their own. So the top axis keeps `rangeFrom` / `rangeTo` and the screen, the cursor read-out and
// the export each map the bottom axis' minimum to `from` and its maximum to `to` at draw time (`calc/axis_top_range.py` is the export's twin).

import type { TopAxis } from "./axisFormat";

/** True for a linear top axis that carries a typed range of its own. */
export const hasTopRange = (top: TopAxis | undefined | null): top is TopAxis & { rangeFrom: number; rangeTo: number } =>
  !!top && top.kind === "linear" && Number.isFinite(top.rangeFrom) && Number.isFinite(top.rangeTo);

/** `top` as drawn over a bottom axis showing [min, max]: its typed From / To turned into the `factor` / `shift` that put `from` at the minimum and
 *  `to` at the maximum. A top axis with no typed range (every saved `factor` / `shift` document) is returned as it is. */
export function topAtRange(top: TopAxis, min: number, max: number): TopAxis {
  if (!hasTopRange(top)) return top;
  const { rangeFrom: from, rangeTo: to, ...rest } = top;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) || from === to) return { ...rest, factor: 1, shift: 0 };
  const factor = (to - from) / (hi - lo);
  return { ...rest, factor, shift: from - factor * lo };
}
