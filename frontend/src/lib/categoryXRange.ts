import type uPlot from "uplot";

/** Owner decision 2026-12-17: a category X axis (points or lines) keeps half a
 *  category step of room at both ends, so no marker sits on or is clipped by the
 *  frame (two groups used to put their points ON the left and right edge). Only
 *  uPlot's AUTOSCALE gets the padding (the range of the data itself, or a single
 *  category): a zoom or pan keeps its bounds. Not used where x bars or x error
 *  bars already widen the range (`errorRange`), so bar charts are unchanged. The
 *  export's twin is `calc/figure_category_ticks.pad_category_limits`. */
export const CATEGORY_PAD = 0.5;

export function categoryPadRange(): uPlot.Range.Function {
  return (u, min, max) => {
    if (min == null || max == null) return [null, null] as unknown as uPlot.Range.MinMax;
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of u.data[0] as (number | null)[]) {
      if (v == null || !Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (lo > hi) return [min, max];
    const autoscale = min === max || (min === lo && max === hi);
    return autoscale ? [lo - CATEGORY_PAD, hi + CATEGORY_PAD] : [min, max];
  };
}
