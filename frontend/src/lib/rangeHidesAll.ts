// A fixed axis range can leave a plot with no visible point at all (a recipe's range recorded for other data, a file opened
// into a window that holds a range, a template, a zoom into a gap). The canvas is then blank and nothing says why. This is
// the test for that state, over what is really drawn. Pure: it never changes a range.

import type { PlotPayload } from "./plotdata";

type Lim = readonly [number | null, number | null] | null | undefined;

export interface FixedRanges {
  xLim?: Lim;
  yLim?: Lim;
  y2Lim?: Lim;
}

/** True when some axis has a fixed side (a half-open range has one free side). */
export function anyRangeFixed(r: FixedRanges): boolean {
  return [r.xLim, r.yLim, r.y2Lim].some((l) => !!l && (l[0] !== null || l[1] !== null));
}

const inside = (v: number, lim: Lim): boolean => {
  if (!lim) return true;
  const [a, b] = [lim[0] ?? -Infinity, lim[1] ?? Infinity];
  return v >= Math.min(a, b) && v <= Math.max(a, b);
};

/** True when the payload has points but not one lies inside the fixed ranges. A curve on the left axis answers to `yLim`, on
 *  the right to `y2Lim`; a curve on a Y3+ axis (own range) and an analysis overlay never decide. */
export function fixedRangesHideEverything(payload: PlotPayload, r: FixedRanges): boolean {
  if (!anyRangeFixed(r)) return false;
  const x = payload.data[0] as ArrayLike<number | null>;
  let any = false;
  for (let s = 0; s < payload.series.length; s += 1) {
    const spec = payload.series[s];
    if (spec.overlay || spec.muted || (spec.axis ?? 0) > 1) continue;
    const ys = payload.data[s + 1] as ArrayLike<number | null> | undefined;
    if (!ys) continue;
    const ylim = spec.axis === 1 ? r.y2Lim : r.yLim;
    for (let i = 0; i < x.length; i += 1) {
      const [xv, yv] = [x[i], ys[i]];
      if (xv === null || yv === null || xv === undefined || yv === undefined || !Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      any = true;
      if (inside(xv, r.xLim) && inside(yv, ylim)) return false;
    }
  }
  return any;
}
